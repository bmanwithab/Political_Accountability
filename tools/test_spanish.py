"""Spanish coverage check. Lists interface text that has no Spanish entry.

Usage: python tools/test_spanish.py [http URL] [--list FILE]
Reads every page and every dashboard in Spanish. Text that comes from the records, such as
bill titles and names, is expected to stay in English and is not listed.
"""

from playwright.sync_api import sync_playwright
from urllib.parse import urlencode
import os, re, sys

# Finds text without a Spanish entry in a piece of the page. Quotes stay in English.
READ = r"""
      const read = (html) => { const t = document.createElement('template'); t.innerHTML = html;
        eachText(t.content, (n) => { const s = n.data.trim().replace(/\s+/g, ' ');
          if (/[a-z]{2}/i.test(s) && !n.parentElement?.closest('[translate=no], blockquote > p, blockquote:not(:has(p))') && lookUp(s) === null) language.missing.add(s) });
        t.content.querySelectorAll(labelled).forEach((el) => labels.forEach((k) => { const s = el.getAttribute(k); if (s && lookUp(s) === null) language.missing.add(s) })) };
"""
# Made-up answers from the voting, email and research services, and a session under way.
FAKE = r"""() => {
  const day = todayGa(), later = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const open = [...new Set(D.votes.filter(isOpen).map(measureOf))], mine = ["GA", "US House 1", "GA Senate 1", "GA House 1"];
  const at = Object.fromEntries(mine.map((a) => [a, Object.fromEntries(open.map((k, i) => [k, i % 2 ? [12, 9] : [5, 30]]))]));
  voice.open = true;
  voice.results = { minimum: 10, day, residents: { GA: 40, "US House 1": 21 }, positions: at,
    ratings: Object.fromEntries(mine.map((a) => [a, Object.fromEntries(all.filter((p) => areaOf(p) === a).map((p) => [officialKey(p), { health: [12, 9] }]))])) };
  voice.me = { name: "someone", verified: true, until: later(200), areas: mine, positions: {}, ratings: {}, letter: null };
  alerts.open = true;
  const steps = [["done", "Rules", "Reported Jan 14, 2027"], ["current", "Awaiting House vote", ""], ...Array(4).fill(["ahead", "—", ""])];
  const bill = (id, kind, label, more = "") => [id, "Rules", kind, label, "2027-01-14", "", ["805"], 1, "https://example.org/", "https://example.org/", steps, "GEN", more, ["Rules", ""], id[0] === "S" ? "upper" : "lower"];
  sessions = [{ slug: "2027-2028", days: { lower: [[4, day], [28, later(40)], [40, later(80)]], upper: [] }, bills: [
    bill("HB 1", "floor", "Awaiting House vote"), bill("HB 2", "committee", "In House Rules"), bill("SB 7", "governor", "Sent to Governor · must act by Jan 20, 2027", "2027-01-20"),
    ...Object.keys(kinds).map((k, i) => bill("HB " + (10 + i), k, "Awaiting Senate vote"))] }];
  live.upcoming = Array.from({ length: 9 }, () => ({ kind: "hearing", date: later(3), time: "2:00 PM", chamber: "GA Senate", title: "Rules", place: "Rules", bills: ["HB 1"], agenda: "https://example.org/", url: "https://example.org/" }));
  const gifts = { gaveAll: [3, 9000], industries: Object.fromEntries([...Object.keys(donorGroups), "politics", "unsorted"].map((k) => [k, [2, 900, [["Rules", "", 900, "C1"]]]])), jobs: { health: [500, 1, [["Rules", 500]]], labor: [500, 3, [["Rules", 500]]] } };
  live.money ??= {};
  live.money.givers = { ...live.money.givers, ...Object.fromEntries(all.filter((p) => p.b.startsWith("US")).map((p, i) => [p.id, { 2026: i % 2 ? gifts : { ...gifts, jobs: null } }])) };
  const found = (id, more) => ({ id, official: "O000174", name: "Jon Ossoff", kind: "fact", claim: "Rules", quote: "Rules", url: "https://example.org/", title: "Rules", date: "2022-05-01", retrieved: day, approved: day, ...more });
  const promise = { kind: "promise", asked: day, response: "", outcome: "" };
  findings = [found(1), found(2, { ...promise, evidence: [] }), found(3, { date: "" }), found(8, { kind: "position", topic: "Rules", asked: day, response: "", earlier: found(9) }), found(10, { kind: "position", topic: "Rules", asked: day, response: "Rules", earlier: found(11) }),
    ...Object.keys(matterStages).map((stage, i) => found(40 + i, { kind: "matter", stage, asked: i % 2 ? day : "", response: i > 2 ? "Rules" : "", evidence: i ? Array.from({ length: i }, (_, k) => found(50 + 5 * i + k)) : [] })),
    ...Object.keys(pollGroups).map((population, i) => found(80 + i, { kind: "poll", population, measure: i % 2 ? "approval" : "favorability", approve: 48, disapprove: 45.5, pollster: "Rules", sponsor: i % 2 ? "Rules" : "", sample: 1200, margin: i % 2 ? 3.1 : null })),
    ...Object.keys(promiseOutcomes).map((outcome, i) => found(4 + i, { ...promise, outcome, response: i % 2 ? "Rules" : "", evidence: [found(20 + i)] }))];
}"""

args = sys.argv[1:]
out = args.pop(args.index("--list") + 1) if "--list" in args else ""
args = [a for a in args if a != "--list"]
base = args[0] if args else "file://" + os.path.abspath("index.html")

with sync_playwright() as w:
    b = w.chromium.launch(executable_path=os.getenv("CHROME"), args=["--no-sandbox"])
    p = b.new_page(viewport={"width": 1280, "height": 900}, locale="es-US")
    errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.goto(base)
    p.wait_for_function("typeof D !== 'undefined' && !!D && opened")
    ev = p.evaluate
    # A Spanish browser starts in Spanish.
    assert ev("language.on && document.documentElement.lang === 'es'")
    assert not ev("language.problems"), ev("language.problems")

    routes = ["#" + r for r in ev("Object.keys(pages)") if r != "official"]
    ids = ev("""() => { const kinds = new Map();
      for (const p of all) { const k = [p.b, status(p), !!p.votes, !!P[earlierRecord[p.id]]].join(); if (!kinds.has(k)) kinds.set(k, p.id) }
      return [...new Set([...kinds.values(), 'O000174', 'C001103', 'ga-governor', 'ga-lt-governor', '805', 'nobody'])] }""")
    routes += [f"#{r}?id={i}" for i in ids for r in ("official", "report")]
    routes += ["#community?place=" + k for k in ("16000US1355020","05000US13077","16000US1304000","16000US1334428","05000US13285","16000US1344340","16000US1325692")]
    routes += ["#local?place=16000US1355020", "#schools?place=16000US1355020", "#statefinance?ref=6081:495", "#statefinance?q=none123456", "#rates", "#audits?q=health"]
    routes += ["#people?q=30230", "#people?q=99999", "#people?b=former", "#people?b=Local", "#people?q=zzzz", "#compare?id=O000174", "#elections?r=state",
        "#votes?id=O000174", "#votes?k=nominee", "#votes?b=US+House&k=final", "#local?q=Hogansville", "#unity?b=US+Senate", "#unity?b=US+House", "#bills?k=bill", "#trades?id=C001103"]
    for r in routes:
        ev("h => { fresh = true; location.hash = h }", r)
        p.wait_for_timeout(60)
    # With saved officials, choices and a comparison.
    ev("""() => { stars = ['O000174', 'C001103']; pair = ['O000174', 'W000790'];
      for (const v of votesOf(P.O000174).filter((v) => canVote(v) && binary(castBy(P.O000174, v))).slice(0, 9)) choice[v.id] = 'Y' }""")
    for r in ["#home", "#my", "#compare", "#official?id=O000174", "#official?id=C001103"]:
        ev("h => { fresh = true; location.hash = h }", r)
        p.wait_for_timeout(150)
    # Session, bill, ballot, claim and position pages.
    claims = ["Did Jon Ossoff vote for the Laken Riley Act?", "Buddy Carter missed votes and flip flopped on taxes since 2019", "Ossoff trades stocks in 2021",
        "Kemp vetoed school bills", "Kemp promised teacher pay", "Rep. Smith took donor money", "votes on HB 9999 in 2023", "Carter is bipartisan and took PAC money", "zzqx act", "Burt Jones missed votes",
        "gun bills before 2020", "Bill Hitchens sold stock and took donor money", "Jon Ossoff missed votes", "Buddy Carter is bipartisan", "Buddy Carter flip flopped", "Lucy McBath sold stock in 2021", "Kemp veto", "Chuck Hufstetler sponsored taxes", "Buddy Carter introduced a tax bill", "Kemp executive order on schools"]
    for r in ["#check?" + urlencode({"q": q}) for q in claims] + ["#check?" + urlencode({"q": claims[0], "id": "any"}), "#check?id=O000174", "#bill?id=ZZ+1", "#ballot?q=30281", "#ballot?q=99999", "#ballot?c=nothing",
        "#changes?k=later", "#changes?k=step", "#alerts?q=30281", "#now?q=zzzz"]:
        ev("h => { fresh = true; location.hash = h }", r)
        p.wait_for_timeout(120)
    # What the optional services add, with made-up answers in place of the services.
    ev(FAKE)
    for r in ["#voice", "#alerts", "#alerts?q=30281", "#alerts?c=x", "#now", "#bill?id=HB+2&s=2027-2028", "#bill?id=SB+7&s=2027-2028", "#home", "#people?q=30281", "#official?id=O000174", "#official?id=C001103", "#claims", "#changes", "#sources"]:
        ev("h => { fresh = true; location.hash = h }", r)
        p.wait_for_timeout(150)
    ev("() => {" + READ + """
      const bill = (s, id) => { args = new URLSearchParams({ s, id }); read(billPage()) };
      const me = voice.me, forms = ['join', 'signin', 'recover', 'reset'];
      const letters = [null, { purpose: 'address', created: '2026-12-01' }, { purpose: 'address', created: '2026-12-01', mailed: '2026-12-03' }];
      voice.me = null; for (const x of forms) { voice.form = x; read(voicePage()) }
      for (const verified of [true, false]) for (const letter of letters) for (const until of ['2027-12-01', ''])
        { voice.me = { ...me, verified, letter, until }; read(voicePage()); read(voiceHome()) }
      voice.me = me;
      for (const id of ['O000174', 'C001103', '805', 'ga-governor', 'l5']) { for (const x of voiceRows(P[id]).flat()) if (x !== true) read(`<p>${x}</p>`); if (id !== 'l5') read(voiceSection(P[id])) }
      const poll = D.votes.find((v) => isOpen(v)); read(voiceBlock(poll)); voice.me = null; read(voiceBlock(poll)); voice.me = me;
      const asked = { email: 'a@example.org', seats: ['US House 1', 'Governor'], token: 'x' };
      for (const step of ['sent', 'stopped', 'confirmed']) { alerts.step = step; alerts.me = step === 'confirmed' ? asked : null; read(alertsPage()) }
      alerts.step = ''; read(alertsPage()); alerts.me = null; read(alertsZip('30281')); read(alertsLink(P.O000174));
      read(seatPicker(alertsOptions(['GA Senate 5', 'GA House 5', 'US House 5']), []));
      for (const s of sessions) for (const b of s.bills) { const x = fromUpdate(s.slug, b); read(nowRow(x)) ; read(weighIn(x)) }
      for (const k of Object.values(kinds)) read(tag(k));
      for (const x of D.elections) if (!isMeasure(x)) read(contestPage(pastContest(x)));
      for (const p of all) if (p.b.startsWith('US') && current(p)) read(moneyVotes(p));
      const stages = new Set();
      for (const x of D.bills) { const k = (billInfo(x[0])[1] || x[2]).split(/ in | of |: /)[0]; if (!stages.has(k)) { stages.add(k); bill('2025-2026', x[0]) } }
      const race = { id: 't', date: '2027-03-16', office: 'Mayor of Test', candidates: [], source: 'https://example.org/', sourceName: 'Test City', opens: '2027-01-11', closes: '2027-01-13', due: '2027-02-01' };
      const people = [{ asked: 1, answers: ['', ''], late: '2027-02-03' }, { asked: 1 }, { asked: 1, held: 'Mayor of Test' }, { asked: 1, checking: 1 }, { out: 1 }, {}].map((x, i) => ({ name: 'Mayor of Test', party: '', inc: i === 1, ...x }));
      for (const more of [{}, { opens: '' }, { opens: '2026-01-01', closes: '2099-01-01' }, { opens: '2026-01-01', closes: '2026-01-02' }, { candidates: people, questions: ballotData.questions }, { candidates: people, questions: ballotData.questions, shown: true }, { candidates: people.slice(0, 1) }])
        { const c = { questions: [], ...race, ...more }; read(contestPage(c)); read(signUp(c)) }
      for (const id of Object.keys(billPages)) bill(...id.split('|'));
      for (const id of ['HB 1', 'HB 463', 'SB 1', 'HR 1', 'SR 5']) bill('2025-2026', id);
    }""")
    # Messages from the services.
    for name in ("voice", "alerts"):
        said = re.findall(r'raise Refused\(\s*\d+,\s*f?"([^"]+)"', open(f"{name}/server.py").read())
        ev("list => list.forEach((s) => lookUp(s) === null && language.missing.add(s))", [re.sub(r"\{[A-Z_]+\}", "5", x) for x in said])
    # Every dashboard, then one roll call of each kind, without drawing them on screen.
    ev("() => {" + READ + """
      const seen = new Set();
      all.forEach((p, i) => { if (i % 4 === 0) { state = {}; read(dashboard(p)) } });
      for (const v of D.votes) { const k = guide(v)[1] + v.b + v.k + v.docs.length; if (!seen.has(k)) { seen.add(k); read(motion(v)); read(voteRow(v)) } }
      for (const m of D.elections) read(contest(m));
      for (const x of D.bills) read(billRow(x));
      for (const x of D.orders.slice(0, 900)) read(orderRow(x));
      for (const x of D.meet) read(meetRow(x));
      for (const x of D.trades.slice(0, 900)) read(tradeRow(x));
    }""")
    left = ev(r"""() => {
      // Everything in the records, plus names of publishers and places.
      const hay = new Set(), take = (x) => { if (typeof x === 'string') { hay.add(x.replace(/\s+/g, ' ').trim()) } else if (x && typeof x === 'object') Object.entries(x).forEach(([k, v]) => { hay.add(k); if (!(k === 'votes' && x.id) && !['seen', 'parties', 'hay', 'v', 'guide', 'session', 'issues'].includes(k)) take(v) }) };
      const { pics, ...rest } = D; take(rest); take(R); take(communities); take(live); take(ballotData); take(Object.values(billPages).map((x) => [x.sides, x.cost?.[1]])); take(sessions); ['someone', 'a@example.org', 'Mayor of Test', 'Test City', 'Rules', '“Rules”'].forEach(take);
      const parts = (s) => s.split(/: | · | \(|\)$|…|, | in one vote/).filter(Boolean);
      const fine = (x) => hay.has(x) || hay.has(x.replace(/[.)]$|^\(/g, '')) || /^[A-Z]{2}$/.test(x) || lookUp(x) !== null || !/[a-z]{2}/i.test(x);
      return [...language.missing].filter((s) => !hay.has(s) && !hay.has(s.replace(/^[^:]+: /, '')) && !hay.has(s.replace(/ \([A-Z./]+\)$/, '')) && !hay.has(s.replace(/^\(|\)$/g, '')) && !parts(s).every(fine));
    }""")
    if out:
        open(out, "w").write("\n".join(sorted(left)))
    b.close()
    assert not errs, errs[:5]
    print(len(left), "pieces of interface text have no Spanish entry")
    for s in sorted(left)[:40]:
        print(" ", s[:160])
    sys.exit(bool(left))
