"""Build the fixed 2017–2026 Georgia snapshot. Run from the raw cache."""

import json, csv, zipfile, io, os, collections, gzip, base64, re, sys
from pathlib import Path
from PIL import Image, ImageOps, ImageFile

ImageFile.LOAD_TRUNCATED_IMAGES = True
out = Path(sys.argv[1] if len(sys.argv) > 1 else "ga")


def read(k):
    return json.load(open(k))


people = {}
votes = []
pics = {}
src = {}


def source(key, path):
    src[key] = "https://github.com/Votega/ga-" + path.replace("/", "/blob/main/", 1)


def person(id, name, body, seat, party, url, status="", photo="", com=None, cred=""):
    people[id] = dict(
        id=id,
        n=name,
        b=body,
        d=str(seat or ""),
        p="Democratic" if party == "Democrat" else party or "",
        u=url,
        s=status or "",
        img=photo or "",
        c=com or [],
        credit=cred,
        h=people.get(id, {}).get("h", []),
    )


def portrait(id):
    try:
        im = Image.open("imgs/" + id)
        im.draft("RGB", (320, 400))
        im = ImageOps.exif_transpose(im)
        im.thumbnail((176, 230))
        buf = io.BytesIO()
        im.convert("RGB").save(buf, "WEBP", quality=78)
        pics[id] = base64.b64encode(buf.getvalue()).decode()
    except Exception as e:
        print(id, e)


codes = {
    "Yea": "Y",
    "Nay": "N",
    "Excused": "E",
    "Not Voting": "X",
    "Jeffries": "J",
    "Johnson (LA)": "L",
    "Present": "P",
}


def importvotes(f, key, ids, fed=False):
    data = read(f)
    groups = {}
    for vid, v in data["votes"].items():
        roll = vid.split("-")[0]
        if roll not in groups:
            u = ""
            if fed:
                s = v["session"]
                r = v["rollNumber"]
                u = (
                    f'https://clerk.house.gov/Votes/{v["date"][:4]}{r}'
                    if v["chamber"] == "House"
                    else f"https://www.senate.gov/legislative/LIS/roll_call_votes/vote119{s}/vote_119_{s}_{r:05}.htm"
                )
            groups[roll] = dict(
                id=key + "~" + roll,
                t=v["date"],
                b=("US " if fed else "GA ") + v["chamber"].split()[0],
                r=v["rollNumber"],
                q=v["motionText"],
                a=v["yea"],
                z=v["nay"],
                res=v.get("resultText") or v["result"],
                docs=[],
                v={},
                u=u,
                k=key,
            )
        groups[roll]["docs"].append(
            [v["bill"] or "", v["title"] or "", v["billUrl"] or ""]
        )
    for oid, rows in data["memberVotes"].items():
        id = ids[oid]
        for x in rows:
            g = groups[x["voteId"].split("-")[0]]
            code = codes[x["vote"]]
            assert g["v"].get(id, code) == code
            g["v"][id] = code
    votes.extend(groups.values())


for y in range(2017, 2026, 2):
    a = str(y) if y != 2025 else ""
    key = f"{y}-{y+1}"
    ids = {}
    source(key, "legislators/sessions/" + key + "/votes.json")
    source(
        key + " roster",
        "legislators/"
        + ("sessions/" + key + "/members.json" if a else "data/all.json"),
    )
    for x in read("m" + a)["members"]:
        id = str(x["legisGaGovId"])
        ids[x["id"]] = id
        ch = x["chamber"].split()[0]
        person(
            id,
            x["name"],
            "GA " + ch,
            x["district"],
            x["party"],
            x.get("officialWebsiteUrl")
            or "https://www.legis.ga.gov/members/" + ch.lower() + "/" + id,
            "Historical" if a else x.get("status"),
            x.get("imageUrl"),
            x.get("committees"),
            "Georgia General Assembly",
        )
        people[id]["h"].append([key, "GA " + ch, str(x["district"]), x["party"]])
    importvotes("v" + a, key, ids)
source("2026 special", "legislators/sessions/2026-ss/votes.json")
importvotes("vs", "2026 special", ids)
for c in range(115, 119):
    key = str(c)
    ids = {}
    for t in ["members", "rollcalls", "votes"]:
        src[key + ("" if t == "votes" else " " + t)] = (
            f"https://voteview.com/static/data/out/{t}/HS{c}_{t}.csv"
        )
    for x in csv.DictReader(open("HS%d_members" % c)):
        if x["state_abbrev"] != "GA":
            continue
        id = x["bioguide_id"]
        assert id
        ids[x["icpsr"]] = id
        parts = x["bioname"].split(", ")
        name = " ".join([parts[1], parts[0]] + parts[2:]).title()
        seat = int(float(x["district_code"])) or ""
        person(
            id,
            name,
            "US " + x["chamber"],
            seat,
            {100: "Democratic", 200: "Republican"}[int(float(x["party_code"]))],
            "https://bioguide.congress.gov/search/bio/" + id,
            "Historical",
            f"https://bioguide.congress.gov/bioguide/photo/{id[0]}/{id}.jpg",
            cred="Biographical Directory of Congress",
        )
        people[id]["h"].append(
            [
                str(2017 + 2 * (c - 115)) + "–" + str(2018 + 2 * (c - 115)),
                "US " + x["chamber"],
                str(seat),
                people[id]["p"],
            ]
        )
    group = {}
    for x in csv.DictReader(open("HS%d_rollcalls" % c)):
        ch = x["chamber"]
        r = int(x["clerk_rollnumber"])
        s = x["session"]
        day = x["date"]
        u = (
            f"https://clerk.house.gov/Votes/{day[:4]}{r}"
            if ch == "House"
            else f"https://www.senate.gov/legislative/LIS/roll_call_votes/vote{c}{s}/vote_{c}_{s}_{r:05}.htm"
        )
        group[ch, x["rollnumber"]] = dict(
            id=key + "~" + ch + x["rollnumber"],
            t=day,
            b="US " + ch,
            r=r,
            q=x["vote_question"],
            a=x["yea_count"],
            z=x["nay_count"],
            res=x["vote_result"],
            docs=[[x["bill_number"], x["vote_desc"] or x["dtl_desc"], ""]],
            v={},
            u=u,
            k=key,
        )
    for _, ch, r, icp, cast, *_ in csv.reader(open("HS%d_votes" % c)):
        if icp in ids and cast != "0":
            group[ch, r]["v"][ids[icp]] = {
                "1": "Y",
                "6": "N",
                "9": "X",
                "7": "P",
                "8": "P",
                "2": "B",
                "3": "A",
                "4": "D",
                "5": "F",
            }[cast]
    votes.extend(group.values())
for x in read("fm")["members"]:
    id = x["bioguideId"]
    d = x.get("depiction") or {}
    person(
        id,
        x["firstName"] + " " + x["lastName"],
        "US " + x["chamber"].split()[0],
        x.get("district"),
        x["partyName"],
        x["officialWebsiteUrl"],
        photo=d.get("imageUrl"),
        com=x["committees"],
        cred=d.get("attribution"),
    )
    people[id]["h"].append(
        ["2025–2026", people[id]["b"], people[id]["d"], people[id]["p"]]
    )
source("119", "federal-legislators/data/votes.json")
source("119 roster", "federal-legislators/data/members.json")
importvotes("fv", "119", {k: k for k in people}, True)
src["Executive"] = "https://www.votega.org/assets/data/ga-executive.json"
for x in read("executive")["officials"]:
    url = x["imageUrl"]
    person(
        x["officeId"],
        x["name"],
        "Statewide",
        x["title"],
        x["party"],
        x["officialWebsiteUrl"],
        photo="https://www.votega.org/" + url if url.startswith("assets") else url,
        cred="Via VoteGA executive directory",
    )
for id, p in people.items():
    if p["img"]:
        portrait(id)
print("legislators", len(people), "portraits", len(pics))
source("ZIP", "district-information/data/zips.json")
source("Bills", "legislation/sessions/2025-2026/bills.json")
source("Orders", "executive-orders/data/executive-orders.csv")
for k, p in [
    ("Officials", "officials/officials"),
    ("Meetings", "mentions"),
    ("Places", "places"),
    ("Schools", "school-districts/districts"),
]:
    source(k, "local-government/data/" + p + ".json")
places = {a["placeId"]: a for a in read("places")["places"]}
for j, x in enumerate(read("lo")["officials"]):
    a = x["jurisdiction"]
    name = places.get(a, {}).get("name", a.replace("-", " ").title())
    person(
        "l" + str(j),
        x["name"],
        "Local",
        name + " · " + (x["role"] or "") + " " + (x["seat"] or ""),
        x["party"],
        x["source"],
        x["status"]
        or ("Incoming" if (x["takes_office"] or "") > "2026-12-27" else "Listed"),
    )
for k, loc, names, url in [
    (
        "city",
        "Hogansville",
        [
            "Jake Ayers",
            "Michael Taylor, Jr.",
            "Jason Baswell",
            "Mandy Neese",
            "Mark Ayers",
            "Kandis Strickland",
        ],
        "https://www.cityofhogansville.org/MayorAndCouncil.aspx",
    ),
    (
        "county",
        "Troup County",
        [
            "Patrick Crews",
            "James L. Thrailkill, Sr.",
            "Rex Scott",
            "Jimmy D. McCamey, Jr.",
            "J. Morris Jones, III",
        ],
        "https://www.troupcountyga.gov/government/local_elected_officials.php",
    ),
    (
        "board",
        "Troup County Schools",
        [
            "Allen Simpson",
            "Ferrell Blair",
            "Mark Thompson",
            "Anne O’Brien",
            "Dan McAlexander",
            "Claude Foster III",
            "Kevin Dunn",
        ],
        "https://www.troup.org/school-board",
    ),
]:
    src[loc] = url
    for j, n in enumerate(names):
        role = (
            (("Council " + str(j)) if j else "Mayor")
            if k == "city"
            else (
                "Board of Education " + str(j + 1)
                if k == "board"
                else ("Commissioner" if j else "Chairman")
            )
        )
        person(k + str(j), n, "Local", loc + " · " + role, "", url, "Listed")
orders = [
    [x["date"], x["issuedBy"], x["number"], x["title"], x["category"], x["url"]]
    for x in csv.DictReader(open("orders"))
    if "2017" <= x["year"] <= "2026"
]
bills = [
    [
        x["identifier"],
        x["title"],
        x["status"],
        x["statusDate"],
        x["billUrl"],
        [str(a["legisGaGovId"]) for a in x["sponsors"]],
        x["textUrl"],
    ]
    for x in read("b")["bills"]
]
meet = [
    [
        x["date"],
        x["placeName"],
        x["body"],
        x["topic"],
        x["matchedTerms"],
        x["sourceUrl"],
    ]
    for x in read("topic")["mentions"]
    if "2017" <= (x["date"] or "") <= "2026-12-27"
]
school = [[x["name"], x["officialUrl"]] for x in read("sd")["districts"]]
elections = []
for f in ["election", "runoff"]:
    a = read(f)
    m = a["metadata"]
    source(f, "races-elections/results/" + m["election"] + "/results.json")
    for x in a["contests"]:
        elections.append(
            [
                m["electionDate"],
                x["office"],
                x["district"],
                x["totalVotes"],
                [
                    [i["candidate"], i["party"], i["votes"], i["winner"]]
                    for i in x["candidates"]
                ],
                m["resultsPage"],
            ]
        )
stock = read("stock")
src["Trades"] = "https://www.votega.org/assets/data/ga-congress-trades.json"
trades = [
    [
        x["transaction_date"],
        a["bioguideId"],
        x["ticker"],
        x["asset_name"],
        x["transaction_type"],
        x["amount_range_label"],
        x["owner"],
        x["doc_url"],
        x["filing_date"],
    ]
    for a in stock["byMember"].values()
    for x in a["trades"]
    if "2017" <= (x["transaction_date"] or "") <= "2026-12-27"
]
src["FEC IDs"] = (
    "https://unitedstates.github.io/congress-legislators/legislators-current.json"
)
fec = {i: x["id"]["bioguide"] for x in read("ids") for i in x["id"].get("fec", [])}
money = []
for y in range(18, 27, 2):
    src["FEC 20" + str(y)] = (
        f"https://www.fec.gov/files/bulk-downloads/20{y}/weball{y}.zip"
    )
    z = zipfile.ZipFile(str(y) + ".zip")
    for row in csv.reader(
        io.TextIOWrapper(z.open(z.namelist()[0]), encoding="latin1"), delimiter="|"
    ):
        if row[18] == "GA" and row[0][0] in "HS":
            money.append(
                [
                    2000 + y,
                    row[0],
                    row[1],
                    row[4],
                    row[5],
                    row[7],
                    row[17],
                    row[27],
                    fec.get(row[0], ""),
                ]
            )
votes.sort(key=lambda v: v["t"], reverse=True)
assert len(set(x["id"] for x in votes)) == len(votes)
data = dict(
    people=people,
    votes=votes,
    orders=orders,
    bills=bills,
    meet=meet,
    school=school,
    elections=elections,
    trades=trades,
    money=money,
    zip=read("zipdata")["zips"],
    src=src,
    pics=pics,
)
print(
    {k: len(v) for k, v in data.items()}, collections.Counter(v["t"][:4] for v in votes)
)
raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
s = base64.b64encode(gzip.compress(raw, 6, mtime=0)).decode()
print(len(s))
for p in out.glob("part*.js"):
    p.unlink()
for i in range(0, len(s), 400000):
    (out / f"part{i//400000}.js").write_text(
        'chunks.push("' + s[i : i + 400000] + '")\n'
    )
snap = s
page = out / "index.html"


def refresh_part_scripts(html, count):
    """Swap only the generated part scripts. Every other script keeps its place."""
    tags = "\n".join(
        f'    <script src="part{i}.js"></script>' for i in range(count)
    )
    html, n = re.subn(
        r'(?:[ \t]*<script src="part\d+\.js"></script>\s*?\n)+',
        lambda m: tags + "\n",
        html,
    )
    assert n == 1, "Expected one block of part scripts in index.html"
    return html


page.write_text(refresh_part_scripts(page.read_text(), (len(snap) + 399999) // 400000))
