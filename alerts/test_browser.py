"""Walks someone from sign-up to unsubscribing in a real browser, and checks the shared vote rules.

Run with: python alerts/test_browser.py [folder for screenshots]. Needs Playwright. Set CHROME to use your own Chromium.
Uses a temporary folder and sends no email.
"""

import os
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

import test_alerts as fixture  # sets the environment and the stand-in for the mail provider
import digest
import server

ROOT = Path(__file__).resolve().parents[1]
shots = Path(sys.argv[1]) if len(sys.argv) > 1 else None


class Site(server.Handler, SimpleHTTPRequestHandler):
    """Serves the public site and the email service from one address, as nginx does."""

    extensions_map = SimpleHTTPRequestHandler.extensions_map
    on = True

    def __init__(self, *args):
        self.directory = str(ROOT)
        server.BaseHTTPRequestHandler.__init__(self, *args)

    def do_GET(self):
        if self.path.startswith("/alerts/"):
            if not Site.on:
                self.send_response(204)
                return self.end_headers()
            return server.Handler.do_GET(self)
        return SimpleHTTPRequestHandler.do_GET(self)


mail = server.mail_server = fixture.Mail()
site = ThreadingHTTPServer(("127.0.0.1", 0), Site)
threading.Thread(target=site.serve_forever, daemon=True).start()
base = f"http://localhost:{site.server_port}/"

with sync_playwright() as w:
    browser = w.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    page.set_default_timeout(7000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def open_at(h, ready="alerts.open"):
        page.goto("about:blank")
        page.goto(base + h)
        page.wait_for_function(f"typeof D !== 'undefined' && !!D && opened && {ready}")

    def shot(name):
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), page.url
        if shots:
            page.screenshot(path=shots / f"{name}.png", full_page=True)

    def ticked():
        return page.evaluate("alertsPicked()")

    # Without the service nothing invites people to sign up.
    Site.on = False
    open_at("#home", "true")
    page.wait_for_timeout(300)
    assert not page.locator(".alertband").count()
    open_at("#alerts", "true")
    assert "isn’t open yet" in page.inner_text("main") and not page.locator("input[name=email]").count()
    Site.on = True

    # The email uses the same rules as the site, for every vote in the snapshot.
    rows = page.evaluate("D.votes.map(v => [{q: v.q, docs: v.docs, a: v.a, z: v.z, v: v.v}, [guide(v)[1], isFinal(v), isKey(v), canVote(v)]])")
    assert len(rows) > 16000
    for v, want in rows:
        got = [digest.guide(v)[0], digest.is_final(v), digest.is_close(v), digest.can_vote(v)]
        assert got == want, (v["q"], got, want)
    assert page.evaluate("ballotNames") == digest.BALLOT
    # Every current official with votes can be followed, and the service accepts the office.
    seats = page.evaluate("[...new Set(all.filter(p => current(p) && listed(p)).map(seatOf).filter(Boolean))]")
    assert len(seats) > 230 and all(map(digest.valid_seat, seats)), len(seats)

    # Sign up on a phone, starting from a ZIP search.
    open_at("#home")
    page.click(".alertband a")
    page.wait_for_selector("#alertzip")
    page.fill("#alertzip", "00000")
    page.click("text=Find officials >> nth=-1")
    assert "don’t have that ZIP" in page.inner_text(".alertform")
    page.fill("#alertzip", "30230")
    page.keyboard.press("Enter")
    page.wait_for_selector(".seats")
    chosen = ticked()
    assert chosen[:3] == ["Governor", "US Senate", "US House 3"] and len(chosen) == 5, chosen
    shot("sign-up")
    page.locator(".seats input").first.uncheck()
    page.fill("[name=email]", "neighbor@example.org")
    page.click("text=Sign up >> nth=-1")
    page.wait_for_selector("text=Check your inbox")
    shot("check-inbox")

    link = fixture.link(mail.sent[-1], "c")
    open_at("#alerts?c=" + link)
    assert not server.one("select confirmed from people")["confirmed"]  # Opening the link isn't enough.
    page.click("button.primary")
    page.wait_for_selector("text=You’re signed up")
    assert "n•••@example.org" in page.inner_text("main") and page.evaluate("location.hash") == "#alerts"
    assert ticked() == chosen[1:]
    shot("confirmed")

    # Change offices, add another ZIP code, then leave.
    manage = server.token(server.one("select * from people"), "manage")
    open_at("#alerts?t=" + manage)
    page.wait_for_selector(".seats")
    page.fill("#alertzip", "31401")
    page.click("text=Find officials >> nth=-1")
    assert set(chosen[1:]) < set(ticked())
    page.click("text=Save changes")
    page.wait_for_selector("text=Saved.")
    assert len(ticked()) > 5 and "US House 1" in server.one("select seats from people")["seats"]
    page.click("text=Unsubscribe")
    page.wait_for_selector("text=You’re unsubscribed")
    assert not server.query("select * from people")
    open_at("#alerts?t=" + manage)
    page.wait_for_selector("text=no longer works")
    shot("old-link")

    # From a dashboard, the office is already chosen. Local offices have no button.
    house = page.evaluate("all.find(p => p.b === 'US House' && p.d === '5' && current(p)).id")
    open_at("#official?id=" + house)
    page.click("text=Email me their votes")
    page.wait_for_selector(".seats")
    assert ticked() == ["US House 5"]
    local = page.evaluate("all.find(p => p.b === 'Local' && current(p)).id")
    open_at("#official?id=" + local)
    assert not page.locator("text=Email me their votes").count()
    open_at("#people?q=30230")
    page.click("text=Get a weekly email about these officials")
    page.wait_for_selector(".seats")
    assert ticked() == chosen
    for width in (360, 768, 1280):
        page.set_viewport_size({"width": width, "height": 900})
        for h in ("#home", "#alerts?q=31401", "#official?id=" + house):
            open_at(h)
            shot(f"{h[1:5]}-{width}")
    browser.close()
    assert not errors, errors
print("Sign-up, changes, unsubscribe and shared vote rules passed.")
