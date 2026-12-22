import { addDays, fmtNum, hm, longDate, mediumDate, minuteOfDay, plural } from "../dates";
import { lanePaths, type Impulse } from "../geometry";
import { cardLanes, dayStats, unitCard, type Card, type Unit } from "../model";
import { h, icon, s } from "../ui/dom";
import { I } from "../ui/icons";
import { batchMarkSvg, legend, markSvg } from "../ui/marks";
import { openDatePicker } from "../ui/datepicker";
import type { ViewContext } from "./context";
import { notesOn, renderPanel } from "./panel";
import { cardKeys, cardMatches, fileCard, laneHeaderRow, laneHeaders, lanesRow, settingsButton, sheetLegend, sidebarToolbar, zoomControl, zoomRow, sourceSwitch, textButton, viewSwitch } from "./common";

interface Block {
  h0: number;
  h1: number;
  y: number;
  h: number;
  act: boolean;
}

interface Item {
  unit: Unit;
  card: Card;
  t0: number;
  t1: number | null;
}

const pad = (n: number): string => String(n).padStart(2, "0");

export function dayItems(ctx: ViewContext, day: string): Item[] {
  const out: Item[] = [];
  for (const u of ctx.index.units(day)) {
    const card = unitCard(day, u, ctx.index.thresholds);
    if (!cardMatches(card, ctx.state.filters, ctx.match === "nested")) continue;
    const t0 = minuteOfDay(u.t);
    let t1: number | null = null;
    if (u.type === "single" && u.rec.end && u.rec.end - u.rec.t >= 60_000) t1 = Math.min(24 * 60 - 1, minuteOfDay(u.rec.end));
    if (u.type === "batch" && u.end - u.t >= 60_000) t1 = Math.min(24 * 60 - 1, minuteOfDay(u.end));
    if (t1 !== null && t1 < t0) t1 = 24 * 60 - 1;
    out.push({ unit: u, card, t0, t1 });
  }
  return out;
}

/**
 * The hour axis: each active hour, quiet stretches folded into one row. An hour that holds more
 * cards than fit in `hourH` grows to fit them (`cardSpace` per card), so the lanes stay as long as
 * the cards beside them; time on the axis is relative.
 */
export function hourBlocks(items: { t0: number; t1: number | null }[], hourH: number, foldH: number, cardSpace = 0): Block[] {
  const active = new Array<boolean>(24).fill(false);
  const starts = new Array<number>(24).fill(0);
  const first = new Array<number>(24).fill(60);
  for (const e of items) {
    const sh = Math.min(23, Math.floor(e.t0 / 60));
    starts[sh]++;
    first[sh] = Math.min(first[sh], e.t0 - sh * 60);
    for (let hr = Math.floor(e.t0 / 60); hr <= Math.floor((e.t1 ?? e.t0) / 60); hr++) active[Math.min(23, hr)] = true;
  }
  const blocks: Block[] = [];
  let y = 0;
  for (let hr = 0; hr < 24; ) {
    if (active[hr]) {
      // the first card sits at its minute within the hour, and the rest stack below it
      const frac = Math.min(0.85, first[hr] / 60);
      const hh = Math.max(hourH, Math.ceil((starts[hr] * cardSpace + 8) / (1 - frac)));
      blocks.push({ h0: hr, h1: hr + 1, y, h: hh, act: true });
      y += hh;
      hr++;
    } else {
      let e = hr;
      while (e < 24 && !active[e]) e++;
      blocks.push({ h0: hr, h1: e, y, h: foldH, act: false });
      y += foldH;
      hr = e;
    }
  }
  return blocks;
}

export function renderDayView(ctx: ViewContext, root: HTMLElement): HTMLElement {
  const narrow = ctx.narrow;
  const C = narrow
    ? { dateW: 44, laneW: 16, hourH: 60, foldH: 26, cardH: 38, cardGap: 8, sizes: [7, 9, 12, 13], maxTags: 2, barH: 11, sigma: 14, vmax: 13, minW: 1.2 }
    : { dateW: 84, laneW: Math.max(28, Math.min(76, Math.floor((ctx.width - 84 - 300) / Math.max(1, ctx.lanes.length)))), hourH: 72, foldH: 30, cardH: 44, cardGap: 16, sizes: [9, 13, 17, 19], maxTags: 3, barH: 14, sigma: 16, vmax: 44, minW: 1.5 };
  const day = ctx.state.day;
  const laneKeys = ctx.lanes.map((l) => l.key);
  const laneArea = ctx.lanes.length * C.laneW;
  const items = dayItems(ctx, day).sort((a, b) => a.t0 - b.t0);
  const stats = dayStats(ctx.index.units(day));
  const streak = ctx.index.streak(day);

  // toolbar
  const dateBtn = h("button", { cls: "at-btn at-date-pick", attr: { type: "button", "aria-haspopup": "dialog", "aria-expanded": "false" } }, h("span", { cls: "at-date-pick-label", text: narrow ? mediumDate(day) : longDate(day) }), icon(I.down, 12));
  dateBtn.addEventListener("click", () =>
    openDatePicker(root, dateBtn, {
      title: "Go to day",
      value: day,
      today: ctx.today,
      notes: (d) => notesOn(ctx, d),
      onPick: (d) => ctx.set({ day: d }),
    }),
  );
  const prev = h("button", { cls: "at-icon-btn", attr: { type: "button", "aria-label": "Previous day", title: "Previous day" }, on: { click: () => ctx.set({ day: addDays(day, -1) }) } }, icon(I.left));
  const next = h("button", { cls: "at-icon-btn", attr: { type: "button", "aria-label": "Next day", title: "Next day", disabled: day >= ctx.today } }, icon(I.right));
  next.addEventListener("click", () => ctx.set({ day: addDays(day, 1) }));
  const todayBtn = textButton("Today", I.today, () => ctx.set({ day: ctx.today }), narrow);
  const detailBtn = textButton("Day detail", I.timeline, () => ctx.set({ mode: "detail", back: "day" }), narrow);

  const lg = legend(narrow, "Lane width = activity in that hour", !!ctx.panel);
  const toolbar = narrow
    ? sidebarToolbar(ctx, {
        sheetLabel: "Lanes and legend",
        sheetIcon: I.sliders,
        end: [todayBtn, detailBtn],
        rows: [h("div", { cls: "at-tool-row at-tool-daynav" }, prev, dateBtn, next)],
        sheet: [lanesRow(ctx), zoomRow(ctx), sheetLegend(lg)],
      })
    : h(
        "div",
        { cls: "at-toolbar" },
        viewSwitch(ctx),
        h("div", { cls: "at-daynav" }, prev, dateBtn, next),
        todayBtn,
        detailBtn,
        h("div", { cls: "at-tool-end" }, ...(ctx.panel ? [] : [h("span", { cls: "at-faint", text: "Lanes" }), sourceSwitch(ctx)]), zoomControl(ctx), settingsButton(ctx)),
      );
  root.appendChild(toolbar);

  const sum = stats.estimatedOnly ? [
    plural(stats.estFiles, "estimated entry", "estimated entries"),
    "from file dates, so there are no times, words or sessions",
  ] : [
    plural(stats.events, "event"),
    plural(stats.files, "file"),
    `+${fmtNum(stats.wordsAdded)} words`,
    plural(stats.sessions, "edit session"),
    `${streak.n}-day streak`,
  ];
  root.appendChild(h("div", { cls: "at-summary" }, h("strong", { text: sum[0] }), " · " + sum.slice(1).join(" · ")));
  {
    lg.appendChild(
      h(
        "span",
        { cls: "at-legend-item" },
        s("svg", { attr: { width: 10, height: 18, viewBox: "0 0 10 18", "aria-hidden": "true" } }, s("rect", { attr: { x: 1, y: 1, width: 8, height: 16, rx: 4 }, style: { fill: "var(--background-primary)", stroke: "var(--text-muted)", "stroke-width": "1.6" } })),
        "Edit session length",
      ),
    );
  }
  // beside the summary panel the legend moves into the panel
  if (ctx.panel) renderPanel(ctx, ctx.panel, items.map((i) => i.card), lg);
  else if (!narrow) root.appendChild(lg);

  // lane headers: events per 3-hour block
  const bars = ctx.lanes.map(() => new Array<number>(8).fill(0));
  for (const it of items) for (const l of cardLanes(it.card, laneKeys, ctx.match)) bars[l][Math.min(7, Math.floor(it.t0 / 180))] += 1;
  root.appendChild(
    laneHeaderRow(ctx, {
      dateW: C.dateW,
      laneW: C.laneW,
      dateLabel: "Time",
      note: "Files · bars show each lane by 3-hour block",
      heads: () => laneHeaders(ctx, bars, C.laneW, C.barH, "events per 3-hour block on this day"),
    }),
  );

  const scroll = h("div", { cls: "at-scroll", attr: { tabindex: "-1" } });
  root.appendChild(scroll);
  if (!items.length) {
    scroll.appendChild(
      h(
        "div",
        { cls: "at-panel at-empty" },
        icon(I.calendar, 22, "at-icon at-faint"),
        h("div", { cls: "at-panel-title", text: ctx.index.records(day).length ? "No activity matches" : "No activity on this day" }),
        h("p", { text: "Nothing in this vault was created, edited, deleted, renamed or moved." }),
        neighbourButtons(ctx, day),
      ),
    );
    return scroll;
  }

  const blocks = hourBlocks(items, C.hourH, C.foldH, C.cardH + 6);
  const axisH = blocks.reduce((a, b) => a + b.h, 0);
  const yOf = (m: number): number => {
    const hh = Math.floor(m / 60);
    const b = blocks.find((x) => hh >= x.h0 && hh < x.h1) ?? blocks[blocks.length - 1];
    return b.act ? b.y + ((m - b.h0 * 60) / 60) * b.h : b.y + b.h / 2;
  };

  const body = h("div", { cls: "at-body at-dayview" });
  scroll.appendChild(body);
  const hours = h("div", { cls: "at-hours" });
  for (const b of blocks) {
    const label = b.act ? `${pad(b.h0)}:00` : `${pad(b.h0)}:00–${pad(b.h1)}:00`;
    hours.appendChild(
      h(
        "div",
        { cls: ["at-hour", b.act ? "is-active" : "is-folded"], style: { top: b.y, height: b.h } },
        h("span", { cls: "at-hour-label at-mono", style: { width: C.dateW }, text: !b.act ? `${pad(b.h0)}–${pad(b.h1)}` : label }),
        !b.act && !narrow && laneArea > 120 ? h("span", { cls: "at-hour-note", style: { left: C.dateW, width: laneArea } }, h("span", { text: `No activity · ${plural(b.h1 - b.h0, "hour")}` })) : null,
      ),
    );
  }
  body.appendChild(hours);

  const imp: Impulse[] = [];
  const overlay = s("svg", { cls: "at-day-marks", attr: { width: C.dateW + laneArea + C.cardGap, "aria-hidden": "true" } });
  const cards = h("div", { cls: "at-day-cards", style: { left: C.dateW + laneArea + C.cardGap }, attr: { role: "list" } });
  let prevBottom = -9999;
  for (const it of items) {
    const c = it.card;
    const lanes = cardLanes(c, laneKeys, ctx.match);
    const y0 = yOf(it.t0);
    const y1 = it.t1 !== null ? yOf(it.t1) : y0;
    const ym = (y0 + y1) / 2;
    const ds = c.kind === "batch" ? C.sizes[3] : C.sizes[c.size] ?? C.sizes[0];
    const w = c.kind === "batch" ? 3 : c.size + 1;
    for (const l of lanes) {
      if (it.t1 !== null) for (let yy = y0; yy <= y1; yy += 6) imp.push({ y: yy, w: { [l]: (w * 6) / Math.max(6, y1 - y0) * 2 } });
      else imp.push({ y: y0, w: { [l]: w } });
    }
    for (const l of lanes) {
      const color = ctx.lanes[l].color;
      const cx = C.dateW + l * C.laneW + C.laneW / 2;
      if (it.t1 !== null && c.kind !== "batch") {
        overlay.appendChild(
          s("rect", {
            cls: "at-session",
            attr: { x: cx - ds / 2 + 1, y: y0, width: ds - 2, height: Math.max(ds, y1 - y0), rx: (ds - 2) / 2 },
            style: { fill: "var(--background-primary)", stroke: color, "stroke-width": "2" },
          }),
        );
      } else {
        const m = c.kind === "batch" ? batchMarkSvg(c.op ?? "edited", color, ds) : markSvg(c.kind as "created", color, ds, c.est);
        m.setAttribute("x", String(cx - ds / 2));
        m.setAttribute("y", String(y0 - ds / 2));
        overlay.appendChild(m);
      }
    }
    const top = Math.max(ym - C.cardH / 2, prevBottom + 6);
    prevBottom = top + C.cardH;
    const cy = top + C.cardH / 2;
    if (lanes.length) {
      const sx = C.dateW + Math.min(...lanes) * C.laneW + C.laneW / 2 + ds / 2 + 2;
      const ex = C.dateW + laneArea + 6;
      overlay.appendChild(s("path", { cls: "at-day-conn", attr: { d: `M${sx} ${ym} H${ex} L${C.dateW + laneArea + C.cardGap} ${cy}` } }));
    }
    const time = it.t1 !== null ? `${hm(it.unit.t)}–${hm(it.unit.type === "single" ? (it.unit.rec.end ?? it.unit.t) : it.unit.end)}` : hm(it.unit.t);
    const card = fileCard(ctx, c, C.maxTags, time);
    card.style.top = `${top}px`;
    card.style.height = `${C.cardH}px`;
    cards.appendChild(card);
  }
  const bodyH = Math.max(axisH, prevBottom + 8);
  overlay.setAttribute("height", String(bodyH));
  body.style.height = `${bodyH}px`;

  if (ctx.lanes.length) {
    const paths = lanePaths(imp, { laneCount: ctx.lanes.length, laneW: C.laneW, height: axisH, step: 6, sigma: C.sigma, minW: C.minW, maxW: Math.min(C.laneW - (C.laneW > 20 ? 10 : 2), C.vmax) }, axisH);
    const vio = s("svg", { cls: "at-violins", attr: { width: laneArea, height: axisH, "aria-hidden": "true" }, style: { left: C.dateW } });
    paths.forEach((p, i) => {
      if (p.recent) vio.appendChild(s("path", { attr: { d: p.recent }, style: { fill: `color-mix(in srgb, ${ctx.lanes[i].color} 34%, transparent)` } }));
    });
    body.appendChild(vio);
  }
  body.appendChild(overlay);
  body.appendChild(cards);
  cardKeys(cards);

  root.addEventListener("keydown", (ev) => {
    const t = ev.target as HTMLElement;
    if (t.tagName === "INPUT" || t.closest(".at-pop")) return;
    if (ev.key === "ArrowLeft") ctx.set({ day: addDays(day, -1) });
    else if (ev.key === "ArrowRight" && day < ctx.today) ctx.set({ day: addDays(day, 1) });
  });
  return scroll;
}

export function neighbourButtons(ctx: ViewContext, day: string): HTMLElement {
  const prev = ctx.index.neighbour(day, -1);
  const next = ctx.index.neighbour(day, 1);
  return h(
    "div",
    { cls: "at-row-btns" },
    prev ? h("button", { cls: "at-btn", attr: { type: "button" }, on: { click: () => ctx.set({ day: prev }) } }, icon(I.left), `Previous active day · ${shortLabel(prev)}`) : null,
    next ? h("button", { cls: "at-btn", attr: { type: "button" }, on: { click: () => ctx.set({ day: next }) } }, `Next active day · ${shortLabel(next)}`, icon(I.right)) : null,
  );
}

function shortLabel(d: string): string {
  return mediumDate(d).split(", ").slice(1, 2).join("");
}

