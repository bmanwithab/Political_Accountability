# Research service

A private tool that researches a question and collects sources for Georgia Record. It uses the DeepSeek V4.1 Flash 1214 model on Ollama Cloud (`deepseek-v4.1-flash:1214`) and [Ollama's web search and page reader](https://docs.ollama.com/capabilities/web-search).

It runs as its own container, apart from the public site. It never changes the public site or its data. Someone has to check a finding before it is used.

## What it does

1. You enter a question on its page.
2. The model searches the web and opens pages.
3. It saves findings. Each has a one-sentence claim, a quote, the page address and dates.
4. The service checks that the model opened the page and that the quoted words are on it. If not, the finding is refused.

The check compares words and ignores punctuation, capitals and formatting. It can't tell whether the quote supports the claim, whether the page is right or whether it is about the right person. The instructions in `agent.py` ask for the same treatment of every party and for evidence on every side, but a model can still miss things.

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

Every address except `/health` needs the password through HTTP Basic authentication.

- `POST /api/runs` with `{"question": "..."}` starts a run and returns its `id`.
- `GET /api/runs` lists the latest 200 runs.
- `GET /api/runs/{id}` returns the status, steps, findings and closing note.

## Tests

```sh
python research/test_research.py
```

The tests use a stand-in for Ollama, so they need no key and cost nothing.
