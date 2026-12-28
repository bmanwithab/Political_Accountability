/* One dashboard per official. Every official gets the same sections in the same order. */
const cacheMetrics = new Map(),
  cacheTypical = new Map();
// Votes are indexed by member at startup, newest first.
function votesOf(p) {
  const own = p.votes || [],
    prior = P[earlierRecord[p.id]]?.votes || [];
  return prior.length ? [...own, ...prior].sort((a, b) => b.t.localeCompare(a.t)) : own;
}
// Counts recorded votes only. See AGENTS.md before changing any formula here.
function dashboardMetrics(p, rows) {
  const m = { counted: 0, cast: 0, across: 0, common: 0, own: 0, loyal: 0, excused: 0, missed: 0 };
  for (const v of rows) {
    const vote = castBy(p, v);
    if (vote === "E") m.excused++;
    if (!canVote(v) || !["Y", "N", "X", "P"].includes(vote)) continue;
    m.counted++;
    if (vote === "X") m.missed++;
    if (!binary(vote)) continue;
    m.cast++;
    const x = rowOf(v),
      party = rosterParty(P[v.v[p.id] ? p.id : earlierRecord[p.id]], v),
      side = vote === "Y" ? 1 : -1;
    if (party === "Other") continue;
    const [mine, theirs] = party === "D" ? [x.ds, x.rs] : [x.rs, x.ds];
    if (theirs) {
      m.across++;
      if (theirs === side) m.common++;
    }
    if (mine) {
      m.own++;
      if (mine === side) m.loyal++;
    }
  }
  m.score = m.counted ? Math.round((1000 * m.cast) / m.counted) / 10 : null;
  return m;
}
function metrics(p) {
  if (!cacheMetrics.has(p.id))
    cacheMetrics.set(p.id, dashboardMetrics(p, votesOf(p)));
  return cacheMetrics.get(p.id);
}
// Median among current members of the same chamber with at least 100 eligible votes.
function typical(ch) {
  if (!cacheTypical.has(ch)) {
    const a = all
      .filter((p) => p.b === ch && current(p))
      .map(metrics)
      .filter((m) => m.counted >= 100);
    const median = (list) => {
      list.sort((x, y) => x - y);
      const h = list.length >> 1;
      return list.length < 5
        ? null
        : list.length % 2
          ? list[h]
          : (list[h - 1] + list[h]) / 2;
    };
    cacheTypical.set(ch, {
      cast: median(a.map((m) => (100 * m.cast) / m.counted)),
      common: median(
        a.filter((m) => m.across).map((m) => (100 * m.common) / m.across),
      ),
    });
  }
  return cacheTypical.get(ch);
}
function agreement(p) {
  let same = 0,
    n = 0;
  for (const id in choice) {
    const v = V[id],
      vote = v && castBy(p, v);
    if (!v || !canVote(v) || !binary(vote)) continue;
    n++;
    if (vote === choice[id]) same++;
  }
  return [same, n];
}
function contestsFor(p) {
  if (!current(p) || p.b === "Local") return [];
  const statewide = {
    "Labor Commissioner": "Commissioner of Labor",
    "Insurance Commissioner": "Commissioner of Insurance",
  };
  const psc = /Public Service Commission - District (\d)/.exec(p.d);
  const office =
    p.b === "Statewide"
      ? psc
        ? "PSC - District " + psc[1]
        : statewide[p.d] || p.d
      : {
          "GA House": "Georgia House of Representatives",
          "GA Senate": "Georgia State Senate",
          "US House": "U.S. House",
          "US Senate": p.id === "O000174" ? "US Senate" : "",
        }[p.b];
  return D.elections.filter(
    (e) => !recordedRace(e) && e[1] === office && (p.b === "Statewide" || String(e[2] ?? "") === p.d),
  );
}
const fact = (label, value, detail, typicalText = "") =>
  `<div class="fact"><span>${label}</span><strong>${value}</strong><small>${detail}</small>${typicalText ? `<small class="typical">${typicalText}</small>` : ""}</div>`;
const lens = {
  key: ["Key votes", (p, v) => isKey(v)],
  final: ["All final votes", (p, v) => isFinal(v)],
  own: [
    "Split from own party",
    (p, v) => partyGap(p, v, true),
  ],
  other: [
    "Sided with other party",
    (p, v) => partyGap(p, v, false),
  ],
  missed: ["Did not vote", (p, v) => ["X", "P", "E"].includes(castBy(p, v))],
  spending: ["Spending bills", (p, v) => isSpending(v)],
  all: ["Every vote", () => true],
};
// Own: voted against most of their party. Other: joined the other party when the parties split.
function partyGap(p, v, own) {
  const vote = castBy(p, v);
  if (!binary(vote) || !canVote(v)) return false;
  const x = rowOf(v),
    party = rosterParty(P[v.v[p.id] ? p.id : earlierRecord[p.id]], v),
    side = vote === "Y" ? 1 : -1;
  if (party === "Other") return false;
  const [mine, theirs] = party === "D" ? [x.ds, x.rs] : [x.rs, x.ds];
  return own ? mine === -side : theirs === side && mine === -side;
}
function dashboard(p) {
  if (!p)
    return `<div class="wrap page"><h1>We couldn’t find that official</h1><p>The link may be out of date. Search by name or ZIP code.</p><form class="finder" role="search"></form></div>`;
  const id = p.id,
    prior = P[earlierRecord[id]],
    later = P[Object.keys(earlierRecord).find((k) => earlierRecord[k] === id)],
    vs = votesOf(p),
    m = metrics(p),
    fed = p.b.startsWith("US"),
    local = p.b === "Local",
    bills = D.bills.filter((x) => x[5].includes(id)),
    congress = R.congress[id],
    own = fed ? congress?.own || [] : bills.filter((b) => isBill(b) && billInfo(b[0])[2] === id),
    laws = own.filter((b) => (fed ? b[6] : billStage(b) === billStages[0])).length,
    changed = changedVotes(p),
    money = D.money.filter((x) => x[8] === id).sort((a, b) => b[0] - a[0] || b[4] - a[4]),
    trades = D.trades.filter((x) => x[1] === id),
    reports = stateMoneyFor(p),
    races = contestsFor(p),
    orders = p.b === "Statewide" && p.d === "Governor" ? D.orders.filter((o) => words(o[1]).includes(words(lastName(p)))) : [],
    meetings = local ? D.meet.filter((x) => x[1] === placeOf(p) || "City of " + placeOf(p) === x[1]).sort((a, b) => b[0].localeCompare(a[0])) : [],
    norms = vs.length && officeOrder.indexOf(p.b) < 4 ? typical(p.b) : {},
    saved = stars.includes(id);
  const chamber = offices[p.b],
    asOf = vs.length && p.b === "Statewide" ? ` as a member of the ${offices[(prior || p).h.at(-1)[1]]}` : "";

  const facts = [];
  if (vs.length) {
    facts.push(
      fact(
        "Overall participation score",
        m.score === null ? "N/A" : `${m.score.toFixed(1)}<i> / 100</i>`,
        m.counted
          ? `Voted on ${num(m.cast)} of ${num(m.counted)} eligible votes${asOf}`
          : "No eligible votes",
        m.counted && norms.cast != null && current(p)
          ? `Typical ${chamber} member: ${norms.cast.toFixed(1)}`
          : m.counted && m.counted < 100
            ? "Small number of votes"
            : "",
      ),
      fact(
        "Voted with most of the other party",
        ratio(m.common, m.across),
        m.across
          ? `${num(m.common)} of ${num(m.across)} votes`
          : fed && p.b === "US Senate"
            ? "Georgia’s senators have shared a party, so there is no one to compare"
            : "No comparison available",
        m.across && norms.common != null && current(p)
          ? `Typical ${chamber} member: ${norms.common.toFixed(1)}%`
          : "",
      ),
    );
  }
  if (own.length || bills.length)
    facts.push(
      fact(
        "Bills introduced, 2025–26",
        num(own.length),
        `As lead sponsor. ${num(laws)} became law.`,
      ),
    );
  if (id === "ga-governor")
    facts.push(
      fact("Bills signed, 2025–26", num(R.governor.signed), "Includes some resolutions"),
      fact("Bills vetoed, 2025–26", num(R.governor.vetoes.length), "Each with the governor’s reason"),
    );
  if (orders.length)
    facts.push(
      fact("Executive orders", num(orders.length), `${orders.at(-1)[0].slice(0, 4)} to ${orders[0][0].slice(0, 4)}`),
      fact("Orders in " + orders[0][0].slice(0, 4), num(orders.filter((o) => o[0].startsWith(orders[0][0].slice(0, 4))).length), `Through ${day(orders[0][0])}`),
    );
  if (money.length)
    facts.push(
      fact(
        `Campaign money raised, ${money[0][0]}`,
        usdShort(money[0][4]),
        money.filter((x) => x[0] === money[0][0]).length > 1
          ? "Largest of several campaign records"
          : `${usdShort(money[0][5])} spent, reports through ${fecDay(money[0][7])}`,
      ),
    );
  else if (reports.length) facts.push(fact("Georgia campaign reports",num(reports.length), "See amounts by committee below."));
  else if (p.c.length && facts.length < 4)
    facts.push(fact("Committees", num(p.c.length), esc(p.c.slice(0, 2).join(", ")) + (p.c.length > 2 ? " and more" : "")));
  if (local) {
    const c = censusFor(p);
    if (c) facts.push(fact("People represented", num(c[2][0]), `Residents of ${esc(c[1])}, 2020–24 estimate${/District|Post|Council \d/.test(p.d) ? ". One district covers only part." : ""}`));
    facts.push(fact("Meeting records", num(meetings.length), `Agendas and minutes from ${esc(placeOf(p))} that mention tracked topics`));
  }

  const parts = [];
  const add = (key, title, html) => parts.push([key, title, html]);
  add("score", "Scorecard", scorecard(p, { vs, m, bills: fed ? [] : bills.filter(isBill), own, laws, money, trades, changed }));
  if (vs.length) {
    const first = vs.some(isKey) ? "key" : vs.some(isFinal) && !vs.every(isFinal) ? "final" : "all";
    state.lens = first;
    add(
      "votes",
      "How they voted",
      `${asOf ? note(`These votes were cast${asOf}. This office does not vote in the legislature.`) : ""}<div class="chips" id="lenses">${Object.entries(lens)
        .map(([k, [label, f]]) => [k, label, vs.filter((v) => f(p, v)).length])
        .filter((x) => x[2] && !(x[0] === "final" && x[2] === vs.length))
        .map(([k, label, n]) => btn(`${label} (${num(n)})`, `setLens('${k}')`, k === first ? "active" : "", `data-k="${k}"`))
        .join("")}</div>
 <div class="filters"><label class="field grow"><span>Search their votes</span><input id="vq" type="search" placeholder="Topic or bill number" oninput="drawVotes(6)"></label>${pick("vy", "Year", [["", "All years"], ...years.filter((y) => vs.some((v) => v.t.startsWith(y)))], "", "drawVotes(6)")}${issuePick("vi", "", "drawVotes(6)")}</div><p id="lensnote" class="muted" role="status"></p><div id="theirvotes"></div>${cite([...new Set(vs.map((v) => (v.b.startsWith("GA") ? "Georgia General Assembly via VoteGA" : +v.k > 118 ? "House Clerk and U.S. Senate via VoteGA" : "UCLA Voteview")))].join(". "))}`,
    );
    const mine = agreement(p),
      rows = vs.filter(canVote).map(rowOf);
    const partners = (mode, label) => {
      const a = votingPartners(p, rows, mode).slice(0, 5);
      return a.length ? `<div><h3>${label}</h3>${a.map((t) => partnerRow(t)).join("")}</div>` : "";
    };
    add(
      "patterns",
      "Voting patterns",
      `${issueRows(p, vs)}<h3>Votes by year</h3>${legend([["Y", "Yea"], ["N", "Nay"], ["O", "Did not vote, present or excused"]])}${years
        .slice()
        .reverse()
        .map((y) => {
          const a = vs.filter((v) => v.t.startsWith(y) && canVote(v)),
            yea = a.filter((v) => castBy(p, v) === "Y").length,
            nay = a.filter((v) => castBy(p, v) === "N").length;
          return a.length
            ? `<a class="yearrow" href="#votes?${new URLSearchParams({ y, id })}"><b>${y}</b><span class="stack thin" role="img" aria-label="${yea} yea, ${nay} nay, ${a.length - yea - nay} other"><i class="Y" style="flex:${yea}"></i><i class="N" style="flex:${nay}"></i><i class="O" style="flex:${a.length - yea - nay}"></i></span><small>${num(yea)} yea, ${num(nay)} nay, ${num(a.length - yea - nay)} other</small></a>`
            : "";
        })
        .join("")}
 <p class="muted">Votes held differ by year, and not voting is not the same as being absent. ${m.own ? `They voted with most of their own party on ${ratio(m.loyal, m.own)} of ${num(m.own)} votes.` : ""}</p>
 <div class="two">${partners("same", "Votes most like them, same party")}${partners("across", "Votes most like them, other party")}</div>
 ${mine[1] ? `<p><b>Compared with you:</b> the same choice on ${mine[0]} of ${plural(mine[1], "vote")} you picked.</p>` : `<p class="muted">Open any vote and choose yea or nay to see how often you match. Your choices stay on this device.</p>`}`,
    );
  }
  if (vs.length || statementChanges(p).length) add("changes", "Position changes", changesSection(p));
  if (voice.open && canRate(p)) add("voice", "What constituents say", voiceSection(p));
  if (bills.length) {
    state.bills = bills.slice().sort((a, b) => b[3].localeCompare(a[3]));
    const count = (s) => bills.filter((b) => isBill(b) && billStage(b) === s).length;
    add(
      "bills",
      "Bills",
      `<p class="lead">Georgia’s 2025–26 regular session. The lead sponsor introduced the bill. Others signed on.</p><div class="chips" id="billset">${[
        ["own", "Lead sponsor", own.length],
        ["bill", "All bills signed on to", bills.filter(isBill).length],
        ...billStages.slice(0, 3).map((s) => [s, s, count(s)]),
        ["res", "Resolutions", bills.filter((b) => !isBill(b)).length],
      ]
        .filter((x) => x[2])
        .map(([k, l, n], i) => btn(`${l} (${num(n)})`, `drawBills('${k}',5)`, i ? "" : "active", `data-k="${k}"`))
        .join("")}</div><div id="theirbills" class="rows"></div>${cite("Georgia General Assembly via VoteGA")}`,
    );
  }
  if (congress) {
    const law = own.filter((b) => b[6]);
    add(
      "bills",
      "Bills",
      `<p class="lead">Introduced in Congress as lead sponsor, January 2025 to November 25, 2026. They also co-sponsored ${plural(congress.co, "bill or resolution", "bills and resolutions")}, ${num(congress.colaw)} of which became law.</p>${law.length ? `<h3>Became law</h3><div class="rows">${law.map(congressRow).join("")}</div>` : `<p>None they introduced became law in their own right in this period. A bill’s contents can still become law inside a larger one.</p>`}<h3>Latest introduced</h3><div class="rows">${own.slice(0, 5).map(congressRow).join("")}</div>${own.length > 5 ? `<details><summary>Earlier bills (${own.length - 5})</summary><div class="rows">${own.slice(5).map(congressRow).join("")}</div></details>` : ""}${cite("Congress.gov via VoteGA")}`,
    );
  }
  if (id === "ga-governor")
    add(
      "bills",
      "Bills signed and vetoed",
      `<p class="lead">${num(R.governor.signed)} bills and resolutions signed and ${num(R.governor.vetoes.length)} vetoed from the 2025–26 regular session.</p><h3>Vetoed</h3><div class="rows">${R.governor.vetoes.slice(0, 5).map(vetoRow).join("")}</div><details><summary>More vetoes (${R.governor.vetoes.length - 5})</summary><div class="rows">${R.governor.vetoes.slice(5).map(vetoRow).join("")}</div></details>${pageLink("bills", "All signed bills", { s: billStages[0] }, "more")}${cite("Governor’s office and Georgia General Assembly via VoteGA")}`,
    );
  if (orders.length)
    add(
      "orders",
      "Executive orders",
      `<p class="lead">Orders in our archive, by type.</p>${bars(
        Object.entries(orders.reduce((o, x) => ((o[x[4]] = (o[x[4]] || 0) + 1), o), {}))
          .sort((a, b) => b[1] - a[1])
          .map(([k, n]) => [k, n, num(n)]),
        orders.length,
      )}<h3>Latest</h3><div class="rows">${orders.slice(0, 5).map(orderRow).join("")}</div>${pageLink("orders", "Search all orders", {}, "more")}${cite("Governor’s office via VoteGA")}`,
    );
  if (local)
    add(
      "local",
      "Local records",
      `${placeOf(p) === "Hogansville" ? `<h3>Selected council decisions</h3><div class="rows">${councilDecisions.slice(0, 5).map(councilRow).join("")}</div>${pageLink("community", "All council decisions and the city budget", {place:"16000US1339244"}, "more")}` : ""}
 ${censusFor(p) ? pageLink("community","Local budget and decisions",{place:censusFor(p)[0]},"more") : ""}
 <h3>Meetings that mention tracked topics</h3>${meetings.length ? `<p class="muted">Data centers, license plate readers, land use and local taxes. These are the whole body’s meetings, not this person’s votes.</p><div class="rows">${meetings.slice(0, 5).map(meetRow).join("")}</div>${pageLink("local", `All ${num(meetings.length)} records`, censusFor(p) ? {place:censusFor(p)[0]} : {q:placeOf(p)}, "more")}` : note("No meetings from this place are indexed yet.")}`,
    );
  add(
    "money",
    "Money",
    `<h3>Campaign money</h3>${reports.length ? stateCaveat()+reports.map(f=>stateLine(f,true)).join("")+cite("Georgia Ethics Commission via VoteGA") : ""}${
      money.length
        ? `<p>Totals reported to the FEC, then the committees behind them. Names of individual donors are in the FEC report.</p><div class="rows">${money.slice(0, 3).map(moneyRow).join("")}</div>${money.length > 3 ? `<details><summary>Earlier cycles (${money.length - 3})</summary><div class="rows">${money.slice(3).map(moneyRow).join("")}</div></details>` : ""}${new Set(money.map((x) => x[0])).size < money.length ? `<p class="muted">Campaign records in the same cycle are shown separately because money moved between them would be counted twice.</p>` : ""}${givers(p)}${cite("Federal Election Commission")}`
        : reports.length ? "" : fed
          ? `<p>We couldn’t match this person to a federal campaign record by ID, so we don’t show totals.</p><div class="links">${pageLink("money", "Search candidates named " + lastName(p), { q: lastName(p) })}</div>`
          : `<p>No Georgia campaign report matched to this official in the selected filings.</p>${pageLink("statefinance","Search Georgia campaign reports",{q:lastName(p)})}`
    }
 ${
   fed
     ? `<h3>Stock trades</h3>${
         trades.length
           ? `<p>${plural(trades.length, "reported transaction")}, ${num(trades.filter((t) => t[4] === "Purchase").length)} of them purchases. Trades may belong to a spouse or child. A report alone is not evidence of misconduct.</p><div class="rows">${trades.slice(0, 5).map(tradeRow).join("")}</div>${pageLink("trades", `All ${num(trades.length)} transactions`, { id }, "more")}${cite("Congressional filings collected by Kadoa, via VoteGA")}`
           : `<p>${id === "M001218" ? "Our source could not retrieve this member’s reports." : "None in our source, which covers only five Georgia members."} That does not mean there were no trades.</p>`
       }`
     : ""
 }
 ${conflicts(p, trades)}
 <h3>Disclosures and lobbying</h3><p>Full records are in the official databases. Search by name.</p><div class="links">${fed ? portals.federal() : portals.state()}</div>${filings(p)}${lobbyists(p)}`,
  );
  add("moneyvotes", "Donor industries and votes", moneyVotes(p));
  if (races.length)
    add(
      "election",
      "2026 election for this seat",
      `<p class="lead">Who won this seat in November and December 2026, for terms that begin in January 2027.</p><div class="contests">${races.slice().reverse().map(contest).join("")}</div>${cite("Georgia Secretary of State via VoteGA")}`,
    );
  const found = findingsSection(p);
  if (found) add("findings", "Promises and findings", found);
  add("background", "Background and contact", background(p, prior, later, vs));

  return `<section class="banner"><div class="wrap"><div class="crumb">${pageLink("people", "All officials", {}, "")}</div><div class="identity">${photo(p, true)}<div><h1>${esc(p.n)}</h1><p class="office">${esc(seat(p))}</p><p>${partyBadge(p.p)}${status(p) ? ` · ${esc(status(p))}` : ""}</p></div></div>
 <div class="tools">${btn(saved ? "Saved" : "Save", `toggle('${id}','star')`, saved ? "active" : "", `aria-pressed="${saved}"`)}${pageLink("compare", "Compare", { id: primaryId(id) }, "button")}${pageLink("check", "Check a claim", { id }, "button")}${alertsLink(p)}${btn("Share", "share(this)")}${pageLink("report", "Report card", { id }, "button")}${p.u ? link(p.u, "Official website") : ""}</div></div></section>
 ${later ? `<div class="wrap">${note(`Now ${esc(seat(later))}. ${pageLink("official", "Open the current dashboard", { id: later.id })}`)}</div>` : ""}
 ${p.next ? `<div class="wrap">${note(`${profile(p.next)} now holds this office. ${pageLink("official", "Open the current dashboard", { id: p.next })}`)}</div>` : ""}
 ${p.s === "Suspended" ? `<div class="wrap">${note("Our source lists this official as suspended from office. Check the official website for their current status.")}</div>` : ""}
 <div class="wrap"><section class="glance" aria-label="At a glance">${facts.length ? `<div class="factsheet">${facts.slice(0, 4).join("")}</div>` : note("This snapshot has no votes, bills or campaign totals for this office. The links below lead to the official records.")}
 ${vs.length ? `<details><summary>How these numbers work</summary><p><b>Overall participation score</b> is yea and nay votes divided by all eligible votes (yea, nay, present and not voting), out of 100. Excused, missing, paired and announced votes and speaker elections are left out${m.excused ? `, including ${plural(m.excused, "excused vote")} here` : ""}. It measures voting activity only. We don’t blend in promises, money or issues, because any weighting would favor someone’s politics.</p><p><b>Voted with most of the other party</b> counts votes that matched the majority of the other party’s voting Georgia members in the same chamber. Many votes are routine and draw broad support from everyone.</p><p><b>Typical member</b> is the median among current members of the chamber with at least 100 eligible votes. Members served for different periods.</p>${pageLink("sources", "Sources and limits")}</details>` : ""}${p.terms && !vs.length ? `<details class="tenure"><summary>Statewide service</summary>${termList(p)}</details>` : ""}${profileCoverage(p,vs,money,trades,orders)}${related(p)}</section></div>
 <div class="wrap dash"><nav class="side" aria-label="On this page">${parts.map(([k, t], i) => `<button type="button" onclick="jumpTo('${k}')" data-k="${k}" ${i ? "" : 'aria-current="true"'}>${t}</button>`).join("")}</nav><div class="sections">${parts.map(([k, t, html]) => `<section id="s-${k}" data-k="${k}"><h2 tabindex="-1">${t}</h2>${html}</section>`).join("")}</div></div>`;
}
const lastName = (p) =>
  p.n
    .replace(/,? (Jr\.?|Sr\.?|I{2,3}|IV)$/, "")
    .split(" ")
    .at(-1);
function background(p, prior, later, vs) {
  const cards = [
    ...p.h.map((h) => [p, h]),
    ...(prior ? prior.h.map((h) => [prior, h]) : []),
  ]
    .sort((a, b) => parseInt(b[1][0]) - parseInt(a[1][0]))
    .map(([who, [period, chamber, district, party, carried]]) => {
      const start = parseInt(period),
        fed = chamber.startsWith("US"),
        n = vs.filter((v) => v.b === chamber && sessionStart(v) === start && v.v[who.id]).length;
      return `<div class="term"><b>${start}–${start + 1}</b><span>${esc(offices[chamber])}${district ? ", District " + esc(district) : ""}<small>${partyBadge(party)} · ${n ? plural(n, "roll call") : "No roll calls linked"} · ${carried ? "Missing from the source’s roster. Seat and party carried over from the previous session." : esc(fed ? (start === 2025 ? "Congress.gov via VoteGA" : "UCLA Voteview") : "Georgia General Assembly via VoteGA")}</small></span></div>`;
    })
    .join("");
  const historicalResults = resultsFor(p).filter(recordedRace);
  const credit = (D.pics[p.id] && p.credit ? p.credit : "")
    .replace(/<[^>]*>/g, "")
    .trim();
  const [phone, address, email] = R.contact[p.id] || [];
  return `<h3>Contact</h3>${phone || address || email ? `<p>${[phone && `<a href="tel:${esc(phone.replace(/[^\d+]/g, ""))}">${esc(phone)}</a>`, email && `<a href="mailto:${esc(email)}">${esc(email)}</a>`, esc(address)].filter(Boolean).join("<br>")}</p>` : `<p>${p.u ? "Use the official website below." : "No contact details in our sources."}</p>`}
 ${p.formal ? `<p>Listed in official records as ${esc(p.formal)}.</p>` : ""}${p.c.length ? `<h3>Committees</h3><ul class="plain">${p.c.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}
 ${p.terms ? `<h3>Statewide service</h3><p class="muted">Years within 2017–2026, including partial terms.</p>${termList(p)}` : ""}
 ${commissionerRecords(p)}
 ${historicalResults.length ? `<h3>Past election results</h3>${historicalResults.map((x) => electionLine(p,x)).join("")}` : ""}
 ${cards ? `<h3>Offices held since 2017</h3><p class="muted">One entry per legislative session. Service may cover only part of it.</p>${cards}` : ""}
 ${statements[p.id] ? `<h3>Statements on promises</h3><p class="muted">The office’s own claim. It has not been independently checked.</p><div class="rows">${statements[p.id]}</div>` : ""}
 <h3>Sources</h3><div class="links">${link(p.u, "Official website")}${link(p.legislativeURL,"Legislative record")}${p.h.length ? link(p.h[0][1].startsWith("GA") ? "https://www.legis.ga.gov/" : "https://voteview.com/", "Legislative roster") : ""}${p.b.startsWith("US") ? link("https://bioguide.congress.gov/search/bio/" + p.id, "Congressional biography") : ""}${pageLink("sources", "How we count")}${pageLink("fix", "Report a correction")}</div>${credit ? `<p class="muted">Photo: ${esc(credit)}</p>` : ""}`;
}
function startDashboard() {
  const p = P[scope];
  if ($("theirvotes")) drawVotes(6);
  if ($("changeset")) drawChanges($("changeset").firstElementChild.dataset.k, 3);
  if ($("billset")) drawBills($("billset").firstElementChild.dataset.k, 5);
  const seen = new IntersectionObserver(
    (list) => {
      const top = list.filter((e) => e.isIntersecting)[0];
      if (top) markSection(top.target.dataset.k);
    },
    { rootMargin: "-20% 0px -70% 0px" },
  );
  document.querySelectorAll(".sections > section").forEach((s) => seen.observe(s));
}
function markSection(k) {
  const side = document.querySelector(".side");
  if (!side) return;
  for (const b of side.children) {
    if (b.dataset.k === k) {
      b.setAttribute("aria-current", "true");
      if (side.scrollWidth > side.clientWidth)
        side.scrollTo({ left: b.offsetLeft - 16 });
    } else b.removeAttribute("aria-current");
  }
}
function jumpTo(k) {
  const s = $("s-" + k);
  s.scrollIntoView();
  s.querySelector("h2").focus({ preventScroll: true });
  markSection(k);
}
function setLens(k) {
  state.lens = k;
  drawVotes(6);
}
const lensNotes = {
  key: "Final votes on bills and resolutions decided 60 to 40 or closer, newest first. The same rule applies to everyone.",
  final: "Votes that decided a bill or resolution in this chamber.",
  own: "Votes where they went against most of their own party’s voting Georgia members.",
  other: "Votes where most of each party took opposite sides and they joined the other one.",
  spending: "Final votes on appropriations bills, which set aside public money for many purposes at once.",
  missed: "Recorded as not voting, present or excused. The records don’t say why.",
  all: "Every recorded roll call, including procedural steps.",
};
function drawVotes(n) {
  const p = P[scope],
    inYear = votesOf(p).filter((v) => v.t.startsWith(val("vy")) && (!val("vi") || issuesOf(v).includes(val("vi")))),
    a = searchVotes(
      inYear.filter((v) => lens[state.lens][1](p, v)),
      val("vq"),
    );
  const elsewhere = a.length ? 0 : searchVotes(inYear, val("vq")).length;
  document
    .querySelectorAll("#lenses button")
    .forEach((b) => b.classList.toggle("active", b.dataset.k === state.lens));
  $("lensnote").textContent = `${lensNotes[state.lens]} ${plural(a.length, "vote")} shown by these filters.`;
  $("theirvotes").innerHTML = a.length
    ? `<div class="votes">${a.slice(0, n).map((v) => voteRow(v, p)).join("")}</div>${a.length > n ? btn(`Show more (${num(a.length - n)} left)`, `drawVotes(${n + 20})`, "wide") : ""}`
    : elsewhere
      ? note(`None in this group. ${btn(`Show ${plural(elsewhere, "match", "matches")} in every vote`, "setLens('all')")}`)
      : note("No votes match. Try another year or fewer words.");
}
function drawBills(k, n) {
  const a = state.bills.filter((b) =>
    k === "own" ? isBill(b) && billInfo(b[0])[2] === scope : k === "bill" ? isBill(b) : k === "res" ? !isBill(b) : isBill(b) && billStage(b) === k,
  );
  document
    .querySelectorAll("#billset button")
    .forEach((b) => b.classList.toggle("active", b.dataset.k === k));
  $("theirbills").innerHTML =
    a.slice(0, n).map(billRow).join("") +
    (a.length > n ? btn(`Show more (${num(a.length - n)} left)`, `drawBills('${k}',${n + 20})`, "wide") : "");
}
async function share(button) {
  const url = shareLink(P[scope]),
    data = { title: document.title, url };
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches)
      return await navigator.share(data);
    await navigator.clipboard.writeText(url);
    toast("Link copied.");
  } catch (e) {
    if (e.name !== "AbortError") prompt("Copy this link", url);
  }
}
window.addEventListener("storage", (event) => {
  if (event.key === "ga-record-1" && D) {
    loadPrefs();
    if (["official", "my", "compare", "home"].includes(route) && !detail.open) refresh();
  }
});
