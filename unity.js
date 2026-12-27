// Chamber-specific records. Resolve party by session and seat, never the latest profile.
const chamberNames = ["GA House", "GA Senate", "US House", "US Senate"];
const cacheUnity = new Map();
let analyticalRows = [],
  eligible = [],
  activePairs = [],
  analysisLimit = 10;
function rosterParty(person, v) {
  const start = v.b.startsWith("US")
    ? 2017 + 2 * (Number(v.k) - 115)
    : v.k === "2026 special"
      ? 2025
      : parseInt(v.k);
  const seat = person.h.find(
    ([period, ch]) => parseInt(period) === start && ch === v.b,
  );
  return seat?.[3]?.startsWith("Democrat")
    ? "D"
    : seat?.[3] === "Republican"
      ? "R"
      : "Other";
}
function unityRow(v) {
  let d = 0,
    r = 0,
    dt = 0,
    rt = 0,
    n = 0,
    yes = 0;
  for (const [id, code] of Object.entries(v.v)) {
    if (!binary(code)) continue;
    const y = +(code === "Y"),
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
    both: dt > 0 && rt > 0,
    same: ds * rs === 1,
    split: ds * rs === -1,
    unanimous: yes === 0 || yes === n,
    search: norm([v.q, ...v.docs.flatMap((x) => x.slice(0, 2))].join(" ")),
  };
}
function chamberRecords(ch) {
  if (!cacheUnity.has(ch))
    cacheUnity.set(
      ch,
      D.votes
        .filter((v) => v.b === ch && canVote(v))
        .map(unityRow)
        .filter((x) => x.n >= 2),
    );
  return cacheUnity.get(ch);
}
function ratio(n, d) {
  return d ? ((100 * n) / d).toFixed(1) + "%" : "N/A";
}
function unityPage() {
  return `<p>Where do Georgia lawmakers vote together? Select a chamber and a topic to see the actual motions behind the numbers.</p>
 <div class="tools">${jump("community", "Local decisions & spending →", "primary")}${jump("compare", "Compare two officials")}</div>
 <div class="panel"><div class="tools"><select aria-label="Chamber" id="ch" onchange="scope='';refreshUnity()">${options(chamberNames, body)}</select>
 <select aria-label="Voting year" id="uy" onchange="refreshUnity()">${options(["All years", ...years], year)}</select>
 <input type="search" id="keyword" aria-label="Motion or bill keywords" placeholder="Search votes, e.g. education" oninput="refreshUnity()">
 ${btn("Reset", "scope='';$('ch').selectedIndex=0;$('uy').selectedIndex=0;$('keyword').value='';refreshUnity()", "link")}</div>
 <div id="coverage"></div></div>
 <div id="summary"></div>
 <details><summary>How we measure agreement</summary>
 <p>Each motion counts once. We use only recorded yea and nay votes from Georgia members, with at least two voters. Named speaker elections and recognized nonbinary motions are excluded. We include procedural motions. A vote on a package counts once for the whole package.</p>
 <p>Party is taken from the chamber’s session roster. Common Ground means a strict majority of voting Democrats and a strict majority of voting Republicans chose the same side, including shared opposition. Divided means opposite majorities. A tied party counts in neither group. Both percentages use all motions with votes from both parties.</p>
 <p>Unanimity uses all eligible Georgia votes, including independents. Unanimous and Common Ground can overlap. Missing votes never count as opposition. Party changes within a session may be missed. Small groups and changes in membership can move these rates sharply.</p>
 <p>Search matches motion wording and bill titles, including grouped measures. Vote frequency measures observed agreement only. It cannot establish coordination, discrimination, intent or the racial identity of any person.</p>
 ${cite("Georgia General Assembly via VoteGA · UCLA Voteview for Congress 2017–24 · VoteGA for Congress 2025–26")}${jump("sources", "Read about coverage", "link")}</details>
 <div id="trend"></div>
 <div class="panel"><h2>Voting partners</h2><p>Choose an official to find members who voted with them most often.</p>
 <div class="tools"><select id="focusMember" aria-label="Official" onchange="renderPartners()"></select><select id="partnerMode" aria-label="Voting partner filter" onchange="renderPartners()">${options(["All partners", "Across parties", "Same party"])}</select></div><div id="partners"></div></div>
 <h2 id="motions">Explore decisions</h2>
 <div class="tools" id="modes"></div><div id="decisions"></div>`;
}
function refreshUnity() {
  const ch = val("ch"),
    yr = val("uy"),
    q = norm(val("keyword")),
    rows = chamberRecords(ch).filter((x) => !q || x.search.includes(q));
  analyticalRows = rows.filter(
    (x) => yr === "All years" || x.v.t.startsWith(yr),
  );
  const a = analyticalRows,
    b = a.filter((x) => x.both),
    same = b.filter((x) => x.same).length,
    split = b.filter((x) => x.split).length;
  $("coverage").innerHTML =
    (ch.startsWith("US")
      ? "Georgia delegation only · Federal results exclude other states."
      : "Georgia General Assembly · Selected recorded motions.") +
    " " +
    num(a.length) +
    " eligible roll calls. " +
    num(b.length) +
    " include both parties. " +
    num(b.length - same - split) +
    " have a party tie.";
  function tile(label, n, total, mode) {
    return `<button class="stat" onclick="viewGroup('${mode}',true)"><span>${label} →</span><strong>${ratio(n, total)}</strong><small>${num(n)} of ${num(total)} motions</small></button>`;
  }
  $("summary").innerHTML =
    '<div class="grid">' +
    tile("Common Ground", same, b.length, "Common Ground") +
    tile("Divided", split, b.length, "Divided") +
    tile(
      "Unanimous",
      a.filter((x) => x.unanimous).length,
      a.length,
      "Unanimous",
    ) +
    "</div>" +
    (b.length
      ? ""
      : note(
          "No matching votes include both parties. The delegation may have only one party represented. Try All motions or another year.",
        ));
  $("trend").innerHTML =
    '<div class="panel"><h2>Common Ground by year</h2><p class="muted">All years for this chamber and keyword. Select a year to filter the dashboard.</p>' +
    years
      .slice()
      .reverse()
      .map((y) => {
        const t = rows.filter((x) => x.both && x.v.t.startsWith(y)),
          n = t.filter((x) => x.same).length;
        return `<button class="trendRow ${yr === y ? "selected" : ""}" onclick="$('uy').value='${y}';refreshUnity()"><b>${y}</b><span class="line"><i style="width:${t.length ? (100 * n) / t.length : 0}%"></i></span><small>${n} / ${t.length}</small>${ratio(n, t.length)}</button>`;
      })
      .join("") +
    "</div>";
  const prev = val("focusMember") || scope,
    people = new Set();
  for (const { v } of a)
    for (const id in v.v) if (binary(v.v[id])) people.add(id);
  $("focusMember").innerHTML =
    '<option value="">Select an official</option>' +
    all
      .filter((p) => people.has(p.id))
      .map(
        (p) =>
          `<option value="${p.id}" ${p.id === prev ? "selected" : ""}>${esc(p.n)}</option>`,
      )
      .join("");
  renderPartners();
  viewGroup(b.length ? "Common Ground" : "All motions");
}
function renderPartners() {
  let id = val("focusMember"),
    mode = val("partnerMode"),
    tally = new Map();
  if (!id) {
    $("partners").innerHTML =
      "<small>Pairs need at least 10 shared motions. Party filters use each session’s affiliation.</small>";
    return;
  }
  for (const { v } of analyticalRows) {
    if (!binary(v.v[id])) continue;
    let first = rosterParty(P[id], v);
    for (const k in v.v) {
      if (k === id || !binary(v.v[k])) continue;
      let second = rosterParty(P[k], v);
      if (
        mode !== "All partners" &&
        ([first, second].includes("Other") ||
          (mode === "Across parties") === (first === second))
      )
        continue;
      if (!tally.has(k)) tally.set(k, { k, n: 0, yes: 0 });
      let t = tally.get(k);
      t.n++;
      if (v.v[k] === v.v[id]) t.yes++;
    }
  }
  activePairs = [...tally.values()]
    .filter((t) => t.n >= 10)
    .sort(
      (a, b) => b.yes / b.n - a.yes / a.n || b.n - a.n || alpha(P[a.k], P[b.k]),
    );
  displayPartners(5);
}
function displayPartners(limit) {
  $("partners").innerHTML =
    '<p class="muted">Highest agreement first · At least 10 shared votes · ' +
    activePairs.length +
    " qualifying pairs. Select a pair to inspect its motions.</p>" +
    activePairs
      .slice(0, limit)
      .map(
        ({ k, n, yes }) =>
          `<div class="row divider">${btn(P[k].n, `viewGroup('Pair',true,'${k}')`, "link")}<b>${ratio(yes, n)} · ${num(yes)} / ${num(n)}</b></div>`,
      )
      .join("") +
    (activePairs.length > limit
      ? btn("Show more partners", `displayPartners(${limit + 10})`, "compact")
      : "");
}
function viewGroup(mode, scroll = false, peer = "") {
  const id = val("focusMember"),
    filter = val("partnerMode");
  eligible = analyticalRows.filter((x) => {
    if (mode === "Pair") {
      const v = x.v;
      if (!binary(v.v[id]) || !binary(v.v[peer])) return false;
      let a = rosterParty(P[id], v),
        b = rosterParty(P[peer], v);
      return (
        filter === "All partners" ||
        (a !== "Other" &&
          b !== "Other" &&
          (filter === "Across parties" ? a !== b : a === b))
      );
    }
    return mode === "Common Ground"
      ? x.same
      : mode === "Divided"
        ? x.split
        : mode === "Unanimous"
          ? x.unanimous
          : mode === "Party tie"
            ? x.both && !x.same && !x.split
            : true;
  });
  $("modes").innerHTML = [
    "Common Ground",
    "Divided",
    "Unanimous",
    "Party tie",
    "All motions",
  ]
    .map((m) => btn(m, `viewGroup('${m}')`, m === mode ? "active" : ""))
    .join("");
  $("motions").textContent =
    (peer ? P[id].n + " & " + P[peer].n : mode) + " · " + num(eligible.length);
  showDecisions(10, peer);
  if (scroll) $("motions").scrollIntoView();
}
function showDecisions(limit, peer) {
  let id = val("focusMember");
  $("decisions").innerHTML =
    eligible
      .slice(0, limit)
      .map(({ v, n, yes, d, dt, r, rt }) =>
        box(
          v.t + " · " + v.b + " · Roll " + v.r,
          voteTitle(v),
          esc(v.q) +
            "<br>" +
            tag("Georgia · " + yes + " yea / " + (n - yes) + " nay") +
            "<p>Democrats · " +
            (dt ? d + " of " + dt + " voted yea" : "No binary votes") +
            "<br>Republicans · " +
            (rt ? r + " of " + rt + " voted yea" : "No binary votes") +
            "</p>" +
            (peer
              ? [id, peer]
                  .map((k) => esc(P[k].n) + " " + tag(names[v.v[k]]))
                  .join(" · ")
              : ""),
          btn("View members & sources", `show('vote','${v.id}')`, "primary") +
            link(v.u || v.docs[0][2], "Official record"),
        ),
      )
      .join("") +
    (eligible.length > limit
      ? btn("More decisions", `showDecisions(${limit + 10},'${peer}')`)
      : "") +
    (!eligible.length
      ? note(
          "No votes in this group. Choose All motions to review the available records.",
        )
      : "");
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
function localRows(filter) {
  return councilDecisions
    .filter((x) => filter === "All topics" || x[1] === filter)
    .map(([day, cat, name, action, result, index, page]) =>
      box(
        day + " · " + cat,
        name,
        tag("Passed " + result) + " " + esc(action),
        link(
          minuteSources[index] + "#page=" + page,
          "Approved minutes · PDF page " + page,
        ),
      ),
    )
    .join("");
}
function communityPage() {
  const budget =
    "https://www.cityofhogansville.org/Assets/Files/Copy%20of%202025-2026%20Proposed%20Budget%20City%20of%20Hogansville%20Public%20Copy.pdf";
  return `<div class="tools">${jump("unity", "Legislative votes")}${btn("Hogansville council", "go('people','Hogansville','Local')")}${jump("schools")}${jump("local", "Other local records")}</div>
 <div class="panel"><h2>Community demographics</h2><p>Choose a Georgia county or Census place. Figures are estimates for the whole geography.</p>
 <div class="tools"><input id="placeQuery" type="search" placeholder="Find a place or county" aria-label="Find a place or county" oninput="filterCommunity()"><select id="place" aria-label="Community" onchange="showCommunity()">${communityOptions("")}</select></div><div id="population"></div>
 <details><summary>Representation and data limits</summary>
 <p>The directory has no consistent source of self-identified race for officeholders. Representation by race is unavailable. We do not assign racial categories using names, portraits, geography or party.</p>
 <p>Estimates come from the Census Bureau’s 2020–24 American Community Survey, table B02001, via Census Reporter. Categories are race alone or multiple races. Hispanic origin is recorded separately. The ± values are published margins of error for counts. Small estimates may be especially uncertain.</p>
 ${link("https://censusreporter.org/tables/B02001/", "Census table definitions")}</details></div>
 <h2>Hogansville · Georgia</h2><p>These local records stay fixed when you change the Census selection above.</p>
 <div class="panel"><h3>Proposed general fund · FY 2025–26</h3><p>Selected budget lines. The proposal does not establish actual spending or neighborhood allocations.</p>
 ${[
   ["Total general fund uses", 8769542],
   ["Police, court and code enforcement", 4420772],
   ["Public works", 1190931],
   ["Cemeteries and parks", 145871],
   ["Street & stormwater contracts", 108000],
   ["Local Maintenance & Improvement Grant expense", 68000],
 ]
   .map(
     ([label, n]) =>
       `<div class="row divider"><span>${label}</span><b>${usd(n)}</b></div>`,
   )
   .join("")}
 <p class="muted">Street line items are part of the budget. Do not add them to departmental totals. Public works comes to about $367 per resident using the 2020–24 population estimate of 3,246. This is a citywide comparison with an earlier survey period.</p>
 ${link(budget + "#page=3", "Proposed budget · PDF page 3")}${link(budget + "#page=12", "Street detail · PDF pages 12–13")}${link("https://censusreporter.org/profiles/16000US1339244/", "Hogansville population")}</div>
 <div class="panel"><h3>School district spending · 2023–24</h3><p>Current operations per student, from the Census Bureau’s school finance survey via StatNorth. Instruction is included in current operations.</p>
 ${[
   ["Troup", 15162, 8491],
   ["Coweta", 14562, 9482],
 ]
   .map(
     ([c, n, i]) =>
       `<div class="divider"><b>${c} County · ${usd(n)} per student</b><br>Instruction · ${usd(i)} per student<br>${link("https://statnorth.us/school-districts/ga/" + c.toLowerCase() + "-county", "District figures")}</div>`,
   )
   .join("")}
 ${link("https://www.troup.org/departments/about-finance/budget-information", "Troup school budgets")}</div>
 <h2>Hogansville council decisions</h2>
 ${note("Selected motions from six 2026 meetings. The sample does not establish how often the council disagrees. Vote totals are reproduced as recorded. Approved bids are commitments, not proof of payment. Neighborhood-level spending, patrol assignments and denied applications are not comprehensively available here.")}
 <div class="tools"><select aria-label="Decision topic" id="localType" onchange="$('townRows').innerHTML=localRows(this.value)">${options(["All topics", ...new Set(councilDecisions.map((x) => x[1]))])}</select>${link("https://www.cityofhogansville.org/AgendasAndMinutes.aspx", "City meeting archive")}</div>
 <div id="townRows">${localRows("All topics")}</div>`;
}
function communityOptions(q) {
  return communities
    .filter((x) => norm(x[1]).includes(norm(q)))
    .map(
      ([id, name]) =>
        `<option value="${id}" ${id === "16000US1339244" ? "selected" : ""}>${esc(name)}${id.startsWith("160") ? " · Census place" : ""}</option>`,
    )
    .join("");
}
function filterCommunity() {
  $("place").innerHTML = communityOptions(val("placeQuery"));
  showCommunity();
}
function showCommunity() {
  const row = communities.find((x) => x[0] === val("place"));
  if (!row) {
    $("population").textContent = "No matching place found.";
    return;
  }
  const [id, name, n, moe] = row;
  $("population").innerHTML =
    `<h3>${esc(name)} · ${num(n[0])} residents</h3><p class="muted">2020–24 Census estimates · counts with margins of error</p>
 ${["Total population", "White alone", "Black or African American alone", "American Indian or Alaska Native alone", "Asian alone", "Native Hawaiian or Pacific Islander alone", "Some other race alone", "Two or more races"].map((label, i) => `<div class="divider"><div class="row"><span>${label}</span><b>${num(n[i])}${moe[i] != null ? " ± " + num(moe[i]) : ""} · ${ratio(n[i], n[0])}</b></div>${i ? '<div class="line"><i style="width:' + (n[0] ? (100 * n[i]) / n[0] : 0) + '%"></i></div>' : ""}</div>`).join("")}
 ${link("https://censusreporter.org/profiles/" + id + "/", "Community profile")}${link("https://data.census.gov/table/ACSDT5Y2024.B02001?g=" + id, "Census Bureau · B02001")}`;
}
