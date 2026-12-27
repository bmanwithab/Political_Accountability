"""Build records.js: bill outcomes, Congress bills, vetoes and office contacts.

Usage: python tools/records.py CACHE_DIR
CACHE_DIR holds these VoteGA files (CC BY-SA 4.0), kept out of the repository:
  bills.json  ga-legislation/main/sessions/2025-2026/bills.json
  spons.csv   ga-federal-legislators/main/sessions/119th/sponsorship.csv
  fm.json     ga-federal-legislators/main/data/members.json
  m.json      ga-legislators/main/data/all.json
explanations.json is written by AI from official titles and abstracts, then reviewed by hand.
"""

import base64, collections, csv, gzip, json, re, sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
cache = Path(sys.argv[1])


def read(name):
    return json.loads((cache / name).read_text())


def summary(text):
    """Official abstract without the legal boilerplate. The source cuts it at 500 characters."""
    t = re.sub(r"\s+", " ", text or "").strip()
    cut = len(t) >= 495 and not t.endswith(".")
    t = re.sub(r"^A BILL to be entitled an Act to ", "", t, flags=re.I)
    t = re.sub(r"Official Code of Georgia Annotated|O\.C\.G\.A\.", "Georgia Code", t)
    t = re.sub(
        r"; ?(to provide for related matters|to repeal conflicting laws|and for other purposes)(?=;|\.|$)",
        "",
        t,
    )
    t = t[:1].upper() + t[1:]
    return t + "…" if cut else t


explained = json.loads((root / "tools/explanations.json").read_text())
bills, vetoes = {}, []
signed = 0
for b in read("bills.json")["bills"]:
    key = b["identifier"]
    primary = [str(s["legisGaGovId"]) for s in b["sponsors"] if s["primary"]]
    bills[key] = [
        b["stage"]["kind"],
        b["stage"]["label"],
        primary[0] if len(primary) == 1 else "",
        summary(b.get("abstract")) if key[1] == "B" else "",
        explained.get(key, ""),
    ]
    act = b.get("governorAction") or {}
    signed += act.get("status") == "Signed"
    if act.get("status") == "Vetoed":
        why = [s for s in b["governorStatements"] if s["kind"] == "veto"]
        text = re.sub(r"\s+", " ", why[0]["text"]) if why else ""
        text = re.sub(r" ?(For the foregoing reasons|Accordingly|Therefore),? .{0,20}VETO.*$", "", text)
        vetoes.append(
            [act["decisionDate"], key, b["title"], text, why[0]["sourceUrl"] if why else ""]
        )
assert set(explained) <= set(bills)

congress = collections.defaultdict(lambda: {"own": [], "co": 0, "colaw": 0})
for r in csv.DictReader((cache / "spons.csv").open()):
    who = congress[r["bioguideId"]]
    law = "Became Public Law" in r["latestAction"]
    if r["role"] == "sponsor":
        who["own"].append(
            [r["introducedDate"], r["billType"] + " " + r["billNumber"], r["title"], r["latestAction"], r["actionDate"], r["billUrl"], int(law), r["policyArea"]]
        )
    else:
        who["co"] += 1
        who["colaw"] += law
for who in congress.values():
    who["own"].sort(reverse=True)

contact = {}
for m in read("m.json")["members"]:
    contact[str(m["legisGaGovId"])] = [m.get("phone") or "", m.get("address") or "", m.get("email") or ""]
for m in read("fm.json")["members"]:
    c = m.get("contactInfo") or {}
    place = ", ".join(x for x in (c.get("officeAddress"), "Washington, DC " + str(c.get("zipCode") or "")) if x)
    place = place.split(", ")[0] if "Washington, DC" in (c.get("officeAddress") or "") else place
    place = re.sub(r"  +", ", ", place)
    contact[m["bioguideId"]] = [c.get("phoneNumber") or "", place if c.get("officeAddress") else "", ""]

out = {
    "bills": bills,
    "governor": {"signed": signed, "vetoes": sorted(vetoes, reverse=True)},
    "congress": congress,
    "contact": contact,
}
raw = json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode()
packed = base64.b64encode(gzip.compress(raw, 9, mtime=0)).decode()
(root / "records.js").write_text(f'const recordChunk = "{packed}";\n')
print(len(raw), len(packed), signed, len(vetoes), {k: (len(v["own"]), v["co"]) for k, v in congress.items()})
