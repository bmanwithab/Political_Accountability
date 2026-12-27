"""Email alerts for people who follow Georgia officials: sign-up, weekly sending and unsubscribe.

Everything is served under /alerts/ so the public site can pass that one path through.
This service shares nothing with constituent voting. See README.md for the setup and what is stored.
"""

import contextlib
import hashlib
import hmac
import json
import os
import re
import secrets
import smtplib
import sqlite3
import ssl
import sys
import threading
import time
import traceback
import urllib.parse
import urllib.request
from collections import defaultdict, deque
from datetime import datetime, timedelta
from email.message import EmailMessage
from email.utils import formatdate, make_msgid, parseaddr
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from zoneinfo import ZoneInfo

import digest

env = os.environ.get
DATA = Path(env("ALERTS_DATA", "/data"))
SECRET = env("ALERTS_SECRET", "")
SITE = env("ALERTS_SITE", "").rstrip("/")
RECORDS = (env("ALERTS_RECORDS_URL") or SITE).rstrip("/")
SENDER = env("ALERTS_FROM", "")
POSTAL = env("ALERTS_POSTAL_ADDRESS", "").strip()
IP_HEADER = env("ALERTS_IP_HEADER", "X-Forwarded-For")
DAILY_LIMIT = int(env("ALERTS_DAILY_LIMIT") or 100)
SEND_DAY = int(env("ALERTS_WEEKDAY") or 0)  # Monday is 0
SEND_HOUR = int(env("ALERTS_HOUR") or 7)
SMTP_HOST, SMTP_PORT = env("SMTP_HOST", ""), int(env("SMTP_PORT") or 465)
SMTP_USER, SMTP_PASSWORD = env("SMTP_USER", ""), env("SMTP_PASSWORD", "")

GEORGIA = ZoneInfo("America/New_York")
MAX_SEATS = 25
UNCONFIRMED_DAYS = 7
STALE_DAYS = 3  # don't write to anyone from records older than this
GIVE_UP_DAYS = 5  # an email this late waits for the next week instead
REFUSED_WEEKS = 3  # stop after an address is refused this many weeks in a row

SCHEMA = """
create table if not exists people (
  id integer primary key autoincrement, email text not null unique, seats text not null, nonce text not null,
  created text not null, confirmed text, last_issue text, refused integer not null default 0
);
create table if not exists issues (day text primary key, body text not null);
create table if not exists covered (item text primary key, day text not null);
create table if not exists sent (day text primary key, n integer not null);
"""

lock = threading.RLock()
attempts = defaultdict(deque)


class Refused(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def now():
    return datetime.now(GEORGIA)


def stamp(when=None):
    return (when or now()).astimezone(GEORGIA).strftime("%Y-%m-%dT%H:%M:%S%z")


def query(sql, *values):
    db = sqlite3.connect(DATA / "alerts.db", timeout=30)
    db.row_factory = sqlite3.Row
    db.execute("pragma secure_delete=on")  # erased addresses are overwritten on disk
    try:
        with db:
            return [dict(row) for row in db.execute(sql, values)]
    finally:
        db.close()


def one(sql, *values):
    rows = query(sql, *values)
    return rows[0] if rows else None


def prepare():
    DATA.mkdir(parents=True, exist_ok=True)
    for statement in filter(str.strip, SCHEMA.split(";")):
        query(statement)


def limit(key, most, seconds):
    """Count tries in memory only."""
    clock = time.monotonic()
    with lock:
        if len(attempts) > 20_000:
            for old in [k for k, v in attempts.items() if not v or clock - v[-1] > 86_400]:
                del attempts[old]
        seen = attempts[key]
        while seen and clock - seen[0] > seconds:
            seen.popleft()
        if len(seen) >= most:
            raise Refused(429, "Too many tries. Wait a while and try again.")
        seen.append(clock)


# Links in emails. They are worked out from ALERTS_SECRET, so a copy of the database can't make them.


def token(person, purpose):
    # A confirmation belongs to one sign-up. Signing up again replaces it.
    text = f"{purpose}:{person['id']}:{person['nonce']}"
    return f"{person['id']}-{hmac.new(SECRET.encode(), text.encode(), hashlib.sha256).hexdigest()[:40]}"


def owner(given, purpose):
    given = given if isinstance(given, str) else ""
    number = given.partition("-")[0]
    person = one("select * from people where id=?", int(number)) if re.fullmatch(r"[0-9]{1,12}", number) else None
    if not person or not hmac.compare_digest(token(person, purpose).encode(), given.encode()):
        raise Refused(404, "That link no longer works. You may have already unsubscribed, or it may have expired. You can sign up again.")
    return person


# Sending


@contextlib.contextmanager
def mail_server():
    secure = ssl.create_default_context()
    if SMTP_PORT == 465:
        server = smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=30, context=secure)
    else:
        server = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=30)
    try:
        if SMTP_PORT != 465:
            server.starttls(context=secure)
        server.login(SMTP_USER, SMTP_PASSWORD)
        yield server
    finally:
        with contextlib.suppress(Exception):
            server.quit()


def compose(to, subject, text, page, stop=""):
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = SENDER, to, subject
    message["Date"], message["Message-ID"] = formatdate(), make_msgid(domain=parseaddr(SENDER)[1].partition("@")[2])
    if stop:  # Gmail and Yahoo show their own unsubscribe button for these two lines.
        message["List-Unsubscribe"] = f"<{stop}>"
        message["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
    message.set_content(text)
    message.add_alternative(page, subtype="html")
    return message


def sent_today():
    row = one("select n from sent where day=?", now().date().isoformat())
    return row["n"] if row else 0


def deliver(server, message):
    server.send_message(message)
    query("insert into sent values (?,1) on conflict(day) do update set n=n+1", now().date().isoformat())


def manage_link(person):
    return f"{SITE}/#alerts?t={token(person, 'manage')}"


def note(to, subject, parts):
    foot = [("p", "If you didn’t ask for this, ignore it. You won’t get anything else.")]
    text = f"{subject}\n\n{digest.as_text(parts)}\n--\n{digest.as_text(foot)}"
    return compose(to, subject, text, digest.as_html(parts, subject, foot))


def send_note(person):
    if person["confirmed"]:
        message = note(person["email"], "You already get Georgia Record emails", [
            ("p", "Someone asked to sign this address up. It is already signed up, so nothing changed."),
            ("link", "See or change who you follow", manage_link(person)),
        ])  # fmt: skip
    else:
        message = note(person["email"], "Confirm your Georgia Record emails", [
            ("p", "Open this link and select Confirm to get a weekly email about these offices:"),
            *[("p", digest.seat_name(s)) for s in sorted(json.loads(person["seats"]), key=digest.seat_order)],
            ("link", "Confirm my emails", f"{SITE}/#alerts?c={token(person, 'confirm')}"),
            ("p", f"The link works for {UNCONFIRMED_DAYS} days."),
        ])  # fmt: skip
    if sent_today() >= DAILY_LIMIT:
        raise Refused(503, "We’ve sent as many emails as we can today. Try again tomorrow.")
    try:
        with mail_server() as server:
            deliver(server, message)
        query("update people set refused=0 where id=?", person["id"])
    except (OSError, smtplib.SMTPException) as error:
        print(f"Sign-up email failed: {type(error).__name__}", file=sys.stderr, flush=True)
        raise Refused(503, "We couldn’t send the confirmation email. Check the address, or try again later.") from None


# The weekly email


def read_records(name):
    request = urllib.request.Request(f"{RECORDS}/live/{name}.json", headers={"User-Agent": "GeorgiaRecordAlerts/1.0"})
    with urllib.request.urlopen(request, timeout=60) as reply:
        return json.load(reply)


def scheduled(when):
    """The latest time an email was due, on or before now."""
    due = when.replace(hour=SEND_HOUR, minute=0, second=0, microsecond=0) - timedelta(days=(when.weekday() - SEND_DAY) % 7)
    return due if due <= when else due - timedelta(days=7)


def prepare_issue(day):
    """Collect one week's news once, so every subscriber gets the same records."""
    saved = one("select body from issues where day=?", day.isoformat())
    if saved:
        return json.loads(saved["body"])
    updated = (read_records("status").get("votes") or {}).get("ok") or 0
    if time.time() - updated > STALE_DAYS * 86_400:
        raise ValueError("The site's vote records are out of date. No email is sent until they update.")
    votes, records = read_records("votes"), read_records("records")
    if len(votes.get("people") or []) < 200:
        raise ValueError("The site's list of officials is too short.")
    covered = {row["item"] for row in query("select item from covered")}
    first = not one("select 1 from issues limit 1")
    issue = digest.build(day, votes, records, covered, first)
    # Older votes are marked too, so the second email doesn't bring up what the first one left out.
    seen = [v["id"] for v in (votes["votes"] if first else issue["votes"])]
    seen += [digest.order_id(o) for o in ((records.get("orders") or []) if first else issue["orders"])]
    db = sqlite3.connect(DATA / "alerts.db", timeout=30)
    try:
        with db:  # Both or neither, so a crash can't lose a week.
            db.executemany("insert or ignore into covered values (?,?)", [(i, day.isoformat()) for i in seen])
            db.execute("delete from issues where day<?", (day.isoformat(),))
            db.execute("insert into issues values (?,?)", (day.isoformat(), json.dumps(issue)))
    finally:
        db.close()
    return issue


def waiting(due):
    return query(
        "select * from people where confirmed is not null and confirmed<? and coalesce(last_issue,'')<? and refused<? order by id",
        stamp(due), due.date().isoformat(), REFUSED_WEEKS,
    )


def send_weekly(when=None):
    """Send what is due. Stops at the daily limit or on trouble, and the next run carries on."""
    when = when or now()
    due = scheduled(when)
    if when - due > timedelta(days=GIVE_UP_DAYS):
        late = one("select count(*) n from issues where day=?", due.date().isoformat())["n"] and len(waiting(due))
        if late:
            print(f"{late} people missed this week's email. Raise ALERTS_DAILY_LIMIT to match your mail plan.", file=sys.stderr, flush=True)
        return 0
    issue = prepare_issue(due.date())
    people = waiting(due)
    count, turned_away = 0, []
    room = int(DAILY_LIMIT * 0.8) - sent_today()  # leave some for people signing up
    ready = []
    for p in people:
        if digest.has_news(issue, json.loads(p["seats"])):
            ready.append(p)
        else:
            query("update people set last_issue=? where id=?", issue["day"], p["id"])
    if not ready or room <= 0:
        return 0
    with mail_server() as server:
        for p in ready[:room]:
            # Marked first. If the machine stops here one email is lost, but nobody gets two.
            # The address and choices are read again, because the person may have left meanwhile.
            p = one("update people set last_issue=? where id=? and coalesce(last_issue,'')<? returning *", issue["day"], p["id"], issue["day"])
            if not p:
                continue
            subject, text, page = digest.weekly(issue, json.loads(p["seats"]), SITE, manage_link(p), POSTAL)
            unsubscribe = f"{SITE}/alerts/unsubscribe?t={token(p, 'manage')}"
            try:
                deliver(server, compose(p["email"], subject, text, page, unsubscribe))
                query("update people set refused=0 where id=?", p["id"])
                count, turned_away = count + 1, []
            except (smtplib.SMTPRecipientsRefused, smtplib.SMTPDataError):
                query("update people set refused=refused+1 where id=?", p["id"])
                turned_away.append(p["id"])
                if len(turned_away) == 5:  # More likely our account than five bad addresses, so try them again later.
                    for i in turned_away:
                        query("update people set refused=refused-1, last_issue=null where id=?", i)
                    raise
                server.rset()
            except Exception:
                query("update people set last_issue=null where id=?", p["id"])
                raise
            time.sleep(0.25)  # Providers limit how many a second.
    return count


def tidy():
    """Erase sign-ups nobody confirmed, and old bookkeeping."""
    day = lambda n: stamp(now() - timedelta(days=n))
    query("delete from people where confirmed is null and created<?", day(UNCONFIRMED_DAYS))
    query("delete from covered where day<?", day(120)[:10])
    query("delete from sent where day<?", day(30)[:10])


def run_forever():
    while True:
        pause = 300
        try:
            tidy()
            if count := send_weekly():
                print(f"Sent {count} weekly emails", flush=True)
        except Exception as error:  # Try again later, whatever went wrong.
            print(f"Weekly email waiting: {type(error).__name__}: {str(error)[:200]}", file=sys.stderr, flush=True)
            pause = 1800
        time.sleep(pause)


# Requests


def read_email(body):
    value = body.get("email")
    value = value.strip() if isinstance(value, str) else ""
    if len(value) > 200 or not re.fullmatch(r"[A-Za-z0-9._%+'-]+@([A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}", value):
        raise Refused(400, "Check the email address.")
    return value.lower()


def read_seats(body):
    seats = body.get("seats")
    if not isinstance(seats, list) or not all(isinstance(s, str) and digest.valid_seat(s) for s in seats):
        raise Refused(400, "Choose the officials again.")
    if not seats:
        raise Refused(400, "Choose at least one official.")
    if len(set(seats)) > MAX_SEATS:
        raise Refused(400, f"Choose {MAX_SEATS} or fewer.")
    return json.dumps(sorted(set(seats), key=digest.seat_order))


def join(web, body):
    """The reply is the same whether or not the address is already signed up."""
    email, seats = read_email(body), read_seats(body)
    limit(("join", web.visitor()), 10, 86_400)
    try:
        limit(("address", email), 2, 86_400)
    except Refused:
        return {"ok": True}  # Nobody can use this form to flood someone's inbox.
    with lock:
        query(
            """insert into people (email, seats, nonce, created) values (?,?,?,?) on conflict(email) do update
               set seats=excluded.seats, nonce=excluded.nonce, created=excluded.created where confirmed is null""",
            email, seats, secrets.token_hex(16), stamp(),
        )
        person = one("select * from people where email=?", email)
    send_note(person)
    return {"ok": True}


def mine(person):
    name, _, domain = person["email"].partition("@")
    return {"email": f"{name[0]}•••@{domain}", "seats": json.loads(person["seats"]), "token": token(person, "manage")}


def confirm(web, body):
    person = owner(body.get("token"), "confirm")
    query("update people set confirmed=coalesce(confirmed, ?) where id=?", stamp(), person["id"])
    return {"me": mine(person)}


def show(web, body):
    return {"me": mine(owner(body.get("token"), "manage"))}


def change(web, body):
    person = owner(body.get("token"), "manage")
    seats = read_seats(body)
    query("update people set seats=?, refused=0 where id=?", seats, person["id"])
    return {"me": mine({**person, "seats": seats})}


def stop(web, body):
    query("delete from people where id=?", owner(body.get("token"), "manage")["id"])
    return {"ok": True}


ACTIONS = {
    "/alerts/join": join,
    "/alerts/confirm": confirm,
    "/alerts/mine": show,
    "/alerts/change": change,
    "/alerts/stop": stop,
}


class Handler(BaseHTTPRequestHandler):
    timeout = 30

    def log_message(self, *args):
        """Keep no access log."""

    def reply(self, status, body, **headers):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Robots-Tag", "noindex")
        for name, value in headers.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(data)

    def visitor(self):
        given = self.headers.get(IP_HEADER, "").split(",")[-1].strip()
        return given or self.client_address[0]

    def do_GET(self):
        path, _, search = self.path.partition("?")
        if path in ("/health", "/alerts/health"):
            return self.reply(200, {"ok": True})
        if path == "/alerts/status":
            return self.reply(200, {"open": True, "weekday": SEND_DAY})
        if path == "/alerts/unsubscribe":  # Mail scanners open links, so opening one never unsubscribes.
            given = urllib.parse.parse_qs(search).get("t", [""])[0]
            return self.reply(302, {}, Location=f"{SITE}/#alerts?t={urllib.parse.quote(given)}")
        return self.reply(404, {"error": "Not found."})

    def do_POST(self):
        path, _, search = self.path.partition("?")
        try:
            try:
                size = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                size = -1
            if not 0 <= size <= 6000:
                raise Refused(413, "That request is too large.")
            sent = self.rfile.read(size)
            if path == "/alerts/unsubscribe":  # The mail app's own unsubscribe button (RFC 8058).
                with contextlib.suppress(Refused):
                    stop(self, {"token": urllib.parse.parse_qs(search).get("t", [""])[0]})
                return self.reply(200, {"ok": True})
            action = ACTIONS.get(path)
            if not action:
                raise Refused(404, "Not found.")
            if self.headers.get_content_type() != "application/json":
                raise Refused(415, "Send JSON.")
            try:
                body = json.loads(sent)
            except ValueError:
                body = None
            if not isinstance(body, dict):
                raise Refused(400, "Send a JSON object.")
            return self.reply(200, action(self, body))
        except Refused as error:
            return self.reply(error.status, {"error": str(error)})


def problems():
    checks = [
        (len(SECRET) >= 32, "ALERTS_SECRET needs 32 characters or more."),
        (re.fullmatch(r"https?://[A-Za-z0-9.-]+(:\d+)?", SITE), "ALERTS_SITE must be the public address, such as https://example.org."),
        ("@" in parseaddr(SENDER)[1], "ALERTS_FROM must hold an email address, such as Georgia Record <alerts@example.org>."),
        (POSTAL, "ALERTS_POSTAL_ADDRESS is missing. A PO box is fine."),
        (SMTP_HOST and SMTP_USER and SMTP_PASSWORD, "SMTP_HOST, SMTP_USER and SMTP_PASSWORD are all needed."),
        (0 <= SEND_DAY <= 6 and 0 <= SEND_HOUR <= 23, "ALERTS_WEEKDAY is 0 (Monday) to 6 and ALERTS_HOUR is 0 to 23."),
    ]
    return [message for ok, message in checks if not ok]


def send_sample(to, seats):
    """python server.py --test you@example.com "US House 3" "GA House 72" sends one email from today's records."""
    if not seats or not all(map(digest.valid_seat, seats)):
        sys.exit('Name at least one office, such as "US Senate" "US House 3" "GA Senate 29" "GA House 72" "Governor".')
    issue = digest.build(now().date(), read_records("votes"), read_records("records"), set(), False)
    subject, text, page = digest.weekly(issue, seats, SITE, f"{SITE}/#alerts", POSTAL)
    with mail_server() as server:
        deliver(server, compose(to, "Test: " + subject, text, page))
    print("Sent. It covers the last 45 days, so it is longer than a weekly email.")


def main():
    if wrong := problems():
        sys.exit("\n".join(wrong))
    prepare()
    if sys.argv[1:2] == ["--test"]:
        return send_sample(sys.argv[2], sys.argv[3:])
    threading.Thread(target=run_forever, daemon=True).start()
    port = int(env("PORT", "8092"))
    print(f"Email alerts service on port {port}", flush=True)
    ThreadingHTTPServer(("", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
