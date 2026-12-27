"""Cache public inputs in raw/. Run from the project root."""

from pathlib import Path
import subprocess as sp, concurrent.futures as cf, os, json, csv

Path("raw/imgs").mkdir(parents=True, exist_ok=True)
os.chdir("raw")


def get(item):
    key, p = item
    url = (
        p
        if p.startswith("https")
        else "https://raw.githubusercontent.com/Votega/ga-"
        + p.replace("/", "/main/", 1)
        + ".json"
    )
    if not url.startswith("https://"):
        raise ValueError(url)
    if not Path(key).exists():
        print(key, flush=True)
        try:
            sp.run(
                [
                    "curl",
                    "-fsSL",
                    "--proto",
                    "=https",
                    "--max-time",
                    "180",
                    "--retry",
                    "2",
                    url,
                    "-o",
                    key + ".tmp",
                ],
                check=True,
            )
            os.replace(key + ".tmp", key)
        except sp.CalledProcessError:
            if not key.startswith("imgs/"):
                raise
            print("Missing portrait", key)


def run(d):
    with cf.ThreadPoolExecutor(6) as pool:
        list(pool.map(get, d.items()))


run(
    dict(
        m="legislators/data/all",
        v="legislators/sessions/2025-2026/votes",
        b="legislation/sessions/2025-2026/bills",
        fm="federal-legislators/data/members",
        fv="federal-legislators/data/votes",
        lo="local-government/data/officials/officials",
        sd="local-government/data/school-districts/districts",
        topic="local-government/data/mentions",
        zipdata="district-information/data/zips",
    )
)
d = {
    "vs": "legislators/sessions/2026-ss/votes",
    "places": "local-government/data/places",
    "results": "races-elections/data/results/manifest",
}
for y in range(2017, 2025, 2):
    for k, p in [("m", "members"), ("v", "votes")]:
        d[k + str(y)] = f"legislators/sessions/{y}-{y+1}/{p}"
run(d)
d = {
    "orders": "https://raw.githubusercontent.com/Votega/ga-executive-orders/main/data/executive-orders.csv",
    "election": "races-elections/results/2026-general/results",
    "runoff": "races-elections/results/2026-general-runoff/results",
    "ids": "https://unitedstates.github.io/congress-legislators/legislators-current.json",
}
for c in range(115, 119):
    for t in ("members", "rollcalls", "votes"):
        k = f"HS{c}_{t}"
        d[k] = f"https://voteview.com/static/data/out/{t}/{k}.csv"
run(d)
run(
    {
        "executive": "https://www.votega.org/assets/data/ga-executive.json",
        "stock": "https://www.votega.org/assets/data/ga-congress-trades.json",
        **{
            str(y)
            + ".zip": f"https://www.fec.gov/files/bulk-downloads/20{y}/weball{y}.zip"
            for y in range(18, 27, 2)
        },
    }
)
photos = {
    "imgs/" + str(i["legisGaGovId"]): i["imageUrl"]
    for i in json.load(open("m"))["members"]
    if i.get("imageUrl")
}
photos.update(
    {
        "imgs/"
        + x["officeId"]: (
            "https://www.votega.org/" + x["imageUrl"]
            if x["imageUrl"].startswith("assets")
            else x["imageUrl"]
        )
        for x in json.load(open("executive"))["officials"]
        if x.get("imageUrl")
    }
)
photos.update(
    {
        "imgs/" + i: f"https://bioguide.congress.gov/bioguide/photo/{i[0]}/{i}.jpg"
        for i in {
            x["bioguide_id"]
            for n in range(115, 119)
            for x in csv.DictReader(open("HS%d_members" % n))
            if x["state_abbrev"] == "GA"
        }
    }
)
photos.update(
    {
        "imgs/" + i["bioguideId"]: i["depiction"]["imageUrl"]
        for i in json.load(open("fm"))["members"]
        if i.get("depiction")
    }
)
run(photos)
