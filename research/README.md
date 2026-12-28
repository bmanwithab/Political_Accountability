# Research service

A private tool that researches a question and collects sources for Georgia Record. It uses the DeepSeek V4.1 Flash 1214 model on Ollama Cloud (`deepseek-v4.1-flash:1214`) and [Ollama's web search and page reader](https://docs.ollama.com/capabilities/web-search).

It runs as its own container, apart from the public site. Nothing it finds is public until a person approves it on its page.

## What it does

1. You pick an official, if the question is about one, and enter a question on its page. There are ready-made questions for campaign promises, position changes, ethics and legal matters, and public polls. **Full check** runs all four, in the same words for every official.
2. The model searches the web and opens pages.
3. It saves findings. Each has a one-sentence claim, a quote, the page address and dates.
4. The service checks that the model opened the page and that the quoted words are on it. If not, the finding is refused.

5. You open the source, correct the claim, official, type or date if needed, and approve or dismiss the finding.
6. Approved findings appear on the official's dashboard within about a minute. Withdraw one to take it down.

The check compares words and ignores punctuation, capitals and formatting. It can't tell whether the quote supports the claim, whether the page is right or whether it is about the right person. The instructions in `agent.py` ask for the same treatment of every party and for evidence on every side, but a model can still miss things.

## Campaign promises

A promise needs the official's own words and the date they were said. Evidence of what happened is saved separately and linked to the promise. A promise shows "Not rated" until a reviewer marks it kept, partly kept, broken or still open. The service allows a rating only with all of these:

- at least one approved piece of evidence
- confirmation that a second reviewer with a different political viewpoint agrees
- the date the office was asked to respond

If the last evidence is withdrawn, the rating is cleared. The public site shows counts, never a percentage, because the result would depend on which promises were researched.

## Set it up in Coolify

Add a second application from this repository, next to the public site.

| Setting | Value |
| --- | --- |
| Build pack | Dockerfile |
| Base directory | `/research` |
| Port | 8090 |
| Health check path | `/health` |
| Persistent storage | A volume mounted at `/data` |

Add these environment variables in Coolify. Never commit them.

| Variable | Value |
| --- | --- |
| `OLLAMA_API_KEY` | A key from [Ollama's key settings](https://ollama.com/settings/keys) |
| `RESEARCH_PASSWORD` | A long random password for opening the page. Any user name works |

Then add `RESEARCH_URL` to the **public site's** variables, set to this service's address with no slash at the end, such as `https://research.example.com`, and redeploy the public site. It reads approved findings from `/public/findings.json`, which is the only data available without the password. During an outage it keeps showing the last copy it fetched. A redeployed site has no copy until it reaches the service again.

Use an HTTPS domain, because the browser sends the password with each request. The service won't start without both variables.

Optional variables are `OLLAMA_MODEL`, `RESEARCH_MAX_TURNS` (20 model turns per run by default), `RESEARCH_DATA` and `PORT`.

Questions and page addresses go to Ollama. Don't enter private information. Runs happen one at a time, and at most ten wait in the queue.

## Run it locally

It needs Python 3.11 or later and no packages.

```sh
OLLAMA_API_KEY=... RESEARCH_PASSWORD=... RESEARCH_DATA=/tmp/research python research/server.py
```

Then open <http://127.0.0.1:8090/>.

## API

Every address except `/health` and `/public/findings.json` needs the password through HTTP Basic authentication.

- `POST /api/runs` with `{"question": "...", "official": "O000174"}` starts a run and returns its `id`.
- `GET /api/runs` lists the latest 200 runs.
- `GET /api/runs/{id}` returns the status, steps, findings and closing note.
- `GET /api/approved` lists approved findings.
- `POST /api/findings/{id}` saves a decision. See `decide` in `server.py`.

`officials.json` lists the officials. Run `python tools/officials.py` from the repository root after the public snapshot changes. The public site can add new officials between snapshots. They can't be picked here until this file is rebuilt.

## Position changes

A finding can be a **Position on an issue**, which is a dated statement in the official's own words. To show that a position changed, approve the earlier statement first. Then open the later one, pick the earlier one in "Earlier statement that differs", and name the issue in neutral words. The comparison needs a second reviewer with a different political viewpoint and the date you asked the office for its explanation. The office's reply is printed with the entry.

Compare statements only when they answer the same question. The public site compares votes by itself, so nobody needs to enter those.

## Ethics and legal matters

A matter is a question about conduct that bears on public duty, a campaign, money or the law. The public label shows the furthest step a source proves: allegation, under investigation, formally charged or accused, ruled against, or cleared, dropped or dismissed.

- The public sees a matter only when its source is the official record itself, or when approved sources come from two different sites. The service compares site names only. It can't tell that two sites ran the same wire story, so check that.
- An official record of a charge, ruling or dismissal needs nothing more. Everything else needs a second reviewer with a different political viewpoint and the date the office was asked to respond.
- When a matter moves on, change its label and date, and add the new record as evidence.

## Public polls

Only polls of job approval or favorability. The quote must hold both percentages, and the service checks that the pollster, sponsor, sample size and margin are on the page when the model saves it. The scorecard shows the poll with the latest interviews. Polls are never averaged and never change the overall score.

## Better sources

**Useful sources** lists sites the model suggested and you kept. Later research tries them first. They are never public. Taking data from one into the site itself still needs an import in the code.

## Tests

```sh
python research/test_research.py
```

The tests use a stand-in for Ollama, so they need no key and cost nothing.
