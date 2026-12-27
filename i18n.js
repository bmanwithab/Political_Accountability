/* Spanish. The app writes plain English, and this file translates the finished page.
   Entries live in es.js. Any script can add its own with spanish({ "English": "Español" }).
   Numbers and dates in an entry stand for any number or date. {x} stands for any other words.
   Text with no entry, such as an official bill title, stays in English. */
const language = { on: false, exact: new Map(), patterns: [], cache: new Map(), missing: new Set(), problems: [] };
const monthsEn = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  monthsEs = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const dateText = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?) \\d{1,2}, \\d{4}",
  numberText = "\\d+(?:,\\d{3})*(?:\\.\\d+)?";
const changing = () => new RegExp(`(\\{\\w+\\})|(${dateText})|(${numberText})`, "g");
const literal = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function spanishDate(s) {
  const [, month, d, y] = /^(\w+) (\d+), (\d+)$/.exec(s),
    name = monthsEs[monthsEn.indexOf(month.slice(0, 3))];
  return month.length > 3 ? `${d} de ${name} de ${y}` : `${d} ${name.slice(0, 3)} ${y}`;
}
const shapeOf = (s) => {
  const found = [];
  const shape = s.replace(changing(), (all, wild, date) => {
    found.push(wild || date ? { text: all, wild, date } : { text: all });
    return wild ? "\u0001" : date ? "\u0002" : "\u0003";
  });
  return [shape, found];
};
function spanish(entries) {
  for (const [key, value] of Object.entries(entries)) {
    const [shape, found] = shapeOf(key);
    // Split the Spanish text around the same numbers, dates and {words}.
    const slots = found.map((f, i) => ({ i, text: f.date ? spanishDate(f.text) : f.text })),
      parts = [];
    let rest = value;
    while (rest) {
      let next = null;
      for (const s of slots) {
        const edge = /^\d/.test(s.text) ? ["(?<![\\d.,])", "(?!\\d|[.,]\\d)"] : ["", ""],
          at = s.used ? -1 : rest.search(new RegExp(edge[0] + literal(s.text) + edge[1]));
        if (at >= 0 && (!next || at < next.at || (at === next.at && s.text.length > next.s.text.length))) next = { at, s };
      }
      if (!next) break;
      parts.push(rest.slice(0, next.at), next.s.i);
      rest = rest.slice(next.at + next.s.text.length);
      next.s.used = true;
    }
    parts.push(rest);
    if (slots.some((s) => !s.used)) language.problems.push(key);
    if (found.some((f) => f.wild)) {
      const kinds = { "\u0001": "(.+?)", "\u0002": `(${dateText})`, "\u0003": `(${numberText})` };
      const source = shape.split(/([\u0001-\u0003])/).map((x) => kinds[x] || literal(x)).join("");
      language.patterns.push([new RegExp(`^${source}$`), found, parts]);
    } else language.exact.set(shape, parts);
  }
  language.cache.clear();
}
const fill = (parts, texts) => parts.map((x) => (typeof x === "number" ? texts[x] : x)).join("");
// Spanish for one trimmed piece of text, or null when there is none.
function lookUp(s) {
  if (language.cache.has(s)) return language.cache.get(s);
  const [shape, found] = shapeOf(s);
  let out = null;
  const exact = language.exact.get(shape);
  if (exact) out = fill(exact, found.map((f) => (f.date ? spanishDate(f.text) : f.text)));
  else if (shape === "\u0002") out = spanishDate(s);
  else if (s.includes(" · ")) {
    const parts = s.split(" · ").map((x) => [x, lookUp(x)]);
    if (parts.some((x) => x[1])) out = parts.map(([x, t]) => t ?? x).join(" · ");
  }
  if (out === null)
    for (const [test, slots, parts] of language.patterns) {
      const m = test.exec(s);
      if (!m) continue;
      out = fill(parts, slots.map((f, i) => (f.wild ? (lookUp(m[i + 1]) ?? m[i + 1]) : f.date ? spanishDate(m[i + 1]) : m[i + 1])));
      break;
    }
  if (out === null && s.endsWith(".")) {
    const t = lookUp(s.slice(0, -1));
    if (t !== null) out = t + ".";
  }
  if (language.cache.size > 20000) language.cache.clear();
  language.cache.set(s, out);
  return out;
}
// For text drawn outside the page, such as images and calendar files.
const tr = (s) => (language.on && lookUp(String(s).trim())) || s;

const wasText = new WeakMap(), // what the app wrote and what we replaced it with
  wasAttribute = new WeakMap(),
  labels = ["placeholder", "aria-label", "title", "alt"];
function translateText(node) {
  const s = node.data,
    core = s.trim().replace(/\s+/g, " "),
    box = node.parentElement;
  if (!/[a-z]{2}|\b[A-Z]\b/i.test(core) || wasText.get(node)?.[1] === s || !box || box.closest("[translate=no],script,style,textarea")) return;
  const found = lookUp(core);
  if (found === null) {
    language.missing.add(core);
    // Tell screen readers that a title is in English.
    if (core.split(" ").length > 3 && !box.children.length && !box.lang) {
      box.lang = "en";
      box.dataset.english = "";
    }
    return;
  }
  const next = /^\s*/.exec(s)[0] + found + /\s*$/.exec(s)[0];
  wasText.set(node, [s, next]);
  if (next !== s) node.data = next;
}
function translateLabels(el) {
  if (el.closest("[translate=no]")) return;
  for (const name of labels) {
    const s = el.getAttribute(name);
    if (!s) continue;
    const seen = wasAttribute.get(el) || {};
    if (seen[name]?.[1] === s) continue;
    const found = lookUp(s.trim());
    if (found === null) language.missing.add(s.trim());
    else {
      wasAttribute.set(el, { ...seen, [name]: [s, found] });
      el.setAttribute(name, found);
    }
  }
}
const labelled = labels.map((x) => `[${x}]`).join();
function eachText(root, f) {
  if (root.nodeType === 3) return f(root);
  const walk = document.createTreeWalker(root, 4);
  while (walk.nextNode()) f(walk.currentNode);
}
function translatePage(root) {
  eachText(root, translateText);
  if (root.nodeType !== 1) return;
  if (root.matches(labelled)) translateLabels(root);
  root.querySelectorAll(labelled).forEach(translateLabels);
}
const translator = new MutationObserver((list) => {
  for (const m of list) {
    if (m.type === "childList") m.addedNodes.forEach((n) => n.isConnected && translatePage(n));
    else if (m.type === "attributes") translateLabels(m.target);
    else translateText(m.target);
  }
  translator.takeRecords(); // our own changes
});
function setLanguage(on, remember = true) {
  const root = document.documentElement;
  translator.disconnect();
  language.on = on;
  root.lang = on ? "es" : "en";
  if (on) {
    translatePage(root);
    translator.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: labels });
  } else {
    eachText(root, (n) => {
      const was = wasText.get(n);
      if (was && n.data === was[1]) n.data = was[0];
      wasText.delete(n);
    });
    for (const el of root.querySelectorAll(labelled)) {
      for (const [name, was] of Object.entries(wasAttribute.get(el) || {})) if (el.getAttribute(name) === was[1]) el.setAttribute(name, was[0]);
      wasAttribute.delete(el);
    }
    for (const el of root.querySelectorAll("[data-english]")) {
      el.removeAttribute("lang");
      delete el.dataset.english;
    }
  }
  const button = document.getElementById("lang");
  button.lang = on ? "en" : "es";
  button.innerHTML = on ? "<span>English</span><abbr>EN</abbr>" : "<span>Español</span><abbr>ES</abbr>";
  button.setAttribute("aria-label", on ? "View in English" : "Ver en español");
  document.getElementById("inspanish").hidden = !on;
  if (remember)
    try {
      localStorage.setItem("ga-record-language", on ? "es" : "en");
      // Shared links open in the language they were copied in.
      history.replaceState(history.state, "", location.pathname + (on ? "?lang=es" : "") + location.hash);
    } catch {
      /* The choice lasts until the page closes. */
    }
  document.dispatchEvent(new Event("language"));
}
function startLanguage() {
  let saved = null;
  try {
    saved = localStorage.getItem("ga-record-language");
  } catch {
    /* Storage is blocked. */
  }
  const asked = new URLSearchParams(location.search).get("lang") || saved || navigator.language;
  if (/^es/i.test(asked)) setLanguage(true, false);
}
for (const name of ["confirm", "prompt"]) {
  const ask = window[name].bind(window);
  window[name] = (s, ...more) => ask(tr(s), ...more);
}

// Official titles are in English, so a Spanish search word also finds its English counterpart.
const searchWords = Object.entries({
  educa: "education", escuel: "school", escolar: "school", maestr: "teacher", estudiant: "student", universi: "universit",
  salud: "health", medic: "medic", hospital: "hospital", enfermer: "nurs", seguro: "insurance", droga: "drug", cancer: "cancer",
  impuest: "tax", presupuest: "appropriation", gasto: "appropriation", deuda: "debt",
  crimen: "crim", delito: "crim", polici: "police", tribunal: "court", juez: "judge", carcel: "prison", prision: "prison",
  arma: "firearm", eleccion: "election", vot: "vot", etica: "ethics",
  energi: "energy", ambient: "environment", agua: "water", clima: "climate", electric: "electric",
  emple: "employ", trabaj: "labor", salari: "wage", negoci: "business", empresa: "business",
  inmigra: "immigra", fronter: "border", asilo: "asylum", visa: "visa", deporta: "deport",
  militar: "military", veteran: "veteran", defensa: "defense", viviend: "housing", alquiler: "rent", hipotec: "mortgage",
  transport: "transportation", carreter: "highway", camino: "road", vehicul: "vehicle", conduct: "driver",
  nin: "child", famili: "famil", padres: "parent", aborto: "abortion", embaraz: "pregnan", adopci: "adoption",
  agricult: "agricultur", gobernador: "governor", alcald: "mayor", senado: "senate", camara: "house", condado: "county", ciudad: "city",
  concejal: "council", comisionad: "commissioner", distrito: "district", aranceles: "tariff", comercio: "commerce",
});
const inEnglish = (word) => (language.on && searchWords.find(([k]) => word.startsWith(k))?.[1]) || "";
