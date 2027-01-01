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
for (const dark of [false, true]) for (const look of ["loam", "obsidian"]) await shot(`${look}-m-${dark ? "dark" : "light"}`, { dark, h: 1270, state: { span: "m" }, params: { ...full, look } });
await shot("w-light", { h: 590, state: { span: "w" }, params: full });
await shot("est", { h: 700, state: { span: "custom", rangeFrom: "2026-09-27", rangeTo: "2026-10-16" }, params: full });
await shot("readme-week", { ...two, h: 590, dark: true, state: { span: "w" } });
await shot("readme-month", { ...two, h: 1270, state: { span: "m" } });
await shot("readme-90", { ...two, h: 660, state: { span: "q" }, hover: '[data-day="2026-12-25"]' });
await shot("readme-year", { ...two, h: 560, dark: true, state: { span: "y" }, hover: '[data-day="2026-12-25"]' });
await browser.close();
writeFileSync(`${out}/report.txt`, lines.join("\n") + "\n");
console.log(lines.join("\n"));
