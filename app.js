"use strict";
const $ = (id) => document.getElementById(id),
  main = $("main"),
  detail = $("detail"),
  inside = $("inside");
const pages = {
  home: "Home",
  people: "Find officials",
  compare: "Compare two officials",
  my: "Saved officials and votes",
  alerts: "Email alerts",
  votes: "Votes",
  unity: "Common ground and divides",
  voice: "Your voice",
  now: "What’s happening now",
  bill: "What this bill means for you",
  bills: "Georgia bills",
  budget: "State budget bills",
  orders: "Executive orders",
  statefinance: "Georgia campaign money",
  rates: "Utility rate decisions",
  audits: "State audits",
  money: "Federal campaign money",
  trades: "Stock trades",
  ethics: "Disclosures and lobbying",
  ballot: "Ballot guide",
  elections: "Election results",
  community: "Community and local spending",
  local: "Local meeting records",
  schools: "School districts",
  sources: "Sources and limits",
  claims: "Promises",
  check: "Is this true?",
  changes: "Position changes",
  fix: "Report a correction",
  official: "Official dashboard",
  report: "Report card",
  more: "All pages",
};
// Seven top-level sections. Related pages appear as tabs under the heading.
const sections = [
  ["Officials", ["people", "check", "changes", "compare", "my", "alerts"]],
  ["Votes", ["votes", "unity", "rates", "voice"]],
  ["Bills", ["now", "bills", "budget", "orders"]],
  ["Money", ["money", "statefinance", "trades", "ethics", "audits"]],
  ["Elections", ["ballot", "elections"]],
  ["Local", ["community", "local", "schools"]],
  ["About", ["sources", "claims", "fix"]],
];
const shortNames = {
  people: "Find",
  compare: "Compare",
  my: "Saved",
  alerts: "Email alerts",
  votes: "All votes",
  unity: "Common ground",
  voice: "Your voice",
  now: "This session",
  bills: "2025–26 bills",
  budget: "Budget bills",
  orders: "Executive orders",
  statefinance: "Georgia campaigns",
  audits: "State audits",
  rates: "Utility rates",
  money: "Federal campaigns",
  trades: "Stock trades",
  ethics: "Disclosures",
  ballot: "Ballot guide",
  elections: "Results",
  community: "Community",
  local: "Meetings",
  schools: "Schools",
  sources: "Sources",
  claims: "Promises",
  check: "Is this true?",
  changes: "Position changes",
  fix: "Corrections",
};
const names = {
  Y: "Yea",
  N: "Nay",
  E: "Excused",
  X: "Not voting",
  J: "Jeffries",
  L: "Johnson (LA)",
  P: "Present",
  B: "Paired yea",
  A: "Announced yea",
  D: "Announced nay",
  F: "Paired nay",
};
const offices = {
  "US Senate": "U.S. Senate",
  "US House": "U.S. House",
  "GA Senate": "Georgia Senate",
  "GA House": "Georgia House",
  Statewide: "Statewide office",
  Local: "Local office",
};
const officeOrder = Object.keys(offices);
const topics = {
  "data-center": "Data centers",
  alpr: "License plate readers",
  "land-use": "Land use",
  "local-taxes": "Local taxes",
};
let years = []; // newest first, set from the votes at startup
// Names voters see on the ballot. The roster's formal name stays searchable.
const ballotNames = {
  F000465: "Drew Ferguson IV",
  P000612: "David Perdue",
  H001071: "Jody Hice",
  J000288: "Hank Johnson",
  C001103: "Buddy Carter",
  M001218: "Rich McCormick",
  "ga-psc-4": "Lauren “Bubba” McDonald",
};
// The same person under two source IDs. Reviewed by hand, never matched by name.
// The other Lauren McDonald, Kevin Tanner, Michael Smith and David Clark listings are left separate.
const earlierRecord = {
  "ga-lt-governor": "805",
  "ga-secretary-of-state": "875",
  "ga-agriculture-commissioner": "804",
  "ga-psc-1": "787",
  W000788: "4919",
};
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const num = (n) => Number(n).toLocaleString("en-US"),
  plural = (n, one, many = one + "s") => num(n) + " " + (n === 1 ? one : many),
  usd = (n) =>
    n === "" || n == null ? "Unreported" : "$" + num(Math.round(Number(n)));
const usdShort = (n) =>
  "$" +
  Number(n).toLocaleString("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  });
const day = (s) => {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || "");
  return m
    ? new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : s || "Date unavailable";
};
const link = (u, n) =>
  /^https?:\/\//i.test(u) &&
  !/(?:github\.com|githubusercontent\.com|\.(?:json|csv|zip)(?:[?#]|$))/i.test(
    u,
  )
    ? `<a class="source" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(n)}<span class="ext" aria-hidden="true"> ↗</span></a>`
    : "";
function pageLink(route, label, params = {}, cls = "source") {
  if (route === "official" && params.id) params = { ...params, id: primaryId(params.id) };
  const q = new URLSearchParams(params).toString();
  return `<a href="#${esc(route + (q ? "?" + q : ""))}" class="${cls}">${esc(label)}</a>`;
}
const btn = (s, fn, cl = "", more = "") =>
  `<button type="button" class="${cl}" onclick="${esc(fn)}" ${more}>${esc(s)}</button>`;
const note = (s) => `<div class="note">${s}</div>`,
  tag = (s, cl = "") => `<span class="tag ${cl}">${esc(s)}</span>`;
const norm = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
// Space-separated words, so "ossoff jon" and "house 54" both match.
const words = (s) =>
  " " +
  String(s || "")
    .normalize("NFD")
    .toLowerCase()
    .replace(/[\u0300-\u036f.'’“”"]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim() +
  " ";
const hits = (hay, q) =>
  words(q)
    .trim()
    .split(" ")
    .every(
      (t) =>
        !t ||
        hay.includes(/^\d{1,3}$/.test(t) ? ` ${t} ` : " " + t) ||
        (inEnglish(t) && hay.includes(" " + inEnglish(t))),
    );
const pick = (id, label, a, v, fn = "query()") =>
  `<label class="field"><span>${esc(label)}</span><select id="${id}" onchange="${fn}">${a
    .map((o) => (Array.isArray(o) ? o : [o, o]))
    .map(
      ([k, t]) =>
        `<option value="${esc(k)}" ${k === v ? "selected" : ""}>${esc(t)}</option>`,
    )
    .join("")}</select></label>`;
const val = (id) => $(id)?.value || "";
const cite = (text) => `<div class="muted citation">Source: ${esc(text)}</div>`;

let D,
  R,
  P,
  V,
  all,
  route,
  args = new URLSearchParams(),
  state = {},
  items = [],
  limit = 24,
  choice = {},
  stars = [],
  pair = [],
  storageOK = true,
  scope = "",
  fresh = true,
  shown = "",
  opened = false,
  dirty = false;
const places = new Map(); // scroll position and list length for the Back button
history.scrollRestoration = "manual";

function loadPrefs() {
  try {
    const x = JSON.parse(localStorage.getItem("ga-record-1") || "{}") || {};
    choice = x.choice || {};
    stars = Array.isArray(x.stars) ? x.stars : [];
    pair = Array.isArray(x.pair) ? x.pair.slice(0, 2) : [];
  } catch {
    storageOK = false;
  }
}
function save() {
  try {
    localStorage.setItem(
      "ga-record-1",
      JSON.stringify({ choice, stars, pair }),
    );
  } catch {
    storageOK = false;
    toast("This browser blocks storage. Changes last only until you close the tab.");
  }
}
let toastTimer;
function toast(s) {
  $("toast").textContent = s;
  $("toast").classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("on"), 4000);
}
function menuToggle(open = $("menu").getAttribute("aria-expanded") !== "true") {
  $("menu").setAttribute("aria-expanded", open);
  $("menu").textContent = open ? "Close" : "Menu";
  $("nav").classList.toggle("open", open);
}

/* Routing */
function go(p, q = "", b = "", y = "", id = "") {
  const params = Object.entries({ q, b, y, id }).filter(([, v]) => v),
    h = "#" + p + (params.length ? "?" + new URLSearchParams(params) : "");
  fresh = true;
  if (location.hash === h) render();
  else location.hash = h;
}
document.addEventListener("click", (e) => {
  if (e.target.closest?.('a[href^="#"]')) fresh = true;
});
addEventListener(
  "scroll",
  () => {
    if (shown && !detail.open) places.set(shown, [scrollY, limit]);
  },
  { passive: true },
);
addEventListener("hashchange", () => D && render());
addEventListener("popstate", () => {
  if (!D || location.hash !== shown) return; // hashchange handles page moves
  if (history.state?.vote && V[history.state.vote])
    show("vote", history.state.vote, true);
  else if (detail.open) detail.close();
});
// Keep filters in the address so links, reloads and Back return to the same list.
function remember(params) {
  const kept = Object.entries(params).filter(([, v]) => v);
  const h = "#" + route + (kept.length ? "?" + new URLSearchParams(kept) : "");
  if (h === location.hash) return;
  try {
    history.replaceState(history.state, "", h);
    shown = location.hash;
  } catch {
    /* Some file viewers block address changes. The list still works. */
  }
}
function render(keep = false) {
  const back = !fresh && places.get(location.hash);
  fresh = false;
  if (detail.open) detail.close();
  menuToggle(false);
  const [p, params] = location.hash.slice(1).split("?");
  args = new URLSearchParams(params);
  route = Object.hasOwn(pages, p) ? p : "home";
  scope = Object.hasOwn(P, args.get("id") || "") ? args.get("id") : "";
  state = {};
  limit = back ? back[1] : 24;
  const at = ["official", "report"].includes(route) ? "people" : route === "bill" ? "now" : route,
    section = sections.find((s) => s[1].includes(at));
  $("nav").innerHTML = sections
    .map(
      ([label, list]) =>
        `<a href="#${list[0]}" ${section?.[0] === label ? 'aria-current="true"' : ""}>${label}</a>`,
    )
    .join("");
  $("saved").innerHTML = "Saved" + (stars.length ? `<i> (${stars.length})</i>` : "");
  if (route === "home") main.innerHTML = home();
  else if (route === "official") main.innerHTML = dashboard(P[scope]);
  else if (route === "bill") main.innerHTML = billPage();
  else {
    const tabs =
      section && section[1].length > 1
        ? `<div class="tabs">${section[1].map((k) => `<a href="#${k}" ${k === route ? 'aria-current="page"' : ""}>${shortNames[k]}</a>`).join("")}</div>`
        : "";
    main.innerHTML = `<div class="wrap page"><h1>${pages[route]}</h1>${tabs}<div id="page"></div></div>`;
    if (lists[route]) listPage();
    else $("page").innerHTML = special[route]();
    if (route === "unity") refreshUnity();
    if (route === "now") startNow();
    if (route === "community") showCommunity();
    if (route === "statefinance") filterFunds();
    if (route === "audits") filterAudits();
    if (route === "report" && scope) startReport();
    if (route === "changes") setTimeout(() => $("allchanges") && drawAllChanges(8), 30);
  }
  if (activePlace && route !== "community")
    for (const link of document.querySelectorAll('a[href="#community"]'))
      link.setAttribute("href","#community?place="+activePlace);
  if (route === "official" && scope) startDashboard();
  if (route === "home") startHome();
  main.querySelectorAll("form.finder").forEach(finder);
  document.title =
    (route === "official" && scope ? P[scope].n : route === "report" && scope ? P[scope].n + " report card" : pages[route]) +
    " · Georgia Record";
  if (route === "bill") startBill();
  if (!keep) {
    const shownBefore = opened;
    opened = true;
    shown = location.hash;
    scrollTo(0, back ? back[0] : 0);
    if (shownBefore) main.focus({ preventScroll: true });
    if (history.state?.vote && V[history.state.vote])
      show("vote", history.state.vote, true);
  }
}
function refresh() {
  const y = scrollY;
  render(true);
  scrollTo(0, y);
}

/* People */
function photo(p, big = false) {
  return D.pics[p.id]
    ? `<img class="portrait ${big ? "big" : ""}" src="data:image/webp;base64,${D.pics[p.id]}" alt="">`
    : `<span class="portrait ${big ? "big" : ""}" aria-hidden="true">${esc(
        p.n
          .replace(/[^\p{L}\s]/gu, "")
          .split(" ")
          .filter(Boolean)
          .filter((_, i, a) => i === 0 || i === a.length - 1)
          .map((a) => a[0])
          .join(""),
      )}</span>`;
}
const current = (p) =>
  (p.b === "Local" && p.s !== "Historical") || !p.s || p.s === "Suspended" || p.s === "Incoming";
const status = (p) =>
  p.s === "Historical" ? (p.b === "Statewide" ? "Former official" : "Former member") : p.s === "Listed" ? "" : p.s;
function seat(p) {
  if (p.b === "Statewide")
    return p.d.replace(/Commission - District/, "Commission, District");
  if (p.b === "Local") return p.d.trim().replace(" · ", ", ");
  return offices[p.b] + (p.d ? ", District " + p.d : "");
}
const card = (p, extra = "", display = p) =>
  `<a class="person" href="#official?id=${p.id}">${photo(p)}<span class="who"><b>${esc(p.n)}</b><span>${esc(seat(display))}</span><small>${partyBadge(display === p ? p.p : display.party)}${status(p) ? " · " + esc(status(p)) : ""}${stars.includes(p.id) ? " · Saved" : ""}</small>${extra ? `<small class="share">${esc(extra)}</small>` : ""}</span></a>`;
const grid = (a) => `<div class="people">${a.map((p) => card(p)).join("")}</div>`;

/* Search box with suggestions. Used in the header, on the home page and in empty states. */
function finder(form, i) {
  const id = "find" + (form.id || "main" + i);
  form.innerHTML = `<input id="${id}" type="search" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="${id}list" aria-label="Search by ZIP code or name" placeholder="ZIP code or name" autocomplete="off" autocapitalize="words" enterkeyhint="search"><button>Search</button><ul id="${id}list" role="listbox" hidden></ul>`;
  const input = form.querySelector("input"),
    list = form.querySelector("ul");
  let at = -1,
    found = [];
  const close = () => {
    list.hidden = true;
    at = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  };
  const mark = () => {
    [...list.children].forEach((el, k) =>
      el.setAttribute("aria-selected", k === at),
    );
    if (at >= 0) input.setAttribute("aria-activedescendant", id + "o" + at);
  };
  const open = (p) => {
    close();
    input.value = "";
    go("official", "", "", "", p.id);
  };
  input.oninput = () => {
    const q = input.value.trim();
    if (!D || q.length < 2 || /^\d/.test(q)) return close();
    found = findPeople(q).slice(0, 7);
    at = -1;
    if (!found.length) return close();
    list.innerHTML = found
      .map(
        (p, k) =>
          `<li id="${id}o${k}" role="option" aria-selected="false" data-k="${k}">${photo(p)}<span><b>${esc(p.n)}</b><small>${esc([seat(p), status(p)].filter(Boolean).join(" · "))}</small></span></li>`,
      )
      .join("");
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };
  input.onkeydown = (e) => {
    if (e.key === "Escape") return close();
    if (list.hidden || !["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    at = (at + (e.key === "ArrowDown" ? 1 : -1) + found.length) % found.length;
    mark();
  };
  input.onblur = () => setTimeout(close, 150);
  list.onpointerdown = (e) => e.preventDefault();
  list.onclick = (e) => {
    const li = e.target.closest("li");
    if (li) open(found[li.dataset.k]);
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (at >= 0 && !list.hidden) return open(found[at]);
    if (!q || !D) return input.focus();
    close();
    input.blur();
    if (form.id === "topfind") input.value = "";
    go("people", q);
  };
}
const zipOf = (q) => /^\s*(\d{5})(?:-\d{4})?\s*$/.exec(q || "")?.[1];
const listed = (p) => !Object.values(earlierRecord).includes(p.id);
// Current state and federal officials first, then local, then former. Alphabetical within each.
function findPeople(q) {
  const rank = (p) =>
    (words(p.n + " " + (p.formal || "")).includes(words(q).trimEnd()) ? 0 : 3) +
    (p.b === "Local" ? 1 : current(p) ? 0 : 2);
  return all
    .filter((p) => listed(p) && hits(p.hay, q))
    .sort((a, b) => rank(a) - rank(b) || alpha(a, b));
}

/* Votes */
const binary = (v) => v === "Y" || v === "N";
const castBy = (p, v) => v.v[p.id] ?? v.v[earlierRecord[p.id]];
// Checked once per vote, because dashboards ask about the same votes many times.
const canVote = (v) =>
  (v.binary ??= !(
    /speaker|election of|electing a/i.test(v.q || "") ||
    Object.values(v.v).some((x) => x === "L" || x === "J")
  ));
// Reading aid based only on the motion's wording. First match wins.
const motionGuide = [
  [/speaker|election of|electing a/i, "Named election", "This was a choice between named candidates, not a yes or no question.", "other"],
  [/cloture/i, "End debate", "A yea vote supports limiting debate so the matter can move forward. It is separate from passing a bill or confirming a nominee.", "step"],
  [/previous question/i, "End debate and move to a vote", "A yea vote ends debate and moves to a vote on the pending question.", "step"],
  [/recommit/i, "Send back to committee", "A yea vote sends the measure back to committee, sometimes with instructions.", "step"],
  [/\btable\b/i, "Set aside", "A yea vote sets the matter aside, which usually ends it.", "step"],
  [/proceed/i, "Start considering it", "A yea vote brings the matter up for consideration. It does not pass it.", "step"],
  [/discharge/i, "Bring out of committee", "A yea vote takes the measure out of committee so the chamber can consider it.", "step"],
  [/remove from/i, "Take off a calendar", "A yea vote removes the measure from the list of local bills to be passed together. It does not decide the measure.", "step"],
  [/adjourn|journal|quorum|call of the house|attendance|instruct|appeal|decision of the chair|point of order|reconsider|refer|postpone/i, "Procedural motion", "This vote concerns how the chamber runs, not the content of a bill.", "step"],
  [/nomination/i, "Confirm a nominee", "A yea vote supports confirming the nominee.", "nominee"],
  [/on (agreeing to )?the amendment|adopt(ion of)? (the )?(committee )?sub/i, "Change the measure", "A yea vote supports this proposed change. The measure itself can still receive a separate vote.", "step"],
  [/veto|objections of the president/i, "Override a veto", "A yea vote supports enacting the measure over a veto.", "final"],
  [/conference|\bccr\b/i, "Approve the House and Senate compromise", "A yea vote accepts the version negotiated between the two chambers.", "final"],
  [/suspend the rules and concur/i, "Accept the other chamber’s version by fast track, which needs two-thirds", "A yea vote accepts changes made by the other chamber under a faster process. More yeas than nays is not enough. It needs two-thirds.", "final"],
  [/concur|agree to (house|senate)/i, "Accept the other chamber’s version", "A yea vote accepts changes made by the other chamber.", "final"],
  [/suspend the rules/i, "Pass by fast track, which needs two-thirds", "A yea vote supports the measure under a faster process. More yeas than nays is not enough. It needs two-thirds.", "final"],
  [/constitutional amendment/i, "Approve a constitutional amendment", "A yea vote supports sending a constitutional change forward.", "final"],
  [/calendar/i, "Pass local bills", "This vote approved measures on the calendar for local bills, which usually affect one city or county.", "final"],
  [/passage by substitute/i, "Pass a rewritten version", "A yea vote supports passage with replacement text. Check the version linked to this motion.", "final"],
  [/passage|^pass/i, "Pass the measure", "A yea vote supports passage in this chamber. The vote alone does not mean the measure became law.", "final"],
  [/adopt|resolution/i, "Adopt the measure", "A yea vote supports adopting the measure in this chamber.", "final"],
];
const guide = (v) =>
  (v.guide ??= motionGuide.find((g) => g[0].test(v.q || "")) || [0, v.q || "Recorded motion", "", "other"]);
const setsRules = (v) => /^providing for (the )?(further )?consideration/i.test(v.docs[0][1]);
const isFinal = (v) => guide(v)[3] === "final" && !setsRules(v);
// Final decisions settled 60 to 40 or closer. The same rule applies to every official.
const isKey = (v) =>
  isFinal(v) && +v.a + +v.z > 0 && Math.abs(v.a - v.z) / (+v.a + +v.z) <= 0.2;
const outcome = (v) =>
  !canVote(v)
    ? "Named election"
    : { Pass: "Passed", Fail: "Failed" }[v.res] || v.res;
const voteTitle = (v) =>
  v.docs.length > 1
    ? plural(v.docs.length, "measure") +
      " in one vote: " +
      v.docs
        .slice(0, 4)
        .map((d) => d[0])
        .join(", ") +
      (v.docs.length > 4 ? "…" : "")
    : v.docs[0][1] || v.docs[0][0] || v.q || "Recorded motion";
const billOf = (v) =>
  v.docs.length === 1 && v.docs[0][1] ? v.docs[0][0] : "";
const pill = (c) =>
  `<span class="pill ${binary(c) ? c : "O"}">${esc(names[c] || "No record")}</span>`;
function splitBar(label, yes, total) {
  return `<div class="psplit"><span>${partyBadge(({Democrats:"Democratic",Republicans:"Republican"})[label],label)}</span>${total ? `<i role="img" aria-label="${label}: ${yes} yea, ${total - yes} nay"><b style="flex:${yes}"></b><u style="flex:${total - yes}"></u></i><small>${num(yes)} yea, ${num(total - yes)} nay</small>` : "<small>No yea or nay votes</small>"}</div>`;
}
// Parties always appear in alphabetical order with the same two vote colors.
function partySplit(v) {
  if (!canVote(v)) return "";
  const r = rowOf(v);
  return `<div class="splits">${splitBar("Democrats", r.d, r.dt)}${splitBar("Republicans", r.r, r.rt)}${r.n > r.dt + r.rt ? splitBar("Others", r.yes - r.d - r.r, r.n - r.dt - r.rt) : ""}</div>`;
}
function voteRow(v, p = null, extra = "") {
  const g = guide(v);
  return `<article class="vote ${p ? "mine" : ""}">${p ? pill(castBy(p, v)) : ""}<div class="what"><button type="button" class="title" onclick="show('vote','${v.id}')">${billOf(v) ? `<span class="bill">${esc(billOf(v))}</span> ` : ""}${esc(voteTitle(v))}</button>
 <div class="meta">${esc(g[1])}${norm(g[1]) !== norm(v.q) ? ` <span class="motion">(${esc(v.q)})</span>` : ""}</div>
 <div class="meta"><b>${esc(outcome(v))}</b>, ${esc(v.a)} to ${esc(v.z)} · ${esc(offices[v.b])} · ${day(v.t)}${choice[v.id] ? " · You chose " + names[choice[v.id]].toLowerCase() : ""}</div>${extra}</div>${partySplit(v)}</article>`;
}

/* Home */
const art = `<svg class="art" viewBox="0 0 480 290" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
<circle cx="273" cy="165" r="140" fill="#f0b23e"/><path fill="#f6cb78" d="M128 132h100l-30 6h-70M318 92h112l-70 7h-42"/>
<g fill="#f7efdc"><path d="M165 290v-88h218v88M59 290v-56h422v56M211 193v-54h124v54"/>
<path fill="#c98d1f" d="M206 135q2-58 67-76 65 18 67 76z"/><path fill="#e0a63a" d="M206 135q2-58 67-76-38 26-36 76z"/><path d="M263 60V43h20v17zM271 43V26h4v17z"/><circle cx="273" cy="22" r="4"/><path d="M201 134h144v8H201z"/>
${Array.from({ length: 9 }, (_, i) => `<path d="M${216 + 13.5 * i} 180v-26q4-7 8 0v26" fill="#1d6b59"/>`).join("")}
<path d="M188 193v-10h170v10zM116 230l157-48 157 48zM148 231h250v9H148z"/><path d="M172 223l101-30 101 30z" fill="#a9c3b7"/>
${Array.from({ length: 11 }, (_, i) => `<path d="M${161 + 21.8 * i} 243v50h11v-50" fill="#0f4a3e"/>`).join("")}
${[70, 92, 114, 136, 396, 418, 440, 462].map((x) => `<path d="M${x} 248h9v18h-9z" fill="#1d6b59"/>`).join("")}</g><path fill="#0a352d" d="M0 290q33-48 81-35 13-40 55-10l16 45M381 290q7-59 39-41 18-45 60-25v66"/></svg>`;
function home() {
  const saved = stars.map((k) => P[k]).filter(Boolean);
  const latest = ["US Senate", "US House", "GA Senate", "GA House"].map((b) =>
    D.votes.find((v) => v.b === b && isFinal(v)),
  );
  return `<section class="hero"><div class="wrap"><div><h1>Follow Georgia’s public officials.</h1><p>Find your representatives by ZIP code or search by name. Compare votes, campaign money and election results since 2017. Open the original records behind the numbers.</p>
 <form class="finder" role="search"></form><p class="try">${pageLink("compare","Compare two officials",{},"")} · ${pageLink("people","Browse former officials",{b:"former"},"")}</p></div>${art}</div></section>
 <div class="wrap">
 ${saved.length ? `<section><div class="head"><h2>Your saved officials</h2>${pageLink("my", "Manage saved")}</div>${grid(saved)}</section>` : ""}
 ${nowTeaser()}
 ${voiceHome()}
 ${alertsHome()}
 <section><div class="head"><h2>Latest final votes</h2>${pageLink("votes", "Search all votes")}</div><p class="lead">The newest decision on a bill or resolution in each chamber. Bars show how Georgia’s members split.</p><div class="votes">${latest.map((v) => voteRow(v)).join("")}</div></section>
 <section><div class="head"><h2>Do the parties agree?</h2>${pageLink("unity", "Explore the votes")}</div><p class="lead">How often most voting Georgia Democrats and most voting Georgia Republicans took the same side since 2017.</p><div id="agree"><p class="muted" role="status">Counting votes…</p></div></section>
 <section><div class="head"><h2>Statewide offices and U.S. Senate</h2>${pageLink("people", "All current officials")}</div>${grid(["ga-governor", "ga-lt-governor", ...all.filter((p) => p.b === "US Senate" && current(p)).map((p) => p.id), "ga-secretary-of-state", "ga-attorney-general"].map(holder))}</section>
 <section><h2>Look something up</h2><div class="doors">${[
   ["check", "Is this true?", "Type something you heard about an official and see the votes, quotes and sources."],
   ["changes", "Position changes", "Where an official’s votes or statements differed, with both sources."],
   ["ballot", "Ballot guide", "Who is running next, side by side, and who was on your 2026 ballot."],
   ["statefinance", "Georgia campaigns", "Search state campaign totals and large PAC gifts."],
   ["rates", "Utility rate decisions", "See what commissioners decided and how it could affect bills."],
   ["audits", "State audits", "Read findings on public money and check the original reports."],
   ["money", "Federal campaign money", "What federal candidates raised and spent, from FEC reports."],
   ["bills", "Georgia bills", "Every bill and resolution from the 2025–26 session, with its status."],
   ["compare", "Compare two officials", "See how often two members of a chamber voted the same way."],
   ["community", "Community and local spending", "Census figures, school spending and selected council decisions."],
   ["trades", "Stock trades", "Transactions reported by Georgia members of Congress."],
 ]
   .map(([k, t, s]) => `<a href="#${k}"><b>${t}</b><span>${s}</span></a>`)
   .join("")}</div></section>
 <section class="fair"><h2>The same rules for everyone</h2><div><p><b>One layout.</b> Every official’s page uses the same order and the same formulas. A section appears whenever we hold records for it.</p><p><b>One score, one meaning.</b> The overall score is voting participation. Everything else is shown as plain counts. We don’t rate, endorse or predict.</p><p><b>Party and vote colors.</b> Blue means Democratic, red Republican and purple independent or another listed party. Vote colors always mean the same thing.</p><p><b>Gaps are stated.</b> When a record is missing we say so. Missing never means zero or wrongdoing.</p></div>${pageLink("sources", "Read how we count")}</section></div>`;
}
function startHome() {
  const target = $("agree");
  setTimeout(() => {
    if (!target.isConnected) return;
    target.innerHTML =
      legend([
        ["same", "Same side"],
        ["tie", "A party was tied"],
        ["split", "Opposite sides"],
      ]) +
      ["GA House", "GA Senate", "US House", "US Senate"]
        .map((ch) => {
          const b = chamberRecords(ch).filter((x) => x.both),
            same = b.filter((x) => x.same).length,
            split = b.filter((x) => x.split).length;
          return `<a class="agree" href="#unity?b=${encodeURIComponent(ch)}"><b>${offices[ch]}${ch.startsWith("US") ? "<small>Georgia’s members only</small>" : ""}</b>${
            b.length
              ? `<span class="stack"><i class="same" style="flex:${same}">${ratio(same, b.length)}</i><i class="tie" style="flex:${b.length - same - split}"></i><i class="split" style="flex:${split}">${ratio(split, b.length)}</i></span><small>${num(b.length)} votes with both parties</small>`
              : `<span class="none">Both Georgia senators have belonged to the same party throughout these records, so there is nothing to compare.</span>`
          }</a>`;
        })
        .join("");
  }, 30);
}
const legend = (a) =>
  `<div class="legend">${a.map(([c, t]) => `<span><i class="${c}"></i>${t}</span>`).join("")}</div>`;

/* Searchable lists */
const lists = {
  people: "Find current and former officials by name, office or district. Select a period to see who served then. ZIP codes show current representation only.",
  votes: "Each roll call counts once. One vote can cover several bills, so open it to read the motion.",
  bills: "Bills and resolutions from Georgia’s 2025–26 regular session, including many that never reached a floor vote.",
  money: "Reports to the Federal Election Commission by Georgia candidates for Congress, including those who lost. Totals include transfers and loans.",
  get trades() { return `Our source lists five Georgia members of Congress. Reports were unavailable for ${profile("M001218")}. Trades may belong to a spouse or child. A filing alone does not establish misconduct.`; },
  local: "Agendas and minutes that mention selected topics. A mention does not mean a policy was adopted.",
  orders: "Governor’s executive orders since 2020.",
  schools: "Search Georgia school districts. A place name does not establish which school serves an address.",
  elections: "Georgia House and Senate races since 2017, selected statewide results and the 2026 ballot. District boundaries change. The same number can represent different voters.",
  budget: "Georgia budget measures from 2025–26. These authorize spending. They do not show what was actually paid.",
};
const placeholders = {
  people: "Name, ZIP code, office or place",
  votes: "Bill number or topic",
  bills: "Bill number or topic",
  budget: "Bill number or topic",
  money: "Candidate name or FEC ID",
  trades: "Member, ticker or company",
  local: "City, county or keyword",
  orders: "Topic or order number",
  schools: "District name",
  elections: "Office, candidate or district number",
};
const billStages = ["Signed by governor", "Vetoed", "Passed a chamber, not enacted", "Did not pass a chamber", "Adopted resolution"];
// The 2025–26 session is over, so every measure has a final outcome.
function billStage(b) {
  const [kind, label] = billInfo(b[0]);
  if (kind === "signed") return billStages[0];
  if (kind === "vetoed") return billStages[1];
  if (kind === "adopted") return billStages[4];
  return /^Passed/.test(label) ? billStages[2] : billStages[3];
}
const isBill = (b) => /^[HS]B/.test(b[0]);
function listPage() {
  const p = route,
    official = scope ? P[scope] : null,
    a = (k) => args.get(k) || "";
  let filters = "";
  if (p === "people")
    filters =
      pick("body", "Show", [
        ["", "Current or selected period"],
        ...officeOrder.map((b) => [b, b === "Local" ? "Local offices" : offices[b]]),
        ["former", "Former officials"],
        ["all", "Everyone"],
      ], a("b")) +
      pick("party", "Party", [
        ["", "All parties"],
        "Democratic",
        "Independent",
        "Nonpartisan",
        "Republican",
        ["Unlisted", "Not listed"],
      ], a("p")) + pick("year", "Period", periodOptions(), a("y"));
  if (p === "votes")
    filters =
      pick("body", "Chamber", [
        ["", "All chambers"],
        ["GA chambers", "Georgia General Assembly"],
        ...["GA House", "GA Senate", "US House", "US Senate"].map((b) => [b, offices[b]]),
      ], a("b")) +
      pick("kind", "Type of vote", [
        ["", "All votes"],
        ["final", "Final votes on bills"],
        ["key", "Close final votes"],
        ["spending", "Spending bills"],
        ["nominee", "Nominations"],
      ], a("k")) +
      issuePick("issue", a("i"), "query()") +
      pick("position", scope ? "Their vote" : "Your choices", [
        ["", scope ? "Any" : "All votes"],
        ...(scope ? ["Yea", "Nay", "Not voting", "Excused"] : []),
        ["My choices", "Votes I chose on"],
      ], a("v"));
  if (p === "bills")
    filters =
      pick("kind", "Type", [["", "Bills and resolutions"], ["bill", "Bills only"], ["res", "Resolutions only"]], a("k")) +
      pick("stage", "Status", [["", "Any status"], ...billStages], a("s"));
  if (p === "local")
    filters = pick("topic", "Topic", [["", "All topics"], ...Object.entries(topics)], a("t"));
  if (p === "elections")
    filters = pick("race", "Race", [
      ["", "All races"],
      ["state", "Statewide and ballot questions"],
      ["U.S. House", "U.S. House"],
      ["Georgia State Senate", "Georgia Senate"],
      ["Georgia House of Representatives", "Georgia House"],
      ["District Attorney", "District attorneys"],
    ], a("r")) + pick("year", "Year", [["", "All years"], ...years], a("y"));
  if (["votes", "orders", "trades", "money", "local"].includes(p))
    filters += pick("year", p === "money" ? "Election cycle" : "Year", [
      ["", p === "money" ? "All cycles" : "All years"],
      ...(p === "votes" ? [["2025–26", "2025–26 session"]] : []),
      ...(["votes","trades"].includes(p) ? periodOptions().slice(1).map(([,t]) => [t,t]) : []),
      ...years.filter((y) => p !== "money" || +y % 2 === 0),
    ], a("y"));
  const selected = ["local","schools"].includes(p) && communities.find(c=>c[0]===a("place"));
  const aside = {
    people: pageLink("compare", "Compare two officials"),
    budget: link("https://open.ga.gov/", "Actual spending on Open Georgia") + " " + pageLink("audits","State audits"),
    money: pageLink("statefinance", "Georgia state campaign reports"),
    schools: pageLink("community","Community and local spending",selected ? {place:selected[0]} : {}),
    elections: link("https://mvp.sos.ga.gov/", "Check your registration"),
    local: pageLink("community", "Community and local spending",selected ? {place:selected[0]} : {}),
  }[p];
  $("page").innerHTML = `<p class="lead">${lists[p]} ${aside || ""}</p>${p === "elections" ? reminderBox() : ""}
 ${selected ? note(`<b translate="no">${esc(selected[1])}</b> · ${pageLink(p,"Show all places")}`) : ""}
 ${official ? `<div class="note">Showing records for <b>${profile(scope)}</b>. ${pageLink(p, "Show everyone")}</div>` : ""}
 <div class="filters"><label class="field grow"><span>Search</span><input id="q" type="search" value="${esc(a("q"))}" placeholder="${placeholders[p]}" oninput="query()"></label>${filters}</div>
 <div id="hint"></div><div class="count"><b id="count" role="status"></b>${pageLink(p, "Clear all filters", selected ? {place:selected[0]} : {}, "")}</div><div id="results"></div><div id="next"></div>`;
  if (p === "local" || p === "schools") syncPlaceTabs(selected);
  if (selected) {
    state.place = selected;
    if (p === "local") {
      const id = placeKey(selected);
      $("page").insertAdjacentHTML("beforeend",(id === "1339244" ? hogansvilleCouncil() : "") + placeGovernment(selected, evidence.local[id] || {}, id));
    }
    if (p === "schools") $("page").insertAdjacentHTML("beforeend",schoolRecord(selected));
  }
  if (p === "schools" && !selected && live.schools) $("page").insertAdjacentHTML("afterbegin",schoolBars());
  const keep = limit;
  query();
  if (keep !== limit) {
    limit = keep;
    draw();
  }
}
const inDateRange = (date, y) => y.includes("–") ? +date.slice(0,4) >= parseInt(y) && +date.slice(0,4) <= parseInt(y)+1 : date.startsWith(y);
const usBill = /^(hb|sb|hr|sr|s|hres|sres|hjres|sjres|hconres|sconres)\d+(ex)?$/;
function query() {
  const raw = val("q").trim(),
    q = norm(raw),
    b = val("body"),
    y = val("year"),
    pos = val("position"),
    party = val("party"),
    kind = val("kind");
  limit = 24;
  state.groups = null;
  let hint = "";
  if (route === "people") {
    const zip = zipOf(raw),
      z = D.zip[zip];
    const ok = (p) => !party || (p.p || "Unlisted") === party;
    if (zip) {
      hint = z
        ? note(
            `<b>${esc(z.city)}, ${zip}.</b> A ZIP code can cross district lines. The most likely match is listed first. ${link("https://mvp.sos.ga.gov/", "Confirm your exact districts")}<div class="muted">ZIP and district matches from VoteGA, using 2023 district maps.</div>${zipSpending(zip)}${alertsZip(zip)}`,
          )
        : note("We don’t have that ZIP code. Check the number, or search by name, city or county.");
      const at = (p) =>
        z?.[{ "GA House": "stateHouse", "GA Senate": "stateSenate", "US House": "usHouse" }[p.b]]?.find((x) => String(x.district) === p.d);
      state.groups = z
        ? officeOrder
            .filter((o) => o !== "Local" && (!officeOrder.includes(b) || b === o))
            .map((o) => [
              o === "Statewide" ? "Statewide offices" : offices[o],
              all
                .filter((p) => p.b === o && current(p) && listed(p) && ok(p) && (["US Senate", "Statewide"].includes(o) || at(p)))
                .map((p) => [p, at(p)?.share])
                .sort((m, n) => (n[1] || 0) - (m[1] || 0)),
            ])
            .filter((g) => g[1].length)
        : [];
      items = state.groups.flatMap((g) => g[1]);
      if (y || b === "former") {
        hint = note("ZIP lookup uses current districts only. Clear the ZIP to browse past offices or search by name.");
        items = state.groups = [];
      }
    } else {
      const pool = q ? findPeople(raw) : all.filter(listed);
      items = pool.filter((p) => {
        if (!b && !q && !y) return p.b !== "Local" && current(p) && ok(p);
        if (b === "former" && current(p)) return false;
        return !!serviceFilter(p, b, y, party);
      });
      if (y || b === "former" || officeOrder.includes(b) && b !== "Local")
        hint = note("Dates show recorded service within 2017–2026. A session can include a partial term. District lines can change.");
    }
  } else if (route === "votes") {
    const vs = D.votes.filter(
      (v) =>
        (!y || (y === "2025–26" ? v.k === "2025-2026" || v.k === "119" : inDateRange(v.t,y))) &&
        (!b || b === v.b || (b === "GA chambers" && v.b.startsWith("GA"))) &&
        (!scope || castBy(P[scope], v)) &&
        (!kind || (kind === "final" ? isFinal(v) : kind === "key" ? isKey(v) : kind === "spending" ? isSpending(v) : guide(v)[3] === "nominee")) &&
        (!val("issue") || issuesOf(v).includes(val("issue"))) &&
        (!pos || (pos === "My choices" ? choice[v.id] : names[castBy(P[scope], v)] === pos)),
    );
    items = searchVotes(vs, raw);
  } else {
    const list = { local: D.meet, schools: D.school, budget: D.bills }[route] || D[route],
      byDate = route === "bills" || route === "budget" ? 3 : 0;
    const exact = usBill.test(q);
    items = list
      .filter((x) => {
        const match = (...a) => !q || hits(words(a.join(" ")), raw);
        if (route === "bills" || route === "budget")
          return (
            (route === "bills" || /appropriation/i.test(x[1])) &&
            (!scope || x[5].includes(scope)) &&
            (!kind || (kind === "bill") === isBill(x)) &&
            (!val("stage") || billStage(x) === val("stage")) &&
            (exact ? norm(x[0]) === q : match(x[0], x[1], x[2]))
          );
        if (route === "money")
          return (!scope || scope === x[8]) && String(x[0]).startsWith(y) && match(x[1], x[2], P[x[8]]?.n);
        if (route === "trades")
          return (!scope || scope === x[1]) && x[0].startsWith(y) && match(P[x[1]]?.n, x[2], x[3]);
        if (route === "local")
          return (!state.place || x[1] === jurisdiction(state.place)) && x[0].startsWith(y) && (!val("topic") || x[3] === val("topic")) && match(x[1], x[2], topics[x[3]], x[4]);
        if (route === "elections") {
          const r = val("race");
          return (
            x[0].startsWith(y) && (!r || (r === "state" ? !/House|State Senate|District Attorney/.test(x[1]) : x[1].startsWith(r))) &&
            match(x[1].replace("PSC", "PSC Public Service Commission"), x[2] ? "district " + x[2] : "", x[4].map((c) => c[0]).join(" "))
          );
        }
        if (route === "schools" && state.place && !schoolNames(state.place).includes(x[0])) return false;
        return String(x[0]).startsWith(y) && match(...x.slice(0, -1));
      })
      .sort((m, n) => (route === "schools" ? m[0].localeCompare(n[0]) : route === "elections" ? 0 : route === "money" ? n[0] - m[0] || m[2].localeCompare(n[2]) : String(n[byDate]).localeCompare(String(m[byDate]))));
  }
  $("hint").innerHTML = hint;
  remember({ place: state.place?.[0], q: raw, b, y, id: scope, p: party, k: kind, v: pos, s: val("stage"), t: val("topic"), r: val("race"), i: val("issue") });
  draw();
}
// An exact bill number wins. Otherwise every word must appear in the title or motion.
function searchVotes(vs, raw) {
  const q = norm(raw);
  if (!q) return vs;
  if (usBill.test(q)) {
    const exact = vs.filter((v) => v.docs.some((d) => norm(d[0]) === q));
    if (exact.length) return exact;
  }
  return vs.filter((v) =>
    hits((v.hay ??= words([v.q, guide(v)[1], v.b, offices[v.b], ...v.docs.flatMap((d) => d.slice(0, 2))].join(" "))), raw),
  );
}
function draw() {
  $("count").textContent = plural(items.length, "result");
  $("results").innerHTML = !items.length
    ? note(route === "local" && state.place ? "No matching topic mentions. Council and commission decisions are listed separately below." : "Nothing in this snapshot matches. Try fewer words or clear the filters.")
    : state.groups
      ? state.groups
          .map(
            ([label, a]) =>
              `<section class="group"><h2>${esc(label)}</h2><div class="people">${a.map(([p, s]) => card(p, s == null ? "" : s >= 0.995 ? "Covers this whole ZIP code" : s < 0.01 ? "Covers under 1% of this ZIP code" : `Covers about ${Math.round(s * 100)}% of this ZIP code`)).join("")}</div></section>`,
          )
          .join("")
      : route === "people"
        ? `<div class="people">${items.slice(0, limit).map((p) => {
            const display = serviceFilter(p,val("body"),val("year"),val("party")) || p;
            const dates = display === p ? "" : serviceDates(p.service.filter((r) => r.b === display.b && r.d === display.d && r.party === display.party));
            return card(p,dates,display);
          }).join("")}</div>`
        : `<div class="${route === "votes" ? "votes" : "rows"}">${items.slice(0, limit).map(record).join("")}</div>`;
  $("next").innerHTML =
    !state.groups && items.length > limit
      ? btn(`Show more (${num(items.length - limit)} left)`, "limit+=24;draw()", "wide")
      : "";
}
const row = (when, title, body, action = "", officialId = "", mentions = []) =>
  `<article class="row"><div class="when">${esc(when)}</div><div class="what"><h3>${mentions.reduce((html,id) => html.replace(esc(P[id].n), () => profile(id)),profile(officialId,title))}</h3>${body ? `<div class="meta">${body}</div>` : ""}${action ? `<div class="links">${action}</div>` : ""}</div></article>`;
const billRow = (x) =>
  row(
    day(x[3]),
    x[0] + ": " + x[1],
    `${tag(billStage(x))} ${billStage(x) === billStages[2] || billStage(x) === billStages[3] ? esc(billInfo(x[0])[1].replace(" · ", ". ")) + "." : "Latest action: " + esc(x[2])}${billInfo(x[0])[3] || billInfo(x[0])[4] ? `<details class="inline"><summary>What it would do</summary>${explain(x[0])}</details>` : ""}`,
    billLink("2025-2026", x[0], "What it means for you") +
      link(x[4], "Bill history") +
      link(x[6], "Full text") +
      pageLink("votes", "Floor votes", { q: x[0], b: "GA chambers", y: "2025–26" }) +
      (x[5].length
        ? `<details class="inline"><summary>${plural(x[5].length, "sponsor")}</summary>${x[5].map((k) => (P[k] ? pageLink("official", P[k].n + (k === billInfo(x[0])[2] ? " (lead)" : ""), { id: k }) : "ID " + esc(k))).join(" ")}</details>`
        : ""),
  );
const fecDay = (s) => (s ? day(s.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, "$3-$1-$2")) : "an unlisted date");
const moneyRow = (x) =>
  row(
    x[0] + " cycle",
    x[2] + (x[1][0] === "S" ? " (Senate campaign)" : " (House campaign)"),
    `<span class="facts"><span><b>${usd(x[4])}</b> raised</span><span><b>${usd(x[5])}</b> spent</span><span><b>${usd(x[6])}</b> from individuals</span></span>Party on file: ${partyBadge(x[3])} · Reports through ${fecDay(x[7])}`,
    link(`https://www.fec.gov/data/candidate/${x[1]}/?cycle=${x[0]}`, "FEC report"),
    x[8],
  );
const tradeRow = (x) =>
  row(
    day(x[0]),
    (x[3] || x[2] || "Unnamed asset") + (x[2] && x[3] ? ` (${x[2]})` : ""),
    `<b>${esc(x[4])}</b>, ${esc(x[5])}. ${route !== "official" ? tradeMember(x) + ". " : ""}Owner: ${esc(x[6] === "SP" ? "spouse" : x[6] || "not stated")}. Filed ${day(x[8])}.`,
    link(x[7], "Original filing"),
  );
const orderRow = (x) =>
  row(day(x[0]), x[3], `${tag(x[4])} Order ${esc(x[2])} · ${profile(x[1] === "Brian P. Kemp" ? "ga-governor" : "", x[1])}`, link(x[5], "Signed order"));
const meetRow = (x) =>
  row(day(x[0]), `${x[1]}: ${topics[x[3]] || x[3]}`, `${esc(x[2])} · Mentions ${esc(x[4].join(", "))}`, link(x[5], "Meeting document"));
function contest(x) {
  const [when, office, district, total, people, url] = x,
    decided = people.some((c) => c[3]);
  return `<article class="contest"><h3>${esc(office.replace("US Senate", "U.S. Senate").replace("PSC - ", "Public Service Commission, ") + (district && !/District \d/.test(office) ? ", District " + district : ""))}</h3><div class="meta">${day(when)}${total ? " · " + num(total) + " votes" : ""}${people.length === 1 ? " · One candidate" : ""}</div>${people
    .map(
      ([n, p, v, w]) =>
        `<div class="cand ${w ? "won" : ""}"><span>${profile(candidateId(x,n),n)}${p ? ` ${partyBadge(p)}` : ""}${w ? tag(/Amendment/.test(office) ? "Majority" : "Winner") : ""}</span>${v == null ? "<b>Votes not reported</b>" : `<b>${num(v)}${total ? ` <small>${ratio(v, total)}</small>` : ""}</b><i><u style="width:${total ? (100 * v) / total : 0}%"></u></i>`}</div>`,
    )
    .join("")}${decided ? "" : `<p class="muted">${people.length > 1 ? "No candidate won outright. This race went to a runoff." : "The source does not list a result."}</p>`}<div class="links">${link(url, recordedRace(x) ? "Georgia Secretary of State" : "Results")}${districtRace(x) ? link(districtData,"Georgia Civic Data") : ""}${people.length > 1 && !isMeasure(x) ? pageLink("ballot", "Candidates side by side", { c: pastKey(x) }) : ""}</div></article>`;
}
function record(x) {
  switch (route) {
    case "votes":
      return voteRow(x, scope ? P[scope] : null);
    case "bills":
    case "budget":
      return billRow(x);
    case "money":
      return moneyRow(x);
    case "trades":
      return tradeRow(x);
    case "orders":
      return orderRow(x);
    case "local":
      return meetRow(x);
    case "elections":
      return contest(x);
    case "schools":
      return row("", x[0], "", link(x[1], "District website") || link("https://www.gadoe.org/", "Find it at the Georgia Department of Education"));
  }
}

/* Roll call dialog. The open vote lives in history state so Back closes it. */
function show(type, id, restored = false) {
  if (type === "person") return go("official", "", "", "", id);
  dirty = false;
  inside.innerHTML = motion(V[id]);
  if (!detail.open) detail.showModal();
  detail.scrollTop = 0;
  if (!restored)
    try {
      history.pushState({ vote: id }, "", location.hash || "#home");
      shown = location.hash;
    } catch {
      /* The dialog still works without a history entry. */
    }
}
function closeDetail() {
  detail.close();
}
detail.addEventListener("click", (e) => {
  if (e.target === detail) closeDetail();
});
detail.addEventListener("close", () => {
  if (history.state?.vote && location.hash === shown) history.back();
  if (dirty) {
    dirty = false;
    if (lists[route]) {
      const y = scrollY,
        n = limit;
      query();
      limit = n;
      draw();
      scrollTo(0, y);
    } else refresh();
  }
});
function toggle(id, kind) {
  const a = kind === "star" ? stars : pair;
  if (a.includes(id)) a.splice(a.indexOf(id), 1);
  else if (kind === "star") a.push(id);
  else {
    if (a.length > 1) a.shift();
    a.push(id);
  }
  save();
  if (kind === "star") toast(a.includes(id) ? "Saved on this device." : "Removed from saved.");
  refresh();
}
function choose(id, c) {
  if (c) choice[id] = c;
  else delete choice[id];
  save();
  dirty = true;
  $("yours").outerHTML = yourVote(V[id]);
}
const yourVote = (v) =>
  `<div id="yours" class="yours"><h3>How would you vote?</h3><div class="tools">${["Y", "N"].map((c) => btn(names[c], `choose('${v.id}','${choice[v.id] === c ? "" : c}')`, choice[v.id] === c ? "active" : "", `aria-pressed="${choice[v.id] === c}"`)).join("")}</div><small>Stays on this device. It is never sent or counted anywhere. ${choice[v.id] ? "Select your choice again to clear it." : ""}</small></div>`;
function voteSource(key) {
  if (+key > 118 && +key < 200) return `VoteGA, House Clerk and U.S. Senate, ${key}th Congress`;
  if (/^11[5-8]$/.test(key)) return "UCLA Voteview, " + key + "th Congress";
  return "VoteGA, Georgia General Assembly, " + key.replace("-", "–") + " session";
}
function motion(v) {
  const g = guide(v),
    start = sessionStart(v),
    rows = Object.keys(v.v)
      .map((k) => P[k])
      .sort(alpha);
  return `<p class="muted">${day(v.t)} · ${esc(offices[v.b])} · Roll call ${esc(v.r)}</p><h2>${esc(billOf(v) ? billOf(v) + ": " : "")}${esc(voteTitle(v))}</h2>
 <p class="result"><b>${esc(outcome(v))}</b> ${esc(v.a)} yea, ${esc(v.z)} nay <span class="muted">in the full chamber</span></p>
 <div class="note"><b>${esc(g[1])}.</b> ${g[2]}${v.docs.length > 1 ? " This one vote covered all the measures listed below." : ""}<div class="muted">Official motion: ${esc(v.q || "not recorded")}</div></div>
 ${v.k === "2025-2026" && v.docs.length === 1 && billInfo(billOf(v))[3] ? `<h3>What the bill would do</h3>${explain(billOf(v))}` : ""}
 ${canVote(v) ? `<h3>How Georgia’s members split</h3>${partySplit(v)}${yourVote(v)}${voiceBlock(v)}` : note("The source may code named choices as yea or nay. Check the official record for the candidates.")}
 <h3>${v.docs.length > 1 ? "Measures in this vote" : "Documents"}</h3><div class="docs">${v.docs.map(([a, b, u]) => `<div>${esc([a, b].filter(Boolean).join(": ") || v.q)} ${link(u, "Read it")}</div>`).join("")}</div>
 <p>${voteBillLink(v)}${link(v.u, "Official roll call")}</p>${cite(voteSource(v.k))}
 <h3>Georgia members (${rows.length})</h3><div class="filters"><label class="field grow"><span>Name</span><input id="mq" type="search" oninput="filterMembers()"></label>${pick("mv", "Vote", [["", "Any"], ...new Set(rows.map((p) => names[v.v[p.id]]))], "", "filterMembers()")}</div>
 <div id="members">${rows
   .map((p) => {
     const h = p.h.find((x) => parseInt(x[0]) === start && x[1] === v.b);
     return `<div data-n="${esc(words(p.n))}" data-v="${esc(names[v.v[p.id]])}"><span>${pageLink("official", p.n, { id: p.id }, "")} <small>${h ? partyBadge(h[3]) + (h[2] ? " · District " + esc(h[2]) : "") : ""}</small></span>${pill(v.v[p.id])}</div>`;
   })
   .join("")}</div>`;
}
const partyName = (s) => (s === "Democrat" ? "Democratic" : s);
function filterMembers() {
  for (const el of $("members").children)
    el.hidden = !hits(el.dataset.n, val("mq")) || (val("mv") && el.dataset.v !== val("mv"));
}

/* Compare */
function comparisonOptions(i, q, ch, period, selected) {
  const pool = (q ? findPeople(q) : all.filter(listed)).filter((p) => p.id !== selected[1 - i] && serviceFilter(p, ch, period, ""));
  const pinned = P[selected[i]];
  if (pinned && !pool.includes(pinned)) pool.unshift(pinned);
  return (
    `<option value="">${pool.length ? "Choose a name" : "No matches"}</option>` +
    pool
      .map((p) => {
        const r = serviceFilter(p, ch, period, "") || p.service[0];
        const dates = serviceDates(p.service.filter((t) => t.b === r.b && t.d === r.d));
        return `<option ${r.b === "Local" ? 'translate="no"' : ""} value="${p.id}" ${p === pinned ? "selected" : ""}>${esc([p.n, r.b === "Local" ? r.d : seat(r), dates].filter(Boolean).join(" · "))}</option>`;
      })
      .join("")
  );
}
function filterComparison(i) {
  $("cmp" + i).innerHTML = comparisonOptions(i, val("find" + i), val("cmpch"), val("cmpyear"), pair);
}
function compare() {
  const ch = officeOrder.includes(args.get("b")) ? args.get("b") : "";
  const y = periodOptions().some(([k]) => k === args.get("y")) ? args.get("y") : "";
  const ids = args.has("id") || args.has("with") ? [args.get("id"), args.get("with")] : pair;
  pair = [...new Set(ids.filter((id) => id && Object.hasOwn(P, id)).map(primaryId))];
  const a = pair.map((id) => P[id]);
  const choose = (i) =>
    `<div class="compare-person"><label class="field"><span>${i ? "Second official" : "First official"}</span><input id="find${i}" type="search" placeholder="Filter by name or district" oninput="filterComparison(${i})"></label>
    <select id="cmp${i}" aria-label="${i ? "Second official" : "First official"}" onchange="setPair()">${comparisonOptions(i, "", ch, y, pair)}</select>
    ${a[i] ? card(a[i]) : ""}</div>`;
  const out = `<p class="lead">Choose any two current or former officials. Compare their offices, election results and voting records. Only votes they both cast count toward agreement.</p>
  <div class="filters">${pick("cmpch", "Narrow the list", [["", "All offices"], ...officeOrder.map((b) => [b, offices[b]])], ch, "setPair()")}
  ${pick("cmpyear", "Period", periodOptions(), y, "setPair()")}
  ${btn("Start over", "pair=[];save();go('compare')")}</div>
  <div class="versus">${choose(0)}${choose(1)}</div>`;
  if (a.length < 2) return out + (a.length ? related(a[0]) : "");
  const within = (v) => !y || (+v.t.slice(0, 4) >= +y && +v.t.slice(0, 4) <= +y + 1);
  const votes = a.map((p) => votesOf(p).filter(within));
  const shared = votes[0].filter((v) => canVote(v) && a.every((p) => binary(castBy(p, v))));
  const m = a.map((p, i) => (y ? dashboardMetrics(p, votes[i]) : metrics(p)));
  state.shared = shared;
  state.diff = shared.filter((v) => castBy(a[0], v) !== castBy(a[1], v));
  state.final = state.diff.filter(isFinal);
  state.pairKey = state.final.length ? "final" : state.diff.length ? "diff" : "shared";
  const same = shared.length - state.diff.length;
  const line = (label, f) => `<tr><th scope="row">${label}</th>${a.map((p, i) => `<td>${f(p, m[i], i)}</td>`).join("")}</tr>`;
  const periods = (p) => p.service.filter((r) => inPeriod(r, y));
  return (
    out +
    `<div class="tools">${btn("Copy comparison link", "copyComparison()")}${pageLink("sources", "How we count")}</div>` +
    (shared.length
      ? `<p class="big-line"><b>${ratio(same, shared.length)}</b> They voted the same way on ${num(same)} of ${num(shared.length)} shared votes.</p>`
      : note("No shared yea or nay votes in this period. Agreement can’t be calculated.")) +
    `<p class="muted">The period applies to both records, across all offices. Sessions may include partial terms. Only legislative roll calls count toward participation. Missing records are unavailable.</p>
    <table class="cmp"><thead><tr><td></td>${a.map((p) => `<th scope="col">${profile(p.id)}</th>`).join("")}</tr></thead><tbody>
    ${line("Office history", (p) => roleSummary(periods(p)))}
    ${line(
      "Election results",
      (p) =>
        resultsFor(p)
          .filter((x) => within({ t: x[0] }))
          .map((x) => electionLine(p, x))
          .join("") || "No linked results",
    )}
    ${line("Overall participation score", (p, x, i) => (x.counted ? `${x.score.toFixed(1)} / 100<small>${num(x.cast)} of ${num(x.counted)}</small><small>${[...new Set(votes[i].filter(canVote).map((v) => offices[v.b]))].map(esc).join(" · ")}</small>` : "No eligible votes"))}
    ${line("Not voting", (p, x) => (x.counted ? `${num(x.missed)}<small>${num(x.counted - x.cast - x.missed)} present</small>` : "N/A"))}
    ${line("Final votes cast", (p, x, i) => (x.counted ? num(votes[i].filter((v) => canVote(v) && binary(castBy(p, v)) && isFinal(v)).length) : "N/A"))}
    ${line("Voted with most of the other party", (p, x) => (x.across ? `${ratio(x.common, x.across)}<small>${num(x.common)} of ${num(x.across)}</small>` : "No comparison"))}
    ${line("Georgia campaign receipts by cycle", (p)=>stateCompare(p,y))}
    ${line("Campaign receipts by federal cycle", (p) => comparisonMoney(p, y))}
    ${line("Reported stock trades", (p) => comparisonTrades(p, y))}
    ${line("Check the records", (p, x, i) => `${pageLink("official", "Full dashboard", { id: p.id })}${votes[i].length ? `<small>${pageLink("votes", "Voting record", { id: p.id, ...(y ? { y: periodLabel(y, +y + 1) } : {}) })}</small>` : ""}`)}
    </tbody></table><p class="muted">Campaign amounts are separate federal reports. Georgia filings require a separate lookup. Trade reports may include family holdings. Missing filings do not imply zero activity.</p>` +
    (shared.length
      ? `<h2>Shared votes</h2><div class="chips">${[
          ["final", `Final differences (${num(state.final.length)})`],
          ["diff", `All differences (${num(state.diff.length)})`],
          ["shared", `Every shared vote (${num(shared.length)})`],
        ]
          .map(([k, t]) => btn(t, `comparison('${k}',12)`, k === state.pairKey ? "active" : "", `data-k="${k}"`))
          .join("")}</div><div id="matches">${comparison(state.pairKey, 12, true)}</div>`
      : "")
  );
}
function setPair() {
  pair = [...new Set([val("cmp0"), val("cmp1")].filter(Boolean))];
  save();
  remember({ id: pair[0], with: pair[1], b: val("cmpch"), y: val("cmpyear") });
  refresh();
}
async function copyComparison() {
  const hash = new URLSearchParams({ id: pair[0], with: pair[1] });
  if (val("cmpyear")) hash.set("y", val("cmpyear"));
  const url = location.href.split("#")[0] + "#compare?" + hash;
  try {
    await navigator.clipboard.writeText(url);
    toast("Link copied.");
  } catch {
    window.prompt(tr("Copy comparison link"), url);
  }
}
function comparison(k, n, ret = false) {
  const list = state[k],
    a = pair.map((id) => P[id]);
  const html =
    `<div class="votes">${list
      .slice(0, n)
      .map((v) => voteRow(v, null, `<div class="both">${a.map((p) => `<span>${profile(p.id)} ${pill(castBy(p, v))}</span>`).join("")}</div>`))
      .join("")}</div>` +
    (!list.length ? note("None in these records.") : "") +
    (list.length > n ? btn(`Show more (${num(list.length - n)} left)`, `comparison('${k}',${n + 24})`, "wide") : "");
  if (ret) return html;
  $("matches").innerHTML = html;
  document.querySelectorAll(".chips [data-k]").forEach((b) => b.classList.toggle("active", b.dataset.k === k));
}
const history_ = (p) => [...(P[earlierRecord[p.id]]?.h || []), ...p.h];

function download(name, s, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([s], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const statements = {
  "ga-governor": row(
    "2022",
    "Teacher pay",
    "The governor’s office described prioritizing teachers and reported a $5,000 increase in salaries during the administration.",
    link("https://gov.georgia.gov/press-releases/2022-07-28/gov-kemp-provides-update-success-teacher-pipeline-initiatives", "Office statement"),
  ),
  O000174: row(
    "2021",
    "Blind trust",
    "The senator’s office reported completing a pledge to move a stock portfolio into a blind trust.",
    link("https://www.ossoff.senate.gov/press-releases/senator-ossoff-leads-on-ethics-fulfills-campaign-promise-to-move-stocks-into-blind-trust/", "Office statement"),
  ),
};
const portals = {
  state: () =>
    pageLink("statefinance","Georgia campaign reports") + link(statePortal(2026), "PeachFile") + link(statePortal(2024),"Older state reports") +
    link("https://media.ethics.ga.gov/search/lobbyist/lobbyist_byname.aspx", "Georgia lobbyists and clients") +
    link("https://ethics.ga.gov/records-search-all/", "Georgia personal financial disclosures"),
  federal: () =>
    link("https://disclosures-clerk.house.gov/FinancialDisclosure", "House financial disclosures") +
    link("https://efdsearch.senate.gov/search/", "Senate financial disclosures") +
    link("https://lda.senate.gov/system/public/", "Federal lobbying reports"),
};
const special = {
  report: reportPage,
  now: nowPage,
  unity: unityPage,
  voice: voicePage,
  ballot: ballotPage,
  community: communityPage,
  statefinance: stateFinancePage,
  audits: auditsPage,
  rates: ratesPage,
  compare,
  alerts: alertsPage,
  more: () =>
    `<div class="sitemap">${sections.map(([label, list]) => `<div><h2>${label}</h2>${list.map((k) => pageLink(k, pages[k])).join("")}</div>`).join("")}</div>`,
  my: () => {
    const mine = D.votes.filter((v) => choice[v.id]),
      saved = stars.map((k) => P[k]).filter(Boolean);
    return `<p class="lead">Kept only in this browser. Nobody else can see it, and it is never counted as public opinion.${storageOK ? "" : " This browser is blocking storage, so changes will be lost when you close the tab."}</p>
 <section><h2>Saved officials</h2>${saved.length ? grid(saved) : note("Nothing saved yet. Open an official’s dashboard and select Save. " + pageLink("people", "Find officials"))}</section>
 ${saved.some((p) => agreement(p)[1]) ? `<section><h2>How often they voted like you</h2><p class="muted">Only votes where you both chose yea or nay. A few votes you picked yourself are not a fair test of anyone’s full record.</p>${saved.filter((p) => agreement(p)[1]).map((p) => `<div class="partner"><span>${pageLink("official", p.n, { id: p.id }, "")}</span><b>${agreement(p)[0]} of ${agreement(p)[1]}</b></div>`).join("")}</section>` : ""}
 <section><h2>Votes you chose on (${mine.length})</h2>${mine.length ? `<div class="votes">${mine.slice(0, limit).map((v) => voteRow(v)).join("")}</div>${mine.length > limit ? pageLink("votes", "See all of them", { v: "My choices" }) : ""}` : note("Open any vote and choose yea or nay to compare yourself with officials. " + pageLink("votes", "Browse votes", { k: "key" }))}</section>
 ${stars.length || mine.length || pair.length ? btn("Clear everything saved here", "if(confirm('Remove all saved officials, comparisons and choices from this browser?')){stars=[];pair=[];choice={};save();refresh()}") : ""}`;
  },
  ethics: () =>
    `<p class="lead">State campaign finance, personal financial disclosures and lobbying are kept in separate official databases. Search them by name.</p>${note("A donation, trade or committee seat alone does not prove a conflict of interest. We don’t score or accuse anyone.")}
 <section><h2>Georgia</h2><div class="links">${portals.state()}</div></section><section><h2>Congress</h2><div class="links">${portals.federal()}${pageLink("trades", "Stock trades in this site")}${pageLink("money", "Campaign money in this site")}</div></section>`,
  claims: promisesPage,
  check: checkPage,
  changes: changesPage,
  fix: () =>
    `<p class="lead">Tell us what is wrong, which record it is on, and link to public evidence. Corrections are public on GitHub, so leave out personal information. You will review it before it is posted.</p><label class="field"><span>What needs correcting?</span><textarea id="issue" rows="6"></textarea></label><div class="tools">${btn("Continue on GitHub", `window.open('https://github.com/bmanwithab/Political_Accountability/issues/new?title=Record+correction&body='+encodeURIComponent(val('issue')),'_blank','noopener')`, "primary")}${btn("Save a copy", `download('correction.txt',val('issue'),'text/plain')`)}</div><section><h2>Corrections made</h2><div class="rows">${corrections.map(([d, t, s, ids]) => row(day(d), t, esc(s), "", "", ids)).join("")}</div></section>`,
  sources: () => `<div class="prose"><p class="lead">Snapshot dated December 27, 2026, covering votes since 2017. ${updatedNote()} Each source has its own cutoff.</p>
 <h2>How we keep it fair</h2><p>Every official gets the same page order, formulas and labels, whatever their party. A section appears whenever we hold records for it. Parties appear in alphabetical order. Lists of officials are alphabetical by displayed name. We infer nothing about anyone’s race, motives or district opinion.</p>
 ${archiveCoverage()}
 <h2>How we count</h2>
 <h3>Overall participation score</h3><p>Out of 100. Yea and nay votes divided by all eligible votes, which are yea, nay, present and not voting. Excused, missing, paired and announced votes and elections of a speaker are left out. It measures voting activity. It says nothing about effectiveness or integrity. Promises, money and issues stay as separate rows on the scorecard, because blending them would mean choosing whose priorities count more.</p>
 <h3>Typical member</h3><p>The median among current members of the same chamber who have at least 100 eligible votes. Members served for different periods, so treat it as context.</p>
 <h3>Voting with the other party</h3><p>How often a member’s vote matched most of the other party’s voting Georgia members in that chamber. Votes where the other party tied or had no one voting are left out. Party comes from the roster for that session. When a member voted in a session but is missing from its roster, we use their previous listing in that chamber.</p>
 <h3>Key votes</h3><p>Final votes on bills and resolutions decided 60 to 40 or closer, newest first. Amendments, nominations, debate rules and other procedural steps are left out. The rule reads the motion’s wording, so it can miss unusual ones. It does not judge which issues matter.</p>
 <h3>Issues</h3><p>Matched by words in a measure’s official title. Nominations and votes covering four or more measures are left out. A vote can count under several issues.</p>
 <h3>Position changes</h3><p>Voting both ways on one bill means a yea and a nay on final votes in the same chamber and session. We list repeats of the same motion apart from votes on different steps, because the text is often amended or replaced between steps. We also compare bills with the same official title across sessions, leaving out budgets and chamber rules. Changes in statements need a person’s review. ${pageLink("changes", "Full method")}</p>
 <h3>Is this true?</h3><p>The search reads the official’s name, years, bill numbers and topic words in a claim. It matches those words, and a short public list of similar terms, to official titles and summaries. Rare words count for more. When a claim names an act or bill number, votes on that measure come first. It never rates a claim, and the claim is not sent to us.</p>
 <h3>Spending supported</h3><p>Yea votes among a member’s final yea or nay votes on measures titled as appropriations.</p>
 <h3>Bills introduced</h3><p>Only the lead sponsor is credited. A bill counts as law when the governor signed it, or when Congress.gov says it became public law.</p>
 <h3>Plain-English summaries</h3><p>AI wrote the summaries of ${num(Object.values(R.bills).filter((b) => b[4]).length)} Georgia measures that had close final votes, using only the official title and abstract. They are labeled. Other bills show the official summary, which our source cuts at 500 characters.</p>
 <h3>Promises and reviewed findings</h3><p>AI helps search for sources. Software checks that each quote is on the page it names. A person then checks the source before anything appears here, and we label these entries. Officials are researched one at a time, so having no entries says nothing about an official. ${pageLink("claims", "How promises are rated")}</p>
 <h3>Ethics and legal matters</h3><p>We research every official with the same questions. A matter must bear on public duty, a campaign, money or the law. It needs the official record itself or reports from two independent sites. Unless an official record shows a charge, ruling or dismissal, a second reviewer with a different political viewpoint must agree and we ask the office to respond first. The label shows the furthest step a source proves.</p>
 <h3>Public polls</h3><p>Only polls of job approval or favorability that name the pollster, dates and number of people asked. The scorecard shows the poll with the latest interviews, whatever it says. We don’t average polls or add them to the overall score.</p>
 <h3>Bill pages</h3><p>AI wrote the “What it does” and “Who it affects” text, from official titles and abstracts or, where noted, news reports. Cost figures come only from state fiscal notes. Statements from supporters and opponents are exact quotes from published reports, always the same number from each side. We started with widely debated bills where we could find both. Other bills say the statements are missing.</p>
 <h3>Current session</h3><p>Georgia bills after 2025–26 come from the General Assembly through VoteGA and update daily. Committee meetings come from the General Assembly’s schedule through Open States. When they are missing, use the official schedules.</p>
 <h3>Common ground</h3><p>Most voting Democrats and most voting Republicans from Georgia chose the same side. Opposite sides means their majorities differed. ${pageLink("unity", "Full method")}</p>
 ${voiceMethod()}
 ${ballotMethod()}
 <h2>What is included</h2>
 <p><b>Georgia votes.</b> 6,913 roll calls from five regular sessions and the 2026 special session. VoteGA’s passage records are a subset of legislative business. Bills, sponsors and vetoes cover the 2025–26 regular session only.</p>
 <p><b>Congress.</b> 9,093 roll calls. Voteview supplies 2017 to 2024 and VoteGA supplies 2025 to December 21, 2026. Only Georgia’s members are listed, though chamber totals include every state. Bills introduced run from January 2025 to November 25, 2026.</p>
 <p><b>Officials.</b> Party and district on a dashboard reflect the latest listing. Votes use the matching session. ZIP matches use 2023 district maps. Five people who moved from the legislature to another office have both records joined by hand. Other listings that share a name are kept apart.</p>
 <p><b>Money.</b> FEC summaries span five cycles and link to officials by FEC ID only. Several campaign records for one person are shown separately, because money moved between them would be counted twice. Stock trades cover five filers. ${pageLink("statefinance","Georgia campaigns")} <span>covers selected 2022 and 2024 records and the 2026 PeachFile snapshot. Search the original system by filer. Itemized groups can differ from total receipts.</span></p>
 <p><b>Everything else.</b> Local reports, state audits and rate decisions each have different coverage. Source links appear next to each record.</p>
 ${evidenceCoverage()}
 ${updateLog()}
 <h3>Money and influence</h3><p>Committee gifts are FEC transaction types 24K and 24Z. Outside spending is types 24E and 24A. Lobbyist giving is matched by the official’s name on LD-203 reports. House filings are matched by name and state. Senate filings are not listed, because each reader must accept the Senate’s terms first.</p>
 ${moneyVotesMethod()}
 <h3>Voting attendance</h3><p>Days with at least one recorded vote in the member’s chamber, and how many of those days the member voted or answered present.</p>
 <h2>Where the records come from</h2><p>VoteGA.org, adapted, filtered, joined and compressed under ${link("https://creativecommons.org/licenses/by-sa/4.0/", "CC BY-SA 4.0")}. Its sources include the Georgia General Assembly, Secretary of State, Governor, local offices, Clerk of the House, Senate, Congress.gov and Kadoa. ZIP data uses Georgia reapportionment plans, Census blocks, HUD–USPS and USPS. Portrait credits appear on dashboards. Media rights stay with their owners.</p>
 <p>Lewis, Jeffrey B., Keith Poole, Howard Rosenthal, Adam Boche, Aaron Rudkin, and Luke Sonnet (2026). ${link("https://voteview.com/", "Voteview: Congressional Roll-Call Votes Database")}. Campaign totals come from the Federal Election Commission.</p>
 <div class="links">${link("https://www.votega.org/", "VoteGA")}${link("https://www.legis.ga.gov/", "Georgia General Assembly")}${link("https://gov.georgia.gov/", "Governor’s office")}${link("https://sos.ga.gov/elections-division", "Georgia elections")}${link("https://clerk.house.gov/Votes", "U.S. House votes")}${link("https://www.senate.gov/legislative/votes_new.htm", "U.S. Senate votes")}${link("https://bioguide.congress.gov/", "Congressional biographies")}${link("https://voteview.com/articles/data_help_votes", "Vote codes")}${link("https://www.fec.gov/campaign-finance-data/all-candidates-file-description/", "FEC field guide")}${link("https://www.congress.gov/help/legislative-glossary", "Congress glossary")}${pageLink("fix", "Report a correction")}</div></div>`,
};

/* Startup */
function prepare() {
  for (const [id, n] of Object.entries(ballotNames))
    if (P[id]) {
      P[id].formal = P[id].n;
      P[id].n = n;
    }
  for (const p of Object.values(P)) {
    p.n = p.n.replace(/\s+/g, " ").replace(/(,? Jr\.)( Jr\.)+$/, "$1").trim();
    p.d = p.d.trim();
  }
  const newest = Math.max(...D.votes.map((v) => +v.t.slice(0, 4)));
  years = Array.from({ length: newest - 2016 }, (_, i) => String(newest - i));
  D.votes.sort((a, b) => b.t.localeCompare(a.t) || b.b.localeCompare(a.b) || b.r - a.r);
  // A member with votes in a session must appear on its roster. Two House members are missing from
  // the source’s 2025–26 list, so carry their previous listing in that chamber forward.
  for (const v of D.votes) {
    const start = sessionStart(v);
    for (const id in v.v) {
      const p = P[id];
      (p.votes ??= []).push(v);
      p.seen ??= new Set(p.h.map((h) => parseInt(h[0]) + h[1]));
      if (p.seen.has(start + v.b)) continue;
      p.seen.add(start + v.b);
      const last = p.h.filter((h) => h[1] === v.b).at(-1);
      if (last) p.h.push([start + "–" + (start + 1), v.b, last[2], last[3], "carried"]);
    }
  }
  all = Object.values(P).sort(alpha);
  indexService();
  for (const p of all)
    p.hay = words([p.n, p.formal, seat(p), p.d, offices[p.b], p.b === "Local" ? "" : p.b, ...(p.service || []).map(seat)].join(" "));
  V = Object.fromEntries(D.votes.map((v) => [v.id, v]));
}
const unpack = (bytes) =>
  new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
async function start() {
  startLanguage();
  finder($("topfind"));
  loadPrefs();
  try {
    if (typeof DecompressionStream === "undefined")
      throw new Error("This browser is too old to open the records. Update it, or try a current Chrome, Edge, Firefox or Safari.");
    const bytes = Uint8Array.from(atob(chunks.join("")), (x) => x.charCodeAt(0));
    chunks.length = 0;
    const data = await unpack(bytes);
    R = await unpack(Uint8Array.from(atob(recordChunk), (x) => x.charCodeAt(0)));
    D = data;
    P = D.people;
    evidence = await unpack(Uint8Array.from(atob(evidenceChunk), (x) => x.charCodeAt(0)));
    await loadLive();
    indexEvidence();
    addArchive();
    prepare();
    await loadFindings();
    if (updatedNote()) $("asof").textContent = updatedNote();
    render();
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="wrap page"><h1>The records didn’t open</h1><p>${esc(e.message)}</p>${btn("Try again", "location.reload()", "primary")}</div>`;
  }
}
function alpha(a, b) {
  return a.n.localeCompare(b.n, "en");
}
start();
