/* "Is this true?" Finds the records that bear on a claim. It never says whether the claim is right.
   Everything runs in the browser, so the claim is not sent anywhere. */

// Reduces a word to a rough stem, so "taxes", "taxed" and "tax" match and "ban" does not match "bank".
function stem(w) {
  const s = w.length > 4 ? w.replace(/(ies|ied)$/, "y").replace(/(ing|ed|es|s)$/, "") : w.replace(/([^s])s$/, "$1");
  return s.replace(/e$/, "").replace(/([bdglmnprt])\1$/, "$1");
}
const stems = (text) => " " + words(text).trim().split(" ").map(stem).join(" ") + " ";
// Everyday words and the terms used in official titles. Both directions count.
const sameTopic = [
  ["gun", "firearm", "weapon", "pistol", "concealed carry"],
  ["abortion", "unborn", "pregnancy", "heartbeat", "born alive"],
  ["immigrant", "immigration", "alien", "migrant", "noncitizen"],
  ["border", "border security"],
  ["teacher", "educator"],
  ["pay", "salary", "compensation", "wage"],
  ["cop", "police", "law enforcement", "peace officer"],
  ["marijuana", "cannabis", "hemp", "thc"],
  ["transgender", "gender", "biological sex"],
  ["vaccine", "vaccination", "immunization"],
  ["obamacare", "affordable care act"],
  ["vet", "veteran"],
  ["shutdown", "continuing appropriations"],
  ["budget", "appropriation"],
  ["phone", "cellphone", "electronic device"],
  ["ev", "electric vehicle"],
  ["ai", "artificial intelligence"],
  ["daycare", "childcare", "child care"],
  ["homeless", "homelessness", "unhoused"],
  ["covid", "coronavirus", "pandemic"],
  ["sports", "athletics", "athlete"],
  ["crypto", "cryptocurrency", "digital asset"],
];
// Words that shape a sentence but don't name a topic.
const fillers = `a about above act action after again against ago all also always am american americans an and any are as ask at away back be became because been before began being believe
  believes between bill bills block blocked both but by called came can cannot cant chamber claim claimed claims come congress congressman congresswoman could cosponsor cosponsored councilman councilwoman
 county cut cuts day days decide decided democrat democratic democrats did didnt district do does doesnt dont down during each end ended even ever every everyone everything fact false first flip flipped
 for from full gave georgia get gets give given go goes going gop got governor had has hasnt have he her hers him his how i if in into introduced is isnt it its just keep keeps kept kill killed know last
 law lawmaker lawmakers laws legislation legislature let lied lie like lieutenant made make makes making many may mayor me measure member members more most much my need never new no nor not nothing now of off office official
 officials oh on once one only opponent oppose opposed opposes opposing or other our out over own party pass passed passes passing people politician politicians position promise promised promises push
 pushed put really record refuse refused rejected rep representative representatives republican republicans resolution reversed said same saw say says see senate senator senators session she should show showed since so
 some sponsor sponsored stand state states still stop stopped such support supported supporter supports take taken takes than that the their them then there these they thing things this those times to too took toward
 tried true try trying two under until up us use used vote voted voter votes voting wants want wanted was wasnt way we well went were what when where whether which while who whole why will with without wont work works
 would wrote year years yes yesterday you your nay yea house been biggest big bought changed change mind record records missed miss money stock stocks trade traded trades trading donor donors donation donations signed sign veto vetoed flop flopped pac pacs corporate`;
// Verbs that can fit any topic. They count, but far less than the topic itself.
const weakWords = "ban allow require raise increase reduce protect create expand limit fund";
const billPattern = /(?<![\w’'.])(?:h\.?\s?j\.?\s?res|s\.?\s?j\.?\s?res|h\.?\s?con\.?\s?res|s\.?\s?con\.?\s?res|h\.?\s?res|s\.?\s?res|h\.?\s?r|h\.?\s?b|s\.?\s?b|s\.?\s?r|s)\.?\s?\d{1,4}(?:ex)?\b/gi;
const billsIn = (text) => [...new Set((String(text).match(billPattern) || []).map(norm))];

// Built on first use, because app.js loads after this file.
let topicIndex;
// Word counts across official titles, and the short official summary where we hold one.
function titleWords() {
  if (topicIndex) return topicIndex;
  const seen = new Map(),
    df = new Map();
  for (const v of D.votes) {
    const text = v.docs.map((d) => d[1]).join(" ") + (v.k === "2025-2026" && v.docs.length === 1 ? " " + billInfo(v.docs[0][0])[3] : "");
    if (!seen.has(text)) seen.set(text, stems(text));
    v.stems = seen.get(text);
    // Names of acts the measure would create. A bill that only amends an act is not a vote on that act.
    v.named = v.docs.flatMap((d) => d[1].split(/[;:"“”]/)).filter((x) => /\bact\b/i.test(x) && !/\b(amend|repeal|provid|consider)/i.test(x)).map(words).join("|");
  }
  for (const s of seen.values()) for (const w of new Set(s.trim().split(" "))) df.set(w, (df.get(w) || 0) + 1);
  return (topicIndex = {
    df,
    texts: [...seen.values()],
    groups: sameTopic.map((group) => group.map((t) => [t, stems(t)])),
    weak: new Set(stems(weakWords).trim().split(" ")),
    skip: new Set(stems(fillers).trim().split(" ")),
  });
}

/* Reading the claim */
const nameParts = (p) => {
  const parts = (s) => words(s).trim().split(" ").filter((w) => !/^(jr|sr|ii|iii|iv)$/.test(w));
  const shownName = parts(p.n);
  return { last: shownName.at(-1), others: [...shownName.slice(0, -1), ...parts(p.formal)].filter((w) => w.length > 1 && w !== shownName.at(-1)) };
};
function peopleIn(raw, tokens) {
  const has = new Set(tokens.map((w) => (w.endsWith("s") && /['’]s\b/.test(raw) ? [w, w.slice(0, -1)] : [w])).flat());
  const named = all.filter(listed).map((p) => [p, nameParts(p)]).filter(([, n]) => n.last.length > 1 && has.has(n.last));
  const full = named.filter(([, n]) => n.others.some((w) => has.has(w)));
  const tier = (p) => (p.b !== "Local" && current(p) ? 0 : p.b !== "Local" ? 1 : 2);
  const sorted = (a) => a.map((x) => x[0]).sort((a, b) => tier(a) - tier(b) || alpha(a, b));
  if (full.length) return { sure: full.length === 1 ? full[0][0] : null, list: sorted(full) };
  // A last name can be an ordinary word, such as Price or Green. Then we ask instead of assuming.
  const list = sorted(named),
    best = list.filter((p) => tier(p) === tier(list[0]));
  if (best.length === 1) {
    const { last } = nameParts(best[0]),
      common = titleWords().df.get(stem(last)) || 0,
      capital = new RegExp("\\b" + last[0].toUpperCase() + last.slice(1), "u").test(raw);
    if (common < (capital ? 25 : 3)) return { sure: best[0], list };
  }
  if (list.length) return { sure: null, list };
  const title = [
    [/\blt\.? gov|lieutenant gov/i, "ga-lt-governor"],
    [/\bgovernor|\bgov\b/i, "ga-governor"],
    [/attorney general/i, "ga-attorney-general"],
    [/secretary of state/i, "ga-secretary-of-state"],
  ].find(([r]) => r.test(raw));
  const p = title && holder(title[1]);
  return { sure: p || null, list: p ? [p] : [] };
}
function yearsIn(raw) {
  const found = [...raw.matchAll(/\b(19|20)\d\d\b/g)].map((m) => m[0]).sort();
  if (!found.length) return null;
  const [from, to] = [found[0], found.at(-1)];
  if (found.length === 1 && /\b(since|after|from)\s+(19|20)\d\d/i.test(raw)) return [from, "9999", "since " + from];
  if (found.length === 1 && /\b(before|until|prior to)\s+(19|20)\d\d/i.test(raw)) return ["0000", to, "through " + to];
  return [from, to, from === to ? from : `${from} to ${to}`];
}
function readClaim(raw, chosen, everyone) {
  const tokens = words(raw).trim().split(" ").filter(Boolean),
    who = peopleIn(raw, tokens),
    person = everyone ? null : chosen || who.sure,
    bills = billsIn(raw),
    { df, texts, groups, skip, weak } = titleWords();
  const nameWords = new Set((person ? [person] : who.sure ? [who.sure] : who.list.slice(0, 1)).flatMap((p) => {
    const n = nameParts(p);
    return [n.last, ...n.others];
  }));
  const terms = [];
  for (const w of words(raw.replace(billPattern, " ").replace(/['’]s\b/g, "")).trim().split(" ")) {
    const s = stem(w);
    if (!s || /^\d+$/.test(w) || nameWords.has(w) || skip.has(s) || (w.length < 3 && !["ev", "ai"].includes(w)) || terms.some((t) => t.stems.includes(` ${s} `))) continue;
    const group = groups.find((g) => g.some(([, x]) => x === ` ${s} `));
    const forms = [...new Set([` ${s} `, ...(group || []).map((x) => x[1])])];
    const n = group ? texts.filter((t) => forms.some((f) => t.includes(f))).length : df.get(s) || 0;
    terms.push({ word: w, stems: forms, also: (group || []).map((x) => x[0]).filter((x) => stem(x) !== s), n, weight: n ? Math.log(1 + texts.length / n) * (weak.has(s) ? 0.1 : 1) : 0 });
  }
  return { raw, who, person, bills, ...actIn(raw, nameWords), years: yearsIn(raw), terms, used: terms.filter((t) => t.n) };
}
// The name of an act in the claim, such as " laken riley act ", and whether any official title uses it.
// A name must start after an everyday word or a person's name, so part of a longer name never counts.
function actIn(raw, names) {
  const list = words(raw).trim().split(" "),
    plain = (w) => !w || names.has(w) || /^\d+$/.test(w) || titleWords().skip.has(stem(w));
  let unknown = false;
  for (let end = list.length - 1; end > 0; end--) {
    if (list[end] !== "act" || plain(list[end - 1])) continue;
    for (let from = Math.max(0, end - 10); from < end; from++) {
      if (plain(list[from]) || !plain(list[from - 1])) continue;
      const phrase = ` ${list.slice(from, end + 1).join(" ")} `;
      if (D.votes.some((v) => v.named.includes(phrase))) return { act: phrase, unknown: false };
    }
    unknown = true;
  }
  return { act: "", unknown };
}
// Keeps the closest matches. Rare words count for more, and a match must cover a fair part of the claim.
function closest(list, text, claim) {
  const total = claim.used.reduce((n, t) => n + t.weight, 0);
  if (!total) return [];
  const scored = list
    .map((x) => {
      const s = text(x),
        hit = claim.used.filter((t) => t.stems.some((f) => s.includes(f)));
      return [x, hit.reduce((n, t) => n + t.weight, 0), hit];
    })
    .filter((x) => x[1]);
  const best = Math.max(0, ...scored.map((x) => x[1]));
  return best < 0.4 * total ? [] : scored.filter((x) => x[1] >= 0.75 * best);
}
const inYears = (claim, date) => !claim.years || (date.slice(0, 4) >= claim.years[0] && date.slice(0, 4) <= claim.years[1]);

/* Records that bear on the claim. Each block is a heading and its content. */
function claimVotes(claim) {
  titleWords();
  const p = claim.person,
    pool = (p ? votesOf(p) : D.votes).filter((v) => inYears(claim, v.t));
  const byBill = claim.bills.length ? pool.filter((v) => v.docs.some((d) => claim.bills.includes(norm(d[0])))) : claim.act ? pool.filter((v) => v.named.includes(claim.act)) : [];
  claim.noVote = !byBill.length && !!(claim.bills.length || claim.act);
  const found = byBill.length
    ? byBill.map((v) => [v, 1, []])
    : claim.bills.length && !claim.used.length
      ? []
      : closest(pool, (v) => v.stems, claim);
  return found.sort((a, b) => b[1] - a[1] || b[0].t.localeCompare(a[0].t));
}
function voteBlock(claim) {
  const p = claim.person,
    found = claimVotes(claim);
  state.found = { final: found.filter((x) => isFinal(x[0])), step: found.filter((x) => !isFinal(x[0])) };
  const none = claim.noVote ? `<p><b>We hold no vote${p ? " by them" : ""}${claim.years ? " in those years" : ""} on ${claim.bills.length ? "a bill with that number" : "a bill with that title"}.</b> They may not have been in office or in that chamber.</p>` : "";
  if (!found.length) return none && `<section><h2>${p ? "Their votes" : "Votes"}</h2>${none}</section>`;
  const cast = state.found.final.filter((x) => p && binary(castBy(p, x[0]))),
    yea = cast.filter((x) => castBy(p, x[0]) === "Y").length;
  return `<section><h2>${p ? "Their votes" : "Votes"}</h2>${none}${none ? "<p>These bills use similar words.</p>" : ""}<p>${plural(state.found.final.length, "final vote")} on matching bills${p && cast.length ? `: ${num(yea)} yea, ${num(cast.length - yea)} nay` : ""}. ${state.found.step.length ? `${plural(state.found.step.length, "vote")} on amendments, nominations or procedure.` : ""}</p>
 <p class="muted">A vote shows what they did on one version of one bill. Bills on a topic can pull in opposite directions, so open a vote to see what a yea meant.</p>
 ${["final", "step"].filter((k) => state.found[k].length).map((k) => `<h3>${k === "final" ? "Final votes" : "Other steps"}</h3><div id="found-${k}">${foundVotes(claim, k, k === "final" ? 6 : 3)}</div>`).join("")}</section>`;
}
function foundVotes(claim, k, n) {
  const list = state.found[k];
  return `<div class="votes">${list
    .slice(0, n)
    .map(([v, , hit]) => voteRow(v, claim.person, hit.length ? `<div class="meta">Matched in the title or official summary: ${esc(hit.map((t) => t.word).join(", "))}</div>` : ""))
    .join("")}</div>${list.length > n ? btn(`Show more (${num(list.length - n)} left)`, `moreFound('${k}',${n + 20})`, "wide") : ""}`;
}
function moreFound(k, n) {
  $("found-" + k).innerHTML = foundVotes(state.claim, k, n);
}
const rowsBlock = (title, intro, rows, after = "") =>
  rows.length
    ? `<section><h2>${title}</h2>${intro ? `<p class="muted">${intro}</p>` : ""}<div class="rows">${rows.slice(0, 5).join("")}</div>${rows.length > 5 ? `<details><summary>${num(rows.length - 5)} more</summary><div class="rows">${rows.slice(5, 60).join("")}</div>${rows.length > 60 ? `<p class="muted">The first 60 are listed. Add a word to narrow it.</p>` : ""}</details>` : ""}${after}</section>`
    : "";
function billBlock(claim) {
  const p = claim.person,
    text = (id, title) => stems(title + " " + (billInfo(id)[3] || ""));
  const matching = (list, id, title, date) => {
    const pool = list.filter((x) => inYears(claim, date(x)));
    const exact = pool.filter((x) => claim.bills.includes(norm(id(x))));
    return exact.length || (claim.bills.length && !claim.used.length)
      ? exact
      : closest(pool, (x) => text(id(x), title(x)), claim).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  };
  const governor = p?.id === "ga-governor";
  const georgia = matching(governor ? D.bills.filter((b) => billStage(b) === billStages[0]) : p ? D.bills.filter((b) => b[5].includes(p.id)) : D.bills, (b) => b[0], (b) => b[1], (b) => b[3]),
    federal = p ? matching(R.congress[p.id]?.own || [], (b) => b[1], (b) => b[2], (b) => b[0]) : [],
    vetoes = governor ? matching(R.governor.vetoes, (b) => b[1], (b) => b[2], (b) => b[0]) : [],
    orders = p?.d === "Governor" ? closest(D.orders.filter((o) => inYears(claim, o[0]) && words(o[1]).includes(words(lastName(p)))), (o) => stems(o[3]), claim).map((x) => x[0]) : [];
  return (
    rowsBlock(governor ? "Bills they signed" : p ? "Georgia bills they sponsored" : "Georgia bills", governor ? "2025–26 regular session only." : "2025–26 regular session only. Sponsors include members who signed on later.", georgia.map(billRow)) +
    rowsBlock("Bills they introduced in Congress", "January 2025 to November 25, 2026, as lead sponsor.", federal.map(congressRow)) +
    rowsBlock("Vetoes", "Bills from the 2025–26 regular session.", vetoes.map(vetoRow)) +
    rowsBlock("Executive orders", "Since 2020.", orders.map(orderRow))
  );
}
function statementBlock(claim) {
  const people = claim.person ? [claim.person] : all.filter(listed),
    wanted = /promis|pledg|vow/i.test(claim.raw) && claim.person;
  const text = (f) => stems([f.claim, f.quote, f.topic, ...(f.evidence || []).map((e) => e.claim)].join(" ")),
    pool = people.flatMap((p) => findingsOf(p).map((f) => [p, f])).filter(([, f]) => wanted || !claim.years || inYears(claim, f.date));
  const named = pool.filter(([, f]) => billsIn(f.claim + " " + f.quote).some((b) => claim.bills.includes(b)));
  const found = [...new Set([...named, ...closest(pool, (x) => text(x[1]), claim).map((x) => x[0]), ...(wanted ? pool.filter((x) => x[1].kind === "promise") : [])])];
  const office = wanted && statements[claim.person.id];
  if (!found.length && !office) return "";
  return `<section><h2>Quotes and reviewed findings</h2>${found
    .map(([p, f]) => (claim.person ? "" : `<h3>${pageLink("official", p.n, { id: p.id }, "")}</h3>`) + (f.earlier ? statementCard(f) : findingCard(f)))
    .join("")}${found.length ? aiFindingNote() : ""}${office ? `<h3>The office’s own statement</h3><p class="muted">Not independently checked.</p>${office}` : ""}</section>`;
}
// Records about a person that don't depend on a bill's topic. The claim's wording picks which to show.
function factBlocks(claim) {
  const p = claim.person;
  if (!p) return "";
  const out = [],
    vs = votesOf(p).filter((v) => inYears(claim, v.t)),
    m = dashboardMetrics(p, vs),
    period = claim.years ? (/^\d/.test(claim.years[2]) ? "in " : "") + claim.years[2] : "since 2017",
    fed = p.b.startsWith("US"),
    say = (r) => r.test(claim.raw),
    open = pageLink("official", "Open their dashboard", { id: p.id });
  if (say(/\b(miss(ed|es|ing)?|skip(s|ped)?|absent|attendance|attends?|no.?show|shows? up|showed up|never vote[sd]?|participat\w+)\b/i) && m.counted) {
    const [here, days] = votingDays(p, vs),
      usual = !claim.years && officeOrder.indexOf(p.b) < 4 && current(p) ? typical(p.b).cast : null;
    out.push(["Voting attendance", `<p>Voted yea or nay on <b>${num(m.cast)} of ${num(m.counted)}</b> eligible votes ${esc(period)}, or ${ratio(m.cast, m.counted)}. ${usual == null ? "" : `The typical ${offices[p.b]} member: ${usual.toFixed(1)}%.`} They took part on ${num(here)} of ${num(days)} voting days. ${num(m.missed)} missed and ${num(m.excused)} excused.</p><p class="muted">The records don’t say why a vote was missed.</p>${open}`]);
  }
  if (say(/bipartisan|party.?line|across the aisle|other party|own party|with (the )?(democrats|republicans)/i) && m.across)
    out.push(["Voting with each party", `<p>They voted with most of the other party on <b>${num(m.common)} of ${num(m.across)}</b> votes, and with most of their own party on <b>${num(m.loyal)} of ${num(m.own)}</b>, ${esc(period)}.</p><p class="muted">Compared with Georgia members of the same chamber. Many votes are routine and draw broad support.</p>${open}`]);
  if (say(/\b(stocks?|trad(e|es|ed|ing)|shares|invest\w*|insider)\b/i)) {
    const trades = D.trades.filter((t) => t[1] === p.id && inYears(claim, t[0])),
      asset = trades.filter((t) => claim.terms.some((x) => words([t[2], t[3]].join(" ")).includes(` ${x.word} `))),
      list = asset.length ? asset : trades;
    out.push(["Stock trades", list.length
      ? `<p>${plural(list.length, "reported transaction")}${asset.length ? " matching the claim’s words" : ""}. Trades may belong to a spouse or child. A report alone is not evidence of misconduct.</p><div class="rows">${list.slice(0, 5).map(tradeRow).join("")}</div>${pageLink("trades", "All of their reported trades", { id: p.id })}`
      : `<p>${fed ? "None in our source for these years. It covers only five Georgia members, so this does not mean there were none." : "Our source covers members of Congress only."}</p><div class="links">${fed ? portals.federal() : portals.state()}</div>`]);
  }
  if (say(/\b(donors?|donat\w+|money|funded|fundrais\w+|raised|contribut\w+|pacs?|lobby\w*|bought|paid|bribe\w*)\b/i)) {
    const money = D.money.filter((x) => x[8] === p.id && (!claim.years || inYears(claim, String(x[0])))).sort((a, b) => b[0] - a[0] || b[4] - a[4]);
    const reports = stateMoneyFor(p).filter(f=>!claim.years || inYears(claim,String(f.year)));
    out.push(["Campaign money and lobbying", `${reports.map(f=>stateLine(f,true)).join("")}${money.length ? `<div class="rows">${money.slice(0, 5).map(moneyRow).join("")}</div>${givers(p)}` : reports.length ? "" : `<p>${fed ? "We hold no matching FEC totals for this person and period." : "Georgia keeps state and local campaign reports in its own database, which we link below."}</p>`}<p class="muted">A donation is not proof of influence.</p><div class="links">${fed ? portals.federal() : portals.state()}</div>`]);
  }
  if (say(/flip.?flop|flipped|revers(ed|al)|changed (his|her|their|its|position|mind|sides?)|both ways|used to (support|oppose)/i)) {
    const found = voteChanges(p),
      total = Object.values(found).flat().length + statementChanges(p).length;
    out.push(["Position changes", `<p>${total ? Object.entries(changeKinds).filter(([k]) => found[k].length).map(([k, [label]]) => `<span>${label}: <b>${num(found[k].length)}</b>.</span>`).join(" ") + (statementChanges(p).length ? ` Reviewed statements: <b>${num(statementChanges(p).length)}</b>.` : "") : "We hold no opposite final votes or reviewed statements for them."}</p><p class="muted">Bills are often rewritten between votes, so an opposite vote may not be a change of mind.</p>${open}`]);
  }
  if (p.id === "ga-governor" && say(/\bveto/i) && !claim.used.length)
    out.push(["Vetoes", `<p><b>${num(R.governor.vetoes.length)}</b> vetoed and <b>${num(R.governor.signed)}</b> signed from the 2025–26 regular session.</p>${open}`]);
  return out.map(([title, html]) => `<section><h2>${title}</h2>${html}</section>`).join("");
}

/* The page */
const examples = ["Did Buddy Carter vote for the Laken Riley Act?", "Did Jon Ossoff vote for the Laken Riley Act?", "Georgia lawmakers voted on hemp in 2025"];
function checkPage() {
  const raw = (args.get("q") || "").slice(0, 240).trim(),
    about = scope && listed(P[scope]) ? P[scope] : null;
  const form = `<p class="lead">Type something you heard about a Georgia official. We find the votes, quotes and filings that bear on it. You decide what they show.</p>
 <form id="claimform" onsubmit="event.preventDefault();checkClaim()"><label class="field"><span>${about && !raw ? `What did you hear about ${esc(about.n)}?` : "What did you hear?"}</span><textarea id="claim" rows="2" maxlength="240" placeholder="Name the official and the topic" onkeydown="if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();checkClaim()}">${esc(raw)}</textarea></label><div class="tools"><button class="primary">Find the records</button></div><p class="muted">We don’t receive what you type. It is searched on your device and kept in this page’s address, so a shared link includes it.</p></form>`;
  if (!raw)
    return `${form}${about ? "" : `<p>Try one: ${examples.map((q) => pageLink("check", q, { q })).join(" ")}</p>`}<section><h2>Why there is no verdict</h2><p>A claim can be accurate and still leave out what matters. The same record can look good to one person and bad to another. We show every matching record we hold, whichever way it points, and say what we could not check.</p></section>`;
  const claim = (state.claim = readClaim(raw, about, args.get("id") === "any")),
    p = claim.person,
    others = claim.who.list.filter((x) => x !== p).slice(0, 8);
  const pickLink = (x, label = x.n) => pageLink("check", label, { q: raw, id: x.id }, "button");
  const nothing = !claim.terms.length && !claim.bills.length;
  const blocks = voteBlock(claim) + statementBlock(claim) + factBlocks(claim) + (nothing ? "" : billBlock(claim));
  const topicWords = claim.terms.map((t) => t.word).join(" "),
    linked = topicWords ? issues.filter((x) => x[2].test(claim.terms.flatMap((t) => [t.word, ...t.also]).join(" "))) : [],
    missing = claim.terms.filter((t) => !t.n).map((t) => t.word),
    also = [...new Set(claim.used.flatMap((t) => t.also))];
  return `${form}
 ${findingsFailed ? note("Reviewed statements could not be loaded just now. Try again in a minute.") : ""}
 <section class="reading"><h2>How we read it</h2>
 ${p ? `<div class="people">${card(p)}</div>` : ""}
 ${!p && others.length ? `<p><b>Did you mean one of these officials?</b></p><div class="tools">${others.map((x) => pickLink(x, `${x.n}, ${seat(x)}`)).join("")}</div><p class="muted">${claim.used.length || claim.bills.length ? "Until you pick one, we show records from everyone." : "Pick one to see the records."}</p>` : ""}
 ${!p && !others.length ? `<p>${args.get("id") === "any" ? "Records from every official." : "We didn’t recognize an official’s name, so these are records from everyone. Add a first and last name to narrow it."}</p>` : ""}
 ${p ? `<p class="muted">Not who you meant? ${others.map((x) => pageLink("check", `${x.n}, ${seat(x)}`, { q: raw, id: x.id })).join(" ")} ${pageLink("check", "Search everyone", { q: raw, id: "any" })}</p>` : ""}
 <p>${[claim.used.length && `Topic words: <b translate="no">${esc(claim.used.map((t) => t.word).join(", "))}</b>.`, also.length && `Also searched: ${esc(also.join(", "))}.`, claim.bills.length && `Bill numbers: <b translate="no">${esc(claim.bills.map((b) => b.toUpperCase()).join(", "))}</b>. <span>Numbers repeat in each session, so check the year.</span>`, claim.years && `Years: <b translate="no">${esc(claim.years[2])}</b>.`, missing.length && `No official title uses: ${esc(missing.join(", "))}.`, claim.unknown && "No vote we hold has that act’s name as its title. Popular names often differ from official titles, so try its bill number."].filter(Boolean).map((x) => `<span>${x}</span>`).join(" ") || "No topic words found."}</p></section>
 ${blocks || (!p && others.length && !claim.used.length ? "" : `<section><h2>No matching records</h2><p>Nothing we hold matches these words. That does not make the claim true or false. Try the bill’s name or number, or a simpler word for the topic.</p></section>`)}
 ${linked.length ? `<section><h2>More on this topic</h2><div class="links">${linked.map(([k, label]) => pageLink("votes", `${p ? "Their final votes" : "Final votes"}: ${label}`, { i: k, k: "final", ...(p ? { id: p.id } : {}) })).join("")}</div></section>` : ""}
 <section><h2>What this search can’t check</h2><ul class="plain"><li>Votes before 2017, and most city, county and school board votes.</li><li>Speeches, ads and social media, unless a person has reviewed the quote for this site.</li><li>Private lives, court cases, motives, or what a bill later caused.</li><li>Whether a yea or nay matches the claim’s wording. Titles can be broad, and matches are by word.</li></ul><h3>Look further</h3><div class="links">${p ? pageLink("official", "Their full dashboard", { id: p.id }) + link(p.u, "Their official website") : ""}${!p || p.b.startsWith("US") ? link("https://www.congress.gov/", "Congress.gov") : ""}${!p || !p.b.startsWith("US") ? link("https://www.legis.ga.gov/", "Georgia General Assembly") : ""}${pageLink("changes", "Position changes")}${pageLink("claims", "Promises")}${pageLink("fix", "Tell us about a missing record")}</div></section>`;
}
function checkClaim() {
  const q = val("claim").trim();
  if (!q) return $("claim").focus();
  // Starting from an official's dashboard keeps that official. A new claim is read afresh.
  go("check", q, "", "", args.get("q") ? "" : scope);
}
