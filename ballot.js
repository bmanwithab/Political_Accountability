/* Ballot guide. Upcoming races come from the ballot desk (ballot/server.py) when it is on, and from
   ballot/seed.json otherwise. The 2026 ballot comes from the certified results in the snapshot. */
const ballotToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });

async function loadBallot() {
  if (!location.protocol.startsWith("http")) return;
  try {
    const r = await fetch("live/ballot.json", { cache: "no-cache", signal: AbortSignal.timeout(8000) });
    const data = r.ok ? await r.json() : {};
    if (!Array.isArray(data.contests)) return;
    ballotData.contests = data.contests;
  } catch {
    return; // The built-in list still works.
  }
  if (opened && route === "ballot") refresh();
}
addEventListener("load", loadBallot);

const longDay = (s) => new Date(s + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const pastKey = (x) => [x[0], x[1], x[2] ?? ""].join("|");
const officeName = (x) =>
  x[1].replace("US Senate", "U.S. Senate").replace("PSC - ", "Public Service Commission, ") + (x[2] && !/District \d/.test(x[1]) ? ", District " + x[2] : "");
const isMeasure = (x) => /Amendment/.test(x[1]);
const bySurname = (a, b) => lastName({ n: a.name }).localeCompare(lastName({ n: b.name }), "en") || a.name.localeCompare(b.name, "en");

/* One shape for both kinds of race */
function pastContest(x) {
  return {
    key: pastKey(x),
    office: officeName(x),
    date: x[0],
    federal: /^U\.?S/.test(x[1]),
    source: x[5],
    sourceName: districtRace(x) ? "Georgia Secretary of State via Georgia Civic Data" : recordedRace(x) ? "Georgia Secretary of State" : "Georgia Secretary of State results, through VoteGA",
    total: x[3],
    runoff: !x[4].some((c) => c[3]) && x[4].length > 1,
    past: true,
    questions: [],
    candidates: x[4]
      .map(([name, party, votes, won]) => ({ name, party, votes, won, id: candidateId(x, name), ...ballotData.past[pastKey(x) + "|" + name] }))
      .sort(bySurname),
  };
}
function findContest(key) {
  const x = D.elections.find((e) => pastKey(e) === key && !isMeasure(e));
  if (x) return pastContest(x);
  const c = ballotData.contests.find((c) => c.id === key);
  return c && { questions: [], ...c, key: c.id, candidates: [...(c.candidates || [])].sort(bySurname) };
}

/* Side by side. Every candidate gets the same rows in the same order. */
function recordCell(c) {
  const p = Object.hasOwn(P, c.id || "") ? P[c.id] : null;
  if (!p) return `<span class="muted">No voting record on this site. They may have served in an office we don’t cover.</span>`;
  const m = metrics(p);
  return `${m.counted ? `Cast a yea or nay on ${m.score.toFixed(1)}% of eligible votes. ` : "No recorded votes. "}<br>${esc(seat(p))}${current(p) ? "" : ", former member"}<br>${pageLink("official", "Full dashboard", { id: p.id })}`;
}
function moneyCell(c, contest) {
  if (!contest.federal) {
    const year = Number(contest.date.slice(0,4));
    const reports = P[c.id] ? stateMoneyFor(P[c.id]).filter(f=>f.year === year &&
      (f.office==="State Senator" ? contest.office.startsWith("Georgia State Senate,") : f.office==="State Representative" ? contest.office.startsWith("Georgia House of Representatives,") : contest.office.startsWith(f.office)) &&
      (!f.district || contest.office.endsWith("District "+f.district))) : [];
    return (reports.length ? reports.map(stateRecord).join("<br>")+"<br>" : "") + link(statePortal(year), "Search official reports");
  }
  const rows = D.money.filter((x) => String(x[0]) === contest.date.slice(0, 4) && ((c.fec && x[1] === c.fec) || (c.id && x[8] === c.id)));
  return rows.length
    ? rows.map((x) => `<b>${usd(x[4])}</b> raised, <b>${usd(x[5])}</b> spent ${link(`https://www.fec.gov/data/candidate/${x[1]}/?cycle=${x[0]}`, "FEC report")}`).join("<br>")
    : `<span class="muted">Not matched to a report by ID.</span> ${pageLink("money", "Search campaign money", { q: lastName({ n: c.name }) })}`;
}
function answerCell(c, contest, i) {
  const quiet = (s) => `<span class="muted">${s}</span>`;
  if (contest.past) return "";
  if (c.out) return quiet("Withdrew from the race.");
  if (!c.asked) return quiet("Not asked yet.");
  if (!contest.shown) return quiet(`Asked. Answers appear for everyone after ${longDay(contest.due)}.`);
  if (c.held) return quiet("Answer received. Not published:") + ` <span>${esc(c.held)}</span>`;
  if (c.checking) return quiet("Answer received. We are confirming it came from the campaign.");
  if (!c.answers) return quiet(`No answer received by ${longDay(contest.due)}.`);
  return (
    (c.answers[i] ? `<blockquote translate="no">${esc(c.answers[i])}</blockquote>` : quiet("Left blank.")) +
    (c.late ? quiet(`Received ${longDay(c.late)}, after the due date.`) : "")
  );
}
function sideBySide(contest) {
  const a = contest.candidates;
  // Photos appear only when we have one for everybody, so nobody looks more official than an opponent.
  const photos = a.every((c) => D.pics[c.id]);
  const line = (title, cell) =>
    `<section class="faceoff"><h3>${title}</h3><div class="cells">${a.map((c) => `<div><b class="nm" translate="no">${profile(c.id,c.name)}</b><div>${cell(c)}</div></div>`).join("")}</div></section>`;
  const party = (c) => partyBadge(c.party, partyName(c.party) || "No party on this ballot");
  return `<div class="faces" style="--n:${Math.min(a.length, 4)}"><div class="cells names">${a
    .map((c) => `<div>${photos ? photo(P[c.id]) : ""}<h2 translate="no">${profile(c.id,c.name)}</h2><p>${party(c)}${c.inc ? " · Incumbent" : ""}${c.out ? " · Withdrew" : ""}</p>${contest.past ? `<p>${c.votes == null ? "Votes not reported" : `<b>${num(c.votes)} votes</b>${contest.total ? ` (${ratio(c.votes, contest.total)})` : ""}`}${c.won ? " " + tag("Winner") : ""}</p>` : ""}</div>`)
    .join("")}</div>
 ${contest.questions.map((q, i) => line(esc(q), (c) => answerCell(c, contest, i))).join("")}
 ${line("Voting record", recordCell)}
 ${line("Campaign money", (c) => moneyCell(c, contest))}
 ${line("Occupation they listed", (c) => (c.job ? `<span translate="no">${esc(c.job)}</span>` : '<span class="muted">Not in our source.</span>'))}
 ${line("Website", (c) => link(c.web || "", "Visit their website") || '<span class="muted">Not in our source.</span>')}</div>`;
}
function signUp(c) {
  const now = ballotToday();
  if (c.candidates?.length) return `${plural(c.candidates.length, "candidate")}.`;
  if (!c.opens) return "Sign-up dates aren’t confirmed yet.";
  if (now < c.opens) return `Candidates sign up from ${longDay(c.opens)} to ${longDay(c.closes)}. Names appear here after that.`;
  if (now <= c.closes) return `Candidates are signing up until ${longDay(c.closes)}. Names appear here after that.`;
  return `Sign-up closed ${longDay(c.closes)}. We haven’t added the official list yet.`;
}
function contestPage(c) {
  const e = ballotData.elections.find((e) => e.date === c.date);
  const asked = c.questions.length && c.candidates.some((x) => x.asked);
  return `<div class="crumb">${pageLink("ballot", "All races", args.get("q") ? { q: args.get("q") } : {})}</div>
 <h2>${esc(c.office)}</h2><p class="lead">${c.past ? `On the ballot ${longDay(c.date)}.` : `Election day is ${longDay(c.date)}.`} ${c.candidates.length > 1 ? "Candidates are in alphabetical order by last name." : ""}</p>
 ${c.about ? `<p>${esc(c.about)}</p>` : ""}
 ${c.runoff ? note("Nobody won a majority here. The race went to a runoff.") : ""}
 ${e ? `<p>Register to vote by <b>${longDay(e.register)}</b>. If nobody wins a majority, a runoff follows on ${longDay(e.runoff)}.</p>` : ""}
 ${!c.past && !c.candidates.length ? note(signUp(c)) : ""}
 ${c.candidates.length === 1 ? note("Only one candidate is listed for this race.") : ""}
 ${c.candidates.length ? sideBySide(c) : ""}
 ${
   c.past
     ? note("This race was over before we started sending questions, so nobody was asked. For the next elections, every candidate for an office gets the same questions.")
     : asked
       ? note(`Every candidate got the same questions and the same due date, ${longDay(c.due)}. Answers are printed word for word. The words are the candidates’ own, and we haven’t checked their claims.`)
       : note("Every candidate for this office will get the same questions, with the same due date. Their answers will be printed word for word.")
 }
 <div class="tools">${btn("Share", "share(this)")}${btn("Print", "print()")}</div>
 <div class="links">${link(c.source, c.past ? "Results" : "Election notice")}${pageLink("fix", "Report a correction")}</div>${cite(c.sourceName || "Election notice")}`;
}

/* The list of races */
const contestDoor = (key, title, text, q) => `<a href="#ballot?${esc(new URLSearchParams({ c: key, ...(q ? { q } : {}) }))}"><b translate="no">${esc(title)}</b><span>${text}</span></a>`;
function ballotPage() {
  const c = args.get("c") && findContest(args.get("c"));
  if (c) return contestPage(c);
  const q = (args.get("q") || "").trim(),
    zip = zipOf(q),
    z = zip && D.zip[zip],
    now = ballotToday(),
    coming = ballotData.contests.filter((x) => x.date >= now).sort((a, b) => a.date.localeCompare(b.date) || a.office.localeCompare(b.office)),
    dates = ballotData.elections.filter((e) => e.date >= now),
    near = z ? coming.filter((x) => z.counties?.some((k) => k.name === x.county)) : coming;
  const doors = (list) => `<div class="doors">${list.map((x) => contestDoor(x.id, x.office, `${longDay(x.date)}. ${signUp(x)}`, q)).join("")}</div>`;
  return `<p class="lead">See everyone running for an office side by side, with the same facts and the same questions for each.</p>
 ${args.get("c") ? note("We couldn’t find that race. The link may be out of date.") : ""}
 <form class="filters" onsubmit="event.preventDefault();go('ballot',val('bzip'))"><label class="field grow"><span>ZIP code</span><input id="bzip" type="search" inputmode="numeric" autocomplete="postal-code" value="${esc(q)}" placeholder="Five digits"></label><button class="primary">Show my races</button></form>
 ${q && !z ? note("We don’t have that ZIP code. Check the number.") : ""}
 <section><h2>${z ? `Coming up near ${zip}` : "Coming up"}</h2>
 ${near.length ? doors(near) : note(z ? "We haven’t listed a local race near this ZIP code yet." : "We haven’t listed a coming race yet.")}
 <p class="muted">${near.length && z ? "These races are in a county this ZIP code touches. Only voters inside the city or district can vote in them. " : ""}Our list of local races is not complete. ${link("https://mvp.sos.ga.gov/", "See your official ballot")}</p></section>
 ${z ? pastBallot(zip, z) : ""}
 ${
   dates.length
     ? `<section><h2>Election dates</h2><p class="lead">Special elections happen only where a seat is open.</p><div class="rows">${dates.map((e) => row(day(e.date), e.kind, `Register by ${day(e.register)}. Runoff, if needed, ${day(e.runoff)}.`)).join("")}</div>${cite(ballotData.sourceName)}<div class="links">${link(ballotData.source, "Election calendar")}${pageLink("elections", "Set a reminder")}</div></section>`
     : ""
 }
 ${z ? "" : `<section><h2>What was on the 2026 ballot</h2><p class="lead">Enter your ZIP code above to see your own races, or open a statewide one.</p>${pastDoors(D.elections.filter((x) => x[0] === "2026-11-03" && !isMeasure(x) && statewideRace(x)).map((x) => [x]))}</section>`}`;
}
const statewideRace = (x) => !/^U\.S\. House|State Senate|House of Rep|District Attorney/.test(x[1]);
const pastDoors = (list, q) =>
  `<div class="doors">${list
    .map(([x, share]) => {
      const n = [...x[4]].map((c) => c[0]).sort((a, b) => bySurname({ name: a }, { name: b }));
      return `<div class="ballot-door">${contestDoor(pastKey(x), officeName(x), `${x[0] === "2026-12-01" ? "Runoff. " : ""}${share == null || share >= 0.995 ? "" : `Covers about ${Math.round(share * 100)}% of this ZIP code`}`, q)}<span translate="no">${n.map((name) => profile(candidateId(x, name),name)).join(", ")}</span></div>`;
    })
    .join("")}</div>`;
function pastBallot(zip, z) {
  const kinds = { "U.S. House": "usHouse", "Georgia State Senate": "stateSenate", "Georgia House of Representatives": "stateHouse" };
  const list = D.elections
    .filter((x) => !recordedRace(x) && !isMeasure(x))
    .map((x) => (statewideRace(x) ? [x] : [x, z[kinds[x[1]]]?.find((d) => String(d.district) === String(x[2]))?.share || 0]))
    .filter(([, share]) => share === undefined || share >= 0.01);
  const order = Object.keys(kinds);
  list.sort((a, b) => order.indexOf(a[0][1]) - order.indexOf(b[0][1]) || (b[1] || 0) - (a[1] || 0) || a[0][0].localeCompare(b[0][0]));
  return `<section><h2>On your 2026 ballot</h2><p class="lead">Races for ${zip} on November 3 and December 1, 2026. A ZIP code can cross district lines, so your ballot had one race for each kind of seat.</p>${pastDoors(list, zip)}<p class="muted">Districts that cover less than 1% of the ZIP code, district attorneys and ballot questions are left out here. ${pageLink("elections", "See all 2026 results")}</p></section>`;
}
const ballotMethod = () =>
  `<h3>Ballot guide</h3><p>Only candidates on an official list appear, never people who have only announced. Candidates are in alphabetical order by last name and get the same rows. Photos appear only when we have one for everyone in the race. Every candidate for an office gets the same questions and at least seven days to answer. Answers go up for everyone at the same time, word for word. We note a late or missing answer in the same way for everyone. We link a candidate to a dashboard only after confirming they are the same person. Occupations and websites for 2026 come from VoteGA’s copy of the state’s candidate list.</p>`;
