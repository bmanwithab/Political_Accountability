// Chamber-specific records. Resolve party by session and seat, never the latest profile.
const cacheUnity = new Map(),
  cacheRows = new WeakMap();
let analyticalRows = [],
  eligible = [],
  activePairs = [];
const sessionStart = (v) =>
  v.b.startsWith("US")
    ? 2017 + 2 * (Number(v.k) - 115)
    : parseInt(v.k) - ((parseInt(v.k) + 1) % 2); // A 2026 special session belongs to 2025–26.
function rosterParty(person, v) {
  const key = (v.session ??= v.b + sessionStart(v)),
    known = (person.parties ??= {});
  if (!known[key]) {
    const start = sessionStart(v),
      party = person.h.find(
        ([period, ch]) => parseInt(period) === start && ch === v.b,
      )?.[3];
    known[key] = party?.startsWith("Democrat")
      ? "D"
      : party === "Republican"
        ? "R"
        : "Other";
  }
  return known[key];
}
function unityRow(v) {
  let d = 0,
    r = 0,
    dt = 0,
    rt = 0,
    n = 0,
    yes = 0;
  for (const id in v.v) {
    if (!binary(v.v[id])) continue;
    const y = +(v.v[id] === "Y"),
      party = rosterParty(P[id], v);
    n++;
    yes += y;
    if (party === "D") {
      dt++;
      d += y;
    }
    if (party === "R") {
      rt++;
      r += y;
    }
  }
  const ds = Math.sign(d * 2 - dt),
    rs = Math.sign(r * 2 - rt);
  return {
    v,
    n,
    yes,
    dt,
    rt,
    d,
    r,
    ds,
    rs,
    both: dt > 0 && rt > 0,
    same: ds * rs === 1,
    split: ds * rs === -1,
    unanimous: yes === 0 || yes === n,
  };
}
function rowOf(v) {
  if (!cacheRows.has(v)) cacheRows.set(v, unityRow(v));
  return cacheRows.get(v);
}
function chamberRecords(ch) {
  if (!cacheUnity.has(ch))
    cacheUnity.set(
      ch,
      D.votes
        .filter((v) => v.b === ch && canVote(v))
        .map(rowOf)
        .filter((x) => x.n >= 2),
    );
  return cacheUnity.get(ch);
}
function ratio(n, d) {
  return d ? ((100 * n) / d).toFixed(1) + "%" : "N/A";
}
/* Pairwise agreement. Shared by the dashboard and the common ground page. */
function votingPartners(p, rows, mode = "") {
  const tally = new Map();
  for (const { v } of rows) {
    const mine = castBy(p, v);
    if (!binary(mine)) continue;
    const me = v.v[p.id] ? p.id : earlierRecord[p.id],
      first = rosterParty(P[me], v);
    for (const k in v.v) {
      if (k === me || !binary(v.v[k])) continue;
      if (mode) {
        const second = rosterParty(P[k], v);
        if (
          first === "Other" ||
          second === "Other" ||
          (mode === "across") === (first === second)
        )
          continue;
      }
      let t = tally.get(k);
      if (!t) tally.set(k, (t = { k, n: 0, yes: 0 }));
      t.n++;
      if (v.v[k] === mine) t.yes++;
    }
  }
  return [...tally.values()]
    .filter((t) => t.n >= 10)
    .sort(
      (a, b) => b.yes / b.n - a.yes / a.n || b.n - a.n || alpha(P[a.k], P[b.k]),
    );
}
function unityPage() {
  const ch = args.get("b");
  return `<p class="lead">See when most Georgia Democrats and most Georgia Republicans voted the same way, when they split, and who votes together most.</p>
 <div class="filters">${pick("ch", "Chamber", ["GA House", "GA Senate", "US House", "US Senate"].map((b) => [b, offices[b]]), ch, "scope='';refreshUnity()")}${pick("uy", "Year", [["", "All years"], ...years], args.get("y"), "refreshUnity()")}<label class="field grow"><span>Topic or bill</span><input type="search" id="keyword" value="${esc(args.get("q") || "")}" placeholder="For example, education" oninput="refreshUnity()"></label>${issuePick("ui", args.get("i"), "refreshUnity()")}</div>
 <p id="coverage" class="muted" role="status"></p>
 <div id="summary"></div>
 <details><summary>How we measure agreement</summary>
 <p>Each roll call counts once, using only yea and nay votes from Georgia members, with at least two voters. Speaker elections and other named choices are left out. Procedural motions are included.</p>
 <p>Same side means a strict majority of voting Democrats and a strict majority of voting Republicans chose the same answer, including shared opposition. Opposite sides means their majorities differed. When a party ties, the vote counts in the total but in neither group. Party comes from that session’s roster, so a switch within a session may be missed.</p>
 <p>Everyone agreed covers all eligible votes, including independents, and can overlap with same side. Missing votes never count as opposition. Small groups can move these rates sharply. Voting alike does not show coordination, motive or intent.</p>
 ${cite("Georgia General Assembly via VoteGA. UCLA Voteview for Congress 2017–24. VoteGA for Congress 2025–26")}</details>
 <section><h2>Where they agree, issue by issue</h2><p class="muted">Share of votes where most Democrats and most Republicans took the same side. Select an issue to filter this page.</p><div id="byissue"></div><p class="muted">Issues come from words in official titles. Small counts can swing sharply.</p></section>
 <section><h2>Same side, year by year</h2><p class="muted">Select a year to filter this page.</p><div id="trend"></div></section>
 <section><h2>Who votes together</h2><p class="muted">Choose an official to see who matched their votes most often. Pairs need at least 10 shared votes.</p>
 <div class="filters">${pick("focusMember", "Official", [["", "Choose a name"]], "", "renderPartners()")}${pick("partnerMode", "Compare with", [["", "Everyone"], ["across", "The other party"], ["same", "Their own party"]], "", "renderPartners()")}</div><div id="partners"></div></section>
 <section><h2 id="motions">The votes</h2><div class="chips" id="modes"></div><div id="decisions"></div></section>`;
}
function refreshUnity() {
  const ch = val("ch"),
    yr = val("uy"),
    raw = val("keyword"),
    match = new Set(searchVotes(chamberRecords(ch).map((x) => x.v), raw)),
    issue = val("ui"),
    found = raw ? chamberRecords(ch).filter((x) => match.has(x.v)) : chamberRecords(ch),
    rows = issue ? found.filter((x) => issuesOf(x.v).includes(issue)) : found;
  $("byissue").innerHTML =
    issues
      .map(([k, label]) => {
        const t = found.filter((x) => x.both && x.v.t.startsWith(yr) && issuesOf(x.v).includes(k));
        return [k, label, t.length, t.filter((x) => x.same).length];
      })
      .filter((x) => x[2])
      .sort((x, y) => y[3] / y[2] - x[3] / x[2] || x[1].localeCompare(y[1]))
      .map(([k, label, n, same]) => `<button type="button" class="barrow topic ${issue === k ? "on" : ""}" aria-pressed="${issue === k}" onclick="$('ui').value='${issue === k ? "" : k}';refreshUnity()"><b>${label}</b><span class="line"><i style="width:${(100 * same) / n}%"></i></span><span>${ratio(same, n)}</span><small>${num(same)} of ${num(n)}</small></button>`)
      .join("") || note("No issue votes with both parties under these filters.");
  analyticalRows = rows.filter((x) => x.v.t.startsWith(yr));
  const a = analyticalRows,
    b = a.filter((x) => x.both),
    same = b.filter((x) => x.same).length,
    split = b.filter((x) => x.split).length;
  $("coverage").textContent = `${plural(a.length, "eligible vote")}, ${num(b.length)} with both parties voting, ${num(b.length - same - split)} with a party tie. ${ch.startsWith("US") ? "Georgia’s members only." : ""}`;
  const tile = (label, n, total, mode) =>
    `<button type="button" class="fact" onclick="viewGroup('${mode}',true)"><span>${label}</span><strong>${ratio(n, total)}</strong><small>${num(n)} of ${num(total)} votes</small></button>`;
  $("summary").innerHTML =
    `<div class="factsheet three">${tile("Same side", same, b.length, "same")}${tile("Opposite sides", split, b.length, "split")}${tile("Everyone agreed", a.filter((x) => x.unanimous).length, a.length, "unanimous")}</div>` +
    (b.length
      ? ""
      : note(
          "None of these votes include both parties. Georgia’s senators, for example, have often belonged to one party. Try another chamber or year.",
        ));
  $("trend").innerHTML = years
    .slice()
    .reverse()
    .map((y) => {
      const t = rows.filter((x) => x.both && x.v.t.startsWith(y)),
        n = t.filter((x) => x.same).length;
      return `<button type="button" class="barrow ${yr === y ? "on" : ""}" aria-pressed="${yr === y}" onclick="$('uy').value='${yr === y ? "" : y}';refreshUnity()"><b>${y}</b><span class="line"><i style="width:${t.length ? (100 * n) / t.length : 0}%"></i></span><span>${ratio(n, t.length)}</span><small>${num(n)} of ${num(t.length)}</small></button>`;
    })
    .join("");
  const prev = val("focusMember") || scope,
    people = new Set();
  for (const { v } of a)
    for (const id in v.v) if (binary(v.v[id])) people.add(id);
  $("focusMember").innerHTML =
    '<option value="">Choose a name</option>' +
    all
      .filter((p) => people.has(p.id))
      .map(
        (p) =>
          `<option value="${p.id}" ${p.id === prev ? "selected" : ""}>${esc(p.n)}</option>`,
      )
      .join("");
  remember({ q: raw.trim(), b: ch, y: yr, id: scope, i: issue });
  renderPartners();
  viewGroup(b.length ? "same" : "all");
}
function renderPartners() {
  const id = val("focusMember");
  if (!id) {
    activePairs = [];
    $("partners").innerHTML = "";
    return;
  }
  activePairs = votingPartners(P[id], analyticalRows, val("partnerMode"));
  displayPartners(5);
}
const partnerRow = ({ k, n, yes }, action) =>
  `<div class="partner"><span>${profile(k)} <small>${partyBadge(P[k].p)} ${esc(seat(P[k]))}</small> ${action || ""}</span><span class="line"><i style="width:${(100 * yes) / n}%"></i></span><b>${ratio(yes, n)}</b><small>${num(yes)} of ${num(n)}</small></div>`;
function displayPartners(limit) {
  $("partners").innerHTML = activePairs.length
    ? activePairs
        .slice(0, limit)
        .map((t) =>
          partnerRow(t, btn("Shared votes", `viewGroup('pair',true,'${t.k}')`, "link")),
        )
        .join("") +
      (activePairs.length > limit
        ? btn(
            `Show more (${activePairs.length - limit} left)`,
            `displayPartners(${limit + 10})`,
            "wide",
          )
        : "")
    : note("Nobody shares at least 10 votes with this official under these filters.");
}
const groupNames = {
  same: "Same side",
  split: "Opposite sides",
  unanimous: "Everyone agreed",
  tie: "A party tied",
  all: "All votes",
};
function viewGroup(mode, scroll = false, peer = "") {
  const id = val("focusMember"),
    filter = val("partnerMode");
  eligible = analyticalRows.filter((x) => {
    if (mode === "pair") {
      const v = x.v;
      if (!binary(v.v[id]) || !binary(v.v[peer])) return false;
      const a = rosterParty(P[id], v),
        b = rosterParty(P[peer], v);
      return (
        !filter ||
        (a !== "Other" &&
          b !== "Other" &&
          (filter === "across" ? a !== b : a === b))
      );
    }
    return mode === "tie" ? x.both && !x.same && !x.split : mode === "all" || x[mode];
  });
  $("modes").innerHTML = Object.entries(groupNames)
    .map(([k, m]) => btn(m, `viewGroup('${k}')`, k === mode ? "active" : ""))
    .join("");
  $("motions").innerHTML =
    (peer ? profile(id) + " and " + profile(peer) : esc(groupNames[mode])) +
    ` (${num(eligible.length)})`;
  showDecisions(10, peer);
  if (scroll) $("motions").scrollIntoView();
}
function showDecisions(limit, peer) {
  const id = val("focusMember");
  $("decisions").innerHTML = eligible.length
    ? `<div class="votes">${eligible
        .slice(0, limit)
        .map(({ v }) =>
          voteRow(
            v,
            null,
            peer
              ? `<div class="both">${[id, peer].map((k) => `<span>${profile(k)} ${pill(v.v[k])}</span>`).join("")}</div>`
              : "",
          ),
        )
        .join("")}</div>` +
      (eligible.length > limit
        ? btn(
            `Show more (${num(eligible.length - limit)} left)`,
            `showDecisions(${limit + 20},'${peer}')`,
            "wide",
          )
        : "")
    : note("No votes in this group. Choose All votes to see what is available.");
}
const minuteSources = {
  1: "https://www.cityofhogansville.org/Assets/Files/Regular%20Meeting_11022026_Approved%20Minutes.pdf",
  2: "https://www.cityofhogansville.org/Assets/Files/Public%20Hearing%207pm%20and%20Regular%20Meeting%2010192026_Approved%20Minutes.pdf",
  3: "https://www.cityofhogansville.org/Assets/Files/Regular%20Meeting%20Minutes%2010052026_Approved%20%282%29.pdf",
  4: "https://www.cityofhogansville.org/Assets/Files/Public%20Hearing%207pm%20and%20Regular%20Session%20Minutes_09212026.pdf",
  6: "https://www.cityofhogansville.org/Assets/Files/Approved%20Public%20Hearing_Regular%20Meeting%20Minutes_09082026.pdf",
  9: "https://www.cityofhogansville.org/Assets/Files/Agendaminutes20260420.pdf",
};
const councilDecisions = [
  [
    "2026-11-02",
    "Zoning",
    "Hogansville Mill rezoning",
    "Adopt the rezoning ordinance.",
    "5–0",
    1,
    2,
  ],
  [
    "2026-11-02",
    "Contracts",
    "Kilgore Consulting",
    "Grant services at $2,000 a month from November 2026 through June 2027.",
    "5–0",
    1,
    2,
  ],
  [
    "2026-10-19",
    "Zoning",
    "Advance development ordinance amendments",
    "Move draft text forward for a hearing and first reading. Michael Taylor Jr. and Kandis Strickland opposed the motion. This vote did not enact the ordinance.",
    "3–2",
    2,
    3,
  ],
  [
    "2026-10-19",
    "Fees",
    "City fee schedule",
    "Adopt the proposed schedule.",
    "5–0",
    2,
    3,
  ],
  [
    "2026-10-05",
    "Zoning",
    "Blue Creek Industrial Parkway",
    "Approve the preliminary plat for tracts 2, 3 and 4.",
    "5–0",
    3,
    2,
  ],
  [
    "2026-10-05",
    "Contracts",
    "AmWaste sanitation agreement",
    "Approve the contract following review of its termination provision.",
    "5–0",
    3,
    2,
  ],
  [
    "2026-09-21",
    "Taxes",
    "City property tax rate",
    "Adopt the 2026 millage rate of 7.950 mills.",
    "5–0",
    4,
    2,
  ],
  [
    "2026-09-08",
    "Zoning",
    "Data center moratorium",
    "Extend the moratorium by 90 days.",
    "4–0",
    6,
    3,
  ],
  [
    "2026-09-08",
    "Elections",
    "Early voting",
    "Authorize early voting for the November general election. One member stepped out for this vote.",
    "3–0",
    6,
    3,
  ],
  [
    "2026-09-08",
    "Zoning",
    "811 East Main Street",
    "Grant a frontage variance from 75 to 66.79 feet.",
    "4–0",
    6,
    3,
  ],
  [
    "2026-09-08",
    "Contracts",
    "Recycling center fence",
    "Award $4,300 to Blackmon Fencing Company.",
    "4–0",
    6,
    3,
  ],
  [
    "2026-09-08",
    "Infrastructure",
    "East Main Street sewer repair",
    "Approve RDJE’s $29,092 bid for an emergency repair covering about 350 feet.",
    "4–0",
    6,
    3,
  ],
  [
    "2026-04-20",
    "Infrastructure",
    "Water line identification and replacement",
    "Award the bid to F.S. Scarborough for about 300 locations.",
    "5–0",
    9,
    2,
  ],
];
const isSchoolBoard = (p) => /Schools$/.test(p.d.split(" · ")[0]);
const councilRow = ([when, cat, name, action, result, index, page]) =>
  row(
    day(when),
    name,
    `${tag(cat)} Passed ${esc(result)}. ${esc(action).replace("Michael Taylor Jr.",profile("city1")).replace("Kandis Strickland",profile("city5"))}`,
    link(minuteSources[index] + "#page=" + page, "Approved minutes, page " + page),
  );
const localRows = (filter) =>
  councilDecisions
    .filter((x) => !filter || x[1] === filter)
    .map(councilRow)
    .join("");
const bars = (list, total) =>
  list
    .map(
      ([label, n, extra]) =>
        `<div class="barrow still"><b>${esc(label)}</b><span class="line"><i style="width:${total ? (100 * n) / total : 0}%"></i></span><span>${extra}</span></div>`,
    )
    .join("");
function communityPage() {
  const budget =
    "https://www.cityofhogansville.org/Assets/Files/Copy%20of%202025-2026%20Proposed%20Budget%20City%20of%20Hogansville%20Public%20Copy.pdf";
  return `<section><h2>Who lives here</h2><p class="lead">Census estimates for any Georgia county, city or town.</p>
 <div class="filters"><label class="field grow"><span>Find a place</span><input id="placeQuery" type="search" value="${esc(args.get("q") || "")}" placeholder="City, town or county" oninput="filterCommunity()"></label><label class="field grow"><span>Place</span><select id="place" onchange="showCommunity()">${communityOptions(args.get("q") || "")}</select></label></div><div id="population"></div>
 <details><summary>About these figures</summary><p>From the Census Bureau’s 2020–24 American Community Survey, table B02001, via Census Reporter. Categories are race alone or multiple races. Hispanic origin is recorded separately. The ± values are published margins of error, and small estimates are especially uncertain.</p><p>Our records have no consistent source of self-identified race for officeholders, so we do not report or guess it.</p>${link("https://censusreporter.org/tables/B02001/", "Census table definitions")}</details></section>
 ${live.schools ? `<section><h2>School spending per student</h2>${schoolBars()}</section>` : ""}
 ${live.schools ? "<section hidden>" : "<section>"}<h2>School spending per student, 2023–24</h2><p class="lead">Current operations, from the Census Bureau’s school finance survey via StatNorth. Two districts are covered so far.</p>
 ${[
   ["Coweta", 14562, 9482],
   ["Troup", 15162, 8491],
 ]
   .map(
     ([c, n, i]) =>
       `<div class="barrow still"><b>${c} County</b><span class="line"><i style="width:${n / 200}%"></i></span><span>${usd(n)}</span><small>${usd(i)} of it on instruction. ${link("https://statnorth.us/school-districts/ga/" + c.toLowerCase() + "-county", "Source")}</small></div>`,
   )
   .join("")}
 <div class="links">${link("https://www.troup.org/departments/about-finance/budget-information", "Troup school budgets")}</div></section>
 <section><h2>Hogansville city budget, 2025–26</h2><p class="lead">Selected lines from the proposed general fund of ${usd(8769542)}. A proposal is not proof of what was spent, or where.</p>
 ${bars(
   [
     ["Police, court and code enforcement", 4420772],
     ["Public works", 1190931],
     ["Cemeteries and parks", 145871],
     ["Street and stormwater contracts", 108000],
     ["Local maintenance grant expense", 68000],
   ].map(([l, n]) => [l, n, usd(n)]),
   8769542,
 )}
 <p class="muted">Street lines are already part of department budgets, so don’t add them together. Bars show the share of the whole fund.</p>
 <div class="links">${link(budget + "#page=3", "Proposed budget, page 3")}${link(budget + "#page=12", "Street detail, pages 12–13")}${link("https://censusreporter.org/profiles/16000US1339244/", "Hogansville population")}</div></section>
 <section><h2>Hogansville council decisions</h2><p class="lead">${councilDecisions.length} selected motions from six 2026 meetings. The selection does not show how often the council disagrees, and an approved bid is not proof of payment.</p>
 <div class="filters">${pick("localType", "Topic", [["", "All topics"], ...new Set(councilDecisions.map((x) => x[1]))], "", "$('townRows').innerHTML=localRows(this.value)")}</div>
 <div id="townRows" class="rows">${localRows("")}</div><div class="links">${link("https://www.cityofhogansville.org/AgendasAndMinutes.aspx", "City meeting archive")}${pageLink("people", "Hogansville council members", { q: "Hogansville", b: "Local" })}</div></section>`;
}
function communityMatches(q) {
  const n = norm(q);
  return communities
    .filter((x) => norm(x[1]).includes(n))
    .sort((a, b) => (n ? (norm(b[1]) === n) - (norm(a[1]) === n) : 0));
}
function communityOptions(q) {
  return communityMatches(q)
    .map(
      ([id, name]) =>
        `<option value="${id}" ${!q && id === "16000US1339244" ? "selected" : ""}>${esc(name)}${id.startsWith("160") ? " (city or town)" : ""}</option>`,
    )
    .join("");
}
function filterCommunity() {
  $("place").innerHTML = communityOptions(val("placeQuery"));
  remember({ q: val("placeQuery").trim() });
  showCommunity();
}
const raceLabels = [
  "White alone",
  "Black or African American alone",
  "American Indian or Alaska Native alone",
  "Asian alone",
  "Native Hawaiian or Pacific Islander alone",
  "Some other race alone",
  "Two or more races",
];
function populationOf([id, name, n, moe]) {
  return `<h3>${esc(name)}: ${num(n[0])} residents</h3><p class="muted">2020–24 estimates with margins of error${moe[0] != null ? `. Total ± ${num(moe[0])}` : ""}</p>${bars(
    raceLabels.map((label, i) => [
      label,
      n[i + 1],
      `${ratio(n[i + 1], n[0])} <small>${num(n[i + 1])}${moe[i + 1] != null ? " ± " + num(moe[i + 1]) : ""}</small>`,
    ]),
    n[0],
  )}<div class="links">${link("https://censusreporter.org/profiles/" + id + "/", "Community profile")}${link("https://data.census.gov/table/ACSDT5Y2024.B02001?g=" + id, "Census Bureau table")}</div>`;
}
function showCommunity() {
  const row = communities.find((x) => x[0] === val("place"));
  $("population").innerHTML = row
    ? populationOf(row) + countySpending(row)
    : note("No place matches that name. Check the spelling or try the county.");
}
// Local rosters name consolidated governments and two counties differently from the Census file.
const censusNames = {
  "Athens-Clarke County": "Clarke County",
  "Augusta-Richmond County": "Richmond County",
  "Columbus-Muscogee County": "Muscogee County",
  Chattooga: "Chattooga County",
  Montgomery: "Montgomery County",
  "Troup County Schools": "Troup County",
};
const placeOf = (p) => p.d.split(" · ")[0];
function censusFor(p) {
  const place = placeOf(p),
    name = censusNames[place] || place.replace(/^City of /, ""),
    city = place.startsWith("City of ") || place === "Hogansville";
  return communities.find(
    (x) => x[1] === name && x[0].startsWith(city ? "160" : "050"),
  );
}
