import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
mkdirSync("shots/opt", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const lines = [];
const jobs = [];
for (const look of ["loam", "obsidian"]) for (const dark of [true, false]) for (const [span, today] of [["m", "2026-12-31"], ["m", "2026-08-31"], ["w", "2026-12-31"], ["w", "2026-12-12"]]) for (const w of [1000, 1280, 1680]) jobs.push({ look, dark, span, today, w });
await Promise.all([1, 2, 3, 4].map(async () => { for (let j; (j = jobs.shift()); ) {
  const name = `${j.look}-${j.span}-${j.today.slice(5)}-${j.w}-${j.dark ? "dark" : "light"}`;
  const page = await browser.newPage({ viewport: { width: j.w, height: 650 } });
  await page.addInitScript((d) => addEventListener("DOMContentLoaded", () => document.body.classList.add(d ? "theme-dark" : "theme-light")), j.dark);
  await page.goto(`${pathToFileURL("harness/index.html").href}?${new URLSearchParams({ full: "1", today: j.today, w: String(j.w), h: "650", ...(j.look === "obsidian" ? { look: "obsidian" } : {}), state: JSON.stringify({ mode: "heatmap", span: j.span }) })}`);
  await page.waitForFunction(() => window.ready);
  await page.evaluate(() => window.redraw()); await page.waitForTimeout(120);
  await page.screenshot({ path: `shots/opt/${name}.png` });
  {
    lines.push(`${name}: ` + await page.evaluate(() => {
      const cv = document.createElement("canvas"); cv.width = cv.height = 1; const g = cv.getContext("2d", { willReadFrequently: true });
      const lum = (stack) => { g.clearRect(0, 0, 1, 1); for (const c of stack) { g.fillStyle = c; g.fillRect(0, 0, 1, 1); } const [r, q, b] = [...g.getImageData(0, 0, 1, 1).data].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * q + 0.0722 * b; };
      const least = {}, bad = [];
      for (const cell of document.querySelectorAll(".at-map > button.at-cell")) {
        const lvl = [...cell.classList].find((c) => /^lvl/.test(c)), r = cell.getBoundingClientRect();
        for (const e of cell.querySelectorAll("b, .at-pill, .at-add, .at-del, .at-cell-facts, .at-cell-topic")) {
          const stack = []; for (let n = e; n && n !== cell.parentElement; n = n.parentElement) stack.unshift(getComputedStyle(n).backgroundColor);
          const ink = getComputedStyle(e).color, [x, y] = [lum(stack), lum([...stack, ink])].sort((a, b) => b - a), c = (x + 0.05) / (y + 0.05);
          const k = `${lvl} ${e.tagName === "B" ? (cell.classList.contains("is-weekend") ? "red date" : "date") : [...e.classList].find((n) => /^at-/.test(n)).slice(3)}`;
          least[k] = Math.min(least[k] ?? 99, c);
          const q = e.getBoundingClientRect();
          if (q.left < r.left - 0.5 || q.right > r.right + 0.5 || q.bottom > r.bottom + 0.5) bad.push(`${cell.dataset.day} ${e.textContent}`);
        }
        const top = cell.querySelector(".at-cell-top"); if (top && top.scrollWidth > top.clientWidth + 1) bad.push(`${cell.dataset.day} top`);
        const kids = [...cell.children].filter((n) => !n.hidden).map((n) => n.getBoundingClientRect()); for (let i = 1; i < kids.length; i++) if (kids[i].top < kids[i - 1].bottom - 3) bad.push(`${cell.dataset.day} overlap`);
      }
      return `under 4.5: ${Object.entries(least).filter(([, v]) => v < 4.5).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(", ") || "none"}; least ${Math.min(...Object.values(least)).toFixed(1)}; outside: ${bad.join(", ") || "none"}`;
    }));
  }
  await page.close();
} }));
writeFileSync("shots/opt/report.txt", lines.sort().join("\n"));
await browser.close();
