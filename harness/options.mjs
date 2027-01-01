import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
mkdirSync("shots/opt", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const lines = [];
await Promise.all([["5", "2026-12-31"], ["6", "2026-08-31"]].flatMap(([weeks, today]) => [true, false].map(async (dark) => {
  const t = dark ? "dark" : "light";
  const page = await browser.newPage({ viewport: { width: 1280, height: 650 } });
  await page.addInitScript((d) => addEventListener("DOMContentLoaded", () => document.body.classList.add(d ? "theme-dark" : "theme-light")), dark);
  await page.goto(`${pathToFileURL("harness/index.html").href}?${new URLSearchParams({ full: "1", today, w: "1280", h: "650", state: JSON.stringify({ mode: "heatmap", span: "m" }) })}`);
  await page.waitForFunction(() => window.ready);
  await page.addStyleTag({ path: "harness/options.css" });
  await page.evaluate(() => window.redraw());
  writeFileSync(`shots/opt/${weeks}-${t}.html`, await page.evaluate(() => document.getElementById("app").outerHTML));
  for (const o of ["now", "a", "b", "c", "d"]) {
    await page.evaluate((o) => { document.getElementById("app").className = `opt-${o}`; }, o);
    await page.waitForTimeout(120);
    await page.screenshot({ path: `shots/opt/${weeks}-${t}-${o}.png` });
    lines.push(`${weeks} ${t} ${o}: ` + await page.evaluate(() => {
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
})));
for (const [name, width, height, dark] of [["wide-dark", 1280, 900, true], ["wide-light", 1280, 900, false], ["pane", 720, 900, true], ["phone", 390, 800, false]]) {
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: dark ? "dark" : "light" });
  page.on("pageerror", (e) => lines.push(`page ${name}: ${e.message}`));
  await page.goto(pathToFileURL("harness/heatmap-tags.html").href); await page.waitForTimeout(600);
  lines.push(`page ${name}: sideways ${await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)}`);
  await page.screenshot({ path: `shots/opt/page-${name}.png`, fullPage: true });
  if (name === "wide-dark") { await page.click("#v-now"); await page.click("#t-light"); await page.waitForTimeout(200); await page.screenshot({ path: "shots/opt/page-clicked.png" }); }
}
writeFileSync("shots/opt/report.txt", lines.sort().join("\n"));
await browser.close();
