# Georgia Record · v0.3.0 beta

Search Georgia offices, compare recorded votes and examine financial and local records. This independent static app includes an offline snapshot dated December 27, 2026. No account, API key, ads, analytics, external fonts or server database. External citations and GitHub correction drafts open only when selected.

## Local and state records · December 28, 2026

Choose **Local** and search for a city, town or county. The selected Census ID controls spending, budget documents, council or commission records and school districts. Community, Meetings and Schools share that selection in the URL. For example, `/#community?place=16000US1355020` opens Newnan and `/#community?place=05000US13077` opens Coweta County. County school figures are labeled separately from city government. Missing municipal records remain unavailable. A motion can postpone or reject a proposal even when the motion passes.

Use **Money → Georgia campaigns** for state filings and large PAC payments, **Money → State audits** for spending findings, **Votes → Utility rates** for commission decisions and **Elections → Results** for historical district races. Open **Record coverage** on a dashboard for the periods linked to that official. These additions do not change voting participation.

The additional records are a reviewed snapshot. Daily updates do not replace them. The sources, dates, filters and scope are in [SOURCES.md](SOURCES.md). Build steps are in [AGENTS.md](AGENTS.md).

## Directory and comparisons

See [SOURCES.md](SOURCES.md) for the complete source register, data refresh steps, limitations and recommendations. Use **Officials → Find** to browse by office, party and two-year period. ZIP lookups use current districts. **Compare by office** on a dashboard shows other people listed for that office or district number. Boundaries can change.

**Officials → Compare** accepts current and former officials even without shared votes. For example, `/#compare?id=818&with=ga-lt-governor` compares two lieutenant governors and their separate legislative records. The period applies to roll calls, election dates, two-year FEC cycles and transactions. Office history shows the recorded spans that intersect it. A chamber selector narrows the choices. Only shared yea or nay votes count toward agreement. A comparison link contains public IDs and an optional period. It never includes personal votes or saved lists.

The 2017–2026 directory includes Georgia legislators, statewide executive and commission seats, both appellate courts, Georgia’s members of Congress and partial local coverage. Party labels refer to the listed office and period. Missing terms, dates or records remain explicitly unavailable. Links on verified names open the relevant dashboard in the same tab. The archive keeps the supplemental historical results separate from the 2026 ZIP ballot guide.

## Coolify

Choose the GitHub repository and main branch, Dockerfile build pack, root directory and container port **80**. Health check path is `/`. The site itself needs no database, PHP runtime, build variables or persistent volume. Set the optional `RESEARCH_URL` variable to show findings approved in the [research service](research/README.md). Set `VOICE_URL` only to open constituent voting. The Dockerfile copies only the browser application and public data. The repository does not configure hosting, DNS or a domain.

After hosting, append `/#official?id=O000174` to the site origin for a sample dashboard, `/#unity` for legislative comparisons or `/#community` for Georgia Census places and selected local decisions. Each official listing opens a shareable dashboard. Internal navigation stays in the same tab. External sources, including PDFs, open in new tabs. Interactive filters, dialogs and save actions stay in place.

## Spanish

The Español button in the header translates the page in the browser. A browser set to Spanish starts in Spanish, and `?lang=es` in an address opens the site in Spanish. The app's code stays in English. i18n.js replaces each piece of finished text with its entry in es.js, keeping the numbers and dates. Official bill titles, motions, documents and quotes stay in English. Spanish search words such as “escuela” also find English titles.

The entries were written by AI, and a bar at the top of every Spanish page says so. Have a fluent reader review es.js before promoting the Spanish site.

`python tools/test_spanish.py` lists interface text that has no Spanish entry.

## Report cards and sharing

Each dashboard has a Report card button. It opens a one-page Letter sheet to print or save as a PDF, with the scorecard, the latest key votes and a QR code back to the dashboard, plus a square picture for social media. Both read the finished dashboard, so their numbers always match it. Votes the reader picked are left off.

On the hosted site, the Share button copies a short address such as `/s/O000174`, or `/s/es/O000174` in Spanish. deploy/cards.py makes a page and a picture for each one during the Docker build, so a shared link shows the official's photo, name and office. The preview has no votes or totals, because those change daily and the pictures do not. These pages add about 100 MB to the image. The build also needs Docker Hub's `python:3.13-slim` image and PyPI.

## Email alerts

People can follow offices and get a weekly email. Sign-up stays closed until the service in alerts/ is running and `ALERTS_URL` is set on the public site. See [alerts/README.md](alerts/README.md) for the setup.

## Automatic updates

The public container runs `updates/update.py` beside nginx. It checks each source on its own schedule and writes JSON files under `/live/`, which the browser reads at startup. A source that fails or returns too few records keeps its last good copy. The Sources page shows when each one last worked. Without these files the site uses its built-in snapshot.

| Records | Source | Checked |
|---|---|---|
| Votes, legislators, Congress, statewide offices, local officials, meetings, orders, stock trades | VoteGA | Daily |
| Campaign totals, committee gifts, outside spending | FEC bulk files | Every 3 days |
| House financial disclosure filings | Clerk of the House | Every 3 days |
| Lobbyist giving that names a member (LD-203) | lda.gov | Weekly |
| School spending per student, all districts | NCES | Monthly |
| Federal contracts and grants by county and ZIP | USAspending.gov | Monthly |

Optional Coolify settings:

- A storage volume at `/data` keeps the last good copies across deployments. Without it the lists refill after each deployment, which can take over an hour.
- `FEC_API_KEY`, free from [api.data.gov](https://api.data.gov/signup/), adds the employers of a campaign’s donors, and sorts the largest ones by industry. Without it only committee gifts are sorted, which can understate money tied to an industry for members who turn down company committees.
- `LDA_API_KEY`, free from [lda.gov](https://lda.gov/api/register/), makes lobbying updates faster.
- `OPENSTATES_API_KEY`, free from [Open States](https://open.pluralpolicy.com/accounts/profile/), adds Georgia committee meetings to the What’s happening now page. Without it the page links to the official schedules.
- `UPDATES=off` turns updates off.

The server must be able to reach raw.githubusercontent.com, www.votega.org, unitedstates.github.io, www.fec.gov and its storage, disclosures-clerk.house.gov, lda.gov, nces.ed.gov and api.usaspending.gov.

Not updated automatically: bills introduced in the new Congress, election results, portraits and AI summaries. Those need a new snapshot. A new statewide officeholder gets a new page, and the previous page keeps its record.

## Is this true?

`#check` takes a claim in plain words and lists the votes, bills, filings and reviewed quotes that bear on it. It reads names, years, bill numbers, act names and topic words in the browser, so nothing is sent to a server and it works offline. It never gives a verdict, and it says what it could not check. `sameTopic` in check.js pairs everyday words with the terms used in official titles.

## Position changes

`#changes` and a section on every dashboard with votes compare each member's final votes by rule. Votes on the same motion, on the same title in a later session, and on different steps of one bill are listed apart, because bill text often changes between steps. Changes in statements come from the [research service](research/README.md#position-changes). Each needs two dated quotes, a second reviewer with a different political viewpoint and a request to the office for its explanation.

## Ballot guide

Elections opens on the ballot guide: coming races, election dates, and every 2026 race with its candidates side by side. Set `BALLOT_PASSWORD` (12 characters or more) and a storage volume at `/data` on the site in Coolify to turn on the ballot desk at `/ballot/desk`, where you list candidates, send them the same questions and publish their answers. Details are in ballot/README.md.

## Release 0.3.0

A rebuilt interface for public use. The data snapshot and the participation formula are unchanged.

- Every official has one page with everything on it, in a fixed order: key facts, votes, voting patterns, bills, executive orders or local records, money, the 2026 result for the seat, then background and sources. A section appears when there are records for it.
- **Key votes** are final votes on bills and resolutions decided 60 to 40 or closer, newest first. The rule is the same for everyone and lives in `isKey` in app.js. It reads the wording of the motion, so unusual motions can be missed.
- **Typical member** is the median among current members of the chamber with at least 100 eligible votes.
- **Donor industries and votes**: for each current member of Congress, committee gifts sorted by industry beside the member’s final votes on a matching topic in the same two years. `updates/industries.py` holds the sorting rules and moneyvotes.js holds the topics. State and local officials show that this is missing. A match does not prove influence, and the page says so first.
- **Scorecard**: every dashboard opens with the same 15 rows, from participation to promises. A missing record says so and why. Rows live in `scorecard` in scorecard.js.
- **Issues** are matched from words in official titles and filter votes on dashboards, the vote list and Common ground.
- **Voted both ways on one bill** lists measures where a member voted both ways on final votes in one session. **Spending** counts yea votes on final appropriations votes.
- records.js adds final outcomes and lead sponsors for 2025–26 Georgia measures, bills introduced in the 119th Congress through November 25, 2026, 723 signatures, 19 vetoes with the governor’s reasons, and office contacts.
- AI-written summaries of 65 Georgia measures with close votes are in tools/explanations.json. They use only the official title and abstract and are labeled wherever they appear.
- The election page makes a calendar reminder in the browser. Report a correction lists the corrections already made.
- Search accepts names in any order, ballot names such as Buddy Carter, places, ZIP and ZIP+4. ZIP results list the most likely district first with its share of the ZIP.
- Yea is always pine and nay is always gold. Party labels use blue for Democratic, red for Republican, purple for independents and identified minor parties, and gray for nonpartisan or unavailable affiliations.
- Filters are kept in the address, and Back returns to the same list and closes an open roll call.

Data handling fixed in this release:

- David Scott and Marjorie Taylor Greene voted in 2025–26 but are missing from the source’s roster for it, so their votes were left out of party majorities. Their previous seat and party are now carried forward and labeled. U.S. House party comparisons for 2025–26 change slightly.
- A suspended state representative was hidden from ZIP results. They now appear, marked as suspended.
- Five officials with a second record from earlier legislative service are joined by hand in `earlierRecord`. Never extend that list by matching names alone.
- Georgia bills that died when the session ended were shown as pending or passed. They now show their final outcome.
- FEC records for the same person and cycle are listed separately, because adding them counted transfers twice.

## Release 0.2.0

- The overall participation score is the percentage of eligible roll calls on which the official voted yea or nay. The denominator includes yea, nay, present and not voting. Excludes excused, unknown, paired and announced statuses and recognized nonbinary motions. Missing scores show N/A. This describes a recorded activity, not job performance, integrity or the value of a vote.
- Common Ground and Divided measure whether strict party majorities choose the same or opposite sides among Georgia members of one chamber. Tied parties count toward the denominator but neither numerator. Only motions with voters from both parties qualify. Unanimity uses all Georgia binary votes with at least two participants. Voting partners compares pairs with ten or more shared votes. Session rosters may miss mid-session changes.
- Community profiles use the [Census Bureau ACS 2020–24 five-year B02001](https://data.census.gov/table/ACSDT5Y2024.B02001) via [Census Reporter](https://censusreporter.org/tables/B02001/). Run `python tools/communities.py` to regenerate communities.js separately. Counts include Georgia, 159 counties and 675 Census places. No race is inferred for individuals and no racial representation scores are calculated.
- [Hogansville minutes](https://www.cityofhogansville.org/AgendasAndMinutes.aspx) cover 13 selected motions in six meetings. Direct PDF pages, the proposed city budget and [Troup](https://statnorth.us/school-districts/ga/troup-county) and [Coweta](https://statnorth.us/school-districts/ga/coweta-county) school operating figures are cited in the community view. These curated entries are maintained separately in unity.js. Local spending examples do not establish allocations by race or neighborhood.

## Open the app

Open index.html in a recent Chromium, Safari or Firefox browser with the part files alongside it. For local HTTP use, run the following from this folder and open [the dashboard](http://localhost:8000/).

```sh
python -m http.server 8000 --bind 127.0.0.1
```

For static hosting run `sh deploy/package.sh /tmp/georgia-record-site` with a fresh output directory. Publish that directory with its assets and live subdirectories together.

Try ZIP 30230, then verify your exact district using the state link. Search HB 974 under Bills to inspect its motions. Open Officials, then Compare, and pick two members of the same chamber. Open a roll call to record your own position. Open About to audit the datasets.

## What the snapshot covers

| Area | Included | Boundary |
|---|---|---|
| State votes | 6,913 roll calls | Five regular biennia from 2017 and the 2026 special session. VoteGA passage data, not every procedural action |
| Congress | 9,093 roll calls | Georgia delegation, 2017–December 21, 2026 |
| Directory | 1,024 source IDs, 1,019 directory entries, 291 portraits | 480 Georgia state, 31 federal and 508 local entries after five reviewed cross-ID joins. Local directory is partial |
| Legislation | 5,480 Georgia bills and resolutions | 2025–26 regular session. Appropriations search links to spending records |
| Finance | 659 Georgia federal candidate summaries and 3,476 transaction rows | FEC cycles 2018–26. Partial stock coverage for five filers. Richard McCormick retrieval failed upstream |
| Georgia campaigns | 1,709 committee reports, including 639 selected PAC payments | 2022, 2024 and 2026 snapshots. No individual donors |
| Local | 1,703 topic mentions, 4,018 selected motions, 180 school districts | 524 cities and 159 counties have at least one annual expenditure total. Budget and minutes coverage varies |
| Oversight | 8 utility entries, 19 federal award findings and 2 state audit summaries | Selected publicly documented decisions and programs |
| Other | 3,908 executive orders and 1,298 contests | 2020–26 orders, 275 contests from 2026, 20 statewide contests from 2018 and 2022 and 1,003 historical legislative contests |

Counts reflect the available sources, which have different cutoffs. Missing records do not imply a zero, absence or wrongdoing. ZIPs use 2023 plans and can span districts. Profile party and seat use the latest available listing, while motion details use the session roster. The homepage lists four statewide offices and both US Senate seats by office. Listings are alphabetized by displayed name. All parties use the same filters, calculations and visual treatment.

A Georgia roll covering multiple bills counts once per source roll ID and session. Historical congressional codes 1 and 6 mean yea and nay. Code 0 is excluded. Other statuses remain separate. Both comparison denominators require shared binary choices. Recognized speaker elections are excluded. Motion hints are simple reading aids based on wording. Read the document version and motion before interpreting a decision.

Voting by residents who confirm a home address is built but closed until the service in voice/ is set up. See voice/README.md. Its answers are voluntary, so the app has no representative district poll, automated misconduct or conflict judgment, automated position reversal detector or physical attendance register. Two office statements demonstrate claim sourcing. State campaign summaries include links to the filing systems. Lobbying, personal financial reports and actual state expenditures link to official portals. The correction form prepares a draft for public review through GitHub Issues.

## Source and reuse notes

[VoteGA.org open data](https://www.votega.org/open-data) is credited under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The adapted data compilation is shared under the same terms. Changes include filtering, joining, normalizing names and vote codes, grouping roll calls, resizing portraits and compressing data. Original source links appear in the Sources section, office profiles, meeting records and individual votes. Upstream records include Georgia General Assembly, Georgia Secretary of State, the Governor, local agencies, Congress.gov, the House Clerk, Senate and Kadoa. ZIP sources include the Georgia reapportionment office, Census blocks, HUD–USPS and USPS. Original third-party materials including photos retain their respective rights. Attribution does not imply endorsement.

Lewis, Jeffrey B., Keith Poole, Howard Rosenthal, Adam Boche, Aaron Rudkin, and Luke Sonnet (2026). [Voteview: Congressional Roll-Call Votes Database](https://voteview.com/). Historical members, votes and roll calls for Congresses 115–118. [Code definitions](https://voteview.com/articles/data_help_votes).

[FEC all candidates](https://www.fec.gov/campaign-finance-data/all-candidates-file-description/) supplies summary totals. [Congress legislators](https://unitedstates.github.io/congress-legislators/) supplies explicit FEC identifiers. No fuzzy donor matches. Source URLs can change. The snapshot in this commit is the reference for these counts.

## Development and checks

Python 3.11+ and curl are used to rebuild. The app itself has no install step.

```sh
python tools/check.py
python -m pip install pillow playwright
python -m playwright install chromium
python tools/test_ui.py
```

Set CHROME to a local Chromium executable if desired. The browser test has three independent parts that can run at the same time with `--part layout`, `--part data` and `--part flows`. Tests check source joins, every dashboard, snapshot counts, mobile overflow, routes, a specific bill, ZIP search, comparison and personal selections.

Refresh in a separate checkout. The import targets these specific sessions. Network sources can change or advance to a different session. Review source dates and terms, run checks and update scope text and regression counts before publishing any refresh. The fetcher skips cached files. Use a fresh raw folder for new inputs.

```sh
python tools/fetch.py
(cd raw && python ../tools/build.py ..)
python tools/check.py
```

### Release 0.1.1

Office history shows the session, chamber, district where applicable, party, vote breakdown, named sources and buttons for viewing each year. Photo credits are plain text. Source files remain documented in the import tools. Reader-facing links open profiles and public records.

## Deployment cache checks

The Docker build runs deploy/package.sh and assigns each CSS and JavaScript file a URL derived from its contents. The HTML response uses no-store. Unchanged assets keep their URLs. Keep Cloudflare configured to respect origin headers for the homepage and index.html. The footer build ID identifies the packaged web content, so documentation-only commits keep the same ID.

Run `python tools/test_package.py` on Linux to verify cache invalidation. Run `TEST_URL=http://127.0.0.1:8080/ python tools/test_ui.py` against a local container to exercise the deployed layout. Compare the footer build ID with the packaging log if a deployment looks stale.

## Current session and bill pages

`#now` shows Georgia bills after the 2025–26 session, what is waiting for a vote, committee meetings and how to comment. `#bill?id=SB%2068&s=2025-2026` is one page per bill. Newer bills come from `live/bills.json`, which the updater rebuilds daily and the browser loads only on those pages. When a new two-year term opens, VoteGA lists its sessions and the updater picks them up without a new snapshot. Quotes, cost estimates and “who it affects” text live in `billpages.js`. New bills show the official summary until someone adds an entry there.
