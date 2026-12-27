/* Donor industries beside votes on matching topics. Committees are sorted by updates/industries.py.
   The same groups, topics, order and wording apply to every official. Nothing here rates a match. */

// Each group: name, what its topic is called, then a test on a measure's official title.
// A test that names an issue reuses that issue's rule from scorecard.js.
const donorGroups = {
  health: ["Health care, drugs and health insurance", "health care", "health"],
  finance: ["Banks, investment and insurance", "banking, investing, retirement and insurance", /\bbank(s|ing|er|ers)?\b|financial(?! services and general| assistance| aid)|securities|credit (union|card|report)|\binvest(or|ors|ment|ments)\b|capital (markets|formation|access)|digital asset|stablecoin|crypto|digital currency|federal reserve|comptroller of the currency|mortgage|\bpension|retirement|insurance/i],
  housing: ["Real estate and construction", "housing", "housing"],
  energy: ["Energy, utilities and mining", "energy and the environment", "energy"],
  farm: ["Farming, food, drink, tobacco and forestry", "farming, food and forests", /\bfarm|agricultur|\bfood\b|nutrition|\bcrops?\b|livestock|\bmeat\b|dairy|\bmilk\b|pesticide|national forest|our forests|fisher(y|ies)|seafood|tobacco|alcohol/i],
  defense: ["Defense and aerospace", "the military and veterans", "military"],
  tech: ["Technology, telecom and media", "technology and communications", /internet|broadband|telecom|spectrum|cyber|artificial intelligence|semiconductor|\bchips\b|data (privacy|protection|security)|\bsoftware|\b5g\b|satellite|foreign adversary controlled|broadcast|communications|\bonline safety|innovation and technology/i],
  transport: ["Transportation", "roads and transportation", "transport"],
  business: ["Retail, manufacturing and other business", "trade and business", /tariff|duties on articles|\btrade\b|\bexports?\b|\bimport(s|ed|ing)?\b|customs|small business|franchis|\bretail|consumer|manufactur|supply chain/i],
  education: ["Schools and universities", "education", "education"],
  law: ["Law and lobbying firms", "courts and lawsuits", /\bcourts?\b|judicial|\bjudges?\b|lawsuit|litigation|\bliability|attorneys? fees/i],
  labor: ["Labor unions", "work and pay", /\blabor\b|labor unions?|collective bargaining|worker|workforce|\bwages?\b|overtime|employ(ee|er|ment)|apprentice/i],
  guns: ["Gun policy groups", "guns", "guns"],
  abortion: ["Abortion policy groups", "abortion and pregnancy", /abortion|unborn|pregnan|reproductive|contracepti/i],
  environment: ["Environmental groups", "energy and the environment", "energy"],
  foreign: ["Foreign policy groups", "foreign policy", /israel|gaza|hamas|\biran(ian)?\b|ukrain|russia|taiwan|foreign (assistance|military|relations)|antisemit|armenia|\bcuba\b/i],
};
const onTopic = (v, test) =>
  typeof test === "string"
    ? issuesOf(v).includes(test)
    : guide(v)[3] !== "nominee" && !/^PN/.test(v.docs[0][0]) && canVote(v) && v.docs.length < 4 && v.docs.some((d) => test.test(d[1]));
// Final yea and nay votes on a group's topic in the two calendar years of an election cycle.
const topicVotes = (p, key, cycle) =>
  votesOf(p).filter((v) => [cycle - 1, +cycle].includes(+v.t.slice(0, 4)) && isFinal(v) && binary(castBy(p, v)) && onTopic(v, donorGroups[key][2]));

const giftsIn = (p, cycle) => live.money?.givers?.[p.id]?.[cycle];
const sortedCycles = (p) =>
  Object.entries(live.money?.givers?.[p.id] || {}).filter(([, g]) => g.industries || g.jobs).map(([y]) => y).sort().reverse();
// Median committee dollars from this group among current members of the same chamber, counting zeros.
function typicalGift(p, key, cycle) {
  const a = all
    .filter((x) => x.b === p.b && current(x) && giftsIn(x, cycle)?.industries)
    .map((x) => giftsIn(x, cycle).industries[key]?.[0] || 0)
    .sort((x, y) => x - y);
  const h = a.length >> 1;
  return a.length < 5 ? null : a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2;
}

const giftNote = `<div class="note"><b>A match does not prove influence.</b> Groups often give to officials who already agree with them, and to both sides. We don’t know why anyone gave or how a gift affected a vote. A yea does not mean a vote went the group’s way, because bills on one topic can pull in opposite directions.</div>`;
function moneyVotes(p) {
  const missing = (why) => `${giftNote}<p><b>Not available for this official.</b> ${why}</p>`;
  if (!p.b.startsWith("US"))
    return `${missing("Donors to Georgia’s state and local officials are not in our records yet, so we can’t sort them by industry. This is a gap in our data. It says nothing about the official.")}<div class="links">${link("https://peachfile.ethics.ga.gov/public/cf/publiccandidate", "Search state reports filed since January 2026")}${link("https://ethics.ga.gov/records-search-all/", "Search older state reports")}</div>`;
  if (!current(p)) return missing("We sort gifts only for Georgia’s current members of Congress.");
  const cycles = sortedCycles(p);
  if (!cycles.length) return `${giftNote}<p class="muted">${live.money ? "No committee gifts are sorted for this official yet. The next update may add them." : pending}</p>`;
  return `${giftNote}<div class="chips" id="giftcycles">${cycles.map((y, i) => btn(`${y - 1}–${y} cycle`, `drawGifts(${y})`, i ? "" : "active", `data-k="${y}"`)).join("")}</div><div id="gifts">${giftsAndVotes(p, cycles[0])}</div>`;
}
function drawGifts(cycle) {
  for (const b of $("giftcycles").children) b.classList.toggle("active", b.dataset.k === String(cycle));
  $("gifts").innerHTML = giftsAndVotes(P[scope], cycle);
}
const committeeList = (rows) =>
  `<div class="rank">${rows.map(([name, org, sum, id]) => `<div><span>${link(`https://www.fec.gov/data/committee/${id}/`, name)}${org && org !== "NONE" && norm(org) !== norm(name) ? ` <small>${esc(org)}</small>` : ""}</span><b>${usd(sum)}</b></div>`).join("")}</div>`;
function giftsAndVotes(p, cycle) {
  const g = giftsIn(p, cycle),
    gave = g.industries || {},
    jobs = g.jobs || {},
    sum = (k) => (gave[k]?.[0] || 0) + (jobs[k]?.[0] || 0),
    keys = Object.keys(donorGroups).filter(sum).sort((a, b) => sum(b) - sum(a) || donorGroups[a][0].localeCompare(donorGroups[b][0])),
    raised = D.money.filter((x) => x[8] === p.id && +x[0] === +cycle).sort((a, b) => b[4] - a[4])[0];
  const rest = [
    ["politics", "Other politicians and parties", "Campaigns, party committees and the committees politicians run."],
    ["unsorted", "Not sorted", "Our rules did not recognize an industry in the name."],
  ].filter(([k]) => gave[k]);
  return `<p class="lead">Committees gave ${usd(g.gaveAll?.[1] || 0)} to this campaign.${raised && +raised[4] ? ` It raised ${usd(raised[4])} from all sources.` : ""}</p>
 <p class="muted">${g.jobs ? "Totals include the largest employers named by individual donors, shown separately. That money came from people, not from their employer." : "Only committee gifts are sorted here. Gifts from people who work in an industry are not counted. Some officials turn down company committees, so a small number does not mean they have no donors from an industry."}</p>
 ${keys.length ? keys.slice(0, 5).map((k) => giftRow(p, k, cycle, gave[k], jobs[k])).join("") : `<p>No gifts matched an industry or interest group in this cycle.</p>`}
 ${keys.length > 5 ? `<details><summary>Smaller groups (${keys.length - 5})</summary>${keys.slice(5).map((k) => giftRow(p, k, cycle, gave[k], jobs[k])).join("")}</details>` : ""}
 ${rest.length ? `<h3>Not tied to an industry</h3>${rest.map(([k, label, why]) => `<details><summary>${label}: ${usd(gave[k][0])}</summary><p class="muted">${why} Largest first.</p>${committeeList(gave[k][2])}</details>`).join("")}` : ""}
 <p class="muted">Groups are ordered by dollars. We sort them by name, so some may be in the wrong place. Votes are final votes from ${cycle - 1} and ${cycle}, matched by words in official titles.</p><div class="links">${pageLink("sources", "How we match money and votes")}${pageLink("fix", "Report a correction")}</div>${cite("Federal Election Commission, with roll calls from the House Clerk and U.S. Senate")}`;
}
function giftRow(p, key, cycle, gave, jobs) {
  const [label, topic] = donorGroups[key],
    vs = topicVotes(p, key, cycle),
    yea = vs.filter((v) => castBy(p, v) === "Y").length,
    usual = typicalGift(p, key, cycle);
  return `<article class="gift" data-k="${key}"><h3>${label}</h3><div class="two"><div><h4>Money</h4>${
    gave ? `<p><b class="sum">${usd(gave[0])}</b> <span>from ${plural(gave[1], "committee")}</span></p>` : `<p>No committee gifts.</p>`
  }${usual == null ? "" : `<p class="muted">Typical Georgia member of the U.S. House: ${usd(usual)}</p>`}${
    jobs ? `<p>${usd(jobs[0])} from people who work for ${plural(jobs[1], "listed employer")}</p>` : ""
  }${gave ? `<details><summary>Largest committees</summary>${committeeList(gave[2])}</details>` : ""}${
    jobs ? `<details><summary>Largest employers</summary><div class="rank">${jobs[2].map(([name, sum]) => `<div><span>${esc(name)}</span><b>${usd(sum)}</b></div>`).join("")}</div></details>` : ""
  }</div><div><h4>Votes on ${topic}</h4>${
    vs.length
      ? `<span class="stack thin" aria-hidden="true"><i class="Y" style="flex:${yea}"></i><i class="N" style="flex:${vs.length - yea}"></i></span><p>${num(yea)} yea, ${num(vs.length - yea)} nay</p><details ontoggle="fillTopic(this,'${key}',${cycle})"><summary>Read the votes (${num(vs.length)})</summary><div class="votes"></div></details>`
      : `<p class="muted">No final votes on this topic in ${cycle - 1} or ${cycle}.</p>`
  }</div></div></article>`;
}
// Long vote lists are written only when someone opens them.
function fillTopic(box, key, cycle, n = 10) {
  const list = box.querySelector(".votes"),
    p = P[scope];
  if (!box.open || (list.children.length && n === 10)) return;
  const vs = topicVotes(p, key, cycle);
  list.innerHTML = vs.slice(0, n).map((v) => voteRow(v, p)).join("") + (vs.length > n ? btn(`Show more (${num(vs.length - n)} left)`, `fillTopic(this.closest('details'),'${key}',${cycle},${n + 20})`, "wide") : "");
}
const moneyVotesMethod = () =>
  `<h3>Donor industries and votes</h3><p>The FEC does not label committees by industry. We sort them with one list of name rules, using the committee’s name, the organization behind it and the FEC’s own committee type. The rules never look at who received the money. Candidate, party and leadership committees are kept apart, and names we don’t recognize are shown as not sorted. Groups on both sides of an issue share one group. When a donor’s employer is listed, the same rules sort the employer.</p><p>Each group has a fixed topic. We count the member’s final yea and nay votes on that topic in the same two years as the gifts. Topics come from words in official titles. Nominations and votes covering four or more measures are left out. The typical amount is the median among Georgia’s current U.S. House members and counts zeros. We don’t test whether money changed a vote, and a match does not prove influence.</p><p>${Object.values(donorGroups).map(([label, topic]) => `<b>${label}:</b> votes on ${topic}.`).join("<br>")}</p>`;
