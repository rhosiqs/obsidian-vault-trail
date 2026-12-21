import { addDays, dateRange, dayKey, monthKey, monthLabel, parseDay, shortDate, WEEKDAYS_SHORT } from "../dates";
import { lanePaths, type Impulse } from "../geometry";
import { cardLanes, weeklyBars, type Card } from "../model";
import { h, icon, s } from "../ui/dom";
import { I } from "../ui/icons";
import { legend, markSvg, batchMarkSvg } from "../ui/marks";
import { closePopovers } from "../ui/menu";
import { openDatePicker } from "../ui/datepicker";
import type { ViewContext } from "./context";
import { cardKeys, cardMatches, fileCard, filterChips, filterControls, filtersActive, laneHeaders, settingsButton, sourceSwitch, textButton, viewSwitch } from "./common";

export interface TimelineLayout {
  dateW: number;
  laneW: number;
  evH: number;
  gapH: number;
  monthH: number;
  markH: number;
  loadH: number;
  sizes: [number, number, number, number];
  maxTags: number;
  cardGap: number;
  barH: number;
  nBars: number;
  sigma: number;
  step: number;
  minW: number;
  vmax: number;
}

export function timelineLayout(narrow: boolean, width: number, laneCount: number): TimelineLayout {
  if (narrow) {
    return { dateW: 44, laneW: 16, evH: 46, gapH: 26, monthH: 34, markH: 26, loadH: 40, sizes: [7, 9, 12, 13], maxTags: 2, cardGap: 8, barH: 22, nBars: 3, sigma: 30, step: 8, minW: 1.2, vmax: 13 };
  }
  const n = Math.max(1, laneCount);
  const laneW = Math.max(28, Math.min(76, Math.floor((width - 84 - 300) / n)));
  return { dateW: 84, laneW, evH: 52, gapH: 28, monthH: 38, markH: 28, loadH: 44, sizes: [9, 13, 17, 19], maxTags: 3, cardGap: 16, barH: 28, nBars: 10, sigma: 34, step: 8, minW: 1.5, vmax: 44 };
}

export const LOAD_STEP = 30;

type Row =
  | { type: "month"; h: number; label: string }
  | { type: "gap"; h: number; label: string; dates: string; from: string; to: string }
  | { type: "mark"; h: number; label: string; dashed: boolean }
  | { type: "load"; h: number }
  | { type: "event"; h: number; day: string; card: Card; first: boolean };

interface Built {
  rows: Row[];
  impulses: Impulse[];
  split: number | null;
  height: number;
  matches: number;
  more: boolean;
}

/** Turns the loaded days into rows, newest first. */
export function buildRows(ctx: ViewContext, L: TimelineLayout): Built {
  const today = ctx.today;
  const f = ctx.state.filters;
  const filtering = filtersActive(f);
  const earliest = ctx.index.first();
  const oldestLoaded = addDays(today, -(ctx.state.loadedDays - 1));
  // with nothing recorded there is nothing to draw but today
  const stopAt = !earliest ? today : earliest > oldestLoaded ? (earliest < today ? earliest : today) : oldestLoaded;
  const more = !!earliest && earliest < oldestLoaded;
  const cutoff = addDays(today, -70);
  const trackDay = dayKey(ctx.trackingStart);
  const laneKeys = ctx.lanes.map((l) => l.key);

  const rows: Row[] = [];
  const impulses: Impulse[] = [];
  let y = 0;
  let split: number | null = null;
  let lastMonth: string | null = null;
  let matches = 0;
  let gap: { from: string; to: string } | null = null;
  let markedRecent = false;
  let markedTrack = false;

  const push = (r: Row): void => {
    rows.push(r);
    y += r.h;
  };
  const month = (day: string): void => {
    const m = monthKey(day);
    if (m !== lastMonth) {
      push({ type: "month", h: L.monthH, label: monthLabel(day) });
      lastMonth = m;
    }
  };
  const flushGap = (): void => {
    if (!gap) return;
    const n = Math.round((parseDay(gap.to).getTime() - parseDay(gap.from).getTime()) / 86400000) + 1;
    month(gap.to);
    push({
      type: "gap",
      h: L.gapH,
      label: n > 1 ? `No activity · ${n} days` : "No activity",
      dates: dateRange(gap.from, gap.to),
      from: gap.from,
      to: gap.to,
    });
    gap = null;
  };

  for (let d = today; d >= stopAt; d = addDays(d, -1)) {
    if (!markedRecent && d <= cutoff) {
      flushGap();
      month(d);
      split = y;
      push({ type: "mark", h: L.markH, label: `Last 70 days above · since ${shortDate(addDays(cutoff, 1))}`, dashed: true });
      markedRecent = true;
    }
    if (!markedTrack && ctx.hasEstimates && d < trackDay) {
      flushGap();
      month(d);
      push({ type: "mark", h: L.markH, label: `Tracking started ${shortDate(trackDay)} · entries below are estimated from file dates`, dashed: false });
      markedTrack = true;
    }
    const cards = ctx.index.cards(d).filter((c) => cardMatches(c, f));
    if (!cards.length) {
      if (!filtering) gap = gap ? { from: d, to: gap.to } : { from: d, to: d };
      continue;
    }
    flushGap();
    month(d);
    const y0 = y;
    const w: Record<number, number> = {};
    // newest first within the day reads like the rest of the timeline
    const ordered = [...cards].sort((a, b) => b.t - a.t);
    ordered.forEach((c, i) => {
      matches++;
      for (const l of cardLanes(c, laneKeys, ctx.source)) w[l] = (w[l] ?? 0) + (c.kind === "batch" ? 3 : c.size + 1) * (c.est ? 0.6 : 1);
      push({ type: "event", h: L.evH, day: d, card: c, first: i === 0 });
    });
    impulses.push({ y: (y0 + y) / 2, w });
  }
  flushGap();
  if (more) push({ type: "load", h: L.loadH });
  return { rows, impulses, split, height: y, matches, more };
}

function dateCell(ctx: ViewContext, day: string, L: TimelineLayout): HTMLElement {
  const d = parseDay(day);
  const isToday = day === ctx.today;
  const b = h(
    "button",
    { cls: "at-date-btn", attr: { type: "button", title: "Open day detail", "aria-label": `Open day detail for ${day}` } },
    h("span", { cls: "at-date-num at-mono", text: String(d.getDate()) }),
    h("span", { cls: ["at-date-wd", isToday && "is-today"], text: isToday ? "Today" : WEEKDAYS_SHORT[d.getDay()] }),
  );
  b.addEventListener("click", () => ctx.set({ mode: "detail", day, back: "timeline" }));
  return h("div", { cls: "at-date", style: { width: L.dateW } }, b);
}

function eventRow(ctx: ViewContext, r: Extract<Row, { type: "event" }>, L: TimelineLayout): HTMLElement {
  const c = r.card;
  const laneArea = ctx.lanes.length * L.laneW;
  const laneKeys = ctx.lanes.map((l) => l.key);
  const lanes = cardLanes(c, laneKeys, ctx.source);
  const size = L.sizes[c.size] ?? L.sizes[0];
  const cell = h("div", { cls: "at-lanes-cell", style: { width: laneArea } });
  if (lanes.length) {
    const minLane = Math.min(...lanes);
    const lx = minLane * L.laneW + L.laneW / 2 + size / 2 + 3;
    cell.appendChild(h("div", { cls: "at-connector", style: { left: lx, top: Math.round(L.evH / 2), width: Math.max(0, laneArea - lx + L.cardGap) } }));
    for (const l of lanes) {
      const color = ctx.lanes[l].color;
      const m = c.kind === "batch" ? batchMarkSvg(c.op ?? "edited", color, size) : markSvg(c.kind as "created", color, size, c.est);
      m.style.left = `${l * L.laneW + L.laneW / 2 - size / 2}px`;
      m.style.top = `${(L.evH - size) / 2}px`;
      cell.appendChild(m);
    }
  }
  return h(
    "div",
    { cls: ["at-row", "at-ev", r.first && "is-first"], style: { height: L.evH }, attr: { "data-day": r.day } },
    r.first ? dateCell(ctx, r.day, L) : h("div", { cls: "at-date", style: { width: L.dateW } }),
    cell,
    h("div", { cls: "at-card-cell", style: { "padding-left": L.cardGap } }, fileCard(ctx, c, L.maxTags)),
  );
}

function firstRun(ctx: ViewContext): HTMLElement {
  const tagWord = ctx.source === "tags" ? "tags" : "top-level folders";
  return h(
    "div",
    { cls: "at-panel at-first" },
    h("div", { cls: "at-panel-title" }, icon(I.app, 16, "at-icon at-accent"), "Activity Timeline is recording"),
    h("p", { text: "From now on, every create, edit, delete, rename and move in this vault shows up here, newest day first." }),
    h(
      "div",
      { cls: "at-banner" },
      h("div", { cls: "at-banner-title", text: "Fill in earlier days?" }),
      h("p", { text: "Build an estimated history from each file’s creation and last-modified dates. Estimated entries are drawn hollow and dashed. You can also do this later in settings." }),
      h(
        "div",
        { cls: "at-row-btns" },
        h("button", { cls: "at-btn is-primary", attr: { type: "button" }, text: "Build estimated history", on: { click: () => ctx.buildEstimated() } }),
        h("button", { cls: "at-btn", attr: { type: "button" }, text: "Not now", on: { click: () => ctx.dismissFirstRun() } }),
      ),
    ),
    h(
      "p",
      { cls: "at-faint" },
      `Lanes show your ${ctx.lanes.length || 8} most-used ${tagWord}. `,
      h("button", { cls: "at-link", attr: { type: "button" }, text: "Change lanes in settings", on: { click: () => ctx.openSettings() } }),
    ),
  );
}

function noResults(ctx: ViewContext): HTMLElement {
  return h(
    "div",
    { cls: "at-panel at-empty" },
    icon(I.search, 22, "at-icon at-faint"),
    h("div", { cls: "at-panel-title", text: "No activity matches" }),
    h("p", { text: "Nothing in the loaded range fits this search and these filters. Older days load as you scroll, so a match may be further back." }),
    h("button", { cls: "at-btn", attr: { type: "button" }, text: "Clear search and filters", on: { click: () => ctx.setFilters({ q: "", tags: [], folders: [], types: [], hideEst: false }) } }),
  );
}

export function renderToolbar(ctx: ViewContext, root: HTMLElement): HTMLElement {
  const { search, menus } = filterControls(ctx);
  const backToday = textButton("Back to today", I.today, () => {
    ctx.set({ scrollTo: ctx.today });
  }, ctx.narrow);
  const jump = textButton("Jump to date", I.calendar, (b) => openJump(ctx, root, b), ctx.narrow);
  jump.classList.add("at-jump");
  jump.setAttribute("aria-haspopup", "dialog");
  if (ctx.narrow) {
    return h(
      "div",
      { cls: "at-toolbar is-narrow" },
      h("div", { cls: "at-tool-row" }, viewSwitch(ctx), h("span", { cls: "at-grow" }), backToday, jump, settingsButton(ctx)),
      search,
      h("div", { cls: "at-tool-row is-wrap" }, ...menus),
      h("div", { cls: "at-tool-row" }, h("span", { cls: "at-faint", text: "Lanes" }), sourceSwitch(ctx)),
    );
  }
  return h(
    "div",
    { cls: "at-toolbar" },
    viewSwitch(ctx),
    backToday,
    jump,
    search,
    ...menus,
    h("div", { cls: "at-tool-end" }, sourceSwitch(ctx), settingsButton(ctx)),
  );
}

export function openJump(ctx: ViewContext, root: HTMLElement, anchor: HTMLElement): void {
  closePopovers();
  openDatePicker(root, anchor, {
    title: "Jump to date",
    value: ctx.state.day,
    today: ctx.today,
    isActive: (d) => ctx.index.records(d).length > 0,
    onPick: (d) => jumpTo(ctx, d),
  });
}

export function jumpTo(ctx: ViewContext, d: string): void {
  const back = Math.round((parseDay(ctx.today).getTime() - parseDay(d).getTime()) / 86400000) + 1;
  ctx.set({ mode: "timeline", day: d, scrollTo: d, loadedDays: Math.max(ctx.state.loadedDays, back + 7) });
}

/** Renders the timeline into `root`. Returns the scroll element. */
export function renderTimeline(ctx: ViewContext, root: HTMLElement): HTMLElement {
  const L = timelineLayout(ctx.narrow, ctx.width, ctx.lanes.length);
  const laneArea = ctx.lanes.length * L.laneW;
  root.appendChild(renderToolbar(ctx, root));
  const chips = filterChips(ctx);
  if (chips) root.appendChild(chips);
  root.appendChild(legend(ctx.narrow, "Lane width = activity, stronger in the last 70 days"));

  const bars = weeklyBars(ctx.index, ctx.lanes.map((l) => l.key), ctx.source, ctx.today, L.nBars);
  root.appendChild(
    h(
      "div",
      { cls: ["at-lane-header", ctx.narrow && "is-narrow"] },
      h("div", { cls: "at-lane-header-date", style: { width: L.dateW }, text: ctx.narrow ? "" : "Date" }),
      laneHeaders(ctx, bars, L.laneW, L.barH, `files per week over the last ${L.nBars} weeks`),
      ctx.narrow ? null : h("div", { cls: "at-lane-header-note", text: `Files · ${L.nBars}-week bars above each lane` }),
    ),
  );

  const scroll = h("div", { cls: "at-scroll", attr: { tabindex: "-1" } });
  root.appendChild(scroll);
  if (ctx.showFirstRun) scroll.appendChild(firstRun(ctx));

  const built = buildRows(ctx, L);
  if (filtersActive(ctx.state.filters) && built.matches === 0) {
    scroll.appendChild(noResults(ctx));
    return scroll;
  }

  const body = h("div", { cls: "at-body" });
  scroll.appendChild(body);

  // violin lanes
  if (ctx.lanes.length && built.height > 0) {
    const paths = lanePaths(
      built.impulses,
      { laneCount: ctx.lanes.length, laneW: L.laneW, height: built.height, step: L.step, sigma: L.sigma, minW: L.minW, maxW: Math.min(L.laneW - (L.laneW > 20 ? 10 : 2), L.vmax) },
      built.split ?? built.height,
    );
    const svg = s("svg", { cls: "at-violins", attr: { width: laneArea, height: built.height, "aria-hidden": "true" }, style: { left: L.dateW } });
    paths.forEach((p, i) => {
      const c = ctx.lanes[i].color;
      if (p.recent) svg.appendChild(s("path", { attr: { d: p.recent }, style: { fill: `color-mix(in srgb, ${c} 34%, transparent)` } }));
      if (p.older) svg.appendChild(s("path", { attr: { d: p.older }, style: { fill: `color-mix(in srgb, ${c} 14%, transparent)` } }));
    });
    body.appendChild(svg);
  }

  const list = h("div", { cls: "at-rows", attr: { role: "list", "aria-label": "Activity, newest day first" } });
  body.appendChild(list);
  for (const r of built.rows) {
    if (r.type === "month") list.appendChild(h("div", { cls: "at-row at-month", style: { height: r.h } }, h("span", { text: r.label })));
    else if (r.type === "gap") {
      list.appendChild(
        h(
          "div",
          { cls: "at-row at-gap", style: { height: r.h }, attr: { "data-day": r.to, "data-from": r.from } },
          h("div", { cls: "at-date at-ell", style: { width: L.dateW }, text: ctx.narrow ? "" : r.dates, attr: { title: r.dates } }),
          h("div", { style: { width: laneArea, flex: "none" } }),
          h("div", { cls: "at-gap-label" }, h("span", { cls: "at-gap-dash", attr: { "aria-hidden": "true" } }), ctx.narrow ? `${r.dates} · ${r.label.replace("No activity · ", "")}` : r.label),
        ),
      );
    } else if (r.type === "mark") {
      list.appendChild(
        h(
          "div",
          { cls: "at-row at-markrow", style: { height: r.h } },
          h("div", { style: { width: L.dateW, flex: "none" } }),
          h("div", { cls: ["at-markline", r.dashed && "is-dashed"], style: { width: laneArea } }),
          h("div", { cls: "at-mark-label at-ell", text: r.label }),
        ),
      );
    } else if (r.type === "load") {
      list.appendChild(h("div", { cls: "at-row at-load", style: { height: r.h, "padding-left": L.dateW + laneArea + L.cardGap }, attr: { role: "status" } }, icon(I.spinner, 13, "at-icon at-spin"), "Loading earlier activity…"));
    } else {
      list.appendChild(eventRow(ctx, r, L));
    }
  }
  cardKeys(list, ".at-card, .at-date-btn");

  if (built.more) {
    let loading = false;
    scroll.addEventListener("scroll", () => {
      if (loading) return;
      if (scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 400) {
        loading = true;
        ctx.set({ loadedDays: ctx.state.loadedDays + LOAD_STEP });
      }
    });
  }
  return scroll;
}

/** Scrolls the timeline to a day, or the nearest row before it. */
export function scrollToDay(scroll: HTMLElement, day: string): void {
  const rows = [...scroll.querySelectorAll<HTMLElement>(".at-row[data-day]")];
  const target = rows.find((r) => (r.dataset.day ?? "") <= day && (!r.dataset.from || r.dataset.from <= day)) ?? rows.find((r) => (r.dataset.day ?? "") <= day);
  if (!target) {
    scroll.scrollTop = 0;
    return;
  }
  // step back to the month row when the day is the first of its month block
  const prev = target.previousElementSibling as HTMLElement | null;
  const el = prev && prev.classList.contains("at-month") ? prev : target;
  scroll.scrollTop = Math.max(0, scroll.scrollTop + el.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 4);
  const focus = target.querySelector<HTMLElement>(".at-date-btn");
  focus?.focus({ preventScroll: true });
}
