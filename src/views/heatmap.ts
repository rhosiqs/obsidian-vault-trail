import { addDays, addMonths, dateRange, dayKey, daysBetween, fmtNum, isDayKey, isWeekend, longDate, MONTHS_ABBR, monthKey, monthLabel, parseDay, plural, weekday, WEEKDAYS_SHORT } from "../dates";
import { dayStats, daySum, dayTopic, heatLevel, METRICS, metricValue, quartiles, topTopics, type Card, type DaySum, type MetricId } from "../model";
import { sumParts } from "../ui/diff";
import { h, nameFor } from "../ui/dom";
import { I } from "../ui/icons";
import { menuButton, openChoice, opener, Popover } from "../ui/menu";
import { calRange } from "./calendar";
import { dateEl, dayTopicEls, iconButton, segmented, tagPill, tooltip, topicEl } from "./common";
import { TINY, type Span, type ViewContext } from "./context";

type Preset = Exclude<Span, "custom">;

/** Spans, with the height of a cell in a sidebar, where weeks run downwards. */
const SPANS: { key: Preset; label: string; days?: number; low: number }[] = [
  { key: "w", label: "7 days", days: 7, low: 40 },
  { key: "m", label: "Month", low: 36 },
  { key: "q", label: "90 days", days: 90, low: 26 },
  { key: "y", label: "Year", low: 17 },
  { key: "ytd", label: "YTD", low: 17 },
];
const MAX_WIDTH = 1680;
const MIN_CELL = 7;
/** Room for the month names above the cells, or for the weekdays. */
const LABELS_TOP = 24;
/** Up to this many weeks are drawn below one another, like a calendar. */
const CALENDAR_WEEKS = 6;
/** Cells of a calendar at least this wide say in full what the day was about. */
const FULL_CELL = 120;
/** Height such a cell needs for its date and one line of text. */
const BRIEF_MIN = 54;
/** Height of a week of which no day has come yet, when the weeks share the height of the pane. */
const LOW_WEEK = 28;
/** Smallest height of a cell with a number, and of one without, before the page scrolls instead. */
const MIN_NUMBER = 22;
const MIN_PLAIN = 7;

/** Places `n` cells side by side so that they fill `room` px: where each starts, and its width. */
export function spread(room: number, n: number, gap: number): { at: number; size: number }[] {
  const step = Math.max(MIN_CELL + gap, (room + gap) / n);
  return Array.from({ length: n }, (_, i) => ({ at: Math.round(i * step), size: Math.round((i + 1) * step) - gap - Math.round(i * step) }));
}

/**
 * Which lines fit in `room` px. Each has one or more wordings, the fullest first and the shortest
 * last, given by their heights. The first lines matter most: each gets its shortest wording if
 * there is room, and what is left over goes to fuller wordings. -1 leaves a line out.
 */
export function fitLines(room: number, lines: number[][]): number[] {
  const out = lines.map((h) => {
    const short = h[h.length - 1];
    if (short > room) return -1;
    room -= short;
    return h.length - 1;
  });
  return out.map((at, i) => {
    const better = lines[i].findIndex((h, v) => v < at && h - lines[i][at] <= room);
    if (better < 0) return at;
    room -= lines[i][better] - lines[i][at];
    return better;
  });
}

/** Height of each of `rows` rows that share `room` px: `usual`, or less down to `least`. When even that is too much the page scrolls, so the rows keep their usual height. */
export function fitRow(room: number, rows: number, gap: number, usual: number, least: number): number {
  const fit = Math.floor((room + gap) / rows) - gap;
  return fit >= usual || fit < least ? usual : fit;
}

export interface HeatRange {
  first: string;
  last: string;
  /** Last day drawn: that of the month, or `last`. */
  end: string;
  /** First day of the first week shown: a Sunday, or the first of the last seven days. */
  gridStart: string;
  weeks: number;
}

/** Days covered by a span, with weeks starting on Sunday; seven days are one row by themselves. A month is a calendar month, this one unless `month` says another. A custom range runs from `from` to `to`. */
export function heatRange(span: Span, today: string, { from, to, month }: { from?: string; to?: string; month?: string } = {}): HeatRange {
  let first: string;
  let last = today;
  let end: string | null = null;
  if (span === "custom" && from && to && isDayKey(from) && isDayKey(to)) {
    first = from <= to ? from : to;
    last = from <= to ? to : from;
  } else if (span === "custom") {
    first = addDays(today, -29);
  } else if (span === "m") {
    const shown = month && month < monthKey(today) ? `${month}-01` : today;
    ({ first, last: end } = calRange("month", shown));
    last = end < today ? end : today;
  } else if (span === "y") {
    const sundayThisWeek = addDays(today, -parseDay(today).getDay());
    first = addDays(sundayThisWeek, -52 * 7);
  } else if (span === "ytd") {
    first = today.slice(0, 4) + "-01-01";
  } else {
    first = addDays(today, -((SPANS.find((s) => s.key === span)?.days ?? 7) - 1));
  }
  const gridStart = span === "w" ? first : addDays(first, -weekday(first));
  end ??= last;
  const weeks = Math.floor(daysBetween(gridStart, end) / 7) + 1;
  return { first, last, end, gridStart, weeks };
}

/** Height of a cell in a sidebar. A custom range takes that of the preset closest to its length. */
function lowCell(span: Span, R: HeatRange): number {
  const days = daysBetween(R.first, R.last) + 1;
  const key = span !== "custom" ? span : days <= 7 ? "w" : days <= 31 ? "m" : days <= 100 ? "q" : "y";
  return SPANS.find((s) => s.key === key)?.low ?? 17;
}

/** From and To fields for a custom range. */
export function openRange(ctx: ViewContext, root: HTMLElement, anchor: HTMLElement, R: HeatRange): Popover {
  const field = (label: string, value: string): HTMLInputElement => {
    const i = h("input", { cls: "at-field", attr: { type: "date", "aria-label": label, max: ctx.today, value } });
    i.value = value;
    i.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      apply();
    });
    return i;
  };
  const from = field("From", R.first);
  const to = field("To", R.last);
  const err = h("p", { cls: "at-error", attr: { role: "alert" } });
  let pop: Popover | null = null;
  const apply = (): void => {
    if (!isDayKey(from.value) || !isDayKey(to.value)) {
      err.textContent = "Pick both days.";
      return;
    }
    const [a, b] = [from.value, to.value].sort();
    if (daysBetween(a, b) > 5 * 366) {
      err.textContent = "Pick a range of up to five years.";
      return;
    }
    pop?.close(true);
    ctx.set({ span: "custom", rangeFrom: a, rangeTo: b });
  };
  const content = h(
    "div",
    { cls: "at-range" },
    h("label", {}, h("span", { text: "From" }), from),
    h("label", {}, h("span", { text: "To" }), to),
    err,
    h("button", { cls: "at-btn is-main", attr: { type: "button" }, text: "Show range", on: { click: apply } }),
  );
  pop = new Popover(root, anchor, content, { label: "Custom range", key: "range", role: "dialog", width: 248, focus: () => from });
  return pop;
}

function tools(ctx: ViewContext, root: HTMLElement, R: HeatRange): HTMLElement {
  const { span, metric } = ctx.state;
  const custom = span === "custom";
  const spans = SPANS.map((s) => ({ key: s.key as string, label: s.label }));
  const pickSpan = (k: string): void => ctx.set({ span: k as Span, heatMonth: undefined });
  const rangeBtn = opener(
    h("button", { cls: "at-btn", attr: { type: "button", "data-pop": "range", "aria-pressed": String(custom), "aria-haspopup": "dialog", "aria-expanded": "false" }, text: custom ? dateRange(R.first, R.last) : "Custom" }),
    (b) => openRange(ctx, root, b, R),
  );
  if (custom) rangeBtn.setAttribute("aria-label", `Custom range, ${dateRange(R.first, R.last)}. Change it.`);
  const name = METRICS.find((m) => m.id === metric)?.label ?? METRICS[0].label;
  const metricBtn = menuButton(name, "metric", (b) => openChoice(root, b, "Count", METRICS.map((m) => ({ key: m.id, label: m.label })), metric, (k) => ctx.set({ metric: k as MetricId })));
  metricBtn.setAttribute("aria-label", `Count: ${name}`);
  return h(
    "div",
    { cls: "at-tools" },
    ctx.room === "slim"
      ? menuButton(SPANS.find((s) => s.key === span)?.label ?? "Time span", "span", (b) => openChoice(root, b, "Time span", spans, span, pickSpan))
      : segmented("Time span", spans, span, pickSpan),
    rangeBtn,
    metricBtn,
  );
}

/** ‹ › December 2026 */
function monthSteps(ctx: ViewContext, R: HeatRange): HTMLElement {
  const start = ctx.index.first();
  const go = (n: 1 | -1): void => ctx.set({ heatMonth: monthKey(addMonths(R.first, n)) });
  return h(
    "div",
    { cls: "at-heatmonth" },
    iconButton("Month before", I.left, () => go(-1), { disabled: !start || R.first <= start }),
    iconButton("Month after", I.right, () => go(1), { disabled: R.end >= ctx.today }),
    h("p", { cls: "at-help", text: monthLabel(R.first) }),
  );
}

/** "12.3k" from ten thousand up, where the figure has to be short. */
const shortNum = (n: number): string => (n >= 10_000 ? `${(Math.floor(n / 100) / 10).toFixed(n < 100_000 ? 1 : 0)}k` : fmtNum(n));

/** Words added and removed, on a patch of their own. Null when there are none. */
function wordPatch(sum: DaySum, num: (n: number) => string): HTMLElement | null {
  if (!sum.add && !sum.del) return null;
  return h("span", { cls: "at-cell-words" }, sum.add ? h("span", { cls: "at-add", text: `+${num(sum.add)}` }) : null, sum.del ? h("span", { cls: "at-del", text: `−${num(sum.del)}` }) : null);
}

// a line never ends between a number and what it counts
const factsOf = (sum: DaySum): string => [sum.before, sum.after].filter(Boolean).join(", ").replace(/(\d) /g, "$1\u00a0");

/** Puts a whole day into its cell. */
function tell(b: HTMLElement, date: HTMLElement, topic: (Node | string)[], sum: DaySum, count: string): void {
  const facts = factsOf(sum);
  const words = wordPatch(sum, fmtNum);
  b.append(h("span", { cls: "at-cell-top" }, date, count ? h("span", { text: count }) : null), h("span", { cls: "at-cell-topic" }, ...topic), ...(facts ? [h("span", { cls: "at-cell-facts", text: facts })] : []), ...(words ? [words] : []));
}

/**
 * Puts as much of a day into its cell as there is room for: the date with the words beside it,
 * then the topic, the files and tasks, and the count. Every wording is put in first; the function
 * returned measures them, and the one that returns takes out those that don't fit.
 */
function tellBriefly(ctx: ViewContext, b: HTMLElement, date: HTMLElement, cards: Card[], sum: DaySum, count: string, files: number): () => () => void {
  const line = (cls: string, ...wordings: string[]): HTMLElement[] => [...new Set(wordings)].filter(Boolean).map((text) => h("span", { cls, text }));
  const words = wordPatch(sum, shortNum);
  const beside = words ?? (count ? h("span", { text: count }) : null);
  const top = h("span", { cls: "at-cell-top" }, date, beside);
  const own = words ? [words.cloneNode(true) as HTMLElement] : [];
  const { top: names } = topTopics(cards, ctx.source, ctx.nested);
  const topics = (keys: string[], short = false): HTMLElement => h("span", { cls: "at-cell-topic" }, ...keys.flatMap((k, i) => [...(i ? [ctx.source === "tags" ? " " : ", "] : []), short ? tagPill(ctx, k, true) : topicEl(ctx, k, ctx.source)]));
  const topic = [names, ...(names.length > 1 ? [names.slice(0, 1)] : [])].filter((keys) => keys.length).map((keys) => topics(keys));
  if (ctx.source === "tags" && names[0]?.includes("/")) topic.push(topics(names.slice(0, 1), true));
  const facts = line("at-cell-facts", factsOf(sum), sum.after.includes("estimated") ? "Estimated" : files ? plural(files, "file").replace(" ", "\u00a0") : "");
  const total = words ? line("at-cell-facts", count) : [];
  // most important first; shown in the order topic, facts, count, words
  const lines = [topic, own, facts, total];
  b.classList.add("is-cut");
  b.append(top, ...topic, ...facts, ...total, ...own);
  return () => {
    const fitsBeside = !beside || date.offsetWidth + beside.offsetWidth + 4 <= top.clientWidth;
    const pad = getComputedStyle(b);
    const room = b.clientHeight - (parseFloat(pad.paddingTop) || 0) - (parseFloat(pad.paddingBottom) || 0) - date.offsetHeight;
    const shown = lines.map((l) => (l === own && fitsBeside ? [] : l));
    const used = shown.filter((l) => l.length);
    const picks = fitLines(room, used.map((l) => l.map((el) => el.offsetHeight)));
    return () => {
      if (!fitsBeside) beside?.remove();
      for (const l of lines) l.forEach((el, v) => (used.includes(l) && picks[used.indexOf(l)] === v) || el.remove());
    };
  };
}

export function renderHeatmap(ctx: ViewContext, root: HTMLElement, main: HTMLElement, scroll: HTMLElement): void {
  const { span, metric } = ctx.state;
  const mdef = METRICS.find((m) => m.id === metric) ?? METRICS[0];
  const R = heatRange(span, ctx.today, { from: ctx.state.rangeFrom, to: ctx.state.rangeTo, month: ctx.state.heatMonth });

  // colour steps come from all recorded days, so a colour means the same in every span
  const stats = new Map(ctx.index.days.map((d) => [d, dayStats(ctx.index.units(d))]));
  const live = [...stats].filter(([, st]) => !st.estimatedOnly);
  const th = quartiles(live.map(([, st]) => metricValue(st, metric)));
  const total = live.reduce((n, [d, st]) => (d >= R.first && d <= R.last ? n + metricValue(st, metric) : n), 0);
  const days = daysBetween(R.first, R.last) + 1;
  const spanText = span === "custom" ? `${dateRange(R.first, R.last)}, ${plural(days, "day")}` : span === "y" ? "Last 53 weeks" : span === "ytd" ? `Since ${longDate(R.first)}` : `Last ${days} days${span === "w" ? `, ${dateRange(R.first, R.last)}` : ""}`;
  main.appendChild(h("header", { cls: "at-heathead" }, h("div", {}, h("h2", { text: plural(total, mdef.one, mdef.unit) }), span === "m" ? monthSteps(ctx, R) : h("p", { cls: "at-help", text: spanText })), tools(ctx, root, R)));

  // ---- what stands around the cells ----
  const trackDay = dayKey(ctx.trackingStart);
  const hasEst = [...stats].some(([d, st]) => st.estimatedOnly && d >= R.first && d <= R.last);
  const swatch = (cls: string, text: string): HTMLElement => h("span", { cls: "at-key" }, h("i", { cls: `at-cell ${cls}` }), text);
  const map = nameFor(h("div", { cls: "at-map", attr: { role: "grid" } }), `${mdef.label} per day`);
  main.appendChild(
    h(
      "div",
      { cls: "at-card at-heat" },
      map,
      hasEst ? h("p", { cls: "at-help", text: `Days before ${longDate(trackDay)} are estimated from file dates${mdef.knownForEstimates ? "" : " and have no value here"}.` }) : null,
      h("p", { cls: "at-legend at-help" }, h("span", { cls: "at-key" }, "Less", ...[0, 1, 2, 3, 4].map((l) => h("i", { cls: `at-cell lvl-${l}` })), "More"), swatch("is-est", "Estimated"), swatch("lvl-0 is-today", "Today")),
    ),
  );
  // the cells share the height that is left in the pane, so the page doesn't scroll
  const room = scroll.clientHeight ? scroll.clientHeight - (main.parentElement ?? main).offsetHeight - 1 : Infinity;

  // ---- cells ----
  // they always fill the card from side to side
  const slim = ctx.room === "slim";
  const side = ctx.room === "wide" ? 32 : ctx.room === "mid" ? 24 : ctx.width < TINY ? 8 : 16;
  const inside = (main.clientWidth || Math.min(ctx.width, MAX_WIDTH) - 2 * side - 16) - 2 * (ctx.width < TINY ? 6 : slim ? 12 : 20);
  // weeks run downwards in a sidebar, when there are few of them, and when more than fit side by side
  const perWeek = (inside - 44) / R.weeks;
  const upright = slim || R.weeks <= CALENDAR_WEEKS || perWeek < MIN_CELL + 2;
  const gap = upright || perWeek >= 18 ? 4 : perWeek >= 14 ? 3 : 2;
  const cells = new Map<string, HTMLElement>();

  /** A day's button, without what it says. */
  const button = (day: string): { b: HTMLElement; v: number; est: boolean; name: string } => {
    const st = stats.get(day);
    const v = st ? metricValue(st, metric) : 0;
    const est = !!st?.estimatedOnly;
    const b = h("button", {
      cls: ["at-cell", est ? "is-est" : `lvl-${heatLevel(v, th)}`, day === ctx.today && "is-today", isWeekend(day) && "is-weekend"],
      attr: { type: "button", role: "gridcell", "data-day": day, tabindex: "-1" },
    });
    cells.set(day, b);
    return { b, v, est, name: `${longDate(day)}, ${est ? "estimated" : plural(v, mdef.one, mdef.unit)}` };
  };
  /** A day of this month that is still to come. */
  const later = (day: string, number: boolean): HTMLElement => h("span", { cls: ["at-later", isWeekend(day) && "is-weekend"], attr: { "aria-hidden": "true" } }, number ? h("b", { text: dateOf(day) }) : null);
  const dateOf = (day: string): string => String(parseDay(day).getDate());
  /** Every day drawn, with its week and its place in it. */
  const eachDay = (run: (day: string, week: number, d: number) => void): void => {
    for (let i = daysBetween(R.gridStart, R.first); i <= daysBetween(R.gridStart, R.end); i++) run(addDays(R.gridStart, i), Math.floor(i / 7), i % 7);
  };
  /** Whether no day of a week has come yet. */
  const low = (week: number): boolean => addDays(R.gridStart, week * 7) > R.last;
  const clear = (...cls: string[]): void => {
    cells.clear();
    map.className = ["at-map", ...cls.filter(Boolean)].join(" ");
    map.removeAttribute("style");
    for (const el of [...map.children]) if (!el.classList.contains("at-sr")) el.remove();
  };

  /** "5 events". Nothing for words and tasks, which a day's summary has already. */
  const countOf = (v: number, est: boolean, bare = false): string => (v <= 0 || est || metric === "words" || metric === "tasks" ? "" : bare ? fmtNum(v) : plural(v, mdef.one, mdef.unit));
  /**
   * Cells that say what the day was about. They are as tall as the fullest day of their week,
   * or `rows` tall; `brief` ones leave out what doesn't fit.
   */
  const drawTold = (rows = 0, brief = false): void => {
    clear("is-full", R.weeks === 1 ? "is-week" : "", rows ? "is-fixed" : "", brief ? "is-brief" : "");
    map.style.width = `${inside}px`;
    if (rows) map.style.gridTemplateRows = `20px ${Array.from({ length: R.weeks }, (_, w) => `${low(w) ? LOW_WEEK : rows}px`).join(" ")}`;
    for (let i = 0; i < 7; i++) {
      const day = addDays(R.gridStart, i);
      map.appendChild(h("span", { cls: ["at-label", isWeekend(day) && "is-weekend"], attr: { "aria-hidden": "true" }, text: WEEKDAYS_SHORT[weekday(day)], style: { "grid-area": `1 / ${i + 1}` } }));
    }
    const fits: (() => () => void)[] = [];
    eachDay((day, w, d) => {
      let el: HTMLElement;
      if (day > R.last) {
        el = later(day, true);
        el.classList.toggle("is-low", rows > 0 && low(w));
      } else {
        const { b, v, est, name } = button(day);
        el = b;
        const cards = ctx.index.cards(day);
        const sum = daySum(cards, ...(est ? ["estimated"] : []));
        const date = h("b", { text: span !== "m" && dateOf(day) === "1" ? `${MONTHS_ABBR[parseDay(day).getMonth()]} 1` : dateOf(day) });
        const count = countOf(v, est, metric === "structural");
        if (!cards.length) b.append(h("span", { cls: "at-cell-top" }, date), h("span", { cls: "at-cell-topic", text: "No activity" }));
        else if (brief) fits.push(tellBriefly(ctx, b, date, cards, sum, count, stats.get(day)?.files ?? 0));
        else tell(b, date, dayTopicEls(ctx, cards), sum, count);
        nameFor(b, cards.length ? `${name}. ${dayTopic(cards, ctx.source, ctx.nested)}. ${h("span", {}, ...sumParts(sum)).textContent}` : name);
      }
      el.style.gridArea = `${w + 2} / ${d + 1}`;
      map.appendChild(el);
    });
    // all cells are measured first and changed after that, so the page is laid out only once
    for (const change of fits.map((measure) => measure())) change();
  };

  /** Cells with the number of the day, or nothing where they are too small for it. */
  const drawPlain = (): void => {
    const left = 44;
    const cols = spread(inside - left, upright ? 7 : R.weeks, gap);
    const wide = cols[0].size;
    const rows = upright ? R.weeks : 7;
    const usual = Math.min(wide, !upright ? 40 : slim || R.weeks > CALENDAR_WEEKS ? lowCell(span, R) : R.weeks === 1 ? 88 : 64);
    const least = upright && R.weeks <= CALENDAR_WEEKS ? MIN_NUMBER : MIN_PLAIN;
    const space = room - LABELS_TOP;
    // weeks stand closer when that is what it takes to show them all
    const fits = (g: number): boolean => (space + g) / rows - g >= least;
    const down = !fits(gap) && fits(2) ? 2 : gap;
    const tall = fitRow(space, rows, down, usual, least);
    const step = tall + down;
    const numbers = wide >= 30 && tall >= MIN_NUMBER;
    clear(wide >= 56 && tall >= 36 ? "is-large" : "");
    Object.assign(map.style, { width: `${left + cols[cols.length - 1].at + cols[cols.length - 1].size}px`, height: `${LABELS_TOP + rows * step - down}px` });
    const label = (text: string, x: number, y: number, cls = ""): HTMLElement => h("span", { cls: ["at-label", cls], attr: { "aria-hidden": "true" }, text, style: { left: x, top: y } });
    for (let i = 0; i < 7; i++) {
      const day = addDays(R.gridStart, i);
      const name = WEEKDAYS_SHORT[weekday(day)];
      const cls = isWeekend(day) ? "is-weekend" : "";
      if (upright) {
        // above the numbers, which stand in the middle of their cells
        const top = label(wide >= 34 ? name : name[0], left + cols[i].at, 0, cls);
        Object.assign(top.style, { width: `${wide}px`, textAlign: "center" });
        map.appendChild(top);
      } else if (i % 2 || tall >= MIN_NUMBER) map.appendChild(label(name, 0, LABELS_TOP + i * step + tall / 2 - 10, cls));
    }
    let month = -1;
    let monthName: HTMLElement | null = null;
    let monthAt = -99;
    eachDay((day, w, d) => {
      const m = parseDay(day).getMonth();
      if (m !== month && (d === 0 || day === R.first)) {
        month = m;
        const at = upright ? w * step : cols[w].at;
        // a short first month whose name would run into the next one goes without
        if (at - monthAt < (upright ? 20 : 38)) monthName?.remove();
        monthAt = at;
        monthName = upright ? label(MONTHS_ABBR[m], 0, LABELS_TOP + at + tall / 2 - 10) : label(MONTHS_ABBR[m], left + at, 0);
        map.appendChild(monthName);
      }
      let el: HTMLElement;
      if (day > R.last) el = later(day, numbers);
      else {
        const { b, name } = button(day);
        el = b;
        if (numbers) b.append(h("b", { text: dateOf(day) }));
        nameFor(b, name);
      }
      const col = cols[upright ? d : w];
      Object.assign(el.style, { left: `${left + col.at}px`, top: `${LABELS_TOP + (upright ? w : d) * step}px`, width: `${col.size}px`, height: `${tall}px` });
      map.appendChild(el);
    });
  };

  if (upright && !slim && R.weeks <= CALENDAR_WEEKS && spread(inside, 7, gap)[0].size >= FULL_CELL) {
    drawTold();
    if (map.offsetHeight > room) {
      const lowWeeks = Array.from({ length: R.weeks }, (_, w) => w).filter(low).length;
      const share = Math.floor((room - LABELS_TOP - (R.weeks - 1) * gap - lowWeeks * LOW_WEEK) / (R.weeks - lowWeeks));
      const needed = Math.max(...[...cells.values()].map((c) => c.offsetHeight));
      if (share >= needed) drawTold(needed);
      else if (share >= BRIEF_MIN) drawTold(share, true);
      else drawPlain();
    }
  } else drawPlain();

  // ---- pointer, keyboard and tooltip ----
  const tip = tooltip(root, scroll);
  /** Whether a cell says all there is to say itself. A brief one doesn't, nor one with a very long topic. */
  const saysAll = (el: HTMLElement): boolean => {
    const topic = el.querySelector(".at-cell-topic");
    return !el.classList.contains("is-cut") && !!topic && topic.scrollHeight <= topic.clientHeight + 1;
  };
  const showTip = (day: string): void => {
    const el = cells.get(day);
    if (!el || saysAll(el)) return tip.hide();
    const cards = ctx.index.cards(day);
    const st = stats.get(day);
    const count = st ? countOf(metricValue(st, metric), st.estimatedOnly) : "";
    tip.show(
      el,
      h("b", {}, ...dateEl(day)),
      count ? h("span", { text: count }) : null,
      ...(cards.length ? [h("span", {}, ...dayTopicEls(ctx, cards)), h("span", {}, ...sumParts(daySum(cards, ...(st?.estimatedOnly ? ["estimated"] : []))))] : [h("span", { text: "No activity" })]),
    );
  };
  const dayOf = (ev: Event): string | undefined => (ev.target as HTMLElement).closest<HTMLElement>(".at-map [data-day]")?.dataset.day;
  const open = (day: string): void => ctx.set({ mode: "detail", day, back: "heatmap", heatFocus: day });
  for (const type of ["mouseover", "focusin"] as const)
    map.addEventListener(type, (ev) => {
      const d = dayOf(ev);
      if (d) showTip(d);
      else tip.hide();
    });
  map.addEventListener("mouseleave", tip.hide);
  map.addEventListener("focusout", tip.hide);
  map.addEventListener("click", (ev) => {
    const d = dayOf(ev);
    if (d) open(d);
  });

  const keys = [...cells.keys()];
  const wanted = ctx.state.heatFocus && cells.has(ctx.state.heatFocus) ? ctx.state.heatFocus : keys[keys.length - 1];
  cells.get(wanted)?.setAttribute("tabindex", "0");
  const steps: Record<string, number> = upright ? { ArrowUp: -7, ArrowDown: 7, ArrowLeft: -1, ArrowRight: 1 } : { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
  map.addEventListener("keydown", (ev) => {
    const cur = dayOf(ev);
    if (!cur) return;
    const next = ev.key === "Home" ? keys[0] : ev.key === "End" ? keys[keys.length - 1] : ev.key in steps ? addDays(cur, steps[ev.key]) : "";
    const el = cells.get(next);
    if (!el) return;
    ev.preventDefault();
    cells.get(cur)?.setAttribute("tabindex", "-1");
    el.setAttribute("tabindex", "0");
    el.focus();
  });
}
