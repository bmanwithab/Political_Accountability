function pageLink(route, label, params = {}, cls = "source") {
  const href = "#" + route + "?" + new URLSearchParams(params);
  return `<a href="${esc(href)}" class="${cls}" target="_blank" rel="noopener noreferrer">${esc(label)} →</a>`;
}
function dashboardMetrics(p, rows) {
  const id = p.id;
  let counted = 0,
    cast = 0,
    across = 0,
    common = 0,
    personal = 0,
    agree = 0,
    excused = 0;
  for (const v of rows) {
    const vote = v.v[id];
    if (vote === "E") excused++;
    if (!canVote(v) || !["Y", "N", "X", "P"].includes(vote)) continue;
    counted++;
    if (!binary(vote)) continue;
    cast++;
    if (binary(choice[v.id])) {
      personal++;
      if (choice[v.id] === vote) agree++;
    }
    const party = rosterParty(p, v);
    if (party === "Other") continue;
    const other = party === "D" ? "R" : "D";
    let balance = 0;
    for (const k in v.v)
      if (binary(v.v[k]) && rosterParty(P[k], v) === other)
        balance += v.v[k] === "Y" ? 1 : -1;
    if (balance !== 0) {
      across++;
      if (balance > 0 === (vote === "Y")) common++;
    }
  }
  return {
    counted,
    cast,
    across,
    common,
    personal,
    agree,
    excused,
    score: counted ? Math.round((1000 * cast) / counted) / 10 : null,
  };
}
function dashboard(p) {
  if (!p)
    return note(
      "Select an official to open their dashboard. " +
        pageLink("people", "Find officials"),
    );
  const id = p.id,
    vs = D.votes.filter((v) => v.v[id]),
    fed = p.b.startsWith("US"),
    ga = p.b.startsWith("GA"),
    gov = id === "ga-governor",
    local = p.b === "Local";
  const { score, counted, cast, common, across, agree, personal, excused } =
    dashboardMetrics(p, vs);
  const money = D.money.filter((x) => x[8] === id).sort((a, b) => b[0] - a[0]),
    cycle = money[0]?.[0],
    recent = money.filter((x) => x[0] === cycle);
  const trades = D.trades.filter((x) => x[1] === id),
    sponsors = ga ? D.bills.filter((x) => x[5].includes(id)) : [];
  const place = p.d.split(" · ")[0].replace(/^City of /, "");
  const tile = (label, metric, description, action) =>
    `<section class="panel metric"><div class="eyebrow">${esc(label)}</div><h2>${esc(metric)}</h2><div class="muted">${esc(description)}</div>${action}</section>`;
  const voteLink = pageLink("votes", "See roll calls", { id }),
    explain = pageLink("sources", "Sources & coverage");
  const voting = vs.length
    ? tile(
        "Voting record",
        num(cast) + " votes",
        num(counted - cast) +
          " not voting or present only · " +
          num(excused) +
          " excused",
        voteLink,
      ) +
      tile(
        "Across party lines",
        ratio(common, across),
        across
          ? num(common) +
              " of " +
              num(across) +
              " votes matched the other party’s Georgia majority."
          : "No opposite-party majority to compare.",
        pageLink("unity", "Voting partners", { b: p.b, id }),
      ) +
      tile(
        "Your agreement",
        personal ? ratio(agree, personal) : "No choices yet",
        personal
          ? num(agree) +
              " of " +
              num(personal) +
              " shared choices on this browser."
          : "Choose yea or nay on a motion to compare privately.",
        pageLink("votes", "Compare your votes", { id }),
      )
    : tile(
        "Voting record",
        "Unavailable",
        "No individual roll calls linked to this listing.",
        local
          ? pageLink("local", "Search meeting records", { q: place })
          : link(p.u, "Office records"),
      );
  const action = ga
    ? tile(
        "Bill sponsorship",
        sponsors.length ? num(sponsors.length) + " measures" : "No match",
        "2025–26 regular session · Includes co-sponsorships and resolutions.",
        pageLink("bills", "Browse sponsorships", { id }),
      )
    : gov
      ? tile(
          "Executive actions",
          num(D.orders.length) + " orders",
          "Governor’s orders indexed from 2020–26.",
          pageLink("orders", "View orders"),
        )
      : local
        ? tile(
            "Local decisions",
            place,
            "Meeting topics and selected Hogansville decisions. Individual votes require a named record.",
            pageLink("community", "Community records"),
          )
        : tile(
            "Official work",
            p.c.length ? num(p.c.length) + " committees" : p.b,
            "Check the office for legislation, announcements and duties.",
            link(p.u, "Visit office"),
          );
  const cash = tile(
    "Campaign finance",
    money.length
      ? usd(recent.reduce((s, x) => s + Number(x[4]), 0))
      : "Open filings",
    money.length
      ? cycle +
          " cycle receipts across " +
          recent.length +
          " linked candidate records. Reporting dates vary."
      : fed
        ? "No confirmed federal candidate ID match."
        : "Search the Georgia commission by filer name.",
    fed
      ? pageLink(
          "money",
          "Candidate reports",
          money.length ? { id } : { q: p.n.split(" ").at(-1) },
        )
      : link(
          "https://media.ethics.ga.gov/Search/Campaign/Campaign_ByName.aspx",
          "Campaign reports",
        ),
  );
  const disclosures = tile(
    "Financial disclosures",
    trades.length
      ? num(trades.length) + " trades"
      : id === "M001218"
        ? "Source unavailable"
        : "Review filings",
    trades.length
      ? "Reported transactions may include family accounts. Coverage is partial."
      : "Missing data does not establish a lack of financial activity.",
    trades.length
      ? pageLink("trades", "Read transactions", { id })
      : pageLink("ethics", "Disclosure searches"),
  );
  const pledge = ["ga-governor", "O000174"].includes(id);
  const other =
    tile(
      "Campaign promises",
      pledge ? "1 statement" : "Unrated",
      pledge
        ? "Office statement only. Independent verification pending."
        : "Insufficient evidence for a completion rate.",
      pledge
        ? pageLink("claims", "Read statement")
        : link(p.u, "Office statements"),
    ) +
    tile(
      "Spending",
      local ? "Local budgets" : "Public funds",
      "Review spending records separately from vote totals.",
      pageLink(local ? "community" : "budget", "Browse budgets"),
    ) +
    tile(
      "Ethics & lobbying",
      "Source records",
      "Review disclosures and lobbying registrations. No automatic misconduct rating.",
      pageLink("ethics", "Review records"),
    );
  return `<div class="row"><span class="eyebrow">Official dashboard · 2017–2026</span>${pageLink("people", "All officials")}</div>
 <section class="profile-header banner"><div class="identity">${photo(p, true)}<div><h1>${esc(p.n)}</h1><div>${esc(seat(p))}</div><div>${esc([p.p, p.s].filter(Boolean).join(" · "))}</div>${link(p.u, "Official profile")}${portraitCredit(p)}</div></div>
 <div class="rating"><div class="dial" style="--score:${score ?? 0}%"><b>${score ?? "N/A"}</b></div><div><strong>Overall participation score</strong><br>${score === null ? "No eligible roll calls" : num(cast) + " of " + num(counted) + " eligible votes"}<br><small>${counted > 0 && counted < 10 ? "Small sample · " : ""}Roll calls only · 100-point scale</small></div></div></section>
 <div class="tools">${btn(stars.includes(id) ? "★ Saved" : "☆ Save", `toggle('${id}','star')`)}${vs.length ? btn(pair.includes(id) ? "Remove from comparison" : "Add to comparison", `toggle('${id}','pair')`) : ""}${pair.length ? pageLink("compare", "Compare (" + pair.length + "/2)") : ""}${btn("Copy dashboard link", "copyProfile(this)")}${pageLink("fix", "Report a correction")}</div>
 <details><summary>How the score works</summary>Yea and nay count equally. Divide the number of those votes by all eligible yea, nay, present and not-voting statuses, multiply by 100 and round to one decimal. Excused, missing, paired, announced and recognized speaker elections are excluded. Only indexed motions count. Physical attendance, effectiveness, integrity, party agreement, donations and personal preferences are outside this score. Compare similar offices and periods. For cross-party agreement, the other party must have a strict majority of its Georgia yea and nay votes. Session affiliations apply. ${explain}</details>
 <div class="grid metrics">${voting + action + cash + disclosures + other}</div>
 ${officeHistory(p, vs)}${p.c.length ? "<details><summary>Committee assignments</summary>" + p.c.map((x) => esc(x)).join(" · ") + "</details>" : ""}
 ${
   vs.length
     ? historyRows(id, vs) +
       '<div class="row"><h2>Latest votes</h2>' +
       voteLink +
       "</div>" +
       vs
         .slice(0, 3)
         .map((v) => voteCard(v, id))
         .join("")
     : ""
 }
 <div class="tools">${explain}${pageLink("community", "Community & spending")}${pageLink("elections", "Election results")}</div>`;
}
async function copyProfile(button) {
  try {
    await navigator.clipboard.writeText(location.href);
    button.textContent = "Link copied";
  } catch {
    prompt("Copy this dashboard link", location.href);
  }
}
window.addEventListener("storage", (event) => {
  if (event.key === "ga-record-1") {
    loadPrefs();
    if (["official", "my", "compare"].includes(route) && !detail.open) {
      const y = scrollY;
      render();
      scrollTo(0, y);
    }
  }
});
