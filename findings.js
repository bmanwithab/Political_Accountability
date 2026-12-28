/* Findings and promises that a person approved in the research service. See research/README.md. */
let findings = [],
  findingsFailed = false;
const promiseOutcomes = { kept: "Kept", partly: "Partly kept", broken: "Broken", open: "Still open" };
const matterStages = { allegation: "Allegation", investigation: "Under investigation", charged: "Formally charged or accused", finding: "Ruled against", cleared: "Cleared, dropped or dismissed" };
const pollGroups = { adults: "adults", "registered voters": "registered voters", "likely voters": "likely voters", other: "people in another group" };
const sameName = (a, b) => norm(a) === norm(b);

// Statewide and some local ids belong to an office, so check that the same person still holds it.
const ownFinding = (p, f) =>
  (f.official === p.id || f.official === earlierRecord[p.id]) && sameName(f.name, P[f.official].formal || P[f.official].n);
const findingsOf = (p) => findings.filter((f) => ownFinding(p, f));
const promisesOf = (p) => findingsOf(p).filter((f) => f.kind === "promise");
const mattersOf = (p) => findingsOf(p).filter((f) => f.kind === "matter");
const pollsOf = (p) => findingsOf(p).filter((f) => f.kind === "poll");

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
function matterCard(f) {
  const count = f.evidence.length;
  return `<article class="row matter"><div class="when">${day(f.date)}</div><div class="what"><h3>${esc(f.claim)}</h3><div class="meta">${tag(matterStages[f.stage])}${findingSource(f)}${
    f.response ? `<p>The office’s response: ${esc(f.response)}</p>` : f.asked ? `<p>The office was asked to respond on ${day(f.asked)}. We have no response on file.</p>` : ""
  }</div><div class="links">${link(f.url, "Open the source")}</div>${count ? `<details><summary>More records and reports: ${plural(count, "source")}</summary><div class="rows">${f.evidence.map(findingRow).join("")}</div></details>` : ""}</div></article>`;
}
const pollResult = (f) =>
  f.measure === "approval" ? `${f.approve}% approve, ${f.disapprove}% disapprove` : `${f.approve}% favorable, ${f.disapprove}% unfavorable`;
const pollMethod = (f) =>
  `<span>${num(f.sample)} ${pollGroups[f.population]} asked, through ${day(f.date)}.</span> ${f.margin == null ? "<span>No margin of error given.</span>" : `<span>Margin of error: ${f.margin} points.</span>`}`;
const pollCard = (f) =>
  `<article class="row poll"><div class="when">${day(f.date)}</div><div class="what"><h3>${pollResult(f)}</h3><div class="meta"><p>Poll by <b translate="no">${esc(f.pollster)}</b></p><p>${f.sponsor ? `<span>Paid for by</span> <b translate="no">${esc(f.sponsor)}</b>` : "The source doesn’t say who paid for it."}</p><p>${pollMethod(f)}</p>${findingSource(f)}</div><div class="links">${link(f.url, "Open the source")}</div></div></article>`;
// The right card for any finding that is not a compared statement.
const findingCard = (f) => ({ promise: promiseCard, matter: matterCard, poll: pollCard })[f.kind]?.(f) ?? findingRow(f);
// Built on use, because app.js loads after this file.
const aiFindingNote = () => `<p class="muted">AI helped find these sources. A person checked each one before it was published. This is not a complete record. ${pageLink("claims", "How it works")} ${pageLink("fix", "Report a correction")}</p>`;

function findingsSection(p) {
  const promises = promisesOf(p),
    matters = mattersOf(p),
    polls = pollsOf(p),
    facts = findingsOf(p).filter((f) => ["fact", "position"].includes(f.kind) && !f.earlier);
  if (![promises, matters, polls, facts].some((a) => a.length)) return "";
  const block = (title, intro, list) =>
    list.length ? `<h3>${title}</h3><p class="muted">${intro}</p><div class="rows">${list.map(findingCard).join("")}</div>` : "";
  return `${promises.length ? `<h3>Campaign promises</h3><div class="rows">${promises.map(promiseCard).join("")}</div>` : ""}${block("Ethics and legal matters", "The label shows the furthest step a source proves. An allegation or investigation is not proof of wrongdoing.", matters)}${block("Public polls", "Newest first. Polls differ in wording, timing and who was asked, so we don’t average them or add them to the overall score.", polls)}${facts.length ? `<h3>Reviewed findings</h3><div class="rows">${facts.map(findingRow).join("")}</div>` : ""}${aiFindingNote()}`;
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

// An outage must not read as "none published".
const notLoaded = (what) => ["Not available", `${what} could not be loaded just now. Try again in a minute.`, "", true];
// Counted by stage, so an allegation never reads as a ruling.
function matterRow(p) {
  const list = mattersOf(p);
  if (findingsFailed) return notLoaded("Reviewed ethics and legal matters");
  if (!list.length) return null;
  return [
    `${num(list.length)} <small>${list.length === 1 ? "matter" : "matters"} reviewed</small>`,
    `${Object.entries(matterStages).map(([k, label]) => [label, list.filter((f) => f.stage === k).length]).filter((x) => x[1]).map(([label, n]) => `<span>${label}: ${num(n)}.</span>`).join(" ")} <span>An allegation or investigation is not proof of wrongdoing.</span>`,
    `<button type="button" class="link" onclick="jumpTo('findings')">See each one</button>`,
  ];
}
// Always the poll with the latest interviews, whatever it says.
function pollRow(p) {
  const [f] = pollsOf(p).sort((a, b) => b.date.localeCompare(a.date) || a.id - b.id);
  if (findingsFailed) return notLoaded("Reviewed polls");
  if (!f) return null;
  return [
    pollResult(f),
    `<span>Latest poll we reviewed, by</span> <span translate="no">${esc(f.pollster)}</span>. ${pollMethod(f)}`,
    `<button type="button" class="link" onclick="jumpTo('findings')">See the polls</button>`,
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
