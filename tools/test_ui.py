from playwright.sync_api import sync_playwright
import os, sys

with sync_playwright() as w:
    b = w.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    p = b.new_page(viewport={"width": 390, "height": 844})
    errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.on("console", lambda m: print(m.text[:200]) if m.type == "error" else None)
    p.goto(
        os.getenv("TEST_URL") or "file://" + os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "index.html")
    )
    p.wait_for_timeout(1200)
    print(p.locator("body").inner_text()[:340])
    assert p.locator("#search").count() == 1

    def action(s):
        p.evaluate(s)
        p.wait_for_timeout(130)

    p.set_default_timeout(7000)
    p.locator('a[href="#official?id=O000174"]').first.click()
    profile = p
    profile.wait_for_selector(".dial")
    print(profile.locator(".rating").inner_text())
    profile.set_viewport_size({"width":1280,"height":940})
    def check_header(page):
        header = page.locator(".profile-header")
        page.mouse.move(1, 1)
        colors = "el => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color]"
        normal = header.evaluate(colors)
        assert normal[0] != normal[1]
        for target in (".identity", ".rating", ".identity a"):
            header.locator(target).hover()
            assert header.evaluate(colors) == normal, target

    check_header(profile)
    profile.screenshot(path="/tmp/view.png")
    profile.evaluate("go('official','','','','ga-governor')")
    profile.locator(".identity h1", has_text="Brian Kemp").wait_for()
    check_header(profile)
    profile.set_viewport_size({"width": 390, "height": 844})
    check_header(profile)
    assert len(p.context.pages) == 1
    source = p.locator(".identity a").first
    url = source.get_attribute("href")
    p.context.route(url, lambda r: r.fulfill(body="External source test"))
    with p.expect_popup() as outside:
        source.click()
    assert outside.value.url.rstrip("/") == url.rstrip("/")
    outside.value.close()
    assert p.evaluate("route==='official'")
    p.locator('nav a[href="#unity"]').click()
    p.wait_for_selector("#ch")
    for ch in ["GA House","GA Senate","US House","US Senate"]:
        p.select_option('#ch',label=ch)
        assert p.evaluate("analyticalRows.every(x=>x.n>=2&&!(x.same&&x.split)&&(!x.same||x.both))")
    p.select_option('#uy',label='2025')
    assert p.locator('#summary').inner_text().count('N/A')>=2
    p.select_option('#focusMember',value="O000174")
    assert p.evaluate("activePairs[0].k==='W000790'")
    p.locator("#partners button").first.click()
    assert p.evaluate("eligible.length===activePairs[0].n")
    action("go('community')")
    assert '3,246' in p.locator('#population').inner_text()
    assert p.locator('#place option').count()==835
    assert p.locator('#townRows article').count()==13
    p.context.route("**/*.pdf*",lambda route:route.fulfill(body="PDF tab test"))
    with p.expect_popup() as pdf:
        p.locator('#townRows a').first.click()
    assert ".pdf" in pdf.value.url
    pdf.value.close()
    assert p.evaluate("route==='community'")
    for x in p.evaluate("Object.keys(pages)"):
        action("go('" + x + "')")
        assert p.evaluate("document.body.scrollWidth") <= 390
        assert p.evaluate("""Array.from(document.links).every(a =>
            a.getAttribute('href').startsWith('#') ? !a.target :
            a.target === '_blank' && a.relList.contains('noopener'))""")
        assert not p.locator('a[href*="github.com"],a[href$=".csv"],a[href$=".json"],a[href$=".zip"]').count()
        print(
            x,
            p.evaluate("document.body.scrollWidth"),
            p.locator("#count").all_text_contents(),
            errs[:2],
        )
    for id in ["O000174","W000790","835"]:
        action("show('person','"+id+"')")
        assert '<a href' not in p.locator('.profile-header').inner_text()
        p.locator('.history summary').click()
        assert p.locator('.history .term').count() >= 3
        assert p.evaluate('document.body.scrollWidth<=390')
        if id=="O000174":
            assert "Courtesy U.S. Senate Historical Office" in p.locator('.profile-header').inner_text()
            assert "117th Congress" in p.locator('.history').inner_text()
            print(p.locator('.history').inner_text()[:550])
            p.locator(".history a").filter(has_text="View 2021 votes").first.click()
            p.wait_for_selector("#results .record")
            assert len(p.context.pages) == 1
            assert p.evaluate("items.length>0&&items.every(v=>v.b==='US Senate' && v.t.startsWith('2021') && v.v.O000174)")
            p.go_back()
            p.wait_for_selector(".profile-header")
        else:
            action("detail.close()")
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
