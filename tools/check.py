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
