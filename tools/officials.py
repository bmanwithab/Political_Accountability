"""Write research/officials.json, the list of officials the research service can attach findings to.

Run it after the snapshot or the name tables in app.js change. tools/check.py fails if it is stale.
"""

import base64
import gzip
import json
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "deploy"))
from roster import supplement

target = root / "research/officials.json"


def table(app, name):
    """Read a flat { key: "value" } constant from app.js."""
    body = re.search(rf"const {name} = {{(.*?)\n}};", app, re.S)[1]
    return {k or bare: v for k, bare, v in re.findall(r'^\s*(?:"([^"]+)"|(\w+)): "([^"]*)",$', body, re.M)}


def officials():
    files = re.findall(r'src="(part\d+.js)"', (root / "index.html").read_text())
    packed = "".join((root / f).read_text().split('"')[1] for f in files)
    people = json.loads(gzip.decompress(base64.b64decode(packed)))["people"]
    supplement(root, people)
    app = (root / "app.js").read_text()
    chambers, ballot, earlier = (table(app, n) for n in ("offices", "ballotNames", "earlierRecord"))
    rows = []
    for key, person in people.items():
        # An earlier record is shown on the same person's current dashboard.
        if key in earlier.values():
            continue
        name = re.sub(r"\s+", " ", person["n"]).strip()
        name = re.sub(r"(,? Jr\.)( Jr\.)+$", r"\1", name)
        district = person["d"].strip()
        office = chambers[person["b"]]
        if person["b"] in ("Statewide", "Local"):
            office = district or office
        elif district:
            office += f", District {district}" if district.isdigit() else f", {district}"
        rows.append({"id": key, "name": name, "known_as": ballot.get(key, name), "office": office})
    return sorted(rows, key=lambda r: (r["known_as"], r["office"], r["id"]))


def text():
    return "[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in officials()) + "\n]\n"


if __name__ == "__main__":
    target.write_text(text(), encoding="utf-8")
