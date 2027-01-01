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
const shot = async (name, { w = 1280, h = 900, dark = false, params = {}, state = {}, hover = "", click = "", scale = 1 }) => {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  page.on("pageerror", (e) => lines.push(`${name}: ERROR ${e.message}`));
  const q = new URLSearchParams({ today: "2026-12-31", w: String(w), h: String(h), ...params, state: JSON.stringify({ mode: "heatmap", ...state }) });
  await page.addInitScript((d) => addEventListener("DOMContentLoaded", () => document.body.classList.add(d ? "theme-dark" : "theme-light")), dark);
  await page.goto(`${page0}?${q}`);
  await page.waitForFunction(() => window.ready);
  await page.evaluate(() => window.redraw());
  if (click) await page.click(click);
  if (hover) await page.hover(hover);
  await page.waitForTimeout(150);
  const found = await page.evaluate(() => {
    const bad = [];
    const boxes = [...document.querySelectorAll(".at-map > .at-cell, .at-map > .at-later")];
    for (const b of boxes) {
      const r = b.getBoundingClientRect();
      for (const t of b.querySelectorAll("*:not(.at-sr)")) {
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
    if (scroll.scrollWidth > scroll.clientWidth + 1) bad.push(`scrolls sideways by ${scroll.scrollWidth - scroll.clientWidth}`);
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
  for (const [label, today, state] of [["w", "2026-12-31", { span: "w" }], ["m5", "2026-12-31", { span: "m" }], ["m6", "2026-08-31", { span: "m" }], ["jan1", "2027-01-01", { span: "m" }], ["q", "2026-12-31", { span: "q" }], ["y", "2026-12-31", { span: "y" }], ["ytd", "2026-12-31", { span: "ytd" }], ["custom", "2026-12-31", { span: "custom", rangeFrom: "2026-11-20", rangeTo: "2026-12-30" }]])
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
        for (const c of map.querySelectorAll(".at-cell")) { const r0 = c.getBoundingClientRect(); for (const t of c.querySelectorAll("*:not(.at-sr)")) { const q = t.getBoundingClientRect(); if (q.bottom > r0.bottom + 0.5 || q.right > r0.right + 0.5 || q.left < r0.left - 0.5) cut++; } }
        const kind = map.classList.contains("is-brief") ? "B" : map.classList.contains("is-full") ? "F" : "p";
        return `${kind}${cell.offsetHeight}${over > 0 ? `!${over}` : ""}${cut ? ` CUT${cut}` : ""}`;
      });
      ((out[label] ??= {})[w] ??= {})[ht] = r;
    }
  }));
  lines.push(`measured in ${Math.round((Date.now() - t0) / 1000)} s`);
  for (const [label, byW] of Object.entries(out)) { lines.push(`== ${label}   (F all, B brief, p number; cell height; !px scrolled) at heights 360 400 440 480 520 560 600 660 740 800 860 920`); for (const [w, byH] of Object.entries(byW)) lines.push(`${w.padStart(5)}: ${Object.values(Object.fromEntries(Object.entries(byH))).map((x) => x.padEnd(9)).join("")}`); }
}
await shot("m-1280-650", { h: 650, state: { span: "m" }, params: full });
await shot("m-1280-650-dark", { dark: true, h: 650, state: { span: "m" }, params: full });
await shot("m6-1280-650", { h: 650, state: { span: "m" }, params: { ...full, today: "2026-08-31" }, hover: '[data-day="2026-08-12"]' });
await shot("m6-1490-740-dark", { dark: true, w: 1490, h: 740, state: { span: "m" }, params: { ...full, today: "2026-08-31" } });
await shot("m-1000-650", { w: 1000, h: 650, state: { span: "m" }, params: full });
await shot("m-700-600", { w: 700, h: 600, state: { span: "m" }, params: full });
await shot("jan1-1280-650", { h: 650, state: { span: "m" }, params: { ...full, today: "2027-01-01" } });
await shot("w-1280-650-dark", { dark: true, h: 650, state: { span: "w" }, params: full });
await shot("w-1280-420", { h: 420, state: { span: "w" }, params: full });
await shot("q-1280-650", { h: 650, state: { span: "q" }, params: full });
await shot("y-360-860", { w: 360, h: 860, state: { span: "y" }, params: full });
await shot("obs-m-dark", { dark: true, h: 650, state: { span: "m" }, params: { ...full, look: "obsidian" } });
await shot("m-1100-620", { w: 1100, h: 620, state: { span: "m" }, params: full });
await shot("readme-month", { ...two, h: 700, state: { span: "m" } });
await shot("readme-week", { ...two, h: 440, dark: true, state: { span: "w" } });
await shot("readme-90", { ...two, h: 540, state: { span: "q" }, hover: '[data-day="2026-12-25"]' });
await shot("readme-year", { ...two, h: 480, dark: true, state: { span: "y" }, hover: '[data-day="2026-12-25"]' });
await shot("readme-detail", { ...two, params: {}, h: 860, dark: true, click: ".at-unfold", state: { mode: "detail", day: "2026-12-25" } });
await shot("readme-day", { ...two, params: {}, h: 560, state: { mode: "day", day: "2026-12-25" } });
await shot("detail", { h: 760, state: { mode: "detail", day: "2026-12-25" }, params: full });
await shot("hours", { h: 760, state: { mode: "day", day: "2026-12-25" }, params: full });
await browser.close();
writeFileSync(`${out}/report.txt`, lines.join("\n") + "\n");
console.log(lines.join("\n"));
