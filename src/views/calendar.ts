import { addDays, addMonths, dateRange, isWeekend, longDate, monthLabel, parseDay, plural, weekday, weekStart, WEEKDAYS, WEEKDAYS_SHORT } from "../dates";
import { bySize, cardFacts, cardNote, cardSpans, daySum, isWritten, type Card, type TimeSpan } from "../model";
import { diffEl, sumParts } from "../ui/diff";
import { drawScale, h, icon, nameFor } from "../ui/dom";
import { I } from "../ui/icons";
import { cardOpener, dateEl, dayTopicEls, emptyState, pinned, segmented, tooltip, topicsAnd, type Tip } from "./common";
import { calSpan, type CalSpan, type ViewContext } from "./context";
import { hourControl, hourRange, hourTicks, nextHourPx, spanText, stepFor, tickText, wheelScale } from "./hours";

// ---------- days, weeks and months ----------

/** First and last day of the day, week or month that `day` is in. */
export function calRange(span: CalSpan, day: string): { first: string; last: string } {
  if (span === "day") return { first: day, last: day };
  if (span === "week") return { first: weekStart(day), last: addDays(weekStart(day), 6) };
  const first = `${day.slice(0, 7)}-01`;
  return { first, last: addDays(addMonths(first, 1), -1) };
}

/** The day to show one day, week or month on; null before the first record and after today. */
export function calMove(ctx: ViewContext, dir: 1 | -1): string | null {
  const span = calSpan(ctx.state.mode) ?? "day";
  const { day } = ctx.state;
  const { first, last } = calRange(span, day);
  const start = ctx.index.first();
  if (dir < 0 ? !start || first <= start : last >= ctx.today) return null;
  const to = span === "month" ? addMonths(day, dir) : addDays(day, span === "week" ? 7 * dir : dir);
  return to > ctx.today ? ctx.today : to;
}

/** ← and → go to the day, week or month before and after; Esc goes back to where a day was opened from. */
export function calKeys(ctx: ViewContext, root: HTMLElement): void {
  root.addEventListener("keydown", (ev) => {
    const t = ev.target as HTMLElement;
    if (t.tagName === "INPUT" || t.closest(".at-pop") || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const { mode, back } = ctx.state;
    const to = ev.key === "ArrowLeft" ? calMove(ctx, -1) : ev.key === "ArrowRight" ? calMove(ctx, 1) : null;
    if (to) ctx.set({ day: to });
    else if (ev.key === "Escape" && back !== "day" && calSpan(mode) === "day") ctx.set({ mode: back });
  });
}

function head(ctx: ViewContext, title: (Node | string)[], cards: Card[], ...more: string[]): HTMLElement {
  const { mode } = ctx.state;
  const span = calSpan(mode) ?? "day";
  return h(
    "header",
    { cls: "at-dayhead" },
    h("div", {}, h("h2", {}, ...title), h("p", { cls: "at-help" }, ...(cards.length ? sumParts(daySum(cards, ...more)) : ["Nothing recorded"]))),
    h(
      "div",
      { cls: "at-switches" },
      segmented("Show a", [{ key: "day", label: "Day" }, { key: "week", label: "Week" }, { key: "month", label: "Month" }], span, (k) => ctx.set({ mode: k === "day" ? ctx.state.dayAs : (k as CalSpan), back: "day" })),
      span === "day" ? segmented("Show the day as", [{ key: "hours", label: "Hours" }, { key: "detail", label: "Detail" }], mode === "detail" ? "detail" : "hours", (k) => ctx.set(k === "detail" ? { mode: "detail", dayAs: "detail" } : { mode: "day", dayAs: "day" })) : null,
    ),
  );
}

/** Date, the day in one line, and the switches for what to show. */
export function dayHead(ctx: ViewContext): HTMLElement {
  const { day } = ctx.state;
  const streak = ctx.index.streak(day).n;
  return head(ctx, dateEl(day), ctx.index.cards(day), ...(streak > 1 ? [`${streak} days in a row`] : []));
}

/** Shown for a time without activity, with the way to the nearest days that have some. */
export function noActivity(ctx: ViewContext): HTMLElement {
  const span = calSpan(ctx.state.mode) ?? "day";
  const { first, last } = calRange(span, ctx.state.day);
  const to = (d: string | null, name: string, dir: "left" | "right"): HTMLElement | null =>
    d === null
      ? null
      : h("button", { cls: "at-btn", attr: { type: "button", title: name }, on: { click: () => ctx.set({ day: d }) } }, dir === "left" ? icon(I.left, 16) : null, `Go to ${longDate(d)}`, dir === "right" ? icon(I.right, 16) : null);
  return emptyState(I.calendar, "No activity", `No note was changed ${span === "day" ? "on this day" : `in this ${span}`}.`, to(ctx.index.neighbour(first, -1), "Active day before", "left"), to(ctx.index.neighbour(last, 1), "Active day after", "right"));
}

// ---------- files in a week or a month ----------

const kindOf = (c: Card): string => (c.est ? "is-est" : c.kind === "created" ? "is-new" : c.kind === "edited" ? "is-edited" : c.kind === "deleted" ? "is-moved is-gone" : "is-moved");

/** What a file's block says when the pointer is on it. */
function about(ctx: ViewContext, cards: Card[]): (Node | null)[] {
  const times = (c: Card): string => (c.est ? "Time not known" : cardSpans(c, ctx.mergeMinutes).map(spanText).join(", "));
  if (cards.length > 1) {
    const most = 8;
    return [
      ...cards.slice(0, most).map((c) => h("span", {}, h("b", { text: c.title }), ` ${times(c)}`)),
      cards.length > most ? h("span", { text: `and ${plural(cards.length - most, "more file")}` }) : null,
    ];
  }
  const [c] = cards;
  const note = c.est ? "" : cardNote(c);
  const facts = topicsAnd(ctx, c, [c.kind === "created" && !c.est ? "new" : "", note && note[0].toLowerCase() + note.slice(1), ...cardFacts(c)]);
  return [h("b", { text: c.title }), h("span", { text: times(c) }), h("span", {}, ...facts), isWritten(c) && c.diff ? diffEl(c.diff) : null];
}

/** One file, or several that share a place, as a block that opens the note or else the day. */
function fileBlock(ctx: ViewContext, day: string, given: Card[], withName: boolean, tip: Tip): HTMLButtonElement {
  const cards = bySize([...new Set(given)]);
  const open = withName && cards.length === 1 ? cardOpener(ctx, cards[0]) : null;
  const name = `${cards[0].title}${cards.length > 1 ? ` +${cards.length - 1}` : ""}`;
  const b = h("button", { cls: `at-ev ${kindOf(cards[0])}`, attr: { type: "button" } }, withName ? h("span", { cls: "at-ell", text: name }) : null);
  if (!withName) nameFor(b, cards.map((c) => c.title).join(", "));
  b.addEventListener("click", (ev) => {
    ev.stopPropagation();
    if (open) open(ev.ctrlKey || ev.metaKey || ev.shiftKey);
    else ctx.set({ mode: ctx.state.dayAs, day, back: calSpan(ctx.state.mode) ?? "day" });
  });
  for (const type of ["mouseenter", "focus"] as const) b.addEventListener(type, () => tip.show(b, ...about(ctx, cards)));
  for (const type of ["mouseleave", "blur"] as const) b.addEventListener(type, () => tip.hide());
  return b;
}

/** Number of a day; pressing it opens the day. */
function dayButton(ctx: ViewContext, day: string, n: number, withName: boolean): HTMLButtonElement {
  const name = WEEKDAYS_SHORT[weekday(day)];
  const b = h(
    "button",
    {
      cls: ["at-dayno", day === ctx.today && "is-today", isWeekend(day) && "is-weekend"],
      attr: { type: "button", "data-day": day, disabled: day > ctx.today, "aria-label": `Open ${longDate(day)}, ${n ? plural(n, "file") : "no activity"}` },
    },
    withName ? h("span", { cls: "at-wd", text: ctx.room === "slim" ? name[0] : name }) : null,
    h("b", { text: String(parseDay(day).getDate()) }),
  );
  b.addEventListener("click", () => ctx.set({ mode: ctx.state.dayAs, day, back: calSpan(ctx.state.mode) ?? "day" }));
  return b;
}

const filesIn = (cards: Card[]): number => cards.reduce((n, c) => n + (c.count ?? 1), 0);

/** Words added and removed on a day, or its number of files when no words are known. */
function dayFigures(cards: Card[]): HTMLElement | null {
  if (!cards.length) return null;
  const s = daySum(cards);
  if (!s.add && !s.del) return h("p", { cls: "at-help", text: plural(filesIn(cards), "file") });
  return h("p", { cls: "at-dayfig" }, s.add ? h("b", { cls: "at-add", text: `+${s.add.toLocaleString("en-US")}` }) : null, s.add && s.del ? " " : null, s.del ? h("b", { cls: "at-del", text: `−${s.del.toLocaleString("en-US")}` }) : null);
}

const key = (cls: string, text: string): HTMLElement => h("span", { cls: "at-key" }, h("i", { cls: `at-ev ${cls}` }), text);

function legend(cards: Card[]): HTMLElement {
  const est = cards.some((c) => c.est);
  return h("p", { cls: "at-legend at-help" }, key("is-edited", "Edited"), key("is-new", "New"), key("is-moved", "Moved, deleted or a batch"), est ? key("is-est", "Estimated") : null);
}

// ---------- week ----------

export interface Placed {
  from: number;
  to: number;
  card: Card;
}
export interface Slot {
  from: number;
  to: number;
  lane: number;
  lanes: number;
  cards: Card[];
}

/**
 * Places a day's stretches of work side by side where they overlap, in `most` columns at most.
 * Each takes up at least `least` minutes, the height its name needs. What finds no column of its
 * own shares the last one.
 */
export function placeSlots(items: Placed[], least: number, most: number): Slot[] {
  const out: Slot[] = [];
  const end = (x: { from: number; to: number }): number => Math.max(x.to, x.from + least);
  let group: { item: Placed; lane: number }[] = [];
  let ends: number[] = [];
  const flush = (): void => {
    const lanes = Math.min(most, ends.length);
    let shared: Slot | null = null;
    for (const { item, lane } of group) {
      const { from, to, card } = item;
      if (ends.length <= most || lane < most - 1) out.push({ from, to, lane, lanes, cards: [card] });
      else if (shared && from < end(shared)) {
        shared.to = Math.max(shared.to, to);
        if (!shared.cards.includes(card)) shared.cards.push(card);
      } else out.push((shared = { from, to, lane: most - 1, lanes, cards: [card] }));
    }
    group = [];
    ends = [];
  };
  for (const item of [...items].sort((a, b) => a.from - b.from || b.to - a.to)) {
    if (group.length && ends.every((e) => e <= item.from)) flush();
    let lane = ends.findIndex((e) => e <= item.from);
    if (lane < 0) lane = ends.length;
    ends[lane] = end(item);
    group.push({ item, lane });
  }
  flush();
  return out;
}

/** Usual height of an hour, the smallest, and the smallest distance between two lines, in px. */
const WEEK_PX = 48;
const WEEK_MIN = 20;
const WEEK_GAP = 32;
/** Height of a block with one line of text. */
const LINE = 24;

/** A week by the hour, one column per day. */
export function renderWeek(ctx: ViewContext, root: HTMLElement, main: HTMLElement, scroll: HTMLElement): void {
  const { first, last } = calRange("week", ctx.state.day);
  const days = WEEKDAYS.map((_, i) => addDays(first, i));
  const byDay = days.map((d) => ctx.index.cards(d));
  const all = byDay.flat();
  main.appendChild(head(ctx, [dateRange(first, last)], all));
  if (!all.length) {
    main.appendChild(noActivity(ctx));
    return;
  }
  const placed = byDay.map((cards) => cards.flatMap((card) => cardSpans(card, ctx.mergeMinutes).map((s: TimeSpan) => ({ ...s, card }))));
  const range = hourRange(placed.flat(), 8);
  const tip = tooltip(root, scroll);

  const cols = days.map((day) => h("div", { cls: ["at-wk-col", day === ctx.today && "is-today"], attr: { "data-day": day } }));
  const gutter = h("div", { cls: "at-wk-hours", attr: { "aria-hidden": "true", title: "Drag to change the space between hours" } });
  const grid = h("div", { cls: "at-wk at-wk-grid" }, gutter, ...cols);
  const control = hourControl("Back to the usual space", (dir) => change(nextHourPx(px, WEEK_GAP, dir)), () => change(WEEK_PX));
  const names = h("div", { cls: "at-wk at-wk-days" }, h("span"), ...days.map((d, i) => dayButton(ctx, d, filesIn(byDay[i]), true)));
  const card = h(
    "div",
    { cls: "at-card at-week" },
    h("header", {}, control.el, legend(all)),
    names,
    h(
      "div",
      { cls: "at-wk at-wk-sums" },
      h("span"),
      ...byDay.map((cards) => h("div", {}, cards.length ? h("p", { cls: "at-wk-topic" }, ...(cards.every((c) => c.est) ? ["Estimated"] : dayTopicEls(ctx, cards))) : null, dayFigures(cards))),
    ),
    grid,
  );
  main.appendChild(card);
  pinned(scroll, root, names);

  const colWidth = cols[0].clientWidth || (ctx.width - 120) / 7;
  const named = colWidth >= 64;
  const lanes = Math.max(1, Math.floor(colWidth / (named ? 64 : 12)));
  let px = 0;
  const draw = (want: number): void => {
    px = Math.max(WEEK_MIN, want);
    const step = stepFor(px, WEEK_GAP);
    const ticks = hourTicks(range, step);
    const y = (min: number): number => (min / 60 - range.from) * px;
    grid.style.height = `${(range.to - range.from) * px + 1}px`;
    grid.style.setProperty("--at-tick", `${(step / 60) * px}px`);
    grid.style.setProperty("--at-tick0", `${y(ticks[0])}px`);
    gutter.replaceChildren(...ticks.map((t) => h("span", { style: { top: y(t) }, text: tickText(t, step) })));
    const least = ((named ? LINE : 8) / px) * 60;
    cols.forEach((col, i) => {
      // near midnight a block moves up, so that its name stays inside the day
      const items = placed[i].map((p) => ({ ...p, from: Math.max(range.from * 60, Math.min(p.from, range.to * 60 - least)) }));
      col.replaceChildren(
        ...placeSlots(items, least, lanes).map((s) => {
          const b = fileBlock(ctx, days[i], s.cards, named, tip);
          const part = 100 / s.lanes;
          Object.assign(b.style, { top: `${y(s.from) + 1}px`, height: `${Math.max(named ? LINE : 8, ((s.to - s.from) / 60) * px) - 1}px`, left: `calc(${s.lane * part}% + 2px)`, width: `calc(${part}% - 3px)` });
          return b;
        }),
      );
    });
    control.update(step, px > WEEK_MIN);
  };
  const change = (want: number): void => {
    tip.hide();
    draw(Math.min(want, nextHourPx(1200, WEEK_GAP, 1)));
    ctx.setHourPx("week", px === WEEK_PX ? 0 : px);
  };
  draw(ctx.hourPx.week || WEEK_PX);

  /** Position of the pointer below the first hour, in the view's own pixels. */
  const pointerY = (ev: MouseEvent): number => (ev.clientY - grid.getBoundingClientRect().top) / drawScale(root);
  grid.addEventListener(
    "wheel",
    (ev) => {
      if (!ev.ctrlKey && !ev.metaKey) return;
      ev.preventDefault();
      ev.stopPropagation();
      // the time under the pointer stays there
      const at = pointerY(ev);
      const before = px;
      change(px * wheelScale(ev));
      scroll.scrollTop += at * (px / before - 1);
    },
    { passive: false },
  );
  gutter.addEventListener("pointerdown", (ev) => {
    const hours = pointerY(ev) / px;
    if (ev.button !== 0 || hours * px < LINE) return;
    ev.preventDefault();
    gutter.setPointerCapture(ev.pointerId);
    const move = (e: PointerEvent): void => change(Math.max(LINE, pointerY(e)) / hours);
    gutter.addEventListener("pointermove", move);
    gutter.addEventListener("lostpointercapture", () => gutter.removeEventListener("pointermove", move), { once: true });
  });
}

// ---------- month ----------

/** Files named in one day of the month before "+3 more". */
const MONTH_FILES = 3;

/** A month as a calendar: each day with its words and its largest changes. */
export function renderMonth(ctx: ViewContext, root: HTMLElement, main: HTMLElement, scroll: HTMLElement): void {
  const { first, last } = calRange("month", ctx.state.day);
  const days: string[] = [];
  for (let d = weekStart(first); d <= last || days.length % 7; d = addDays(d, 1)) days.push(d);
  const all = days.filter((d) => d >= first && d <= last).flatMap((d) => ctx.index.cards(d));
  main.appendChild(head(ctx, [monthLabel(first)], all));
  if (!all.length) {
    main.appendChild(noActivity(ctx));
    return;
  }
  const slim = ctx.room === "slim";
  const tip = tooltip(root, scroll);
  const cell = (day: string): HTMLElement => {
    if (day < first || day > last) return h("div", { cls: "at-mo-day is-out" });
    const cards = bySize(ctx.index.cards(day));
    const n = filesIn(cards);
    // one more than fits is as short as the line that would say so
    const shown = cards.length <= MONTH_FILES + 1 ? cards.length : MONTH_FILES;
    const rest = filesIn(cards.slice(shown));
    const el = h(
      "div",
      { cls: ["at-mo-day", day <= ctx.today && "is-open", day === ctx.today && "is-today"], attr: { "data-day": day } },
      h("header", {}, dayButton(ctx, day, n, false), slim ? null : dayFigures(cards)),
      ...(slim ? (n ? [h("i", { cls: "at-mo-dot", attr: { "aria-hidden": "true" }, style: { width: `${Math.min(100, 25 + n * 10)}%` } })] : []) : cards.slice(0, shown).map((c) => fileBlock(ctx, day, [c], true, tip))),
      !slim && rest ? h("p", { cls: "at-help", text: `+${plural(rest, "more file")}` }) : null,
    );
    if (day <= ctx.today)
      el.addEventListener("click", (ev) => {
        if (!(ev.target as HTMLElement).closest("button")) ctx.set({ mode: ctx.state.dayAs, day, back: "month" });
      });
    return el;
  };
  main.appendChild(
    h(
      "div",
      { cls: "at-card at-month-card" },
      slim ? null : h("header", {}, legend(all)),
      h("div", { cls: "at-mo" }, ...WEEKDAYS_SHORT.map((w) => h("span", { cls: "at-help", attr: { "aria-hidden": "true" }, text: slim ? w[0] : w })), ...days.map(cell)),
    ),
  );
}
