"""Walks a resident from sign-up to a counted answer in a real browser.

Run with: python voice/test_browser.py [folder for screenshots]. Needs Playwright. Set CHROME to use your own Chromium.
Uses a temporary folder and never calls the Census Bureau.
"""

import json
import os
import sys
import threading
from datetime import timedelta
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

import test_voice as fixture  # sets the environment and the fake address lookup
import server

ROOT = Path(__file__).resolve().parents[1]
shots = Path(sys.argv[1]) if len(sys.argv) > 1 else None
AREAS = ["GA", "US House 3", "GA Senate 29", "GA House 72"]


class Site(server.Handler, SimpleHTTPRequestHandler):
    """Serves the public site and the voting service from one address, as nginx does."""

    extensions_map = SimpleHTTPRequestHandler.extensions_map

    def __init__(self, *args):
        self.directory = str(ROOT)
        server.BaseHTTPRequestHandler.__init__(self, *args)

    def do_GET(self):
        if self.path.startswith("/voice/"):
            return server.Handler.do_GET(self)
        return SimpleHTTPRequestHandler.do_GET(self)


def seed(measures, official):
    """Eleven confirmed residents. Seven support each measure and four oppose it."""
    for i in range(11):
        account = server.one(
            "insert into accounts (name, password, created, verified, areas, home) values (?,?,?,?,?,?) returning id",
            f"seed{i}", server.NOBODY, server.today().isoformat(), server.today().isoformat(), json.dumps(AREAS), str(i),
        )["id"]
        for m in measures:
            server.query("insert into positions values (?,?,?)", account, m, "support" if i < 7 else "oppose")
        server.query("insert into ratings values (?,?,?,?,?)", account, official, "US House 3", "health", "approve" if i < 4 else "disapprove")


server.fetch_location = fixture.census
site = ThreadingHTTPServer(("127.0.0.1", 0), Site)
threading.Thread(target=site.serve_forever, daemon=True).start()
base = f"http://localhost:{site.server_port}/"

with sync_playwright() as w:
    browser = w.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.set_default_timeout(7000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def open_at(h):
        page.goto("about:blank")
        page.goto(base + h)
        page.wait_for_function("typeof D !== 'undefined' && !!D && opened && voice.open")

    def shot(name, whole=True):
        if shots:
            page.screenshot(path=shots / f"{name}.png", full_page=whole)

    def fits():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), page.url

    open_at("#home")
    house = page.evaluate("all.find(p => p.b === 'US House' && p.d === '3' && current(p)).id")
    senator = page.evaluate("all.find(p => p.b === 'GA Senate' && p.d === '29' && current(p)).id")
    other = page.evaluate("all.find(p => p.b === 'US House' && p.d === '5' && current(p)).id")
    key = page.evaluate("id => officialKey(P[id])", house)
    votes = page.evaluate(
        "id => [...latestVotes(P[id])].filter(([k, v]) => isOpen(v)).slice(0, 6).map(([k, v]) => [k, castBy(P[id], v)])", house
    )
    assert len(votes) == 6, votes

    # Sign up on a phone.
    open_at("#voice")
    shot("join")
    fits()
    page.fill('[name="name"]', "porch-light")
    page.fill('[name="password"]', fixture.PASSWORD)
    page.click(".voiceform button")
    page.wait_for_selector('[name="street"]')
    page.fill('[name="street"]', "PO Box 9")
    page.fill('[name="city"]', "Hogansville")
    page.fill('[name="zip"]', "30230")
    page.check(".agreed input")
    page.click(".voiceform button")
    page.wait_for_function("document.querySelector('.voiceform output').textContent.includes('PO boxes')")
    page.fill('[name="street"]', "80 Main St")
    page.fill('[name="unit"]', "4B")
    page.click(".voiceform button")
    page.wait_for_selector("text=waiting to be mailed")

    # The letter page prints the address and the code.
    office = browser.new_context(http_credentials={"username": "x", "password": "letters-letters"}).new_page()
    office.on("pageerror", lambda e: errors.append(str(e)))
    office.goto(base + "voice/admin")
    office.wait_for_selector(".letter")
    assert "80 MAIN ST, Unit 4B\nHOGANSVILLE, GA 30230" in office.locator(".to").inner_text(), office.locator(".to").inner_text()
    code = office.locator(".code").inner_text()
    if shots:
        office.screenshot(path=shots / "letter.png", full_page=True)
    office.click("text=Mailed >> nth=-1")
    office.wait_for_selector("text=Nothing to mail right now")

    open_at("#voice")
    page.fill('[name="code"]', code.lower())
    page.click(".voiceform button")
    page.wait_for_selector("text=Rate your officials")
    shot("your-voice")
    fits()
    ids = page.evaluate("[...document.querySelectorAll('.person')].map(a => a.href.split('id=')[1])")
    assert house in ids and senator in ids and other not in ids and "ga-governor" in ids

    # Answer from the list, and from a roll call.
    page.locator(".votes .tools button", has_text="Support").first.click()
    page.wait_for_selector('.votes .tools button[aria-pressed="true"]')
    page.evaluate("id => show('vote', [...latestVotes(P[id]).values()][3].id)", house)
    page.locator("#inside .yours button", has_text="Oppose").click()
    page.wait_for_selector('#inside .yours button.active:has-text("Oppose")')
    assert "Fewer than 10 answers" in page.locator("#inside").inner_text()
    page.locator("#inside .yours").last.scroll_into_view_if_needed()
    shot("bill", whole=False)
    page.keyboard.press("Escape")
    assert server.one("select count(*) n from positions")["n"] == 2

    # Rate your own official, but not someone else's.
    open_at("#official?id=" + house)
    page.locator('#s-voice button[aria-label="Approve, Health care"]').click()
    page.wait_for_selector('#s-voice button[aria-pressed="true"]')
    open_at("#official?id=" + other)
    assert not page.locator("#s-voice button[aria-pressed]").count()

    # The next day's counts reach the dashboard, with exact numbers.
    seed([k for k, _ in votes], key)
    real = server.today
    server.today = lambda: real() + timedelta(days=1)
    open_at("#official?id=" + house)
    section = page.locator("#s-voice").inner_text()
    assert "41.7% approve, 5 of 12 answers" in section, section
    # Most residents support every measure, so a yea matches them.
    matched = sum(v == "Y" for _, v in votes)
    assert f"{matched} of 6 votes matched" in section, section
    score = page.locator("#s-score").inner_text()
    assert f"{matched} of 6" in score and "1 issue rated" in score, score
    shot("dashboard-phone")
    fits()
    page.set_viewport_size({"width": 1280, "height": 900})
    if shots:
        page.add_style_tag(content="header.site { position: static !important }")
        page.locator("#s-voice").screenshot(path=shots / "dashboard.png")
    for route in ("home", "voice", "sources", f"official?id={house}", "official?id=ga-governor", "official?id=" + senator):
        for width in (360, 768, 1280):
            page.set_viewport_size({"width": width, "height": 900})
            open_at("#" + route)
            fits()

    # Every dashboard still renders, with the same scorecard rows.
    rows = page.evaluate("""() => { const seen = new Set();
      for (const p of all) { state = {}; const html = dashboard(p).replace(/data:image[^"]+/g, '');
        if (/undefined|NaN|\\[object|>null/.test(html)) throw new Error(p.id);
        const a = html.indexOf('id="s-score"');
        seen.add([...html.slice(a, html.indexOf('</section>', a)).matchAll(/<dt>(.*?)<\\/dt>/g)].map(m => m[1].replace('Bills signed and vetoed', 'Bills introduced and passed')).join()); }
      return seen.size }""")
    assert rows == 1, rows

    # Sign out, sign in, erase.
    open_at("#voice")
    page.click("text=Sign out")
    page.click("text=Sign in")
    page.fill('[name="name"]', "porch-light")
    page.fill('[name="password"]', fixture.PASSWORD)
    page.click(".voiceform button")
    page.wait_for_selector("text=Rate your officials")
    page.click("text=Erase my account and answers")
    page.fill('details[open] [name="password"]', fixture.PASSWORD)
    page.click("text=Erase everything")
    page.wait_for_selector("text=Tell your officials where you stand")
    assert not server.one("select id from accounts where name='porch-light'")
    browser.close()
assert not errors, errors
print("Browser walk-through passed")
