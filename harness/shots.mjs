/*
 * Takes the pictures of the heatmap: in the looks and widths it has, and with anything cut off or
 * overlapping written to report.txt. Needs `npm run harness` first, playwright-core and Chrome.
 *   node harness/shots.mjs <folder>
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const out = process.argv[2] ?? "shots";
mkdirSync(out, { recursive: true });
const page0 = pathToFileURL("harness/index.html").href;
const browser = await chromium.launch({ channel: "chrome" });
const lines = [];
const shot = async (name, { w = 1280, h = 900, dark = false, params = {}, state = {}, hover = "", click = "", scale = 1, scroll = 0, file = "index.html" }) => {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  page.on("pageerror", (e) => lines.push(`${name}: ERROR ${e.message}`));
  const q = new URLSearchParams({ today: "2026-12-31", w: String(w), h: String(h), ...params, state: JSON.stringify({ mode: "heatmap", ...state }) });
  await page.addInitScript((d) => addEventListener("DOMContentLoaded", () => document.body.classList.add(d ? "theme-dark" : "theme-light")), dark);
  await page.goto(`${page0.replace("index.html", file)}?${q}`);
  await page.waitForFunction(() => window.ready);
  await page.evaluate((y) => { window.redraw?.(); if (y) document.querySelector(".at-scroll").scrollTop = y; }, scroll);
  if (click) await page.click(click);
  if (hover) await page.hover(hover);
  await page.waitForTimeout(150);
  const found = await page.evaluate(() => {
    const bad = [];
    const boxes = [...document.querySelectorAll(".at-map > .at-cell, .at-map > .at-later")];
    for (const b of boxes) {
      const r = b.getBoundingClientRect();
      for (const t of b.querySelectorAll("*:not(.at-sr):not(wbr)")) {
        const c = t.getBoundingClientRect();
        if (c.left < r.left - 0.5 || c.right > r.right + 0.5 || c.top < r.top - 0.5 || c.bottom > r.bottom + 0.5) bad.push(`${b.dataset.day ?? "later"}: "${t.textContent}" leaves its cell`);
        if (t.scrollWidth > t.clientWidth + 1 && !t.classList.contains("at-cell-words") && getComputedStyle(t).display !== "inline") bad.push(`${b.dataset.day}: "${t.textContent}" is cut`);
      }
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < Math.min(boxes.length, i + 60); j++) {
      const [a, b] = [boxes[i].getBoundingClientRect(), boxes[j].getBoundingClientRect()];
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) bad.push(`cells ${i} and ${j} overlap`);
    }
    const cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const lum = (css) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = css; cv.fillRect(0, 0, 1, 1); const [r, g, b] = [...cv.getImageData(0, 0, 1, 1).data].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return ((x + 0.05) / (y + 0.05)).toFixed(1); };
    const contrast = {};
    for (const b of document.querySelectorAll(".at-map.is-full > .at-cell:not(.is-weekend)")) {
      const k = [...b.classList].find((c) => /^lvl|is-est/.test(c));
      const back = k === "is-est" ? getComputedStyle(b.closest(".at-card")).backgroundColor : getComputedStyle(b).backgroundColor;
      const of = (q) => { const e = b.querySelector(q); return e ? ratio(getComputedStyle(e).color, back) : "-"; };
      contrast[k] = `date ${of("b")} body ${of(".at-cell-topic")}/${of(".at-cell-facts")}/${of(".at-cell-top > span")}`;
    }
    const scroll = document.querySelector(".at-scroll");
    if (scroll && scroll.scrollWidth > scroll.clientWidth + 1) bad.push(`scrolls sideways by ${scroll.scrollWidth - scroll.clientWidth}`);
    const size = (e) => (e ? `${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}` : "-");
    return { contrast, bad, cell: size(boxes[0]), map: size(document.querySelector(".at-map")), tip: document.querySelector(".at-tip")?.hidden === false };
  });
  lines.push(`${name}: cell ${found.cell}, map ${found.map}${hover ? `, hover box ${found.tip ? "shown" : "not shown"}` : ""}${Object.entries(found.contrast).sort().map(([k, v]) => `\n    ${k}: ${v}`).join("")}${found.bad.map((b) => `\n    ${b}`).join("")}`);
  if (!name.startsWith("size-")) await page.screenshot({ path: `${out}/${name}.png` });
  await page.close();
};

const full = { full: "1" };
const two = { scale: 2, params: full };
// does the page scroll? every span, pane width and pane height
{
  const pages = await Promise.all([1, 2, 3, 4].map(() => browser.newPage({ viewport: { width: 1800, height: 1000 } })));
  const jobs = [];
  const t0 = Date.now();
  for (const [label, today, state] of [["w", "2026-12-31", { span: "w" }], ["m5", "2026-12-31", { span: "m" }], ["m6", "2026-08-31", { span: "m" }], ["jan1", "2027-01-01", { span: "m" }], ["q", "2026-12-31", { span: "q" }], ["y", "2026-12-31", { span: "y" }], ["ytd", "2026-12-31", { span: "ytd" }], ])
    for (const w of [300, 360, 560, 700, 860, 1000, 1100, 1280, 1490, 1680]) for (const ht of [360, 400, 440, 480, 520, 560, 600, 660, 740, 800, 860, 920]) jobs.push({ label, today, state, w, ht });
  const out = {};
  await Promise.all(pages.map(async (page) => {
    page.on("pageerror", (e) => lines.push(`ERROR ${e.message}`));
    await page.addInitScript(() => addEventListener("DOMContentLoaded", () => document.body.classList.add("theme-light")));
    for (let job; (job = jobs.shift()); ) {
      const { label, today, state, w, ht } = job;
      await page.goto(`${page0}?${new URLSearchParams({ full: "1", today, w: String(w), h: String(ht), state: JSON.stringify({ mode: "heatmap", ...state }) })}`);
      const r = await page.evaluate(() => {
        const sc = document.querySelector(".at-scroll");
        const over = sc.scrollHeight - sc.clientHeight;
        const map = document.querySelector(".at-map");
        const cell = map.querySelector(".at-cell");
        let cut = 0;
        for (const c of map.querySelectorAll(".at-cell")) { const r0 = c.getBoundingClientRect(); for (const t of c.querySelectorAll("*:not(.at-sr):not(wbr)")) { const q = t.getBoundingClientRect(); if (q.bottom > r0.bottom + 0.5 || q.right > r0.right + 0.5 || q.left < r0.left - 0.5) cut++; } }
        const kind = map.classList.contains("is-brief") ? "B" : map.classList.contains("is-full") ? "F" : "p";
        return `${kind}${cell.offsetHeight}${over > 0 ? `!${over}` : ""}${cut ? ` CUT${cut}` : ""}`;
      });
      ((out[label] ??= {})[w] ??= {})[ht] = r;
    }
  }));
  lines.push(`measured in ${Math.round((Date.now() - t0) / 1000)} s`);
  for (const [label, byW] of Object.entries(out)) { lines.push(`== ${label}   (F all, B brief, p number; cell height; !px scrolled) at heights 360 400 440 480 520 560 600 660 740 800 860 920`); for (const [w, byH] of Object.entries(byW)) lines.push(`${w.padStart(5)}: ${Object.values(Object.fromEntries(Object.entries(byH))).map((x) => x.padEnd(9)).join("")}`); }
}

// what stands below the bar: first text of each view at rest and of rows held in view, and the pills
{
  const jobs = [];
  for (const dark of [true, false]) for (const look of ["loam", "obsidian"]) for (const zoom of ["0.9", "1"]) for (const w of [360, 760, 1280, 1680]) for (const mode of ["timeline", "day", "week", "month", "detail", "heatmap"]) jobs.push({ dark, look, zoom, w, mode });
  const res = {};
  await Promise.all([1, 2, 3, 4].map(async () => {
    for (let j; (j = jobs.shift()); ) {
      const page = await browser.newPage({ viewport: { width: 1700, height: 700 } });
      page.on("pageerror", (e) => lines.push(`ERROR ${JSON.stringify(j)} ${e.message}`));
      await page.addInitScript((d) => addEventListener("DOMContentLoaded", () => document.body.classList.add(d ? "theme-dark" : "theme-light")), j.dark);
      await page.goto(`${page0}?${new URLSearchParams({ full: "1", today: "2026-12-31", w: String(j.w), h: "520", look: j.look, zoom: j.zoom, state: JSON.stringify({ mode: j.mode, day: "2026-12-25", span: "m" }) })}`);
      const r = await page.evaluate(async () => {
        const root = document.querySelector(".at-root"), sc = document.querySelector(".at-scroll"), k = Number(root.style.zoom || 1);
        const y0 = root.getBoundingClientRect().top;
        const firstText = (el) => { let m = 1e9; const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); while (walk.nextNode()) { const t = walk.currentNode; if (!t.data.trim() || t.parentElement.closest(".at-sr")) continue; const g = document.createRange(); g.selectNodeContents(t); for (const c of g.getClientRects()) if (c.height) m = Math.min(m, (c.top - y0) / k); } return Math.round(m); };
        const rest = firstText(sc);
        const bad = [];
        const cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        const lum = (css) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = css; cv.fillRect(0, 0, 1, 1); const [r, g, b] = [...cv.getImageData(0, 0, 1, 1).data].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        let low = 99; const cols = {};
        for (const p of document.querySelectorAll(".at-pill")) {
          const c = getComputedStyle(p); const [x, y] = [lum(c.color), lum(c.backgroundColor)].sort((a, b) => b - a); low = Math.min(low, (x + 0.05) / (y + 0.05));
          (cols[p.textContent.split("/")[0]] ??= new Set()).add(c.color);
          const box = p.closest(".at-card, .at-side, .at-cell, .at-wk-sums > div")?.getBoundingClientRect(), q = p.getBoundingClientRect();
          if (box && (q.right > box.right + 1 || q.left < box.left - 1)) bad.push(`pill ${p.textContent} leaves its box`);
          const clamp = p.closest(".at-wk-topic, .at-cell-topic"); if (clamp && clamp.scrollHeight > clamp.clientHeight + 2) bad.push(`pill line cut ${clamp.textContent}`);
        }
        for (const [t, s] of Object.entries(cols)) if (s.size > 1) bad.push(`${t} has ${s.size} colours`);
        if (sc.scrollWidth > sc.clientWidth + 1) bad.push(`sideways ${sc.scrollWidth - sc.clientWidth}`);
        sc.scrollTop = 260; await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(f, 30))));
        const held = document.querySelector(".at-axis, .at-wk-days");
        const pin = held ? `${held.classList.contains("is-pinned") ? "held" : "free"} ${firstText(held)}` : "";
        return { rest, pin, low: low === 99 ? "-" : low.toFixed(1), bad: [...new Set(bad)], colors: Object.keys(cols).length };
      });
      (res[`${j.mode} ${j.w}`] ??= []).push(`${j.dark ? "D" : "L"}${j.look[0]}${j.zoom}: rest ${r.rest}${r.pin ? ` ${r.pin}` : ""} c${r.low}${r.bad.length ? ` BAD ${r.bad.slice(0, 3).join("; ")}` : ""}`);
      await page.close();
    }
  }));
  lines.push("== first text below the top edge at rest, text of a held row after scrolling, least contrast of a pill");
  for (const [k, v] of Object.entries(res).sort()) lines.push(`${k}: ${[...new Set(v)].join(" | ")}`);
}
// how much the bar's shadow dims the row below it: the same strip with and without the shadow
{
  lines.push("== strip from 84 to 116 below the top edge, with the shadow and without: largest and mean difference of a channel, of 255; and the same from 72 to 84");
  const jobs = [];
  for (const dark of [true, false]) for (const zoom of ["0.9", "1"]) for (const [mode, scroll] of [["day", 200], ["week", 240], ["heatmap", 0]]) jobs.push({ dark, zoom, mode, scroll });
  await Promise.all([1, 2, 3, 4].map(async () => {
    for (let j; (j = jobs.shift()); ) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 520 } });
      await page.addInitScript((d) => addEventListener("DOMContentLoaded", () => document.body.classList.add(d ? "theme-dark" : "theme-light")), j.dark);
      await page.goto(`${page0}?${new URLSearchParams({ full: "1", today: "2026-12-31", w: "1280", h: "520", zoom: j.zoom, state: JSON.stringify({ mode: j.mode, day: "2026-12-25", span: "m" }) })}`);
      await page.evaluate((y) => { document.querySelector(".at-scroll").scrollTop = y; }, j.scroll);
      await page.waitForTimeout(120);
      const k = Number(j.zoom), res = [];
      for (const [from, to] of [[84, 116], [72, 84]]) {
        const clip = { x: 40, y: Math.round(from * k), width: 1160, height: Math.round((to - from) * k) };
        const a = (await page.screenshot({ clip })).toString("base64");
        await page.evaluate(() => { document.querySelector(".at-bar").style.boxShadow = "none"; });
        const b = (await page.screenshot({ clip })).toString("base64");
        await page.evaluate(() => { document.querySelector(".at-bar").style.boxShadow = ""; });
        res.push(await page.evaluate(async ([a, b]) => {
          const px = async (s) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const g = c.getContext("2d"); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
          const [p, q] = [await px(a), await px(b)]; let m = 0, sum = 0; for (let i = 0; i < p.length; i++) { const d = Math.abs(p[i] - q[i]); m = Math.max(m, d); sum += d; } return `max ${m} mean ${(sum / p.length * 4 / 3).toFixed(2)}`;
        }, [a, b]));
      }
      lines.push(`${j.mode} ${j.dark ? "dark" : "light"} ${j.zoom}: ${res.join(" | 72-84: ")}`);
      await page.close();
    }
  }));
}
const plain = { scale: 2, params: {} };
const jobs2 = [
["tl-dark", { dark: true, h: 760, params: full, state: { mode: "timeline" } }],
["m-1280-650", { h: 650, state: { span: "m" }, params: full }],
["m-1280-650-dark", { dark: true, h: 650, state: { span: "m" }, params: full }],
["m6-1280-650", { h: 650, state: { span: "m" }, params: { ...full, today: "2026-08-31" }, hover: '[data-day="2026-08-12"]' }],
["m-1000-650-dark", { dark: true, w: 1000, h: 650, state: { span: "m" }, params: full }],
["obs-m-dark", { dark: true, h: 650, state: { span: "m" }, params: { ...full, look: "obsidian" } }],
["obs-tl-light", { h: 650, state: { mode: "timeline" }, params: { ...full, look: "obsidian" } }],
["ytd-90-dark", { dark: true, h: 560, state: { span: "ytd" }, params: { ...full, today: "2027-01-01", zoom: "0.9" } }],
["day-scrolled-dark", { dark: true, h: 420, state: { mode: "day", day: "2026-12-25" }, params: { ...full, zoom: "0.9" }, scroll: 175 }],
["day-scrolled-light", { h: 420, state: { mode: "day", day: "2026-12-25" }, params: full, scroll: 175 }],
["week-scrolled-dark", { dark: true, h: 520, state: { mode: "week", day: "2026-12-25" }, params: full, scroll: 240 }],
["week-scrolled-light", { h: 520, state: { mode: "week", day: "2026-12-25" }, params: full, scroll: 240 }],
["day-100-dark", { dark: true, h: 420, state: { mode: "day", day: "2026-12-25" }, params: full, scroll: 200 }],
["day-90-light", { h: 420, state: { mode: "day", day: "2026-12-25" }, params: { ...full, zoom: "0.9" }, scroll: 200 }],
["week-90-dark", { dark: true, h: 420, state: { mode: "week", day: "2026-12-25" }, params: { ...full, zoom: "0.9" }, scroll: 240 }],
["tl-scrolled-dark", { dark: true, h: 520, state: { mode: "timeline" }, params: full, scroll: 330 }],
["menu-dark", { dark: true, h: 620, state: { mode: "timeline", filters: { q: "", tags: ["#lab/exp", "#reading"], folders: ["Lab"], types: [], hideEst: false } }, click: '[data-pop="tags"]' }],
["side-dark", { dark: true, w: 360, h: 760, state: { mode: "timeline" } }],
["side-detail", { w: 360, h: 760, state: { mode: "detail", day: "2026-12-25" } }],
["readme-month", { ...two, h: 700, state: { span: "m" } }],
["readme-week", { ...two, h: 460, dark: true, state: { span: "w" } }],
["readme-90", { ...two, h: 540, state: { span: "q" }, hover: '[data-day="2026-12-25"]' }],
["readme-year", { ...two, h: 500, dark: true, state: { span: "y" }, hover: '[data-day="2026-12-25"]' }],
["readme-detail", { ...plain, h: 860, dark: true, click: ".at-unfold", state: { mode: "detail", day: "2026-12-25" } }],
["readme-day", { ...plain, h: 560, state: { mode: "day", day: "2026-12-25" } }],
["readme-tl-light", { ...plain, h: 900, state: { mode: "timeline" } }],
["readme-tl-dark", { ...plain, h: 900, dark: true, state: { mode: "timeline" } }],
["readme-cal-week", { ...plain, h: 800, dark: true, state: { mode: "week", day: "2026-12-31" } }],
["readme-cal-month", { ...plain, h: 980, state: { mode: "month", day: "2026-12-25" } }],
["readme-jump", { ...plain, h: 560, state: { mode: "timeline" }, click: '[data-pop="jump"]' }],
["readme-sidebar", { ...plain, w: 360, h: 760, state: { mode: "timeline" } }],
["readme-settings", { ...plain, w: 760, h: 1446, file: "settings.html" }],
];
await Promise.all([1, 2, 3, 4].map(async () => { for (let j; (j = jobs2.shift()); ) await shot(j[0], j[1]).catch((e) => lines.push(`${j[0]}: FAILED ${e.message.split("\n")[0]}`)); }));
await browser.close();
writeFileSync(`${out}/report.txt`, lines.join("\n") + "\n");
console.log(lines.join("\n"));
