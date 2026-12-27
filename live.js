/* Records fetched daily by updates/update.py on the server. Without them the site uses its snapshot. */
let live = {},
  liveStatus = {};
async function loadLive() {
  if (!location.protocol.startsWith("http")) return;
  const get = async (name) => {
    try {
      const r = await fetch(`live/${name}.json`, { cache: "no-cache", signal: AbortSignal.timeout(8000) });
      return r.ok ? await r.json() : {};
    } catch {
      return {};
    }
  };
  const [votes, records, status] = await Promise.all(["votes", "records", "status"].map(get));
  live = records || {};
  liveStatus = status || {};
  // A malformed update must never stop the site from opening.
  for (const step of [() => liveVotes(votes), () => liveStatewide(live.statewide), () => liveLocal(live.local), liveLists])
    try {
      step();
    } catch (e) {
      console.warn("An update was skipped", e);
    }
}
const person = (id, n, b, d, p, u, s = "", c = []) => ({ id, n, b, d, p, u, s, c, h: [], img: "", credit: "" });
function liveVotes(data) {
  if (!data?.people?.length) return;
  const seated = new Set();
  for (const [id, n, b, d, p, u, s, c] of data.people) {
    if (!/^[\w-]+$/.test(id)) continue;
    seated.add(id);
    // Names stay as they are, because the snapshot's spelling was reviewed by hand.
    if (P[id]) Object.assign(P[id], { b, d, p, u: u || P[id].u, s, c });
    else P[id] = person(id, n, b, d, p, u, s, c);
    const start = b.startsWith("US") ? data.congress : data.biennium;
    if (!P[id].h.some((h) => parseInt(h[0]) === start && h[1] === b)) P[id].h.push([start + "–" + (start + 1), b, d, p]);
  }
  for (const p of Object.values(P))
    if (officeOrder.indexOf(p.b) < 4 && current(p) && !seated.has(p.id)) p.s = "Historical";
  const have = new Set(D.votes.map((v) => v.id));
  for (const v of data.votes) {
    for (const id in v.v) if (!P[id]) delete v.v[id];
    if (!have.has(v.id) && Object.keys(v.v).length) D.votes.push(v);
  }
}
// A statewide id belongs to the office. A new officeholder gets a new page, so nobody inherits a predecessor's record.
function liveStatewide(rows) {
  for (const [id, n, d, p, u] of rows || []) {
    const old = P[id];
    if (!old) continue;
    const same = (x) => norm(lastName({ n: x }));
    if (same(n) === same(old.n) && norm(n)[0] === norm(old.n)[0]) continue;
    const next = id + "-" + words(n).trim().replace(/ /g, "-");
    P[next] = person(next, n, "Statewide", d, p === "Democrat" ? "Democratic" : p, u);
    old.s = "Historical";
    old.next = next;
  }
}
// The person now in a statewide office.
const holder = (id) => P[P[id]?.next] || P[id];
function liveLocal(rows) {
  if (!rows?.length) return;
  const key = (n, d) => norm(n) + "|" + norm(d),
    old = new Map(Object.values(P).filter((p) => /^l\d+$/.test(p.id)).map((p) => [key(p.n, p.d), p]));
  for (const [n, d, p, u, s] of rows) {
    const found = old.get(key(n, d));
    if (found) {
      found.s = s || "Listed";
      old.delete(key(n, d));
    } else {
      const id = "local-" + words(d + " " + n).trim().replace(/ /g, "-");
      P[id] = person(id, n, "Local", d, p === "Democrat" ? "Democratic" : p, u, s || "Listed");
    }
  }
  for (const p of old.values()) p.s = "Historical";
}
function liveLists() {
  if (live.meetings) D.meet = live.meetings;
  if (live.orders) D.orders = live.orders;
  if (live.trades) D.trades = live.trades;
  if (live.money) {
    const cycles = new Set(live.money.rows.map((x) => x[0]));
    D.money = [...D.money.filter((x) => !cycles.has(x[0])), ...live.money.rows];
  }
}
const when = (seconds) => new Date(seconds * 1000).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const updatedNote = () => {
  const last = Math.max(0, ...Object.values(liveStatus).map((s) => s.ok || 0));
  return last ? `Records last updated ${when(last)}.` : "";
};
const pending = "This list appears once the site’s automatic updates have run.";

/* Campaign committees that gave to an official, or spent for or against them */
function givers(p) {
  const byCycle = live.money?.givers?.[p.id];
  if (!byCycle) return `<h4>Committees that gave</h4><p class="muted">${pending}</p>`;
  const [now, ...before] = Object.keys(byCycle).sort().reverse();
  return giversIn(byCycle[now], now) + before.map((y) => `<details><summary>${y} cycle</summary>${giversIn(byCycle[y], y)}</details>`).join("");
}
function giversIn(g, year) {
  const list = (title, rows, [n, total] = [0, 0], text = "") =>
    rows?.length
      ? `<h4>${title}</h4><p class="muted">${text} ${plural(n, "committee")}, ${usd(total)} in all.</p><div class="rank">${rows.map(([name, org, sum, id]) => `<div><span>${link(`https://www.fec.gov/data/committee/${id}/`, name)}${org && org !== "NONE" && norm(org) !== norm(name) ? ` <small>${esc(org)}</small>` : ""}</span><b>${usd(sum)}</b></div>`).join("")}</div>`
      : "";
  return (
    list(`Committees that gave the most, ${year} cycle`, g.gave, g.gaveAll, "Gifts to the campaign from political committees.") +
      (g.employers?.length
        ? `<h4>Where individual donors work</h4><p class="muted">Employers listed by the campaign’s individual donors. The money came from people, not from the employer.</p><div class="rank">${g.employers.map(([name, sum, n]) => `<div><span>${esc(name)} <small>${plural(n, "gift")}</small></span><b>${usd(sum)}</b></div>`).join("")}</div>`
        : "") +
      list("Outside spending in support", g.for, g.forAll, "Spent separately from the campaign.") +
      list("Outside spending against", g.against, g.againstAll, "Spent separately from the campaign.") || `<p class="muted">No committee gifts reported in the ${year} cycle.</p>`
  );
}
const topGiver = (p) => {
  const byCycle = live.money?.givers?.[p.id],
    year = byCycle && Object.keys(byCycle).sort().at(-1);
  return byCycle?.[year].gave?.[0];
};
function filings(p) {
  const rows = live.disclosures?.[p.id];
  if (!rows) return "";
  const one = ([d, kind, url]) => row(day(d), kind, "", link(url, "Read the filing"));
  return `<h4>Filings with the House Clerk</h4><div class="rows">${rows.slice(0, 5).map(one).join("")}</div>${rows.length > 5 ? `<details><summary>Earlier filings (${rows.length - 5})</summary><div class="rows">${rows.slice(5).map(one).join("")}</div></details>` : ""}${cite("Clerk of the U.S. House")}`;
}
function lobbyists(p) {
  const x = live.lobbying?.[p.id];
  if (!x) return p.b.startsWith("US") && current(p) ? `<h4>Lobbyist giving</h4><p class="muted">${pending}</p>` : "";
  return `<h4>Lobbyist giving in their honor, ${x.years.join(" and ")}</h4><p class="muted">Lobbyists and the groups that employ them must report campaign gifts and event costs that name an official. ${plural(x.groups, "group")} reported ${plural(x.items, "item")} worth ${usd(x.total)}. Some repeat the FEC records above. A gift is not proof of influence.</p><div class="rank">${x.top.map(([name, sum, n, d, url]) => `<div><span>${link(url, name) || esc(name)} <small>${plural(n, "item")}, latest ${day(d)}</small></span><b>${usd(sum)}</b></div>`).join("")}</div><p class="muted">Matched by name, so reports with a misspelled name are missed. The Senate cannot vouch for data or analyses once taken from its site.</p>${cite("Lobbying Disclosure Act reports, form LD-203")}`;
}

/* Public money by place */
function schoolBars() {
  const x = live.schools;
  if (!x) return "";
  const rows = Object.entries(x.rows).sort((a, b) => a[0].localeCompare(b[0])),
    most = Math.max(...rows.map((r) => r[1][1]));
  return `<p class="lead">Day-to-day spending per student in ${rows.length} Georgia districts, ${x.year - 1}–${String(x.year).slice(2)} school year. Buildings and debt are left out.</p><div class="filters"><label class="field grow"><span>Find a district</span><input id="district" type="search" placeholder="District name" oninput="filterRank(this.value)"></label></div><div id="districts" tabindex="0" role="region" aria-label="School districts">${rows
    .map(
      ([name, [n, spent, taught, own, state, fed]]) =>
        `<div class="barrow still" data-n="${esc(words(name))}"><b>${esc(name)}</b><span class="line"><i style="width:${(100 * spent) / most}%"></i></span><span>${usd(spent)}</span><small>${num(n)} students.${taught ? ` ${usd(taught)} on instruction.` : ""}${own != null ? ` Funding: ${own}% local, ${state}% state, ${fed}% federal.` : ""}</small></div>`,
    )
    .join("")}</div>${cite("National Center for Education Statistics and Census Bureau, School District Finance Survey")}`;
}
function filterRank(q) {
  for (const el of $("districts").children) el.hidden = !hits(el.dataset.n, q);
}
const spendingYear = () => `federal fiscal year ${live.spending.year}`;
const recipients = (rows) =>
  `<div class="rank">${rows.map(([name, sum]) => `<div><span>${esc(name)}</span><b>${usd(sum)}</b></div>`).join("")}</div>`;
function countySpending(place) {
  const x = place && live.spending?.counties?.[place[0].slice(-5)];
  if (!x || !place[0].startsWith("050")) return "";
  return `<h3>Federal contracts and grants, ${live.spending.year}</h3><p><b>${usd(x[0])}</b>, or ${usd(x[0] / place[2][0])} per resident, for work done in ${esc(place[1])} in ${spendingYear()}. Loans and benefits such as Social Security are left out. One large contract can dominate a small county.</p>${x[1].length ? `<h4>Largest recipients</h4>${recipients(x[1])}` : ""}${cite("USAspending.gov")}`;
}
function zipSpending(zip) {
  const rows = live.spending?.zips?.[zip];
  return rows
    ? `<details><summary>Federal contracts and grants in ${zip}</summary><p class="muted">Largest recipients for work reported in this ZIP code in ${spendingYear()}. Some awards list only a county, so this is not the full total. City and county spending by neighborhood is not published in one place.</p>${recipients(rows)}${cite("USAspending.gov")}</details>`
    : "";
}
const updateLog = () =>
  Object.keys(liveStatus).length
    ? `<h2>Automatic updates</h2><p>The site checks these sources on a schedule. When a check fails, the last good copy stays up.</p><table class="cmp"><thead><tr><th scope="col">Records</th><th scope="col">Last updated</th><th scope="col">Latest check</th></tr></thead><tbody>${Object.values(liveStatus)
        .map((s) => `<tr><th scope="row">${esc(s.source)}</th><td>${s.ok ? when(s.ok) : "Not yet"}</td><td>${s.error ? "Failed. We will try again." : "Worked"}</td></tr>`)
        .join("")}</tbody></table>`
    : "";
