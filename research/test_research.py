"""Test the research service against a stand-in for Ollama. Needs no key."""

import base64
import json
import os
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

os.environ.update(OLLAMA_API_KEY="test-key", RESEARCH_PASSWORD="open sesame")
folder = tempfile.TemporaryDirectory()
os.environ["RESEARCH_DATA"] = folder.name

import agent  # noqa: E402
import server  # noqa: E402

PAGE_URL = "https://www.legis.ga.gov/minutes"
PAGE = "# Minutes\n\nThe **Senate** adopted the [amendment](https://x.test/a) by a vote of 33\u201322 on the governor\u2019s bill."
QUOTE = "The Senate adopted the amendment by a vote of 33-22 on the governor's bill."


class FakeOllama(BaseHTTPRequestHandler):
    script = []  # one reply per chat request: tool calls, or a closing note
    requests = []
    failures = []  # statuses to answer before behaving

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        FakeOllama.requests.append((self.path, dict(self.headers), body))
        if FakeOllama.failures:
            return self.send(FakeOllama.failures.pop(0), b'{"error": "busy"}')
        if self.path == "/api/web_search":
            found = {"results": [{"title": "Minutes", "url": PAGE_URL, "content": "snippet"}]}
            return self.send(200, json.dumps(found).encode())
        if self.path == "/api/web_fetch":
            if "missing" in body["url"]:
                return self.send(404, b'{"error": "no results"}')
            text = PAGE if body["url"] == PAGE_URL else "word " * 10_000
            return self.send(200, json.dumps({"title": "Minutes", "content": text, "links": None}).encode())
        reply = FakeOllama.script.pop(0)
        if callable(reply):
            reply = reply(body)
        if isinstance(reply, str):
            parts = [{"message": {"thinking": "hm"}}, {"message": {"content": reply[:3]}}, {"message": {"content": reply[3:]}}]
        else:
            parts = [{"message": {"tool_calls": [{"function": {"name": n, "arguments": a}}]}} for n, a in reply]
        parts.append({"message": {"content": ""}, "done": True, "done_reason": "stop"})
        return self.send(200, "".join(json.dumps(part) + "\n" for part in parts).encode())

    def send(self, status, data):
        self.send_response(status)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


def start(handler):
    web = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=web.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{web.server_port}"


agent.HOST = start(FakeOllama)
agent.RETRY_DELAYS = (0, 0)


class AgentTest(unittest.TestCase):
    def setUp(self):
        FakeOllama.script, FakeOllama.requests, FakeOllama.failures = [], [], []
        self.events = []

    def run_script(self, *script):
        FakeOllama.script = list(script)

        def report(kind, value):
            self.events.append((kind, value))
            return len(self.events)

        run = agent.Research("Who voted?", report)
        return run.run()

    def findings(self):
        return [value for kind, value in self.events if kind == "finding"]

    def tool_replies(self):
        chats = [body for path, _, body in FakeOllama.requests if path == "/api/chat"]
        return [json.loads(m["content"]) for m in chats[-1]["messages"] if m["role"] == "tool"]

    def test_finds_reads_and_saves(self):
        note = self.run_script(
            [("search_web", {"query": "vote"})],
            [("open_page", {"url": PAGE_URL + "#top"})],
            [("save_finding", {"claim": "The amendment passed 33-22.", "url": PAGE_URL, "quote": QUOTE, "date": "2026-03-01"})],
            "Nothing else found.",
        )
        self.assertEqual(note, "Nothing else found.")
        [finding] = self.findings()
        self.assertEqual((finding["url"], finding["date"], finding["government"]), (PAGE_URL, "2026-03-01", True))
        for path, headers, body in FakeOllama.requests:
            self.assertEqual(headers["Authorization"], "Bearer test-key")
            if path == "/api/chat":
                self.assertEqual(body["model"], "deepseek-v4.1-flash:1214")

    def test_refuses_unsupported_findings(self):
        def save(**changes):
            return ("save_finding", {"claim": "A claim.", "url": PAGE_URL, "quote": QUOTE, **changes})

        self.run_script(
            [save()],  # not opened yet
            [("open_page", {"url": PAGE_URL})],
            [
                save(quote="The Senate rejected the amendment by a vote of 33-22"),
                save(quote="Senate adopted"),
                save(quote="adopted the amendment by a vote of 3"),  # cuts a number short
                save(url="https://other.test/"),
                save(url="javascript:alert(1)"),
                save(claim=" "),
            ],
            [save(), save()],
            "Done.",
        )
        replies = self.tool_replies()
        self.assertEqual([("error" in r) for r in replies], [True, False] + [True] * 6 + [False, True])
        self.assertEqual(len(self.findings()), 1)

    def test_promises_need_a_date_and_evidence_needs_a_promise(self):
        def save(**changes):
            return ("save_finding", {"claim": "A claim.", "url": PAGE_URL, "quote": QUOTE, **changes})

        self.run_script(
            [("open_page", {"url": PAGE_URL})],
            [
                save(kind="promise"),
                save(kind="promise", date="2099-01-01"),
                save(claim="Evidence.", promise=2),
                save(kind="promise", date="2022-05-01"),  # the second event, so number 2
                save(claim="Evidence.", promise=2),
                save(kind="rumor"),
            ],
            "Done.",
        )
        self.assertEqual([("error" in r) for r in self.tool_replies()], [False, True, True, True, False, False, True])
        self.assertEqual([(f["kind"], f["promise"]) for f in self.findings()], [("promise", None), ("fact", 2)])

    def test_bad_calls_do_not_end_the_run(self):
        self.run_script(
            [("open_page", {"url": "https://missing.test/"}), ("open_page", {}), ("shell", {"x": 1}),
             ("open_page", {"url": PAGE_URL, "start": "x"}), ("search_web", {"query": ""})],
            "Done.",
        )
        self.assertTrue(all("error" in reply for reply in self.tool_replies()))

    def test_long_page_is_read_in_parts(self):
        url = "https://long.test/"
        self.run_script([("open_page", {"url": url})], [("open_page", {"url": url, "start": 30_000})], "Done.")
        first, second = self.tool_replies()
        self.assertEqual((first["next_start"], second["next_start"]), (30_000, None))
        self.assertEqual(sum(path == "/api/web_fetch" for path, _, _ in FakeOllama.requests), 1)

    def test_retries_then_reports(self):
        FakeOllama.failures = [429, 503]
        self.assertEqual(self.run_script("Done."), "Done.")
        FakeOllama.failures = [500, 500, 500]
        with self.assertRaisesRegex(agent.ResearchError, "500"):
            self.run_script("Done.")
        FakeOllama.failures = [401]
        with self.assertRaisesRegex(agent.ResearchError, "OLLAMA_API_KEY"):
            self.run_script("Done.")

    def test_stops_at_the_turn_limit(self):
        note = self.run_script(*[[("search_web", {"query": "again"})]] * agent.MAX_TURNS)
        self.assertIn("step limit", note)

    def test_government_label(self):
        for url, expected in {
            "https://ethics.ga.gov/x": True,
            "https://www.troup.k12.ga.us/": True,
            "https://ga.gov.example.com/": False,
            "https://notgov/": False,
        }.items():
            self.assertEqual(agent.is_government(url), expected, url)


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server.Handler.log_message = lambda *args: None
        server.prepare()
        threading.Thread(target=server.work, daemon=True).start()
        cls.url = start(server.Handler)

    def call(self, path, body=None, password="open sesame", kind="application/json"):
        headers = {"Content-Type": kind}
        if password is not None:
            headers["Authorization"] = "Basic " + base64.b64encode(f"brian:{password}".encode()).decode()
        data = json.dumps(body).encode() if body is not None else None
        try:
            with urllib.request.urlopen(urllib.request.Request(self.url + path, data, headers)) as response:
                raw = response.read()
                return response.status, json.loads(raw) if path != "/" else raw
        except urllib.error.HTTPError as error:
            return error.code, json.loads(error.read())

    def finish(self, run_id):
        for _ in range(100):
            run = self.call(f"/api/runs/{run_id}")[1]
            if run["status"] in ("done", "failed"):
                return run
            time.sleep(0.05)
        self.fail("The run did not finish.")

    def test_password(self):
        for password in (None, "", "wrong"):
            for path, body in (("/", None), ("/api/runs", None), ("/api/runs", {"question": "Who voted for it?"})):
                self.assertEqual(self.call(path, body, password)[0], 401)
        self.assertEqual(self.call("/health", password=None)[0], 200)
        self.assertEqual(self.call("/")[0], 200)

    def test_rejects_bad_requests(self):
        self.assertEqual(self.call("/api/runs", {"question": "Who voted for it?"}, kind="text/plain")[0], 415)
        for body in ({}, [], {"question": 5}, {"question": "short"}, {"question": "x" * 1001}, {"question": "Who voted for it?", "official": "nobody"}):
            self.assertEqual(self.call("/api/runs", body)[0], 400)
        self.assertEqual(self.call("/api/runs/999")[0], 404)
        self.assertEqual(self.call("/api/runs/../server.py")[0], 404)

    def test_run_is_stored(self):
        FakeOllama.failures = []
        FakeOllama.script = [
            [("open_page", {"url": PAGE_URL}), ("save_finding", {"claim": "It passed.", "url": PAGE_URL, "quote": QUOTE})],
            "Nothing unclear.",
        ]
        status, created = self.call("/api/runs", {"question": "Who voted for the amendment?"})
        self.assertEqual(status, 201)
        run = self.finish(created["id"])
        self.assertEqual((run["status"], run["note"], len(run["findings"])), ("done", "Nothing unclear.", 1))
        self.assertIn(created["id"], [r["id"] for r in self.call("/api/runs")[1]])

    def test_failed_run_keeps_the_queue_alive(self):
        FakeOllama.failures = [401]
        FakeOllama.script = ["Fine."]
        first = self.call("/api/runs", {"question": "This one will fail."})[1]["id"]
        self.assertEqual(self.finish(first)["status"], "failed")
        second = self.call("/api/runs", {"question": "This one will finish."})[1]["id"]
        self.assertEqual(self.finish(second)["status"], "done")

    def add_findings(self):
        """Run research that saves a promise and its evidence. Return both ids."""
        FakeOllama.failures = []
        save = {"url": PAGE_URL, "quote": QUOTE}
        FakeOllama.script = [
            [("open_page", {"url": PAGE_URL}), ("save_finding", {**save, "claim": "Promised a vote.", "kind": "promise", "date": "2022-05-01"})],
            lambda body: [("save_finding", {**save, "claim": "The vote was held.", "promise": json.loads(body["messages"][-1]["content"])["saved"]})],
            "Done.",
        ]
        run_id = self.call("/api/runs", {"question": "What was promised?", "official": "O000174"})[1]["id"]
        run = self.finish(run_id)
        asked = [body for path, _, body in FakeOllama.requests if path == "/api/chat"][-1]["messages"][1]["content"]
        self.assertIn("Jon Ossoff, U.S. Senate", asked)
        promise, evidence = run["findings"]
        self.assertEqual(evidence["promise"], promise["id"])
        return promise, evidence

    def public(self):
        return self.call("/public/findings.json", password=None)[1]

    def test_only_approved_findings_are_public(self):
        promise, evidence = self.add_findings()
        before = self.public()

        def decide(finding, status="approved", **changes):
            return self.call(f"/api/findings/{finding['id']}", {**finding, "status": status, **changes})

        def shown():
            return [f for f in self.public() if f["id"] in (promise["id"], evidence["id"])]

        self.assertEqual(shown(), [])
        self.assertEqual(decide(evidence)[0], 400)  # its promise is not approved
        for bad in ({"official": "nobody"}, {"claim": "x"}, {"date": ""}, {"date": "2099-01-01"}, {"date": "2022-02-31"}, {"kind": "x"}):
            self.assertEqual(decide(promise, **bad)[0], 400, bad)
        self.assertEqual(self.call(f"/api/findings/{promise['id']}", {**promise, "status": "approved"}, "wrong")[0], 401)
        self.assertEqual(shown(), [])

        self.assertEqual(decide(promise, quote="Something else entirely")[1]["quote"], QUOTE)
        [public] = shown()
        self.assertEqual((public["name"], public["outcome"], public["evidence"]), ("Jon Ossoff", "", []))

        rating = {"outcome": "kept", "second_review": True, "asked": "2026-12-01", "response": "We agree."}
        self.assertEqual(decide(promise, **rating)[0], 400)  # no evidence yet
        self.assertEqual(decide(evidence)[0], 200)
        for name, bad in {"outcome": "great", "second_review": False, "asked": ""}.items():
            self.assertEqual(decide(promise, **{**rating, name: bad})[0], 400, name)
        self.assertEqual(decide(promise, **rating)[0], 200)
        [public] = shown()
        self.assertEqual((public["outcome"], public["response"], len(public["evidence"])), ("kept", "We agree.", 1))

        self.assertEqual(decide(promise, "new")[0], 400)  # evidence is still attached
        self.assertEqual(decide(promise, kind="fact")[0], 400)
        self.assertEqual(decide(evidence, "dismissed")[0], 200)
        self.assertEqual(shown()[0]["outcome"], "")
        self.assertEqual(decide(promise, "new")[0], 200)
        self.assertEqual(self.public(), before)

    def test_position_changes_need_both_statements_and_a_review(self):
        FakeOllama.failures = []
        save = {"url": PAGE_URL, "quote": QUOTE, "kind": "position"}
        FakeOllama.script = [
            [("open_page", {"url": PAGE_URL}),
             ("save_finding", {**save, "claim": "No date given."}),
             ("save_finding", {**save, "claim": "Supported the bill.", "date": "2020-05-01"}),
             ("save_finding", {**save, "claim": "Opposed the bill.", "date": "2024-05-01"})],
            "Done.",
        ]
        run_id = self.call("/api/runs", {"question": "Did the position change?", "official": "C001103"})[1]["id"]
        early, late = self.finish(run_id)["findings"]
        before = self.public()

        def decide(finding, status="approved", **changes):
            return self.call(f"/api/findings/{finding['id']}", {**finding, "status": status, **changes})[0]

        link = {"earlier": early["id"], "topic": "The bill", "second_review": True, "asked": "2026-12-01", "response": "The bill changed."}
        self.assertEqual(decide(late, **link), 400)  # the earlier statement is not approved
        self.assertEqual(decide(early), 200)
        for name, bad in {"topic": "", "second_review": False, "asked": "", "date": "2020-05-01", "official": "O000174"}.items():
            self.assertEqual(decide(late, **{**link, name: bad}), 400, name)
        self.assertEqual(decide(late, **link), 200)
        [shown] = [f for f in self.public() if f["id"] in (early["id"], late["id"])]
        self.assertEqual((shown["topic"], shown["response"], shown["earlier"]["claim"]), ("The bill", "The bill changed.", "Supported the bill."))
        self.assertEqual(decide(early, "new"), 400)  # still compared
        self.assertEqual(decide(early, date="2025-01-01"), 400)
        self.assertEqual(decide(early, kind="fact"), 400)
        self.assertEqual(decide(late), 200)  # unlinked, so both show on their own
        self.assertEqual(sum(f["id"] in (early["id"], late["id"]) for f in self.public()), 2)
        self.assertEqual((decide(late, "new"), decide(early, "new")), (200, 200))
        self.assertEqual(self.public(), before)

    def test_old_database_gains_the_position_columns(self):
        server.query("alter table findings drop column earlier")
        server.query("alter table findings drop column topic")
        server.prepare()
        self.assertEqual(server.query("select earlier, topic from findings where id=0"), [])

    def test_restart(self):
        sql = "insert into runs (question, model, status, created) values ('q', 'm', ?, 'now') returning id"
        running = server.query(sql, "running")[0]["id"]
        server.prepare()
        self.assertEqual(self.finish(running)["status"], "failed")


if __name__ == "__main__":
    unittest.main()
