"""Build the dated public supplement. python tools/evidence.py CACHE [--download]
See SOURCES.md. Download into a private cache. No individual donor names are exported.
"""
import base64
import collections
import csv
import gzip
import html
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(sys.argv[1])
CACHE.mkdir(parents=True, exist_ok=True)
CIVIC = "https://georgiacivicdata.org/api/v1/datasets/"
VOTE = "https://www.votega.org/assets/data/"
TED = "https://ted.cviog.uga.edu/financial-documents/budget_docs?field_report_type_target_id=13"
TOWNS = "https://www.gacities.com/gma-cities-districts/gma-member-cities"
PLACES = "https://raw.githubusercontent.com/Votega/ga-local-government/main/data/places.json"
BOARDS = "atlanta bibb bulloch carroll coweta dekalb douglas forsyth fulton jackson lumpkin socialcircle walker".split()
DATA = {
    "exp": CIVIC + "local_government_expenditures/download?detail=places&year_min=2017&year_max=2024&format=csv",
    "expco": CIVIC + "local_government_expenditures/download?detail=counties&year_min=2017&year_max=2024&format=csv",
    "ecsv": CIVIC + "election_results/download?detail=states&year_min=2017&year_max=2025&format=csv",
    "pco": "https://georgiacivicdata.org/api/v1/dimensions/place_counties/rows?limit=1000&format=csv",
    "nca": "https://raw.githubusercontent.com/Votega/ga-local-government/main/data/school-districts/districts.json",
    "sc2": CIVIC + "k12_expenditures/download?detail=districts&year=2025&format=csv",
    "bud": TED, "mgma": TOWNS, "votega": PLACES, "cross": VOTE + "id-crosswalk.json",
}
for name in (["local-" + b + "-" + kind for b in BOARDS for kind in ["meetings", "votes"]] +
             ["ga-campaign-finance" + s for s in ["", "-donors", "-history"]]):
    DATA[name + ".json"] = VOTE + name + ".json"
if "--download" in sys.argv:
    for name, url in DATA.items():
        subprocess.run(["curl", "-fsSL", "--retry", "2", url, "-o", str(CACHE / name)], check=True)


def read(name):
    return (CACHE / name).read_text(encoding="utf-8")


def records(name):
    return json.loads(read(name))


def norm(s):
    return re.sub("[^a-z0-9]", "", s.lower())


def rows(name):
    with (CACHE / name).open(encoding="utf-8-sig", newline="") as f:
        yield from csv.DictReader(f)


def snapshot():
    scripts = re.findall(r'src="(part\d+.js)"', (ROOT / "index.html").read_text())
    b64 = "".join((ROOT / f).read_text().split('"')[1] for f in scripts)
    return json.loads(gzip.decompress(base64.b64decode(b64)))


people = snapshot()["people"]
archive = json.loads((ROOT / "archive.js").read_text().split("const archive = ")[1].strip().rstrip(";"))
earlier = {"805": "ga-lt-governor", "875": "ga-secretary-of-state", "804": "ga-agriculture-commissioner",
           "787": "ga-psc-1", "4919": "W000788"}
geos = json.loads((ROOT / "communities.js").read_text().split("=")[1].strip().rstrip(";"))
by_id = {g.split("US")[1]: n for g, n, *_ in geos}
cities = {norm(n): k for k, n in by_id.items() if len(k) == 7}
counties = {norm(n.removesuffix(" County")): k for k, n in by_id.items() if len(k) == 5}


def local():
    places = collections.defaultdict(dict)
    for r in rows("pco"):
        if r["place_fips"] in by_id and r["county_fips"] in by_id:
            places[r["place_fips"]].setdefault("counties", []).append(r["county_fips"])
    for file, kind in [("exp", "place"), ("expco", "county")]:
        for r in rows(file):
            if r["expenditure_type"] != "all" or r["expenditure_function"] != "all":
                continue
            k = r[kind + "_fips"]
            assert by_id[k].removesuffix(" County") == r[kind + "_name"]
            if r["expenditure_amount"]:
                y = r["year"]
                series = places[k].setdefault("spent", {})
                assert y not in series and 2017 <= int(y) <= 2024
                series[y] = int(r["expenditure_amount"])
    for entity, kind, label in re.findall(r'<option value="(\d+)">(City|County): ([^<]+)', read("bud")):
        table = cities if kind == "City" else counties
        k = table.get(norm(html.unescape(label)))
        if k:
            assert "budget" not in places[k], (entity, label)
            places[k]["budget"] = entity
    # GMA's five-digit city codes use Census place FIPS. Never use the mailing city.
    directory = read("mgma").replace('\\"', '"')
    for name, code in re.findall(r'"CompanySort":"([^"]+)"[^{}]*?"FIPS_CODE":"(\d+)"', directory):
        k = "13" + code.zfill(5)
        if k in by_id and norm(name) == norm(by_id[k]):
            places[k]["city"] = re.sub("[^a-z0-9]+", "-", name.lower()).strip("-")
    keys = {}
    for p in records("votega")["places"]:
        k = cities.get(norm(p["name"].removeprefix("City of "))) if p["type"] == "city" else p["fips"]
        if not k or k not in by_id:
            continue
        keys[p["placeId"]] = k
        places[k]["body"] = p["name"]
        places[k]["agenda"] = p["links"].get("agendas_url") or p["links"].get("base_url")
    for tag in BOARDS:
        k = keys[tag]
        minutes = records(f"local-{tag}-meetings.json")
        votes = records(f"local-{tag}-votes.json")
        assert minutes["metadata"]["place"] == places[k]["body"]
        lookup = {(str(m["id"]), m["date"], m["body"]): m for m in minutes["meetings"]}
        meetings = []
        for m in votes["meetings"]:
            if m.get("minutesDraft"):
                continue
            if not ("2026-01-01" <= m["date"] <= "2026-12-24"):
                continue
            if m["body"] != "City Council" and not m["body"].lower().startswith("board of commissioners"):
                continue
            doc = lookup.get((str(m["id"]), m["date"], m["body"]))
            if not doc or not doc.get("minutesUrl"):
                continue
            decisions = []
            for item in m["items"]:
                for vote in item["motions"]:
                    if vote["result"] not in ("passed", "failed") or not item["name"]:
                        continue
                    motion = vote["motion"] or vote.get("resultText")
                    if not motion:
                        continue
                    tally = vote.get("tally") or [len(vote.get(side) or []) for side in ["yes", "no"]]
                    if len(tally) != 2 or not sum(tally):
                        continue
                    title = " ".join(item["name"].split())
                    decisions.append([title, motion, int(vote["result"] == "passed"), *tally])
            if decisions:
                meetings.append([m["date"], doc["minutesUrl"], decisions])
        if meetings:
            places[k]["meetings"] = sorted(meetings, key=lambda a: a[0], reverse=True)
    print("local", {x: sum(bool(p.get(x)) for p in places.values())
                    for x in ("spent", "budget", "city", "agenda", "meetings")})
    print("motions", {by_id[k]: sum(len(m[2]) for m in p["meetings"]) for k, p in places.items() if p.get("meetings")})
    assert sum("spent" in p for p in places.values()) == 683
    assert places['1355020']['spent']['2024'] == 52805508 and places['1355020']['budget'] == '1501'
    return places


def elections():
    # The party-qualified specials (e.g. 2018 HD 28) include re-run primaries.
    # Do not label those votes as general election results or seat winners.
    grouped = collections.defaultdict(list)
    for r in rows("ecsv"):
        if r["voting_method"] == "all" and re.fullmatch(r"\d+_state_(house|senate)_\d+(_special)?", r["contest_id"]):
            if r["election_type"] == "general" or "_special" in r["contest_id"]:
                grouped[r["contest_id"]].append(r)
    results = []
    for key, group in sorted(grouped.items()):
        first = group[0]
        date, chamber = first["election_date"], first["office"].split("_")[1].title()
        office = "Georgia State Senate" if chamber == "Senate" else "Georgia House of Representatives"
        district = int(key.split("_")[3])
        assert 1 <= district <= (180 if chamber == "House" else 56)
        assert len({r["candidate_id"] for r in group}) == len(group)
        total = sum(int(r["num_votes"]) for r in group)
        candidates = []
        for r in sorted(group, key=lambda c: -int(c["num_votes"])):
            name, votes, party = r["candidate_name"], int(r["num_votes"]), r["candidate_party"].title()
            assert total and abs(float(r["pct_of_contest_votes"]) - votes/total) < .00001
            candidates.append([name, party, votes, votes * 2 > total, ""])
        if "_special" in key:
            office += " (special runoff)" if "runoff" in first["election_type"] else " (special)"
        results.append([date, office, district, total, candidates])
    print("races", len(results), collections.Counter(x[0][:4] for x in results))
    assert len({tuple(r[:3]) for r in results}) == len(results)
    return results


def link_results(races):
    links = json.loads((ROOT / "tools/district_links.json").read_text())
    for date, office, district, _, candidates in races:
        b = "GA Senate" if "Senate" in office else "GA House"
        for c in candidates:
            key = "|".join([date, b, str(district), c[0], c[1]])
            if key in links:
                c[4] = links.pop(key)
                ids = [c[4]] + [n for n, v in earlier.items() if v == c[4]]
                assert any(h[1] == b and h[2] == str(district) for i in ids for h in people[i]["h"])
    assert not links


def finance(races):
    # Freeze the prior-system filing matches using their own cycle, office,
    # district, party and exact first/last names on a verified ballot line.
    historic = collections.defaultdict(set)
    for date, office, district, _, candidates, *_ in races + archive["elections"]:
        if date not in ["2022-11-08", "2024-11-05"] or "(" in office:
            continue
        office = {"Georgia State Senate": "State Senator", "Georgia House of Representatives": "State Representative"}.get(office, office)
        for name, party, _, _, official in candidates:
            if official:
                parts = re.sub(r"\b(Jr|Sr|III|II)\.?$", "", name).strip().split()
                historic[(int(date[:4]), office, str(district or ""), party[:3].upper(),
                          norm(parts[0]), norm(parts[-1]))].add(official)
    peach = records("ga-campaign-finance.json")
    donors = records("ga-campaign-finance-donors.json")
    legacy = records("ga-campaign-finance-history.json")
    assert peach["metadata"]["cycle"] == donors["metadata"]["cycle"] == 2026
    assert not peach["metadata"]["incompleteOffices"]
    mapped = {}
    for x in records("cross")["people"]:
        ids = x["ids"]
        key = str(ids.get("legisGaGovId") or ids.get("bioguideId") or "")
        if key not in people or not ids["peachfileFilerEntityIds"]:
            continue
        if x["provenance"]["peachfileFilerEntityIds"]["confidence"] != "high":
            continue
        for fid in ids["peachfileFilerEntityIds"]:
            assert fid not in mapped
            mapped[fid] = earlier.get(key, key)
    # Reviewed PeachFile entity IDs, including a few executive officeholders
    # whose 2026 candidacy has a different VoteGA record from the office.
    for fid, pid, surname in [
        ("102970", "ga-agriculture-commissioner", "Harper"), ("100004", "ga-insurance-commissioner", "King"),
        ("102946", "ga-school-superintendent", "Woods"), ("100056", "ga-labor-commissioner", "Rivera Holmes"),
        ("103362", "ga-psc-3", "Hubbard"), ("100035", "ga-attorney-general", "Carr"),
        ("102576", "ga-secretary-of-state", "Raffensperger"), ("101091", "ga-lt-governor", "Jones"),
    ]:
        assert surname in people[pid]["n"] and surname in peach["filers"][fid]["filerName"]
        assert mapped.setdefault(fid, pid) == pid
    out = []
    for system in (peach, legacy):
        for fid, f in system["filers"].items():
            if system is legacy and (f["electionCycleId"] not in [495, 763] or fid == "527388:495"):
                continue
            year, seat = f.get("cycleYear", 2026), str(f["district"] or "").lstrip("0")
            if system is legacy:
                ids = historic[(year, f["office"], seat, f["party"], norm(f["firstName"] or ""), norm(f["lastName"] or ""))]
                key = next(iter(ids)) if len(ids) == 1 else ""
            else:
                key = mapped.get(fid, "")
            details = donors["filers"].get(fid) if system is peach else None
            # Source gives ten transactions, not cumulative totals by donor.
            # Keep explicit PAC labels only. Never publish addresses or private donors.
            gifts = [[i["name"], i["amount"]] for i in (details or {}).get("largest", [])
                     if re.search(r"\bPAC\b|\bPolitical Action Committee\b", i["name"], re.I)]
            types = [[i["code"], i["amount"]] for i in (details or {}).get("byType", [])]
            name = " ".join(f["filerName"].split())
            out.append(dict(year=year, ref=fid, name=name, office=f["office"], district=seat,
                            id=key, committee=f.get("committeeName"), party=f.get("party"),
                            raised=f["totalRaised"], spent=f["totalSpent"], cash=f["cashOnHand"],
                            groups=types, gifts=gifts, closed=f.get("filerStatus") or ""))
    print("reports", collections.Counter((x["year"], bool(x["id"])) for x in out), "PAC gifts", sum(len(x["gifts"]) for x in out))
    assert len(out) == 1709 and sum(bool(x["id"]) for x in out) == 499
    return out


def schools():
    info = {r["districtId"]: r for r in records("nca")["districts"]}
    stats = collections.defaultdict(dict)
    for r in rows("sc2"):
        if r["district_type"] != "standard":
            continue
        d = info[r["district_code"]]
        assert r["district_census_id"] == d["districtCensusId"] and r["year"] == "2025"
        if r["expenditure_function"] in ("instruction", "transportation", "school_administration"):
            stats[d["name"]][r["expenditure_function"]] = float(r["expenditure_per_pupil"])
    assert len(stats) == 180 and all(len(s) == 3 for s in stats.values())
    return stats


if __name__ == "__main__":
    races = elections()
    link_results(races)
    result = {"schools": schools(), "races": races, "finance": finance(races), "local": local()}
    blob = json.dumps(result, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()
    data = base64.b64encode(gzip.compress(blob, mtime=0)).decode()
    (ROOT / "evidence-data.js").write_text('const evidenceChunk = "' + data + '";\n')
    print("bytes", len(data))
