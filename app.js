"use strict";
const $ = (id) => document.getElementById(id),
  main = $("main"),
  detail = $("detail"),
  inside = $("inside");
const tabs = {
  home: "Overview",
  people: "Officials",
  votes: "Votes",
  bills: "Bills",
  money: "Campaigns",
  trades: "Stock trades",
  local: "Local",
  more: "More records",
  sources: "Sources",
  my: "My record",
};
const pages = {
  ...tabs,
  orders: "Executive orders",
  elections: "Elections",
  schools: "School boards",
  budget: "Public spending",
  claims: "Promises & positions",
  ethics: "Disclosures & lobbying",
  compare: "Compare officials",
  fix: "Report a correction",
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
const years = Array.from({ length: 10 }, (_, i) => String(2026 - i));
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const num = (n) => Number(n).toLocaleString("en-US"),
  usd = (n) => (n === "" ? "Unreported" : "$" + num(n));
const link = (u, n) =>
  /^https?:\/\//i.test(u) &&
  !/(?:github\.com|githubusercontent\.com|\.(?:json|csv|zip)(?:[?#]|$))/i.test(
    u,
  )
    ? `<a class="source" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(n)} →</a>`
    : "";
const btn = (s, fn, cl = "") =>
    `<button class="${cl}" onclick="${esc(fn)}">${esc(s)}</button>`,
  jump = (p, s = pages[p], cl = "") => btn(s, `go('${p}')`, cl);
const note = (s) => `<div class="note">${s}</div>`,
  tag = (s) => `<span class="tag">${esc(s)}</span>`;
const norm = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const options = (a, v) =>
  a
    .map((t) => `<option ${t === v ? "selected" : ""}>${esc(t)}</option>`)
    .join("");
const pick = (id, a, v, fn = "query()") =>
  `<select aria-label="${esc(a[0])}" id="${id}" onchange="${fn}">${options(a, v)}</select>`;
let D,
  P,
  V,
  all,
  route,
  trail = [],
  state = {},
  items = [],
  limit = 24,
  choice = {},
  stars = [],
  pair = [],
  storageOK = true,
  scope = "",
  year = "",
  body = "",
  term = "";
function loadPrefs() {
  try {
    ({
      choice = {},
      stars = [],
      pair = [],
    } = JSON.parse(localStorage.getItem("ga-record-1") || "{}"));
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
    alert("Storage unavailable. Changes will last only in this tab.");
  }
}
function go(p, q = "", b = "", y = "", id = "") {
  detail.close();
  let h =
    "#" +
    p +
    (q || b || y || id ? "?" + new URLSearchParams({ q, b, y, id }) : "");
  if (location.hash === h) render();
  else location.hash = h;
}
onhashchange = () => {
  if (D) render();
};
function render() {
  $("menu").value = "";
  detail.close();
  trail = [];
  let [p, params] = location.hash.slice(1).split("?"),
    a = new URLSearchParams(params);
  route = Object.hasOwn(pages, p) ? p : "home";
  term = a.get("q") || "";
  year = a.get("y") || "";
  body = a.get("b") || "";
  scope = Object.hasOwn(P, a.get("id")) ? a.get("id") : "";
  $("nav").innerHTML = Object.keys(tabs)
    .filter((k) => k !== "my")
    .map(
      (k) =>
        `<a href="#${k}" class="${(tabs[route] ? route : "more") === k ? "on" : ""}">${tabs[k]}</a>`,
    )
    .join("");
  $("nav")
    .querySelector(".on")
    ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  main.innerHTML =
    route === "home"
      ? home()
      : `<div class="eyebrow">Georgia Record / 2017–2026</div><h1>${pages[route]}</h1><div id="page"></div>`;
  if (route !== "home") {
    if (lists[route]) listPage();
    else $("page").innerHTML = special[route]();
  }
  window.scrollTo(0, 0);
}
function photo(p, big = false) {
  return D.pics[p.id]
    ? `<img class="portrait ${big ? "big" : ""}" src="data:image/webp;base64,${D.pics[p.id]}" alt="${esc(p.n)}">`
    : `<div class="portrait ${big ? "big" : ""}">${esc(
        p.n
          .split(" ")
          .slice(0, 2)
          .map((a) => a[0])
          .join(""),
      )}</div>`;
}
function seat(p) {
  return (
    p.b + (p.d ? (/House|Senate/.test(p.b) ? " · District " : " · ") + p.d : "")
  );
}
const card = (p) =>
  `<button class="card" onclick="show('person','${p.id}')">${photo(p)}<div><b>${esc(p.n)}</b><div class="muted">${esc(seat(p))}</div><small>${esc([p.p, p.s].filter(Boolean).join(" · "))}</small></div><span aria-hidden="true">${stars.includes(p.id) ? "★" : "›"}</span></button>`;
const grid = (a) => `<div class="grid">${a.map(card).join("")}</div>`;
const art = `<svg viewBox="0 0 480 290" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">
<circle cx="280" cy="195" r="159" fill="#e8ba76"/><path fill="#f5ce92" d="M128 146h87l-25 5h-64M314 99h142l-92 6h-57M111 191h333v5H111"/>
<g stroke="#123e37" stroke-width="3" fill="#f4e9c9"><path d="M165 290v-88h218v88M59 290v-56h422v56M211 193v-54h124v54"/>
<path fill="#d0a054" d="M206 135q2-58 67-76 65 18 67 76z"/><path d="M237 134q2-49 36-75 36 28 36 75M263 62V45h20v17M273 45V26" fill="none"/><circle cx="273" cy="23" r="4" fill="#ffd788"/><path d="M201 134h144v9H201z"/>
${Array.from({ length: 9 }, (_, i) => `<path d="M${219 + 13.5 * i} 178v-26q4-7 8 0v26" fill="#336155"/>`).join("")}
<path d="M188 193v-11h170v11M116 230l157-48 157 48zM148 231h250v10H148z"/><path d="M172 221l101-29 101 29z" fill="#82a193"/>
${Array.from({ length: 11 }, (_, i) => `<path d="M${159 + 21.8 * i} 241v52h12v-52" fill="#ced7bd"/>`).join("")}</g><path fill="#0b3933" d="M0 290q33-48 81-35 13-40 55-10l16 45M381 290q7-59 39-41 18-45 60-25v66"/></svg>`;
const stat = (n, t, p) =>
  `<button class="stat" onclick="go('${p}')"><strong>${num(n)}</strong><span>${t} <b>→</b></span></button>`;
function home() {
  const totals = years.map(
    (y) => D.votes.filter((v) => v.t.startsWith(y)).length,
  );
  return `<div class="hero">${art}<div><div class="eyebrow">Georgia • 2017 – 2026</div><h1>Who represents you?</h1><p>Check their votes, follow the money and read the original records.</p>
 <form onsubmit="event.preventDefault();go('people',$('search').value.trim())"><input id="search" aria-label="ZIP or official name" placeholder="Georgia ZIP or name" required><button>Find officials →</button></form></div></div>
 <div class="stats">${stat(all.filter((p) => !p.s).length, "State & federal roster", "people")}${stat(D.votes.length, "Roll calls", "votes")}${stat(D.money.length, "FEC summaries", "money")}${stat(D.meet.length, "Local topics", "local")}</div>
 <div class="row"><h2>Statewide offices</h2>${jump("people", "All officials →", "link")}</div><div class="muted">Selected by office · December 2026 roster</div>
 ${grid(["ga-governor", "O000174", "W000790"].map((id) => P[id]))}
 <div class="panel"><div class="row"><h2>Roll calls by year</h2>${jump("votes", "Browse votes →", "link")}</div><div class="muted">Georgia General Assembly and Congress · Select a year to view records</div><div class="chart">${years
   .map(
     (y, i) =>
       `<button onclick="go('votes','','','${y}')" aria-label="${y} · ${totals[i]} roll calls"><b>${num(totals[i])}</b><i style="height:${(totals[i] * 65) / Math.max(...totals)}%"></i><span>${y}</span></button>`,
   )
   .reverse()
   .join("")}</div></div>
 <div class="tools">${jump("compare")}${jump("budget")}${jump("claims")}${jump("ethics")}${jump("elections")}${jump("schools")}${jump("sources", "How we count")}</div>`;
}
const lists = {
  people: [
    "Find by name, ZIP, office, district or place",
    "Roster includes statewide officers and state and federal legislators. Choose All listings for previous terms and local offices. ZIP searches show the current state and federal roster.",
  ],
  votes: [
    "Search bill, motion or keyword",
    "Counts distinct roll calls. Read the motion before interpreting a vote. One motion may cover several bills.",
  ],
  bills: [
    "Bill number or keyword",
    "2025–26 regular session · Includes resolutions and measures that never reached a floor vote.",
  ],
  money: [
    "Candidate name or FEC ID",
    "Federal Georgia candidates · Two-year cycles, including non-winners. Receipts include transfers and loans. Coverage dates vary.",
  ],
  trades: [
    "Member, ticker or company",
    "Partial coverage · Five Georgia filers. VoteGA reports a retrieval failure for Richard McCormick. Transactions may involve family members. A filing alone establishes no misconduct.",
  ],
  local: [
    "County, city, keyword or agency",
    "Selected local agendas and minutes. A keyword match does not establish that a policy was adopted.",
  ],
  orders: [
    "Order number, category or topic",
    "Governor’s orders · 2020–26 archive.",
  ],
  schools: [
    "Search school districts",
    "District directory. Individual member coverage is limited to the Troup County board in this beta.",
  ],
  elections: [
    "Office, candidate or district",
    "Certified November and December 2026 results via VoteGA. Election wins and taking office are separate events.",
  ],
  budget: [
    "Budget bill or topic",
    "Georgia appropriations measures identified by title, 2025–26. Appropriations authorize funds. Follow Open Georgia for actual expenditure records.",
  ],
};
function listPage() {
  let p = route,
    [placeholder, intro] = lists[p],
    official = scope ? P[scope] : null;
  let filters = ["people", "votes"].includes(p)
    ? pick(
        "body",
        [
          "All offices",
          ...(p === "votes" ? ["GA chambers"] : []),
          "GA House",
          "GA Senate",
          "US House",
          "US Senate",
          ...(p === "people" ? ["Statewide", "Local"] : []),
        ],
        body,
      )
    : "";
  if (p === "people")
    filters +=
      pick(
        "period",
        [
          "State & federal roster",
          "All listings",
          "Earlier or inactive",
          "Local listings",
        ],
        body === "Local"
          ? "Local listings"
          : term && !/^\d{5}$/.test(term)
            ? "All listings"
            : "",
      ) +
      pick("party", [
        "All parties",
        "Democratic",
        "Republican",
        "Independent",
        "Unlisted",
      ]);
  if (p === "votes")
    filters += pick("position", [
      "All positions",
      ...(scope ? ["Yea", "Nay", "Not voting", "Excused"] : []),
      "My choices",
    ]);
  if (p === "local")
    filters += pick("topic", [
      "All topics",
      "data-center",
      "alpr",
      "land-use",
      "local-taxes",
    ]);
  if (["votes", "orders", "trades", "money", "local"].includes(p))
    filters += pick(
      "year",
      [
        p === "money" ? "All cycles" : "All years",
        ...(p === "votes" ? ["2025–26"] : []),
        ...years.filter((y) => p !== "money" || +y % 2 === 0),
      ],
      year,
    );
  $("page").innerHTML =
    `${p === "elections" ? '<div class="panel"><b>Personal reminder</b> · Pick a date to check your registration. ' + link("https://mvp.sos.ga.gov/", "Georgia My Voter Page") + '<div class="tools"><input type="date" id="remdate" aria-label="Reminder date">' + btn("Download calendar event", "reminder()") + "</div></div>" : ""}<p>${intro}</p>${official ? note("Filtered to " + esc(official.n) + " " + jump(p, "Clear official", "link")) : ""}
 ${p === "people" ? btn("Compare (" + pair.length + "/2)", "go('compare')", "primary") : p === "budget" ? link("https://open.ga.gov/", "Open Georgia spending") : p === "local" ? btn("Local officials", "go('people','','Local')") + jump("schools") : p === "money" ? jump("ethics", "Georgia campaign reports") : p === "schools" ? btn("Troup board", "go('people','Troup County Schools','Local')") : ""}
 <div class="tools"><input id="q" aria-label="${placeholder}" value="${esc(term)}" placeholder="${placeholder}" oninput="query()">${filters}${jump(p, "Reset", "link")}</div>
 <div id="hint"></div><div class="row"><b id="count"></b>${jump("sources", "Sources & coverage", "link")}</div><div id="results"></div><div id="next"></div>`;
  query();
}
const val = (id) => $(id)?.value || "";
function query() {
  let exact = /^(hb|sb|hr|sr)\s*\d+(ex)?$/i.test(val("q").trim()),
    q = norm(val("q")),
    b = val("body"),
    y = val("year").startsWith("All") ? "" : val("year"),
    pos = val("position"),
    party = val("party"),
    period = val("period"),
    topic = val("topic"),
    match = (...a) => !q || norm(a.join(" ")).includes(q);
  $("hint").innerHTML = "";
  limit = 24;
  if (route === "people") {
    let zip = /^\d{5}$/.test(q),
      z = D.zip[q];
    if (zip)
      $("hint").innerHTML = note(
        z
          ? esc(z.city) +
              " · Possible districts only. ZIPs cross boundaries. " +
              link("https://mvp.sos.ga.gov/", "Verify your precinct") +
              cite("VoteGA · Georgia district boundaries and ZIP crosswalk")
          : "No ZIP match. Try an official’s name.",
      );
    if (zip && period !== "State & federal roster")
      $("period").selectedIndex = 0;
    if (!zip && q && period === "State & federal roster")
      $("hint").innerHTML = btn(
        "Include local and earlier records",
        "$('period').selectedIndex=1;query()",
        "link",
      );
    items = all.filter((p) => {
      if (
        (!b.startsWith("All") && p.b !== b) ||
        (!party.startsWith("All") && (p.p || "Unlisted") !== party)
      )
        return false;
      if (zip)
        return (
          z &&
          !p.s &&
          (["US Senate", "Statewide"].includes(p.b) ||
            z[
              {
                "GA House": "stateHouse",
                "GA Senate": "stateSenate",
                "US House": "usHouse",
              }[p.b]
            ]?.some((x) => x.district == p.d))
        );
      return (
        (period === "All listings" ||
          (period === "Local listings"
            ? p.b === "Local"
            : period === "Earlier or inactive"
              ? p.s && p.b !== "Local"
              : !p.s)) &&
        match(p.n, seat(p), p.b, p.d)
      );
    });
    if (zip && z)
      items.sort(
        (a, b) => Number(a.b === "Statewide") - Number(b.b === "Statewide"),
      );
  } else if (route === "votes") {
    items = D.votes.filter(
      (v) =>
        (y === "2025–26" ? v.k === "2025-2026" : v.t.startsWith(y)) &&
        (b.startsWith("All") ||
          b === v.b ||
          (b === "GA chambers" && v.b.startsWith("GA"))) &&
        (!scope || v.v[scope]) &&
        (pos === "All positions" ||
          (pos === "My choices"
            ? choice[v.id]
            : scope
              ? names[v.v[scope]] === pos
              : Object.values(v.v).some((c) => names[c] === pos))) &&
        (exact
          ? v.docs.some((d) => norm(d[0]) === q)
          : match(v.q, v.b, ...v.docs.map((d) => d.slice(0, 2).join(" ")))),
    );
    if (!scope && pos !== "All positions" && pos !== "My choices")
      $("hint").innerHTML = note(
        "Showing motions with at least one listed Georgia member recorded as " +
          esc(pos) +
          ".",
      );
  } else {
    let a =
      { local: D.meet, schools: D.school, budget: D.bills }[route] || D[route];
    items = a
      .filter((x) => {
        if (route === "bills" || route === "budget")
          return (
            (route === "bills" || /appropriation/i.test(x[1])) &&
            (!scope || x[5].includes(scope)) &&
            (exact ? norm(x[0]) === q : match(x[0], x[1], x[2]))
          );
        if (route === "money")
          return (
            (!scope || scope === x[8]) &&
            String(x[0]).startsWith(y) &&
            match(x[1], x[2], P[x[8]]?.n)
          );
        if (route === "trades")
          return (
            (!scope || scope === x[1]) &&
            x[0].startsWith(y) &&
            match(P[x[1]]?.n, x[2], x[3])
          );
        if (route === "local")
          return (
            x[0].startsWith(y) &&
            (topic === "All topics" || x[3] === topic) &&
            match(...x.slice(1, 5))
          );
        return String(x[0]).startsWith(y) && match(...x.slice(0, -1));
      })
      .sort(
        (a, b) =>
          String(
            route === "bills" || route === "budget" ? b[3] : b[0],
          ).localeCompare(
            String(route === "bills" || route === "budget" ? a[3] : a[0]),
          ) * (route === "schools" ? -1 : 1),
      );
  }
  draw();
}
function draw() {
  $("count").textContent = num(items.length) + " results";
  $("results").innerHTML = !items.length
    ? note(
        "No matching records in this snapshot. Try a broader search or reset the filters.",
      )
    : route === "people"
      ? grid(items.slice(0, limit))
      : items.slice(0, limit).map(record).join("");
  $("next").innerHTML =
    items.length > limit
      ? btn(
          "Show more · " + num(items.length - limit) + " left",
          "limit+=24;draw()",
          "primary",
        )
      : "";
}
function box(label, title, body, action = "") {
  return `<article class="record"><div class="muted">${esc(label)}</div><h3>${esc(title)}</h3>${body}<div class="tools">${action}</div></article>`;
}
const voteTitle = (v) =>
  v.docs.length > 1
    ? v.docs.length +
      " measures · " +
      v.docs
        .slice(0, 4)
        .map((d) => d[0])
        .join(", ") +
      "…"
    : [v.docs[0][0], v.docs[0][1]].filter(Boolean).join(" · ") || v.q;
const voteCard = (v, id = "") =>
  box(
    v.t + "  /  " + v.b + "  /  Roll " + v.r,
    voteTitle(v),
    esc(v.q) +
      "<br>" +
      tag(v.res) +
      " " +
      esc(v.a) +
      " yea · " +
      esc(v.z) +
      " nay " +
      (id ? tag(names[v.v[id]]) : "") +
      (choice[v.id] ? tag("You · " + names[choice[v.id]]) : ""),
    btn("Open roll call", `show('vote','${v.id}')`, "primary") +
      link(v.u || v.docs[0][2], "Official record"),
  );
function record(x) {
  const [a, b, c, d, e, f, g, h, i] = x instanceof Array ? x : [];
  switch (route) {
    case "votes":
      return voteCard(x, scope);
    case "bills":
    case "budget":
      return box(
        c + " · " + (d || "").slice(0, 10),
        a + " · " + b,
        "Sponsors listed · " +
          f
            .map((k) =>
              P[k]
                ? btn(P[k].n, `show('person','${k}')`, "link")
                : "ID " + esc(k),
            )
            .join(", "),
        link(e, "Bill history") +
          link(g, "Text") +
          cite("VoteGA · Georgia General Assembly") +
          btn(
            "Find motions",
            `go('votes',${JSON.stringify(a)},'GA chambers','2025–26')`,
          ),
      );
    case "money":
      return box(
        a + " cycle · " + d + " · through " + (h || "date unavailable"),
        c,
        "Receipts <b>" +
          usd(e) +
          "</b> · Individual contributions " +
          usd(g) +
          " · Disbursements " +
          usd(f),
        link(
          "https://www.fec.gov/data/candidate/" + b + "/?cycle=" + a,
          "FEC · " + b,
        ) + cite("Federal Election Commission · " + a + " candidate summary"),
      );
    case "trades":
      return box(
        a + " · " + P[b].n + " · filed " + i,
        (c || "") + " " + (d || ""),
        esc(e) + " · " + esc(f) + " · Owner " + esc(g || "unspecified"),
        link(h, "Original filing") +
          cite("VoteGA · Kadoa congressional transaction reports"),
      );
    case "orders":
      return box(
        a + " · " + b + " · " + c,
        d,
        tag(e),
        link(f, "Signed order") + cite("VoteGA · Georgia Governor’s Office"),
      );
    case "local":
      return box(
        a + " · " + c,
        b + " · " + d,
        "Matched terms · " + esc(e.join(", ")),
        link(f, "Meeting document") +
          cite("VoteGA · agenda and minutes topic index"),
      );
    case "schools":
      return box(
        "School district",
        a,
        "",
        link(b, "District website") +
          cite("VoteGA · Georgia school district directory") +
          link("https://www.gadoe.org/", "Georgia education department"),
      );
    case "elections":
      return box(
        a + " · " + num(d) + " votes",
        b + (c ? " · " + c : ""),
        e
          .map(
            ([n, p, v, w]) =>
              `<div class="divider row"><span>${esc(n)} · ${esc(p)} ${w ? tag("Winner") : ""}</span><b>${num(v)}</b></div>`,
          )
          .join(""),
        link(f, "Results") + cite("Georgia Secretary of State via VoteGA"),
      );
  }
}
const canVote = (v) =>
  !(
    /speaker|election of|electing a/i.test(v.q || "") ||
    Object.values(v.v).some((x) => x === "L" || x === "J")
  );
function show(type, id, replace = false) {
  if (!detail.open) trail = [];
  if (!replace) trail.push([type, id]);
  $("back").style.visibility = trail.length > 1 ? "visible" : "hidden";
  inside.innerHTML = type === "person" ? profile(P[id]) : motion(V[id]);
  if (!detail.open) detail.showModal();
  if (!replace) detail.scrollTop = 0;
}
function prev() {
  trail.pop();
  show(...trail.at(-1), true);
  detail.scrollTop = 0;
}
detail.addEventListener("close", () => {
  if (!detail.open) {
    trail = [];
    if (["my", "compare", "home"].includes(route)) render();
    else if (route === "people" || route === "votes") {
      if (route === "people")
        $("page").querySelector("button.primary").textContent =
          "Compare (" + pair.length + "/2)";
      if (route === "votes" && val("position") === "My choices") query();
      else draw();
    }
  }
});
function toggle(id, kind) {
  let a = kind === "star" ? stars : pair;
  if (a.includes(id)) a.splice(a.indexOf(id), 1);
  else if (kind === "star" || a.length < 2) a.push(id);
  else {
    alert("Remove an official from Compare before adding another.");
    return;
  }
  save();
  if (detail.open) show("person", id, true);
  else render();
}
const binary = (v) => v === "Y" || v === "N";
function stats(id, vs) {
  let cast = vs.filter((v) => canVote(v) && binary(v.v[id])),
    m = cast.filter((v) => choice[v.id]),
    same = m.filter((v) => choice[v.id] === v.v[id]).length;
  let counts = Object.keys(names)
    .map((c) => [names[c], vs.filter((v) => v.v[id] === c).length])
    .filter((x) => x[1]);
  return `<div class="panel"><h3>${num(vs.length)} roll calls with a recorded status</h3>
 <div>${counts.map(([k, n]) => esc(k) + " <b>" + num(n) + "</b>").join(" &nbsp; · &nbsp; ")}</div>
 <p class="muted">Vote participation is not physical attendance. Excused and non-voting statuses are separate.</p>
 <b>Your agreement · ${m.length ? same + " of " + m.length + " (" + Math.round((100 * same) / m.length) + "%)" : "No shared choices yet"}</b>
 ${m.length ? `<div class="line"><i style="width:${(100 * same) / m.length}%"></i></div>` : ""}<div class="muted">Only motions where both chose yea or nay. Self-selected, private sample.</div></div>`;
}
function portraitCredit(p) {
  if (!D.pics[p.id] || !p.credit) return "";
  // Treat all imported metadata as text, even when the publisher supplied HTML.
  const credit = p.credit.replace(/<[^>]*>/g, "").trim();
  return '<div class="muted">Photo · ' + esc(credit) + "</div>";
}

function voteSource(key) {
  if (key === "119")
    return "VoteGA · House Clerk and U.S. Senate, 119th Congress";
  if (/^11[5-8]$/.test(key)) return "UCLA Voteview · " + key + "th Congress";
  return "VoteGA · Georgia General Assembly, " + key + " session";
}

function officeHistory(p, votes) {
  if (!p.h.length) return "";
  const cards = p.h
    .map(([period, chamber, district, party]) => {
      const start = parseInt(period, 10);
      const federal = chamber.startsWith("US");
      const session = federal ? String(115 + (start - 2017) / 2) : period;
      const rows = votes.filter(
        (v) =>
          v.b === chamber &&
          (v.k === session ||
            (session === "2025-2026" && v.k === "2026 special")),
      );
      const counts = {};
      for (const v of rows) counts[v.v[p.id]] = (counts[v.v[p.id]] || 0) + 1;
      const breakdown = Object.entries(names)
        .filter(([code]) => counts[code])
        .map(
          ([code, label]) => esc(label) + " <b>" + num(counts[code]) + "</b>",
        )
        .join(" · ");
      const office =
        {
          "US Senate": "U.S. Senate",
          "US House": "U.S. House",
          "GA House": "Georgia House",
          "GA Senate": "Georgia Senate",
        }[chamber] || chamber;
      const source = federal
        ? (start === 2025 ? "Congress.gov via VoteGA" : "UCLA Voteview") +
          " · " +
          session +
          "th Congress"
        : "Georgia General Assembly via VoteGA";
      const years = [start, start + 1]
        .filter((y) => rows.some((v) => v.t.startsWith(String(y))))
        .map((y) =>
          btn(
            "View " + y + " votes",
            `go('votes','','${chamber}','${y}','${p.id}')`,
            "compact",
          ),
        )
        .join(" ");
      return `<section class="divider term">
      <b>${esc(period.replace("-", "–"))} · ${esc(office)}</b>
      <div>${district ? "District " + esc(district) + " · " : ""}${esc(party === "Democrat" ? "Democratic" : party)}</div>
      <p>${rows.length ? num(rows.length) + " recorded roll calls<br>" + breakdown : "No roll calls linked to this session."}</p>
      ${years}
      <div class="muted">Roster source · ${esc(source)}</div>
      ${rows.length ? '<div class="muted">Votes · ' + esc(voteSource(session)) + (rows.some((v) => v.k === "2026 special") ? " and 2026 special session" : "") + "</div>" : ""}
    </section>`;
    })
    .join("");
  const bio = p.b.startsWith("US")
    ? link(
        "https://bioguide.congress.gov/search/bio/" + p.id,
        "Congressional biography",
      )
    : link(p.u, "Georgia legislator profile");
  return `<details class="history"><summary>Office history &amp; sources</summary>
   <small>Each entry covers a legislative session. Service may span only part of it. Counts include the roll calls with a recorded status for this member.</small>
   ${cards}${bio}</details>`;
}
const cite = (text) =>
  '<span class="muted citation">Source · ' + esc(text) + "</span>";

function profile(p) {
  let id = p.id,
    vs = D.votes.filter((v) => v.v[id]),
    fed = p.b.startsWith("US"),
    ga = p.b.startsWith("GA"),
    m = D.money.filter((x) => x[8] === id),
    t = D.trades.filter((x) => x[1] === id);
  const open = (r, label) =>
    btn(label, `go('${r}','','','','${id}')`, "primary");
  return `<div class="card profile-header">${photo(p, true)}<div><h2>${esc(p.n)}</h2>${esc(seat(p))}<br>${esc([p.p, p.s].filter(Boolean).join(" · "))}<br>${link(p.u, "Official profile")}${portraitCredit(p)}</div></div>
 <div class="tools">${btn(stars.includes(id) ? "★ Saved" : "☆ Save", `toggle('${id}','star')`)}${vs.length ? btn(pair.includes(id) ? "Remove from comparison" : "Add to comparison", `toggle('${id}','pair')`) : ""}${pair.length ? jump("compare", "Compare (" + pair.length + "/2)") : ""}</div>
 ${officeHistory(p, vs)}
 ${p.c.length ? "<details><summary>Committees</summary>" + p.c.map((x) => esc(x)).join(" · ") + "</details>" : ""}
 ${vs.length ? stats(id, vs) + historyRows(id, vs) + open("votes", "All votes →") : note("No individual roll calls indexed for this listing.")}
 <div class="tools">${ga ? open("bills", "2025–26 sponsorships") : ""}${id === "ga-governor" ? jump("orders") : ""}${p.b === "Local" ? btn("Search meetings", `go('local',${JSON.stringify(p.d.split(" · ")[0].replace(/^City of /, ""))})`) : ""}${["ga-governor", "O000174"].includes(id) ? jump("claims") : ""}${jump("ethics")}${jump("fix")}</div>
 ${fed ? note((m.length ? open("money", m.length + " linked FEC summaries") : jump("money", "Search FEC records")) + " " + (t.length ? open("trades", num(t.length) + " disclosures") : id === "M001218" ? "Trade retrieval failed." : "No linked trades in this partial dataset.") + "<br>Only confirmed ID matches appear here.") : ""}
 ${
   vs.length
     ? '<h3 class="push">Latest recorded motions</h3>' +
       vs
         .slice(0, 5)
         .map((v) => voteCard(v, id))
         .join("")
     : ""
 }`;
}
function choose(id, c) {
  if (c) choice[id] = c;
  else delete choice[id];
  save();
  show("vote", id, true);
}
function explain(v) {
  const q = (v.q || "").toLowerCase();
  let meaning = "";
  if (q.includes("cloture"))
    meaning =
      "A yes vote supports limiting debate on the pending matter. It is a separate decision from passing a bill or confirming a nominee.";
  else if (q.includes("nomination"))
    meaning = "A yes vote supports confirming the named nominee.";
  else if (q.includes("previous question"))
    meaning =
      "A yes vote moves toward ending debate and proceeding to a vote on the pending question.";
  else if (q.includes("recommit"))
    meaning =
      "This motion asks to send the measure back to committee. Check the motion for instructions.";
  else if (q.includes("substitute"))
    meaning =
      "The vote concerns replacement language. Check the version linked to this motion before comparing it with an earlier vote.";
  else if (
    q.includes("on the amendment") ||
    q.includes("agreeing to the amendment")
  )
    meaning =
      "A yes vote supports this proposed change. The underlying measure can still receive a separate vote.";
  else if (q.includes("passage") || q.includes("suspend the rules and pass"))
    meaning =
      "A yes vote supports passage in this chamber under the terms shown. The vote alone does not show that the measure became law.";
  else if (v.docs.length > 1)
    meaning = "The chamber considered several measures together on one motion.";
  return meaning
    ? note(
        "<b>What this motion means</b><br>" +
          meaning +
          "<br><small>Rule-based reading guide · " +
          link(
            "https://www.congress.gov/help/legislative-glossary",
            "Congress glossary",
          ) +
          link("https://www.legis.ga.gov/", "Georgia General Assembly") +
          "</small>",
      )
    : "";
}
function historyRows(id, vs) {
  return (
    "<details><summary>Year-by-year votes and non-voting records</summary><small>Open a year to inspect its motions. No roll-call status is inferred for unlisted dates.</small>" +
    years
      .map((y) => {
        const a = vs.filter((v) => v.t.startsWith(y)),
          n = (c) => a.filter((v) => v.v[id] === c).length;
        return a.length
          ? '<div class="divider row">' +
              btn(y, `go('votes','','','${y}','${id}')`, "compact") +
              "<span>" +
              n("Y") +
              " yea · " +
              n("N") +
              " nay · " +
              n("X") +
              " not voting · " +
              n("E") +
              " excused · " +
              (a.length - n("Y") - n("N") - n("X") - n("E")) +
              " other</span></div>"
          : "";
      })
      .join("") +
    "</details>"
  );
}

function motion(v) {
  let rows = Object.keys(v.v)
      .map((k) => P[k])
      .sort(alpha),
    latest = v.b.startsWith("GA")
      ? v.k.slice(0, 4)
      : String(2017 + (Number(v.k) - 115) * 2);
  return `<div class="eyebrow">${esc(v.t)} · ${esc(v.b)} · Roll ${esc(v.r)}</div><h2>${esc(v.q || "Recorded motion")}</h2>
 <p>${tag(v.res)} &nbsp; ${esc(v.a)} yea · ${esc(v.z)} nay <small>Chamber totals as supplied</small></p>
 ${explain(v)}${link(v.u, "Official roll call")}${cite(voteSource(v.k))}
 <div class="panel">${!canVote(v) ? note("Named elections can be encoded as yea or nay by Voteview. Consult the official record for the candidates.") : v.docs.length > 1 ? note("One roll call covers all " + v.docs.length + " measures below. It does not identify a separate choice for each.") : ""}${v.docs.map(([a, b, u]) => '<div class="divider">' + link(u, a || "Document") + (!u ? esc(a) + " " : "") + esc(b) + "</div>").join("")}</div>
 ${canVote(v) ? `<div class="panel"><h3>How would you vote on this motion?</h3><div class="tools">${["Y", "N", ""].map((c) => btn(names[c] || "Clear", `choose('${v.id}','${c}')`, c && choice[v.id] === c ? "active" : "")).join("")}</div><small>Private on this device. No official vote or message is sent.</small></div>` : note("Candidate selection or other nonbinary motion. See the original record for named votes.")}
 <h3>Georgia members · ${rows.length}</h3><input type="search" placeholder="Filter names" aria-label="Filter member names" oninput="filterMembers(this.value)">
 <div id="members">${rows
   .map((p) => {
     let h = p.h.find((x) => x[0].startsWith(latest) && x[1] === v.b);
     return `<div class="divider row"><div>${btn(p.n, `show('person','${p.id}')`, "link")} <small>${esc(h ? [h[3], h[2] ? "District " + h[2] : ""].filter(Boolean).join(" · ") : "")}</small></div>${tag(names[v.v[p.id]])}</div>`;
   })
   .join("")}</div>`;
}
function filterMembers(q) {
  for (let el of $("members").children)
    el.style.display = norm(el.innerText || el.textContent).includes(norm(q))
      ? "flex"
      : "none";
}
function compare() {
  let a = pair.map((k) => P[k]),
    shared = D.votes.filter(
      (v) =>
        pair.length === 2 && canVote(v) && pair.every((k) => binary(v.v[k])),
    ),
    diff = shared.filter((v) => v.v[pair[0]] !== v.v[pair[1]]);
  state.shared = shared;
  state.diff = diff;
  return `<p>Open a legislator’s profile and select Add to comparison. Choose two who served in the same chamber at the same time.</p><div class="tools">${jump("people", "Find officials", "primary")}${pair.length ? btn("Clear comparison", "pair=[];save();render()") : ""}</div>${grid(a)}
 ${a.length < 2 ? "" : !shared.length ? note("No shared yea or nay motions found. Try another pair.") : `<div class="panel"><h2>${num(shared.length - diff.length)} of ${num(shared.length)} votes agreed</h2>All shared yes/no motions, 2017–26. Repeated and procedural votes count individually. This measures agreement, not performance.</div><div class="tools">${btn("Differences (" + diff.length + ")", "comparison('diff',20)")}${btn("All shared votes", "comparison('shared',20)")}</div><div id="matches">${comparison("diff", 20, true)}</div>`}`;
}
function comparison(k, n, ret = false) {
  let list = state[k],
    html =
      list
        .slice(0, n)
        .map((v) =>
          box(
            v.t + " · " + v.b,
            voteTitle(v),
            esc(v.q) +
              "<br>" +
              pair
                .map((id) => esc(P[id].n) + " " + tag(names[v.v[id]]))
                .join(" · "),
            btn("Source & votes", `show('vote','${v.id}')`),
          ),
        )
        .join("") +
      (list.length > n ? btn("Show more", `comparison('${k}',${n + 20})`) : "");
  if (ret) return html;
  $("matches").innerHTML = html;
}
function reminder() {
  let date = val("remdate").replaceAll("-", "");
  if (!date) return;
  download(
    "Election-check.ics",
    "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Georgia Record//EN\r\nBEGIN:VEVENT\r\nUID:" +
      Date.now() +
      "@georgia-record.local\r\nDTSTAMP:" +
      new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) +
      "Z\r\nDTSTART;VALUE=DATE:" +
      date +
      "\r\nSUMMARY:Check Georgia election dates and location\r\nURL:https://mvp.sos.ga.gov/\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n",
    "text/calendar",
  );
}
function download(name, s, type) {
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([s], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const special = {
  compare,
  more: () =>
    `<div class="grid">${["orders", "budget", "claims", "ethics", "schools", "elections", "compare", "fix", "sources"].map((k) => jump(k, pages[k] + " →", "panel")).join("")}</div>`,
  my: () => `${note("Saved on this browser only. Your choices are not verified constituent votes. " + (storageOK ? "" : "Storage is unavailable."))}
 <div class="tools">${jump("people", "Save officials")}${jump("votes", "Choose positions")}${jump("compare")}${btn("Clear local data", "if(confirm('Remove all saved officials, comparisons and choices?')){stars=[];pair=[];choice={};save();render()}")}</div>
 ${grid(stars.map((k) => P[k]).filter(Boolean))}
 ${stars
   .map((k) => {
     let vs = D.votes.filter((v) => v.v[k] && choice[v.id]);
     return vs.length
       ? "<h3>" + esc(P[k].n) + " · selected motions</h3>" + stats(k, vs)
       : "";
   })
   .join("")}
 <h2>My choices · ${Object.keys(choice).length}</h2>${D.votes
   .filter((v) => choice[v.id])
   .map((v) => voteCard(v))
   .join("")}`,
  ethics: () =>
    note(
      "Use the original filings to investigate financial interests. A donation, trade or committee assignment alone does not prove a conflict. There are no automated accusations or misconduct scores.",
    ) +
    box(
      "State records",
      "Georgia filings",
      "Search by name, reporting year and filer type.",
      link(
        "https://media.ethics.ga.gov/Search/Campaign/Campaign_ByName.aspx",
        "Campaign reports",
      ) +
        link(
          "https://media.ethics.ga.gov/search/lobbyist/lobbyist_byname.aspx",
          "Lobbyists & clients",
        ) +
        link("https://ethics.ga.gov/", "Financial disclosures"),
    ) +
    box(
      "Federal records",
      "Congressional filings",
      "Check reporting periods, amendments, ownership and disclosure ranges.",
      link(
        "https://disclosures-clerk.house.gov/FinancialDisclosure",
        "House disclosures",
      ) +
        link("https://efdsearch.senate.gov/search/", "Senate disclosures") +
        link("https://lda.senate.gov/system/public/", "Federal lobbying") +
        jump("trades") +
        jump("money"),
    ),
  claims: () =>
    note(
      "Two office statements illustrate the evidence format. Both are self-reports. Neither has been independently graded. No promise completion rate is calculated from this selection.",
    ) +
    box(
      "2022 · Governor’s office",
      "Brian Kemp · Teacher pay",
      "Kemp described prioritizing teachers and reported a $5,000 increase in salaries during his administration.",
      link(
        "https://gov.georgia.gov/press-releases/2022-07-28/gov-kemp-provides-update-success-teacher-pipeline-initiatives",
        "Office statement",
      ) + jump("budget"),
    ) +
    box(
      "2021 · Senate office",
      "Jon Ossoff · Blind trust",
      "Ossoff’s office reported completing a pledge to move his stock portfolio into a blind trust.",
      link(
        "https://www.ossoff.senate.gov/press-releases/senator-ossoff-leads-on-ethics-fulfills-campaign-promise-to-move-stocks-into-blind-trust/",
        "Office statement",
      ) + jump("ethics"),
    ) +
    note(
      "To examine a change in position, search a topic in Votes and compare the actual motions across years. Similar titles can contain different provisions. No reversal is inferred automatically.",
    ),
  fix: () =>
    `<div class="panel"><h3>Prepare a public correction</h3><p>Include the record ID or office, what needs changing, and a public evidence link. Leave out personal information. Review your draft on GitHub before submitting.</p><textarea id="issue" aria-label="Correction details"></textarea><div class="tools">${btn("Review on GitHub →", `window.open('https://github.com/bmanwithab/Political_Accountability/issues/new?title=Record+correction&body='+encodeURIComponent(val('issue')),'_blank','noopener')`, "primary")}${btn("Save draft", `download('correction.txt',val('issue'),'text/plain')`)}</div></div>`,
  sources: () => `<div class="panel"><h2>What’s included</h2>
 <p>Snapshot dated December 27, 2026. Each file has its own cutoff. The window covers calendar years 2017–2026 through the available records.</p>
 <p><b>Georgia</b> · 6,913 distinct state roll calls from five regular sessions plus the 2026 special session. VoteGA’s passage records are a subset of legislative business. Bills with a shared roll ID count once. Bills and sponsorships cover the 2025–26 regular session only.</p>
 <p><b>Congress</b> · 9,093 roll calls. Voteview supplies 2017–24 and VoteGA supplies 2025–26 through December 21. Georgia member details only. The reported chamber totals can include members from other states. Historical nonbinary votes may be coded as yea or nay by the source. Check the original motion.</p>
 <p><b>Rosters</b> · Alphabetical by display name within searches. Party and district reflect the latest listing on profiles. Vote detail uses the matching session. Previous officeholders, partial terms and members listed for local offices may appear. ZIPs show possible legislative districts using 2023 plans. Use the state voter page for your address.</p>
 <p><b>Financial records</b> · FEC summaries span five cycles. Profile links use explicit FEC IDs only. The motion guide uses simple wording rules and does not analyze the full bill. Stock trades are a partial VoteGA export via Kadoa, filtered by transaction date. Missing filings are unknown. Georgia donations, lobbying, personal finances and spending have separate source portals.</p>
 <p><b>Other coverage</b> · 2020–26 executive orders, 2026 general and runoff contests, selected local listings and meeting topics, school district directory and selected board members. Meetings use VoteGA’s keyword categories. Individual attendance, district opinion, all promises and conflicts have no comprehensive verified dataset here.</p>
 <p><b>Equal treatment</b> · Same filters, labels, ordering and formulas for all parties. No partisan weights or overall scores. The comparison denominator includes only shared binary choices, excluding identified speaker elections. Personal agreement uses your selected binary choices. No demographic or district inference.</p>
 ${jump("fix")}${link("https://www.votega.org/", "VoteGA")}${link("https://voteview.com/articles/data_help_votes", "Vote codes")}${link("https://www.fec.gov/campaign-finance-data/all-candidates-file-description/", "FEC fields")}
 </div><div class="panel"><h2>Where the records come from</h2><p>VoteGA.org · Adapted, filtered, joined and compressed under ${link("https://creativecommons.org/licenses/by-sa/4.0/", "CC BY-SA 4.0")} Original sources include the Georgia General Assembly, Georgia Secretary of State, Governor, local public offices, Clerk of the House, Senate and Congress.gov. ZIP data uses Georgia reapportionment plans, Census blocks, HUD–USPS and USPS. Portrait credits appear on profiles. Third-party media rights remain with their owners.</p>
 <p>Lewis, Jeffrey B., Keith Poole, Howard Rosenthal, Adam Boche, Aaron Rudkin, and Luke Sonnet (2026). ${link("https://voteview.com/", "Voteview: Congressional Roll-Call Votes Database")} Campaign totals from the Federal Election Commission. Files may be revised after this snapshot.</p>
 <h3>Explore public records</h3>
 <div class="divider"><b>Georgia offices and legislation</b><br>${link("https://www.legis.ga.gov/", "General Assembly")}${link("https://www.votega.org/", "VoteGA")}${link("https://gov.georgia.gov/", "Governor’s office")}</div>
 <div class="divider"><b>Congressional service and votes</b><br>${link("https://bioguide.congress.gov/", "Biographical directory")}${link("https://clerk.house.gov/Votes", "House votes")}${link("https://www.senate.gov/legislative/votes_new.htm", "Senate votes")}</div>
 <div class="divider"><b>Elections and financial records</b><br>${link("https://sos.ga.gov/elections-division", "Georgia elections")}${link("https://www.fec.gov/data/", "Campaign finance")}${jump("ethics", "Disclosure searches", "link")}</div></div>`,
};
async function start() {
  $("menu").innerHTML =
    '<option value="">Menu</option>' +
    Object.entries(pages)
      .map(([k, v]) => '<option value="' + k + '">' + esc(v) + "</option>")
      .join("");
  loadPrefs();
  try {
    let bytes = Uint8Array.from(atob(chunks.join("")), (x) => x.charCodeAt(0));
    chunks.length = 0;
    D = await new Response(
      new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).json();
    P = D.people;
    P.F000465.n = "Drew Ferguson IV";
    all = Object.values(P).sort(alpha);
    V = Object.fromEntries(D.votes.map((v) => [v.id, v]));
    render();
  } catch (e) {
    console.error(e);
    main.innerHTML = note(
      "Unable to open records. Use a current browser and keep all data files together. " +
        esc(e.message),
    );
  }
}
function alpha(a, b) {
  return a.n.localeCompare(b.n, "en");
}
start();
