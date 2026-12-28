// Supplemental public records are independent of live federal updates.
let evidence;
const stateFilings = new Map();
const statePortal = (y) => y === 2026 ? "https://peachfile.ethics.ga.gov/public/cf/publiccandidate" : "https://recordsearch.ethics.ga.gov/public/cf/publiccandidate";
const districtData = "https://georgiacivicdata.org/api/datasets/civic/election_results";
function indexEvidence() {
  for (const entry of evidence.races) D.elections.push([...entry, "https://sos.ga.gov/page/historical-elections-results"]);
  evidence.finance.sort((a,b)=>b.year-a.year || a.name.localeCompare(b.name));
  for (const f of evidence.finance) {
    if (!f.id || !Object.hasOwn(P,f.id)) continue;
    if (!stateFilings.has(f.id)) stateFilings.set(f.id,[]);
    stateFilings.get(f.id).push(f);
  }
}
const stateMoneyFor = (p) => stateFilings.get(primaryId(p.id)) || [];
const stateParty = (f) => ({DEM:"Democratic", REP:"Republican", LIB:"Libertarian", OTH:"Other", NON:"Nonpartisan", NP:"Nonpartisan"})[f.party?.trim()] || "";
const categoriesGA = {
  TIND:"Individuals", TBSN:"Businesses and unregistered committees", TNCC:"Non-candidate committees",
  TCNCC:"Candidates and candidate committees", TSELF:"Candidate’s own funds", TSPDC:"Spouse or dependent child", TLOB:"Lobbyists",
};
const stateCaveat = () => `<p class="muted">Each committee and cycle is separate. Reports may be amended. Contributions alone do not prove influence.</p>`;
const stateRecord = (f) => pageLink("statefinance", f.year+" · "+usd(f.raised), {ref:f.ref});
const stateCompare = (p,y) => stateMoneyFor(p).filter(f=>!y || f.year===+y+1).map(f=>`<div>${stateRecord(f)}<small>${esc(f.office)}</small></div>`).join("") || "No linked reports";
function stateLine(f, inProfile = false) {
  const party = stateParty(f),
    office = esc(f.office)+(f.district ? ` · <span>District ${esc(f.district)}</span>` : ""),
    rank = list => `<div class="rank">${list.map(([name,amt])=>`<div><span>${esc(name)}</span><b>${usd(amt)}</b></div>`).join("")}</div>`;
  return `<article class="funding">
    <div class="head"><h3>${inProfile ? office : `<span translate="no">${profile(f.id,P[f.id]?.n || f.name)}</span>`}</h3>${partyBadge(party)}</div>
    <div class="meta"><b>${f.year} <span>cycle</span></b>${inProfile ? "" : " · "+office}${f.closed ? " · <b>Terminated</b>" : ""}</div>
    ${f.committee ? `<p translate="no">${esc(f.committee)}</p>` : ""}
    <div class="amounts">${[["Raised",f.raised],["Spent",f.spent],["Cash on hand",f.cash]].map(([k,v])=>`<div><span>${k}</span><b>${usd(v)}</b></div>`).join("")}</div>
    ${f.groups.length || f.gifts.length ? `<details><summary>Contribution sources${f.gifts.length ? ` · <span>${plural(f.gifts.length,"PAC gift")}</span>` : ""}</summary>
      <p class="muted">PeachFile categories cover itemized contributions and may not add up to total receipts.</p>
      ${rank(f.groups.map(([code,sum])=>[categoriesGA[code]||code,sum]))}
      ${f.gifts.length ? `<h4>Large political committee gifts</h4>
      <p class="muted">Only gifts labeled PAC or Political Action Committee in the ten largest transactions are listed. These are individual payments, not totals by donor.</p>
      <div translate="no">${rank(f.gifts)}</div>` : ""}</details>` :
      `<p class="muted">A contribution breakdown is unavailable for this report.</p>`}
    <div class="links">${link(statePortal(f.year), f.year===2026?"Verify in PeachFile":"Verify in the state archive")}
      ${pageLink("statefinance","Report link",{ref:f.ref})}</div>
    <small><span>Search by filer</span> · <span translate="no">${esc(f.name)} · ${esc(f.ref)}</span> · <span>Snapshot</span> ${day(f.year===2026?"2026-12-27":"2026-08-08")}</small>
  </article>`;
}
function stateFinancePage() {
  return `<p class="lead">Search Georgia campaigns by candidate, committee, district or PAC. These are selected state filings from the Georgia Ethics Commission via VoteGA.</p>
    ${stateCaveat()}
    <div class="filters"><label class="field grow"><span>Search</span><input type="search" id="fundSearch" oninput="filterFunds()" value="${esc(args.get("q") || args.get("ref") || "")}"></label>
    ${pick("fundYear","Election cycle",[["","All cycles"],"2026","2024","2022"],args.get("y"),"filterFunds()")}
    ${pick("fundParty","Party",[["","All parties"], "Democratic","Libertarian","Nonpartisan","Other","Republican"],args.get("p"),"filterFunds()")}</div>
    <div class="count"><b id="fundCount" role="status"></b>${pageLink("statefinance","Clear all filters")}</div>
    <div id="fundList"></div><div id="next"></div>${cite("Georgia Ethics Commission via VoteGA")}`;
}
function filterFunds(count=15) {
  const q=val("fundSearch").trim(), y=val("fundYear"), party=val("fundParty");
  const only = evidence.finance.find(f=> f.ref===q);
  const reports=evidence.finance.filter(f=>(!party||stateParty(f)===party) && (!y||f.year===+y) &&
    (only ? only===f : !q || hits(words([f.name, P[f.id]?.n, f.office, f.district?"District "+f.district:"", f.committee, f.ref, ...f.gifts.map(g=>g[0])].join(" ")),q)));
  $("fundCount").textContent=plural(reports.length,"report");
  $("fundList").innerHTML=reports.slice(0,count).map(f=>stateLine(f)).join("") || note("No matching reports in this snapshot.");
  $("next").innerHTML=reports.length>count ? btn("Show more reports",`filterFunds(${count+25})`) : "";
  remember({[only?"ref":"q"]:q,y,p:party});
}
function profileCoverage(p, votes, money, trades, orders) {
  const state = stateMoneyFor(p), results = resultsFor(p);
  const yearsOf = a => [...new Set(a)].sort().join(", ");
  if (p.b === "Local") {
    const place = censusFor(p), key = place && placeKey(place), local = evidence.local[key];
    const dates = local?.meetings?.map(m=>m[0]) || (extraMinutes[key] ? [extraMinutes[key][0]] :
      key === "1339244" ? councilDecisions.map(c=>c[0]) : []);
    return `<details class="coverage"><summary>Record coverage</summary>
      <p>Local coverage describes the government as a whole. A motion only counts as an individual vote when the minutes name the voter.</p>
      <div><span>Reported spending</span><span>${yearsOf(Object.keys(local?.spent||{})) || "No linked records"}</span></div>
      <div><span>Meeting minutes</span><span>${yearsOf(dates.map(d=>d.slice(0,4))) || "No linked records"}</span></div>
      ${place ? pageLink("community","Local budget and decisions",{place:place[0]}) : pageLink("sources","Sources and limits")}</details>`;
  }
  const federal = p.b.startsWith("US"), rates = namedRates(p);
  const rows = [
    ["Legislative votes", votes.length, yearsOf(votes.map(v=>v.t.slice(0,4)))],
    ["Election results", results.length, yearsOf(results.map(x=>x[0].slice(0,4)))],
    ["Georgia campaign reports", state.length, yearsOf(state.map(f=>f.year))],
    ["Federal campaign reports", money.length, yearsOf(money.map(f=>f[0]))],
    ["Reported stock trades", trades.length, yearsOf(trades.map(t=>t[0].slice(0,4)))],
    ["Executive orders", orders.length, yearsOf(orders.map(o=>o[0].slice(0,4)))],
    ["Utility rate decisions", rates.length, yearsOf(rates.map(r=>r[0].slice(0,4)))],
  ].filter((r,i)=>r[1] || [federal || p.b.startsWith("GA "),true,!federal,federal,federal,
    p.d==="Governor",p.d?.startsWith("Public Service Commission")][i]);
  const numerator = rows.filter(r=>r[1]).length;
  return `<details class="coverage"><summary><span>Record coverage</span> · <span>${numerator} of ${rows.length} categories linked</span></summary>
    <p class="muted">Counts show linked records by year or cycle. Some categories do not apply to this office. An empty category says nothing about performance.</p>
    ${rows.map(([label,n,period])=>`<div><span>${label}</span><span>${n?`<b>${num(n)}</b> · ${period}`:"No linked records"}</span></div>`).join("")}
    ${pageLink("sources","Sources and limits")}</details>`;
}

// Only name individual votes explicitly reported on that particular motion.
const rateRecords = [
  ["2026-05-28","Fuel and storm recovery","Unanimous approval",
   "Georgia Power estimated a $4.03 monthly decrease at 1,000 kWh. Actual bills depend on usage and plan.",
   "https://psc.ga.gov/site/assets/files/9488/media_advisory_5_28_26_fuel_storm_stip_approval.pdf#page=1","PSC decision summary"],
  ["2026-05-28","Coal cost amendments","Defeated 3–2",
   "Separate motions sought an investigation of fuel costs and a hold on part of the disputed coal costs. These votes preceded the final agreement.",
   "https://www.gpb.org/news/2026/05/29/georgia-psc-backs-disputed-georgia-power-fuel-deal-amid-data-center-cost-concerns","Georgia Public Broadcasting",[2,3],[1,4,5]],
  ["2025-12-19","Power supply for large customers","Approved 5–0",
   "Commissioners approved an agreement for 9,885 MW of new capacity. Local governments decide where data centers can be built.",
   "https://psc.ga.gov/site/assets/files/9176/media_advisory_dec_19_decision.pdf#page=1","PSC decision summary"],
  ["2025-07-01","Georgia Power base rates","Unanimous approval",
   "The commission froze base rates through 2028. Separate fuel and storm costs could still change bills.",
   "https://psc.ga.gov/site/assets/files/8840/media_advisory_2025_gp_rate_freeze_approval.pdf#page=1","PSC decision summary"],
  ["2023-12-19","Plant Vogtle construction","Unanimous approval",
   "The agreement capped the share of construction capital costs charged to customers for units 3 and 4 at $7.562 billion.",
   "https://psc.ga.gov/site/assets/files/7846/media_advisory_12_19_23_vogtle_prudency_agreement.pdf#page=1","PSC decision summary"],
  ["2023-05-16","Fuel cost recovery","Unanimous approval",
   "Georgia Power estimated a $15.94 monthly increase at 1,000 kWh. The fuel discount for qualifying seniors rose to $9.50 per month.",
   "https://www.georgiapower.com/news-hub/company-news/georgia-power-2023-fuel-cost-recovery-request-approved.html","Georgia Power estimate"],
  ["2022-12-20","Georgia Power rate plan","Approved 4–1",
   "The commission authorized a $1.8 billion rate increase and changed how the utility shares earnings above its allowed range.",
   "https://www.gpb.org/news/2022/12/21/state-energy-regulators-approve-georgia-power-rate-hike","Georgia Public Broadcasting",[],[4]],
  ["2019-12-17","Georgia Power rate increase","Approved 4–1",
   "Georgia Public Broadcasting reported an expected average increase of $6 a month in 2020.",
   "https://www.gpb.org/news/2019/12/18/georgia-power-rate-hike-approved-by-public-service-commissioners","Georgia Public Broadcasting",[],[4]],
];
function rateRow([date,title,outcome,impact,url,label,yea=[],nay=[]]) {
  const names = (list) => list.map(n=>profile("ga-psc-"+n)).join(", ");
  const more = {
    "2025-07-01":["https://psc.ga.gov/site/downloads/annual_reports/2025_GAPSC_Annual_Report.pdf#page=19","PSC annual report, page 19"],
    "2023-05-16":["https://psc.ga.gov/site/downloads/annual_reports/2023_GAPSC_Annual_Report.pdf#page=17","PSC annual report, page 17"],
  }[date];
  return row(day(date),title,`${tag(outcome)} <span>${impact}</span>
    ${yea.length ? `<p><b>Yea</b> · ${names(yea)}</p>` : ""}
    ${nay.length ? `<p><b>Nay</b> · ${names(nay)}</p>` : ""}`,link(url,label)+(more ? link(...more) : ""));
}
function ratesPage() {
  return `<p class="lead">Selected Georgia Power decisions by the Public Service Commission. Estimates describe a particular time and usage level. Do not add them to estimate your bill.</p>
    <div class="links">${pageLink("people","Find commissioners",{q:"Public Service Commission", b:"Statewide"})}${link("https://psc.ga.gov/how-does-the-commission-decide-a-rate-case/","How rate cases work")}${link("https://psc.ga.gov/agendas-calendars/commission-calendar/","Commission calendar")}</div>
    ${note("Names appear only when a source identifies how someone voted on that motion. Commission votes are separate from legislative participation.")}
    <div class="rows">${rateRecords.map(rateRow).join("")}</div>`;
}
const namedRates = p => rateRecords.filter(r=>[...(r[6]||[]),...(r[7]||[])].some(n=>"ga-psc-"+n===p.id));
function commissionerRecords(p) {
  if (!p.terms?.some(([office])=>office.startsWith("Public Service Commission"))) return "";
  const named = namedRates(p);
  return `<h3>Utility rate decisions</h3>${named.length ? `<div class="rows">${named.map(rateRow).join("")}</div>` : "<p>Our selected votes do not name this commissioner individually.</p>"}${pageLink("rates","See commission decisions")}`;
}

// 2025 Single Audit, Part II, Section III. Each page is the PDF page, not the printed folio.
const awardFindings = [
  [21,"Education","Missing federal reports for child nutrition grants"],
  [24,"Community Health","Managing application risks"],
  [26,"Community Health / Human Services","Medicaid renewals using existing records",5247],
  [29,"Human Services","Eligibility for temporary cash assistance",2379],
  [31,"Community Health / Human Services","Continuing eligibility checks",260],
  [33,"Community Health / Human Services","Medicaid eligibility checks outside SSI",187],
  [36,"Behavioral Health and Developmental Disabilities","Federal grant reporting"],
  [39,"Behavioral Health and Developmental Disabilities","Setting aside mental health funds as required",2872330],
  [42,"Behavioral Health and Developmental Disabilities","Setting aside substance abuse funds as required",3015691],
  [45,"Human Services / Behavioral Health and Developmental Disabilities","Federal grant reporting"],
  [47,"Technical College System of Georgia","Reporting grants to other organizations"],
  [50,"Labor","Unemployment benefit eligibility",487],
  [54,"Labor","Unemployment insurance performance reports"],
  [57,"Labor","Employer tax records and payments"],
  [60,"Labor","Tracking and reporting unemployment overpayments"],
  [64,"Public Safety","Matching funds and spending deadlines"],
  [66,"Public Safety","Reporting grants to other organizations"],
  [68,"Human Services","Following procurement policy"],
  [70,"Vocational Rehabilitation Agency","Missing federal approval for indirect cost rates",4363991],
];
function auditsPage() {
  const pdf = (id,page) => link("https://www.audits.ga.gov/ReportSearch/download/"+id+"#page="+page, "Audit, PDF page "+page);
  return `<p class="lead">Georgia Department of Audits and Accounts reports on public spending. Findings apply to agencies and programs. They do not assign personal responsibility.</p>
  <div class="links">${link("https://www.audits.ga.gov/","State auditor")}${link("https://open.ga.gov/","Open Georgia spending")}${pageLink("budget","State budget bills")}</div>
  <section><h2>Purchasing and schools</h2><div class="rows">
  ${row("Apr 2026","Competitive bidding","Auditors found expanded checks on state purchases. In fiscal 2025 the state identified over 1,200 direct voucher purchases above the competitive bidding threshold. The count alone does not establish violations.",pdf(33889,4))}
  ${row("Feb 2026","School finances","Spending exceeded revenue in 52 school systems in fiscal 2024, up from 32 in 2019. A one-year gap can be funded from reserves.",pdf(33685,3))}
  </div></section>
  <section><h2>Federal awards, fiscal 2025</h2>${note("All 19 federal award findings in Part II, Section III. A questioned cost needs review. It does not establish a loss or fraud.")}
  <div class="filters"><label class="field grow"><span>Search agency or finding</span><input type="search" id="auditQuery" oninput="filterAudits()" value="${esc(args.get("q") || "")}"></label></div>
  <div id="auditCount" role="status"></div><div id="auditList" class="rows">${awardFindings.map(([page,agency,what,cost],i)=>row("2025-0"+(i+16),agency,`<span>${what}</span><p><b>${cost ? "Questioned costs" : "No questioned costs identified"}</b> ${cost ? usd(cost) : ""}</p>`,pdf(33909,page))).join("")}</div></section>`;
}
function filterAudits() {
  const q=val("auditQuery").trim();
  let count=0;
  for(const el of $("auditList").children){
    const fields = [...el.querySelectorAll(".when,h3,.meta span,.meta p")].map(x=>x.textContent);
    el.hidden=!hits(words(fields.join(" ")),q);
    if(!el.hidden) count++;
  }
  $("auditCount").textContent=plural(count,"finding");
  remember({q});
}
function evidenceCoverage(){
  return `<h2>Record coverage</h2>
    <p>${pageLink("community","Community and local spending")} · <span>Spending for 524 cities and 159 counties, 2017–2024. Some years are missing. Budget links use separate government listings.</span></p>
    <p>${pageLink("elections","Election results")} · <span>1,003 state legislative contests from 2017–2025. General elections and selected special elections only. Some districts have missing returns.</span></p>
    <p>${pageLink("statefinance","Georgia campaign reports")} · <span>Snapshots of selected reports, not a complete list of contributions or amendments. The source does not give an exact filing date for each total. Search the last filing for changes.</span></p>
    <div class="links">${link(statePortal(2026),"PeachFile")}${link(statePortal(2024),"Older state reports")}${link("https://www.votega.org/open-data","VoteGA open data")}</div>
    <p>Georgia Civic Data standardized election results from the Secretary of State and spending reports from the Department of Community Affairs via the University of Georgia. We selected annual totals and linked verified candidates.</p>
    <div class="links">${link(districtData,"Georgia Civic Data")}${link("https://creativecommons.org/licenses/by/4.0/","CC BY 4.0")}${pageLink("rates","Utility rate decisions")}${pageLink("audits","State audits")}</div>`;
}
