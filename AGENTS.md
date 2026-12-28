# Georgia Record | Instructions for repository agents

Applies to the entire repository. Read this file, README.md and [SOURCES.md](SOURCES.md) before editing. Check the working tree, current branch and latest remote changes. Preserve unrelated work. Follow the owner’s requested branch and deployment scope. The owner currently handles Coolify deployment.

## Start here

Georgia Record is a nonpartisan public accountability dashboard for Georgia. Someone on a phone should be able to find an official, understand a number and inspect the public evidence without opening a spreadsheet or reading code.

The v0.3.0 beta ships a dated 2017–2026 snapshot. Different sources cover different years. The browser runs plain HTML, CSS and JavaScript with no build step, API key, PHP service, Node server or database. Use a modern browser with DecompressionStream. From the repository root, run

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [the local overview](http://127.0.0.1:8000/). Try ZIP 30230, [an official dashboard](http://127.0.0.1:8000/#official?id=O000174), [Unity & Division](http://127.0.0.1:8000/#unity) and [Community & spending](http://127.0.0.1:8000/#community). The development server exposes the working directory. Keep it on loopback.

## Where to make changes

| Path | Responsibility |
| --- | --- |
| index.html and style.css | Page shell, navigation, script order and responsive layout |
| app.js | Snapshot loading, hash routes, search, votes, comparisons, sources and browser preferences |
| archive.js and history.js | Supplemental office histories, ID joins, election records, same-office comparisons and readable profile links |
| tools/archive_elections.py and deploy/roster.py | Verify 159 county summaries and share one official roster between research and preview builds |
| SOURCES.md | Source register, current gaps, licensing notes and proposed data additions |
| dashboard.js | Per-official dashboard sections, score formulas and chamber medians |
| scorecard.js | Scorecard rows, issue matching, spending votes, election reminder and corrections log |
| i18n.js and es.js | Spanish. i18n.js translates the finished page, es.js holds the text |
| report.js | One-page report card, share image, QR code and share addresses |
| deploy/cards.py | Link preview pages and pictures at /s/ID, made during the Docker build |
| updates/update.py | Scheduled downloads that run in the public container. One function per source, each with a sanity check |
| live.js | Merges downloaded records into the snapshot and shows donors, filings, lobbying and spending by place |
| updates/industries.py and moneyvotes.js | Rules that sort donors into industries, and the vote topic shown beside each one |
| now.js | Current session page and one page per bill, from the snapshot or live/bills.json |
| billpages.js | Who a bill affects, official cost estimates, and quotes from both sides |
| records.js | Generated outcomes, Congress bills, vetoes and contacts. Rebuild with tools/records.py |
| tools/explanations.json | Labeled AI summaries of Georgia measures |
| check.js | "Is this true?" claim search. Reads a claim and finds matching records, with no verdict |
| changes.js | Position changes: vote comparisons by rule, and reviewed statement pairs |
| voice.js | Constituent answers, ratings, alignment and the Your voice page |
| voice/ | Separate service for accounts, mailed address codes and counts. Read voice/README.md first |
| alerts.js | Email alerts page and the links that lead to it |
| alerts/ | Separate service for the weekly email. Read alerts/README.md first |
| ballot.js and ballot-data.js | Ballot guide. Rebuild the data file with tools/ballot.py after changing ballot/seed.json |
| ballot/ | Ballot desk: candidates, private answer links and review. Runs inside the public container. Read ballot/README.md first |
| unity.js | Session-based party comparisons, voting partners, local decisions and spending examples |
| part*.js | Generated compressed snapshot. Load in numeric order. Never hand-edit individual records here |
| communities.js | Separate generated Census estimates and margins of error |
| tools/fetch.py and tools/build.py | Cached source downloads, joins, portrait processing and snapshot generation |
| tools/communities.py | Census Reporter import for ACS table B02001 |
| tools/check.py and tools/test_ui.py | Snapshot invariants and Playwright browser regression checks |
| tools/bundle.py | Optional offline single-file export |
| .github/workflows/ci.yml and tools/test_containers.sh | Checks that run on every pull request and on main, including all four Docker images |
| Dockerfile and .dockerignore | Production static files and container health check |

Keep stable IDs and hash routes working across refreshes. A local seat index may change if the upstream roster reorders. Check those mappings before replacing data. If adding a runtime file, include it in the HTML, Docker copy list and offline export. Verify the exported HTML without the source directory.

## Public-facing requirements

- Give each official a full, shareable dashboard. Keep the score, denominator, office, party, photo when available and readable category cards near the top. Explain unavailable data.
- Keep all Georgia Record navigation, including official dashboards and vote histories, in the current tab. Open only outside links, including external source pages and PDFs, in a new tab with `target="_blank"` and `rel="noopener noreferrer"`. Keep controls for filtering, saving and opening roll-call details in place.
- Translate source data into readable summaries. Cite the publisher, reporting period and human-readable record, including the relevant PDF page where possible. Keep raw CSV, JSON, ZIP and GitHub data files out of the public reading flow. Preserve precise technical references in import code and documentation.
- Escape all imported text, including photo credits. Validate link protocols. Never render imported HTML directly. Preserve upstream credits, image rights and VoteGA CC BY-SA 4.0 attribution.
- Use the same eligibility, ordering, labels and visual treatment for every party. Report inconvenient findings as faithfully as favorable ones. Separate facts, official claims, estimates and interpretation.
- Keep personal choices, stars and comparisons local to the browser. Preserve or migrate the ga-record-1 storage format. Never send them to the voting service or publish them as district polling. Do not introduce tracking, expose secrets or commit the raw cache.

- Lead each dashboard with what matters most to a constituent. Keep the section order in dashboard.js identical for everyone. Use `partyBadge` with visible text. Democratic is blue, Republican is red, independent and identified minor parties are purple, and nonpartisan or missing affiliations are gray. Keep yea pine and nay gold for everyone. List parties alphabetically.
- Link named officials using `profile(id, label)` in data rows. Scope reviewed identity joins to the exact dataset. Do not match arbitrary names in articles, documents, personal contributions or reader input. Do not nest links in buttons or anchors.
- The two comparison selectors must reach every listed person, including former officials. Filter session, chamber, district and party together. Count agreement only for the same shared binary roll calls and show unavailable for no overlap. Never attach legislative scores to executive or judicial service.
- Update `SOURCES.md` with every source change. Rebuild `research/officials.json` with `python tools/officials.py` when `archive.people` changes. Run `python tools/check.py` and test the packaged site, both languages, offline file and a direct two-person URL. Preview Docker builds require archive.js and deploy/roster.py.
- Key votes follow one mechanical rule in `isKey`. Never hand-pick votes for an official.
- `earlierRecord` in app.js joins two source records for one person. Add entries only after confirming identity in a public source.

## Scoring and evidence

- Overall participation is 100 times recorded yea and nay votes divided by eligible yea, nay, present and not-voting statuses. Round to one decimal. Exclude excused, missing, paired, announced and recognized nonbinary motions. Show N/A for a zero denominator. Keep the formula visible. It measures voting activity only.
- Keep personal agreement, financial disclosures, party agreement and promises separate from participation. No misconduct finding follows from a contribution, trade or vote alone. Require evidence before assigning a promise outcome.
- Count each chamber roll call once, including grouped bills. Keep the precise motion and bill version visible. Match party and district to that session and chamber. Use explicit identifiers for financial joins.
- Common Ground and Divided use strict majorities among Georgia Democrats and Republicans voting yea or nay in one chamber. Require both parties. Ties count in the denominator and neither numerator. Unanimity includes independents. Voting partners need at least ten shared binary votes.
- Never infer an individual’s race from names, images, location or party. Show Census geography, survey years and uncertainty. Distinguish proposed budgets, appropriations, contracts and actual payments. Never infer neighborhood funding from a citywide total. Name individual local votes only when the minutes identify them.

## Setup and verification

Use Python 3.11+ and curl for data work. Example commands for a POSIX shell follow. Activate the virtual environment with `.venv\Scripts\Activate.ps1` on Windows.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r tools/requirements.txt
python -m playwright install chromium
python tools/check.py
python tools/test_ui.py
```

Set CHROME to an existing Chromium executable if needed. The browser test uses a file URL. Also check HTTP when changing routes or hosting. To test the optional standalone export, run

```sh
python tools/bundle.py /tmp/Georgia-Record.html
python tools/test_ui.py /tmp/Georgia-Record.html
```

For UI changes, test mobile and desktop, direct URL reloads, new-tab behavior, a missing-data profile, a historical member, a grouped motion and a single-party delegation. Exercise both parties. For calculation changes, add fixtures for ties, missing values, exclusions and exact denominators. Update the dashboard explanation, Sources page, README and tests together.

## Refreshing public data

Use a separate checkout and fresh raw directory. The fetcher reuses cached files and the builder replaces part files. Review the target sessions, source licenses and dates before running a refresh. No unattended refresh is configured.

tools/build.py replaces only the part scripts in index.html, and tools/check.py tests that. Keep the plain `style.css` and `app.js` style references in index.html, because deploy/package.sh rewrites them.

Run the following sequence from the root.

```sh
python tools/fetch.py
(cd raw && python ../tools/build.py ..)
python tools/communities.py
python tools/check.py
python tools/test_ui.py
```

Check record counts by year and chamber, duplicate roll IDs, party and office changes, missing photos and source failures against the prior snapshot. Investigate every unexpected change before updating count assertions. Update dates and coverage in the app and README. Refresh the manually curated council and school records in unity.js separately against original sources.

## Research service

`research/` is a separate, password-protected container that researches questions with Ollama Cloud. Read research/README.md before changing it. Run `python research/test_research.py` after a change. Keep it out of the public site's image, keep keys in environment variables, and never publish its findings without a person's review. Ethics matters keep the stage a source proves, need the official record or two sites, and are never counted without their stage. Polls stay beside the participation score and are never blended or averaged. findings.js shows approved findings, which nginx proxies at `/findings.json` from `RESEARCH_URL`. deploy/site.conf is a template that the nginx image fills in at startup. Run `python tools/officials.py` after the snapshot, `offices`, `ballotNames` or `earlierRecord` change.

## Coolify handoff

Use the repository root, Dockerfile build pack, container port 80 and health path `/`. No persistent volume is needed. The one optional variable, `RESEARCH_URL`, points to the research service. The nginx container serves only the shipped app files. The owner handles domains, TLS and deployment unless they explicitly delegate those steps.

```sh
docker build -t georgia-record:local .
docker run --rm -p 127.0.0.1:8080:80 georgia-record:local
```

Open [the container dashboard](http://127.0.0.1:8080/#official?id=O000174). Check that the records load and that no runtime scripts return 404. An HTTP 200 on the root alone does not verify the application.

## Prioritized plan

This is a backlog. Work on the requested item and keep unrelated changes separate.

1. **Reliable releases.** Test a clean rebuild and stabilize local seat IDs.
2. **Data freshness.** Add per-source timestamps, import validation, failure reporting, versioned snapshots and rollback. Review source changes before enabling a scheduled refresh.
3. **Local coverage.** Expand Hogansville, Troup and Coweta council, commission and school board records. Track named motions, contracts, zoning and actual expenditures with page citations. Show exactly which meetings and jurisdictions are covered.
4. **Accountability evidence.** Expand state campaign finance, lobbying, disclosures and promise tracking. Preserve dated statements, subsequent actions, source conflicts and a public correction history. Review any new score with the owner before changing the public formula.
5. **Participation and expansion.** Keep Georgia as the pilot. Constituent voting uses codes mailed to a home, which the owner chose on December 27, 2026. Test it with a few real letters before promoting it.

For handoff, report the branch and commit, changes, checks run, gaps and deployment status. Never claim an untested build or deployment succeeded.
- Run `python tools/records.py CACHE_DIR` to rebuild records.js. Its inputs are listed at the top of the script.
- Scorecard rows are identical for every official. Never blend rows into one grade, and never mark a promise kept or broken without a dated quote, public evidence and a reviewed method.
- Write explanations in tools/explanations.json only from the official title and abstract. Describe what the measure does. Do not argue for or against it.
- Weekly emails use the same vote rules as the site. Change `motionGuide`, `isFinal`, `isKey`, `canVote` or `ballotNames` in app.js together with alerts/digest.py, then run `python alerts/test_browser.py`. Never add tracking to an email, and never join the email list to constituent voting.
- Add every data fix to `corrections` in scorecard.js.
- Label constituent answers as voluntary and always show how many people answered. Never call them a poll, adjust them, or blend them into the participation score. Keep the ten-answer minimum and the once-a-day update in voice/server.py, because they protect individual answers.
- Run `python tools/test_updates.py DIR` after changing updates/update.py. Copy DIR into the packaged site's live/ folder and run `tools/test_ui.py URL --part live`.
- Never let a downloaded name replace the person on an existing statewide page. Office ids outlast officeholders.
- Donor industry rules read only a committee’s or employer’s own name and FEC type. Never sort by recipient, never hand-place a gift for one official, and never describe a vote as for or against an industry. Keep the “does not prove influence” note above the figures.
- Do not publish the names of individual donors. Show committees, and employers in total.
- Write new interface text in English and add its Spanish entry to es.js, or call `window.spanish?.({ "English": "Español" })` in your own script. Use sample numbers in entries. They match any number. Keep each sentence in one piece and put names and official titles in their own element. Then run `python tools/test_spanish.py`.
- Never translate official titles, motions or quotes as if the translation were the record. Name offices rather than guess a person's gender.
- Report cards and share images must take their numbers from the finished dashboard. Never include the reader's own votes, and never add a grade.
- Never add a verdict, rating or score to a claim search, and never print the claim as a heading or page title, because anyone can share a link with any text in it.
- Never call an opposite vote a flip-flop or a change of mind. Keep the three kinds in changes.js apart and show a source for each side. A pair of statements needs the review described in research/README.md.
- Entries in `sameTopic` in check.js must be neutral. Include the terms each side uses.
- Ballot guide: list only candidates on an official list. Same rows, same questions and same due date for everyone in a race. Never edit, summarize or rank answers. Link a candidate to a dashboard only by source ID or a confirmed entry in `KNOWN` in tools/ballot.py or `RACES` in tools/archive_elections.py for the specified contest. Never contact a candidate. The owner approves the questions and sends the links.
- Run `python ballot/test_ballot.py` after changing ballot/ or ballot.js.
- In billpages.js, quote supporters and opponents in their exact words from a page you opened, with the same number from each side. If you can only find one side, add neither. Costs come only from official fiscal notes.
- Georgia bill numbers restart every two years. Always pair a bill number with its session.

## Local and state supplement

- Read the December 28 supplement in [SOURCES.md](SOURCES.md). Run `python tools/evidence.py /path/to/private-cache --download` from the repository root with Python and curl. Omit the download flag to reuse a dated cache. The raw files include donor data. Keep them outside this repository and the web root. Never publish private donor names. Store only the reviewed `evidence-data.js` and the ballot mapping `tools/district_links.json`.
- Review the source metadata and all joins on refresh. The checks intentionally detect changes to this snapshot. Update the dates, counts and limitations in the interface and tests with reviewed changes. Never assume an officeholder is the same person after a transition. Do not use legacy identifiers in PeachFile or combine committee totals.
- `evidence.js` adds records before `addArchive()`, with independent state finance, rate and audit views. `local.js` resolves geography and renders local records. Keep every script in index.html and Dockerfile. Use `es.js` for interface labels. Preserve the original text of motions.
- Scope every local panel by the selected Census geography. Never fill gaps with another city. Use county context only with a clear label. Confirm that switching Hogansville → Newnan → Coweta County → Grantville, using Back, reloading, visiting Meetings and Schools and entering an unknown name cannot leave stale records.
- Run `python tools/check.py`, `python tools/test_package.py`, `python tools/test_spanish.py`, the browser tests above and `python ballot/test_ballot.py`. Include the packaged live fixture and bundled offline view when checking local navigation and election changes.
