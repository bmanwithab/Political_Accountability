// Archive supplements are keyed to people, never attached to whoever succeeds them.
const primaryId = (id) => Object.keys(earlierRecord).find((k) => earlierRecord[k] === id) || id;
function profile(id, label) {
  if (!id || !Object.hasOwn(P, id)) return esc(label);
  return pageLink("official", label || P[id].n, { id: primaryId(id) }, "profile");
}
function partyBadge(raw, label) {
  const name = partyName(raw);
  const kind = {
    Democratic: "dem",
    DEM: "dem",
    Republican: "rep",
    REP: "rep",
    Independent: "other",
    Libertarian: "other",
    Green: "other",
    IND: "other",
    LIB: "other",
    GRE: "other",
  }[name];
  return `<span class="affiliation ${typeof kind === "string" ? kind : "neutral"}">${esc(label || name || "Party not listed")}</span>`;
}
function addArchive() {
  for (const [id, info] of Object.entries(archive.people)) {
    const existing = P[id];
    if (existing && norm(existing.n) !== norm(info.n)) continue;
    if (existing?.h.length) existing.legislativeURL = existing.u;
    const url = info.s
      ? ""
      : id.startsWith("judge-")
        ? archive.sources[info.d === "Court of Appeals" ? "judges" : "sc"][1]
        : "https://psc.ga.gov/about-the-psc/commissioners/stan-wise/";
    P[id] = Object.assign(existing || person(id, info.n, info.b, info.d, info.p, url), info, { u: url });
  }
  // The 2026 snapshot still has the former District 5 commissioner. Keep
  // Pridemore's record and follow a newer verified change if one arrives.
  const former = P["ga-psc-5"],
    wise = P["ga-psc-5-stan-wise"];
  if (former?.n === "Tricia Pridemore") {
    former.s = "Historical";
    former.next ||= wise.id;
    if (former.next !== wise.id) {
      wise.s = "Historical";
      wise.next = former.next;
    }
  }
  for (const [id, terms] of Object.entries(archive.terms)) {
    const info = archive.people[id];
    if (P[id] && (!info || norm(info.n) === norm(P[id].n))) P[id].terms = terms;
  }
  for (const row of D.money) {
    const id = archive.fec[row[1]];
    if (!row[8] && id && Object.hasOwn(P, id)) row[8] = id;
  }
  D.elections.push(...archive.elections);
  D.elections.sort((a,b)=> b[0].localeCompare(a[0]) || Number(districtRace(a))-Number(districtRace(b)));
  for (const x of D.elections) {
    for (const [name] of x[4]) {
      const id = candidateId(x, name);
      if (id && Object.hasOwn(P, id)) (P[id].races ??= []).push(x);
    }
  }
}
const recordedRace = (x) => x[0] < "2026";
const districtRace = x => recordedRace(x) && /^Georgia (State Senate|House of Representatives)/.test(x[1]);
const candidateId = (x, n) => x[4].find((c) => c[0] === n)?.[4] || ballotData.past[pastKey(x) + "|" + n]?.id;
const resultsFor = (p) => p.races || [];
function electionLine(p, x) {
  const [, , votes, won] = x[4].find(([name]) => candidateId(x, name) === p.id);
  const label = `${day(x[0])} · ${officeName(x)}`;
  return `<div class="race-result">${pageLink("ballot", label, { c: pastKey(x) })}<small>${votes == null ? "Votes not reported" : `${num(votes)} ${x[3] ? `(${ratio(votes, x[3])})` : ""}`}${won ? " · Winner" : ""}</small></div>`;
}

const periodLabel = (a, b) => (a === b ? String(a) : a + "–" + b);
const officeKey = (s) => s.replace(/ \((?:Vice )?Chairman\)$/, "");
function serviceRows(p) {
  const rows = history_(p).map(([period, b, d, party]) => {
    const start = parseInt(period);
    return { b, d: String(d || ""), party: partyName(party), start, end: start + 1 };
  });
  for (const [d, start, end] of p.terms || []) rows.push({ b: "Statewide", d, party: p.p, start, end });
  if (!rows.some((r) => r.b === p.b && r.d === officeKey(p.d))) rows.push({ b: p.b, d: officeKey(p.d), party: p.p });
  return rows.sort((a, b) => (b.end || 0) - (a.end || 0) || b.start - a.start);
}
function inPeriod(r, y) {
  return !y || (r.start <= +y + 1 && r.end >= +y);
}
const serviceFilter = (p, b, y, party) =>
  p.service.find((r) => (!officeOrder.includes(b) || r.b === b) && inPeriod(r, y) && (!party || (r.party || "Unlisted") === party));
function serviceDates(rows) {
  const spans = [];
  for (const { start, end } of rows.filter((r) => r.start).sort((a, b) => a.start - b.start)) {
    const last = spans.at(-1);
    if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end);
    else spans.push([start, end]);
  }
  return spans.map((a) => periodLabel(...a)).join(", ");
}
function periodOptions() {
  return [["", "All years"], ...years.filter((y) => +y % 2 === 1).map((y) => [y, periodLabel(y, +y + 1)])];
}
function termList(p) {
  return (p.terms || [])
    .slice()
    .reverse()
    .map(
      ([office, from, to, refs, note]) =>
        `<div class="term"><b>${periodLabel(from, to)}</b><span>${esc(seat({ b: "Statewide", d: office }))}${note ? `<small>${esc(note)}</small>` : ""}<small class="links">${refs.map((key) => link(archive.sources[key][1], archive.sources[key][0])).join("")}</small></span></div>`,
    )
    .join("");
}
// Index by chamber AND district. The two U.S. senators and appellate panels
// are colleagues, so we don't claim a single line of succession for them.
const byOffice = new Map();
function indexService() {
  byOffice.clear();
  for (const p of all.filter(listed)) {
    p.service = serviceRows(p);
    for (const r of p.service) {
      if (!r.start || r.b === "US Senate" || !r.d) continue;
      const key = r.b + "|" + r.d;
      if (!byOffice.has(key)) byOffice.set(key, new Map());
      const members = byOffice.get(key);
      if (!members.has(p)) members.set(p, []);
      members.get(p).push(r);
    }
  }
}
function related(p) {
  const sections = [];
  for (const key of new Set((p.service || []).map((r) => r.b + "|" + r.d))) {
    const peers = [...(byOffice.get(key) || [])].filter(([other]) => other !== p);
    if (!peers.length) continue;
    const [b, d] = key.split("|");
    peers.sort(([a, r], [b, s]) => s[0].end - r[0].end || alpha(a, b));
    sections.push(`<details class="peers"><summary><span>Compare by office</span> · <span>${esc(seat({ b, d }))}</span></summary>
      ${b !== "Statewide" ? `<p class="muted">District boundaries may have changed. These are session listings, including partial terms.</p>` : ""}
      ${peers.map(([other, rows]) => `<div><span>${profile(other.id)}<small>${serviceDates(rows)}</small></span>${pageLink("compare", "Compare", { id: p.id, with: other.id }, "button")}</div>`).join("")}</details>`);
  }
  return sections.join("");
}
function archiveCoverage() {
  return `<h2>Who is in the archive?</h2>
    <p>2017–2026 covers Georgia legislators, Georgia’s members of Congress, statewide executive offices, the Public Service Commission and both state appellate courts. Local listings are partial. Trial courts and agency staff are outside this archive. Some interim appointments may be missing.</p>
    <p>A date range can include a partial term. A legislative session listing does not establish service every day. Nonpartisan describes the judicial office. We do not infer a judge’s personal party.</p>
    <p>For 2018 and 2022 we added statewide executive and commission races on those November ballots and the December 2018 statewide runoffs. We summed named candidates’ votes across 159 counties. Percentages use those votes, excluding blank ballots. For 2026 we use the election feed below.</p>
    <div class="links">${["17", "19", "24", "sos", "psc", "sc", "ap", "election"].map((key) => link(archive.sources[key][1], archive.sources[key][0])).join("")}</div>
    <p>Federal campaign records use candidate IDs linked to current and former members. Committees may keep filing after a member leaves office. ${link("https://unitedstates.github.io/congress-legislators/", "Congressional identifiers")}</p>
    <p>${pageLink("people", "Browse former officials", { b: "former" })} ${pageLink("compare", "Compare two officials")}</p>`;
}
// FEC totals are filing-specific. Never add filings together or infer a zero.
function comparisonMoney(p, y) {
  const rows = D.money.filter((x) => x[8] === p.id && (!y || +x[0] === +y + 1)).sort((a, b) => b[0] - a[0]);
  if (rows.length) return rows.map((x) => `<div>${pageLink("money", x[0] + " · " + usd(x[4]), { id: p.id, y: x[0] })}</div>`).join("");
  return "No linked reports";
}
function comparisonTrades(p, y) {
  const rows = D.trades.filter((x) => x[1] === p.id && (!y || x[0].slice(0, 4) === y || +x[0].slice(0, 4) === +y + 1));
  return rows.length
    ? pageLink("trades", plural(rows.length, "transaction"), { id: p.id, ...(y ? { y: periodLabel(y, +y + 1) } : {}) })
    : "No linked reports";
}
function tradeMember(x) {
  const p = P[x[1]],
    date = x[0].slice(0, 10);
  const year = +date.slice(0, 4) - (date.slice(5) < "01-03" ? 1 : 0);
  const h = p.h.find(([period, b]) => b.startsWith("US") && parseInt(period) === year - ((year + 1) % 2));
  return profile(p.id) + (h ? " " + partyBadge(h[3]) : "");
}
// Consolidate consecutive sessions only if office, district and party stayed the same.
function roleSummary(rows) {
  const groups = new Map();
  for (const r of rows) {
    const key = [r.b, r.d, r.party].join("|");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return (
    [...groups.values()]
      .map(
        (list) =>
          `<div class="role"><span>${esc(seat(list[0]))}</span><small>${serviceDates(list) || "Dates unavailable"}</small>${partyBadge(list[0].party)}</div>`,
      )
      .join("") || "No listing"
  );
}
