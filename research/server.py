"""Private web service that queues research runs and lets a person approve their findings.

Only /health and /public/findings.json work without the password, and the second
one holds approved findings only.
"""

import base64
import hmac
import json
import os
import queue
import re
import sqlite3
import sys
import threading
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

import agent

DATA = Path(os.environ.get("RESEARCH_DATA", "/data"))
PASSWORD = os.environ.get("RESEARCH_PASSWORD", "")
PAGE = Path(__file__).with_name("index.html")
OFFICIALS = json.loads(Path(__file__).with_name("officials.json").read_text(encoding="utf-8"))
BY_ID = {official["id"]: official for official in OFFICIALS}
OUTCOMES = ("kept", "partly", "broken", "open")
MAX_QUESTION = 1000
MAX_WAITING = 10
jobs = queue.Queue()

SCHEMA = """
create table if not exists runs (
  id integer primary key, question text not null, official text not null default '', model text not null,
  status text not null, note text not null default '', created text not null
);
create table if not exists steps (
  id integer primary key, run integer not null references runs(id), value text not null
);
create index if not exists steps_run on steps(run);
create table if not exists findings (
  id integer primary key, run integer not null references runs(id),
  -- From the research. The quote and source never change after they are checked.
  quote text not null, url text not null, title text not null,
  government integer not null, retrieved text not null,
  -- Suggested by the research, then settled by the reviewer.
  official text not null, kind text not null, claim text not null, date text not null,
  promise integer references findings(id),
  -- Set only by the reviewer. Earlier and topic are a position that differs from an earlier one, and the
  -- issue both are about. Keep comments away from them, or older SQLite can't drop the columns.
  name text not null default '', status text not null default 'new', approved text not null default '',
  outcome text not null default '', second_review integer not null default 0,
  asked text not null default '', response text not null default '',
  earlier integer references findings(id), topic text not null default '',
  details text not null default '{}'
);
create index if not exists findings_run on findings(run);
"""


def query(sql, *values):
    """Run one statement in its own transaction and return its rows."""
    db = sqlite3.connect(DATA / "research.db", timeout=30)
    db.row_factory = sqlite3.Row
    try:
        with db:
            return [dict(row) for row in db.execute(sql, values)]
    finally:
        db.close()


def prepare():
    DATA.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DATA / "research.db")
    db.executescript(SCHEMA)
    # A database made by an older version lacks these.
    have = {column[1] for column in db.execute("pragma table_info(findings)")}
    for column, kind in {"earlier": "integer references findings(id)", "topic": "text not null default ''", "details": "text not null default '{}'"}.items():
        if column not in have:
            db.execute(f"alter table findings add column {column} {kind}")
    db.commit()
    db.close()
    query("update runs set status='failed', note='The service restarted during this run.' where status='running'")
    for run in query("select id from runs where status='waiting' order by id"):
        jobs.put(run["id"])


def work():
    """Do one run at a time, which keeps cost and rate limits predictable."""
    while True:
        run_id = jobs.get()
        try:
            research(run_id)
        except Exception as error:  # keep the queue alive whatever a run does
            print(f"Run {run_id} failed: {error!r}", file=sys.stderr, flush=True)
            note = str(error) if isinstance(error, agent.ResearchError) else "Something went wrong. See the service log."
            query("update runs set status='failed', note=? where id=?", note, run_id)


def research(run_id):
    query("update runs set status='running' where id=?", run_id)
    run = query("select question, official from runs where id=?", run_id)[0]
    question = run["question"]
    if run["official"]:
        who = BY_ID[run["official"]]
        names = " or ".join(dict.fromkeys((who["known_as"], who["name"])))
        question = f"This is about {names}, {who['office']}, Georgia.\n\n{question}"
    useful = query("select url, claim from findings where kind='source' and status='approved' order by id desc limit 30")
    if useful:
        question += "\n\nA reviewer marked these sites as useful. Try them first where they fit, then look further:\n"
        question += "\n".join(f"- {site['url']} ({site['claim']})" for site in useful)

    def report(kind, value):
        if kind == "step":
            query("insert into steps (run, value) values (?, ?)", run_id, value)
            return None
        fields = {**value, "run": run_id, "official": run["official"]}
        names = ", ".join(fields)
        marks = ", ".join("?" * len(fields))
        return query(f"insert into findings ({names}) values ({marks}) returning id", *fields.values())[0]["id"]

    note = agent.Research(question, report).run()
    query("update runs set status='done', note=? where id=?", note, run_id)


def read_run(run_id):
    rows = query("select * from runs where id=?", run_id)
    if not rows:
        return None
    steps = [step["value"] for step in query("select value from steps where run=? order by id", run_id)]
    return {**rows[0], "steps": steps, "findings": explain(query("select * from findings where run=? order by id", run_id))}


def host(url):
    return (urlsplit(url).hostname or "").removeprefix("www.")


def needs_second_site(matter, proof):
    """A matter is shown only with the official record itself or sources on two different sites."""
    return not json.loads(matter["details"]).get("record") and len({host(row["url"]) for row in [matter, *proof]}) < 2


def explain(rows):
    """Say on each approved matter why the public can't see it yet, if so."""
    for row in rows:
        if row["kind"] == "matter" and row["status"] == "approved":
            proof = query("select url from findings where promise=? and status='approved'", row["id"])
            if needs_second_site(row, proof):
                row["waiting"] = "Not public yet. Approve evidence from a second, independent site."
    return rows


def review(finding_id, sent):
    """Apply a reviewer's decision and return the finding. Raises ValueError with what is missing."""
    if not query("select id from findings where id=?", finding_id):
        return None
    decide(finding_id, sent)
    # A rating never outlives its evidence. It has to be reviewed again.
    query(
        """update findings set outcome='', second_review=0 where outcome<>'' and not exists
        (select 1 from findings proof where proof.promise=findings.id and proof.status='approved')"""
    )
    return explain(query("select * from findings where id=?", finding_id))[0]


def decide(finding_id, sent):
    text = {k: str(sent.get(k) or "").strip() for k in ("status", "official", "kind", "claim", "date", "outcome", "asked", "response", "topic")}
    promise, earlier = sent.get("promise") or None, sent.get("earlier") or None
    second = sent.get("second_review") is True
    sent_details = sent.get("details") if isinstance(sent.get("details"), dict) else {}
    details = {}
    before = query("select kind, quote from findings where id=?", finding_id)[0]
    evidence = query("select official from findings where promise=? and status='approved'", finding_id)
    later = query("select official, min(date) date from findings where earlier=? and status='approved' group by official", finding_id)

    if text["status"] not in ("new", "approved", "dismissed"):
        raise ValueError("Unknown decision.")
    if text["status"] != "approved":
        if evidence:
            raise ValueError("Withdraw the evidence for this first.")
        if later:
            raise ValueError("Withdraw the later statement that is compared with this one first.")
        query("update findings set status=?, approved='' where id=?", text["status"], finding_id)
        return

    if text["kind"] not in agent.KINDS:
        raise ValueError("Choose one of the types.")
    if text["official"] not in BY_ID and text["kind"] != "source":
        raise ValueError("Choose the official from the list.")
    if not 10 <= len(text["claim"]) <= 500:
        raise ValueError("Write the claim in 10 to 500 characters.")
    if text["date"] and not agent.is_date(text["date"]):
        raise ValueError("Enter a real date that is not in the future.")
    if evidence and (text["kind"] != before["kind"] or evidence[0]["official"] != text["official"]):
        raise ValueError("Withdraw the evidence for this before you change its type or official.")
    if later and (text["kind"] != "position" or later[0]["official"] != text["official"] or not "" < text["date"] < later[0]["date"]):
        raise ValueError("Withdraw the later statement compared with this one before you change its type, official or date.")
    if len(text["response"]) > 1000:
        raise ValueError("Keep the office's response under 1,000 characters.")
    if text["kind"] != "position" or not earlier:
        earlier, text["topic"] = None, ""
    if text["kind"] == "promise":
        promise = None
        if not text["date"]:
            raise ValueError("Enter the date the promise was made.")
        if text["outcome"]:
            if text["outcome"] not in OUTCOMES:
                raise ValueError("Unknown outcome.")
            if not evidence:
                raise ValueError("Approve at least one piece of evidence for this promise before you rate it.")
            if not second:
                raise ValueError("Someone with a different political viewpoint must review it before you rate it.")
            if not agent.is_date(text["asked"]):
                raise ValueError("Enter the date you asked the office to respond.")
    elif text["kind"] == "position":
        promise = None
        text["outcome"] = ""
        if not text["date"]:
            raise ValueError("Enter the date the statement was made.")
        if earlier is None:
            text.update(asked="", response="")
            second = False
        else:
            compared = query(
                "select date from findings where id=? and kind='position' and status='approved' and official=?", int(earlier), text["official"]
            )
            if not compared:
                raise ValueError("Approve the earlier statement first, for the same official.")
            if compared[0]["date"] >= text["date"]:
                raise ValueError("The statement you compare with must have an earlier date.")
            if not 3 <= len(text["topic"]) <= 100:
                raise ValueError("Name the issue in 3 to 100 characters, in neutral words.")
            if not second:
                raise ValueError("Someone with a different political viewpoint must review the comparison before it is shown.")
            if not agent.is_date(text["asked"]):
                raise ValueError("Enter the date you asked the office for its explanation.")
    elif text["kind"] == "matter":
        promise, text["outcome"] = None, ""
        details = {"stage": sent_details.get("stage"), "record": sent_details.get("record") is True}
        if details["stage"] not in agent.STAGES:
            raise ValueError("Choose how far the matter has gone.")
        if not text["date"]:
            raise ValueError("Enter the date of the latest step.")
        # An official ruling or charge speaks for itself. Everything else needs more care.
        if not details["record"] or details["stage"] in ("allegation", "investigation"):
            if not second:
                raise ValueError("Someone with a different political viewpoint must review this before it is shown.")
            if not agent.is_date(text["asked"]):
                raise ValueError("Enter the date you asked the office to respond.")
        elif text["asked"] and not agent.is_date(text["asked"]):
            raise ValueError("Enter a real date for the request to the office.")
    else:
        text.update(outcome="", asked="", response="")
        second = False
        if text["kind"] != "fact":
            promise = None
        if text["kind"] == "poll":
            details = agent.poll_details(sent_details)
            if not text["date"]:
                raise ValueError("Enter the last day of interviews.")
            if not agent.quote_has_result(before["quote"], details):
                raise ValueError("Both percentages must match the quote.")
        if promise is not None and not query(
            "select id from findings where id=? and id<>? and kind in ('promise', 'matter') and status='approved' and official=?",
            int(promise), finding_id, text["official"],
        ):
            raise ValueError("Approve the promise or matter first, for the same official.")
    query(
        """update findings set status='approved', official=?, name=?, kind=?, claim=?, date=?, promise=?, outcome=?,
        second_review=?, asked=?, response=?, earlier=?, topic=?, details=?, approved=case approved when '' then ? else approved end where id=?""",
        text["official"], BY_ID.get(text["official"], {}).get("name", ""), text["kind"], text["claim"], text["date"], promise, text["outcome"],
        second, text["asked"], text["response"], earlier, text["topic"], json.dumps(details), agent.today().isoformat(), finding_id,
    )


def published():
    """Approved findings for the public site.

    Evidence sits under its promise or matter, and an earlier position under the later one.
    Suggested sources, and matters that still need a second site, stay private.
    """
    rows = query("select * from findings where status='approved' and kind<>'source' order by date desc, id")
    hidden = {
        row["id"] for row in rows
        if row["kind"] == "matter" and needs_second_site(row, [r for r in rows if r["promise"] == row["id"]])
    }
    rows = [row for row in rows if row["id"] not in hidden and row["promise"] not in hidden]
    # The name was stored at approval, so the site can drop a finding if an office's id passes to someone else.
    fields = ("id", "official", "name", "kind", "claim", "quote", "url", "title", "date", "retrieved", "approved")
    shown = {row["id"]: {f: row[f] for f in fields} for row in rows}
    for row in rows:
        item = shown[row["id"]]
        if row["kind"] == "promise":
            proof = [shown[r["id"]] for r in rows if r["promise"] == row["id"]]
            item["evidence"] = proof
            item.update({f: row[f] for f in ("outcome", "asked", "response")})
        if row["kind"] == "matter":
            item["evidence"] = [shown[r["id"]] for r in rows if r["promise"] == row["id"]]
            item.update({f: row[f] for f in ("asked", "response")})
        if row["kind"] in ("matter", "poll"):
            item.update(json.loads(row["details"]))
        if row["earlier"]:
            item.update({f: row[f] for f in ("topic", "asked", "response")}, earlier=shown[row["earlier"]])
    nested = {row["earlier"] for row in rows}
    return [shown[r["id"]] for r in rows if not r["promise"] and r["id"] not in nested]


class Handler(BaseHTTPRequestHandler):
    timeout = 30

    def reply(self, status, body, kind="application/json", **headers):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("X-Robots-Tag", "noindex")
        for name, value in headers.items():
            self.send_header(name.replace("_", "-"), value)
        self.end_headers()
        self.wfile.write(data)

    def allowed(self):
        """Check the password. The user name is ignored."""
        scheme, _, token = self.headers.get("Authorization", "").partition(" ")
        try:
            given = base64.b64decode(token).partition(b":")[2]
        except ValueError:
            given = b""
        if scheme.lower() == "basic" and hmac.compare_digest(given, PASSWORD.encode()):
            return True
        self.reply(401, {"error": "Password needed."}, WWW_Authenticate='Basic realm="Georgia Record research"')
        return False

    def do_GET(self):
        if self.path == "/health":
            return self.reply(200, {"ok": True})
        if self.path == "/public/findings.json":
            return self.reply(200, published())
        if not self.allowed():
            return None
        if self.path == "/":
            return self.reply(200, PAGE.read_bytes(), "text/html; charset=utf-8")
        if self.path == "/api/runs":
            return self.reply(200, query("select id, question, official, status, created from runs order by id desc limit 200"))
        if self.path == "/api/officials":
            return self.reply(200, OFFICIALS)
        if self.path == "/api/approved":
            return self.reply(200, explain(query("select * from findings where status='approved' order by id desc")))
        match = re.fullmatch(r"/api/runs/(\d{1,15})", self.path)
        run = read_run(int(match[1])) if match else None
        return self.reply(200, run) if run else self.reply(404, {"error": "Not found."})

    def do_POST(self):
        if not self.allowed():
            return None
        # Another site cannot send this type without permission, so it can't act for the reviewer.
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, {"error": "Send JSON."})
        try:
            size = int(self.headers.get("Content-Length", ""))
            if not 0 < size <= 20_000:
                raise ValueError
            sent = json.loads(self.rfile.read(size))
            if not isinstance(sent, dict):
                raise ValueError
        except ValueError:
            return self.reply(400, {"error": "Send a JSON object."})
        if self.path == "/api/runs":
            return self.add_run(sent)
        match = re.fullmatch(r"/api/findings/(\d{1,15})", self.path)
        if not match:
            return self.reply(404, {"error": "Not found."})
        try:
            finding = review(int(match[1]), sent)
        except (TypeError, ValueError) as error:
            return self.reply(400, {"error": str(error)})
        return self.reply(200, finding) if finding else self.reply(404, {"error": "Not found."})

    def add_run(self, sent):
        question, official = str(sent.get("question") or "").strip(), str(sent.get("official") or "")
        if not 10 <= len(question) <= MAX_QUESTION:
            return self.reply(400, {"error": f"Write a question of 10 to {MAX_QUESTION} characters."})
        if official and official not in BY_ID:
            return self.reply(400, {"error": "Choose the official from the list."})
        if jobs.qsize() >= MAX_WAITING:
            return self.reply(429, {"error": "Too many runs are waiting. Try again when some finish."})
        run_id = query(
            "insert into runs (question, official, model, status, created) values (?, ?, ?, 'waiting', ?) returning id",
            question,
            official,
            agent.MODEL,
            datetime.now(timezone.utc).isoformat(timespec="seconds"),
        )[0]["id"]
        jobs.put(run_id)
        return self.reply(201, {"id": run_id})


def main():
    missing = [name for name in ("OLLAMA_API_KEY", "RESEARCH_PASSWORD") if not os.environ.get(name)]
    if missing:
        sys.exit("Set " + " and ".join(missing) + " before starting the research service.")
    prepare()
    threading.Thread(target=work, daemon=True).start()
    port = int(os.environ.get("PORT", "8090"))
    print(f"Research service on port {port}, model {agent.MODEL}", flush=True)
    ThreadingHTTPServer(("", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
