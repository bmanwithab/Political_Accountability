"""Build ballot-data.js for the ballot guide.

Usage: python tools/ballot.py RACES_DIR MEMBERS_JSON
  RACES_DIR     a checkout of https://github.com/Votega/ga-races-elections
  MEMBERS_JSON  data/all.json from https://github.com/Votega/ga-legislators

ballot/seed.json holds the upcoming elections, checked by hand. The rest adds what candidates
listed when they qualified to the 2026 results already in the snapshot. A candidate is linked to an
official only through an ID in the source, never through a matching name.
"""

import json, re, sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
OFFICES = {
    "U.S. Senate": "US Senate",
    "Labor Commissioner": "Commissioner of Labor",
    "Insurance & Fire Safety Commissioner": "Commissioner of Insurance",
}
# People the source lists without an ID. Each was confirmed as the same person from their campaign
# biography or news reports on December 27, 2026. Never add one because the names match.
KNOWN = {
    ("Lieutenant Governor", "Josh McLaurin"): "4942",
    ("Lieutenant Governor", "Greg Dolezal"): "4925",
    ("Attorney General", "Tanya Miller"): "5029",
    ("Commissioner of Insurance", "Keisha Sean Waites"): "801",
    ("U.S. House", "Houston Gaines"): "4955",
    ("Georgia State Senate", "Saira Draper"): "5038",
    ("Georgia State Senate", "Will Wade"): "4988",
    ("Georgia House of Representatives", "Farooq Mughal"): "5043",
    ("Commissioner of Agriculture", "Tyler Harper"): "ga-agriculture-commissioner",
    ("Commissioner of Insurance", "John King"): "ga-insurance-commissioner",
    ("State School Superintendent", "Richard Woods"): "ga-school-superintendent",
    ("Commissioner of Labor", "Bárbara Rivera Holmes"): "ga-labor-commissioner",
    ("PSC - District 3", "Peter Hubbard"): "ga-psc-3",
}
SUFFIX = {"jr", "sr", "ii", "iii", "iv"}


def surname(name):
    if "," in name and name.split(",")[1].strip().lower().strip(".") not in SUFFIX:
        name = name.split(",")[0]
    parts = [p for p in re.sub(r"[^a-z ]", "", name.lower().replace("-", " ")).split() if p not in SUFFIX]
    return parts[-1] if parts else ""


def main(races_dir, members_file):
    folder = Path(races_dir)
    members = json.loads(Path(members_file).read_text())["members"]
    seats = {m[k]: str(m["legisGaGovId"]) for m in members for k in ("id", "ocdPersonId") if m.get(k)}
    results = []
    for name in ("2026-general", "2026-general-runoff"):
        data = json.loads((folder / "results" / name / "results.json").read_text())
        results += [(data["metadata"]["electionDate"], c) for c in data["contests"]]
    # Every person in a race, whichever phase they were listed in.
    races = {}
    for race in json.loads((folder / "races/2026/races.json").read_text())["races"]:
        office = OFFICES.get(race["chamber"], race["chamber"])
        if office == "District Attorney":  # The circuit appears only in the race's ID.
            circuit = race["id"].removeprefix("da-").removesuffix("-2026").replace("-", " ").title()
            office = f"District Attorney - {circuit} Judicial Circuit"
        people = races.setdefault((office, str(race.get("district") or "")), [])
        for phase in race["phases"].values():
            for group in [phase.get("candidates") or [], *(phase.get("ballots") or {}).values()]:
                people += group
    past, unmatched = {}, []
    for date, contest in results:
        office, district = contest["office"], str(contest["district"] or "")
        psc = re.match(r"PSC - District (\d)", office)
        people = races.get(("Public Service Commissioner", psc[1]) if psc else (office, district), [])
        for c in contest["candidates"]:
            found = [x for x in people if surname(x.get("name") or "") == surname(c["candidate"])]
            if len({(x.get("name") or "").lower() for x in found}) > 1:
                found = [x for x in found if x["name"].lower() == c["candidate"].lower()]
            if c["incumbent"]:
                found += [x for x in people if x.get("type") == "incumbent" and not x.get("name")]
            extra = {}
            for x in found:
                # Someone may hold a different seat now, so both ID fields count.
                member = x.get("existingMemberId") or x.get("memberId") or ""
                web = x.get("website") or ""
                extra |= {
                    k: v
                    for k, v in {
                        "id": seats.get(member) or (member if re.fullmatch(r"[A-Z]\d{6}", member) else ""),
                        "web": web if web.startswith(("http://", "https://")) else "",
                        "job": (x.get("occupation") or "").strip(),
                        "fec": x.get("fecCandidateId") or "",
                    }.items()
                    if v
                }
            if (office, c["candidate"]) in KNOWN:
                extra["id"] = KNOWN[office, c["candidate"]]
            if c["incumbent"]:
                extra["inc"] = 1
            if not found:
                unmatched.append((office, district, c["candidate"]))
            if extra:
                past[f"{date}|{office}|{district}|{c['candidate']}"] = extra
    data = {**json.loads((root / "ballot/seed.json").read_text()), "past": past}
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    (root / "ballot-data.js").write_text(f"const ballotData = {text};\n")
    print(len(past), "candidates with details.", len(unmatched), "without:", unmatched)


main(*sys.argv[1:])
