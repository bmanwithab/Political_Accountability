"""Keep the public site's records current. Runs beside nginx in the public container.

Each source below fetches one official or published dataset, checks it, and saves a small JSON file.
A source that fails keeps its last good copy, records the error and tries again later. The site
works without any of these files, using the snapshot it was built with.

  python3 update.py            run forever, each source on its own schedule
  python3 update.py --once     run every source once and exit
  python3 update.py --once votes money

Settings, all optional:
  LIVE_DIR      where the site reads the files (default /usr/share/nginx/html/live)
  STATE_DIR     last good copies (default /data). Mount a volume here to keep them across deploys
  FEC_API_KEY   free key from api.data.gov. Adds the employers of a campaign's donors
  LDA_API_KEY   free key from lda.gov. Makes lobbying updates faster
  OPENSTATES_API_KEY  free key from open.pluralpolicy.com. Adds Georgia committee meetings
"""

import collections, csv, datetime, gzip, io, json, os, re, sys, tempfile, time, traceback
import urllib.error, urllib.parse, urllib.request, zipfile, zoneinfo
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import industries

LIVE = Path(os.getenv("LIVE_DIR", "/usr/share/nginx/html/live"))
STATE = Path(os.getenv("STATE_DIR", "/data"))
VOTEGA = "https://raw.githubusercontent.com/Votega/ga-"
FEC = "https://www.fec.gov/files/bulk-downloads/"
SNAPSHOT = "2026-12-01"  # Votes before this date are already in the site's snapshot.
DAY = 86400
HOSTS = {
    "raw.githubusercontent.com", "www.votega.org", "unitedstates.github.io", "www.fec.gov",
    "api.open.fec.gov", "disclosures-clerk.house.gov", "lda.gov", "lda.senate.gov",
    "nces.ed.gov", "api.usaspending.gov", "v3.openstates.org",
}  # fmt: skip


def today():
    return datetime.date.today()


class SameHosts(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, url):
        check(url, True)  # The FEC keeps its bulk files in government cloud storage.
        return super().redirect_request(req, fp, code, msg, headers, url)


def check(url, redirect=False):
    parts = urllib.parse.urlsplit(url)
    fec_storage = redirect and (parts.hostname or "").endswith(".s3-us-gov-west-1.amazonaws.com")
    if parts.scheme != "https" or not (parts.hostname in HOSTS or fec_storage):
        raise ValueError("Unexpected address " + url.split("?")[0])


opener = urllib.request.build_opener(SameHosts)


def fetch(url, body=None, headers={}, limit=400_000_000):
    """Download to a temporary file, so large archives never sit in memory."""
    check(url)
    data = json.dumps(body).encode() if body is not None else None
    head = {"User-Agent": "GeorgiaRecord/1.0 (public records site)", **headers}
    if data:
        head["Content-Type"] = "application/json"
    for attempt in range(4):
        try:
            out = tempfile.TemporaryFile()
            with opener.open(urllib.request.Request(url, data, head), timeout=90) as r:
                size = 0
                while block := r.read(1 << 18):
                    size += len(block)
                    if size > limit:
                        raise ValueError("File too large")
                    out.write(block)
            out.seek(0)
            return out
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or attempt == 3:
                raise
            wait = e.headers.get("Retry-After", "")
            time.sleep(min(int(wait), 300) if wait.isdigit() else 5 * 3**attempt)
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if attempt == 3:
                raise
            time.sleep(5 * 3**attempt)


def get(url, **kw):
    with fetch(url, **kw) as f:
        return json.load(f)


def missing(e):
    return isinstance(e, urllib.error.HTTPError) and e.code in (403, 404)


def need(ok, why):
    """Stop a broken download from replacing good records."""
    if not ok:
        raise ValueError(why)


def names_of(text):
    return set(re.sub(r"[^a-z ]", "", str(text or "").lower().replace("-", " ")).split())


# ---------------------------------------------------------------- Votes and officeholders
CODES = {"Yea": "Y", "Nay": "N", "Excused": "E", "Not Voting": "X", "Present": "P"}


def rolls(data, key, ids, federal=False):
    """Group the source's per-bill rows into roll calls, in the shape app.js uses."""
    out = {}
    for vid, v in data["votes"].items():
        if v["date"] < SNAPSHOT:
            continue
        roll = vid.split("-")[0]
        if roll not in out:
            url = ""
            if federal:
                n, s = v["rollNumber"], v["session"]
                url = (
                    f"https://clerk.house.gov/Votes/{v['date'][:4]}{n}"
                    if v["chamber"] == "House"
                    else f"https://www.senate.gov/legislative/LIS/roll_call_votes/vote{key}{s}/vote_{key}_{s}_{n:05}.htm"
                )
            out[roll] = dict(
                id=f"{key}~{roll}", t=v["date"], b=("US " if federal else "GA ") + v["chamber"].split()[0],
                r=v["rollNumber"], q=v["motionText"], a=v["yea"], z=v["nay"],
                res=v.get("resultText") or v["result"], docs=[], v={}, u=url, k=key,
            )  # fmt: skip
        out[roll]["docs"].append([v["bill"] or "", v["title"] or "", v["billUrl"] or ""])
    for member, rows in data["memberVotes"].items():
        for x in rows:
            roll = x["voteId"].split("-")[0]
            if roll in out and member in ids:
                # An unknown code, such as a candidate's name, counts as a named choice.
                out[roll]["v"][ids[member]] = CODES.get(x["vote"], "J")
    return [v for v in out.values() if v["v"]]


def votes(old):
    index = get(VOTEGA + "legislators/main/latest.json")
    state = get(VOTEGA + "legislators/main/data/all.json")["members"]
    state = [m for m in state if m["chamber"] in ("Senate", "House of Representatives")]
    need(len(state) >= 200, "State roster is too short")
    congress = get(VOTEGA + "federal-legislators/main/data/members.json")["members"]
    need(len(congress) >= 12, "Congress roster is too short")
    federal = get(VOTEGA + "federal-legislators/main/data/votes.json")
    number = str(federal["metadata"]["congress"])
    found = rolls(federal, number, {m["bioguideId"]: m["bioguideId"] for m in congress}, True)
    ids = {m["id"]: str(m["legisGaGovId"]) for m in state}
    for s in index["sessions"]:
        slug = s["slug"]
        key = slug[:4] + " special" if slug.endswith("ss") or "-ss" in slug else slug
        found += rolls(get(VOTEGA + "legislators/main/" + s["files"]["votes"]), key, ids)
    keep = {v["id"]: v for v in (old or {}).get("votes", [])}
    keep.update({v["id"]: v for v in found})
    people = [
        [str(m["legisGaGovId"]), m["name"], "GA " + m["chamber"].split()[0], str(m["district"]),
         "Democratic" if m["party"] == "Democrat" else m["party"] or "", m.get("officialWebsiteUrl") or "",
         m.get("status") or "", m.get("committees") or []]
        for m in state
    ] + [
        [m["bioguideId"], m["firstName"] + " " + m["lastName"], "US " + m["chamber"].split()[0],
         str(m.get("district") or ""), "Democratic" if m["partyName"] == "Democrat" else m["partyName"],
         m.get("officialWebsiteUrl") or "", "", m.get("committees") or []]
        for m in congress
    ]  # fmt: skip
    return {
        "biennium": int(index["biennium"][:4]),
        "congress": 2017 + 2 * (int(number) - 115),
        "people": people,
        "votes": sorted(keep.values(), key=lambda v: v["t"]),
    }


def statewide(old):
    rows = get("https://www.votega.org/assets/data/ga-executive.json")["officials"]
    need(len(rows) >= 8, "Statewide list is too short")
    return [[x["officeId"], x["name"], x["title"], x["party"] or "", x["officialWebsiteUrl"] or ""] for x in rows]


def local(old):
    base = VOTEGA + "local-government/main/data/"
    places = {p["placeId"]: p["name"] for p in get(base + "places.json")["places"]}
    rows = get(base + "officials/officials.json")["officials"]
    need(len(rows) >= 400, "Local list is too short")
    return [
        [x["name"], (places.get(x["jurisdiction"]) or x["jurisdiction"].replace("-", " ").title())
         + " · " + (x["role"] or "") + " " + (x["seat"] or ""), x["party"] or "", x["source"] or "", x["status"] or ""]
        for x in rows
    ]  # fmt: skip


def meetings(old):
    rows = get(VOTEGA + "local-government/main/data/mentions.json")["mentions"]
    need(len(rows) >= 1500, "Meeting list is too short")
    return [
        [x["date"], x["placeName"], x["body"], x["topic"], x["matchedTerms"], x["sourceUrl"]]
        for x in rows if (x["date"] or "") >= "2017"
    ]  # fmt: skip


def orders(old):
    with fetch(VOTEGA + "executive-orders/main/data/executive-orders.csv") as f:
        rows = list(csv.DictReader(io.TextIOWrapper(f, "utf-8")))
    need(len(rows) >= 3900, "Order list is too short")
    return [[x["date"], x["issuedBy"], x["number"], x["title"], x["category"], x["url"]] for x in rows if x["year"] >= "2017"]


def trades(old):
    data = get("https://www.votega.org/assets/data/ga-congress-trades.json")["byMember"]
    rows = [
        [x["transaction_date"], m["bioguideId"], x["ticker"], x["asset_name"], x["transaction_type"],
         x["amount_range_label"], x["owner"], x["doc_url"], x["filing_date"]]
        for m in data.values() for x in m["trades"] if (x["transaction_date"] or "") >= "2017"
    ]  # fmt: skip
    need(len(rows) >= 3000, "Trade list is too short")
    return rows


# ---------------------------------------------------------------- Georgia bills and what is coming up
def summary(text):
    """Official abstract without the legal boilerplate, as in tools/records.py."""
    t = re.sub(r"\s+", " ", text or "").strip()
    cut = len(t) >= 495 and not t.endswith(".")
    t = re.sub(r"^A BILL to be entitled an Act to ", "", t, flags=re.I)
    t = re.sub(r"Official Code of Georgia Annotated|O\.C\.G\.A\.", "Georgia Code", t)
    t = re.sub(r"; ?(to provide for related matters|to repeal conflicting laws|and for other purposes)(?=;|\.|$)", "", t)
    t = t[:1].upper() + t[1:]
    return t + "…" if cut else t


def bills(old):
    """Every Georgia measure since the snapshot's session, by session. Bill numbers restart every two years."""
    index = get(VOTEGA + "legislation/main/latest.json")
    sessions = index["sessions"] + [s for b in index.get("earlierBienniums") or [] if b["biennium"] >= "2025" for s in b["sessions"]]
    had = {s["slug"]: len(s["bills"]) for s in (old or {}).get("sessions", [])}
    out = []
    for s in sessions:
        slug = s["slug"]
        if slug == "2025-2026":  # already in the site's snapshot
            continue
        data = get(VOTEGA + "legislation/main/" + s["files"]["bills"])
        rows = []
        for b in data["bills"]:
            stage = b.get("stage") or {}
            lead = [str(x["legisGaGovId"]) for x in b["sponsors"] if x.get("primary") and x.get("legisGaGovId")]
            others = [str(x["legisGaGovId"]) for x in b["sponsors"] if not x.get("primary") and x.get("legisGaGovId")]
            now = {c["chamber"]: c.get("name") or "" for c in b.get("committees") or []}
            kind = b.get("legislationType") or ""
            rows.append([
                b["identifier"], b["title"], stage.get("kind") or "", stage.get("label") or b.get("status") or "",
                (b.get("statusDate") or "")[:10], "" if kind in ("PRIV", "NP") else summary(b.get("abstract")),
                lead + others, len(lead), b.get("billUrl") or "", b.get("textUrl") or "", stage.get("steps") or [],
                kind, stage.get("governorDeadline") or "", [now.get("lower", ""), now.get("upper", "")], b.get("chamber") or "",
            ])  # fmt: skip
        need(len(rows) >= 0.9 * had.get(slug, 0), "Bill list is too short")
        days = (data["metadata"].get("legislativeCalendar") or {})
        out.append({"slug": slug, "name": s["name"], "days": {k: days.get(k) or [] for k in ("lower", "upper")}, "bills": rows})
    # Newest first. A special session follows the regular one of its two years.
    out.sort(key=lambda s: (int(s["slug"][:4]) - (int(s["slug"][:4]) + 1) % 2, len(s["slug"]) < 9, s["slug"]), reverse=True)
    return {"sessions": out}


def convenes(day):
    """The next second Monday in January, when the Georgia Constitution has lawmakers meet."""
    for y in (day.year, day.year + 1):
        first = datetime.date(y, 1, 1)
        monday = first + datetime.timedelta((7 - first.weekday()) % 7 + 7)
        if monday >= day:
            return monday


CHAMBERS = {"lower": "GA House", "upper": "GA Senate"}


def hearings():
    """Committee meetings from Open States, which reads the General Assembly's public schedule."""
    key = os.getenv("OPENSTATES_API_KEY")
    if not key:
        return []
    zone, rows, page, pages = zoneinfo.ZoneInfo("America/New_York"), [], 1, 1
    while page <= min(pages, 15):
        query = dict(jurisdiction="ocd-jurisdiction/country:us/state:ga/government", after=today().isoformat(), per_page=20, page=page)
        url = "https://v3.openstates.org/events?" + urllib.parse.urlencode(query) + "&include=agenda&include=documents"
        got = get(url, headers={"X-API-KEY": key})
        time.sleep(7)  # The free plan allows 10 requests a minute.
        page, pages = page + 1, got["pagination"]["max_page"]
        for e in got["results"]:
            name = re.sub(r"\s+", " ", e["name"]).strip()
            if e.get("status") == "cancelled" or re.search(r"cancell?ed", name, re.I):
                continue
            chamber = "GA House and Senate" if re.search(r"\bjoint\b", name, re.I) else "GA Senate" if name.startswith("Senate") else "GA House"
            when, clock = e["start_date"][:10], ""
            if len(e["start_date"]) > 10 and not e.get("all_day"):
                at = datetime.datetime.fromisoformat(e["start_date"].replace("Z", "+00:00"))
                at = at.astimezone(zone) if at.tzinfo else at
                when, clock = at.date().isoformat(), at.strftime("%I:%M %p").lstrip("0")
            named = [x.get("name") or "" for a in e.get("agenda") or [] for x in a.get("related_entities") or [] if x.get("entity_type") == "bill"]
            agenda = [l["url"] for d in e.get("documents") or [] for l in d.get("links") or [] if str(l.get("url")).startswith("https://")]
            rows.append({
                "date": when, "time": clock, "chamber": chamber, "kind": "hearing", "title": name,
                "place": re.sub(r"^State Capitol, |, 206 Washington St.*$", "", (e.get("location") or {}).get("name") or ""),
                "url": "https://www.legis.ga.gov/schedule/" + {"GA House": "house", "GA Senate": "senate"}.get(chamber, "all"),
                "agenda": agenda[0] if agenda else "", "bills": sorted(set(filter(None, named))),
            })  # fmt: skip
    return rows


def upcoming(old):
    """Scheduled legislative days and committee meetings. The weekly email reads this list too."""
    rows, start = [], today().isoformat()
    saved = (read(STATE / "bills.json") or {}).get("sessions", [])
    for s in saved:
        for side, chamber in CHAMBERS.items():
            rows += [
                {"date": d, "time": "", "chamber": chamber, "kind": "floor", "title": f"Legislative day {n}", "place": "State Capitol, Atlanta", "url": "https://www.legis.ga.gov/schedule/" + chamber[3:].lower()}
                for n, d in s["days"][side] if d >= start
            ]  # fmt: skip
    # In January the chambers can meet for days before they publish a calendar, so do not skip to next year.
    first = convenes(today())
    if not rows and (first.year == today().year or today().month > 3):
        rows = [
            {"date": first.isoformat(), "time": "", "chamber": c, "kind": "floor", "title": "The General Assembly convenes", "place": "State Capitol, Atlanta", "url": "https://www.legis.ga.gov/schedule/" + c[3:].lower()}
            for c in CHAMBERS.values()
        ]  # fmt: skip
    return sorted(rows + hearings(), key=lambda r: (r["date"], r["kind"], r["chamber"]))


# ---------------------------------------------------------------- Campaign money
def cycle():
    y = today().year
    return y + y % 2


def table(url):
    """Rows of a pipe-delimited FEC bulk file."""
    with fetch(url) as f, zipfile.ZipFile(f) as z:
        name = max(z.namelist(), key=lambda n: z.getinfo(n).file_size)
        with z.open(name) as raw:
            yield from csv.reader(io.TextIOWrapper(raw, "latin1"), delimiter="|", quoting=csv.QUOTE_NONE)


def fec_ids():
    out = {}
    for x in get("https://unitedstates.github.io/congress-legislators/legislators-current.json"):
        if x["terms"][-1]["state"] == "GA":
            out.update({i: x["id"]["bioguide"] for i in x["id"].get("fec", [])})
    need(len(out) >= 14, "FEC id list is too short")
    return out


def money(old):
    ids, rows, givers = fec_ids(), [], {}
    for y in (cycle() - 2, cycle()):
        yy = f"{y % 100:02}"
        try:
            found = [
                [y, r[0], r[1], r[4], r[5], r[7], r[17], r[27], ids.get(r[0], "")]
                for r in table(f"{FEC}{y}/weball{yy}.zip") if len(r) > 27 and r[18] == "GA" and r[0][:1] in "HS"
            ]  # fmt: skip
            filers = {r[0]: r for r in table(f"{FEC}{y}/cm{yy}.zip") if len(r) > 13}
            names = {k: [r[1], r[13]] for k, r in filers.items()}
            sums = collections.defaultdict(lambda: collections.defaultdict(float))
            for r in table(f"{FEC}{y}/pas2{yy}.zip"):
                # 24K and 24Z are gifts to the campaign. 24E and 24A are separate spending for and against it.
                if len(r) > 19 and r[16] in ids and r[19] != "X":
                    kind = {"24K": "gave", "24Z": "gave", "24E": "for", "24A": "against"}.get(r[5])
                    if kind:
                        sums[ids[r[16]], kind][r[0]] += float(r[14] or 0)
            pcc = {}
            if os.getenv("FEC_API_KEY"):
                pcc = {r[0]: r[9] for r in table(f"{FEC}{y}/cn{yy}.zip") if len(r) > 9 and r[0] in ids and r[9]}
        except urllib.error.HTTPError as e:
            if not missing(e) or y != cycle():
                raise
            continue  # The new cycle's files are not published yet.
        rows += found
        for (who, kind), totals in sums.items():
            top = sorted(((t, c) for c, t in totals.items() if t > 0), reverse=True)
            entry = givers.setdefault(who, {}).setdefault(str(y), {})
            entry[kind] = [[names.get(c, [c, ""])[0], names.get(c, ["", ""])[1], round(t), c] for t, c in top[:10]]
            entry[kind + "All"] = [len(top), round(sum(t for t, _ in top))]
            if kind == "gave":
                entry["industries"] = industries.group([
                    (industry(filers.get(c)), t, [*names.get(c, [c, ""]), round(t), c]) for t, c in top
                ])  # fmt: skip
        for candidate, committee in pcc.items():
            who = ids[candidate]
            got = employers(committee, y)
            if got:
                entry = givers.setdefault(who, {}).setdefault(str(y), {})
                entry["employers"] = got[:10]
                entry["jobs"] = industries.group([(industries.by_name(name), t, [name, t]) for name, t, _ in got])
    need(len(rows) >= 50, "Campaign totals are too short")
    need(len(givers) >= 8, "Committee gifts matched too few officials")
    return {"rows": rows, "givers": givers}


def industry(r):
    """Columns 8, 9 and 12 of the FEC committee file are its designation, type and organization type."""
    return industries.committee(r[1], r[13], kind=r[9], role=r[8], org_type=r[12]) if r else "unsorted"


def employers(committee, y):
    query = urllib.parse.urlencode(
        dict(committee_id=committee, cycle=y, sort="-total", per_page=100, api_key=os.environ["FEC_API_KEY"])
    )
    rows = get("https://api.open.fec.gov/v1/schedules/schedule_a/by_employer/?" + query)["results"]
    skip = re.compile(r"^(null|n/?a|none|not employed|unemployed|retired|self.?employed|self|homemaker|information requested.*|requested|student)?$", re.I)
    return [[r["employer"], round(r["total"]), r["count"]] for r in rows if not skip.match((r["employer"] or "").strip())]


# ---------------------------------------------------------------- Disclosures and lobbying
KINDS = {"P": "Stock trade report", "O": "Annual report", "A": "Amended report", "C": "Candidate report", "X": "Extension request", "T": "Final report"}


def members():
    return get(VOTEGA + "federal-legislators/main/data/members.json")["members"]


def disclosures(old):
    """House filings only. The Senate's search requires each reader to accept its terms first."""
    house = [m for m in members() if m["chamber"].startswith("House")]
    out = collections.defaultdict(list)
    for y in range(2017, today().year + 1):
        try:
            with fetch(f"https://disclosures-clerk.house.gov/public_disc/financial-pdfs/{y}FD.zip") as f, zipfile.ZipFile(f) as z:
                tree = ET.fromstring(z.read(next(n for n in z.namelist() if n.lower().endswith(".xml"))))
        except urllib.error.HTTPError as e:
            if missing(e) and y == today().year:
                continue
            raise
        for m in tree.iter("Member"):
            g = lambda k: (m.findtext(k) or "").strip()
            # Two people can share a last name, so the first name must start the same way.
            who = next(
                (x["bioguideId"] for x in house
                 if g("StateDst").startswith("GA") and g("Last").lower() == x["lastName"].lower()
                 and re.match(re.escape(x["firstName"][:3]) + "|" + NICK.get(x["bioguideId"], "$^"), g("First"), re.I)),
                None,
            )  # fmt: skip
            if not who:
                continue
            folder = "ptr-pdfs" if g("FilingType") == "P" else "financial-pdfs"
            when = re.sub(r"^(\d+)/(\d+)/(\d+)$", lambda d: f"{d[3]}-{int(d[1]):02}-{int(d[2]):02}", g("FilingDate"))
            out[who].append([when or str(y), KINDS.get(g("FilingType"), "Other filing"),
                             f"https://disclosures-clerk.house.gov/public_disc/{folder}/{y}/{g('DocID')}.pdf"])  # fmt: skip
    need(len(out) >= 8, "Filings matched too few House members")
    return {k: sorted(v, reverse=True) for k, v in out.items()}


# Names officials use that differ from the roster's first name.
NICK = {"J000288": "Hank", "C001103": "Buddy", "M001218": "Rich", "A000372": "Rick"}


def lobbying(old):
    """Political gifts and event costs that lobbyists reported in honor of each member (form LD-203)."""
    key, out = os.getenv("LDA_API_KEY"), {}
    head = {"Authorization": "Token " + key} if key else {}
    pause = 0.6 if key else 4.2  # 120 or 15 requests a minute are allowed.
    for m in members():
        who, last = m["bioguideId"], m["lastName"]
        first = {m["firstName"].split()[0], NICK.get(who, m["firstName"].split()[0])}
        seen, sums = set(), {}
        for name in sorted(first):
            for y in (today().year - 1, today().year):
                url = "https://lda.gov/api/v1/contributions/?" + urllib.parse.urlencode(
                    dict(contribution_honoree=f"{name} {last}", filing_year=y, page_size=25)
                )
                for _ in range(80):
                    page = get(url, headers=head)
                    time.sleep(pause)
                    for filing in page["results"]:
                        if filing["filing_uuid"] in seen:
                            continue
                        seen.add(filing["filing_uuid"])
                        group = (filing.get("registrant") or {}).get("name") or "Not stated"
                        for i in filing.get("contribution_items") or []:
                            said = names_of(i.get("honoree_name"))
                            if not (names_of(last) <= said and any(names_of(n) <= said for n in first)):
                                continue
                            row = sums.setdefault(group, [0, 0, "", ""])
                            row[0] += float(i.get("amount") or 0)
                            row[1] += 1
                            if (i.get("date") or "") >= row[2]:
                                row[2], row[3] = i.get("date") or "", filing.get("filing_document_url") or ""
                    url = page.get("next")
                    if not url:
                        break
                    url = re.sub(r"^http:", "https:", url)
        top = sorted(((v[0], k, *v[1:]) for k, v in sums.items()), reverse=True)
        if top:
            out[who] = {
                "years": [today().year - 1, today().year],
                "total": round(sum(t[0] for t in top)), "groups": len(top), "items": sum(t[2] for t in top),
                "top": [[name, round(t), n, when, link] for t, name, n, when, link in top[:10]],
            }  # fmt: skip
    need(len(out) >= 5, "Lobbying reports matched too few members")
    return out


# ---------------------------------------------------------------- Where public money goes
def schools(old):
    """School district spending per student, from the NCES and Census school finance survey."""
    districts = get(VOTEGA + "local-government/main/data/school-districts/districts.json")["districts"]
    names = {"13" + d["districtCensusId"]: d["name"] for d in districts if d.get("districtCensusId")}
    for y in range(today().year - 1, today().year - 7, -1):
        try:
            f = fetch(f"https://nces.ed.gov/ccd/Data/zip/sdf{y % 100:02}_1a.zip")
        except urllib.error.HTTPError as e:
            if missing(e):
                continue
            raise
        with f, zipfile.ZipFile(f) as z:
            name = max((n for n in z.namelist() if n.lower().endswith((".txt", ".csv"))), key=lambda n: z.getinfo(n).file_size)
            with z.open(name) as raw:
                text = io.TextIOWrapper(raw, "latin1")
                first = text.readline()
                sep = "\t" if "\t" in first else "|" if "|" in first else ","
                head = [h.strip().strip('"').upper() for h in first.split(sep)]
                need({"LEAID", "V33", "TCURELSC", "TCURINST"} <= set(head), "School file columns changed")
                rows = {}
                for r in csv.reader(text, delimiter=sep):
                    r = dict(zip(head, r))
                    n = lambda k: float(r.get(k) or -1)
                    if r["LEAID"] in names and n("V33") > 0 and n("TCURELSC") > 0:
                        share = lambda k: round(100 * n(k) / n("TOTALREV")) if n(k) >= 0 and n("TOTALREV") > 0 else None
                        rows[names[r["LEAID"]]] = [
                            round(n("V33")), round(n("TCURELSC") / n("V33")),
                            round(n("TCURINST") / n("V33")) if n("TCURINST") > 0 else None,
                            share("TLOCREV"), share("TSTREV"), share("TFEDREV"),
                        ]  # fmt: skip
        need(len(rows) >= 150, "School spending matched too few districts")
        return {"year": y, "rows": rows}
    raise ValueError("No school finance file found")


SPEND = "https://api.usaspending.gov/api/v2/search/"


def spending(old):
    """Federal contracts and grants by where the work happens. Loans and benefit payments are left out."""
    y = today().year + (today().month >= 10) - 1  # last complete federal fiscal year
    base = {
        "time_period": [{"start_date": f"{y - 1}-10-01", "end_date": f"{y}-09-30"}],
        "award_type_codes": ["A", "B", "C", "D", "02", "03", "04", "05"],
    }
    state = {**base, "place_of_performance_locations": [{"country": "USA", "state": "GA"}]}
    ask = dict(filters=state, scope="place_of_performance", geo_layer="county", spending_level="transactions")
    rows = [r for r in get(SPEND + "spending_by_geography/", body=ask)["results"] if str(r["shape_code"]).startswith("13")]
    need(len(rows) >= 140, "Federal spending matched too few counties")
    out = {"year": y, "counties": {}, "zips": {}}

    def top(place):
        time.sleep(0.5)
        body = {"filters": {**base, "place_of_performance_locations": [place]}, "limit": 5, "page": 1}
        got = get(SPEND + "spending_by_category/recipient/", body=body)["results"]
        return [[r["name"], round(r["amount"])] for r in got if r["amount"] > 0]

    for r in rows:
        fips = str(r["shape_code"])
        out["counties"][fips] = [round(r["aggregated_amount"]), top({"country": "USA", "state": "GA", "county": fips[2:]})]
    zips = get(VOTEGA + "district-information/main/data/zips.json")["zips"]
    for code in zips:
        got = top({"country": "USA", "zip": code})
        if got:
            out["zips"][code] = got
    return out


# name: [function, how often in days, publisher shown to readers]
SOURCES = {
    "votes": [votes, 1, "Georgia General Assembly and Congress, via VoteGA"],
    "bills": [bills, 1, "Georgia bills since the 2025–26 session, via VoteGA"],
    "upcoming": [upcoming, 0.25, "Legislative calendar via VoteGA, and committee meetings via Open States"],
    "statewide": [statewide, 1, "Statewide officeholders, via VoteGA"],
    "local": [local, 1, "County and city officials, via VoteGA"],
    "meetings": [meetings, 1, "Local meeting records, via VoteGA"],
    "orders": [orders, 1, "Governor’s executive orders, via VoteGA"],
    "trades": [trades, 1, "Congressional stock trades, via Kadoa and VoteGA"],
    "money": [money, 3, "Federal Election Commission"],
    "disclosures": [disclosures, 3, "Clerk of the U.S. House"],
    "schools": [schools, 30, "National Center for Education Statistics"],
    "lobbying": [lobbying, 7, "Lobbying Disclosure Act reports, U.S. Senate"],
    "spending": [spending, 30, "USAspending.gov, U.S. Treasury"],
}


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), "utf-8")
    os.replace(tmp, path)


def read(path):
    try:
        return json.loads(path.read_text("utf-8"))
    except (OSError, ValueError):
        return None


def publish(status):
    """The site reads votes and records at startup, and bills only on the pages that show them."""
    write(LIVE / "votes.json", read(STATE / "votes.json") or {})
    write(LIVE / "bills.json", read(STATE / "bills.json") or {})
    write(LIVE / "records.json", {k: read(STATE / (k + ".json")) for k in SOURCES if k not in ("votes", "bills") and (STATE / (k + ".json")).exists()})
    write(LIVE / "status.json", status)


def run(name, status):
    job, _, publisher = SOURCES[name]
    entry = status.setdefault(name, {})
    entry["source"] = publisher
    entry["tried"] = int(time.time())
    try:
        write(STATE / (name + ".json"), job(read(STATE / (name + ".json"))))
        entry.update(ok=entry["tried"], error="")
        print(name, "updated", flush=True)
    except Exception as e:
        # Addresses can hold an API key, so keep them out of the public status file.
        entry["error"] = type(e).__name__ + (f" {e.code}" if isinstance(e, urllib.error.HTTPError) else "")
        text = traceback.format_exc()
        for secret in filter(None, map(os.getenv, ("FEC_API_KEY", "LDA_API_KEY", "OPENSTATES_API_KEY"))):
            text = text.replace(secret, "***")
        print(name, "failed, keeping the last good copy\n" + text, flush=True)
    write(STATE / "status.json", status)
    publish(status)


def due(name, status):
    s = status.get(name, {})
    age = time.time() - s.get("ok", 0)
    if not (STATE / (name + ".json")).exists():
        age = float("inf")
    return age > SOURCES[name][1] * DAY and time.time() - s.get("tried", 0) > 6 * 3600


if __name__ == "__main__":
    args = sys.argv[1:]
    status = read(STATE / "status.json") or {}
    if "--once" in args:
        for name in [a for a in args if a != "--once"] or SOURCES:
            run(name, status)
        sys.exit(any(s.get("error") for s in status.values()))
    publish(status)
    while True:
        for name in SOURCES:
            if due(name, status):
                run(name, status)
        time.sleep(1800)
