// Local data are keyed by the full Census geography. Never infer a county from a city or ZIP.
const placeKey = (row) => row[0].split("US")[1];
const localPortals = {
  1344340: "https://www.lagrangega.gov/government/minutes_and_agendas/index.php",
  1334428: "https://www.grantvillega.org/meetings",
  1355020: "https://www.newnanga.gov/415/City-Agendas-Minutes",
  13285: "https://troupcountyga.iqm2.com/Citizens/Calendar.aspx",
};
const extraMinutes = {
  1344340: ["2026-11-24", "https://www.lagrangega.gov/Council%20Minutes%2011-24-26.pdf?t=202612161513230",
    [["November 10 council minutes", "Approve", 1, null, null, 1],
     ["Authorize closing documents for the sale of 311 Creekside Drive", "Approve", 1, null, null, 1],
     ["Accept Stillwater Way, Blue Heron Drive and associated infrastructure", "Approve", 1, null, null, 1]]],
  1334428: ["2026-09-28", "https://www.grantvillega.org/sites/default/files/fileattachments/city_council/meeting/5869/city_council_regular_meeting_minutes_09.28.2026.pdf",
    [["Accept FY 2025 audited financial statements", "Approve", 1, 4, 0, 1],
     ["Downtown Wi-Fi contract", "Table", 1, 4, 0, 1],
     ["FY 2026 budget amendments", "Approve", 1, 4, 0, 1],
     ["Youth council proposal", "Table", 1, 4, 0, 2]]],
  1355020: ["2026-11-24", "https://newnanga.api.civicclerk.com/v1/Meetings/GetMeetingFileStream(fileId=1450,plainText=false)",
    [["Consent agenda including development impact fees and holiday pay", "Approve as amended", 1, 7, 0, 1],
     ["2027 council meeting schedule", "Approve as amended", 1, 7, 0, 2],
     ["City software contract with Tyler Technologies, subject to alignment with the staff report", "Approve", 1, 7, 0, 3]]],
  13285: ["2026-01-06", "https://troupcountyga.iqm2.com/Citizens/FileOpen.aspx?Type=15&ID=1959&Inline=True",
    [["LaGrange Memorial Library funding request", "Approve", 1, 4, 0, 2],
     ["Third apparatus bay at Fire Station 14", "Approve", 1, 4, 0, 2],
     ["Special use application on Mooty Bridge Road", "Approve", 1, 3, 1, 3]]],
};
let activePlace = "";
function syncPlaceTabs(place) {
  activePlace = place?.[0] || "";
  for (const a of document.querySelectorAll('#nav a[href^="#community"], .tabs a')) {
    const path = a.hash.split("?")[0];
    if (["#local", "#community", "#schools"].includes(path))
      a.setAttribute("href",path + (activePlace ? "?place=" + activePlace : ""));
  }
}
const countyNames = new Map(communities.filter(c=>c[0].startsWith("050")).map(c=>[placeKey(c),c[1]]));
const countyDistrict = name => ({
  "Chatham County": "Savannah-Chatham County",
  "Spalding County": "Griffin-Spalding County",
  "Upson County": "Thomaston-Upson County",
})[name] || name;
function schoolNames(place) {
  const [id,name] = place;
  if (id.startsWith("050")) return [countyDistrict(name)];
  const own = { Atlanta:"Atlanta Public Schools", Dalton:"Dalton Public Schools", Decatur:"City Schools of Decatur" }[name] || name + " City";
  if (Object.hasOwn(evidence.schools,own)) return [own];
  return (evidence.local[placeKey(place)]?.counties || []).map(k=>countyDistrict(countyNames.get(k))).filter(Boolean);
}
const jurisdiction = (place) => evidence.local[placeKey(place)]?.body || place[1];
function schoolRecord(place) {
  const districts = schoolNames(place).filter(n=>Object.hasOwn(evidence.schools,n));
  if (!districts.length) return `<section id="placeSchool" tabindex="-1">${note("No school district spending is linked to this place.")}</section>`;
  const county = place[0].startsWith("160") && districts[0].endsWith(" County");
  return `<section id="placeSchool" tabindex="-1"><h2>School spending per student</h2>
    <p class="muted">2024–25 school year. Selected costs per full-time equivalent student.</p>
    ${county ? note("These are county school system figures. City boundaries do not establish school attendance zones.") : ""}
    ${districts.map(n=>{
      const d=evidence.schools[n];
      return `<h3 translate="no">${esc(n)}</h3>${bars([["Instruction",d.instruction],["Transportation",d.transportation],
        ["School administration",d.school_administration]].map(([label,x])=>[label,x,usd(x)]),Math.max(...Object.values(d)))}`;
    }).join("")}
    <div class="links">${link("https://georgiacivicdata.org/api/datasets/education/k12_expenditures","Georgia Civic Data · School spending")}
      ${link("https://goews.georgia.gov/dashboards-data-report-card/downloadable-data","State education data")}
      ${districts.includes("Troup County") ? link("https://www.troup.org/departments/about-finance/budget-information","Troup school budgets") : ""}</div></section>`;
}
function placeBudget(k, data) {
  const budgetPortal = "https://ted.cviog.uga.edu/financial-documents/budget_docs?government_entity%5B%5D=",
    series = Object.entries(data.spent || {}).reverse(),
    high = Math.max(1, ...series.map(([,n]) => n)),
    docs = data.budget ? link(budgetPortal+data.budget+"&field_report_type_target_id=13","Budget documents") + link(budgetPortal+data.budget+"&field_report_type_target_id=16","Financial reports") : "",
    plan = k === "1355020" ? `<h3>2026 general fund budget</h3><p><b>${usd(43437467)}</b></p>` +
      bars([["General government",12283959],["Public safety",20742701],["Public works",4987308],["Community development",4242629],["Other services",1180870]].map(([label,n])=>[label,n,usd(n)]),43437467) +
      link("https://newnanga.gov/ArchiveCenter/ViewFile/Item/159#page=14","City budget ordinance, PDF page 14")
      : k === "1304000" ? `<h3>2027 general fund budget</h3><p>About $994.6 million.</p>${link("https://citycouncil.atlantaga.gov/Home/Components/News/News/4564/","Atlanta City Council budget vote")}` : "";
  return `<section id="placeBudget" tabindex="-1"><h2>Budget and spending</h2>${plan}
    <div class="links">${docs}</div>${docs ? `<p class="muted">University of Georgia archive. Available years vary by government.</p>` : ""}
    ${series.length ? `<h3>Reported spending</h3><p class="lead"><b>${usd(series[0][1])}</b> · <span>Fiscal year</span> ${series[0][0]}</p>
      <p class="muted">All reported functions and funds, in dollars of that year. A budget authorizes spending. These figures show reported expenditures.</p>
      <details><summary>Spending by year</summary>${bars(series.map(([y,n])=>[y,n,usd(n)]), high)}
      <p class="muted">Missing years are omitted. Amounts are not adjusted for inflation.</p></details>
      <div class="links">${link("https://georgiacivicdata.org/api/datasets/public_finance/local_government_expenditures","Georgia Civic Data · Local expenditures")}${link("https://dca.georgia.gov/community-assistance/government-authority-reporting/report-local-government-finance-rlgf", "Georgia Department of Community Affairs")}</div>` :
      note("No spending total is available for this place. Some Census places have no separate municipal government.")}
    </section>`;
}
function decisionRows(meetings, filter = "", count = 10) {
  state.decisions = meetings;
  const matches = meetings.flatMap(([date, source, actions]) =>
    actions.filter(([title, motion]) => hits(words(title+" "+motion),filter)).map(action => [date,source,action]));
  return `<p class="muted" role="status">${plural(matches.length, "motion")}</p><div class="rows">${matches.slice(0,count).map(([date,source,[title,motion,passed,yes,no,page]]) =>
    row(day(date),title,`<span ${page ? "" : 'translate="no"'}>${esc(motion)}</span> · <b>${passed ? "Passed" : "Failed"}</b> ${yes==null ? "<span>Unanimous</span>" : `${yes}–${no}`}` +
      (source.includes("troupcountyga") ? `<div><b>Yea</b> ${["county2","county4","county3",...(!no ? ["county1"] : [])].map(id=>profile(id)).join(", ")}${no ? ` · <b>Nay</b> ${profile("county1")}` : ""}</div>` : ""),
      link(source+(page ? "#page="+page : ""),page ? "Minutes, page "+page : "Meeting minutes")).replace("<h3>",'<h3 translate="no">')).join("")}</div>
      ${matches.length>count ? btn("Show more motions",`drawDecisions(${count+20})`) : ""}`;
}
function drawDecisions(count) {
  $("townRows").innerHTML = decisionRows(state.decisions, val("motionSearch"), count);
}
function placeGovernment(place, data, k) {
  const local = all.filter(p => p.b === "Local" && current(p) && censusFor(p)?.[0] === place[0]),
    topicRows = D.meet.filter(m => m[1] === jurisdiction(place)),
    records = extraMinutes[k] ? [extraMinutes[k]] : data.meetings,
    agenda = localPortals[k] || data.agenda;
  return `<section id="placeBody" tabindex="-1"><div class="kicker" translate="no">${esc(place[1])}</div><h2>${k.length===5 ? "County government" : "Local government"}</h2>
    ${local.length ? `<details><summary>Listed officials (${local.length})</summary>${local.map(p=>`<p>${profile(p.id)} · <span translate="no">${esc(p.d)}</span></p>`).join("")}</details>` : ""}
    <div class="links">${link(agenda,"Meeting archive")}${data.city ? link(`https://www.gacities.com/gma-cities-districts/${data.city}/${k.slice(2)}`,"City directory and officials") : ""}</div>
    ${k==="1339244" ? "" : `<h3>${k.length===5?"Commission decisions":"Council decisions"}</h3>
    ${records ? `<p class="muted">Selected motions with minutes. The tally is for the motion, which can postpone or reject a proposal.</p>
    ${data.meetings ? `<label class="field"><span>Search motions</span><input id="motionSearch" type="search" oninput="drawDecisions()"></label>` : ""}
    <div id="townRows">${decisionRows(records)}</div>${data.meetings ? cite("Local meeting records via VoteGA") : ""}` :
    note("No verified motions are indexed here yet. This does not mean the governing body took no action.")}`}
    ${route === "community" && topicRows.length ? `<h3>Meetings that mention tracked topics</h3><p class="muted">A mention alone does not show a vote.</p>
    <div class="rows">${topicRows.slice(0,3).map(meetRow).join("")}</div>${pageLink("local","All meeting records",{place:place[0]})}` : ""}</section>`;
}
function placeRecords(place) {
  const k = placeKey(place), data = evidence.local[k] || {};
  if (k==="13") return `<section>${note("Choose a city, town or county to see its local records.")}${pageLink("audits","State audits")}</section>`;
  const jump = (label,id) => btn(label,`$('${id}').focus();$('${id}').scrollIntoView()`);
  return `<section class="place-heading"><div class="kicker">Local records</div><h2 translate="no">${esc(place[1])}</h2>
    <div class="chips">${jump("Budget and spending","placeBudget")}${jump(k.length===5?"County government":"Local government", k==="1339244"?"placeCouncil":"placeBody")}${jump("Schools","placeSchool")}</div></section>
    ${placeBudget(k,data)}${k==="1339244" ? hogansvilleRecords() : ""}${placeGovernment(place,data,k)}${schoolRecord(place)}
    <div class="links">${pageLink("schools","School districts",{place:place[0]})}${pageLink("sources","Sources and limits")}</div>`;
}
