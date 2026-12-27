"""Private web service that queues research runs and keeps their findings."""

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

import agent

DATA = Path(os.environ.get("RESEARCH_DATA", "/data"))
PASSWORD = os.environ.get("RESEARCH_PASSWORD", "")
PAGE = Path(__file__).with_name("index.html")
MAX_QUESTION = 1000
MAX_WAITING = 10
jobs = queue.Queue()

SCHEMA = """
create table if not exists runs (
  id integer primary key, question text not null, model text not null,
  status text not null, note text not null default '', created text not null
);
create table if not exists events (
  id integer primary key, run integer not null references runs(id),
  kind text not null, value text not null
);
create index if not exists events_run on events(run);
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
    question = query("select question from runs where id=?", run_id)[0]["question"]

    def report(kind, value):
        query("insert into events (run, kind, value) values (?, ?, ?)", run_id, kind, json.dumps(value))

    note = agent.Research(question, report).run()
    query("update runs set status='done', note=? where id=?", note, run_id)


def read_run(run_id):
    rows = query("select * from runs where id=?", run_id)
    if not rows:
        return None
    events = query("select kind, value from events where run=? order by id", run_id)
    values = {
        kind: [json.loads(event["value"]) for event in events if event["kind"] == kind]
        for kind in ("step", "finding")
    }
    return {**rows[0], "steps": values["step"], "findings": values["finding"]}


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
        if not self.allowed():
            return None
        if self.path == "/":
            return self.reply(200, PAGE.read_bytes(), "text/html; charset=utf-8")
        if self.path == "/api/runs":
            return self.reply(200, query("select id, question, status, created from runs order by id desc limit 200"))
        match = re.fullmatch(r"/api/runs/(\d{1,15})", self.path)
        run = read_run(int(match[1])) if match else None
        return self.reply(200, run) if run else self.reply(404, {"error": "Not found."})

    def do_POST(self):
        if not self.allowed():
            return None
        if self.path != "/api/runs":
            return self.reply(404, {"error": "Not found."})
        # Another site cannot send this type without permission, so it can't start runs.
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, {"error": "Send JSON."})
        try:
            size = int(self.headers.get("Content-Length", ""))
            if not 0 < size <= 20_000:
                raise ValueError
            question = json.loads(self.rfile.read(size))["question"].strip()
        except (ValueError, KeyError, TypeError, AttributeError):
            return self.reply(400, {"error": "Send a question."})
        if not 10 <= len(question) <= MAX_QUESTION:
            return self.reply(400, {"error": f"Write a question of 10 to {MAX_QUESTION} characters."})
        if jobs.qsize() >= MAX_WAITING:
            return self.reply(429, {"error": "Too many runs are waiting. Try again when some finish."})
        run_id = query(
            "insert into runs (question, model, status, created) values (?, ?, 'waiting', ?) returning id",
            question,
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
