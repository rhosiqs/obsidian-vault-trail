import { addDays, dateRange, dayKey, monthKey, monthLabel, parseDay, shortDate, WEEKDAYS_SHORT } from "../dates";
import { lanePaths, type Impulse } from "../geometry";
import { cardLanes, weeklyBars, type Card } from "../model";
import { h, icon, s } from "../ui/dom";
import { I } from "../ui/icons";
import { legend, markSvg, batchMarkSvg } from "../ui/marks";
import { closePopovers } from "../ui/menu";
import { openDatePicker } from "../ui/datepicker";
import type { ViewContext } from "./context";
import { notesOn, renderPanel } from "./panel";
import { cardKeys, cardMatches, fileCard, filterChips, filterControls, filterCount, filtersActive, laneHeaderRow, laneHeaders, lanesRow, settingsButton, sheetLegend, sidebarToolbar, zoomControl, zoomRow, sourceSwitch, textButton, viewSwitch } from "./common";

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
    return { dateW: 44, laneW: 16, evH: 46, gapH: 26, monthH: 34, markH: 26, loadH: 40, sizes: [7, 9, 12, 13], maxTags: 2, cardGap: 8, barH: 11, nBars: 3, sigma: 30, step: 8, minW: 1.2, vmax: 13 };
  }
  const n = Math.max(1, laneCount);
  const laneW = Math.max(28, Math.min(76, Math.floor((width - 84 - 300) / n)));
  return { dateW: 84, laneW, evH: 52, gapH: 28, monthH: 38, markH: 28, loadH: 44, sizes: [9, 13, 17, 19], maxTags: 3, cardGap: 16, barH: 14, nBars: 10, sigma: 34, step: 8, minW: 1.5, vmax: 44 };
}

export const LOAD_STEP = 30;

type Row =
  | { type: "month"; h: number; label: string }
  | { type: "gap"; h: number; label: string; from: string; to: string }
  | { type: "mark"; h: number; label: string; dashed: boolean }
  | { type: "load"; h: number }
  | { type: "event"; h: number; day: string; card: Card; first: boolean; foldable: boolean }
  | { type: "folded"; h: number; day: string; cards: Card[] };

/** Days with at least this many cards get a fold triangle. */
export const FOLDABLE_MIN = 3;
/** Days with more cards than this start folded. */
export const AUTO_FOLD_OVER = 12;

export function isFolded(ctx: ViewContext, day: string, n: number): boolean {
  if (n < FOLDABLE_MIN) return false;
  return ctx.state.collapsed[day] ?? n > AUTO_FOLD_OVER;
}

interface Built {
  rows: Row[];
  impulses: Impulse[];
  split: number | null;
  height: number;
  matches: number;
  more: boolean;
  /** Every card the rows show, for the summary panel. */
  cards: Card[];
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
  const shown: Card[] = [];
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
    const cards = ctx.index.cards(d).filter((c) => cardMatches(c, f, ctx.match === "nested"));
    shown.push(...cards);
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
    for (const c of ordered) for (const l of cardLanes(c, laneKeys, ctx.match)) w[l] = (w[l] ?? 0) + (c.kind === "batch" ? 3 : c.size + 1) * (c.est ? 0.6 : 1);
    matches += ordered.length;
    if (isFolded(ctx, d, ordered.length)) push({ type: "folded", h: L.evH, day: d, cards: ordered });
    else ordered.forEach((c, i) => push({ type: "event", h: L.evH, day: d, card: c, first: i === 0, foldable: ordered.length >= FOLDABLE_MIN }));
    impulses.push({ y: (y0 + y) / 2, w });
  }
  flushGap();
  if (more) push({ type: "load", h: L.loadH });
  return { rows, impulses, split, height: y, matches, more, cards: shown };
}

function foldButton(ctx: ViewContext, day: string, folded: boolean, n: number): HTMLElement {
  const b = h(
    "button",
    { cls: ["at-fold", folded && "is-folded"], attr: { type: "button", "aria-expanded": String(!folded), "aria-label": `${folded ? "Show" : "Hide"} the ${n} changes on ${day}`, title: folded ? "Show this day's changes" : "Fold this day" } },
    icon(folded ? I.right : I.down, 12),
  );
  b.addEventListener("click", () => ctx.set({ collapsed: { ...ctx.state.collapsed, [day]: !folded } }));
  return b;
}

function dateCell(ctx: ViewContext, day: string, L: TimelineLayout, fold?: { folded: boolean; n: number }): HTMLElement {
  const d = parseDay(day);
  const isToday = day === ctx.today;
  const b = h(
    "button",
    { cls: "at-date-btn", attr: { type: "button", title: "Open day detail", "aria-label": `Open day detail for ${day}` } },
    h("span", { cls: "at-date-num at-mono", text: String(d.getDate()) }),
    h("span", { cls: ["at-date-wd", isToday && "is-today"], text: isToday ? "Today" : WEEKDAYS_SHORT[d.getDay()] }),
  );
  b.addEventListener("click", () => ctx.set({ mode: "detail", day, back: "timeline" }));
  return h("div", { cls: ["at-date", !!fold && "has-fold"], style: { width: L.dateW } }, fold ? foldButton(ctx, day, fold.folded, fold.n) : null, b);
}

function eventRow(ctx: ViewContext, r: Extract<Row, { type: "event" }>, L: TimelineLayout): HTMLElement {
  const c = r.card;
  const laneArea = ctx.lanes.length * L.laneW;
  const laneKeys = ctx.lanes.map((l) => l.key);
  const lanes = cardLanes(c, laneKeys, ctx.match);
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
    cell,
    h("div", { cls: "at-card-cell", style: { "padding-left": L.cardGap } }, fileCard(ctx, c, L.maxTags)),
  );
}

/**
 * One day's rows beside a date column whose label is sticky: it stays at the top of the scroll
 * area while the day's rows pass, and leaves with the day's last row.
 */
function dayGroup(ctx: ViewContext, day: string, L: TimelineLayout, fold?: { folded: boolean; n: number }): { group: HTMLElement; rows: HTMLElement } {
  const rows = h("div", { cls: "at-day-rows" });
  const group = h(
    "div",
    { cls: "at-dayrows", attr: { "data-day": day } },
    h("div", { cls: "at-day-col", style: { width: L.dateW } }, h("div", { cls: "at-day-sticky" }, dateCell(ctx, day, L, fold))),
    rows,
  );
  return { group, rows };
}

/** One row standing for a folded day: a mark on every lane with activity and a summary card. */
function foldedRow(ctx: ViewContext, r: Extract<Row, { type: "folded" }>, L: TimelineLayout): HTMLElement {
  const laneKeys = ctx.lanes.map((l) => l.key);
  const laneArea = ctx.lanes.length * L.laneW;
  const lanes = new Set<number>();
  for (const c of r.cards) for (const l of cardLanes(c, laneKeys, ctx.match)) lanes.add(l);
  const allEst = r.cards.every((c) => c.est);
  const size = L.sizes[2];
  const cell = h("div", { cls: "at-lanes-cell", style: { width: laneArea } });
  if (lanes.size) {
    const minLane = Math.min(...lanes);
    const lx = minLane * L.laneW + L.laneW / 2 + size / 2 + 3;
    cell.appendChild(h("div", { cls: "at-connector", style: { left: lx, top: Math.round(L.evH / 2), width: Math.max(0, laneArea - lx + L.cardGap) } }));
    for (const l of lanes) {
      const m = markSvg("created", ctx.lanes[l].color, size, allEst);
      m.style.left = `${l * L.laneW + L.laneW / 2 - size / 2}px`;
      m.style.top = `${(L.evH - size) / 2}px`;
      cell.appendChild(m);
    }
  }
  const counts = new Map<string, number>();
  let files = 0;
  for (const c of r.cards) {
    const k = c.kind === "batch" ? "batch" : c.kind;
    counts.set(k, (counts.get(k) ?? 0) + 1);
    files += c.kind === "batch" ? (c.count ?? 1) : 1;
  }
  const order = ["created", "edited", "deleted", "renamed", "moved", "batch"];
  const parts = order.filter((k) => counts.has(k)).map((k) => `${counts.get(k)} ${k === "batch" ? (counts.get(k) === 1 ? "batch" : "batches") : k}`);
  const card = h(
    "button",
    { cls: ["at-card", "is-folded", allEst && "is-est"], attr: { type: "button", "aria-label": `${r.cards.length} changes folded. Show them.` } },
    h(
      "span",
      { cls: "at-card-top" },
      icon(I.right, 13, "at-icon at-card-icon"),
      h("span", { cls: "at-card-name at-ell", text: `${r.cards.length} changes · ${files} ${files === 1 ? "file" : "files"}` }),
      allEst ? h("span", { cls: "at-pill is-dashed", text: "Estimated" }) : null,
    ),
    h("span", { cls: "at-card-sum at-ell", text: `${parts.join(" · ")} · folded` }),
  );
  card.addEventListener("click", () => ctx.set({ collapsed: { ...ctx.state.collapsed, [r.day]: false } }));
  return h(
    "div",
    { cls: "at-row at-ev is-first is-folded-row", style: { height: L.evH }, attr: { "data-day": r.day } },
    cell,
    h("div", { cls: "at-card-cell", style: { "padding-left": L.cardGap } }, card),
  );
}

function firstRun(ctx: ViewContext): HTMLElement {
  const tagWord = ctx.source === "tags" ? "tags" : "top-level folders";
  return h(
    "div",
    { cls: "at-panel at-first" },
    h("div", { cls: "at-panel-title" }, icon(I.app, 16, "at-icon at-accent"), "Vault Trail is recording"),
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

export function renderToolbar(ctx: ViewContext, root: HTMLElement, lg?: HTMLElement): HTMLElement {
  const { search, menus } = filterControls(ctx);
  // beside the summary panel the main pane is narrower, so these two fold to icons sooner
  const compact = ctx.narrow || (!!ctx.panel && ctx.width < 1080);
  const backToday = textButton("Back to today", I.today, () => {
    ctx.set({ scrollTo: ctx.today });
  }, compact);
  const jump = textButton("Jump to date", I.calendar, (b) => openJump(ctx, root, b), compact);
  jump.classList.add("at-jump");
  jump.setAttribute("aria-haspopup", "dialog");
  if (ctx.narrow) {
    return sidebarToolbar(ctx, {
      search,
      sheetLabel: "Filters, lanes and legend",
      sheetIcon: I.filter,
      count: filterCount(ctx.state.filters),
      end: [backToday, jump],
      sheet: [h("div", { cls: "at-tool-row is-wrap" }, ...menus), lanesRow(ctx), zoomRow(ctx), lg ? sheetLegend(lg) : null],
    });
  }
  return h(
    "div",
    { cls: "at-toolbar" },
    viewSwitch(ctx),
    backToday,
    jump,
    search,
    ...menus,
    h("div", { cls: "at-tool-end" }, ctx.panel ? null : sourceSwitch(ctx), zoomControl(ctx), settingsButton(ctx)),
  );
}

export function openJump(ctx: ViewContext, root: HTMLElement, anchor: HTMLElement): void {
  closePopovers();
  openDatePicker(root, anchor, {
    title: "Jump to date",
    value: ctx.state.day,
    today: ctx.today,
    notes: (d) => notesOn(ctx, d),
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
  // beside the summary panel the legend moves into the panel; in the sidebar, into the filter sheet
  const lg = legend(ctx.narrow, "Lane width = activity, stronger in the last 70 days", !!ctx.panel);
  root.appendChild(renderToolbar(ctx, root, ctx.narrow ? lg : undefined));
  const chips = filterChips(ctx);
  if (chips) root.appendChild(chips);
  if (!ctx.panel && !ctx.narrow) root.appendChild(lg);

  root.appendChild(
    laneHeaderRow(ctx, {
      dateW: L.dateW,
      laneW: L.laneW,
      dateLabel: "Date",
      note: `Files · ${L.nBars}-week bars above each lane`,
      heads: () => laneHeaders(ctx, weeklyBars(ctx.index, ctx.lanes.map((l) => l.key), ctx.match, ctx.today, L.nBars), L.laneW, L.barH, `files per week over the last ${L.nBars} weeks`),
    }),
  );

  const scroll = h("div", { cls: "at-scroll", attr: { tabindex: "-1" } });
  root.appendChild(scroll);
  if (ctx.showFirstRun) scroll.appendChild(firstRun(ctx));

  const built = buildRows(ctx, L);
  if (ctx.panel) renderPanel(ctx, ctx.panel, built.cards, lg);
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
  let group: HTMLElement | null = null;
  for (const r of built.rows) {
    if (r.type !== "event") group = null;
    if (r.type === "month") list.appendChild(h("div", { cls: "at-row at-month", style: { height: r.h } }, h("span", { text: r.label })));
    else if (r.type === "gap") {
      list.appendChild(
        h(
          "div",
          { cls: "at-row at-gap", style: { height: r.h }, attr: { "data-day": r.to, "data-from": r.from, title: dateRange(r.from, r.to) } },
          h("div", { cls: "at-date", style: { width: L.dateW } }),
          h("div", { style: { width: laneArea, flex: "none" } }),
          h("div", { cls: "at-gap-label" }, h("span", { cls: "at-gap-dash", attr: { "aria-hidden": "true" } }), r.label),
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
    } else if (r.type === "folded") {
      const g = dayGroup(ctx, r.day, L, { folded: true, n: r.cards.length });
      g.rows.appendChild(foldedRow(ctx, r, L));
      list.appendChild(g.group);
    } else {
      // rows of one day share a group, so the day's date can stay in view while they scroll by
      if (r.first) {
        const g = dayGroup(ctx, r.day, L, r.foldable ? { folded: false, n: ctx.index.cards(r.day).length } : undefined);
        group = g.rows;
        list.appendChild(g.group);
      }
      (group ?? list).appendChild(eventRow(ctx, r, L));
    }
  }
  cardKeys(list, ".at-card, .at-date-btn, .at-fold");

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
  const block = (target.closest(".at-dayrows") as HTMLElement | null) ?? target;
  const prev = block.previousElementSibling as HTMLElement | null;
  const el = prev && prev.classList.contains("at-month") ? prev : block;
  scroll.scrollTop = Math.max(0, scroll.scrollTop + el.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 4);
  const focus = (target.closest(".at-dayrows") ?? target).querySelector<HTMLElement>(".at-date-btn");
  focus?.focus({ preventScroll: true });
}
