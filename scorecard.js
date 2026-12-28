/* The scorecard, issues and other checks shown on every dashboard. Every official gets the same rows. */

// Issues are read from official titles only. A vote can belong to several issues or to none.
const issues = [
  ["health", "Health care", /health|medic(al|aid|are|ine)|hospital|insulin|pharmac|physician|nurs(e|es|ing)\b|patient|opioid|drug (cost|price|pricing)|disease|cancer/i],
  ["education", "Education", /education|school|student|teacher|college|universit|scholarship|literacy/i],
  ["taxes", "Taxes and spending", /\btax(es|ation|payers?)?\b|appropriation|budget|revenue|debt limit|homestead exemption|tariff/i],
  ["safety", "Crime, courts and policing", /crim(e|es|inal)|police|law enforcement|sheriff|\bcourts?\b|judge|juvenile|prison|sentenc|offenses|traffick|fentanyl/i],
  ["guns", "Guns", /firearm|\bguns?\b|weapon(?!s? of mass)|ammunition|silencer|brady law|concealed/i],
  ["elections", "Elections and ethics", /\belections?\b|\bvot(er|ers|ing)\b|ballot|campaign|ethics|redistrict|lobby/i],
  ["energy", "Energy and environment", /energy|environment|climate|water|conservation|wildlife|\bcoal\b|\boil\b|natural gas|pipeline|emission|electric|pollut|clean air/i],
  ["jobs", "Jobs and business", /small business|employ(ee|er|ment)|\blabor\b|worker|wage|workforce|manufactur|apprentice|occupation|professions and businesses/i],
  ["immigration", "Immigration and border", /immigra|\bborder\b|asylum|\baliens?\b|\bvisas?\b|deport|sanctuary/i],
  ["military", "Military and veterans", /veteran|armed forces|military|national defense|servicemember|national guard|hostilities/i],
  ["housing", "Housing", /housing|homeless|landlord|tenant|mortgage|homeowner|homeownership|\brent(al|ers)?\b/i],
  ["transport", "Roads and transportation", /transportation|highway|motor vehicle|\broads?\b|transit\b|aviation|airport|railroad|bridge|driver/i],
  ["family", "Children and families", /child|famil(y|ies)|adoption|foster|parent|maternal|pregnan|abortion/i],
];
const issueNames = Object.fromEntries(issues.map(([k, n]) => [k, n]));
// Nominations are about a person, so words in the job title do not make them issue votes.
const issuesOf = (v) =>
  (v.issues ??=
    guide(v)[3] === "nominee" || /^PN/.test(v.docs[0][0]) || !canVote(v)
      ? []
      : issues.filter((x) => v.docs.length < 4 && v.docs.some((d) => x[2].test(d[1]))).map((x) => x[0]));
const issuePick = (id, value, fn) =>
  pick(id, "Issue", [["", "All issues"], ...issues.map(([k, n]) => [k, n])], value, fn);

// Georgia's budget bills start with one of two phrases. In Congress, leave out bills that only
// authorize appropriations or amend an earlier appropriations act, because they do not provide the money.
const isSpending = (v) =>
  isFinal(v) &&
  v.docs.some((d) =>
    v.b.startsWith("GA")
      ? /^(general|supplemental) appropriations/i.test(d[1])
      : !/^to amend/i.test(d[1]) && /appropriation/i.test(d[1].replace(/authoriz\w* (the )?appropriations?/gi, "")),
  );
// Final votes on one numbered measure, same chamber and session, where the member voted both ways.
function changedVotes(p) {
  const seen = new Map();
  for (const v of votesOf(p)) {
    const vote = castBy(p, v);
    const k = measureKey(v);
    if (!k || !binary(vote)) continue;
    seen.set(k, [...(seen.get(k) || []), v]);
  }
  return [...seen.values()].filter((a) => new Set(a.map((v) => castBy(p, v))).size > 1);
}
// Days with a recorded vote in their chamber while they served, and the days they took part.
function votingDays(p, vs) {
  const days = new Map();
  for (const v of vs) {
    const k = v.b + v.t.slice(0, 10);
    days.set(k, days.get(k) || ["Y", "N", "P", "J", "L"].includes(castBy(p, v)));
  }
  return [[...days.values()].filter(Boolean).length, days.size];
}
const jump = (k, label) =>
  `<button type="button" class="link" onclick="jumpTo('${k}')">${label}</button>`;

function scorecard(p, x) {
  const { vs, m, bills, own, laws, money, trades } = x,
    fed = p.b.startsWith("US"),
    governor = p.b === "Statewide" && p.d === "Governor",
    noVotes = p.b === "Local" ? "Local motions are separate from legislative participation." : "This office does not cast roll-call votes.",
    spend = vs.filter((v) => isSpending(v) && binary(castBy(p, v))),
    yes = spend.filter((v) => castBy(p, v) === "Y").length,
    changed = x.changed.length,
    mine = agreement(p),
    statewideReports = stateMoneyFor(p),
    top = money[0],
    giver = topGiver(p),
    papers = live.disclosures?.[p.id],
    lobby = live.lobbying?.[p.id],
    [here, days] = votingDays(p, vs);
  const none = (why, more = "") => ["Not available", why, more, true];
  const groups = [
    [
      "Voting",
      [
        ["Overall participation score", ...(m.score === null || !vs.length ? none(noVotes) : [`${m.score.toFixed(1)} <small>/ 100</small>`, `Voted yea or nay on ${num(m.cast)} of ${num(m.counted)} eligible votes. It measures activity, not quality.`, jump("votes", "See the votes")])],
        ["Voting attendance", ...(m.counted ? [`${num(here)} of ${num(days)} <small>days</small>`, `Voting days when they cast a vote or answered present. They missed ${plural(m.missed, "vote")}, plus ${num(m.excused)} excused. No daily attendance list is in our sources.`, m.missed || m.excused ? `<button type="button" class="link" onclick="setLens('missed');jumpTo('votes')">See missed votes</button>` : ""] : none(noVotes))],
        ["Voted both ways on one bill", ...(m.counted ? [num(changed), changed ? "Measures where they voted both yea and nay on final votes in one session. The text may have changed in between." : "No measure where they voted both ways on final votes in one session.", changed ? jump("changes", "See each one") : ""] : none(noVotes))],
      ],
    ],
    [
      "Lawmaking and spending",
      [
        governor && p.id !== "ga-governor"
          ? ["Bills signed and vetoed", ...none("Our bill records cover 2025–26 only.")]
          : governor
          ? ["Bills signed and vetoed", `${num(R.governor.signed)} <small>signed</small> ${num(R.governor.vetoes.length)} <small>vetoed</small>`, "Bills and resolutions from the 2025–26 regular session.", jump("bills", "See the vetoes")]
          : ["Bills introduced and passed", ...(own.length || bills.length
              ? [`${num(own.length)} <small>introduced</small> ${num(laws)} <small>became law</small>`, fed ? "As lead sponsor in Congress, January 2025 to November 25, 2026. Few bills become law on their own. Many are folded into larger ones." : `As lead sponsor, 2025–26 session. They also co-sponsored ${num(bills.length - own.length)}.`, jump("bills", "See the bills") + newBills(p)]
              : none(p.b === "Local" ? "Local ordinances by sponsor are not in our sources." : current(p) ? "This person sponsored no bills in our 2025–26 records." : "Our bill records cover 2025–26 only.", newBills(p)))],
        ["Government spending supported", ...(spend.length ? [`${num(yes)} of ${num(spend.length)}`, "Yea votes among their final votes on appropriations bills. Those bills fund many things at once.", `<button type="button" class="link" onclick="setLens('spending');jumpTo('votes')">See spending votes</button>`] : none(governor ? "Budgets are signed, not voted on. Line-item changes are not in our data." : noVotes))],
      ],
    ],
    [
      "Money and interests",
      [
        ["Major financial contributors", ...(top && +top[4] ? [`${Math.round((100 * top[6]) / top[4])}% <small>from individuals</small>`, `Of ${usdShort(top[4])} raised in the ${top[0]} cycle. The rest includes committees, transfers and loans. ${giver ? `Top committee: ${esc(giver[0])}, ${usd(giver[2])}.` : ""}`, giver ? jump("money", "See the top givers") : link(`https://www.fec.gov/data/candidate/${top[1]}/?cycle=${top[0]}`, "FEC report")] : statewideReports.length ? [plural(statewideReports.length,"state report"), "State filing totals are listed separately by committee and cycle.",jump("money","See the reports")] : [fed ? "Not available" : "Search official files", fed ? "No campaign report matched to this person by ID." : "Georgia keeps state and local donor reports in its own database.", jump("money", "Where to look"), fed])],
        ["Personal financial disclosures", ...(papers ? [plural(papers.length, "filing"), `With the House Clerk since 2017.${trades.length ? ` We also list ${plural(trades.length, "stock trade")}.` : ""}`, jump("money", "Read the filings")] : trades.length ? [plural(trades.length, "stock trade"), "Reported transactions only. Full yearly disclosures are in the official database.", jump("money", "See trades and filings")] : ["Search official files", fed ? "No stock trades in our source, which covers only five members." : "Georgia publishes these in its own database.", jump("money", "Where to look")])],
        ["Conflicts of interest", "Not rated", p.c.length ? `We list ${plural(p.c.length, "committee")}${trades.length ? " beside their reported trades" : ""} so you can check for overlap. Overlap alone proves nothing.` : "Compare filings yourself. We don’t accuse anyone.", jump("money", "What to check")],
        lobby
          ? ["Lobbying connections", `${usd(lobby.total)} <small>reported</small>`, `Gifts and event costs that ${plural(lobby.groups, "lobbying group")} reported in their honor, ${lobby.years.join(" and ")}. A gift is not proof of influence.`, jump("money", "See the groups")]
          : ["Lobbying connections", "Search official files", "Lobbying reports name clients and issues, but our source has no data tying them to one official.", jump("money", "Where to look")],
        ["Ethics and legal matters", ...(matterRow(p) || none("We have not published any for this official. That does not mean there are none."))],
      ],
    ],
    [
      "Promises and public input",
      [
        ["Campaign promises kept or broken", ...(promiseRow(p) || (statements[p.id] ? ["1 office claim", "Not independently checked, so it is not counted as kept.", jump("background", "Read the claim")] : none("Each promise needs a dated quote and reviewed evidence. We have not published any for this official yet.")))],
        ["Agreement with your votes", ...(mine[1] ? [`${num(mine[0])} of ${num(mine[1])}`, "Votes where you both chose yea or nay. Kept on this device.", jump("patterns", "See patterns")] : [vs.length ? "Up to you" : "Not available", vs.length ? "Open any vote and pick yea or nay to start comparing." : noVotes, vs.length ? jump("votes", "Pick a vote") : "", !vs.length])],
        ...voiceRows(p),
        ["Public polls", ...(pollRow(p) || none("We have not published a poll about this official. Few polls ask about legislators or local officials."))],
      ],
    ],
  ];
  return `<p class="lead">The same rows for every official. We say so when a record is missing. That never counts for or against anyone.</p>${groups
    .map(
      ([name, rows]) =>
        `<h3>${name}</h3><dl class="score">${rows.map(([label, value, detail, more, off]) => `<div class="${off ? "off" : ""}"><dt>${label}</dt><dd><b>${value}</b><span>${detail} ${more || ""}</span></dd></div>`).join("")}</dl>`,
    )
    .join("")}<div class="links">${pageLink("sources", "How each row is counted")}${pageLink("fix", "Report a correction")}</div>`;
}

// How the official voted on each issue. Final votes only.
function issueRows(p, vs) {
  const rows = issues
    .map(([k, label]) => {
      const a = vs.filter((v) => isFinal(v) && binary(castBy(p, v)) && issuesOf(v).includes(k)),
        yea = a.filter((v) => castBy(p, v) === "Y").length;
      return [k, label, a.length, yea];
    })
    .filter((x) => x[2]);
  return rows.length
    ? `<h3>Final votes by issue</h3>${rows.map(([k, label, n, yea]) => `<button type="button" class="barrow issue" onclick="setIssue('${k}')"><b>${label}</b><span class="stack thin" aria-hidden="true"><i class="Y" style="flex:${yea}"></i><i class="N" style="flex:${n - yea}"></i></span><small>${num(yea)} yea, ${num(n - yea)} nay</small></button>`).join("")}<p class="muted">Select an issue to read the votes. Issues come from words in official titles, so some votes are missed. A yea does not mean support for an issue, because bills on one topic can pull in opposite directions.</p>`
    : "";
}
function setIssue(k) {
  $("vi").value = k;
  setLens("final");
  jumpTo("votes");
}
// Facts placed side by side. No matching of trades to committees, because that would imply a finding.
function conflicts(p, trades) {
  const tally = new Map();
  for (const t of trades) {
    const k = t[3] || t[2] || "Unnamed asset";
    tally.set(k, (tally.get(k) || 0) + 1);
  }
  const most = [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8);
  return `<h3>Conflicts of interest: what to check</h3><p>Ask whether their committees oversee companies they trade in, or groups that fund them. Overlap is legal in many cases and is not proof of wrongdoing, so we don’t rate it.</p><div class="two"><div><h4>Committees</h4>${p.c.length ? `<ul class="list">${p.c.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : `<p class="muted">None listed in our sources.</p>`}</div><div><h4>Most often traded</h4>${most.length ? `<ul class="list">${most.map(([k, n]) => `<li>${esc(k)} <small>${plural(n, "trade")}</small></li>`).join("")}</ul>` : `<p class="muted">No trades in our sources.</p>`}</div></div>`;
}

/* Bills */
const billInfo = (id) => R.bills[id] || ["", "", "", "", ""];
const aiNote = `<small class="muted">Plain-English summary written by AI from the official title and abstract. It may miss details. The official text decides.</small>`;
function explain(id) {
  const [, , , abstract, plain] = billInfo(id);
  return (
    (plain ? `<p>${esc(plain)}</p>${aiNote}` : "") +
    (abstract ? (plain ? `<details class="inline"><summary>Official summary</summary><p>${esc(abstract)}</p></details>` : `<p><b>Official summary.</b> ${esc(abstract)}</p>`) : "")
  );
}
const congressRow = ([when, id, title, action, acted, url, law]) =>
  row(day(when), `${id}: ${title}`, `${law ? tag("Became law") + " " : ""}Latest action ${day(acted)}: ${esc(action)}`, link(url, "Congress.gov"));
const vetoRow = ([when, id, title, why, url]) =>
  row(
    day(when),
    `${id}: ${title}`,
    `${tag("Vetoed")}${why ? `<details class="inline"><summary>The governor’s reason</summary><p>${esc(why)}</p></details>` : ""}`,
    link(url, "Veto messages") + pageLink("votes", "Floor votes", { q: id, b: "GA chambers", y: "2025–26" }),
  );

/* Election reminder. The file is made in the browser and nothing is sent. */
// Georgia holds regular city elections on the Tuesday after the first Monday in November of odd years.
const nextElection = "2027-11-02";
const reminderBox = () =>
  `<div class="note"><b>Set an election reminder.</b> Regular city elections are next due ${day(nextElection)}. Special elections can come sooner, so confirm dates for your address on ${link("https://mvp.sos.ga.gov/", "My Voter Page")}.<div class="filters"><label class="field"><span>Remind me on</span><input type="date" id="remdate" value="2027-09-20"></label></div>${btn("Add to calendar", "reminder()")}<div class="muted">Downloads a calendar file. The suggested date leaves time to register.</div></div>`;
function reminder() {
  const at = val("remdate").replaceAll("-", "");
  if (!at) return toast("Pick a date first.");
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  download(
    "Georgia-election-reminder.ics",
    ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Georgia Record//EN", "BEGIN:VEVENT", `UID:${stamp}@georgia-record`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${at}`, "SUMMARY:" + tr("Check my Georgia voter registration and election dates"), "URL:https://mvp.sos.ga.gov/", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n"),
    "text/calendar",
  );
}

// Public log of data corrections. Add the newest first.
const corrections = [
  ["2026-12-28", "Local records", "Changing places used to leave the Hogansville budget and council below other places. The selected Census area now controls every local section."],
  ["2026-12-27", "Public Service Commission District 5", "The commission lists an interim appointment in 2026. The directory now shows both periods of service and keeps the previous commissioner’s record separate."],
  ["2026-12-27", "Votes to take a bill off the local calendar", "Votes on removing a measure from a calendar, or on adopting a substitute text, were counted as final votes on the bill. They now count as steps, which lowers some “voted both ways” and key vote counts."],
  ["2026-12-27", "Votes by David Scott and Marjorie Taylor Greene in 2025–26", "They were left out of party comparisons because the source roster omitted them. They now count, which changed some U.S. House percentages slightly.", ["S001157", "G000596"]],
  ["2026-12-27", "Georgia House District 113", "The suspended representative was missing from ZIP code results. They now appear, marked as suspended."],
  ["2026-12-27", "Campaign totals", "Some totals added two records for one person, which could count transfers twice. Records are now listed separately."],
  ["2026-12-27", "Status of Georgia bills", "Bills that died when the 2025–26 session ended were shown as in committee or passed. They now show where they stopped."],
];
