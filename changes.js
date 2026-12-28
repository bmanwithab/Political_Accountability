/* Position changes. Votes are compared by rule, for everyone. Statements appear only after a review. */

// One final vote question per measure, chamber and session. Empty when a vote can't be compared.
const measureKey = (v) =>
  v.docs.length === 1 && v.docs[0][0] && isFinal(v) && canVote(v) ? v.b + v.k + norm(v.docs[0][0]) : "";
// The same full title in another session. Yearly budgets and chamber rules reuse titles, so leave them out.
const titleKey = (v) =>
  measureKey(v) && v.docs[0][1] && !isSpending(v) && !/^(making|providing)\b|\brules\b.*\badopt/i.test(v.docs[0][1])
    ? v.b + norm(v.docs[0][1])
    : "";
const changeKinds = {
  same: ["Same motion twice", "The same motion on the same bill came up again in one session, and the vote was different. Our sources don’t show whether the text was amended in between."],
  later: ["Bill came back in a later session", "A bill with the same official title came up in another session, and the latest vote was different. The text of the two bills may differ."],
  step: ["Different step on one bill", "The votes were on different motions for the same bill. Bills are often amended or fully rewritten between steps, so this may not be a change of mind."],
};
const rewrites = /substitute|\bsub\b|amend|agree|concur|conference|\bccr\b/i;
const groupBy = (list, key) => {
  const groups = new Map();
  for (const x of list) {
    const k = key(x);
    if (k) groups.set(k, [...(groups.get(k) || []), x]);
  }
  return [...groups.values()];
};
const bothWays = (list, vote) => new Set(list.map(vote)).size > 1;
// Sorts one measure's final votes into a kind, or "" when the member voted one way.
function changeKind(list, vote) {
  if (!bothWays(list, vote)) return "";
  return groupBy(list, (v) => (rewrites.test(v.q) ? "" : norm(v.q))).some((a) => bothWays(a, vote)) ? "same" : "step";
}
// The last final vote of each session, kept only when one differs from the session before it.
function acrossSessions(list, vote) {
  const last = groupBy(list, (v) => v.k).map((a) => a.reduce((x, v) => (v.t > x.t ? v : x)));
  return bothWays(last, vote) ? last : [];
}
// Votes in each group run oldest to newest. Groups run newest first.
const oldestFirst = (list) => list.slice().sort((a, b) => a.t.localeCompare(b.t) || a.r - b.r);
const newestGroup = (a, b) => b.at(-1).t.localeCompare(a.at(-1).t);
function voteChanges(p) {
  const vote = (v) => castBy(p, v),
    found = { same: [], later: [], step: [] };
  for (const list of changedVotes(p)) found[changeKind(list, vote)].push(oldestFirst(list));
  for (const list of groupBy(votesOf(p).filter((v) => binary(vote(v))), titleKey)) {
    const pair = acrossSessions(list, vote);
    if (pair.length) found.later.push(oldestFirst(pair));
  }
  for (const k in found) found[k].sort(newestGroup);
  return found;
}

/* Statements. The later one holds the earlier one, which can hold one before it. */
const statementChanges = (p) => findingsOf(p).filter((f) => f.kind === "position" && f.earlier);
function statementCard(f) {
  const steps = [];
  for (let x = f; x; x = x.earlier) steps.unshift(x);
  return `<article class="change"><h4>${esc(f.topic)}</h4><ol class="timeline">${steps
    .map((x) => `<li><time>${day(x.date)}</time><div><b>${esc(x.claim)}</b>${findingSource(x)}${link(x.url, "Open the source")}</div></li>`)
    .join("")}</ol><p class="muted">The office was asked about this on ${day(f.asked)}.</p>${f.response ? `<p><b>The official’s explanation:</b> ${esc(f.response)}</p>` : "<p><b>The official’s explanation:</b> We have no reply on file.</p>"}</article>`;
}

// Reviewed findings that name this measure and date from the same session.
function explanations(p, votes) {
  return findingsOf(p)
    .filter((f) => !["matter", "poll"].includes(f.kind))
    .flatMap((f) => [f, ...(f.evidence || [])])
    .filter((f) =>
      votes.some((v) => {
        const start = sessionStart(v),
          year = +f.date.slice(0, 4);
        return billsIn(f.claim + " " + f.quote).includes(norm(v.docs[0][0])) && year >= start && year <= start + 1;
      }),
    );
}
function changeCard(p, votes) {
  const last = votes.at(-1),
    said = explanations(p, votes);
  return `<article class="change"><h4>${billOf(last) ? `<span class="bill">${esc(billOf(last))}</span> ` : ""}${esc(voteTitle(last))}</h4><ol class="timeline">${votes
    .map(
      (v) =>
        `<li><time>${day(v.t)}</time><div>${pill(castBy(p, v))} <b>${esc(guide(v)[1])}</b><div class="meta">${billOf(v) !== billOf(last) ? `As ${esc(billOf(v))}. ` : ""}${esc(outcome(v))}, ${esc(v.a)} to ${esc(v.z)}. Official motion: ${esc(v.q)}</div><div class="links">${btn("Vote details", `show('vote','${v.id}')`, "link")}${link(v.u, "Official roll call")}${link(v.docs[0][2], "Bill page")}</div></div></li>`,
    )
    .join("")}</ol>${said.length ? `<h5>Reviewed statements about this bill</h5><div class="rows">${said.map(findingRow).join("")}</div>` : `<p class="muted">We have no explanation from the official on file.</p>`}</article>`;
}

// The dashboard section. Every official with votes gets it, in the same order.
function changesSection(p) {
  const reviewed = statementChanges(p),
    found = (state.changes = voteChanges(p)),
    kinds = Object.keys(changeKinds).filter((k) => found[k].length);
  return `<p class="lead">Times their recorded votes or reviewed statements differed. People change their minds for good and bad reasons, and bills change too. We show both records and don’t judge which it was.</p>
 ${reviewed.length ? `<h3>Statements</h3>${reviewed.map(statementCard).join("")}${aiFindingNote()}` : ""}
 <h3>Votes</h3>${
   kinds.length
     ? `<div class="chips" id="changeset">${kinds.map((k, i) => btn(`${changeKinds[k][0]} (${num(found[k].length)})`, `drawChanges('${k}',3)`, i ? "" : "active", `data-k="${k}"`)).join("")}</div><div id="theirchanges"></div>`
     : note("No opposite final votes on the same bill or title in these records.")
 }
 <p class="muted">Is there an explanation we should add? Officials and readers can ${pageLink("fix", "send one with a source")}. ${pageLink("changes", "How we compare", {}, "")}</p>`;
}
function drawChanges(k, n) {
  const list = state.changes[k];
  document.querySelectorAll("#changeset button").forEach((b) => b.classList.toggle("active", b.dataset.k === k));
  $("theirchanges").innerHTML =
    `<p class="muted">${changeKinds[k][1]}</p>` +
    list.slice(0, n).map((votes) => changeCard(P[scope], votes)).join("") +
    (list.length > n ? btn(`Show more (${num(list.length - n)} left)`, `drawChanges('${k}',${n + 10})`, "wide") : "");
}

/* The page for everyone, one entry per measure */
let measureChanges;
// Votes hold source ids, and nobody serves in one chamber under two of them.
function allChanges() {
  if (measureChanges) return measureChanges;
  const out = [],
    add = (votes, pickKind) => {
      const who = { same: [], later: [], step: [] };
      for (const id of new Set(votes.flatMap((v) => Object.keys(v.v)))) {
        const cast = votes.filter((v) => binary(v.v[id])),
          kind = pickKind(cast, (v) => v.v[id]);
        if (kind) who[kind].push(id);
      }
      for (const kind in who)
        if (who[kind].length) out.push({ kind, votes: oldestFirst(votes), who: who[kind].map((id) => P[id]).sort(alpha) });
    };
  for (const list of groupBy(D.votes, measureKey)) if (list.length > 1) add(list, changeKind);
  for (const list of groupBy(D.votes, titleKey))
    if (new Set(list.map((v) => v.k)).size > 1) add(list, (cast, vote) => (acrossSessions(cast, vote).length ? "later" : ""));
  return (measureChanges = out.sort((a, b) => newestGroup(a.votes, b.votes)));
}
function changesPage() {
  const reviewed = Object.values(P)
    .filter((p) => listed(p) && statementChanges(p).length)
    .sort(alpha);
  return `<p class="lead">Where votes or statements by the same official differed, with a source for each side. We don’t say why, and we don’t count a change as good or bad.</p>
 ${findingsFailed ? note("Reviewed statements could not be loaded just now. Try again in a minute.") : ""}
 ${reviewed.length ? `<section><h2>Statements</h2><p class="muted">Officials are researched one at a time, so a missing name says nothing about them. Listed by name.</p>${reviewed.map((p) => `<h3>${pageLink("official", p.n, { id: p.id }, "")}</h3><p class="muted">${esc(seat(p))}</p>${statementChanges(p).map(statementCard).join("")}`).join("")}${aiFindingNote()}</section>` : ""}
 <section><h2>Votes</h2><div class="filters">${pick("ckind", "What happened", Object.entries(changeKinds).map(([k, [label]]) => [k, label]), changeKinds[args.get("k")] ? args.get("k") : "same", "drawAllChanges(8)")}${pick("cbody", "Chamber", [["", "All chambers"], ...["GA House", "GA Senate", "US House", "US Senate"].map((b) => [b, offices[b]])], args.get("b") || "", "drawAllChanges(8)")}<label class="field grow"><span>Bill or official</span><input id="cq" type="search" value="${esc(args.get("q") || "")}" placeholder="Bill number, topic or name" oninput="drawAllChanges(8)"></label></div><div id="allchanges"><p class="muted" role="status">Comparing votes…</p></div></section>
 <section><h2>How we compare</h2><p><b>Votes.</b> A computer compares every member’s final yea and nay votes the same way. Amendments, nominations, debate rules and other steps are left out. Budget bills and chamber rules are not compared across sessions, because they reuse titles. Bills with the same title can still say different things, so read both.</p><p><b>Statements.</b> We list a change only with two dated statements in the official’s own words, a review by people from more than one political viewpoint, and a request to the office for its explanation. The explanation is printed with the entry.</p><div class="links">${pageLink("fix", "Send an explanation or a correction")}${pageLink("sources", "Sources and limits")}</div></section>`;
}
function drawAllChanges(n) {
  const kind = val("ckind"),
    b = val("cbody"),
    q = val("cq"),
    bill = billsIn(q);
  const list = allChanges().filter(
    (x) =>
      x.kind === kind &&
      (!b || x.votes[0].b === b) &&
      (!q ||
        (bill.length
          ? x.votes.some((v) => bill.includes(norm(v.docs[0][0])))
          : hits((x.hay ??= words(x.votes[0].docs[0][1])), q) || x.who.some((p) => hits(p.hay, q)))),
  );
  remember({ k: kind === "same" ? "" : kind, b, q });
  $("allchanges").innerHTML =
    `<p class="muted">${changeKinds[kind][1]}</p><p role="status"><b>${plural(list.length, "bill")}</b></p>` +
    list
      .slice(0, n)
      .map(
        ({ votes, who }) =>
          `<article class="change"><div class="votes">${votes.map((v) => voteRow(v)).join("")}</div><details><summary>${plural(who.length, "member")} voted both ways</summary><div class="switchers">${who
            .map((p) => `<div>${pageLink("official", p.n, { id: p.id }, "")}<span>${votes.filter((v) => binary(v.v[p.id])).map((v) => pill(v.v[p.id])).join(" then ")}</span></div>`)
            .join("")}</div></details></article>`,
      )
      .join("") +
    (list.length > n ? btn(`Show more (${num(list.length - n)} left)`, `drawAllChanges(${n + 16})`, "wide") : "");
}
