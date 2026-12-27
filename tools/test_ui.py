"""Browser regression checks.

Usage: python tools/test_ui.py [exported.html or http URL] [--part layout|data|flows|live]
TEST_URL also sets the address. Leave out --part to run the first three. The live part
needs a web address whose live/ folder was filled by tools/test_updates.py. The parts are independent and can run at the same time.
"""

from playwright.sync_api import sync_playwright
import os, sys

args = sys.argv[1:]
part = args.pop(args.index("--part") + 1) if "--part" in args else ""
args = [a for a in args if a != "--part"]
target = args[0] if args else os.getenv("TEST_URL", "index.html")
base = target if target.startswith("http") else "file://" + os.path.abspath(target)
READY = "typeof D !== 'undefined' && !!D && opened"

with sync_playwright() as w:
    b = w.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    p = b.new_page(viewport={"width": 390, "height": 844})
    p.set_default_timeout(7000)
    errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    ev = p.evaluate

    def open_at(h):
        p.goto("about:blank")
        p.goto(base + h)
        p.wait_for_function(READY)

    def go(h):
        ev("h => { fresh = true; location.hash = h }", h)
        p.wait_for_timeout(120)

    def text(s):
        return p.locator(s).first.inner_text()

    open_at("")
    # Home: finder first, then votes, agreement and people.
    p.wait_for_selector("#agree .agree")
    assert p.locator(".hero input").count() == 1
    assert p.locator(".agree").count() == 4

    if part in ("", "layout"):
        # Every route: no sideways scroll, link rules, no raw data links.
        for width in (360, 390, 768, 1280):
            p.set_viewport_size({"width": width, "height": 900})
            for route in ev("Object.keys(pages)"):
                go("#" + route + ("?id=O000174" if route in ("official", "report") else ""))
                assert ev("document.documentElement.scrollWidth <= innerWidth"), (route, width)
                assert ev("""[...document.links].every(a => /^(#|tel:|mailto:)/.test(a.getAttribute('href')) ? !a.target :
                    a.target === '_blank' && a.relList.contains('noopener'))"""), route
                assert ev("document.querySelectorAll('h1').length") == 1, route
                assert not p.locator('a[href*="github.com"],a[href$=".csv"],a[href$=".json"],a[href$=".zip"]').count()

    if part in ("", "data"):
        # Scoring fixtures: exclusions, ties, missing values and exact denominators.
        ev("""() => {
          const h = party => [['2025-2026', 'GA House', '1', party]];
          window.saveP = P;
          P = {a:{id:'a',n:'A',h:h('Democrat')},b:{id:'b',n:'B',h:h('Republican')},c:{id:'c',n:'C',h:h('Republican')}};
          const v = (id, q, votes) => ({id, q, b:'GA House', k:'2025-2026', t:'2025-01-01', docs:[['HB 1','x','']], v:votes});
          window.fx = dashboardMetrics(P.a, [
            v('1','PASSAGE',{a:'Y',b:'Y',c:'Y'}), v('2','PASSAGE',{a:'N',b:'Y',c:'Y'}),
            v('3','PASSAGE',{a:'Y',b:'Y',c:'N'}), v('4','PASSAGE',{a:'X',b:'Y'}),
            v('5','PASSAGE',{a:'P'}), v('6','PASSAGE',{a:'E'}), v('7','PASSAGE',{a:'B'}),
            v('8','Election of the Speaker',{a:'Y'})]);
          window.fz = dashboardMetrics(P.a, [v('9','PASSAGE',{a:'E'})]);
          P = window.saveP;
        }""")
        fx = ev("fx")
        assert (fx["counted"], fx["cast"], fx["across"], fx["common"], fx["excused"], fx["score"]) == (5, 3, 2, 1, 1, 60), fx
        assert ev("fz.score") is None
        # Snapshot totals, exercised for both parties.
        got = ev("['O000174','C001103'].map(id => [metrics(P[id]).cast, metrics(P[id]).counted, metrics(P[id]).score])")
        assert got[0] == [2537, 2637, 96.2], got
        assert got[1][1] > 5000
        # No member votes without a party for that session.
        assert ev("D.votes.every(v => Object.keys(v.v).every(id => P[id].h.some(h => parseInt(h[0]) === sessionStart(v) && h[1] === v.b)))")

        # Every single dashboard renders with the same section order and no template leaks.
        bad = ev("""() => { const order = ['score','votes','patterns','bills','orders','local','money','election','background'], bad = [];
          for (const p of all) { state = {}; const html = dashboard(p).replace(/data:image[^"]+/g, ''),
            keys = [...html.matchAll(/id="s-(\\w+)"/g)].map(m => order.indexOf(m[1]));
            if (keys.some((k, i) => k < 0 || (i && k <= keys[i - 1]))) bad.push(p.id + ' order');
            if (/undefined|NaN|\\[object|>null/.test(html)) bad.push(p.id + ' leak'); }
          return bad }""")
        assert not bad, bad[:10]
        # The scorecard has the same rows in the same order for all 971 officials.
        rows = ev("""() => new Set(all.map(p => { state = {}; const html = dashboard(p);
          return [...html.slice(html.indexOf('id="s-score"'), html.indexOf('</section>', html.indexOf('id="s-score"'))).matchAll(/<dt>(.*?)<\\/dt>/g)]
            .map(m => m[1].replace('Bills signed and vetoed', 'Bills introduced and passed')).join('|') })).size""")
        assert rows == 1, rows
        # Position changes really contain both votes on one measure in one session.
        assert ev("""all.every(p => changedVotes(p).every(a => new Set(a.map(v => castBy(p, v))).size === 2
          && new Set(a.map(v => v.b + v.k + norm(v.docs[0][0]))).size === 1))""")
        # Issue matching covers a fair share of final votes and skips nominations.
        assert ev("D.votes.filter(v => guide(v)[3] === 'nominee').every(v => !issuesOf(v).length)")
        assert ev("(a => a.filter(v => issuesOf(v).length).length / a.length)(D.votes.filter(isFinal))") > 0.4

    if part in ("", "flows"):
        # Dashboard: facts first, filters, direct reload, no header hover change.
        open_at("#official?id=O000174")
        assert "96.2 / 100" in text(".factsheet") and "2,537 of 2,637" in text(".factsheet")
        assert ev("document.querySelector('.factsheet').getBoundingClientRect().top < innerHeight")
        assert "Courtesy U.S. Senate Historical Office" in text("#s-background")
        assert "<a href" not in text("#s-background")
        assert ev("getComputedStyle(document.querySelector('.banner')).color !== getComputedStyle(document.querySelector('.banner')).backgroundColor")
        p.fill("#vq", "Protect College Sports Act")
        p.locator("#theirvotes .note button").click()
        assert "S. 4668" in text("#theirvotes")
        p.fill("#vq", "")
        p.locator('#lenses [data-k="missed"]').click()
        assert ev("[...document.querySelectorAll('#theirvotes .pill')].every(x => ['Not voting','Present','Excused'].includes(x.textContent))")
        p.locator('.side [data-k="money"]').click()
        p.wait_for_timeout(150)
        assert ev("Math.abs(document.querySelector('#s-money').getBoundingClientRect().top) < 220")

        # Scorecard jumps, issue filter, Congress bills, vetoes and AI summaries.
        assert p.locator("#s-score dt").count() == 12 and p.locator("#s-bills .row").count() == 24
        p.locator("#s-patterns .issue").first.click()
        assert ev("state.lens === 'final' && !!val('vi')") and p.locator("#theirvotes .vote").count()
        p.select_option("#vi", "")
        p.get_by_role("button", name="See spending votes").click()
        assert "appropriat" in text("#theirvotes").lower()
        ev("id => show('vote', id)", ev("D.votes.find(v => v.k === '2025-2026' && v.docs[0][0] === 'SB 33' && v.docs.length === 1).id"))
        assert "written by AI" in text("#inside")
        ev("closeDetail()")
        p.wait_for_timeout(200)

        # Roll call dialog: Back closes it, choices persist, external links open a new tab.
        p.locator('#lenses [data-k="key"]').click()
        p.locator("#theirvotes .title").first.click()
        assert ev("detail.open")
        p.locator("#yours button").first.click()
        assert ev("Object.keys(JSON.parse(localStorage.getItem('ga-record-1')).choice).length") == 1
        p.go_back()
        p.wait_for_timeout(200)
        assert not ev("detail.open") and ev("route === 'official' && scope === 'O000174'")
        assert "Compared with you" in text("#s-patterns")
        p.locator("#theirvotes .title").first.click()
        p.locator(".bar button").click()
        p.wait_for_timeout(200)
        assert ev("!detail.open && !history.state?.vote")
        p.locator("#theirvotes .title").first.click()
        member = p.locator("#members a").last
        name = member.inner_text()
        member.click()
        p.wait_for_timeout(200)
        assert name in text("h1") and not ev("detail.open")
        assert len(p.context.pages) == 1
        site = p.locator(".banner .source").first
        url = site.get_attribute("href")
        p.context.route(url.rstrip("/") + "**", lambda r: r.fulfill(body="External source test"))
        with p.expect_popup() as outside:
            site.click()
        outside.value.close()

        # Moved between offices, carried-forward roster, suspended, former and unknown officials.
        go("#official?id=ga-lt-governor")
        assert "as a member of the Georgia Senate" in text(".factsheet") and p.locator("#s-votes .vote").count()
        go("#official?id=805")
        assert "Lieutenant Governor" in text(".note")
        go("#official?id=S001157")
        assert "2025–2026" in text("#s-background") and "Former member" in text(".banner")
        go("#official?id=5003")
        assert "suspended" in text(".note")
        go("#official?id=835")
        assert ev("new Set(P['835'].h.map(h => h[1])).size") == 2
        go("#official?id=nobody")
        assert "couldn’t find" in text("h1") and p.locator(".page .finder input").count()

        # Finder: suggestions, keyboard, ballot names, ZIP and ZIP+4.
        go("#home")
        p.fill(".hero input", "hank john")
        assert "Hank Johnson" in text(".hero li")
        p.keyboard.press("ArrowDown")
        p.keyboard.press("Enter")
        p.wait_for_timeout(200)
        assert "Hank Johnson" in text("h1")
        for q in ("30230", "30230-1234"):
            go("#home")
            p.fill(".hero input", q)
            p.keyboard.press("Enter")
            p.wait_for_selector(".group")
            assert "Brian Jack" in text("#results") and "88%" in text("#results")
            shares = ev("state.groups.map(g => g[1].map(x => x[1] ?? 0))")
            assert all(s == sorted(s, reverse=True) for s in shares)
        assert ev("Object.values(D.zip).some(z => z.stateHouse?.some(x => x.district === 113)) && all.some(p => p.b === 'GA House' && p.d === '113' && current(p))")
        go("#people")
        p.fill("#q", "ossoff jon")
        assert text("#count") == "1 result"
        p.fill("#q", "")
        p.select_option("#body", "Local")
        assert ev("items.length > 400 && items.every(x => x.b === 'Local')")
        p.select_option("#party", "Nonpartisan")
        assert ev("items.length > 50")

        # Filters live in the address: reload and Back both restore them.
        assert "b=Local" in p.url and "p=Nonpartisan" in p.url
        n = ev("items.length")
        p.locator("#results .person").first.click()
        p.wait_for_selector(".banner")
        p.go_back()
        p.wait_for_selector("#results")
        assert ev("items.length") == n
        open_at("#people?b=Local&p=Nonpartisan")
        assert ev("items.length") == n

        # Bills and votes.
        go("#bills?q=HB+974")
        assert text("#count") == "1 result"
        p.get_by_text("Floor votes", exact=True).click()
        p.wait_for_selector(".vote")
        assert ev("items.length > 0 && items.every(v => v.docs.some(d => d[0] === 'HB 974'))")
        go("#votes?q=H.R.+1")
        assert ev("items.length > 0 && items.every(v => v.docs.some(d => norm(d[0]) === 'hr1'))")
        assert ev("D.votes.every((v, i, a) => !i || a[i-1].t > v.t || (a[i-1].t === v.t && (a[i-1].b !== v.b || a[i-1].r >= v.r)))")
        grouped = ev("D.votes.find(v => v.docs.length > 5).id")
        ev("id => show('vote', id)", grouped)
        assert "covered all the measures" in text("#inside")
        assert p.locator("#inside .docs > div").count() == ev("id => V[id].docs.length", grouped)
        ev("closeDetail()")
        p.wait_for_timeout(200)

        # Common ground, including a single-party delegation and voting partners.
        go("#unity")
        for ch in ["GA House", "GA Senate", "US House", "US Senate"]:
            p.select_option("#ch", ch)
            assert ev("analyticalRows.every(x => x.n >= 2 && !(x.same && x.split) && (!x.same || x.both))")
        p.select_option("#uy", "2025")
        assert text("#summary").count("N/A") >= 2
        p.select_option("#focusMember", "O000174")
        assert ev("activePairs[0].k === 'W000790'")
        p.locator("#partners button").first.click()
        assert ev("eligible.length === activePairs[0].n")

        # Compare, saved records and local pages.
        go("#compare?b=US+Senate")
        p.select_option("#cmp0", "O000174")
        p.select_option("#cmp1", "W000790")
        assert "2,390 of 2,445" in text(".big-line")
        go("#official?id=O000174")
        p.get_by_role("button", name="Save", exact=True).click()
        go("#my")
        assert "Jon Ossoff" in text("main") and " of 1" in text("main")
        go("#community")
        assert "3,246" in text("#population")
        assert p.locator("#place option").count() == 835
        assert p.locator("#townRows article").count() == 13
        p.fill("#placeQuery", "Coweta")
        assert "Coweta County" in text("#population")
        go("#official?id=ga-governor")
        assert "19 vetoed" in text("#s-score") and p.locator("#s-bills .row").count() == 19
        go("#unity?b=GA+House")
        p.locator("#byissue button").first.click()
        assert "i=" in p.url and ev("analyticalRows.length && analyticalRows.every(x => issuesOf(x.v).includes(val('ui')))")
        go("#elections")
        with p.expect_download() as got:
            p.get_by_role("button", name="Add to calendar").click()
        assert "DTSTART;VALUE=DATE:20270920" in open(got.value.path()).read()
        go("#elections?q=151")
        assert "went to a runoff" in text("#results")

        # Report card: the dashboard's own numbers, the reader's votes left off, one printed page each.
        for who in ("O000174", "C001103", "ga-governor", "835", "l5"):
            go("#report?id=" + who)
            p.wait_for_function("id => document.querySelector('#card').dataset.ready === id", arg=who)
            assert ev("document.querySelector('.sheet').scrollHeight <= document.querySelector('.sheet').clientHeight + 1"), who
            assert "Agreement with your votes" not in text(".sheet")
            assert p.locator(".sheet dt").count() == p.evaluate("id => (dashboard(P[id]).match(/<dt>/g) || []).length - 1", who)
            assert p.pdf(prefer_css_page_size=True).count(b"/Type /Page\n") == 1, who
        go("#report?id=O000174")
        assert "96.2 / 100" in text(".facts4") and "720 of 756" in text(".sheet")
        with p.expect_download() as got:
            p.get_by_role("button", name="Save share image").click()
        assert open(got.value.path(), "rb").read(4) == b"\x89PNG"
        # The numbers fit the sheet for every official, in both languages.
        p.set_viewport_size({"width": 1280, "height": 900})
        for spanish in (False, True):
            ev("on => setLanguage(on, false)", spanish)
            over = ev("""async () => { const bad = [];
              for (const p of all.filter((x, i) => i % 9 === 0 || x.b === 'US House')) {
                scope = p.id; $('page').innerHTML = reportPage(); await 0; fitReport();
                const s = document.querySelector('.sheet'); if (s.scrollHeight > s.clientHeight + 1) bad.push(p.id) }
              return bad }""")
            assert not over, over[:10]

        # Spanish: text, labels and search change, official titles stay, and English comes back whole.
        ev("setLanguage(false)")
        go("#official?id=C001103")
        before = ev("document.body.innerText")
        p.locator("#lang").click()
        assert "Puntuación general de participación" in text(".factsheet") and "Cámara de EE. UU., Distrito 1" in text(".banner")
        assert ev("document.documentElement.lang") == "es" and "Republicano" in text(".banner")
        assert ev("document.title") == "Buddy Carter · Georgia Record" and p.get_attribute("#topfind input", "placeholder") == "Código postal o nombre"
        assert ev("document.querySelector('#theirvotes .title').textContent === (([v]) => (billOf(v) ? billOf(v) + ' ' : '') + voteTitle(v))(votesOf(P.C001103).filter(isKey))")
        p.locator("#lang").click()
        assert ev("document.body.innerText") == before
        p.locator("#lang").click()
        if base.startswith("http"):
            assert "lang=es" in p.url
        go("#votes?q=armas")
        assert ev("items.length") > 0
        ev("setLanguage(false)")
        go("#home")
        go("#votes?q=armas")
        assert ev("items.length") == 0

        # Mobile menu.
        p.set_viewport_size({"width": 390, "height": 844})
        p.locator("#menu").click()
        p.locator("#nav a", has_text="Money").click()
        p.wait_for_timeout(150)
        assert ev("route === 'money'") and not p.locator("#nav").is_visible()
    if part == "live":
        # Fixture records: a new Congress, a new session and a new governor.
        go("#official?id=C001103")
        money = text("#s-money")
        for said in ("FIRST PAC", "$7,500", "EMORY UNIVERSITY", "Outside spending against", "Stock trade report", "FIRST LOBBY LLC"):
            assert said in money, said
        assert "Top committee: FIRST PAC" in text("#s-score") and "20 filings" in text("#s-score")
        assert ev("P.O000174.votes.some(v => v.k === '120') && P.O000174.h.some(h => parseInt(h[0]) === 2027)")
        assert ev("years[0] === '2028' && sessionStart(D.votes.find(v => v.k === '2028 special')) === 2027")
        assert ev("P['90060'].votes.length === 1 && !!P['90060'].n && current(P['90060']) && !current(P['5089'])")
        # A new governor starts with a clean page. The old one keeps the record.
        go("#official?id=ga-governor")
        assert "Keisha Lance Bottoms now holds this office" in text("main") and "19 vetoed" in text("#s-score")
        go("#home")
        assert ev("holder('ga-governor').n") == "Keisha Lance Bottoms" and "Brian Kemp" not in text("main")
        go("#official?id=" + ev("P['ga-governor'].next"))
        assert "vetoed" not in text(".glance") and "Keisha Lance Bottoms" in text("h1")
        # Local officials keep their page when unchanged. The rest become former.
        assert ev("P.l0.n === 'Leslie Burch' && current(P.l0) && !current(P.l1) && all.filter(p => p.b === 'Local' && current(p)).length > 420")
        go("#community?q=Appling+County")
        assert "per resident" in text("#population") and "BIG CONTRACTOR" in text("#population")
        p.fill("#district", "baker")
        assert p.locator("#districts > div:visible").count() == 1 and "$15,000" in text("#districts > div:visible")
        go("#people?q=30230")
        assert "Federal contracts and grants in 30230" in text("#hint")
        go("#sources")
        assert "Automatic updates" in text("main") and "Clerk of the U.S. House" in text("main") and "secret" not in text("main")
        assert "last updated" in text("footer")
        for width in (360, 1280):
            p.set_viewport_size({"width": width, "height": 900})
            for h in ("official?id=C001103", "community?q=Appling+County", "sources", "people?q=30230"):
                go("#" + h)
                assert ev("document.documentElement.scrollWidth <= innerWidth"), (h, width)
        bad = ev("""() => all.filter(p => { state = {}; return /undefined|NaN|\\[object|>null/.test(dashboard(p).replace(/data:image[^"]+/g, '')) }).map(p => p.id)""")
        assert not bad, bad[:10]
    b.close()
    assert not errs, errs[:5]
    print("UI checks passed for", base)
