"""Checks the ballot desk from the first race to published answers, in a browser and over HTTP.

Usage: python ballot/test_ballot.py [folder for screenshots]
"""

import base64, http.server, json, os, subprocess, sys, tempfile, threading, urllib.error, urllib.request
from datetime import date, timedelta
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
shots = Path(sys.argv[1]) if len(sys.argv) > 1 else None
tmp = tempfile.TemporaryDirectory()
os.environ.update(BALLOT_DATA=tmp.name + "/data", LIVE_DIR=tmp.name + "/live", BALLOT_PASSWORD="correct horse battery", BALLOT_PORT="0")
sys.path.insert(0, str(root / "ballot"))
import server

server.prepare()
server.publish()
real_today = server.today
DESK = {"Authorization": "Basic " + base64.b64encode(b"brian:correct horse battery").decode()}


class Site(server.Handler):
    """The packaged site and the desk on one address, as nginx serves them."""

    def do_GET(self):
        if self.path.startswith("/ballot/"):
            return super().do_GET()
        name = self.path.split("?")[0].strip("/") or "index.html"
        file = Path(tmp.name, name) if name.startswith("live/") else root / name
        kind = {".html": "text/html", ".js": "text/javascript", ".css": "text/css"}.get(file.suffix, "application/json")
        self.reply(200, file.read_bytes() if file.exists() else b"{}", kind)


httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Site)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{httpd.server_port}"


def call(path, body=None, headers={}, kind="application/json"):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(base + path, data, {"Content-Type": kind, **headers})
    try:
        with urllib.request.urlopen(r) as reply:
            raw = reply.read()
            return reply.status, json.loads(raw) if raw[:1] == b"{" else raw.decode()
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


def desk(action, **body):
    return call("/ballot/desk/" + action, body, DESK)


def live():
    return {c["id"]: c for c in json.loads(Path(tmp.name, "live/ballot.json").read_text())["contests"]}


def on(day):
    server.today = lambda: day


RACE = "stockbridge-mayor-2027"
d0 = date(2027, 1, 18)
on(d0)

# The desk is closed without the password, to other sites, and after ten wrong tries.
assert call("/ballot/desk/state")[0] == 401
assert call("/ballot/desk/out", {}, DESK, "text/plain")[0] == 415
wrong = {"Authorization": "Basic " + base64.b64encode(b"x:nope").decode(), "X-Forwarded-For": "9.9.9.9"}
assert [call("/ballot/desk/state", None, wrong)[0] for _ in range(11)][-2:] == [401, 429]
assert call("/ballot/desk/state", None, DESK)[0] == 200

# Nobody can be asked before the date is set and the questions are approved.
for name in ("Alex Baker", "Casey Adams Jr.", "Dana Cole"):
    assert desk("candidate", contest=RACE, name=name)[0] == 200, name
assert desk("candidate", contest=RACE, name="alex baker")[0] == 409
assert desk("candidate", contest=RACE, name="Bad Link", web="javascript:alert(1)")[0] == 400
ids = {c["name"]: c["candidate"] for r in desk("questions", list=["Why this office?", "What first?"])[1]["state"]["contests"] for c in r["candidates"]}
alex, casey, dana = ids["Alex Baker"], ids["Casey Adams Jr."], ids["Dana Cole"]
assert desk("link", candidate=alex)[1]["error"].startswith("Set the due date")
assert desk("due", id=RACE, due="2027-01-20")[0] == 400
assert desk("due", id=RACE, due="2027-03-16")[0] == 400
assert desk("due", id=RACE, due="2027-02-01")[0] == 200
assert desk("link", candidate=alex)[1]["error"].startswith("Approve")
assert desk("questions", list=["Why this office?", "What first?"], approve=True)[0] == 200
keys = {i: desk("link", candidate=i)[1]["key"] for i in (alex, casey, dana)}
# Later changes to the questions don't reach a race that has started.
desk("questions", list=["Something else entirely?"], approve=True)
assert live()[RACE].get("questions") is None
assert desk("asked", candidate=alex, to="alex@example.com")[0] == 200
assert desk("due", id=RACE, due="2027-01-29")[0] == 409
assert live()[RACE]["questions"] == ["Why this office?", "What first?"]
assert desk("remove-contest", id=RACE)[0] == 409

# A candidate sees only their own page. A replaced link stops working.
assert call("/ballot/mine", {"key": "nope"})[0] == 404 and call("/ballot/mine", {})[0] == 404
view = call("/ballot/mine", {"key": keys[alex]})[1]
assert view["name"] == "Alex Baker" and view["open"] and "asked_to" not in view
new = desk("link", candidate=alex)[1]["key"]
assert call("/ballot/mine", {"key": keys[alex]})[0] == 404
keys[alex] = new


def answer(who, *a, ok=True):
    return call("/ballot/answer", {"key": keys[who], "answers": list(a), "confirmed": ok})


assert answer(alex, "Yes", "", ok=False)[0] == 400
assert answer(alex, "word " * 151, "")[0] == 400
assert answer(alex, "", "")[0] == 400 and answer(alex, "only one")[0] == 400
assert answer(alex, "First draft", "")[0] == 200
first = ["First draft", ""]
assert desk("review", candidate=alex, answers=first, publish=True)[0] == 200
hostile = "<img src=x onerror=alert(1)>\n\nI would fix the roads."
assert answer(alex, hostile, "")[0] == 200
# Approval never carries over to words the owner hasn't read.
assert desk("review", candidate=alex, answers=first, publish=True)[0] == 409
assert desk("review", candidate=alex, answers=[hostile, ""], publish=True)[0] == 200

# Nothing shows before the due date, or while someone hasn't been asked.
secret = Path(tmp.name, "live/ballot.json").read_text
assert "roads" not in secret() and "example.com" not in secret()
on(date(2027, 2, 2))
server.publish()
assert not live()[RACE]["shown"] and "roads" not in secret()
assert desk("asked", candidate=casey, to="Mailed to 1 Main St")[0] == 409
on(d0)
assert desk("due", id=RACE, due="2027-02-03")[0] == 200
for i in (casey, dana):
    assert desk("asked", candidate=i, to="Mailed to 1 Main St")[0] == 200
on(date(2027, 2, 3))
server.publish()
assert not live()[RACE]["shown"], "The due date itself still belongs to the candidates"
on(date(2027, 2, 4))
server.publish()
people = {c["name"]: c for c in live()[RACE]["candidates"]}
assert people["Alex Baker"]["answers"] == [hostile, ""] and "answers" not in people["Casey Adams Jr."]
assert "Main St" not in secret() and "key" not in people["Alex Baker"]
# A first answer after the date is marked late. A second one, or a change, is refused.
assert answer(alex, "Changed", "")[0] == 409
assert answer(casey, "Better parks", "Budget first")[0] == 200
assert live()[RACE]["candidates"][1]["checking"] and "parks" not in secret()
assert answer(casey, "Again", "")[0] == 409
desk("review", candidate=casey, answers=["Better parks", "Budget first"], publish=True)
assert live()[RACE]["candidates"][1]["late"] == "2027-02-04"
assert desk("candidate", contest=RACE, name="Late Entry")[0] == 409
assert desk("due", id=RACE, due="2027-03-01")[0] == 409
# Withdrawn candidates stay on the page. Race day closes every form.
on(date(2027, 3, 16))
assert answer(dana, "Hello", "")[0] == 409
on(date(2027, 2, 5))
# Restarting keeps the owner's version of a race.
server.prepare()
assert len(live()[RACE]["candidates"]) == 3

with sync_playwright() as w:
    b = w.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    context = b.new_context(viewport={"width": 1280, "height": 900}, device_scale_factor=2)
    errs = []

    def watch(p):
        p.on("pageerror", lambda e: errs.append(str(e)))
        p.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        p.on("dialog", lambda d: errs.append("dialog " + d.message) if "Continue" not in d.message else d.accept())
        return p

    def shot(p, name, **kw):
        if shots:
            p.screenshot(path=shots / name, **kw)

    p = watch(context.new_page())
    p.clock.set_fixed_time("2027-02-05T15:00:00Z")
    p.goto(base + "/#ballot?c=" + RACE)
    p.wait_for_selector(".faceoff blockquote")
    text = p.inner_text("main")
    # Alphabetical by last name, the hostile answer as plain text, and each gap explained.
    assert p.locator(".names h2").all_inner_texts() == ["Casey Adams Jr.", "Alex Baker", "Dana Cole"]
    assert "<img src=x onerror=alert(1)>" in text and "Received February 4, 2027, after the due date." in text
    assert text.count("No answer received by February 3, 2027.") == 2 and "Left blank." in text
    assert p.locator("main img").count() == 0
    shot(p, "side-by-side.png", full_page=True)
    p.set_viewport_size({"width": 390, "height": 844})
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
    shot(p, "side-by-side-phone.png")

    # The owner's page: approve questions, add a candidate, make a link. The candidate then answers.
    on(d0)
    owner = watch(b.new_context(viewport={"width": 1100, "height": 1000}, device_scale_factor=2, http_credentials={"username": "brian", "password": "correct horse battery"}, permissions=["clipboard-read", "clipboard-write"]).new_page())
    owner.goto(base + "/ballot/desk")
    owner.wait_for_selector(".race")
    assert "Add a storage volume" in owner.inner_text("main")
    race = owner.locator(".race", has=owner.get_by_role("heading", name="Colquitt County Commission, District 4"))
    race.get_by_text("Add a candidate", exact=True).click()
    race.locator("[name=name]").last.fill("Robin O'Neal")
    race.get_by_role("button", name="Add candidate").click()
    race.get_by_role("heading", name="Robin O'Neal").wait_for()
    race.get_by_text("Set the due date", exact=True).click()
    race.locator("[name=due]").fill("2027-02-01")
    race.get_by_role("button", name="Save date").click()
    owner.get_by_text("Due date saved.").wait_for()
    race.get_by_role("button", name="Make private link").click()
    race.locator(".letter").wait_for()
    letter = race.locator(".letter").input_value()
    assert "Colquitt County Commission, District 4" in letter and "February 1, 2027" in letter
    shot(owner, "desk.png")
    race.locator("[name=to]").fill("robin@example.com")
    race.get_by_role("button", name="Mark as sent").click()
    owner.get_by_text("Marked as sent.").wait_for()
    c = watch(context.new_page())
    c.goto([x for x in letter.split() if "/ballot/answer#" in x][0])
    c.locator("textarea").first.fill("Because our roads need work.")
    c.get_by_role("checkbox").check()
    c.get_by_role("button", name="Save answers").click()
    c.get_by_text("We have your answers").wait_for()
    shot(c, "candidate.png")
    assert c.evaluate("document.documentElement.scrollWidth <= innerWidth")
    owner.reload()
    race.get_by_text("Read the answers").click()
    race.get_by_role("button", name="Publish word for word").click()
    owner.get_by_text("Approved.").wait_for()
    owner.set_viewport_size({"width": 390, "height": 844})
    assert owner.evaluate("document.documentElement.scrollWidth <= innerWidth")
    b.close()
    # The browser logs the 401 that opens the sign-in box.
    errs = [e for e in errs if "401" not in e]
    assert not errs, errs[:5]
print("Ballot desk checks passed")
