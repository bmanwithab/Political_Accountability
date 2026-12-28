"""Rebuild the historical statewide races from three Secretary of State county archives.
Usage: python tools/archive_elections.py NOV2018.zip DEC2018.zip NOV2022.zip
Prints the elections array for archive.js. See SOURCES.md for downloads and definitions.
"""
import csv
import io
import json
import re
import sys
from collections import Counter
from zipfile import ZipFile

# Reviewed ballot lines for these three elections only. IDs are for the candidate
# in this contest. An empty ID leaves the name readable with no profile link.
RACES = {
    "Governor": [("Brian Kemp", "ga-governor"), ("Stacey Abrams", "58"), ("Ted Metz", ""), ("Shane Hazel", "")],
    "Lieutenant Governor": [("Geoff Duncan", "818"), ("Sarah Riggs Amico", ""), ("Burt Jones", "ga-lt-governor"), ("Charlie Bailey", ""), ("Ryan Graham", "")],
    "Secretary of State": [("Brad Raffensperger", "ga-secretary-of-state"), ("John Barrow", ""), ("Smythe DuVal", ""), ("Bee Nguyen", "4917"), ("Ted Metz", "")],
    "Attorney General": [("Chris Carr", "ga-attorney-general"), ("Charlie Bailey", ""), ('Jennifer "Jen" Jordan', "4918"), ("Martin Cowen", "")],
    "Commissioner of Agriculture": [("Gary Black", "ga-black"), ("Fred Swann", ""), ("Tyler Harper", "ga-agriculture-commissioner"), ("Nakita Hemingway", ""), ("David Raudabaugh", "")],
    "Commissioner of Insurance": [("Jim Beck", "ga-beck"), ("Janice Laws", ""), ("Donnie Foster", ""), ("John King", "ga-insurance-commissioner"), ("Janice Laws Robinson", "")],
    "State School Superintendent": [("Richard Woods", "ga-school-superintendent"), ("Otha E. Thornton, Jr.", ""), ("Alisha Thomas Searcy", "")],
    "Commissioner of Labor": [("Mark Butler", "ga-butler"), ("Richard Keatley", ""), ("Bruce Thompson", "844"), ('William "Will" Boddie, Jr.', "4889"), ("Emily Anderson", "")],
    "PSC - District 3": [("Chuck Eaton", "ga-eaton"), ("Lindy Miller", ""), ("Ryan Graham", "")],
    "PSC - District 5": [("Tricia Pridemore", "ga-psc-5"), ("Dawn A. Randolph", ""), ("John Turpish", "")],
}
PARTIES = {"rep": "Republican", "dem": "Democratic", "lib": "Libertarian", "l": "Libertarian"}
DATES = ("2018-11-06", "2018-12-04", "2022-11-08")


def read(path, date):
    races = {k.lower(): k for k in RACES}
    counts, coverage = Counter(), Counter()
    with ZipFile(path) as z:
        files = [k for k in z.namelist() if "/summary/" in k and k.lower().endswith(".zip")]
        assert len({k.split("/")[-1].split("_")[0] for k in files}) == len(files) == 159
        for f in files:
            with ZipFile(io.BytesIO(z.read(f))) as county:
                raw = county.read("summary.csv").decode("cp1252")
            seen = set()
            for row in csv.reader(io.StringIO(raw)):
                if len(row) < 5:
                    continue
                title = re.split(r"/|\(vote", row[1].lower())[0].strip()
                title = re.sub(r"^public service commission, district ([35]) - .+", r"psc - district \1", title)
                if title not in races:
                    continue
                office = races[title]
                label = row[2].lower().replace('""', '"')
                # One county codes this Libertarian ballot line differently. See SOURCES.md.
                if date == "2022-11-08" and "/Calhoun_" in f and label == "david raudabaugh (ind)":
                    label = "david raudabaugh (lib)"
                party = PARTIES[re.search(r"\(([a-z]+)\)$", label)[1]]
                label = re.sub(r"( *\([a-z]+\))+$", "", label).strip().rstrip(".")
                if label == "t. metz":
                    label = "ted metz"
                (name, key), = [x for x in RACES[office] if x[0].lower().rstrip(".") == label]
                line = office, name, party, key
                assert line not in seen, (f, line)
                seen.add(line)
                counts[line] += int(row[4])
                coverage[line] += 1
    assert set(coverage.values()) == {159}, coverage
    result = []
    for office in RACES:
        votes = [(n, p, v, i) for (o, n, p, i), v in counts.items() if o == office]
        if not votes:
            continue
        total = sum(v[2] for v in votes)
        people = [[n, p, v, v * 2 > total, i] for n, p, v, i in sorted(votes, key=lambda x: -x[2])]
        district = int(office[-1]) if office.startswith("PSC") else None
        result.append([date, office, district, total, people, "https://sos.ga.gov/page/historical-elections-results"])
    return result


if __name__ == "__main__":
    groups = [read(f, d) for f, d in zip(sys.argv[1:], DATES, strict=True)]
    assert [len(x) for x in groups] == [10, 2, 8]
    print(json.dumps([x for group in reversed(groups) for x in group], ensure_ascii=False, indent=2))
