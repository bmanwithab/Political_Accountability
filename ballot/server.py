"""Ballot desk for Georgia Record.

Runs beside nginx in the public container when BALLOT_PASSWORD is set. The owner lists candidates and
hands each one a private link. Candidates answer the same questions through that link. What the public
may see is written to live/ballot.json, so the public pages never talk to this service.
See README.md in this folder for the rules.
"""

import base64, hashlib, hmac, json, os, re, secrets, sqlite3, sys, threading, time
from collections import defaultdict, deque
from datetime import date, datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

DATA = Path(os.environ.get("BALLOT_DATA", "/data"))
LIVE = Path(os.environ.get("LIVE_DIR", "/usr/share/nginx/html/live"))
PASSWORD = os.environ.get("BALLOT_PASSWORD", "")
HERE = Path(__file__).parent

MIN_DAYS = 7  # every candidate gets at least this long to answer
MAX_WORDS = 150  # per answer
MAX_BODY = 60_000

SCHEMA = """
create table if not exists contests (id text primary key, body text not null, removed integer not null default 0);
create table if not exists candidates (
  id integer primary key, contest text not null references contests(id), body text not null,
  key text unique, asked text, asked_to text, out integer not null default 0,
  answers text, received text, state text not null default 'new', reason text
);
create table if not exists settings (name text primary key, value text not null);
"""

lock = threading.RLock()  # one change at a time
tries = defaultdict(deque)


class Refused(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def today():
    """The date in Georgia on standard time, so a due date never ends early."""
    return (datetime.now(timezone.utc) - timedelta(hours=5)).date()


def query(sql, *values):
    db = sqlite3.connect(DATA / "ballot.db", timeout=30)
    db.row_factory = sqlite3.Row
    try:
        with db:
            return [dict(row) for row in db.execute(sql, values)]
    finally:
        db.close()


def setting(name, value=None):
    if value is not None:
        query("insert or replace into settings values (?, ?)", name, json.dumps(value))
        return value
    found = query("select value from settings where name=?", name)
    return json.loads(found[0]["value"]) if found else None


def prepare():
    DATA.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DATA / "ballot.db")
    db.executescript(SCHEMA)
    db.close()
    seed = json.loads((HERE / "seed.json").read_text())
    for c in seed["contests"]:
        c = dict(c)
        query("insert or ignore into contests (id, body) values (?, ?)", c.pop("id"), json.dumps(c))
    if setting("questions") is None:
        setting("questions", {"list": seed["questions"], "approved": None})


def fingerprint(key):
    return hashlib.sha256(key.encode()).hexdigest()


# Checking what comes in


def text(body, name, most, least=0):
    value = body.get(name)
    value = re.sub(r"\s+", " ", value).strip() if isinstance(value, str) else ""
    if not least <= len(value) <= most:
        raise Refused(400, f"Check this field: {name}.")
    return value


def day(body, name, needed=True):
    value = text(body, name, 10)
    if not value and not needed:
        return ""
    try:
        return date.fromisoformat(value).isoformat()
    except ValueError:
        raise Refused(400, f"Pick a date for this field: {name}.") from None


def web(body, name, needed=False):
    value = text(body, name, 400)
    if not value and not needed:
        return ""
    if not re.fullmatch(r"https?://[^\s\"'<>]+", value):
        raise Refused(400, f"Paste a full web address, starting with https://, for this field: {name}.")
    return value


def contest(key):
    found = query("select * from contests where id=? and removed=0", str(key))
    if not found:
        raise Refused(404, "That race isn't on the list.")
    return {**json.loads(found[0]["body"]), "id": found[0]["id"]}


def save_contest(c):
    query("update contests set body=? where id=?", json.dumps({k: v for k, v in c.items() if k != "id"}), c["id"])


def candidate(key):
    found = query("select * from candidates where id=?", key if isinstance(key, int) else -1)
    if not found:
        raise Refused(404, "That candidate isn't on the list.")
    return found[0]


def field(c):
    """Everyone still in the race."""
    return query("select * from candidates where contest=? and out=0 order by id", c["id"])


def shown(c):
    """Answers appear for everyone at once, after the due date and once everyone has been asked."""
    rows = field(c)
    return bool(c.get("due") and today().isoformat() > c["due"] and rows and all(r["asked"] for r in rows))


# What the public sees


def public():
    out = []
    for row in query("select * from contests where removed=0 order by id"):
        c = {**json.loads(row["body"]), "id": row["id"]}
        c["shown"] = shown(c)
        people = []
        for r in query("select * from candidates where contest=? order by id", c["id"]):
            p = json.loads(r["body"])
            if r["asked"]:
                p["asked"] = r["asked"]
            if r["out"]:
                p["out"] = True
            elif c["shown"] and r["received"]:
                if r["state"] == "published":
                    p["answers"] = json.loads(r["answers"])
                    if r["received"] > c["due"]:
                        p["late"] = r["received"]
                elif r["state"] == "held":
                    p["held"] = r["reason"]
                else:
                    p["checking"] = True
            people.append(p)
        if not any(r.get("asked") for r in people):
            c.pop("questions", None)
        out.append({**c, "candidates": people})
    return {"contests": out}


def publish():
    """Write the public file whole, so a reader never sees half of it."""
    with lock:
        body = json.dumps(public(), ensure_ascii=False)
        LIVE.mkdir(parents=True, exist_ok=True)
        path = LIVE / "ballot.json"
        if path.exists() and path.read_text() == body:
            return
        part = LIVE / ".ballot.part"
        part.write_text(body)
        part.chmod(0o644)
        part.replace(path)


def keep_publishing():
    while True:
        time.sleep(300)  # catches due dates as they pass
        try:
            publish()
        except Exception as error:
            print(f"Ballot file not written: {error}", file=sys.stderr, flush=True)


# What the owner can do


def desk_state():
    races = []
    for row in query("select id from contests where removed=0"):
        c = contest(row["id"])
        people = query("select * from candidates where contest=? order by id", c["id"])
        for p in people:
            p["link"] = bool(p.pop("key"))
            p["answers"] = json.loads(p["answers"]) if p["answers"] else None
            p["candidate"] = p.pop("id")  # the details below hold the person's dashboard ID under "id"
            p.update(json.loads(p.pop("body")))
        races.append({**c, "shown": shown(c), "candidates": people})
    races.sort(key=lambda c: (c["date"], c["office"]))
    return {
        "contests": races,
        "questions": setting("questions"),
        "today": today().isoformat(),
        "minDays": MIN_DAYS,
        "kept": os.path.ismount(DATA),
    }


def do_questions(body):
    asked = body.get("list")
    if not isinstance(asked, list) or not 1 <= len(asked) <= 12:
        raise Refused(400, "Use between 1 and 12 questions.")
    asked = [text({"question": q}, "question", 400, 5) for q in asked]
    setting("questions", {"list": asked, "approved": today().isoformat() if body.get("approve") is True else None})


def do_contest(body):
    c = {
        "date": day(body, "date"),
        "office": text(body, "office", 120, 3),
        "city": text(body, "city", 60),
        "county": re.sub(r"\s+county$", "", text(body, "county", 60, 2), flags=re.I),
        "about": text(body, "about", 400),
        "opens": day(body, "opens", False),
        "closes": day(body, "closes", False),
        "source": web(body, "source", True),
        "sourceName": text(body, "sourceName", 160, 3),
    }
    if bool(c["opens"]) != bool(c["closes"]) or c["opens"] > c["closes"]:
        raise Refused(400, "Check the sign-up dates.")
    if body.get("id"):
        old = contest(body["id"])
        save_contest({**old, **c})
        return
    slug = re.sub(r"[^a-z0-9]+", "-", c["office"].lower()).strip("-")[:60] + "-" + c["date"]
    if query("select id from contests where id=? and removed=0", slug):
        raise Refused(409, "That race is already on the list.")
    query("insert or replace into contests (id, body) values (?, ?)", slug, json.dumps(c))


def do_remove_contest(body):
    c = contest(body.get("id"))
    if query("select id from candidates where contest=? and key is not null", c["id"]):
        raise Refused(409, "Candidates in this race already have links, so it stays on the record.")
    query("delete from candidates where contest=?", c["id"])
    query("update contests set removed=1 where id=?", c["id"])


def do_candidate(body):
    person = text(body, "id", 200)
    person = re.search(r"(?:^|[?&]id=)([\w-]+)$", person)[1] if re.search(r"(?:^|[?&]id=)([\w-]+)$", person) else ""
    if body.get("id") and not person:
        raise Refused(400, "Paste the link to the person's dashboard on this site, or leave it empty.")
    info = {
        "name": text(body, "name", 90, 3),
        "party": text(body, "party", 40),
        "job": text(body, "job", 90),
        "web": web(body, "web"),
        "id": person,
        "inc": body.get("inc") is True,
    }
    if body.get("candidate"):
        old = candidate(body["candidate"])
        query("update candidates set body=? where id=?", json.dumps(info), old["id"])
        return
    c = contest(body.get("contest"))
    if shown(c):
        raise Refused(409, "Answers for this race are already public, so nobody can be added.")
    if any(json.loads(r["body"])["name"].lower() == info["name"].lower() for r in field(c)):
        raise Refused(409, "That name is already on the list for this race.")
    query("insert into candidates (contest, body) values (?, ?)", c["id"], json.dumps(info))


def do_out(body):
    """Withdrawn candidates stay visible. A name added by mistake is erased if it never had a link."""
    p = candidate(body.get("candidate"))
    if p["key"]:
        query("update candidates set out=? where id=?", 0 if p["out"] else 1, p["id"])
    else:
        query("delete from candidates where id=?", p["id"])


def do_due(body):
    c = contest(body.get("id"))
    if shown(c):
        raise Refused(409, "Answers for this race are already public, so the due date is fixed.")
    due = day(body, "due")
    if due < (today() + timedelta(days=MIN_DAYS)).isoformat():
        raise Refused(400, f"Give candidates at least {MIN_DAYS} days.")
    if due >= c["date"]:
        raise Refused(400, "Pick a date before election day.")
    if c.get("due") and due < c["due"] and any(r["asked"] for r in field(c)):
        raise Refused(409, "Candidates were told a later date. You can extend it, but not shorten it.")
    save_contest({**c, "due": due})


def do_link(body):
    """Make a private link. The first one freezes the questions for the whole race."""
    p = candidate(body.get("candidate"))
    c = contest(p["contest"])
    if not c.get("due"):
        raise Refused(409, "Set the due date first.")
    if not c.get("questions"):
        q = setting("questions")
        if not q["approved"]:
            raise Refused(409, "Approve the questions first.")
        c["questions"] = q["list"]
        save_contest(c)
    key = secrets.token_urlsafe(24)
    query("update candidates set key=? where id=?", fingerprint(key), p["id"])
    return {"key": key}


def do_asked(body):
    p = candidate(body.get("candidate"))
    c = contest(p["contest"])
    if not p["key"]:
        raise Refused(409, "Make their link first.")
    if p["asked"]:
        raise Refused(409, "Already marked as sent.")
    if c["due"] < (today() + timedelta(days=MIN_DAYS)).isoformat():
        raise Refused(409, f"The due date is less than {MIN_DAYS} days away. Extend it for everyone first.")
    to = text(body, "to", 160, 3)
    query("update candidates set asked=?, asked_to=? where id=?", today().isoformat(), to, p["id"])


def do_review(body):
    p = candidate(body.get("candidate"))
    if not p["answers"]:
        raise Refused(409, "There is no answer to review.")
    # The owner approves what was read, not something the candidate changed a moment later.
    if body.get("answers") != json.loads(p["answers"]):
        raise Refused(409, "The candidate changed their answers. Read the new version first.")
    if body.get("publish") is True:
        query("update candidates set state='published', reason=null where id=?", p["id"])
    else:
        query("update candidates set state='held', reason=? where id=?", text(body, "reason", 300, 5), p["id"])


ACTIONS = {
    "questions": do_questions, "contest": do_contest, "remove-contest": do_remove_contest, "candidate": do_candidate,
    "out": do_out, "due": do_due, "link": do_link, "asked": do_asked, "review": do_review,
}  # fmt: skip


# What a candidate can do


def by_key(body):
    key = body.get("key")
    found = query("select * from candidates where key=?", fingerprint(key)) if isinstance(key, str) and key else []
    if not found:
        raise Refused(404, "This link doesn't work. It may have been replaced. Reply to the message it came in.")
    return found[0], contest(found[0]["contest"])


def can_answer(p, c):
    if p["out"] or today().isoformat() >= c["date"]:
        return False
    # After the due date a first answer is still welcome, marked as late. Changes are not.
    return today().isoformat() <= c["due"] or not p["received"]


def candidate_view(p, c):
    return {
        "name": json.loads(p["body"])["name"],
        "office": c["office"],
        "date": c["date"],
        "due": c["due"],
        "questions": c["questions"],
        "answers": json.loads(p["answers"]) if p["answers"] else [""] * len(c["questions"]),
        "received": p["received"],
        "open": can_answer(p, c),
        "late": today().isoformat() > c["due"],
        "words": MAX_WORDS,
    }


def save_answers(body):
    with lock:
        p, c = by_key(body)
        if not can_answer(p, c):
            raise Refused(409, "Answers for this race are closed.")
        given = body.get("answers")
        if not isinstance(given, list) or len(given) != len(c["questions"]) or not all(isinstance(a, str) for a in given):
            raise Refused(400, "Reload the page and try again.")
        given = [re.sub(r"\n{3,}", "\n\n", a.replace("\r\n", "\n")).strip() for a in given]
        for i, a in enumerate(given, 1):
            if len(a.split()) > MAX_WORDS or len(a) > MAX_WORDS * 15:
                raise Refused(400, f"Shorten answer {i} to {MAX_WORDS} words.")
        if not any(given):
            raise Refused(400, "Answer at least one question.")
        if body.get("confirmed") is not True:
            raise Refused(400, "Tick the box to confirm who approved these answers.")
        if p["answers"] and json.loads(p["answers"]) == given:
            return candidate_view(p, c)
        query(
            "update candidates set answers=?, received=?, state='new', reason=null where id=?",
            json.dumps(given), today().isoformat(), p["id"],
        )  # fmt: skip
        publish()
        return candidate_view(*by_key(body))


def limit(key, most, seconds, add=True):
    now = time.monotonic()
    with lock:
        if len(tries) > 20_000:
            tries.clear()
        seen = tries[key]
        while seen and now - seen[0] > seconds:
            seen.popleft()
        if len(seen) >= most:
            raise Refused(429, "Too many tries. Wait a while and try again.")
        if add:
            seen.append(now)


class Handler(BaseHTTPRequestHandler):
    timeout = 30

    def log_message(self, *args):
        """No access log. Nothing here needs one."""

    def reply(self, status, body, kind="application/json", **headers):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(status)
        for name, value in {
            "Content-Type": kind,
            "Content-Length": str(len(data)),
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "no-referrer",
            "X-Robots-Tag": "noindex",
            **{k.replace("_", "-"): v for k, v in headers.items()},
        }.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(data)

    def owner(self):
        # nginx is the only caller, and it passes on the address its own proxy added last.
        who = "desk " + (self.headers.get("X-Forwarded-For", "").split(",")[-1].strip() or "local")
        limit(who, 10, 600, add=False)
        given = self.headers.get("Authorization", "")
        try:
            password = base64.b64decode(given.removeprefix("Basic ")).decode().split(":", 1)[1]
        except (ValueError, IndexError):
            password = ""
        if hmac.compare_digest(password.encode(), PASSWORD.encode()):
            return True
        if given:
            limit(who, 10, 600)
        self.reply(401, {"error": "Sign in."}, WWW_Authenticate='Basic realm="Ballot desk", charset="UTF-8"')
        return False

    def handle_one(self, work):
        try:
            work()
        except Refused as error:
            self.reply(error.status, {"error": str(error)})
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            pass
        except Exception as error:
            print(f"Ballot desk error: {type(error).__name__}: {error}", file=sys.stderr, flush=True)
            self.reply(500, {"error": "Something went wrong. Try again."})

    def do_GET(self):
        self.handle_one(self.get)

    def do_POST(self):
        self.handle_one(self.post)

    def get(self):
        path = self.path.split("?")[0]
        if path == "/ballot/answer":
            self.reply(200, (HERE / "answer.html").read_bytes(), "text/html; charset=utf-8")
        elif path in ("/ballot/desk", "/ballot/desk/state"):
            if self.owner():
                if path.endswith("state"):
                    self.reply(200, desk_state())
                else:
                    self.reply(200, (HERE / "desk.html").read_bytes(), "text/html; charset=utf-8")
        else:
            raise Refused(404, "Nothing here.")

    def post(self):
        size = self.headers.get("Content-Length", "")
        if not size.isdigit() or int(size) > MAX_BODY:
            self.close_connection = True
            raise Refused(413, "That is too long.")
        raw = self.rfile.read(int(size))
        # A page on another site can't send this type without permission, which is never given.
        if self.headers.get("Content-Type", "").split(";")[0] != "application/json":
            raise Refused(415, "Send JSON.")
        try:
            body = json.loads(raw)
        except ValueError:
            body = None
        if not isinstance(body, dict):
            raise Refused(400, "Send a JSON object.")
        if self.path == "/ballot/mine":
            self.reply(200, candidate_view(*by_key(body)))
        elif self.path == "/ballot/answer":
            self.reply(200, save_answers(body))
        elif self.path.startswith("/ballot/desk/") and self.path[13:] in ACTIONS:
            if self.owner():
                with lock:
                    result = ACTIONS[self.path[13:]](body) or {}
                    publish()
                self.reply(200, {**result, "state": desk_state()})
        else:
            raise Refused(404, "Nothing here.")


def main():
    if len(PASSWORD) < 12:
        sys.exit("The ballot desk stays off. BALLOT_PASSWORD needs at least 12 characters.")
    prepare()
    publish()
    threading.Thread(target=keep_publishing, daemon=True).start()
    ThreadingHTTPServer(("127.0.0.1", int(os.environ.get("BALLOT_PORT", "8092"))), Handler).serve_forever()


if __name__ == "__main__":
    main()
