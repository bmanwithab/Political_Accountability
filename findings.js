/* Findings and promises that a person approved in the research service. See research/README.md. */
let findings = [],
  findingsFailed = false;
const promiseOutcomes = { kept: "Kept", partly: "Partly kept", broken: "Broken", open: "Still open" };
const sameName = (a, b) => norm(a) === norm(b);

// Statewide and some local ids belong to an office, so check that the same person still holds it.
const ownFinding = (p, f) =>
  (f.official === p.id || f.official === earlierRecord[p.id]) && sameName(f.name, P[f.official].formal || P[f.official].n);
const findingsOf = (p) => findings.filter((f) => ownFinding(p, f));
const promisesOf = (p) => findingsOf(p).filter((f) => f.kind === "promise");

// The offline copy has no server to ask, so it shows none.
async function loadFindings() {
  if (!location.protocol.startsWith("http")) return;
  try {
    const response = await fetch("findings.json", { signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw new Error(response.status);
    const list = await response.json();
    findings = list.filter((f) => P[f.official]);
    findingsFailed = false;
  } catch {
    findingsFailed = true;
  }
}

const findingSource = (f) =>
  `<blockquote>“${esc(f.quote)}”</blockquote><p class="muted">Source: ${esc(f.title)}, ${esc(new URL(f.url).hostname)}. Read ${day(f.retrieved)}. Approved ${day(f.approved)}.</p>`;
const findingRow = (f) =>
  row(f.date ? day(f.date) : "No date given", f.claim, findingSource(f), link(f.url, "Open the source"));
function promiseCard(f) {
  const count = f.evidence.length;
  return `<article class="row promise"><div class="when">${day(f.date)}</div><div class="what"><h3>${esc(f.claim)}</h3><div class="meta">${tag(promiseOutcomes[f.outcome] || "Not rated")}${findingSource(f)}${
    f.outcome ? `<p>The office was asked to respond on ${day(f.asked)}. ${f.response ? `Its response: ${esc(f.response)}` : "We have no response on file."}</p>` : ""
  }</div><div class="links">${link(f.url, "Open the source")}</div>${count ? `<details><summary>What happened: ${plural(count, "source")}</summary><div class="rows">${f.evidence.map(findingRow).join("")}</div></details>` : `<p class="muted">No evidence of what happened has been reviewed yet.</p>`}</div></article>`;
}
// Built on use, because app.js loads after this file.
const aiFindingNote = () => `<p class="muted">AI helped find these sources. A person checked each one before it was published. This is not a complete record. ${pageLink("claims", "How it works")} ${pageLink("fix", "Report a correction")}</p>`;

function findingsSection(p) {
  const promises = promisesOf(p),
    facts = findingsOf(p).filter((f) => f.kind !== "promise" && !f.earlier);
  if (!promises.length && !facts.length) return "";
  return `${promises.length ? `<h3>Campaign promises</h3><div class="rows">${promises.map(promiseCard).join("")}</div>` : ""}${facts.length ? `<h3>Reviewed findings</h3><div class="rows">${facts.map(findingRow).join("")}</div>` : ""}${aiFindingNote()}`;
}

// Counts only. A percentage would depend on which promises were researched.
function promiseRow(p) {
  const list = promisesOf(p);
  if (findingsFailed)
    return [
      "Not available",
      "Reviewed promises could not be loaded just now. Try again in a minute.",
      statements[p.id] ? jump("background", "Read the claim") : "",
      true,
    ];
  if (!list.length) return null;
  const rated = list.filter((f) => f.outcome);
  return [
    `${num(list.length)} <small>${list.length === 1 ? "promise" : "promises"} found</small>`,
    `${rated.length ? Object.entries(promiseOutcomes).map(([k, label]) => [label, rated.filter((f) => f.outcome === k).length]).filter((x) => x[1]).map(([label, n]) => `<span>${label}: ${num(n)}.</span>`).join(" ") : "<span>None rated yet.</span>"} ${rated.length && rated.length < list.length ? `<span>Not rated: ${num(list.length - rated.length)}.</span>` : ""} <span>These are the ones researched so far, not all they made.</span>`,
    `<button type="button" class="link" onclick="jumpTo('findings')">See each one</button>`,
  ];
}

function promisesPage() {
  const people = Object.values(P)
    .filter((p) => !Object.values(earlierRecord).includes(p.id) && promisesOf(p).length)
    .sort(alpha);
  return `<p class="lead">What officials said they would do, in their own dated words, next to evidence of what happened.</p>
 ${findingsFailed ? note("Reviewed promises could not be loaded just now. Try again in a minute.") : ""}
 ${people.length ? `<section><h2>Reviewed so far</h2><p class="muted">Officials are researched one at a time, so a missing name says nothing about them. Listed by name.</p>${people.map((p) => `<h3>${pageLink("official", p.n, { id: p.id }, "")}</h3><p class="muted">${esc(seat(p))}</p><div class="rows">${promisesOf(p).map(promiseCard).join("")}</div>`).join("")}${aiFindingNote()}</section>` : ""}
 <section><h2>How a promise is rated</h2><p>We mark a promise kept, partly kept, broken or still open only with all of these: the official’s own dated words, public evidence of what happened, and a review by people from more than one political viewpoint. We also ask the office to respond first. Until then it says “Not rated”. We don’t turn promises into a percentage, because that would depend on which ones we looked at.</p></section>
 <section><h2>Statements from offices</h2><p>These are the offices’ own claims. Neither has been independently checked.</p><div class="rows">${Object.entries(statements)
   .map(([k, s]) => `<h3>${pageLink("official", P[k].n, { id: k }, "")}</h3>${s}`)
   .join("")}</div></section>${note("To see where votes or statements differed, open " + pageLink("changes", "Position changes") + ".")}`;
}
