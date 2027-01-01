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
    return { bad, cell: size(boxes[0]), map: size(document.querySelector(".at-map")), tip: document.querySelector(".at-tip")?.hidden === false };
  });
  lines.push(`${name}: cell ${found.cell}, map ${found.map}${hover ? `, hover box ${found.tip ? "shown" : "not shown"}` : ""}${found.bad.map((b) => `\n    ${b}`).join("")}`);
  if (!name.startsWith("size-")) await page.screenshot({ path: `${out}/${name}.png` });
  await page.close();
};

const full = { full: "1" };
const two = { scale: 2, params: full };
await shot("mid-m", { w: 800, h: 620, state: { span: "m" }, params: full, hover: '[data-day="2026-12-08"]' });
await shot("mid-w", { w: 800, h: 420, state: { span: "w" }, params: full });
await shot("tiny-q", { w: 300, h: 760, state: { span: "q" }, params: full });
await shot("pick", { h: 620, state: { mode: "timeline" }, params: full, click: '[data-pop="jump"]' });
await shot("range", { h: 620, state: { span: "m" }, params: full, click: '[data-pop="range"]' });
await shot("filters", { w: 360, h: 640, state: { mode: "timeline" }, params: full, click: '[data-pop="filters"]' });
await shot("wk", { w: 1280, h: 640, state: { mode: "week" }, params: full });
await shot("tl", { w: 1280, h: 640, state: { mode: "timeline" }, params: full });
await shot("prev", { h: 900, state: { span: "m" }, params: { ...full, today: "2027-01-01" }, click: '[aria-label="Month before"]' });
await shot("readme-week", { ...two, h: 590, dark: true, state: { span: "w" } });
await shot("readme-month", { ...two, h: 1270, state: { span: "m" } });
await browser.close();
writeFileSync(`${out}/report.txt`, lines.join("\n") + "\n");
console.log(lines.join("\n"));
