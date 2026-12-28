"""Offline invariants for the December 2026 beta."""

import re, base64, json, gzip
from pathlib import Path

root = Path(__file__).resolve().parents[1]
files = re.findall(r'src="(part\d+.js)"', (root / "index.html").read_text())
d = json.loads(
    gzip.decompress(
        base64.b64decode(
            "".join((root / f).read_text().split('"')[1] for f in files), validate=True
        )
    )
)
p = d["people"]
assert all(re.fullmatch("[a-zA-Z0-9-]+", k) for k in p)
assert {v["t"][:4] for v in d["votes"]} == {str(i) for i in range(2017, 2027)}
assert len(set(v["id"] for v in d["votes"])) == len(d["votes"]) == 16006
assert sum(v["b"].startswith("GA") for v in d["votes"]) == 6913
assert all(
    v["k"] in d["src"]
    and v["docs"]
    and v["v"]
    and set(v["v"]) <= set(p)
    and (v["u"] or v["docs"][0][2])
    for v in d["votes"]
)
assert all(x[1] in p for x in d["trades"])
assert all(j in d["pics"] for j in p if not p[j]["s"])
assert d["zip"]["30230"]["usHouse"][0]["district"] == 3
assert len(d["school"]) == 180
print({k: len(v) for k, v in d.items()})

r = json.loads(
    gzip.decompress(
        base64.b64decode((root / "records.js").read_text().split('"')[1], validate=True)
    )
)
assert {b[0] for b in d["bills"]} == set(r["bills"])
assert set(r["congress"]) | set(r["contact"]) <= set(p)
kinds = [b[0] for b in r["bills"].values()]
assert kinds.count("signed") == r["governor"]["signed"] == 723
assert kinds.count("vetoed") == len(r["governor"]["vetoes"]) == 19
assert all(v[3] and v[4].startswith("https://gov.georgia.gov/") for v in r["governor"]["vetoes"])
explained = json.loads((root / "tools/explanations.json").read_text())
assert explained == {k: b[4] for k, b in r["bills"].items() if b[4]}

# A rebuild must replace only the part scripts and leave the app scripts alone.
source = (root / "tools/build.py").read_text()
body = source[source.index("def refresh_part_scripts") : source.index("page.write_text")]
scope = {"re": re}
exec(body, scope)
html = (root / "index.html").read_text()
assert scope["refresh_part_scripts"](html, len(files)) == html
grown = scope["refresh_part_scripts"](html, len(files) + 2)
assert re.sub(r' *<script src="part\d+.js"></script>\n', "", grown) == re.sub(
    r' *<script src="part\d+.js"></script>\n', "", html
)
assert f'part{len(files) + 1}.js' in grown
# Every runtime script must ship in the container.
docker = (root / "Dockerfile").read_text()
for name in re.findall(r'src="([a-z-]+\.js)', html):
    assert name in docker, name
# Scripts share one global scope, so a name declared twice breaks the whole page.
owners = {}
for name in re.findall(r'src="([a-z-]+\.js)', html):
    for word in re.findall(r"^(?:async )?(?:function\*?|const|let|class) ([\w$]+)", (root / name).read_text(encoding="utf-8"), re.M):
        assert owners.setdefault(word, name) == name, f"{word} is declared in {owners[word]} and {name}"
# The research service must offer the same officials.
import officials

assert officials.target.read_text(encoding="utf-8") == officials.text(), "Run python tools/officials.py"
# Bill pages: quotes come in equal numbers from each side, each with a speaker and a source page.
source = (root / "billpages.js").read_text()
sides = source.split("sides: {")[1:]
assert sides
for block in sides:
    favor, against = block.split("against:")
    against = against.split("\n    },")[0]
    count = [len(re.findall(r'"https://|wabe \+ "', x)) for x in (favor, against)]
    assert count[0] == count[1] > 0, block[:200]
for number in re.findall(r'^  "((?:[HS][BR]) \d+)":', source, re.M) + re.findall(r'^  "2025-2026\|(.+?)":', source, re.M):
    assert number in r["bills"], number
print("release checks passed")

# The historical supplement must also work without an updater or a network.
combined = {key: info.copy() for key, info in p.items()}
archive = officials.supplement(root, combined)
assert all(re.fullmatch(r"[a-zA-Z0-9-]+", k) for k in combined)
assert set(archive["people"]) <= set(archive["terms"]) <= set(combined)
for key, terms in archive["terms"].items():
    for office, start, end, refs, note in terms:
        assert 2017 <= start <= end <= 2026 and office and refs
        for ref in refs:
            url = archive["sources"][ref][1]
            assert url.startswith("https://") and not re.search(r"\.(json|zip|csv)\b|github", url)
assert all(k in p and p[k]["b"].startswith("US") for k in archive["fec"].values())
assert not any(x[8] and x[1] in archive["fec"] and archive["fec"][x[1]] != x[8] for x in d["money"])
contests = set()
for date, office, district, total, candidates, source in archive["elections"]:
    assert (date, office) not in contests
    contests.add((date, office))
    assert sum(c[2] for c in candidates) == total > 0
    assert all(not c[4] or c[4] in combined for c in candidates)
    assert all(c[3] == (c[2] * 2 > total) for c in candidates)
    assert source == archive["sources"]["election"][1]
assert len(contests) == 20
print(f"Archive checked with {len(combined)} source IDs, {len(contests)} additional election contests")

# The supplemental snapshot can be checked without downloading donor-level source files.
extra = json.loads(gzip.decompress(base64.b64decode(
    (root / "evidence-data.js").read_text().split('"')[1], validate=True)))
places = extra["local"]
geo = json.loads((root / "communities.js").read_text().split("=")[1].strip().rstrip(";"))
assert set(places) == {r[0].split("US")[1] for r in geo if not r[0].startswith("040")}
assert all(len(k) == 5 or (v["counties"] and all(c in places and len(c) == 5 for c in v["counties"]))
           for k, v in places.items())
assert sum("spent" in v and len(k) == 7 for k, v in places.items()) == 524
assert sum("spent" in v and len(k) == 5 for k, v in places.items()) == 159
budgets = [v["budget"] for v in places.values() if "budget" in v]
assert len(budgets) == len(set(budgets)) == 685
assert places["1355020"]["budget"] == "1501" and places["1339244"]["budget"] == "1186"
assert places["1334428"]["counties"] == ["13077"] and places["1339244"]["counties"] == ["13285"]
assert len(extra["schools"]) == 180 and set(extra["schools"]) == {x[0] for x in d["school"]}
motions = 0
for place in places.values():
    for date, url, decisions in place.get("meetings", []):
        assert date.startswith("2026-") and url.startswith("https://") and decisions
        for title, motion, passed, yes, no in decisions:
            assert title and motion and passed in (0, 1) and min(yes, no) >= 0 and yes + no > 0
            motions += 1
assert motions == 3992
assert len(extra["races"]) == len({tuple(r[:3]) for r in extra["races"]}) == 1003
for date, office, district, total, ballot in extra["races"]:
    assert "2017" <= date < "2026" and district and sum(c[2] for c in ballot) == total > 0
    assert all((not c[4] or c[4] in combined) and c[3] == (c[2]*2 > total) for c in ballot)
reports = extra["finance"]
assert len(reports) == len({f["ref"] for f in reports}) == 1709
assert sum(bool(f["id"]) for f in reports) == 499
assert all(not f["id"] or f["id"] in combined for f in reports)
assert all(set(f) == set("year ref name office district id committee party raised spent cash groups gifts closed".split())
           for f in reports)
gifts = [gift for f in reports for gift in f["gifts"]]
assert len(gifts) == 639 and all(re.search(r"\b(PAC|Political Action Committee)\b", n, re.I) and value > 0
                                 for n, value in gifts)
print(f"Checked {len(places)} places, {motions} imported motions and {len(reports)} Georgia campaign reports")
