"""Run with: python alerts/test_alerts.py. Uses a temporary folder and sends no email."""

import contextlib
import json
import os
import re
import smtplib
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from datetime import datetime, timedelta
from http.server import ThreadingHTTPServer

folder = tempfile.TemporaryDirectory()
os.environ.update(
    ALERTS_DATA=folder.name, ALERTS_SECRET="s" * 40, ALERTS_SITE="https://record.test",
    ALERTS_FROM="Georgia Record <alerts@record.test>", ALERTS_POSTAL_ADDRESS="PO Box 1, Hogansville, GA 30230",
    SMTP_HOST="mail.test", SMTP_USER="u", SMTP_PASSWORD="p",
)  # fmt: skip

import digest  # noqa: E402
import server  # noqa: E402

MONDAY = datetime(2027, 1, 18, 9, tzinfo=server.GEORGIA)


def vote(id, chamber, day, motion, votes, **more):
    base = dict(id=id, b=chamber, t=day, q=motion, v=votes, a=100, z=70, res="Pass", r=1, k="x", u="", docs=[["HB 1", "A bill about roads", "https://www.legis.ga.gov/legislation/1"]])
    return {**base, **more}


PEOPLE = [["S1", "Zed Senator", "US Senate", "", "Democratic", "", "", []], ["S2", "Amy Senator", "US Senate", "", "Republican", "", "", []],
          ["H3", "Hal House", "US House", "3", "Republican", "", "", []], ["72", "Gail Georgia", "GA House", "72", "Democratic", "", "", []],
          ["71", "Gone Member", "GA House", "72", "Democratic", "", "Resigned", []]] + [[f"x{i}", f"Other {i}", "GA House", str(i + 100), "", "", "", []] for i in range(210)]  # fmt: skip
VOTES = [
    vote("v1", "GA House", "2027-01-13", "PASSAGE", {"72": "Y"}, a=170, z=2, docs=[["HB 1", "Easy <b>bill</b>", "https://www.legis.ga.gov/legislation/1"]]),
    vote("v2", "GA House", "2027-01-12", "PASSAGE", {"72": "N"}, a=91, z=85, docs=[["HB 2", "Close bill", "https://github.com/x/y.json"]]),
    vote("v3", "GA House", "2027-01-14", "Motion to table", {"72": "X"}),
    vote("v4", "US House", "2027-01-01", "On Passage", {"H3": "Y"}),
]
RECORDS = {
    "statewide": [["ga-governor", "Pat Governor", "Governor", "Democrat", ""]],
    "orders": [["2027-01-15", "Pat Governor", "01.15.27.01", "Order on flags", "x", "https://gov.georgia.gov/1.pdf"], ["2021-01-15", "Old", "1", "Old order", "x", ""]],
    "upcoming": [
        dict(date="2027-01-20", time="2 PM", chamber="GA House and Senate", kind="hearing", title="Joint budget hearing", place="Room 341", url="https://www.legis.ga.gov/schedule"),
        dict(date="2027-03-20", time="", chamber="GA House", kind="floor", title="Too far away", place="", url=""),
    ],
}


class Mail:
    """Stands in for the mail provider."""

    def __init__(self):
        self.sent, self.refuse, self.broken = [], set(), False

    @contextlib.contextmanager
    def __call__(self):
        if self.broken:
            raise smtplib.SMTPServerDisconnected("down")
        yield self

    def send_message(self, message):
        if message["To"] in self.refuse:
            raise smtplib.SMTPRecipientsRefused({message["To"]: (550, b"no")})
        self.sent.append(message)

    def rset(self):
        pass


def call(path, body=None, kind="application/json", raw=None):
    data = raw if raw is not None else json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(base + path, data, {"Content-Type": kind})
    opener = urllib.request.build_opener(type("Stay", (urllib.request.HTTPRedirectHandler,), {"redirect_request": lambda *a: None}))
    try:
        reply = opener.open(request)
    except urllib.error.HTTPError as error:
        reply = error
    return reply.status, json.loads(reply.read()), reply.headers


def link(message, kind):
    return re.search(rf"#alerts\?{kind}=([\w-]+)", message.get_body(("plain",)).get_content())[1]


class Alerts(unittest.TestCase):
    def setUp(self):
        server.attempts.clear()
        for table in ("people", "issues", "covered", "sent"):
            server.query(f"delete from {table}")
        self.mail = server.mail_server = Mail()
        self.site = {"votes": {"people": PEOPLE, "votes": list(VOTES)}, "records": RECORDS, "status": {"votes": {"ok": time.time()}}}
        server.read_records = lambda name: self.site[name]
        server.DAILY_LIMIT = 100
        server.time.sleep = lambda s: None

    def join(self, email="a@b.co", seats=("GA House 72",)):
        self.assertEqual(call("/alerts/join", {"email": email, "seats": list(seats)})[:2], (200, {"ok": True}))
        token = link(self.mail.sent.pop(), "c")
        status, body, _ = call("/alerts/confirm", {"token": token})
        self.assertEqual(status, 200)
        server.query("update people set confirmed='2027-01-01T00:00:00-0500' where email=?", email)
        return body["me"]["token"]

    def week(self, when=MONDAY):
        self.mail.sent.clear()
        server.send_weekly(when)
        return self.mail.sent

    def text(self, message):
        return message.get_body(("plain",)).get_content()

    def test_nothing_is_sent_without_confirming(self):
        call("/alerts/join", {"email": "a@b.co", "seats": ["GA House 72"]})
        self.assertEqual(self.week(), [])

    def test_weekly_email(self):
        self.join(seats=("GA House 72", "Governor", "US Senate"))
        (m,) = self.week()
        text, page = self.text(m), m.get_body(("html",)).get_content()
        order = [text.index(x) for x in ("Pat Governor", "Order on flags", "Amy Senator", "Zed Senator", "Gail Georgia", "Nay. HB 2: Close bill", "Yea. HB 1: Easy", "COMING UP", "Joint budget hearing")]
        self.assertEqual(order, sorted(order))
        self.assertIn("Passed, 91 to 85", text)
        self.assertIn("1 vote on amendments, nominations or procedure", text)
        self.assertIn("not voting on 1 of 3 votes", text)
        for absent in ("Gone Member", "Old order", "Too far away", "github.com"):
            self.assertNotIn(absent, text)
        self.assertIn("Easy &lt;b&gt;bill&lt;/b&gt;", page)
        self.assertNotIn("<img", page)
        self.assertIn("PO Box 1", text)
        self.assertEqual(m["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click")
        self.assertEqual(self.week(), [])  # Never twice.

    def test_late_votes_go_in_the_next_email_once(self):
        self.join()
        self.week()
        self.site["votes"]["votes"].append(vote("late", "GA House", "2027-01-11", "PASSAGE", {"72": "Y"}, docs=[["HB 9", "Late bill", ""]]))
        (m,) = self.week(MONDAY + timedelta(days=7))
        self.assertIn("Late bill", self.text(m))
        self.assertNotIn("Close bill", self.text(m))
        self.site["records"] = {**RECORDS, "upcoming": []}
        self.assertEqual(self.week(MONDAY + timedelta(days=14)), [])  # Nothing new, nothing sent.

    def test_new_officeholder_is_followed(self):
        self.join()
        self.week()
        self.site["votes"] = {
            "people": [["99", "New Member", "GA House", "72", "Republican", "", "", []]] + PEOPLE[4:],
            "votes": [vote("n1", "GA House", "2027-01-20", "PASSAGE", {"99": "Y"})],
        }
        (m,) = self.week(MONDAY + timedelta(days=7))
        self.assertIn("New Member", self.text(m))

    def test_stale_records_hold_the_email(self):
        self.join()
        self.site["status"]["votes"]["ok"] = time.time() - 9 * 86400
        with self.assertRaises(ValueError):
            self.week()
        self.site["status"]["votes"]["ok"] = time.time()
        self.assertEqual(len(self.week(MONDAY + timedelta(days=1))), 1)

    def test_people_who_join_midweek_wait_for_the_next_one(self):
        self.join()
        server.query("update people set confirmed=?", server.stamp(MONDAY))
        self.assertEqual(self.week(MONDAY + timedelta(hours=3)), [])
        self.site["votes"]["votes"].append(vote("n", "GA House", "2027-01-20", "PASSAGE", {"72": "Y"}))
        self.assertEqual(len(self.week(MONDAY + timedelta(days=7))), 1)

    def test_daily_limit_carries_over(self):
        for i in range(4):
            self.join(f"p{i}@b.co")
        server.query("delete from sent")
        server.DAILY_LIMIT = 3  # 80% is two
        first = [m["To"] for m in self.week()]
        self.assertEqual(self.week(), [])
        server.query("delete from sent")
        second = [m["To"] for m in self.week(MONDAY + timedelta(days=1))]
        self.assertEqual((len(first), len(set(first + second))), (2, 4))

    def test_refused_addresses(self):
        for i in range(3):
            self.join(f"p{i}@b.co")
        self.mail.refuse = {"p1@b.co"}
        for n in range(4):
            self.site["votes"]["votes"].append(vote(f"w{n}", "GA House", (MONDAY + timedelta(days=7 * n - 1)).date().isoformat(), "PASSAGE", {"72": "Y"}))
            self.assertEqual([m["To"] for m in self.week(MONDAY + timedelta(days=7 * n))], ["p0@b.co", "p2@b.co"])
        self.assertEqual(server.one("select refused from people where email='p1@b.co'")["refused"], 3)

    def test_account_trouble_is_not_blamed_on_people(self):
        for i in range(6):
            self.join(f"p{i}@b.co")
        self.mail.refuse = {f"p{i}@b.co" for i in range(6)}
        with self.assertRaises(smtplib.SMTPRecipientsRefused):
            self.week()
        self.mail.refuse = set()
        self.assertEqual(len(self.week()), 6)

    def test_mail_outage_retries(self):
        self.join()
        self.mail.broken = True
        with self.assertRaises(smtplib.SMTPException):
            self.week()
        self.mail.broken = False
        self.assertEqual(len(self.week()), 1)

    def test_change_and_unsubscribe(self):
        token = self.join()
        self.assertEqual(call("/alerts/mine", {"token": token})[1]["me"]["email"], "a•••@b.co")
        self.assertEqual(call("/alerts/change", {"token": token, "seats": ["US House 3"]})[1]["me"]["seats"], ["US House 3"])
        status, _, headers = call(f"/alerts/unsubscribe?t={token}")
        self.assertEqual((status, headers["Location"]), (302, f"https://record.test/#alerts?t={token}"))
        self.assertTrue(server.query("select * from people"))  # Opening the link changes nothing.
        self.assertEqual(call(f"/alerts/unsubscribe?t={token}", raw=b"List-Unsubscribe=One-Click", kind="application/x-www-form-urlencoded")[0], 200)
        self.assertEqual(server.query("select * from people"), [])
        self.assertEqual(call("/alerts/mine", {"token": token})[0], 404)
        self.assertNotEqual(self.join(), token)

    def test_existing_address_is_not_revealed_or_changed(self):
        self.join()
        self.assertEqual(call("/alerts/join", {"email": "A@b.co", "seats": ["US House 5"]})[:2], (200, {"ok": True}))
        self.assertIn("already", self.mail.sent[-1]["Subject"])
        self.assertEqual(json.loads(server.one("select seats from people")["seats"]), ["GA House 72"])
        count = len(self.mail.sent)
        self.assertEqual(call("/alerts/join", {"email": "a@b.co", "seats": ["US House 5"]})[:2], (200, {"ok": True}))
        self.assertEqual(len(self.mail.sent), count)  # Two a day for one address.

    def test_tokens(self):
        token = self.join()
        for bad in ("", None, "1", token[:-1] + ("0" if token[-1] != "0" else "1"), token.replace("-", "é-"), "9" * 30):
            self.assertEqual(call("/alerts/mine", {"token": bad})[0], 404, bad)
        self.assertEqual(call("/alerts/confirm", {"token": token})[0], 404)  # Each link has one purpose.

    def test_new_sign_up_replaces_the_first_link(self):
        call("/alerts/join", {"email": "a@b.co", "seats": ["GA House 72"]})
        old = link(self.mail.sent[-1], "c")
        call("/alerts/join", {"email": "a@b.co", "seats": ["GA House 73"]})
        self.assertEqual(call("/alerts/confirm", {"token": old})[0], 404)

    def test_unconfirmed_are_erased(self):
        call("/alerts/join", {"email": "a@b.co", "seats": ["GA House 72"]})
        self.join("c@d.co")
        server.query("update people set created='2020-01-01T00:00:00-0500'")
        server.tidy()
        self.assertEqual([p["email"] for p in server.query("select email from people")], ["c@d.co"])

    def test_bad_requests(self):
        for email in ("x", "a@b", "a@b.co\nBcc: c@d.co", "a b@c.co", "a@b.co,c@d.co", None, "é@b.co"):
            self.assertEqual(call("/alerts/join", {"email": email, "seats": ["US Senate"]})[0], 400, email)
        for seats in ([], ["GA House 181"], ["US House 0"], ["Mayor"], "US Senate", [3], [f"GA House {i}" for i in range(1, 30)]):
            self.assertEqual(call("/alerts/join", {"email": "a@b.co", "seats": seats})[0], 400, seats)
        self.assertEqual(call("/alerts/join", raw=b"{}", kind="text/plain")[0], 415)
        self.assertEqual(call("/alerts/join", raw=b"x" * 7000)[0], 413)
        self.assertEqual(self.mail.sent, [])

    def test_schedule(self):
        due = server.scheduled(MONDAY)
        self.assertEqual((due.hour, due.date()), (7, MONDAY.date()))
        self.assertEqual(server.scheduled(MONDAY.replace(hour=6)).date(), MONDAY.date() - timedelta(days=7))
        self.assertEqual(server.scheduled(MONDAY + timedelta(days=6)).date(), MONDAY.date())
        self.join()
        self.assertEqual(self.week(MONDAY + timedelta(days=6)), [])  # Too late for this week.


server.prepare()
web = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
threading.Thread(target=web.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{web.server_port}"

if __name__ == "__main__":
    unittest.main()
