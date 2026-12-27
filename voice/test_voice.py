"""Run with: python voice/test_voice.py. Uses a temporary folder and never calls the Census Bureau."""

import base64
import json
import os
import sqlite3
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from datetime import timedelta
from http.server import ThreadingHTTPServer
from pathlib import Path

folder = tempfile.TemporaryDirectory()
os.environ.update(VOICE_DATA=folder.name, VOICE_SECRET="s" * 40, VOICE_ADMIN_PASSWORD="letters-letters")

import server  # noqa: E402

PASSWORD = "correct horse battery"
real_today = server.today


def census(street, city, zip_code):
    """Same shape as the Census reply. Street numbers from 900 sit in another set of districts."""
    if "PO Box" in street:
        return {"result": {"addressMatches": []}}
    far = int(street.split()[0]) >= 900
    return {"result": {"addressMatches": [{
        "matchedAddress": f"{street}, {city}, GA, {zip_code}".upper(),
        "addressComponents": {"state": "GA"},
        "geographies": {
            "119th Congressional Districts": [{"CD119": "99", "GEOID": "1399"}],
            "120th Congressional Districts": [{"CD120": "05" if far else "03", "CDSESSN": "120"}],
            "2026 State Legislative Districts - Upper": [{"SLDU": "036" if far else "029", "LSY": "2026"}],
            "2026 State Legislative Districts - Lower": [{"SLDL": "058" if far else "072", "LSY": "2026"}],
        },
    }]}}


class Person:
    def __init__(self):
        self.cookie = ""

    def call(self, path, body=None, kind="application/json", auth=None):
        request = urllib.request.Request(base + path, json.dumps(body).encode() if body is not None else None)
        request.add_header("Content-Type", kind)
        request.add_header("Cookie", self.cookie)
        if auth:
            request.add_header("Authorization", "Basic " + base64.b64encode(f"x:{auth}".encode()).decode())
        try:
            reply = urllib.request.urlopen(request)
        except urllib.error.HTTPError as error:
            reply = error
        if reply.headers.get("Set-Cookie"):
            self.cookie = reply.headers["Set-Cookie"].split(";")[0]
        data = reply.read()
        return reply.status, json.loads(data) if "json" in reply.headers["Content-Type"] else data


def mail(purpose="address"):
    """Mail the newest waiting letter and return its code."""
    letters = Person().call("/voice/admin/letters", auth="letters-letters")[1]["letters"]
    letter = [x for x in letters if x["purpose"] == purpose][-1]
    Person().call("/voice/admin/letters", {"id": letter["id"], "action": "mailed"}, auth="letters-letters")
    return letter["code"]


def home(street="10 Main St", **more):
    return {"street": street, "city": "Hogansville", "zip": "30230", **more}


def resident(name, street, unit=""):
    p = Person()
    assert p.call("/voice/join", {"name": name, "password": PASSWORD})[0] == 200
    status, reply = p.call("/voice/address", home(street, unit=unit))
    assert status == 200, reply
    assert p.call("/voice/confirm", {"code": mail()})[1]["me"]["verified"]
    return p


class VoiceTest(unittest.TestCase):
    def setUp(self):
        server.fetch_location = census
        server.today = real_today
        server.attempts.clear()
        server.query("delete from accounts")
        server.query("delete from published")

    def test_only_confirmed_residents_can_answer(self):
        p = Person()
        answer = {"measure": "2025-2026:hb974", "value": "support"}
        self.assertEqual(p.call("/voice/position", answer)[0], 401)
        self.assertEqual(p.call("/voice/join", {"name": "ann", "password": "short"})[0], 400)
        self.assertEqual(p.call("/voice/join", {"name": "ann", "password": PASSWORD})[0], 200)
        self.assertEqual(Person().call("/voice/join", {"name": "ANN", "password": PASSWORD})[0], 409)
        self.assertEqual(p.call("/voice/position", answer)[0], 403)
        self.assertEqual(p.call("/voice/address", home("PO Box 4"))[0], 422)
        self.assertEqual(p.call("/voice/address", home())[0], 200)
        self.assertEqual(p.call("/voice/address", home())[0], 429)
        # A code that has not been mailed does not work yet.
        letter = server.one("select * from letters")
        self.assertEqual(p.call("/voice/confirm", {"code": letter["code"]})[0], 403)
        code = mail()
        # Mailing erases the address and the readable code.
        letter = server.one("select * from letters")
        self.assertIsNone(letter["address"])
        self.assertIsNone(letter["code"])
        status, reply = p.call("/voice/confirm", {"code": f" {code[:5].lower()}-{code[5:]} "})
        self.assertEqual(status, 200, reply)
        self.assertEqual(reply["me"]["areas"], ["GA", "US House 3", "GA Senate 29", "GA House 72"])
        self.assertEqual(p.call("/voice/position", answer)[0], 200)
        self.assertEqual(p.call("/voice/confirm", {"code": code})[0], 403)
        # Changing and removing an answer keeps at most one.
        self.assertEqual(p.call("/voice/position", {**answer, "value": "oppose"})[1]["me"]["positions"], {"2025-2026:hb974": "oppose"})
        self.assertEqual(p.call("/voice/position", {**answer, "value": ""})[1]["me"]["positions"], {})
        self.assertEqual(p.call("/voice/position", {**answer, "value": "maybe"})[0], 400)
        for path in Path(folder.name).iterdir():
            self.assertNotIn(b"MAIN ST", path.read_bytes())

    def test_ratings_need_the_right_district(self):
        p = resident("bob", "20 Main St")
        rate = {"official": "S1:jansmith", "area": "US House 3", "issue": "health", "value": "approve"}
        self.assertEqual(p.call("/voice/rating", rate)[1]["me"]["ratings"], {"S1:jansmith|health": "approve"})
        self.assertEqual(p.call("/voice/rating", {**rate, "area": "US House 5"})[0], 403)

    def test_wrong_codes_run_out(self):
        p = Person()
        p.call("/voice/join", {"name": "cat", "password": PASSWORD})
        p.call("/voice/address", home())
        code = mail()
        for _ in range(server.CODE_TRIES):
            self.assertEqual(p.call("/voice/confirm", {"code": "AAAAAAAAAA"})[0], 403)
        self.assertEqual(p.call("/voice/confirm", {"code": code})[0], 403)

    def test_code_expires(self):
        p = Person()
        p.call("/voice/join", {"name": "cyn", "password": PASSWORD})
        p.call("/voice/address", home())
        code = mail()
        server.query("update letters set mailed=?", server.days_ago(server.CODE_DAYS + 1))
        self.assertEqual(p.call("/voice/confirm", {"code": code})[0], 403)

    def test_one_home_has_a_limit(self):
        for i in range(server.PER_HOME):
            resident(f"home{i}", "30 Main St", ["Apt 4B", "#4b", "unit 4-B", "4B"][i])
        server.attempts.clear()
        p = Person()
        p.call("/voice/join", {"name": "extra", "password": PASSWORD})
        self.assertEqual(p.call("/voice/address", home("30 Main St", unit="Apt. 4B"))[0], 409)
        self.assertEqual(p.call("/voice/address", home("30 Main St", unit="5"))[0], 200)
        letters = p.call("/voice/admin/letters", auth="letters-letters")[1]["letters"]
        self.assertEqual(letters[-1]["nearby"], server.PER_HOME)

    def test_small_groups_stay_hidden_and_counts_are_exact(self):
        people = []
        for i in range(11):
            server.attempts.clear()
            people.append(resident(f"res{i}", f"{100 + i if i < 9 else 900 + i} Oak St"))
        rate = {"official": "S1:jansmith", "area": "US House 3", "issue": "health"}
        for i, p in enumerate(people):
            p.call("/voice/position", {"measure": "119:hr1", "value": "support" if i < 7 else "oppose"})
            if i < 9:
                p.call("/voice/rating", {**rate, "value": "approve"})
        found = Person().call("/voice/results")[1]
        self.assertEqual(found["residents"], {"GA": 11})
        self.assertEqual(found["positions"], {"GA": {"119:hr1": [7, 4]}})
        self.assertEqual(found["ratings"], {})
        # Published counts hold still for the day, then drop an erased account.
        people[0].call("/voice/erase", {"password": PASSWORD})
        self.assertEqual(Person().call("/voice/results")[1]["residents"], {"GA": 11})
        server.today = lambda: real_today() + timedelta(days=1)
        self.assertEqual(Person().call("/voice/results")[1]["positions"], {"GA": {"119:hr1": [6, 4]}})
        # A year later nobody counts until they confirm again.
        server.today = lambda: real_today() + timedelta(days=366)
        self.assertEqual(Person().call("/voice/results")[1]["residents"], {})

    def test_moving_drops_ratings_for_the_old_district(self):
        p = resident("mover", "40 Main St")
        p.call("/voice/rating", {"official": "S1:x", "area": "US House 3", "issue": "health", "value": "approve"})
        p.call("/voice/position", {"measure": "119:hr1", "value": "support"})
        p.call("/voice/address", home("940 Main St"))
        p.call("/voice/confirm", {"code": mail()})
        server.MINIMUM, before = 1, server.MINIMUM
        try:
            found = server.tally()
        finally:
            server.MINIMUM = before
        self.assertEqual(found["ratings"], {})
        self.assertIn("US House 5", found["positions"])
        self.assertNotIn("US House 3", found["positions"])

    def test_password_reset_by_letter(self):
        p = resident("dee", "50 Main St")
        stranger = Person()
        self.assertEqual(stranger.call("/voice/recover", {"name": "dee", **home("51 Main St")}), (200, {"ok": True}))
        self.assertIsNone(server.one("select * from letters"))
        self.assertEqual(stranger.call("/voice/recover", {"name": "dee", **home("50 Main St")}), (200, {"ok": True}))
        code = mail("password")
        new = "a different password"
        self.assertEqual(stranger.call("/voice/reset", {"name": "nobody", "code": code, "password": new})[0], 403)
        self.assertEqual(stranger.call("/voice/reset", {"name": "dee", "code": code, "password": new})[0], 200)
        self.assertIsNone(p.call("/voice/status")[1]["me"])
        self.assertEqual(p.call("/voice/signin", {"name": "dee", "password": PASSWORD})[0], 403)
        self.assertEqual(p.call("/voice/signin", {"name": "dee", "password": new})[0], 200)

    def test_doors_are_closed(self):
        p = resident("eve", "60 Main St")
        self.assertEqual(p.call("/voice/admin/letters")[0], 401)
        self.assertEqual(p.call("/voice/admin", auth="wrong")[0], 401)
        self.assertEqual(p.call("/voice/admin/letters", {"id": 1, "action": "mailed"})[0], 401)
        self.assertIn(b"Letters to mail", p.call("/voice/admin", auth="letters-letters")[1])
        self.assertEqual(p.call("/voice/position", {"measure": "119:hr1", "value": "support"}, kind="text/plain")[0], 415)
        self.assertEqual(p.call("/voice/erase", {"password": "wrong password"})[0], 403)
        self.assertEqual(p.call("/voice/signout", {})[0], 200)
        self.assertEqual(p.call("/voice/position", {"measure": "119:hr1", "value": "support"})[0], 401)
        for _ in range(10):
            p.call("/voice/signin", {"name": "eve", "password": "wrong password"})
        self.assertEqual(p.call("/voice/signin", {"name": "eve", "password": PASSWORD})[0], 429)

    def test_erasing_removes_everything(self):
        p = resident("fay", "70 Main St")
        p.call("/voice/position", {"measure": "119:hr1", "value": "support"})
        self.assertEqual(p.call("/voice/erase", {"password": PASSWORD})[0], 200)
        db = sqlite3.connect(Path(folder.name) / "voice.db")
        for table in ("accounts", "sessions", "letters", "positions", "ratings"):
            self.assertEqual(db.execute(f"select count(*) from {table}").fetchone()[0], 0, table)
        db.close()

    def test_lookup_failure_is_explained(self):
        def down(*_):
            raise urllib.error.URLError("no route")

        server.fetch_location = down
        p = Person()
        p.call("/voice/join", {"name": "gil", "password": PASSWORD})
        self.assertEqual(p.call("/voice/address", home())[0], 503)
        server.fetch_location = lambda *_: {"result": {"addressMatches": [{"matchedAddress": "X", "addressComponents": {"state": "GA"}, "geographies": {}}]}}
        self.assertEqual(p.call("/voice/address", home())[0], 503)


server.prepare()
web = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
threading.Thread(target=web.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{web.server_port}"

if __name__ == "__main__":
    unittest.main()
