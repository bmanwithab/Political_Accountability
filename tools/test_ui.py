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
    # The tests set their own findings, so they don't depend on the research service.
    p.route("**/findings.json", lambda route: route.fulfill(json=[]))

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

        # A service outage must not be described as zero published findings.
        assert ev("""() => {
          const original = findingsFailed;
          findingsFailed = true;
          const score = dashboard(P.M001208);
          const report = readDashboard(P.M001208);
          findingsFailed = original;
          return ['promises', 'ethics and legal matters', 'polls'].every((x) => score.includes(`Reviewed ${x} could not be loaded`)) && !score.includes('not published any')
            && JSON.stringify(report).includes('Reviewed promises could not be loaded')
        }""")

        # Every single dashboard renders with the same section order and no template leaks.
        bad = ev("""() => { const order = ['score','votes','patterns','changes','voice','bills','orders','local','money','moneyvotes','election','background'], bad = [];
          for (const p of all) { state = {}; const html = dashboard(p).replace(/data:image[^"]+/g, ''),
            keys = [...html.matchAll(/id="s-(\\w+)"/g)].map(m => order.indexOf(m[1]));
            if (keys.some((k, i) => k < 0 || (i && k <= keys[i - 1]))) bad.push(p.id + ' order');
            if (/undefined|NaN|\\[object|>null/.test(html)) bad.push(p.id + ' leak'); }
          return bad }""")
        assert not bad, bad[:10]
        # The scorecard has the same rows in the same order for every official.
        rows = ev("""() => new Set(all.map(p => { state = {}; const html = dashboard(p);
          return [...html.slice(html.indexOf('id="s-score"'), html.indexOf('</section>', html.indexOf('id="s-score"'))).matchAll(/<dt>(.*?)<\\/dt>/g)]
            .map(m => m[1].replace('Bills signed and vetoed', 'Bills introduced and passed')).join('|') })).size""")
        assert rows == 1, rows
        # Position changes really contain both votes on one measure in one session.
        assert ev("""all.every(p => changedVotes(p).every(a => new Set(a.map(v => castBy(p, v))).size === 2
          && new Set(a.map(v => v.b + v.k + norm(v.docs[0][0]))).size === 1))""")
        # Both ways of counting changes agree, and each kind follows its rule.
        assert ev("""() => { const a = { same: 0, later: 0, step: 0 }, b = { ...a };
          for (const x of allChanges()) a[x.kind] += x.who.length;
          for (const p of all.filter(listed)) { const f = voteChanges(p); for (const k in f) b[k] += f[k].length }
          return a.same > 100 && JSON.stringify(a) === JSON.stringify(b) }""")
        kinds = ev("""() => { const v = (q, y, k = 's1') => ({ q, y, k, t: k + y }), f = (...a) => changeKind(a, x => x.y), g = (...a) => acrossSessions(a, x => x.y).length;
          return [f(v('PASSAGE','Y'), v('PASSAGE','N')), f(v('PASSAGE','Y'), v('AGREE TO HOUSE SUBSTITUTE','N')), f(v('PASSAGE BY SUBSTITUTE','Y'), v('PASSAGE BY SUBSTITUTE','N')),
            f(v('PASSAGE','Y'), v('PASSAGE','Y')), g(v('PASSAGE','Y'), v('PASSAGE','N','s2')), g(v('PASSAGE','Y'), v('PASSAGE','N'))] }""")
        assert kinds == ["same", "step", "step", "", 2, 0], kinds
        assert ev("['Remove from Local Calendar', 'ADOPTION OF THE COMMITTEE SUBSTITUTE', 'ADOPTION BY SUBSTITUTE'].map(q => guide({ q })[3])") == ["step", "step", "final"]
        # Donor topics: every group has a test, and nobody without sorted gifts gets a figure.
        assert ev("Object.values(donorGroups).every(([, , t]) => t instanceof RegExp || issueNames[t])")
        assert ev("Object.values(donorGroups).every(([, , t]) => D.votes.some(v => v.b.startsWith('US') && isFinal(v) && onTopic(v, t)))")
        assert ev("all.every(p => moneyVotes(p).startsWith(giftNote) && !moneyVotes(p).includes('class=\"gift\"'))")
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
        assert p.locator("#s-score dt").count() == 15 and p.locator("#s-bills .row").count() == 24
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

        # Bill pages: both sides, votes and gaps. An unknown bill explains itself.
        go("#bills?q=SB+68")
        p.get_by_text("What it means for you", exact=True).first.click()
        p.wait_for_timeout(150)
        assert text("h1") == "SB 68" and p.locator("blockquote").count() == 4 and p.locator("main .vote").count() == 4
        assert "SB 68" in p.title() and "written by ai" in text("main").lower()
        go("#bill?id=HB+111&s=2025-2026")
        assert "$869 million" in text("main") and p.locator('main a[href*="opb.georgia.gov"]').count() == 1
        go("#bill?id=HB+1&s=2025-2026")
        assert "not collected statements from both sides" in text("main") and not p.locator("blockquote").count()
        go("#bill?id=HB+99999&s=2025-2026")
        assert "couldn’t find" in text("h1") and p.locator("main .row").count() >= 8
        bad = ev("""() => D.bills.filter(b => { args = new URLSearchParams({ id: b[0], s: '2025-2026' });
            return /undefined|NaN|\\[object|>null/.test(billPage()) }).map(b => b[0])""")
        assert not bad, bad[:10]
        # Session dates: second Monday in January, whatever the year starts on.
        assert ev("['2026-12-27','2027-01-11','2027-01-12','2028-02-01'].map(convening)") == ["2027-01-11", "2027-01-11", "2028-01-10", "2029-01-08"]
        go("#now")
        assert "How to comment before the vote" in text("main")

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

        # Every named filer links to a single dashboard in the current tab.
        go("#trades")
        assert ev("""D.trades.every(x => tradeRow(x).includes('#official?id='+x[1]+'"'))""")
        filer = p.locator("#results .profile").first
        assert filer.inner_text() == "Lucy McBath" and not filer.get_attribute("target")
        assert p.locator("#results .links a").first.get_attribute("target") == "_blank"
        filer.click()
        p.wait_for_selector(".banner")
        assert "Lucy McBath" in text("h1") and len(p.context.pages) == 1
        go("#money?q=John+Lewis")
        assert p.locator('#results h3 a[href="#official?id=L000287"]').count() >= 1
        go("#elections?y=2018")
        assert ev("items.length") == 249 and ev("items.filter(x=>!districtRace(x)).length") == 12
        assert p.locator('#results a[href="#official?id=818"]').count() == 1
        assert ev("D.elections.filter(recordedRace).every(x=>x[4].every(c=>!c[4] || contest(x).includes('#official?id='+c[4])))")
        assert ev("""['Democratic','Republican','Independent','Nonpartisan',''].map(p=>partyBadge(p).split('affiliation ')[1].split('"')[0])""") == ["dem","rep","other","neutral","neutral"]
        go("#people?b=GA+House&y=2017&q=Geoff+Duncan")
        assert text("#count") == "1 result" and "District 26" in text("#results")
        p.locator("#results .person").first.click()
        p.wait_for_selector(".banner")
        assert "Lieutenant Governor" in text(".banner") and "2017–2018" in text("#s-background")
        assert p.locator('.peers a[href*="with=ga-lt-governor"]').count() == 1
        go("#compare?id=ga-deal&with=ga-governor")
        assert "Nathan Deal" in text(".cmp") and "Secretary of State" in text(".cmp")
        assert not p.locator(".big-line").count() and "No shared" in text(".note")
        assert ev("holder('ga-psc-5').n === 'Stan Wise' && !current(P['ga-psc-5']) && holder('ga-psc-5').terms.length === 2")
        assert ev("all.filter(listed).every(p=>p.service.length && (p.b==='Local'||p.service.some(r=>r.start)))")
        assert ev("""() => { const menu = comparisonOptions(0,"","","",[]); return all.filter(listed).every(p => menu.includes('value="'+p.id+'"')) }""")
        go("#compare?id=O000174&with=W000790&y=2021")
        assert ev("state.shared.length > 0 && state.shared.every(v => /^202[12]/.test(v.t))")
        p.reload()
        p.wait_for_selector(".big-line")
        assert ev("pair.join() === 'O000174,W000790' && val('cmpyear') === '2021'")
        p.select_option("#cmpyear", "2023")
        assert "with=W000790" in p.url and "y=2023" in p.url
        assert ev("state.shared.length && state.shared.every(v => /^202[34]/.test(v.t))")
        p.locator(".cmp a[href^='#votes']").first.click()
        p.wait_for_selector("#results .vote")
        assert ev("items.every(v => /^202[34]/.test(v.t))")
        go("#compare?id=judge-land&with=judge-bethel")
        assert "Court of Appeals" in text(".cmp") and "Supreme Court" in text(".cmp")
        assert ev("document.documentElement.scrollWidth <= innerWidth")
        p.get_by_role("button", name="Start over").click()
        p.wait_for_timeout(170)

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
        assert ev("""communities.slice(1).every(c=>schoolNames(c).length && schoolNames(c).every(n=>
            evidence.schools[n] && D.school.some(x=>x[0]===n)))""")
        assert p.locator("#townRows article").count() == 13
        p.select_option("#place","16000US1355020")
        assert "Newnan" in text("#population") and "43,437,467" in text("#placeRecords")
        assert "Hogansville" not in text("#placeRecords") and "Tyler Technologies" in text("#townRows")
        assert "Coweta County" in text("#placeRecords")
        assert "place=16000US1355020" in p.url
        p.locator(".place-heading .chips button").nth(1).click()
        assert ev("document.activeElement.id") == "placeBody"
        p.reload()
        p.wait_for_function(READY)
        assert p.input_value("#place") == "16000US1355020" and "Hogansville" not in text("#placeRecords")
        p.locator('.tabs a[href^="#schools"]').click()
        p.wait_for_selector("#results")
        assert ev("items.map(x=>x[0])") == ["Coweta County"]
        p.locator('.tabs a[href^="#local"]').click()
        p.wait_for_selector("#townRows")
        assert "Tyler Technologies" in text("#townRows")
        p.locator('.tabs a[href^="#community"]').click()
        p.wait_for_selector("#placeQuery")
        p.fill("#placeQuery", "Coweta")
        assert "Coweta County" in text("#population")
        assert "202,771,803" in text("#placeRecords") and "Hogansville" not in text("#placeRecords")
        assert p.locator("#townRows article").count() == 10
        p.fill("#motionSearch", "nonezzz")
        assert p.locator("#townRows article").count() == 0
        p.fill("#placeQuery", "Grantville")
        assert "Wi-Fi" in text("#townRows") and "Hogansville" not in text("#placeRecords")
        p.fill("#placeQuery", "zznothing")
        assert not text("#placeRecords") and "No place" in text("#population")
        go("#community?place=16000US1304000")
        assert "Atlanta Public Schools" in text("#placeRecords") and "994.6" in text("#placeRecords")
        go("#statefinance?ref=6081:495")
        assert ev("document.querySelectorAll('#fundList .funding').length") == 1
        assert p.locator('#fundList a[href="#official?id=ga-governor"]').count() == 1
        go("#rates")
        assert p.locator("#page article").count() == 8 and p.locator("#page .profile").count() > 0
        go("#audits")
        assert p.locator("#auditList article:visible").count() == 19
        p.fill("#auditQuery","2025-016")
        assert p.locator("#auditList article:visible").count() == 1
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
            tall = ev("(() => { const s = document.querySelector('.sheet'); return [s.scrollHeight - s.clientHeight, s.style.zoom, s.className] })()")
            assert tall[0] <= 1, (who, tall)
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
        # A device with much wider type still gets one page, on a phone and in print.
        ev("setLanguage(false)")
        p.add_style_tag(content=".sheet { letter-spacing: 0.09em }")
        for width in (390, 1280):
            p.set_viewport_size({"width": width, "height": 900})
            for who in ("O000174", "C001103", "835"):
                tall = p.evaluate("""id => { scope = id; $('page').innerHTML = reportPage(); fitReport();
                  const s = document.querySelector('.sheet'); return s.scrollHeight - s.clientHeight }""", who)
                assert tall <= 1, (who, width, tall)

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

        # Ballot guide: ZIP search, side by side, one set of rows for everyone, no guessed identities.
        go("#elections?q=151")
        p.locator(".contest", has_text="Nov 3, 2026").get_by_role("link", name="Candidates side by side").click()
        p.wait_for_selector(".faceoff")
        assert "District 151" in text("main h2") and "went to a runoff" in text("main")
        go("#ballot")
        p.fill("#bzip", "30281")
        p.get_by_role("button", name="Show my races").click()
        p.wait_for_timeout(150)
        assert "q=30281" in p.url and "U.S. House, District 13" in text("main") and "District 116" in text("main")
        go("#ballot?c=2026-11-03|Lieutenant Governor|")
        assert p.locator(".names h2").all_inner_texts() == ["Greg Dolezal", "Josh McLaurin"]
        assert p.locator(".faceoff a", has_text="Full dashboard").count() == 2
        go("#ballot?c=nothing")
        assert "couldn’t find that race" in text("main")
        bad = ev("""() => D.elections.filter(x => !isMeasure(x)).filter(x => {
          const c = pastContest(x), html = contestPage(c).replace(/data:image[^"]+/g, '');
          return /undefined|NaN|\\[object|>null/.test(html) || c.candidates.length !== x[4].length
            || c.candidates.some(k => k.id && !P[k.id]) }).map(pastKey)""")
        assert not bad, bad[:10]

        # Reviewed findings. A name that no longer matches the office holder must not show.
        go("#official?id=O000174")
        assert not p.locator("#s-findings").count()
        ev("""() => {
          const f = (id, more) => ({ id, official: 'O000174', name: 'Jon Ossoff', kind: 'fact', claim: 'Claim ' + id, quote: 'A <b>quote</b>',
            url: 'https://www.senate.gov/x', title: 'Page', date: '2022-05-01', retrieved: '2026-12-27', approved: '2026-12-27', ...more });
          const promise = { kind: 'promise', asked: '2026-12-01', response: '' };
          findings = [f(1, { ...promise, outcome: 'kept', evidence: [f(2)] }), f(3, { ...promise, outcome: '', evidence: [] }), f(4),
            f(5, { name: 'Someone Else', claim: 'WRONG PERSON' }), f(6, { ...promise, official: 'ga-governor', name: 'Someone Else', claim: 'WRONG PERSON', outcome: '', evidence: [] })];
          refresh();
        }""")
        assert p.locator("#s-findings .promise").count() == 2 and p.locator("#s-findings blockquote b").count() == 0
        assert "2 promises found" in text("#s-score") and "Kept: 1. Not rated: 1." in text("#s-score")
        assert "WRONG PERSON" not in text("main")
        # Matters keep their stage, and the scorecard takes the latest poll whatever it says.
        ev("""() => {
          const f = (id, more) => ({ id, official: 'O000174', name: 'Jon Ossoff', claim: 'Claim ' + id, quote: 'Quote', url: 'https://example.org/x', title: 'Page',
            date: '2026-05-01', retrieved: '2026-12-27', approved: '2026-12-27', evidence: [], asked: '', response: '', ...more });
          const poll = { kind: 'poll', measure: 'approval', population: 'likely voters', sample: 1200, margin: 3.1, sponsor: '', pollster: '<b>Pollster</b>' };
          window.kept = findings;
          findings = [f(11, { kind: 'matter', stage: 'allegation' }), f(12, { kind: 'matter', stage: 'cleared', response: 'We agree.' }),
            f(13, { ...poll, approve: 60, disapprove: 30, date: '2026-01-01' }), f(14, { ...poll, approve: 41, disapprove: 50.5 })];
          refresh();
        }""")
        score = text("#s-score")
        assert "2 matters reviewed" in score and "Allegation: 1. Cleared, dropped or dismissed: 1." in score, score
        assert "41% approve, 50.5% disapprove" in score and "60% approve" not in score
        assert p.locator("#s-findings .matter").count() == 2 and p.locator("#s-findings .poll").count() == 2
        assert "<b>Pollster</b>" in text("#s-findings .poll") and "Reviewed findings" not in text("#s-findings")
        ev("findings = kept")
        go("#claims")
        assert p.locator("main .promise").count() == 2 and "WRONG PERSON" not in text("main")
        go("#official?id=ga-governor")
        assert not p.locator("#s-findings").count()
        ev("findings = []")

        # Claim lookup: people, years, bills and topics are read from plain words, with no verdict.
        def check(q, id=""):
            go("#home")
            ev("([q, id]) => go('check', q, '', '', id)", [q, id])
            p.wait_for_timeout(120)
            return ev("""() => ({ who: state.claim.person?.n ?? null, options: state.claim.who.list.length, final: state.found.final.map(x => x[0].docs[0][1]),
              years: state.claim.years, bills: state.claim.bills })""")
        for who in ("Buddy Carter", "Jon Ossoff"):
            got = check(f"Did {who} vote for the Laken Riley Act?")
            assert got["who"] == who and set(got["final"]) == {"Laken Riley Act"}, got
        assert "Records" not in text("h1") and p.locator("#claim").input_value().startswith("Did Jon")
        got = check("ossoff's vote on H.R. 1 in 2025")
        assert (got["who"], got["bills"], got["years"][0]) == ("Jon Ossoff", ["hr1"], "2025"), got
        got = check("Scott voted for the CARES Act")
        assert got["who"] is None and got["options"] > 2 and "Did you mean" in text(".reading")
        p.locator(".reading .tools a", has_text="Austin Scott").click()
        p.wait_for_timeout(150)
        assert ev("state.claim.person.n") == "Austin Scott"
        got = check("Hank Johnson voted for the PACT Act")
        assert set(got["final"]) == {"Honoring our PACT Act"}, got
        check("Jon Ossoff voted for the American Health Care Act")
        assert "We hold no vote by them" in text("main")
        check("Lucy McBath voted for the Inflation Reduction Act")  # "Reduction Act" alone must not count
        assert ev("state.claim.act") == "" and "try its bill number" in text(".reading")
        assert check("Price transparency for hospitals")["who"] is None
        assert check("Jon Ossoff and hemp", "any")["who"] is None
        check("Brad Raffensperger owns a zeppelin")
        assert "does not make the claim true or false" in text("main")
        check("Buddy Carter trades stocks")
        assert "reported transaction" in text("main")
        check('<img src=x onerror="window.hacked=1"> Ossoff gun')
        assert not p.locator("#page img[src=x]").count() and not ev("window.hacked")
        go("#official?id=C001103")
        p.locator(".banner a", has_text="Check a claim").click()
        p.wait_for_selector("#claim")
        p.fill("#claim", "voted on hemp")
        p.keyboard.press("Enter")
        p.wait_for_selector(".reading")
        assert ev("state.claim.person.id") == "C001103" and "q=voted" in p.url

        # Position changes: votes on the dashboard, one entry per bill on the page, and reviewed statements.
        go("#official?id=" + ev("all.find(p => p.n === 'Nan Orrock').id"))
        for k in ("same", "step"):
            p.locator(f'#changeset [data-k="{k}"]').click()
            assert ev("""[...document.querySelectorAll('#theirchanges .timeline')].every(t => new Set([...t.querySelectorAll('.pill')].map(x => x.textContent)).size === 2)""")
        assert "no explanation from the official on file" in text("#theirchanges")
        go("#changes")
        p.wait_for_selector("#allchanges .change")
        p.locator("#allchanges summary").first.click()
        assert p.locator("#allchanges .switchers a").first.is_visible()
        p.fill("#cq", "SB 8")
        assert ev("[...document.querySelectorAll('#allchanges .bill')].every(x => x.textContent === 'SB 8')") and "q=SB+8" in p.url
        ev("""() => {
          const f = (id, more) => ({ id, official: 'O000174', name: 'Jon Ossoff', kind: 'position', claim: 'Statement ' + id, quote: 'Words <i>here</i>',
            url: 'https://www.senate.gov/x', title: 'Page', date: '2024-05-01', retrieved: '2026-12-27', approved: '2026-12-27', ...more });
          findings = [f(1, { topic: 'Test issue', asked: '2026-12-01', response: 'Our reason', earlier: f(2, { date: '2020-05-01' }) }), f(3), f(4, { kind: 'fact', claim: 'Explained the vote on S. 5', date: '2025-02-01' })];
        }""")
        go("#official?id=O000174")
        assert text("#s-changes .timeline").index("Statement 2") < text("#s-changes .timeline").index("Statement 1")
        assert "Our reason" in text("#s-changes") and not p.locator("#s-changes blockquote i").count()
        assert "Statement 3" in text("#s-findings") and "Statement 1" not in text("#s-findings")
        assert ev("explanations(P.O000174, D.votes.filter(v => v.docs[0][0] === 'S. 5' && v.k === '119')).length") == 1
        assert ev("explanations(P.O000174, D.votes.filter(v => v.docs[0][0] === 'S. 5' && v.k !== '119')).length") == 0
        go("#changes")
        assert "Test issue" in text("main")
        ev("findings = []")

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
        # Donor industries beside votes. The fixture's gifts are listed in tools/test_updates.py.
        assert ev("giftsIn(P.C001103, 2026).industries.health[0]") == 7500
        assert "does not prove influence" in text("#s-moneyvotes .note") and "Quote" not in text("#gifts .gift")
        gift = p.locator('#gifts .gift[data-k="health"]')
        assert "$7,500" in gift.inner_text() and "Typical Georgia member of the U.S. House: $7,500" in gift.inner_text()
        gift.locator("summary", has_text="Read the votes").click()
        p.wait_for_timeout(150)
        assert gift.locator(".vote").count() == ev("topicVotes(P.C001103, 'health', 2026).length")
        assert ev("topicVotes(P.C001103, 'health', 2026).every(v => /^202[56]/.test(v.t) && isFinal(v) && issuesOf(v).includes('health'))")
        assert "Not sorted" in text("#gifts") and "from people who work for 1 listed employer" in text('#gifts .gift[data-k="education"]')
        ev("() => { const g = live.money.givers.C001103; g[2024] = { ...g[2026] }; refresh() }")
        p.locator('#giftcycles [data-k="2024"]').click()
        assert "2023 and 2024" in text("#gifts")
        go("#official?id=O000174")
        assert "Typical Georgia member" not in text("#gifts")  # two senators are too few for a median
        go("#official?id=C001103")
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
        go("#schools")
        p.fill("#district", "baker")
        assert p.locator("#districts > div:visible").count() == 1 and "$15,000" in text("#districts > div:visible")
        go("#people?q=30230")
        assert "Federal contracts and grants in 30230" in text("#hint")
        go("#sources")
        assert "Automatic updates" in text("main") and "Clerk of the U.S. House" in text("main") and "secret" not in text("main")
        assert "last updated" in text("footer")
        # A session under way: what is waiting, hearings, and a page for a new bill.
        p.clock.set_fixed_time("2027-01-15T15:00:00Z")
        go("#now")
        p.wait_for_selector("#nlist .row")
        said = text("main")
        assert "Legislative day 5 of 40" in said and "Mar 5, 2027" in said and "must act by Jan 20, 2027" in said
        assert "Senate Committee on Finance" in said and "2:00 PM" in said and "CANCELLED" not in said
        assert text("#ncount") == "4 results" and "<b>measure</b>" in said
        assert p.locator("#nlist .row").count() == 4 and "HR 3" not in p.locator("section", has_text="Waiting for a floor vote").first.inner_text()
        p.select_option("#nk", "committee")
        assert text("#ncount") == "1 result" and "s=committee" in p.url
        go("#now?id=90060")
        assert text("#ncount") == "4 results"
        go("#bill?id=HB+2&s=2027-2028")
        said = text("main")
        assert "local measure for Baker County" in said and "House committee on Ways & Means" in said and p.locator(".path li").count() == 6
        go("#bill?id=SB+3EX&s=2026-ss")
        assert p.locator("blockquote").count() == 2 and "How to comment" not in text("main")
        # The same bill number in another session is a different bill.
        go("#bill?id=HB+1&s=2025-2026")
        assert "Pediatric Health Safe Storage" in text("main") and "How to comment" not in text("main")
        for width in (360, 1280):
            p.set_viewport_size({"width": width, "height": 900})
            for h in ("now", "bill?id=HB+2&s=2027-2028", "official?id=C001103", "community?q=Appling+County", "sources", "people?q=30230"):
                go("#" + h)
                assert ev("document.documentElement.scrollWidth <= innerWidth"), (h, width)
        bad = ev("""() => all.filter(p => { state = {}; return /undefined|NaN|\\[object|>null/.test(dashboard(p).replace(/data:image[^"]+/g, '')) }).map(p => p.id)""")
        assert not bad, bad[:10]
    b.close()
    assert not errs, errs[:5]
    print("UI checks passed for", base)
