/* Constituent answers from residents who confirmed a home address. The service is in voice/.
   Without it this file only says that voting isn't open. */
const voice = { open: false, me: null, results: null, form: "join" };

async function loadVoice() {
  if (!location.protocol.startsWith("http")) return;
  try {
    const [status, results] = await Promise.all(["status", "results"].map((x) => fetch("/voice/" + x)));
    if (status.status !== 200 || results.status !== 200) return;
    voice.me = (await status.json()).me;
    voice.results = await results.json();
    voice.open = true;
  } catch {
    return; // The records work without the voting service.
  }
  // Redraw what is already on screen, but not a list someone may be searching.
  if (opened && !detail.open && !lists[route]) refresh();
}
addEventListener("load", loadVoice);

async function voiceSend(action, body = {}) {
  let reply, data;
  try {
    reply = await fetch("/voice/" + action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    data = await reply.json();
  } catch {
    throw new Error("The voting service didn’t answer. Try again in a minute.");
  }
  if (reply.status === 401) voice.me = null;
  if (!reply.ok) throw new Error(data.error);
  if ("me" in data) voice.me = data.me;
  return data;
}
// Every form names its action. Its fields are sent as they are.
async function voiceSubmit(event, action, after) {
  event.preventDefault();
  const form = event.target,
    out = form.querySelector("output"),
    button = form.querySelector("button:not([type])");
  button.disabled = true;
  out.textContent = "Working…";
  try {
    const data = await voiceSend(action, Object.fromEntries(new FormData(form)));
    if (after === "sent") voice.form = "reset";
    refresh();
    toast(
      action === "address"
        ? "Your letter is in the queue."
        : after === "sent"
          ? "If the name and address match, a letter will be mailed."
          : action === "erase"
            ? "Your account and answers are erased."
            : data.me?.verified
              ? "You’re confirmed. Your answers now count."
              : "Done.",
    );
  } catch (e) {
    out.textContent = e.message;
    button.disabled = false;
  }
}
function voiceForm(k) {
  voice.form = k;
  refresh();
}
async function voiceOut() {
  try {
    await voiceSend("signout");
    refresh();
  } catch (e) {
    toast(e.message);
  }
}

/* Who represents whom, and which votes can be compared */
const areaOf = (p) =>
  p.b === "Local" ? "" : p.b === "US Senate" || p.b === "Statewide" ? "GA" : `${p.b} ${p.d}`;
const areaName = (a) => {
  const [, chamber, d] = /^(.*) (\d+)$/.exec(a) || [];
  return chamber ? `${offices[chamber]} District ${d}` : "All of Georgia";
};
// Statewide ids belong to the office, so the name keeps one person's ratings from passing to the next.
const officialKey = (p) => `${p.id}:${norm(p.n).slice(0, 80)}`;
const canRate = (p) => p.b !== "Local" && current(p);
const represents = (p) => voice.me?.verified && voice.me.areas.includes(areaOf(p));
// One bill or resolution in one session. Votes covering several measures can't be compared.
const measureOf = (v) =>
  v.docs.length === 1 && norm(v.docs[0][0]) && isFinal(v) && canVote(v) ? `${v.k}:${norm(v.docs[0][0])}` : "";
// Residents can answer on measures with a final vote in the two years before the newest record.
function isOpen(v) {
  voice.since ??= +D.votes[0].t.slice(0, 4) - 2 + D.votes[0].t.slice(4);
  return v.t >= voice.since && !!measureOf(v);
}
// The official's latest final vote on each measure, in the office they hold now.
function latestVotes(p) {
  const found = new Map();
  for (const v of votesOf(p)) {
    const k = v.b === p.b && measureOf(v);
    if (k && !found.has(k) && binary(castBy(p, v))) found.set(k, v);
  }
  return found;
}
function alignment(p) {
  const answers = voice.results?.positions[areaOf(p)] || {},
    votes = latestVotes(p),
    rows = [];
  for (const [k, [support, oppose]] of Object.entries(answers)) {
    const v = votes.get(k);
    if (v && support !== oppose) rows.push({ v, support, oppose, same: (support > oppose) === (castBy(p, v) === "Y") });
  }
  return rows.sort((a, b) => b.v.t.localeCompare(a.v.t));
}
const approval = (p) => (canRate(p) && voice.results?.ratings[areaOf(p)]?.[officialKey(p)]) || {};

/* Display */
const notPoll =
  "People chose to answer, so this is not a poll and may not reflect the whole district.";
function answerBar(cell, yes) {
  if (!cell) return `<small class="muted">Fewer than ${voice.results.minimum} answers</small>`;
  const [a, b] = cell;
  return `<span class="stack thin" aria-hidden="true"><i class="Y" style="flex:${a}"></i><i class="N" style="flex:${b}"></i></span><small>${ratio(a, a + b)} ${yes}, ${num(a)} of ${num(a + b)} answers</small>`;
}
function voiceRows(p) {
  const labels = ["Constituent approval, by issue", "Alignment with constituents"];
  const why = !voice.open
    ? "Voting by confirmed residents isn’t open yet."
    : p.b === "Local"
      ? "Residents can’t rate local offices yet."
      : !current(p)
        ? "Residents can rate current officials only."
        : "";
  if (why) return labels.map((l) => [l, "Not available", why, pageLink("voice", "How it will work"), true]);
  const rated = Object.entries(approval(p)).sort((a, b) => b[1][0] + b[1][1] - a[1][0] - a[1][1]),
    rows = alignment(p),
    same = rows.filter((x) => x.same).length,
    few = `Shown once ${voice.results.minimum} confirmed residents answer the same question.`,
    more = jump("voice", "See the answers");
  return [
    rated.length
      ? [labels[0], `${plural(rated.length, "issue")} <small>rated</small>`, `Most answered: ${issueNames[rated[0][0]] || esc(rated[0][0])}, ${ratio(rated[0][1][0], rated[0][1][0] + rated[0][1][1])} approve of ${num(rated[0][1][0] + rated[0][1][1])} answers. ${notPoll}`, more]
      : [labels[0], "Not enough answers", few, more, true],
    rows.length
      ? [labels[1], `${num(same)} of ${num(rows.length)}`, `Measures where they voted the way most answering residents wanted. ${notPoll}`, more]
      : [labels[1], "Not enough answers", officeOrder.indexOf(p.b) < 4 ? few : "This office does not cast roll-call votes.", officeOrder.indexOf(p.b) < 4 ? more : "", true],
  ];
}
function voiceSection(p) {
  const area = areaOf(p),
    rated = approval(p),
    rows = alignment(p),
    mine = represents(p),
    n = voice.results.residents[area],
    same = rows.filter((x) => x.same).length;
  const invite = mine
    ? "You live in this district, so your answers count here."
    : voice.me?.verified
      ? "You can rate the officials who represent your own address."
      : `Live here? ${pageLink("voice", voice.me ? "Confirm your address to answer" : "Join and answer")}`;
  return `<p class="lead">Answers from ${n ? num(n) : `fewer than ${voice.results.minimum}`} residents of ${esc(areaName(area))} who confirmed a home address by mail. ${notPoll}</p><p>${invite}</p>
 <h3>Approval by issue</h3><p class="muted">Do you approve of how they handle each issue?</p>${issues
   .map(([k, label]) => {
     const chosen = mine && voice.me.ratings[`${officialKey(p)}|${k}`];
     return `<div class="answer"><b>${label}</b><span class="result">${answerBar(rated[k], "approve")}</span>${mine ? `<span class="tools">${[["approve", "Approve"], ["disapprove", "Disapprove"]].map(([x, t]) => btn(t, `rate('${p.id}','${k}','${chosen === x ? "" : x}')`, chosen === x ? "active" : "", `aria-pressed="${chosen === x}" aria-label="${t}, ${label}"`)).join("")}</span>` : ""}</div>`;
   })
   .join("")}
 ${
   officeOrder.indexOf(p.b) < 4
     ? `<h3>Did they vote with residents?</h3>${
         rows.length
           ? `<p><b>${num(same)} of ${num(rows.length)}</b> votes matched what most answering residents wanted. We use their latest final vote on each measure. Ties are left out.</p>${votePager(p, rows, 5)}`
           : `<p class="muted">No measure has enough answers yet. Open any recent bill under How they voted to answer.</p>`
       }`
     : ""
 }<p class="muted">Counts update once a day. Last update ${day(voice.results.day)}. ${pageLink("sources", "How we count")}</p>`;
}
function votePager(p, rows, n) {
  const draw = (x) =>
    voteRow(
      x.v,
      p,
      `<div class="answer slim"><span class="result">${answerBar([x.support, x.oppose], "support")}</span>${tag(x.same ? "Same as residents" : "Different from residents")}</div>`,
    );
  return `<div class="votes">${rows.slice(0, n).map(draw).join("")}</div>${rows.length > n ? `<details><summary>${num(rows.length - n)} more</summary><div class="votes">${rows.slice(n).map(draw).join("")}</div></details>` : ""}`;
}
async function rate(id, issue, value) {
  const p = P[id];
  try {
    await voiceSend("rating", { official: officialKey(p), area: areaOf(p), issue, value });
    toast(value ? "Answer saved. Counts update once a day." : "Answer removed.");
  } catch (e) {
    toast(e.message);
  }
  const at = $("s-voice");
  if (at) at.innerHTML = `<h2 tabindex="-1">What constituents say</h2>${voiceSection(p)}`;
}

/* Answering on a bill */
function answerButtons(v) {
  const k = measureOf(v),
    chosen = voice.me.positions[k];
  return `<div class="tools">${[["support", "Support"], ["oppose", "Oppose"]].map(([x, t]) => btn(t, `answer(this,'${v.id}','${chosen === x ? "" : x}')`, chosen === x ? "active" : "", `aria-pressed="${chosen === x}"`)).join("")}</div>`;
}
async function answer(button, id, value) {
  const v = V[id],
    at = button.parentElement;
  try {
    await voiceSend("position", { measure: measureOf(v), value });
    toast(value ? "Answer saved. Counts update once a day." : "Answer removed.");
  } catch (e) {
    toast(e.message);
  }
  if (voice.me) at.outerHTML = answerButtons(v);
}
// Shown in the roll-call window, under the private choice.
function voiceBlock(v) {
  if (!voice.open || !isOpen(v)) return "";
  const k = measureOf(v),
    own = voice.me?.verified && voice.me.areas.find((a) => a.startsWith(v.b + " "));
  return `<div class="yours"><h3>Answer as a constituent</h3><p>Do you support ${esc(billOf(v))}? Unlike the choice above, this one is counted, without your name.</p>${
    voice.me?.verified
      ? answerButtons(v)
      : `<p>${pageLink("voice", voice.me ? "Confirm your address to answer" : "Join or sign in to answer")}</p>`
  }${["GA", own]
    .filter(Boolean)
    .map((a) => `<div class="answer"><b>${esc(areaName(a))}</b><span class="result">${answerBar(voice.results.positions[a]?.[k], "support")}</span></div>`)
    .join("")}<small>From residents who confirmed a home address. ${notPoll} Bills can change between votes, so answer on the latest version.</small></div>`;
}

/* The Your voice page */
const field = (name, label, more = "") =>
  `<label class="field"><span>${label}</span><input name="${name}" required ${more}></label>`;
const form = (action, fields, button, after = "") =>
  `<form class="voiceform" onsubmit="voiceSubmit(event,'${action}','${after}')">${fields}<button class="primary">${button}</button><output role="status"></output></form>`;
const passwordField = (label, kind) =>
  field("password", label, `type="password" autocomplete="${kind}" maxlength="200" ${kind === "new-password" ? 'minlength="12"' : ""}`);
const nameField = (more = "") =>
  field("name", "Sign-in name", `autocomplete="username" autocapitalize="none" maxlength="30" ${more}`);
const codeField = field("code", "Code from the letter", 'autocomplete="one-time-code" autocapitalize="characters" maxlength="20"');
const homeFields = () =>
  field("street", "Street address", 'autocomplete="address-line1" maxlength="100"') +
  `<label class="field"><span>Apartment or unit, if any</span><input name="unit" autocomplete="address-line2" maxlength="20"></label>` +
  field("city", "City", 'autocomplete="address-level2" maxlength="60"') +
  field("zip", "ZIP code", 'autocomplete="postal-code" inputmode="numeric" pattern="\\d{5}(-\\d{4})?" maxlength="10"');
const addressForm = () =>
  form(
    "address",
    homeFields() +
      `<label class="agreed"><input type="checkbox" required> I live at this address and I’m 18 or older.</label>`,
    "Mail me a code",
  ) +
  `<p class="muted">We send the address to the U.S. Census Bureau’s lookup to find your districts. We erase it from our records once your letter is mailed.</p>`;
const howVoice = `<ol class="steps"><li><b>Join</b> with a made-up sign-in name. We don’t ask for your real name, email or phone.</li><li><b>Confirm where you live.</b> We mail a code to your home.</li><li><b>Answer.</b> Say what you think of bills and of how your officials handle each issue.</li></ol>`;
const whatWeKeep = `<h2>What we keep</h2><ul class="list"><li>Your sign-in name, a scrambled password, your districts and your answers.</li><li>A scrambled fingerprint of your address, which lets us limit each home to four accounts. Nobody can turn it back into an address without our private key.</li><li>Your address only until your letter is mailed, or 30 days at most.</li></ul><p>We publish counts only, and only when at least ten people answered. The person who runs this site could look up which sign-in name gave which answer, so pick a name that doesn’t identify you. Erasing your account removes everything, and the public counts follow within a day.</p>`;

function voicePage() {
  if (!voice.open)
    return `<p class="lead">Residents will be able to say where they stand on bills and officials, and every dashboard will show whether officials vote the same way.</p>${note("<b>This isn’t open yet.</b> Nothing you do on this site is collected today.")}<h2>How it will work</h2>${howVoice}<p>${notPoll} We will always show how many people answered.</p>`;
  const me = voice.me;
  if (!me) {
    const tabs = `<div class="chips">${[["join", "Join"], ["signin", "Sign in"], ["recover", "Forgot password"]].map(([k, t]) => btn(t, `voiceForm('${k}')`, voice.form === k || (k === "recover" && voice.form === "reset") ? "active" : "")).join("")}</div>`;
    const forms = {
      join: () => howVoice + form("join", nameField('minlength="3" pattern="[A-Za-z0-9_\\-]+"') + passwordField("Password, at least 12 characters", "new-password"), "Join"),
      signin: () => form("signin", nameField() + passwordField("Password", "current-password"), "Sign in"),
      recover: () =>
        `<p>We’ll mail a reset code to the home you confirmed. If you never confirmed one, join again with a new name.</p>${form("recover", nameField() + homeFields(), "Mail me a reset code", "sent")}<p>${btn("I have a reset code", "voiceForm('reset')", "link")}</p>`,
      reset: () => form("reset", nameField() + codeField + passwordField("New password, at least 12 characters", "new-password"), "Set new password"),
    };
    return `<p class="lead">Tell your officials where you stand. Only Georgia residents who confirm a home address are counted.</p>${tabs}${forms[voice.form]()}${whatWeKeep}`;
  }
  const letter = me.letter?.purpose === "address" ? me.letter : null;
  const pending = !letter
    ? ""
    : letter.mailed
      ? `<h2>Enter your code</h2><p>We mailed your letter on ${day(letter.mailed)}. The code works for 30 days.</p>${form("confirm", codeField, "Confirm my address")}`
      : note(`<b>Your letter is waiting to be mailed.</b> You asked for it on ${day(letter.created)}. Come back here when it arrives.`);
  const account = `<section><h2>Your account</h2><p>Signed in as <b>${esc(me.name)}</b>. ${btn("Sign out", "voiceOut()", "link")}</p>${me.verified && !letter ? `<details><summary>I moved</summary>${addressForm()}</details>` : ""}<details><summary>Erase my account and answers</summary>${form("erase", passwordField("Password", "current-password"), "Erase everything")}</details></section>${whatWeKeep}`;
  if (!me.verified)
    return `<p class="lead">${me.until ? `Your address was last confirmed more than a year ago. Confirm it again so your answers count.` : "One step left before you can answer: show us you live in Georgia."}</p>${pending || `<h2>Confirm where you live</h2>${addressForm()}`}${account}`;
  const seen = new Set();
  const ask = D.votes.filter((v) => isKey(v) && isOpen(v) && !seen.has(measureOf(v)) && seen.add(measureOf(v)));
  const left = ask.filter((v) => !me.positions[measureOf(v)]);
  return `<p class="lead">Your address is confirmed until ${day(me.until)}. You’re counted in ${esc(me.areas.map(areaName).join(", "))}.</p>${pending}
 <section><h2>Rate your officials</h2><p>Open an official and choose What constituents say.</p>${grid(all.filter((p) => canRate(p) && listed(p) && represents(p)))}</section>
 <section><h2>Where do you stand?</h2><p class="lead">Measures decided 60 to 40 or closer in the last two years, newest first. You’ve answered on ${num(Object.keys(me.positions).length)}. To answer on any other recent bill, open it from ${pageLink("votes", "All votes", { k: "final" })}.</p>${left.length ? `<div class="votes">${left.slice(0, 10).map((v) => voteRow(v, null, answerButtons(v))).join("")}</div>${btn("Show the next ones", "refresh()", "wide")}` : note("You’ve answered all of these.")}</section>${account}`;
}
const voiceHome = () =>
  voice.open
    ? `<section class="note"><h2>${voice.me?.verified ? "Your voice counts here" : "Do they vote the way you want?"}</h2><p>Residents who confirm a home address can answer on bills and rate their officials. ${pageLink("voice", voice.me ? "Go to your page" : "Join")}</p></section>`
    : "";
const voiceMethod = () =>
  `<h3>Constituent answers</h3><p>${voice.open ? "" : "This isn’t open yet. When it is, these rules apply. "}Only people who enter a code mailed to a Georgia home are counted, for one year at a time. The U.S. Census Bureau’s address lookup supplies their districts, and it can be wrong near a district line. One home can hold up to four accounts, so one person holding several is possible. We don’t check citizenship or voter registration.</p><p>A count appears once ten people have answered, and counts update once a day. Alignment compares the side most residents chose with the official’s latest final vote on the same bill, in the office they hold now. Ties are left out. Residents can answer on bills with a final vote in the last two years. ${notPoll} We don’t adjust the numbers to match the population, and they never affect the participation score.</p>`;
