/* One-page report card and share image. Both read the finished dashboard, so their numbers always match it. */
const shareRoot = document.documentElement.dataset.share || ""; // set by deploy/package.sh
// A short address with a preview picture on the hosted site. Elsewhere, the dashboard's own address.
function shareLink(p) {
  if (!p) return location.href;
  if (shareRoot) return location.origin + shareRoot + (language.on ? "es/" : "") + p.id;
  return location.href.split(/[?#]/)[0] + (language.on ? "?lang=es" : "") + "#official?id=" + p.id;
}
function readDashboard(p) {
  const box = document.createElement("template");
  box.innerHTML = dashboard(p);
  const text = (el, s) => el.querySelector(s)?.textContent.replace(/\s+/g, " ").trim() || "";
  const facts = [...box.content.querySelectorAll(".factsheet .fact")].map((f) => [text(f, "span"), text(f, "strong"), text(f, "small:not(.typical)"), text(f, ".typical")]);
  const groups = [...box.content.querySelectorAll("#s-score .score")].map((dl) => [
    dl.previousElementSibling.textContent,
    // The reader's own votes stay private, so that row is left off anything printed or shared.
    [...dl.children].filter((row) => row.querySelector("dt").textContent !== "Agreement with your votes").map((row) => {
      row.querySelectorAll("dd button, dd a").forEach((x) => x.remove());
      return [row.querySelector("dt").innerHTML, row.querySelector("dd b").innerHTML, row.querySelector("dd span").innerHTML, row.className];
    }),
  ]);
  return { facts, groups };
}
const recordDate = () => day(D.votes[0].t);

function reportPage() {
  const p = P[scope];
  if (!p) return `<p class="lead">Pick an official to get a one-page summary you can print or share.</p><form class="finder" role="search"></form>`;
  const { facts, groups } = readDashboard(p),
    votes = votesOf(p),
    key = votes.filter(isKey),
    picked = (key.length ? key : votes.filter(isFinal)).slice(0, 6),
    url = shareLink(p);
  return `<p class="lead">Every official gets the same page. It shows records, not a grade. ${pageLink("official", "Back to dashboard", { id: p.id })}</p>
 <div class="tools">${btn("Print or save as PDF", "print()", "primary")}${btn("Save share image", "saveImage(this)")}${btn("Share", "share(this)")}</div>
 <div class="preview"><article class="sheet" aria-label="Report card">
 <header><b>Georgia Record</b><span>Records through ${recordDate()}</span></header>
 <div class="identity">${photo(p, true)}<div><h2>${profile(p.id)}</h2><p>${esc(seat(p))}</p><p>${partyBadge(p.p)}${status(p) ? ` · ${esc(status(p))}` : ""}</p></div></div>
 ${facts.length ? `<div class="facts4">${facts.map(([label, value, detail, typical]) => `<div><span>${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(detail)}</small>${typical ? `<small>${esc(typical)}</small>` : ""}</div>`).join("")}</div>` : ""}
 <div class="rows12">${groups.map(([name, rows]) => `<h3>${esc(name)}</h3><dl>${rows.map(([label, value, detail, off]) => `<div class="${off}"><dt>${label}</dt><dd>${value}</dd><dd>${detail}</dd></div>`).join("")}</dl>`).join("")}</div>
 ${picked.length ? `<h3>${key.length ? "Latest key votes" : "Latest final votes"}</h3>${key.length ? `<p class="rule">Final votes on bills and resolutions decided 60 to 40 or closer, newest first. The same rule applies to everyone.</p>` : ""}<div class="picked">${picked.map((v) => `<div>${pill(castBy(p, v))}<span class="what"><b>${esc(billOf(v))}</b> <span>${esc(voteTitle(v))}</span></span><small>${esc(outcome(v))} · ${day(v.t)}</small></div>`).join("")}</div>` : ""}
 <footer>${qrCode(url)}<div><p><b>Check every number and its source</b></p><p class="url" translate="no">${esc(url.replace(/^https?:\/\//, ""))}</p><p>Independent and nonpartisan. Every official gets the same rows and formulas. A missing record is not a zero and not a sign of wrongdoing. Data from VoteGA.org (CC BY-SA 4.0), UCLA Voteview, the FEC and public offices.</p></div></footer>
 </article></div>
 <section><h2>Share image</h2><p class="muted">A square picture for social media, with the same numbers as the dashboard.</p><canvas id="card" width="1080" height="1080" role="img" aria-label="Share image"></canvas></section>`;
}
// Keep the sheet to one page: drop the oldest votes first, then tighten the type, then shrink the rows.
function fitReport() {
  const sheet = document.querySelector(".sheet");
  if (!sheet) return;
  // A small preview rounds type up, so the text must fit at the size shown as well as the printed size.
  const shown = Math.min(1, sheet.parentElement.clientWidth / 752),
    rows = sheet.querySelector(".rows12"),
    votes = [...sheet.querySelectorAll(".picked > div")],
    over = () =>
      [1, shown].some((zoom) => {
        sheet.style.zoom = zoom;
        return sheet.lastElementChild.getBoundingClientRect().bottom > sheet.getBoundingClientRect().bottom + 0.5;
      });
  sheet.classList.remove("tight");
  rows.style.zoom = "";
  votes.forEach((v) => (v.hidden = false));
  while (over() && votes.length > 3) votes.pop().hidden = true;
  if (over()) sheet.classList.add("tight");
  while (over() && votes.length > 1) votes.pop().hidden = true;
  for (let zoom = 0.98; over() && zoom > 0.8; zoom -= 0.02) rows.style.zoom = zoom;
  sheet.style.zoom = shown;
}
function startReport() {
  // Wait a moment for the Spanish text, which has a different length.
  requestAnimationFrame(() => {
    fitReport();
    drawCard(P[scope]);
  });
}
addEventListener("resize", () => route === "report" && fitReport());
document.addEventListener("language", () => D && route === "report" && scope && refresh());

/* Share image */
async function drawCard(p) {
  const canvas = $("card");
  if (!canvas) return;
  const c = canvas.getContext("2d"),
    { facts } = readDashboard(p),
    face = getComputedStyle(document.body).fontFamily;
  const font = (size, weight = 400) => (c.font = `${weight} ${size}px ${face}`);
  // Writes wrapped text and returns the y position below it. Shrinks before it cuts anything.
  const write = (s, x, y, width, size, weight, color, lines = 1) => {
    let out;
    for (; ; size -= 2) {
      font(size, weight);
      out = [""];
      for (const w of String(s).split(" ")) {
        const next = (out.at(-1) + " " + w).trim();
        if (c.measureText(next).width <= width || !out.at(-1)) out[out.length - 1] = next;
        else out.push(w);
      }
      if ((out.length <= lines && out.every((l) => c.measureText(l).width <= width)) || size < 20) break;
    }
    c.fillStyle = color;
    for (const l of out) c.fillText(l, x, (y += size * 1.22));
    return y;
  };
  const head = 372;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, 1080, 1080);
  c.fillStyle = "#0f4a3e";
  c.fillRect(0, 0, 1080, head);
  c.save();
  c.beginPath();
  c.roundRect(64, 64, 200, 244, 16);
  c.fillStyle = "#dde7e2";
  c.fill();
  c.clip();
  if (D.pics[p.id]) {
    const img = new Image();
    img.src = "data:image/webp;base64," + D.pics[p.id];
    await img.decode().catch(() => 0);
    const k = Math.max(200 / img.width, 244 / img.height);
    if (img.width) c.drawImage(img, 64 + (200 - img.width * k) / 2, 64 + (244 - img.height * k) * 0.15, img.width * k, img.height * k);
  } else {
    font(80, 700);
    c.fillStyle = "#0f4a3e";
    c.textAlign = "center";
    const box = document.createElement("template");
    box.innerHTML = photo(p);
    c.fillText(box.content.textContent, 164, 214);
    c.textAlign = "left";
  }
  c.restore();
  let y = write(p.n, 304, 66, 712, 66, 750, "#fff", 2);
  y = write(tr(seat(p)), 304, y + 12, 712, 36, 500, "#fff", 2);
  write([p.p || "Party not listed", status(p)].filter(Boolean).map(tr).join(" · "), 304, y + 6, 712, 30, 400, "#dbe8e3");
  y = head + 34;
  for (const [label, value, detail, typical] of facts.slice(0, 3)) {
    write(tr(value), 64, y + 14, 370, 72, 760, "#0f4a3e");
    const below = write(tr(label), 460, y + 4, 556, 31, 700, "#16211e", 2);
    write([tr(detail), typical && tr(typical)].filter(Boolean).join(". "), 460, below + 4, 556, 26, 400, "#52605b", 3);
    y += 178;
    c.fillStyle = "#d9e0dc";
    c.fillRect(64, y - 8, 952, 2);
  }
  if (!facts.length) y = write(tr("We have no votes, bills or campaign totals for this office yet."), 64, y + 20, 952, 40, 500, "#52605b", 3);
  c.fillStyle = "#f2f5f3";
  c.fillRect(0, 948, 1080, 132);
  write("Georgia Record", 64, 958, 420, 36, 760, "#0f4a3e");
  write(location.protocol.startsWith("http") ? location.host : tr("Nonpartisan public records"), 64, 1004, 420, 26, 400, "#52605b");
  c.textAlign = "right";
  write(tr(`Records through ${recordDate()}`), 1016, 960, 520, 26, 600, "#16211e");
  write(tr("Counts, not a grade. Sources on the site."), 1016, 1004, 520, 26, 400, "#52605b");
  c.textAlign = "left";
  canvas.dataset.ready = p.id;
}
async function saveImage() {
  const p = P[scope],
    blob = await new Promise((done) => $("card").toBlob(done, "image/png")),
    name = words(p.n).trim().replace(/ /g, "-") + "-georgia-record.png",
    file = new File([blob], name, { type: "image/png" });
  try {
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] }))
      return await navigator.share({ files: [file], title: p.n, url: shareLink(p) });
  } catch (e) {
    if (e.name === "AbortError") return;
  }
  download(name, blob, "image/png");
}

/* QR code for the printed page: byte mode, medium error correction, versions 2 to 6. */
function qrCode(s) {
  const bytes = [...new TextEncoder().encode(s)];
  // Version: data bytes and error correction bytes in each block, number of blocks.
  const sizes = { 2: [28, 16, 1], 3: [44, 26, 1], 4: [32, 18, 2], 5: [43, 24, 2], 6: [27, 16, 4] },
    version = Object.keys(sizes).find((v) => bytes.length + 2 <= sizes[v][0] * sizes[v][2]);
  if (!version || !/^https?:/.test(s)) return "";
  const [per, extra, blocks] = sizes[version],
    n = 17 + 4 * version;
  // Mode 4, length, data, then padding.
  const nibbles = [4, bytes.length >> 4, bytes.length & 15, ...bytes.flatMap((b) => [b >> 4, b & 15]), 0];
  const data = Array.from({ length: nibbles.length / 2 }, (_, i) => nibbles[2 * i] * 16 + nibbles[2 * i + 1]);
  for (let pad = 236; data.length < per * blocks; pad ^= 236 ^ 17) data.push(pad);
  // Reed-Solomon over GF(256).
  const times = (a, b) => {
    let r = 0;
    for (; b; b >>= 1, a = (a << 1) ^ (a & 128 ? 285 : 0)) if (b & 1) r ^= a;
    return r;
  };
  let divisor = [1];
  for (let i = 0, root = 1; i < extra; i++, root = times(root, 2)) divisor = [...divisor, 0].map((x, k) => x ^ (k ? times(divisor[k - 1], root) : 0));
  const parts = Array.from({ length: blocks }, (_, i) => data.slice(i * per, (i + 1) * per)),
    checks = parts.map((part) => {
      const rest = [...part, ...Array(extra).fill(0)];
      for (let i = 0; i < per; i++) {
        const lead = rest[i];
        divisor.forEach((d, k) => (rest[i + k] ^= times(d, lead)));
      }
      return rest.slice(per);
    });
  const weave = (rows) => rows[0].flatMap((_, i) => rows.map((r) => r[i])),
    bits = [...weave(parts), ...weave(checks)].flatMap((b) => [7, 6, 5, 4, 3, 2, 1, 0].map((k) => (b >> k) & 1));
  // Fixed patterns.
  const grid = Array.from({ length: n }, () => Array(n).fill(null)),
    set = (r, c, on) => r >= 0 && c >= 0 && r < n && c < n && (grid[r][c] = +on);
  for (const [r, c] of [[3, 3], [3, n - 4], [n - 4, 3]])
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) set(r + y, c + x, ![2, 4].includes(Math.max(Math.abs(x), Math.abs(y))));
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(n - 7 + y, n - 7 + x, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  for (let i = 8; i < n - 8; i++) grid[6][i] = grid[i][6] = +(i % 2 === 0);
  // Format: medium correction with mask 0.
  const format = 0b101010000010010;
  for (let i = 0; i < 15; i++) {
    const on = (format >> i) & 1;
    if (i < 6) set(i, 8, on);
    else if (i < 8) set(i + 1, 8, on);
    else set(n - 15 + i, 8, on);
    if (i < 8) set(8, n - 1 - i, on);
    else if (i === 8) set(8, 7, on);
    else set(8, 14 - i, on);
  }
  set(n - 8, 8, 1);
  // Data runs in two-column strips from the bottom right.
  let at = 0;
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < n; i++)
      for (const c of [right, right - 1]) {
        const r = up ? n - 1 - i : i;
        if (grid[r][c] === null) grid[r][c] = (bits[at++] || 0) ^ +((r + c) % 2 === 0);
      }
  }
  const path = grid.flatMap((row, r) => row.map((on, c) => (on ? `M${c + 4} ${r + 4}h1v1h-1z` : ""))).join("");
  return `<svg class="qr" viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="QR code for this dashboard" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path d="${path}"/></svg>`;
}
