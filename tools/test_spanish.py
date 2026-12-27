"""Spanish coverage check. Lists interface text that has no Spanish entry.

Usage: python tools/test_spanish.py [http URL] [--list FILE]
Reads every page and every dashboard in Spanish. Text that comes from the records, such as
bill titles and names, is expected to stay in English and is not listed.
"""

from playwright.sync_api import sync_playwright
import json, os, sys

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
    # Every dashboard, then one roll call of each kind, without drawing them on screen.
    ev("""() => {
      const read = (html) => { const t = document.createElement('template'); t.innerHTML = html;
        eachText(t.content, (n) => { const s = n.data.trim().replace(/\\s+/g, ' ');
          if (/[a-z]{2}/i.test(s) && !n.parentElement?.closest('[translate=no]') && lookUp(s) === null) language.missing.add(s) });
        t.content.querySelectorAll(labelled).forEach((el) => labels.forEach((k) => { const s = el.getAttribute(k); if (s && lookUp(s) === null) language.missing.add(s) })) };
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
      const { pics, ...rest } = D; take(rest); take(R); take(communities); take(live);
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
