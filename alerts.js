/* Weekly emails about the offices someone follows. The service is in alerts/.
   Without it this file only says that sign-up isn't open. */
const alerts = { open: false, weekday: 1, zip: "", seats: null, options: [], me: null, step: "", error: "" };

async function loadAlerts() {
  if (!location.protocol.startsWith("http")) return;
  try {
    const reply = await fetch("/alerts/status");
    if (reply.status !== 200) return;
    const status = await reply.json();
    alerts.open = status.open === true;
    alerts.weekday = status.weekday;
  } catch {
    return; // The records work without the email service.
  }
  // Redraw what is already on screen, but not a list someone may be searching.
  if (alerts.open && opened && !detail.open && !lists[route]) refresh();
}
addEventListener("load", loadAlerts);

async function alertsSend(action, body) {
  let reply, data;
  try {
    reply = await fetch("/alerts/" + action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    data = await reply.json();
  } catch {
    throw new Error("The email service didn’t answer. Try again in a minute.");
  }
  if (!reply.ok) throw new Error(data.error);
  return data;
}

/* People follow an office, so the emails carry on when someone new is elected. */
const seatOf = (p) =>
  p.b === "Local" ? "" : p.b === "US Senate" ? p.b : p.b === "Statewide" ? (p.d === "Governor" ? "Governor" : "") : `${p.b} ${p.d}`;
const seatRank = (s) => ["Governor", "US Senate", "US House", "GA Senate", "GA House"].findIndex((x) => s.startsWith(x));
const seatTitle = (s) => {
  const [, chamber, d] = /^(.*) (\d+)$/.exec(s) || [];
  return chamber ? `${offices[chamber]}, District ${d}` : offices[s] || s;
};
const seatPeople = (s) => all.filter((p) => current(p) && listed(p) && seatOf(p) === s);
// The likeliest district is ticked. Others that share the ZIP code are offered.
function seatsForZip(zip) {
  const z = D.zip[zip];
  if (!z) return null;
  const options = [["Governor"], ["US Senate"]];
  for (const [b, k] of [["US House", "usHouse"], ["GA Senate", "stateSenate"], ["GA House", "stateHouse"]])
    for (const x of [...(z[k] || [])].sort((m, n) => n.share - m.share)) options.push([`${b} ${x.district}`, x.share]);
  const best = options.filter(([s], i) => i < 2 || seatRank(s) !== seatRank(options[i - 1][0])).map((o) => o[0]);
  return { options, best };
}
function seatPicker(options, chosen) {
  return `<div class="seats">${options
    .map(([s, share]) => {
      const people = seatPeople(s);
      return `<label><input type="checkbox" name="seat" value="${esc(s)}" ${chosen.includes(s) ? "checked" : ""}><span>${people.length ? people.map((p) => `<b>${profile(p.id)}</b>`).join(", ") : "<b>No one listed right now</b>"}<small>${esc(seatTitle(s))}</small>${share == null || share >= 0.995 ? "" : `<small>${share < 0.01 ? "Covers under 1% of this ZIP code" : `Covers about ${Math.round(share * 100)}% of this ZIP code`}</small>`}</span></label>`;
    })
    .join("")}</div>`;
}
const alertsPicked = () => [...document.querySelectorAll('.seats input:checked')].map((x) => x.value);

/* Links from other pages. They appear only while sign-up is open. */
const alertsLink = (p) =>
  alerts.open && current(p) && seatOf(p) ? pageLink("alerts", "Email me their votes", { id: p.id }, "button") : "";
const alertsHome = () =>
  alerts.open
    ? `<section class="alertband"><div><h2>Get their votes by email</h2><p>One email a week with how your officials voted and what is coming up.</p></div>${pageLink("alerts", "Follow your officials", {}, "button")}</section>`
    : "";
const alertsZip = (zip) =>
  alerts.open && D.zip[zip] ? `<div>${pageLink("alerts", "Get a weekly email about these officials", { q: zip })}</div>` : "";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const alertsRules = () => `<section class="prose"><h2>What you get</h2>
 <p>Final votes on bills come first, with the closest ones at the top. Other votes are counted. Everyone’s list follows the same rules, whatever their party. For the governor you get new executive orders. When hearing dates are in our records, the email lists the next ten days.</p>
 <p>You follow an office. If someone new takes it, their votes arrive without any change from you. We skip weeks with nothing new. Local offices and other statewide offices can’t be followed yet, because our sources have no votes for them.</p>
 <h2>Your privacy</h2>
 <p>We keep your email address and the offices you chose. We don’t keep your ZIP code or name. We don’t track whether you open an email, and we never sell or share the list. The company that delivers the emails handles your address to do that.</p>
 <p>This list is separate from any answers you give under constituent voting. Nothing connects the two. Unsubscribing erases your address.</p></section>`;

function alertsPage() {
  const given = args.get("t") || args.get("c") || "";
  if (!alerts.open)
    return `<p class="lead">A weekly email with how your officials voted and what is coming up.</p>${note(`Sign-up isn’t open yet. You can save officials on this device in the meantime. ${pageLink("people", "Find officials")}`)}${alertsRules()}`;
  const problem = `<output role="alert">${esc(alerts.error)}</output>`;
  if (alerts.step === "sent")
    return `<h2>Check your inbox</h2><p>We sent you a link. Open it and select Confirm to start the emails. It can take a few minutes, and it may land in spam.</p><p>If you already get these emails, the message has a link to change them.</p>${btn("Use a different address", "alerts.step='';refresh()")}`;
  if (alerts.step === "stopped")
    return `<h2>You’re unsubscribed</h2><p>Your email address has been erased.</p>${btn("Sign up again", "alerts.step='';refresh()")}`;
  if (args.get("c") && !alerts.me)
    return `<h2>Confirm your weekly email</h2><p>Select the button to start.</p><form class="alertform" onsubmit="alertsRun(event,'confirm')"><button class="primary">Confirm</button>${problem}</form>`;
  if (args.get("t") && !alerts.me) {
    if (!alerts.error) alertsOpen(given);
    return alerts.error ? `${note(esc(alerts.error))}${pageLink("alerts", "Sign up", {}, "button")}` : `<p role="status">Opening your emails…</p>`;
  }
  if (alerts.me) {
    const { email, seats } = alerts.me;
    return `<h2>${alerts.step === "confirmed" ? "You’re signed up" : "Your weekly email"}</h2><p>Sent on ${weekdays[alerts.weekday]} mornings to <b>${esc(email)}</b></p>
 <form class="alertform" onsubmit="alertsRun(event,'change')"><fieldset><legend>Offices you follow</legend>${seatPicker(alertsOptions(seats), alerts.seats || seats)}</fieldset>${alertsAdd()}<div class="tools"><button class="primary">Save changes</button>${btn("Unsubscribe", "alertsStop()")}</div>${problem}</form>`;
  }
  // Someone arriving from a ZIP search or a dashboard starts with those offices.
  const from = scope && seatOf(P[scope]);
  if (!alerts.options.length && zipOf(args.get("q"))) alertsAddZip(zipOf(args.get("q")));
  else if (from && !alerts.options.some((o) => o[0] === from)) {
    alerts.options.unshift([from]);
    alerts.seats = [...(alerts.seats || []), from];
  }
  return `<p class="lead">One email each ${weekdays[alerts.weekday]} with how your officials voted and what is coming up. Free, and you can stop any time.</p>
 <form class="alertform" onsubmit="alertsRun(event,'join')">${alertsAdd()}${
   alerts.options.length
     ? `<fieldset><legend>Offices to follow</legend>${seatPicker(alertsOptions([]), alerts.seats || [])}</fieldset>
 <label class="field"><span>Email address</span><input name="email" type="email" required maxlength="200" autocomplete="email"></label><button class="primary">Sign up</button><small>We’ll send a link to confirm the address first.</small>`
     : ""
 }${problem}</form>${alertsRules()}`;
}
const alertsOptions = (seats) => {
  const found = new Map([...seats.map((s) => [s]), ...alerts.options].map((o) => [o[0], o]));
  return [...found.values()].sort((a, b) => seatRank(a[0]) - seatRank(b[0]) || (b[1] ?? 1) - (a[1] ?? 1));
};
const alertsAdd = () =>
  `<div class="zipadd"><label class="field"><span>${alerts.me ? "Add officials by ZIP code" : "Your ZIP code"}</span><input id="alertzip" inputmode="numeric" maxlength="10" autocomplete="postal-code" value="${esc(alerts.zip)}" onkeydown="if(event.key==='Enter'){event.preventDefault();alertsFind()}"></label>${btn("Find officials", "alertsFind()")}</div>`;
function alertsAddZip(zip) {
  const found = zip && seatsForZip(zip);
  if (!found) return false;
  alerts.zip = zip;
  alerts.options = found.options;
  alerts.seats = [...new Set([...(alerts.seats || alerts.me?.seats || []), ...found.best])];
  // Offices picked earlier stay on the list.
  for (const s of alerts.seats) if (!alerts.options.some((o) => o[0] === s)) alerts.options.push([s]);
  return true;
}
function alertsFind() {
  const typed = val("alertzip");
  alerts.seats = document.querySelector(".seats") ? alertsPicked() : alerts.seats;
  alerts.error = alertsAddZip(zipOf(typed)) ? "" : "We don’t have that ZIP code. Check the number.";
  if (alerts.error) alerts.zip = typed;
  refresh();
  document.querySelector(alerts.error ? "#alertzip" : ".seats input")?.focus();
}
// Take the private link out of the address bar and the browser history once it has been used.
function alertsDone(step, me = null) {
  Object.assign(alerts, { step, me, error: "", seats: null, options: [], zip: "" });
  try {
    history.replaceState(null, "", "#alerts");
    shown = location.hash;
  } catch {
    /* The page still works with the longer address. */
  }
  refresh();
}
async function alertsOpen(token) {
  try {
    const { me } = await alertsSend("mine", { token });
    if (route === "alerts") alertsDone("", me);
  } catch (e) {
    alerts.error = e.message;
    if (route === "alerts") refresh();
  }
}
async function alertsRun(event, action) {
  event.preventDefault();
  const form = event.target,
    out = form.querySelector("output"),
    button = form.querySelector("button.primary"),
    seats = alertsPicked();
  if (action !== "confirm" && !seats.length) return void (out.textContent = "Choose at least one official.");
  button.disabled = true;
  out.textContent = "Working…";
  try {
    if (action === "join") {
      await alertsSend("join", { email: form.email.value, seats });
      alertsDone("sent");
    } else if (action === "confirm") {
      alertsDone("confirmed", (await alertsSend("confirm", { token: args.get("c") })).me);
    } else {
      alertsDone("", (await alertsSend("change", { token: alerts.me.token, seats })).me);
      toast("Saved.");
    }
  } catch (e) {
    out.textContent = e.message;
    button.disabled = false;
  }
}
async function alertsStop() {
  try {
    await alertsSend("stop", { token: alerts.me.token });
    alertsDone("stopped");
  } catch (e) {
    toast(e.message);
  }
}
// A new link opened in the same tab starts clean.
addEventListener("hashchange", () => {
  if (/^#alerts\?(t|c)=/.test(location.hash)) Object.assign(alerts, { me: null, step: "", error: "", seats: null, options: [], zip: "" });
  else if (!location.hash.startsWith("#alerts")) alerts.step = alerts.error = "";
}, true);
