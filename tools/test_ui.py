from playwright.sync_api import sync_playwright
import os, sys

with sync_playwright() as w:
    b = w.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    p = b.new_page(viewport={"width": 390, "height": 844})
    errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.on("console", lambda m: print(m.text[:200]) if m.type == "error" else None)
    p.goto(
        "file://" + os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "index.html")
    )
    p.wait_for_timeout(1200)
    print(p.locator("body").inner_text()[:340])
    assert p.locator("#search").count() == 1

    def action(s):
        p.evaluate(s)
        p.wait_for_timeout(130)

    for x in p.evaluate("Object.keys(pages)"):
        action("go('" + x + "')")
        assert p.evaluate("document.body.scrollWidth") <= 390
        print(
            x,
            p.evaluate("document.body.scrollWidth"),
            p.locator("#count").all_text_contents(),
            errs[:2],
        )
    action("go('bills','HB 974')")
    assert p.locator("#count").inner_text() == "1 results"
    p.get_by_text("Find motions", exact=True).click()
    p.wait_for_timeout(300)
    assert p.evaluate(
        "items.length>0&&items.every(v=>v.k==='2025-2026'&&v.docs.some(d=>d[0]==='HB 974'))"
    )
    action("go('people','30230')")
    assert "Brian Jack" in p.locator("#results").inner_text()

    print(p.locator("#results").inner_text()[:240])
    action("show('person','O000174')")
    action("toggle('O000174','star');toggle('O000174','pair');toggle('W000790','pair')")
    action("go('compare')")
    print(p.locator("main").inner_text()[:380])
    action("show('vote',state.diff[0].id)")
    p.locator("dialog .tools button").first.click()
    action("go('my')")
    print(p.locator("main").inner_text()[:370])
    action("go('home')")
    p.set_viewport_size({"width": 1360, "height": 940})
    assert p.locator(".hero").count() == 1
    print(errs)
    assert not errs
