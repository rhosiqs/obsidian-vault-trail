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
const shot = async (name, { w = 1280, h = 900, dark = false, params = {}, state = {}, hover = "", scale = 1 }) => {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  page.on("pageerror", (e) => lines.push(`${name}: ERROR ${e.message}`));
  const q = new URLSearchParams({ today: "2026-12-31", w: String(w), h: String(h), ...params, state: JSON.stringify({ mode: "heatmap", ...state }) });
  await page.addInitScript((d) => addEventListener("DOMContentLoaded", () => document.body.classList.add(d ? "theme-dark" : "theme-light")), dark);
  await page.goto(`${page0}?${q}`);
  await page.waitForFunction(() => window.ready);
  await page.evaluate(() => window.redraw());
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
        if (t.scrollWidth > t.clientWidth + 1 && getComputedStyle(t).display !== "inline") bad.push(`${b.dataset.day}: "${t.textContent}" is cut`);
      }
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < Math.min(boxes.length, i + 60); j++) {
      const [a, b] = [boxes[i].getBoundingClientRect(), boxes[j].getBoundingClientRect()];
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) bad.push(`cells ${i} and ${j} overlap`);
    }
    const scroll = document.querySelector(".at-scroll");
    if (scroll.scrollWidth > scroll.clientWidth + 1) bad.push(`scrolls sideways by ${scroll.scrollWidth - scroll.clientWidth}`);
    const size = (e) => (e ? `${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}` : "-");
    return { bad, cell: size(boxes[0]), map: size(document.querySelector(".at-map")), tip: !document.querySelector(".at-tip").hidden };
  });
  lines.push(`${name}: cell ${found.cell}, map ${found.map}${hover ? `, hover box ${found.tip ? "shown" : "not shown"}` : ""}${found.bad.map((b) => `\n    ${b}`).join("")}`);
  if (!name.startsWith("size-")) await page.screenshot({ path: `${out}/${name}.png` });
  await page.close();
};

const full = { full: "1" };
for (const dark of [false, true]) {
  const t = dark ? "dark" : "light";
  await shot(`w-${t}`, { dark, h: 620, state: { span: "w" }, params: full });
  await shot(`m-${t}`, { dark, h: 1400, state: { span: "m" }, params: full });
  await shot(`q-${t}`, { dark, h: 700, state: { span: "q" }, params: full, hover: '[data-day="2026-12-20"]' });
  await shot(`obs-m-${t}`, { dark, h: 1400, state: { span: "m" }, params: { ...full, look: "obsidian" } });
  await shot(`slim-m-${t}`, { dark, w: 360, h: 640, state: { span: "m" }, params: full, hover: '[data-day="2026-12-19"]' });
}
await shot("m-sparse", { h: 1400, state: { span: "m" } });
await shot("jan1", { h: 900, state: { span: "m" }, params: { ...full, today: "2027-01-01" } });
await shot("words", { h: 1400, state: { span: "m", metric: "words" }, params: full });
await shot("files-w", { h: 620, state: { span: "w", metric: "files" }, params: { ...full, src: "folders" } });
await shot("w-hover", { h: 620, state: { span: "w" }, params: full, hover: '[data-day="2026-12-27"]' });
await shot("custom", { h: 1100, state: { span: "custom", rangeFrom: "2026-11-20", rangeTo: "2026-12-20" }, params: full });
await shot("est", { h: 900, state: { span: "custom", rangeFrom: "2026-09-10", rangeTo: "2026-10-10" }, params: full });
await shot("y", { h: 560, state: { span: "y" }, params: full, hover: '[data-day="2026-12-20"]' });
for (const w of [300, 360, 560, 640, 760, 860, 900, 1000, 1100, 1768]) for (const span of ["w", "m", "q", "ytd"]) await shot(`size-${w}-${span}`, { w, h: 900, state: { span }, params: full });
// for the README
const two = { scale: 2, params: full };
await shot("readme-week", { ...two, h: 520, dark: true, state: { span: "w" } });
await shot("readme-month", { ...two, h: 1180, state: { span: "m" } });
await shot("readme-90", { ...two, h: 660, state: { span: "q" }, hover: '[data-day="2026-12-25"]' });
await shot("readme-year", { ...two, h: 560, dark: true, state: { span: "y" }, hover: '[data-day="2026-12-25"]' });
await browser.close();
writeFileSync(`${out}/report.txt`, lines.join("\n") + "\n");
console.log(lines.join("\n"));
