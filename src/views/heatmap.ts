import { addDays, dateRange, dayKey, daysBetween, fmtNum, isDayKey, longDate, MONTHS_ABBR, parseDay, plural, weekday, WEEKDAYS_SHORT } from "../dates";
import { dayStats, daySum, dayTopic, heatLevel, METRICS, metricValue, quartiles, type MetricId } from "../model";
import { sumParts } from "../ui/diff";
import { h } from "../ui/dom";
import { menuButton, openChoice, opener, Popover } from "../ui/menu";
import { dateEl, segmented, tooltip } from "./common";
import { TINY, type Span, type ViewContext } from "./context";

type Preset = Exclude<Span, "custom">;

/** Spans, with the height of a cell in a sidebar, where weeks run downwards. */
const SPANS: { key: Preset; label: string; days?: number; low: number }[] = [
  { key: "w", label: "7 days", days: 7, low: 40 },
  { key: "m", label: "30 days", days: 30, low: 36 },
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

/** Places `n` cells side by side so that they fill `room` px: where each starts, and its width. */
export function spread(room: number, n: number, gap: number): { at: number; size: number }[] {
  const step = Math.max(MIN_CELL + gap, (room + gap) / n);
  return Array.from({ length: n }, (_, i) => ({ at: Math.round(i * step), size: Math.round((i + 1) * step) - gap - Math.round(i * step) }));
}

export interface HeatRange {
  first: string;
  last: string;
  /** First day of the first week shown: a Sunday, or the first of the last seven days. */
  gridStart: string;
  weeks: number;
}

/** Days covered by a span, with weeks starting on Sunday; seven days are one row by themselves. A custom range runs from `from` to `to`. */
export function heatRange(span: Span, today: string, from?: string, to?: string): HeatRange {
  let first: string;
  let last = today;
  if (span === "custom" && from && to && isDayKey(from) && isDayKey(to)) {
    first = from <= to ? from : to;
    last = from <= to ? to : from;
  } else if (span === "custom") {
    first = addDays(today, -29);
  } else if (span === "y") {
    const sundayThisWeek = addDays(today, -parseDay(today).getDay());
    first = addDays(sundayThisWeek, -52 * 7);
  } else if (span === "ytd") {
    first = today.slice(0, 4) + "-01-01";
  } else {
    first = addDays(today, -((SPANS.find((s) => s.key === span)?.days ?? 7) - 1));
  }
  const gridStart = span === "w" ? first : addDays(first, -weekday(first));
  const weeks = Math.floor(daysBetween(gridStart, last) / 7) + 1;
  return { first, last, gridStart, weeks };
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
  const pickSpan = (k: string): void => ctx.set({ span: k as Span });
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

export function renderHeatmap(ctx: ViewContext, root: HTMLElement, main: HTMLElement, scroll: HTMLElement): void {
  const { span, metric } = ctx.state;
  const mdef = METRICS.find((m) => m.id === metric) ?? METRICS[0];
  const R = heatRange(span, ctx.today, ctx.state.rangeFrom, ctx.state.rangeTo);

  // colour steps come from all recorded days, so a colour means the same in every span
  const stats = new Map(ctx.index.days.map((d) => [d, dayStats(ctx.index.units(d))]));
  const live = [...stats].filter(([, st]) => !st.estimatedOnly);
  const th = quartiles(live.map(([, st]) => metricValue(st, metric)));
  const total = live.reduce((n, [d, st]) => (d >= R.first && d <= R.last ? n + metricValue(st, metric) : n), 0);
  const days = daysBetween(R.first, R.last) + 1;
  const spanText = span === "custom" ? `${dateRange(R.first, R.last)}, ${plural(days, "day")}` : span === "y" ? "Last 53 weeks" : span === "ytd" ? `Since ${longDate(R.first)}` : `Last ${days} days`;
  main.appendChild(h("header", { cls: "at-heathead" }, h("div", {}, h("h2", { text: plural(total, mdef.one, mdef.unit) }), h("p", { cls: "at-help", text: spanText })), tools(ctx, root, R)));

  // ---- cells ----
  // they always fill the card from side to side
  const slim = ctx.room === "slim";
  const side = ctx.room === "wide" ? 32 : ctx.room === "mid" ? 24 : ctx.width < TINY ? 8 : 16;
  const inside = (main.clientWidth || Math.min(ctx.width, MAX_WIDTH) - 2 * side - 16) - 2 * (ctx.width < TINY ? 6 : slim ? 12 : 20);
  // weeks run downwards in a sidebar, when there are few of them, and when more than fit side by side
  const perWeek = (inside - 44) / R.weeks;
  const upright = slim || R.weeks <= CALENDAR_WEEKS || perWeek < MIN_CELL + 2;
  const left = 44;
  const gap = upright || perWeek >= 18 ? 4 : perWeek >= 14 ? 3 : 2;
  const cols = spread(inside - left, upright ? 7 : R.weeks, gap);
  const wide = cols[0].size;
  const tall = Math.min(wide, !upright ? 40 : slim || R.weeks > CALENDAR_WEEKS ? lowCell(span, R) : R.weeks === 1 ? 88 : 64);
  const step = tall + gap;
  const numbers = wide >= 30 && tall >= 26;
  const values = wide >= 110 && tall >= 56;
  const map = h("div", { cls: ["at-map", values && "has-values"], attr: { role: "grid", "aria-label": `${mdef.label} per day` }, style: { width: left + cols[cols.length - 1].at + cols[cols.length - 1].size, height: LABELS_TOP + (upright ? R.weeks : 7) * step - gap } });
  const label = (text: string, x: number, y: number): HTMLElement => h("span", { cls: "at-label", attr: { "aria-hidden": "true" }, text, style: { left: x, top: y } });
  for (let i = 0; i < 7; i++) {
    const name = WEEKDAYS_SHORT[weekday(addDays(R.gridStart, i))];
    if (upright) {
      // above the numbers: in the middle of a cell, or at its start when the cell also says how much
      const top = label(wide >= 34 ? name : name[0], left + cols[i].at + (values ? 8 : 0), 0);
      if (!values) Object.assign(top.style, { width: `${wide}px`, textAlign: "center" });
      map.appendChild(top);
    }
    else if (i % 2 || tall >= 22) map.appendChild(label(name, 0, LABELS_TOP + i * step + tall / 2 - 10));
  }

  const cells = new Map<string, HTMLElement>();
  let month = -1;
  let monthName: HTMLElement | null = null;
  let monthAt = -99;
  for (let w = 0; w < R.weeks; w++) {
    for (let d = 0; d < 7; d++) {
      const day = addDays(R.gridStart, w * 7 + d);
      if (day < R.first || day > R.last) continue;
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
      const st = stats.get(day);
      const v = st ? metricValue(st, metric) : 0;
      const est = !!st?.estimatedOnly;
      const col = cols[upright ? d : w];
      const b = h(
        "button",
        {
          cls: ["at-cell", est ? "is-est" : `lvl-${heatLevel(v, th)}`, day === ctx.today && "is-today"],
          attr: { type: "button", role: "gridcell", "data-day": day, tabindex: "-1", "aria-label": `${longDate(day)}, ${est ? "estimated" : plural(v, mdef.one, mdef.unit)}` },
          style: { left: left + col.at, top: LABELS_TOP + (upright ? w : d) * step, width: col.size, height: tall },
        },
        numbers ? h("b", { text: String(parseDay(day).getDate()) }) : null,
        values && v > 0 && !est ? h("span", { cls: "at-ell", text: metric === "structural" ? fmtNum(v) : plural(v, mdef.one, mdef.unit) }) : null,
      );
      cells.set(day, b);
      map.appendChild(b);
    }
  }

  const trackDay = dayKey(ctx.trackingStart);
  const hasEst = [...stats].some(([d, st]) => st.estimatedOnly && d >= R.first && d <= R.last);
  const swatch = (cls: string, text: string): HTMLElement => h("span", { cls: "at-key" }, h("i", { cls: `at-cell ${cls}` }), text);
  main.appendChild(
    h(
      "div",
      { cls: "at-card at-heat" },
      map,
      hasEst ? h("p", { cls: "at-help", text: `Days before ${longDate(trackDay)} are estimated from file dates${mdef.knownForEstimates ? "" : " and have no value here"}.` }) : null,
      h("p", { cls: "at-legend at-help" }, h("span", { cls: "at-key" }, "Less", ...[0, 1, 2, 3, 4].map((l) => h("i", { cls: `at-cell lvl-${l}` })), "More"), swatch("is-est", "Estimated"), swatch("lvl-0 is-today", "Today")),
    ),
  );

  // ---- pointer, keyboard and tooltip ----
  const tip = tooltip(root, scroll);
  const showTip = (day: string): void => {
    const el = cells.get(day);
    if (!el) return;
    const cards = ctx.index.cards(day);
    tip.show(
      el,
      h("b", {}, ...dateEl(day)),
      ...(cards.length ? [h("span", { text: dayTopic(cards, ctx.source, ctx.nested) }), h("span", {}, ...sumParts(daySum(cards, ...(stats.get(day)?.estimatedOnly ? ["estimated"] : []))))] : [h("span", { text: "No activity" })]),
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
