/* The current session and one page per bill. Bills after 2025–26 come from live/bills.json, loaded only here. */
let sessions = null,
  sessionLoad = null;
function loadSessions() {
  return (sessionLoad ??= (async () => {
    let data = {};
    if (location.protocol.startsWith("http"))
      try {
        const r = await fetch("live/bills.json", { cache: "no-cache", signal: AbortSignal.timeout(20000) });
        if (r.ok) data = await r.json();
      } catch (e) {
        console.warn("Session bills did not load", e);
      }
    sessions = Array.isArray(data?.sessions) ? data.sessions : [];
  })());
}
// Draw at once, then again when the bills arrive, unless the reader has moved on.
function withSessions() {
  if (sessions) return;
  const at = location.hash;
  loadSessions().then(() => {
    if (location.hash === at && !detail.open) refresh();
  });
}
const waiting = `<p class="muted" role="status">Loading bills…</p>`;

/* Dates. Georgia time decides what “today” is, wherever the reader is. */
const todayGa = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const weekdayDate = (s) => {
  const [y, m, d] = s.split("-");
  return new Date(+y, m - 1, +d).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
};
// The Georgia Constitution has lawmakers meet on the second Monday in January.
function convening(today) {
  for (let y = +today.slice(0, 4); ; y++) {
    const first = new Date(y, 0, 1).getDay(),
      s = `${y}-01-${String(((8 - first) % 7) + 8).padStart(2, "0")}`;
    if (s >= today) return s;
  }
}
const biennium = (slug) => parseInt(slug) - ((parseInt(slug) + 1) % 2);
const sessionName = (slug) => (slug.includes("-ss") ? parseInt(slug) + " special session" : slug.replace(/^(\d{4})-\d\d(\d\d)$/, "$1–$2") + " session");

/* What stage of the year it is, from the legislative calendar */
function calendar(today = todayGa()) {
  const s = sessions?.[0],
    days = [...new Map([...(s?.days.lower || []), ...(s?.days.upper || [])].map(([n, d]) => [d, n]))].sort((a, b) => a[0].localeCompare(b[0])),
    ahead = days.filter((d) => d[0] >= today),
    next = convening(today),
    regular = s && !s.slug.includes("-ss");
  // Early in January the chambers meet before they publish a calendar.
  const opened = today.slice(5) < "02-01" && !next.startsWith(today.slice(0, 4));
  return {
    s,
    regular,
    ahead,
    next,
    opened: opened && !ahead.length,
    cross: regular && ahead.find((d) => d[1] === 28)?.[0],
    last: ahead.at(-1),
    // Bills carry over from the first year of a two-year term to the second, and never further.
    alive: !!s && (ahead.length > 0 || opened || (regular && biennium(s.slug) === biennium(next))),
  };
}

/* One shape for bills from the snapshot and from updates */
const fromSnapshot = (x) => {
  const [kind, label, lead, sum, plain] = billInfo(x[0]);
  return { s: "2025-2026", id: x[0], title: x[1], kind, label: label || x[2], when: x[3], sum, plain, by: x[5], leads: lead ? [lead] : [], url: x[4], text: x[6], steps: [], deadline: "", at: [], origin: x[0][0] === "S" ? "upper" : "lower" };
};
const fromUpdate = (s, x) => ({ s, id: x[0], title: x[1], kind: x[2], label: x[3], when: x[4], sum: x[5], plain: "", by: x[6], leads: x[7] === 1 ? x[6].slice(0, 1) : [], url: x[8], text: x[9], steps: x[10], deadline: x[12], at: x[13], origin: x[14] });
function findBill(s, id) {
  if (s === "2025-2026") {
    const x = D.bills.find((b) => norm(b[0]) === norm(id));
    return x && fromSnapshot(x);
  }
  const x = sessions?.find((y) => y.slug === s)?.bills.find((b) => norm(b[0]) === norm(id));
  return x && fromUpdate(s, x);
}
// The session a Georgia roll call’s bill belongs to. Special-session bills end in EX.
const billSession = (v, id) => {
  const start = sessionStart(v);
  return /special/.test(v.k) && /EX$/.test(id) ? parseInt(v.k) + "-ss" : start + "-" + (start + 1);
};
const billLink = (s, id, label = "About this bill", cls = "source") => pageLink("bill", label, { id, s }, cls);
const voteBillLink = (v) => (v.b.startsWith("GA") && sessionStart(v) >= 2025 && billOf(v) ? billLink(billSession(v, billOf(v)), billOf(v)) : "");
const isLaw = (b) => /^[HS]B/.test(b.id) || /-\s?CA$/.test(b.title);
const kinds = {
  floor: "Waiting for a floor vote",
  committee: "In committee",
  agreement: "Passed both chambers, final version pending",
  governor: "On the governor’s desk",
  signed: "Became law",
  vetoed: "Vetoed",
  adopted: "Adopted resolution",
  lost: "Lost on the floor",
  "died-floor": "Ended without a final vote",
  "died-committee": "Ended in committee",
};
const nowRow = (b) =>
  row(
    day(b.when),
    b.id + ": " + b.title,
    `${tag(kinds[b.kind] || b.label)} ${["signed", "vetoed", "adopted"].includes(b.kind) ? "" : esc(b.label.replaceAll(" · ", ". "))}`,
    billLink(b.s, b.id, "What it means for you") + link(b.text, "Full text"),
  );

/* What’s happening now */
const schedules = () => link("https://www.legis.ga.gov/schedule/house", "House meeting schedule") + link("https://www.legis.ga.gov/schedule/senate", "Senate meeting schedule");
const weighIn = (b) => {
  const side = b && b.at.length && (b.origin === "upper") === !b.steps.slice(2).some((x) => x[0] !== "ahead") ? 1 : 0,
    committee = b?.kind === "committee" && b.at[side];
  return `<ol class="steps"><li><b>Find where the bill is.</b> ${committee ? `This one is in the ${side ? "Senate" : "House"} committee on ${esc(committee)}.` : "Most changes happen in committee, before the full chamber votes. Each bill’s page here names its committee."}</li>
 <li><b>Ask to speak at the hearing.</b> Call the committee chair’s office and ask how to sign up. Many committees put out a sign-up sheet in the room shortly before the meeting. Plan on about three minutes, and bring printed copies of what you want to say.</li>
 <li><b>Contact your own legislators.</b> ${pageLink("people", "Find them by ZIP code")} and use the phone or email on their page. Give the bill number, what you want, and that you live in the district.</li>
 <li><b>Watch.</b> Full committee meetings and floor sessions are streamed on the General Assembly’s website. Meetings can move or be canceled the same day, so check the schedule first.</li></ol>
 <div class="links">${schedules()}</div>${cite("Georgia Council on Developmental Disabilities testimony guide, and The Atlanta Journal-Constitution guide to the 2025 session")}<div class="links">${link("https://gcdd.org/images/public_policy/2018/Legislative_Testimony_Training_2018.pdf", "Testimony guide (PDF)")}${link("https://ajc.com/politics/your-guide-to-the-2025-session-of-the-legislature/TCOCVX3UDFBGZNVFK7T457FTGI", "Session guide")}</div>`;
};
function hearingRows(today) {
  const list = (live.upcoming || []).filter((x) => x.kind === "hearing" && x.date >= today);
  if (!list.length)
    return `<p>We have no committee meetings on file right now. The official schedules are always the most current.</p><div class="links">${schedules()}</div>`;
  const s = sessions?.[0]?.slug || "";
  const one = (x) =>
    row(
      `${day(x.date)}${x.time ? ", " + x.time : ""}`,
      x.title,
      `${esc(x.chamber.replace("GA", "Georgia"))}${x.place ? ". " + esc(x.place) : ""}${x.bills?.length ? `<div>Bills listed: ${x.bills.map((id) => (findBill(s, id) ? billLink(s, id, id, "") : esc(id))).join(", ")}</div>` : ""}`,
      link(x.agenda, "Agenda") + link(x.url, "Official schedule"),
    );
  return `<div class="rows">${list.slice(0, 8).map(one).join("")}</div>${list.length > 8 ? `<details><summary>${num(list.length - 8)} more meetings</summary><div class="rows">${list.slice(8).map(one).join("")}</div></details>` : ""}<p class="muted">Meetings change often. Confirm on the official schedule before you go.</p>${cite("Georgia General Assembly schedule, via Open States")}`;
}
function nowPage() {
  const today = todayGa(),
    c = calendar(today),
    opening = convening(today),
    fresh2 = !c.regular || biennium(c.s.slug) !== biennium(opening);
  const facts = c.ahead.length
    ? [
        fact(c.ahead[0][0] === today ? "In session today" : "Next day in session", day(c.ahead[0][0]), c.regular ? `Legislative day ${c.ahead[0][1]} of 40` : `Day ${c.ahead[0][1]} of the special session`),
        ...(c.cross ? [fact("Crossover Day", day(c.cross), "The usual last day for a bill to pass its first chamber")] : []),
        fact("Last scheduled day", day(c.last[0]), "The calendar can change"),
      ]
    : c.opened
      ? [fact("In session", "Calendar pending", "Lawmakers have convened. Their list of meeting days is not in our records yet.")]
      : [fact("Next session opens", day(opening), "The second Monday in January, set by the state constitution"), fact("Length", "40 days", "Legislative days, usually spread from January to early April")];
  const status = c.ahead.length || c.opened
    ? "Georgia lawmakers are meeting this season. Here is what is waiting for a vote and how to have your say first."
    : `Georgia lawmakers are not in session. They return on ${weekdayDate(opening)}.${fresh2 ? " That starts a new two-year term, so every bill from the last one has ended and must be filed again with a new number." : " Bills that did not pass this year are still alive and can move again."}`;
  const own = sessions?.length ? c.s.bills.map((x) => fromUpdate(c.s.slug, x)) : [],
    soon = (k) => own.filter((b) => b.kind === k && (k !== "floor" || isLaw(b))).sort((a, b) => (k === "governor" ? a.deadline.localeCompare(b.deadline) : 0) || b.when.localeCompare(a.when));
  const block = (list, none) =>
    !sessions
      ? waiting
      : list.length
        ? `<div class="rows">${list.slice(0, 6).map(nowRow).join("")}</div>${list.length > 6 ? `<details><summary>${num(list.length - 6)} more</summary><div class="rows">${list.slice(6).map(nowRow).join("")}</div></details>` : ""}`
        : note(none);
  const off = "None. Lawmakers are not in session.";
  state.now = own;
  const who = scope && P[scope];
  return `<p class="lead">${status}</p><div class="factsheet">${facts.join("")}</div>
 <section><h2>Waiting for a floor vote</h2><p class="muted">Out of committee and ready for the full House or Senate. Newest action first. Not every one gets a vote.</p>${block(soon("floor"), c.alive ? "None in our records right now." : off)}</section>
 <section><h2>On the governor’s desk</h2><p class="muted">The governor can sign, veto, or let a bill become law without a signature. Soonest deadline first.</p>${block(soon("governor"), c.alive ? "None in our records right now." : off)}</section>
 <section><h2>Hearings coming up</h2>${hearingRows(today)}</section>
 <section id="weigh"><h2>How to comment before the vote</h2>${weighIn()}</section>
 <section><h2>${c.s ? `Every bill in the ${sessionName(c.s.slug)}` : "Every bill"}</h2>${
   !sessions
     ? waiting
     : own.length
       ? `${who ? `<div class="note">Showing bills sponsored by <b>${profile(who.id)}</b>. ${pageLink("now", "Show everyone’s")}</div>` : ""}<div class="filters"><label class="field grow"><span>Search</span><input id="nq" type="search" value="${esc(args.get("q") || "")}" placeholder="Bill number or topic" oninput="drawNow(12)"></label>${pick("nk", "Status", [["", "Any status"], ...Object.entries(kinds).filter(([k]) => own.some((b) => b.kind === k))], args.get("s") || "", "drawNow(12)")}${pick("ni", "Issue", [["", "All issues"], ...issues.map(([k, n]) => [k, n])], args.get("i") || "", "drawNow(12)")}</div><div class="count"><b id="ncount" role="status"></b></div><div id="nlist"></div>${cite("Georgia General Assembly via VoteGA")}`
       : note("Bills from the new session appear here after the site’s daily update.")
 }<p>${pageLink("bills", "Bills from the 2025–26 session")}</p></section>`;
}
function drawNow(n) {
  if (!$("nlist")) return;
  const q = val("nq"),
    k = val("nk"),
    issue = issues.find((x) => x[0] === val("ni"));
  const a = state.now
    .filter((b) => (!k || b.kind === k) && (!scope || b.by.includes(scope)) && (!issue || issue[2].test(b.title)) && (!q.trim() || (usBill.test(norm(q)) ? norm(b.id) === norm(q) : hits(words(b.id + " " + b.title), q))))
    .sort((x, y) => isLaw(y) - isLaw(x) || y.when.localeCompare(x.when));
  $("ncount").textContent = plural(a.length, "result");
  $("nlist").innerHTML = (a.length ? `<div class="rows">${a.slice(0, n).map(nowRow).join("")}</div>` : note("No bills match. Try fewer words.")) + (a.length > n ? btn(`Show more (${num(a.length - n)} left)`, `drawNow(${n + 24})`, "wide") : "");
  remember({ id: scope, q: q.trim(), s: k, i: val("ni") });
}
function startNow() {
  withSessions();
  drawNow(12);
}
// Shown on the home page.
function nowTeaser() {
  const today = todayGa(),
    next = (live.upcoming || []).filter((x) => x.kind === "floor" && x.date >= today)[0]?.date || convening(today),
    meets = (live.upcoming || []).filter((x) => x.kind === "hearing" && x.date >= today).length;
  return `<section><div class="head"><h2>What’s happening now</h2>${pageLink("now", "See the session")}</div><p class="lead">Georgia lawmakers next meet on ${weekdayDate(next)}.${meets ? ` ${plural(meets, "committee meeting")} on the schedule.` : ""} See what is up for a vote and how to comment first.</p></section>`;
}

/* What this bill means for you */
// Titles of local bills open with the place they cover.
const localPlace = (t) => /^([^;]*\b(?:County|City of|Town of)\b[^;]*);/.exec(t)?.[1].replace(/^(.*), (City|Town) of$/, "$2 of $1");
function sideList(title, rows) {
  return `<div><h3>${title}</h3>${rows
    .map(([q, who, role, source, when, url]) => `<blockquote><p>“${esc(q)}”</p><footer><b>${profile(billSpeakers[who],who)}</b><span>${esc(role)}</span>${link(url, source + (when ? ", " + day(when) : ""))}</footer></blockquote>`)
    .join("")}</div>`;
}
function billPage() {
  const s = args.get("s") || "2025-2026",
    id = (args.get("id") || "").toUpperCase(),
    b = findBill(s, id);
  const wrap = (html) => `<div class="wrap page">${html}</div>`;
  if (!b && s !== "2025-2026" && !sessions) return wrap(`<h1>${esc(id || "Bill")}</h1>${waiting}`);
  if (!b)
    return wrap(`<h1>${id ? "We couldn’t find that bill" : "What a bill means for you"}</h1><p class="lead">${id ? `${esc(id)} is not in our records for the ${esc(sessionName(s))}. Bill numbers restart every two years, so check the session.` : "Pick a bill to see what it would do, who it affects, what it costs and what each side says."}</p><div class="links">${pageLink("now", "Current session")}${pageLink("bills", "Bills from 2025–26")}</div><h2>Bills with arguments from both sides</h2><div class="rows">${argued()}</div>`);
  const x = billPages[s + "|" + b.id] || {},
    what = b.plain || x.what,
    place = localPlace(b.title),
    tags = issues.filter((i) => i[2].test(b.title)).map((i) => i[1]),
    votes = D.votes.filter((v) => v.b.startsWith("GA") && sessionStart(v) === biennium(s) && v.docs.some((d) => norm(d[0]) === norm(b.id)) && billSession(v, b.id) === s),
    c = calendar(),
    alive = c.alive && c.s?.slug === s && ["floor", "committee", "agreement", "governor"].includes(b.kind),
    veto = s === "2025-2026" && R.governor.vetoes.find((v) => v[1] === b.id),
    leads = b.leads.map((k) => P[k]).filter(Boolean),
    ai = `<small class="muted">${x.basis === "news" ? "Written by AI from news reports of the final bill, linked below." : "Written by AI from the official title and abstract."} It may miss details. The official text decides.</small>`;
  const steps = b.steps.length === 6 ? (b.origin === "upper" ? ["Senate committee", "Senate vote", "House committee", "House vote", "Final version", "Governor"] : ["House committee", "House vote", "Senate committee", "Senate vote", "Final version", "Governor"]) : ["Filed", "Adopted"];
  const states = { done: "Done", current: "Now", stopped: "Stopped", ahead: "" };
  return wrap(`<div class="crumb">${s === "2025-2026" ? pageLink("bills", "Bills from 2025–26", {}, "") : pageLink("now", "Current session", {}, "")}</div>
 <h1>${esc(b.id)}</h1>
 <p class="gist"><b>${esc(b.title)}</b></p>
 <p>${tag(s === "2025-2026" ? billStage([b.id]) : kinds[b.kind] || b.label)} ${esc(sessionName(s))}. Latest action ${day(b.when)}.${leads.length ? ` Lead sponsor: ${leads.map((p) => pageLink("official", p.n, { id: p.id }, "")).join(", ")}${leads[0].p ? `, ${esc(leads[0].p)}` : ""}.` : ""}</p>
 <div class="tools">${link(b.text, "Full text")}${link(b.url, "Official history")}${btn("Share", "share(this)")}</div>
 <section><h2>What it does</h2>${what ? `<p class="gist">${esc(what)}</p>${ai}` : ""}${b.sum ? (what ? `<details class="inline"><summary>Official summary</summary><p>${esc(b.sum)}</p></details>` : `<p><b>Official summary.</b> ${esc(b.sum)}</p><p class="muted">No plain-English version yet. This is the bill’s own legal wording, which our source cuts at 500 characters.</p>`) : what ? "" : `<p>Our source has no summary for this measure. Read the full text for details.</p>`}</section>
 <section><h2>Who it affects</h2>${x.who ? `<p>${esc(x.who)}</p>${ai}` : place ? `<p>This looks like a local measure for <b translate="no">${esc(place)}</b>. It mainly affects people who live, work or own property there.</p>` : `<p>We have not written this part yet.${tags.length ? " The official title touches the topics below." : ""}</p>`}${tags.length ? `<p>${tags.map((t) => tag(t)).join(" ")}</p>` : ""}</section>
 <section><h2>What it costs</h2>${x.cost ? `<p>${esc(x.cost[0])}</p><div class="links">${link(x.cost[2], x.cost[1])}</div>` : `<p>We have no official cost estimate on file for this bill. That does not mean it is free. The state publishes estimates, called fiscal notes, for some bills.</p><div class="links">${link("https://opb.georgia.gov/budget-information/fiscal-notes/" + (s === "2025-2026" ? "2025-2026-regular-session" : ""), "Look for a state fiscal note")}</div>`}</section>
 <section><h2>What each side says</h2>${x.sides ? `<p class="muted">Their own words, the same number from each side. We don’t check or endorse the claims.</p><div class="two sides">${sideList("In favor", x.sides.for)}${sideList("Against", x.sides.against)}</div>` : `<p>We have not collected statements from both sides yet, so we show none. One side alone would not be fair.</p>`}${veto?.[3] ? `<h3>Why the governor vetoed it</h3><blockquote><p>${esc(veto[3])}</p><footer>${link(veto[4], "Governor’s veto messages")}</footer></blockquote>` : ""}</section>
 <section><h2>Where it stands</h2><p>${esc(b.label.replaceAll(" · ", ". "))}.</p>${b.steps.length ? `<ol class="path">${b.steps.map(([st, head, more], i) => `<li class="${Object.hasOwn(states, st) ? st : ""}"><small>${steps[i] || ""}</small><b>${head === "—" ? "Not reached" : esc(head)}</b><span>${st === "ahead" ? "" : esc(states[st] || "")}${more ? ". " + esc(more.replaceAll(" · ", ". ")) : ""}</span></li>`).join("")}</ol>` : ""}</section>
 <section><h2>How lawmakers voted</h2>${votes.length ? `<div class="votes">${votes.map((v) => voteRow(v)).join("")}</div>` : `<p>No recorded floor vote in our files.</p>`}${cite("Georgia General Assembly via VoteGA")}</section>
 ${alive ? `<section><h2>How to comment before the vote</h2>${weighIn(b)}</section>` : ""}
 <p>${pageLink("fix", "Report a correction")}</p>`);
}
const argued = () =>
  Object.keys(billPages)
    .filter((k) => billPages[k].sides)
    .map((k) => findBill(...k.split("|")))
    .filter(Boolean)
    .sort((a, b) => b.when.localeCompare(a.when))
    .map(nowRow)
    .join("");
function startBill() {
  const s = args.get("s") || "2025-2026";
  if (s !== "2025-2026" || !args.get("id")) withSessions();
  const b = args.get("id") && findBill(s, args.get("id"));
  if (b) document.title = `${b.id}: ${b.title} · Georgia Record`;
}
// Added to the scorecard of sitting state legislators once a session has opened after 2025–26.
const newBills = (p) => (p.b.startsWith("GA") && current(p) && todayGa() >= "2027-01-11" ? " " + pageLink("now", "Bills this session", { id: p.id }) : "");
