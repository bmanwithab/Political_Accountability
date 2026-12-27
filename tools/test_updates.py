"""Check updates/update.py against small files in each publisher's documented format. No network.

python tools/test_updates.py            run the checks
python tools/test_updates.py DIR        also leave the finished JSON files in DIR for a browser test
"""

import importlib.util, io, json, os, sys, tempfile, urllib.error, urllib.parse, zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
tmp = Path(tempfile.mkdtemp())
os.environ.update(LIVE_DIR=sys.argv[1] if len(sys.argv) > 1 else str(tmp / "live"), STATE_DIR=str(tmp / "state"), FEC_API_KEY="secret-key", OPENSTATES_API_KEY="secret-state-key")
spec = importlib.util.spec_from_file_location("update", root / "updates/update.py")
u = importlib.util.module_from_spec(spec)
spec.loader.exec_module(u)
u.time.sleep = lambda s: None

HOUSE = {
    "C001103": ("Earl", "Carter", 1), "B000490": ("Sanford", "Bishop", 2), "J000311": ("Brian", "Jack", 3),
    "J000288": ("Henry", "Johnson", 4), "W000788": ("Nikema", "Williams", 5), "M001208": ("Lucy", "McBath", 6),
    "M001218": ("Richard", "McCormick", 7), "S001189": ("Austin", "Scott", 8), "C001116": ("Andrew", "Clyde", 9),
    "C001129": ("Mike", "Collins", 10), "L000583": ("Barry", "Loudermilk", 11), "A000372": ("Rick", "Allen", 12),
}  # fmt: skip
SENATE = {"O000174": ("Jon", "Ossoff"), "W000790": ("Raphael", "Warnock")}
members = [
    dict(bioguideId=k, firstName=f, lastName=l, chamber="House of Representatives", district=str(d), partyName="Republican", committees=["House Committee on Rules"])
    for k, (f, l, d) in HOUSE.items()
] + [dict(bioguideId=k, firstName=f, lastName=l, chamber="Senate", district=None, partyName="Democratic", committees=[]) for k, (f, l) in SENATE.items()]
state = [
    dict(id=f"p{i}", legisGaGovId=90000 + i, name=f"New Member{i}", chamber="Senate" if i < 56 else "House of Representatives", district=i + 1 if i < 56 else i - 55, party="Republican", status=None, committees=["Rules"])
    for i in range(236)
]
statewide = ["ga-lt-governor", "ga-secretary-of-state", "ga-attorney-general", "ga-agriculture-commissioner", "ga-labor-commissioner", "ga-insurance-commissioner", "ga-school-superintendent", "ga-psc-1"]


def roll(date, bill, chamber, **more):
    return dict(bill=bill, title="Test measure", billUrl="https://www.legis.ga.gov/legislation/1", chamber=chamber, date=date, yea=100, nay=70, motionText="PASSAGE", result="Pass", rollNumber=1, **more)


def zipped(name, text):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        z.writestr(name, text)
    return out.getvalue()


def bar(width, **cells):
    row = [""] * width
    for k, v in cells.items():
        row[int(k[1:])] = str(v)
    return "|".join(row)


def fec(name):
    year, file = name.split("/")
    if year == "2028":
        return None  # The next cycle is not published yet.
    if file.startswith("weball"):
        return zipped("weball.txt", "\n".join([bar(30, c0=f"H0GA{i:05}", c1="TEST, NAME", c4="REP", c5=1000, c7=900, c17=400, c18="GA", c27="09/30/2026") for i in range(60)] + [bar(30, c0="H0TX00001", c18="TX")]))
    if file.startswith("cm"):
        return zipped("cm.txt", bar(15, c0="C1", c1="FIRST PAC", c13="FIRST HOSPITAL CO") + "\n" + bar(15, c0="C2", c1='QUOTE " PAC', c13="NONE"))
    if file.startswith("cn"):
        return zipped("cn.txt", bar(15, c0="H0GA00000", c9="C9"))
    gifts = []
    for i in range(14):
        c = f"H0GA{i:05}"
        gifts += [
            bar(22, c0="C1", c5="24K", c14=5000, c16=c), bar(22, c0="C1", c5="24K", c14=2500, c16=c), bar(22, c0="C2", c5="24Z", c14=100, c16=c),
            bar(22, c0="C2", c5="24K", c14=9999, c16=c, c19="X"),  # memo line, already counted elsewhere
            bar(22, c0="C2", c5="24A", c14=700, c16=c), bar(22, c0="C1", c5="24E", c14=300, c16=c),
        ]  # fmt: skip
    return zipped("itpas2.txt", "\n".join(gifts))


def measure(number, title, kind, label, chamber="lower", steps=(), sponsor=90060, **more):
    """One Georgia bill as VoteGA publishes it."""
    steps = [list(x) for x in steps] + [["ahead", "—", ""]] * (6 - len(steps))
    return dict(dict(
        identifier=number, title=title, abstract="A BILL to be entitled an Act to amend Title 48 of the O.C.G.A., so as to test; to provide for related matters; and for other purposes.",
        legislationType="GEN", chamber=chamber, status="Filed", statusDate="2027-01-14T10:00:00", billUrl="https://www.legis.ga.gov/legislation/1", textUrl="https://www.legis.ga.gov/api/legislation/document/20272028/1",
        sponsors=[dict(name="New Member", primary=True, legisGaGovId=sponsor)], committees=[dict(chamber=chamber, name="Ways & Means")], stage=dict(kind=kind, label=label, steps=steps),
    ), **more)  # fmt: skip


def meeting(name, start, bills):
    return dict(name=name, status="tentative", start_date=start, all_day=False, location=dict(name="State Capitol, 450 CAP, 206 Washington St SW, Atlanta, GA 30334"),
                agenda=[dict(related_entities=[dict(name=b, entity_type="bill") for b in bills])], documents=[dict(links=[dict(url="https://www.legis.ga.gov/agenda.pdf")])])  # fmt: skip


DAYS = [[1, "2027-01-11"], [5, "2027-01-15"], [6, "2027-01-25"], [28, "2027-03-05"], [40, "2027-04-02"]]
NOW_BILLS = dict(
    metadata=dict(legislativeCalendar=dict(lower=DAYS, upper=DAYS)),
    bills=[
        measure("HB 1", "Income tax; test measure", "floor", "Awaiting House vote", steps=[["done", "Ways & Means", "Reported Jan 14, 2027"], ["current", "Awaiting House vote", ""]]),
        measure("HB 2", "Baker County; board of education; test <b>measure</b>", "committee", "In House Ways & Means", steps=[["current", "Ways & Means", "Referred Jan 13, 2027"]]),
        measure("SB 7", "Schools; test measure", "governor", "Sent to Governor", "upper", stage=dict(kind="governor", label="Sent to Governor · must act by Jan 20, 2027", governorDeadline="2027-01-20", steps=[["done", "Education", ""]] * 5 + [["current", "On the Governor's desk", ""]])),
        measure("HR 3", "Test person; commend", "floor", "Awaiting House adoption", legislationType="PRIV"),
    ],
)


def answer(url, body, headers={}):
    p = urllib.parse.urlsplit(url)
    path, q = p.path, dict(urllib.parse.parse_qsl(p.query))
    if path.endswith("ga-legislation/main/latest.json"):
        return dict(biennium="2027-2028", sessions=[dict(slug="2027-2028", name="2027-2028 Regular Session", files=dict(bills="bills-now.json"))],
                    earlierBienniums=[dict(biennium="2025-2026", sessions=[dict(slug="2025-2026", files=dict(bills="never.json")), dict(slug="2026-ss", name="2026 Special Session", files=dict(bills="bills-ss.json"))]),
                                      dict(biennium="2023-2024", sessions=[dict(slug="2023-2024", files=dict(bills="never.json"))])])  # fmt: skip
    if path.endswith("bills-now.json"):
        return NOW_BILLS
    if path.endswith("bills-ss.json"):
        return dict(metadata=dict(legislativeCalendar=dict(lower=[[1, "2026-06-17"]], upper=[[1, "2026-06-17"]])), bills=[measure("SB 3EX", "Election Equipment Specifications and Standards Committee; establish", "signed", "Signed", "upper")])
    if p.hostname == "v3.openstates.org":
        assert headers == {"X-API-KEY": "secret-state-key"} and q["after"] == "2027-01-15"
        return dict(pagination=dict(max_page=1), results=[
            meeting("Senate Committee on Finance", "2027-01-20T19:00:00+00:00", ["SB 7", "HB 1"]),
            meeting("House Judiciary - CANCELLED", "2027-01-20T19:00:00+00:00", []),
            meeting("Joint Appropriations", "2027-07-20T13:30:00+00:00", []),
        ])  # fmt: skip
    if path.endswith("ga-legislators/main/latest.json"):
        return dict(biennium="2027-2028", sessions=[dict(slug="2027-2028", files=dict(votes="v.json")), dict(slug="2028-ss", files=dict(votes="s.json"))])
    if path.endswith("ga-legislators/main/data/all.json"):
        return dict(members=state)
    if path.endswith("ga-legislators/main/v.json"):
        return dict(votes={"1-10": roll("2027-02-01", "HB 1", "House of Representatives"), "1-11": roll("2027-02-01", "HB 2", "House of Representatives"), "0-1": roll("2025-02-01", "HB 3", "Senate")},
                    memberVotes={"p60": [dict(voteId="1-10", vote="Yea"), dict(voteId="1-11", vote="Yea")], "p61": [dict(voteId="1-10", vote="Nay")], "gone": [dict(voteId="1-10", vote="Nay")]})  # fmt: skip
    if path.endswith("ga-legislators/main/s.json"):
        return dict(votes={"9-1": roll("2028-06-01", "HB 1EX", "Senate")}, memberVotes={"p1": [dict(voteId="9-1", vote="Not Voting")]})
    if path.endswith("federal-legislators/main/data/members.json"):
        return dict(members=members)
    if path.endswith("federal-legislators/main/data/votes.json"):
        return dict(metadata=dict(congress=120), votes={"S120_1_00001": roll("2027-01-09", "S. 5", "Senate", session=1)}, memberVotes={"O000174": [dict(voteId="S120_1_00001", vote="Yea")]})
    if path.endswith("ga-executive.json"):
        return dict(officials=[dict(officeId="ga-governor", name="Keisha Lance Bottoms", title="Governor", party="Democratic", officialWebsiteUrl="https://gov.georgia.gov/")]
                    + [dict(officeId=o, name="Somebody New", title=o, party="Republican", officialWebsiteUrl=None) for o in statewide])  # fmt: skip
    if path.endswith("places.json"):
        return dict(places=[dict(placeId="appling", name="Appling County")])
    if path.endswith("officials.json"):
        return dict(officials=[dict(name="Leslie Burch", jurisdiction="appling", role="Chair", seat="At-Large", party=None, source="https://example.org/", status=None)]
                    + [dict(name=f"Local Person{i}", jurisdiction="appling", role="Member", seat=str(i), party=None, source=None, status=None) for i in range(420)])  # fmt: skip
    if path.endswith("mentions.json"):
        return dict(mentions=[dict(date="2027-01-05", placeName="Cobb County", body="Board", topic="alpr", matchedTerms=["flock"], sourceUrl="https://example.org/")] * 1500)
    if path.endswith("executive-orders.csv"):
        line = "2027-01-12,Keisha Lance Bottoms,01.12.27.01,Test order,Other,https://gov.georgia.gov/x,2027\n"
        return ("date,issuedBy,number,title,category,url,year\n" + line * 3900).encode()
    if path.endswith("ga-congress-trades.json"):
        t = dict(transaction_date="2027-01-02", ticker="X", asset_name="X Co", transaction_type="Purchase", amount_range_label="$1", owner=None, doc_url="https://example.org/", filing_date="2027-01-03")
        return dict(byMember=dict(a=dict(bioguideId="M001208", trades=[t] * 3000)))
    if path.endswith("legislators-current.json"):
        return [dict(id=dict(bioguide=k, fec=[f"H0GA{i:05}"]), terms=[dict(state="GA")]) for i, k in enumerate([*HOUSE, *SENATE])]
    if "/bulk-downloads/" in path:
        return fec(path.split("/bulk-downloads/")[1])
    if path.endswith("by_employer/"):
        assert q["api_key"] == "secret-key"
        return dict(results=[dict(employer=e, total=n, count=2) for e, n in [("RETIRED", 900), ("EMORY UNIVERSITY", 800), (None, 700), ("SELF-EMPLOYED", 600)]])
    if path.endswith("FD.zip"):
        year = path[-10:-6]
        if year == "2027":
            return None
        rows = "".join(
            f"<Member><Last>{l}</Last><First>{'Buddy' if k == 'C001103' else f}</First><FilingType>{t}</FilingType><StateDst>GA{d:02}</StateDst><FilingDate>8/5/{year}</FilingDate><DocID>{year}1</DocID></Member>"
            for k, (f, l, d) in HOUSE.items() for t in "OP"
        ) + "<Member><Last>Scott</Last><First>Zed</First><FilingType>C</FilingType><StateDst>GA08</StateDst><FilingDate>1/2/2020</FilingDate><DocID>7</DocID></Member>"  # fmt: skip
        return zipped("x.xml", "<FinancialDisclosure>" + rows + "</FinancialDisclosure>")
    if path.endswith("/contributions/"):
        name = q["contribution_honoree"]
        item = dict(contribution_type="feca", contributor_name="FIRST PAC", payee_name="Campaign", amount="1500.00", date="2026-05-01")
        first = dict(filing_uuid=name + q["filing_year"], registrant=dict(name="FIRST LOBBY LLC"), filing_document_url="https://lda.gov/filings/1/",
                     contribution_items=[dict(item, honoree_name="Rep. " + name), dict(item, honoree_name="Someone Else")])  # fmt: skip
        return dict(results=[first], next=None if "page" in q else url.replace("https:", "http:") + "&page=2")
    if path.endswith("districts.json"):
        return dict(districts=[dict(districtId=str(i), name=n, districtCensusId=f"{i:05}") for i, n in enumerate(["Baker County", *[f"District {i}" for i in range(179)]])])
    if "/ccd/" in path:
        if "sdf23" not in path:
            return None
        head = "LEAID\tNAME\tV33\tTOTALREV\tTFEDREV\tTSTREV\tTLOCREV\tTCURELSC\tTCURINST"
        rows = [f"13{i:05}\tX\t{-2 if i == 5 else 1000}\t20000000\t2000000\t10000000\t8000000\t15000000\t9000000" for i in range(180)]
        return zipped("sdf23_1a.txt", "\n".join([head, *rows, "4800001\tTX\t1\t1\t1\t1\t1\t1\t1"]))
    if path.endswith("spending_by_geography/"):
        assert body["geo_layer"] == "county"
        return dict(results=[dict(shape_code=f"13{i:03}", aggregated_amount=1e6 + i) for i in range(1, 322, 2)])
    if path.endswith("recipient/"):
        return dict(results=[dict(name="BIG CONTRACTOR", amount=5e5), dict(name="REFUNDED", amount=-5)])
    if path.endswith("zips.json"):
        return dict(zips={"30303": {}, "30230": {}})
    raise AssertionError("Unexpected request " + url)


def fake(url, body=None, headers={}, limit=0):
    u.check(url)
    got = answer(url, body, headers)
    if got is None:
        raise urllib.error.HTTPError(url, 404, "Not found", {}, None)
    return io.BytesIO(got if isinstance(got, bytes) else json.dumps(got).encode())


class Clock(u.datetime.date):
    @classmethod
    def today(cls):
        return cls(2027, 1, 15)


u.datetime.date = Clock
real = u.fetch
u.fetch = fake
status = {}
for name in u.SOURCES:
    u.run(name, status)
assert not [k for k, s in status.items() if s["error"]], status
votes = json.loads((u.LIVE / "votes.json").read_text())
live = json.loads((u.LIVE / "records.json").read_text())

assert votes["congress"] == 2027 and votes["biennium"] == 2027
got = {v["id"]: v for v in votes["votes"]}
assert set(got) == {"120~S120_1_00001", "2027-2028~1", "2028 special~9"}  # nothing from before the snapshot
assert len(got["2027-2028~1"]["docs"]) == 2 and got["2027-2028~1"]["v"] == {"90060": "Y", "90061": "N"}
assert "vote_120_1_00001" in got["120~S120_1_00001"]["u"]

g = live["money"]["givers"]["C001103"]["2026"]
assert g["gave"] == [["FIRST PAC", "FIRST HOSPITAL CO", 7500, "C1"], ['QUOTE " PAC', "NONE", 100, "C2"]], g  # memo line left out
assert g["for"][0][2] == 300 and g["against"][0][2] == 700 and g["gaveAll"] == [2, 7600]
assert [e[0] for e in g["employers"]] == ["EMORY UNIVERSITY"]
assert g["industries"] == {
    "health": [7500, 1, [["FIRST PAC", "FIRST HOSPITAL CO", 7500, "C1"]]], "unsorted": [100, 1, [['QUOTE " PAC', "NONE", 100, "C2"]]],
}, g  # fmt: skip
assert g["jobs"] == {"education": [800, 1, [["EMORY UNIVERSITY", 800]]]}
assert len(live["money"]["rows"]) == 60

# Industry rules, checked against names as committees and employers write them.
for line in """
health|AMERICAN HOSPITAL ASSOCIATION PAC
health|BLUE CROSS AND BLUE SHIELD OF GEORGIA
health|AMERICAN ASSOCIATION OF ORTHODONTISTS PAC
health|ELEVANCE HEALTH INC PAC
health|NATIONAL COMMUNITY PHARMACISTS ASSOCIATION PAC
finance|AFLAC INCORPORATED POLITICAL ACTION COMMITTEE
finance|CREDIT UNION LEGISLATIVE ACTION COUNCIL
finance|AMERICAN BANKERS ASSOCIATION PAC (BANKPAC)
finance|AMERICAN COUNCIL OF LIFE INSURERS PAC
finance|TRUIST FINANCIAL CORPORATION PAC
finance|NEW YORK LIFE INSURANCE COMPANY PAC
finance|ERNST & YOUNG PAC
finance|EMPLOYEES OF NORTHWESTERN MUTUAL PAC
finance|INVESTMENT COMPANY INSTITUTE PAC
housing|NATIONAL ASSOCIATION OF REALTORS PAC
housing|BUILD PAC OF THE NATIONAL ASSOCIATION OF HOME BUILDERS
housing|ASSOCIATED BUILDERS AND CONTRACTORS, INC. PAC
housing|VULCAN MATERIALS COMPANY PAC
farm|AMERICAN CRYSTAL SUGAR COMPANY PAC
farm|GEORGIA FARM BUREAU FEDERATION INC FEDERAL IMPACT FUND
farm|THE COCA-COLA COMPANY NONPARTISAN COMMITTEE FOR GOOD GOVERNMENT
farm|NATIONAL BEER WHOLESALERS ASSOCIATION PAC
farm|FARM CREDIT COUNCIL PAC
farm|NATIONAL COTTON COUNCIL COMMITTEE FOR THE ADVANCEMENT OF COTTON
farm|NATIONAL CHICKEN COUNCIL PAC
farm|ALTRIA GROUP INC PAC
defense|LOCKHEED MARTIN CORPORATION EMPLOYEES' PAC
defense|RTX CORPORATION PAC
defense|THE BOEING COMPANY PAC
transport|UNITED PARCEL SERVICE INC PAC
transport|DELTA AIR LINES PAC
transport|NATIONAL AUTOMOBILE DEALERS ASSOCIATION PAC
transport|NORFOLK SOUTHERN CORPORATION GOOD GOVERNMENT FUND
transport|UNION PACIFIC CORP. FUND FOR EFFECTIVE GOVERNMENT
transport|AMERICAN TRUCKING ASSOCIATIONS INC PAC
energy|SOUTHERN COMPANY SERVICES, INC. PAC
energy|KOCH, INC. POLITICAL ACTION COMMITTEE (KOCHPAC)
energy|AMERICA'S ELECTRIC COOPERATIVES PAC
energy|EXXON MOBIL CORPORATION PAC
energy|VALERO ENERGY CORPORATION PAC
tech|T-MOBILE US, INC. PAC (T-PAC)
tech|AT&T INC. FEDERAL PAC
tech|COMCAST CORPORATION & NBCUNIVERSAL PAC
tech|COX ENTERPRISES INC PAC
tech|MICROSOFT CORPORATION STAKEHOLDERS VOLUNTARY PAC
tech|NATIONAL ASSOCIATION OF BROADCASTERS PAC
business|THE HOME DEPOT INC. PAC
business|INTERNATIONAL FRANCHISE ASSOCIATION FRANCHISING PAC INC
business|WALMART INC. PAC FOR RESPONSIBLE GOVERNMENT
business|NATIONAL RESTAURANT ASSOCIATION PAC
business|CHAMBER OF COMMERCE OF THE USA PAC
business|NUCOR CORPORATION PAC
law|AMERICAN ASSOCIATION FOR JUSTICE PAC
law|HOLLAND & KNIGHT COMMITTEE FOR RESPONSIBLE GOVERNMENT
foreign|AMERICAN ISRAEL PUBLIC AFFAIRS COMMITTEE PAC
foreign|JSTREETPAC
guns|NATIONAL RIFLE ASSOCIATION OF AMERICA POLITICAL VICTORY FUND
guns|GIFFORDS PAC
abortion|EMILY'S LIST
abortion|SUSAN B. ANTHONY PRO-LIFE AMERICA CANDIDATE FUND
environment|LEAGUE OF CONSERVATION VOTERS ACTION FUND
labor|INTERNATIONAL BROTHERHOOD OF ELECTRICAL WORKERS PAC
labor|UNITED FOOD AND COMMERCIAL WORKERS INTERNATIONAL UNION ACTIVE BALLOT CLUB
labor|AIR LINE PILOTS ASSOCIATION PAC
labor|AMERICAN FEDERATION OF TEACHERS COPE
labor|MACHINISTS NON PARTISAN POLITICAL LEAGUE
education|UNIVERSITY OF GEORGIA
health|EMORY HEALTHCARE
education|EMORY UNIVERSITY
education|FULTON COUNTY SCHOOLS
education|MOREHOUSE COLLEGE
health|MOREHOUSE SCHOOL OF MEDICINE
law|KING & SPALDING LLP
unsorted|VALUE IN ELECTING WOMEN PAC
unsorted|CLUB FOR GROWTH PAC
unsorted|HUMAN RIGHTS CAMPAIGN PAC
unsorted|STATE OF GEORGIA
unsorted|FULTON COUNTY
unsorted|MAJORITY COMMITTEE PAC
unsorted|AMERIPAC: THE FUND FOR A GREATER AMERICA
unsorted|CAPITAL CITY LEADERS
unsorted|WOMEN VOTE FOR FREEDOM
farm|DELTA COTTON GROWERS
transport|HYUNDAI MOTOR MANUFACTURING
unsorted|FIRST PAC
unsorted|MANDELL HOLDINGS
""".strip().splitlines():
    want, name = line.split("|")
    assert u.industries.by_name(name) == want, (name, want, u.industries.by_name(name))
sort = u.industries.committee
assert sort("FRIENDS OF THE HOSPITAL", kind="H", role="P") == "politics" and sort("AIR PAC", "", "Q", "D") == "politics"
assert sort("PIPELINE COUNCIL", "", "Q", "U", "L") == "labor"  # the FEC says it is a union
assert sort("GOOD GOVERNMENT FUND", "NORFOLK SOUTHERN CORP", "Q", "B", "C") == "transport"

d = live["disclosures"]
assert "O000174" not in d and len(d["C001103"]) == 20
assert any("/ptr-pdfs/2026/20261.pdf" in x[2] for x in d["C001103"]) and d["C001103"][0][0] == "2026-08-05"
assert all(x[1] != "Candidate report" for x in d["S001189"])  # a different Scott
lobby = live["lobbying"]["O000174"]
assert lobby["total"] == 3000 and lobby["items"] == 2 and lobby["top"][0][0] == "FIRST LOBBY LLC", lobby
s = live["schools"]
assert s["year"] == 2023 and len(s["rows"]) == 179 and s["rows"]["Baker County"] == [1000, 15000, 9000, 40, 50, 10]
assert live["spending"]["year"] == 2026 and live["spending"]["counties"]["13285"][1] == [["BIG CONTRACTOR", 500000]]

b = json.loads((u.LIVE / "bills.json").read_text())["sessions"]
assert [(x["slug"], len(x["bills"])) for x in b] == [("2027-2028", 4), ("2026-ss", 1)] and "bills" not in live
first = b[0]["bills"][0]
assert first[5] == "Amend Title 48 of the Georgia Code, so as to test." and first[6:8] == [["90060"], 1], first
assert b[0]["bills"][3][5] == ""  # no legal text for a commendation
soon = live["upcoming"]
assert soon[0] == {"date": "2027-01-15", "time": "", "chamber": "GA House", "kind": "floor", "title": "Legislative day 5", "place": "State Capitol, Atlanta", "url": "https://www.legis.ga.gov/schedule/house"}, soon[0]
met = [x for x in soon if x["kind"] == "hearing"]
assert [(x["date"], x["time"], x["chamber"], x["place"]) for x in met] == [("2027-01-20", "2:00 PM", "GA Senate", "450 CAP"), ("2027-07-20", "9:30 AM", "GA House and Senate", "450 CAP")], met
assert [str(u.convenes(u.datetime.date.fromisoformat(d))) for d in ("2026-12-27", "2027-01-11", "2027-01-12")] == ["2027-01-11", "2027-01-11", "2028-01-10"]
# A session that suddenly loses bills is a broken download. The last good list stays up.
cut, NOW_BILLS["bills"] = NOW_BILLS["bills"], NOW_BILLS["bills"][:1]
u.run("bills", status)
assert status["bills"]["error"] and json.loads((u.LIVE / "bills.json").read_text())["sessions"] == b
NOW_BILLS["bills"] = cut
u.run("bills", status)

# A bad download keeps the last good copy and never publishes a key.
state.clear()
u.run("votes", status)
assert status["votes"]["error"] == "ValueError" and json.loads((u.LIVE / "votes.json").read_text()) == votes
u.SOURCES["money"][0] = lambda old: (_ for _ in ()).throw(ValueError("secret-key"))
u.run("money", status)
assert "secret-key" not in (u.LIVE / "status.json").read_text()
for bad in ("http://www.fec.gov/x", "https://example.org/x", "https://x.s3-us-gov-west-1.amazonaws.com/x"):
    try:
        u.check(bad)
        raise AssertionError(bad)
    except ValueError:
        pass
u.check("https://x.s3-us-gov-west-1.amazonaws.com/x", redirect=True)
print("update checks passed")
