import { addDays, dayMonth, longDate, plural } from "../dates";
import { cardFacts, cardNote, cardSpans, daySum, dayTopic, isWritten, type Card, type TimeSpan } from "../model";
import { diffEl, sumParts } from "../ui/diff";
import { h, icon } from "../ui/dom";
import { I } from "../ui/icons";
import { emptyState, fileRow, rowKeys, segmented, topicText } from "./common";
import { PANEL_FROM, type ViewContext } from "./context";

export interface Axis {
  /** First and last hour drawn. */
  from: number;
  to: number;
  step: number;
}

/** The hours a day's work covers, in steps of one to four hours so that at most `room` steps are drawn. */
export function hourAxis(spans: TimeSpan[], room: number): Axis {
  const from = spans.length ? Math.min(...spans.map((s) => s.from)) / 60 : 8;
  const to = spans.length ? Math.max(...spans.map((s) => s.to)) / 60 : 18;
  for (const step of [1, 2, 3, 4]) {
    const a = Math.floor(from / step) * step;
    const b = Math.max(Math.ceil(to / step) * step, a + 4 * step);
    if ((b - a) / step <= room && b <= 24) return { from: a, to: b, step };
  }
  return { from: 0, to: 24, step: 6 };
}

const clock = (min: number): string => {
  const m = Math.floor(min);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** "09:12 to 10:40", or one time when it took less than a minute. */
export function spanText(s: TimeSpan): string {
  return s.to - s.from < 1 ? clock(s.from) : `${clock(s.from)} to ${clock(s.to)}`;
}

/** Date, the day in one line, and the switch between hours and every event. */
export function dayHead(ctx: ViewContext): HTMLElement {
  const { day, mode } = ctx.state;
  const cards = ctx.index.cards(day);
  const streak = ctx.index.streak(day).n;
  return h(
    "header",
    { cls: "at-dayhead" },
    h(
      "div",
      {},
      h("h2", { text: longDate(day, ctx.today) }),
      h("p", { cls: "at-help" }, ...(cards.length ? sumParts(daySum(cards, ...(streak > 1 ? [`${streak} days in a row`] : []))) : ["Nothing recorded"])),
    ),
    segmented("Show the day as", [{ key: "day", label: "Hours" }, { key: "detail", label: "Detail" }], mode, (k) => ctx.set({ mode: k as "day" | "detail", dayAs: k as "day" | "detail" })),
  );
}

/** Shown on a day without activity, with the way to the nearest days that have some. */
export function noActivity(ctx: ViewContext): HTMLElement {
  const { day } = ctx.state;
  const to = (d: string | null, label: string, dir: "left" | "right"): HTMLElement | null =>
    d === null
      ? null
      : h("button", { cls: "at-btn", attr: { type: "button" }, on: { click: () => ctx.set({ day: d }) } }, dir === "left" ? icon(I.left, 16) : null, `${label}, ${dayMonth(d, ctx.today)}`, dir === "right" ? icon(I.right, 16) : null);
  return emptyState(I.calendar, "No activity", "No note was changed on this day.", to(ctx.index.neighbour(day, -1), "Active day before", "left"), to(ctx.index.neighbour(day, 1), "Active day after", "right"));
}

/** ← and → go to the day before and after; Esc goes back to where the day was opened from. */
export function dayKeys(ctx: ViewContext, root: HTMLElement): void {
  root.addEventListener("keydown", (ev) => {
    const t = ev.target as HTMLElement;
    if (t.tagName === "INPUT" || t.closest(".at-pop") || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const { day, back } = ctx.state;
    const first = ctx.index.first();
    if (ev.key === "ArrowLeft" && first && day > first) ctx.set({ day: addDays(day, -1) });
    else if (ev.key === "ArrowRight" && day < ctx.today) ctx.set({ day: addDays(day, 1) });
    else if (ev.key === "Escape" && back !== "day") ctx.set({ mode: back });
  });
}

function hourRow(ctx: ViewContext, c: Card, spans: TimeSpan[], ax: Axis, ticks: number[]): HTMLLIElement {
  const x = (min: number): string => `${((min / 60 - ax.from) / (ax.to - ax.from)) * 100}%`;
  const note = c.est ? "" : cardNote(c);
  const facts = [topicText(ctx, c), note && note[0].toLowerCase() + note.slice(1), ...cardFacts(c)].filter(Boolean).join(", ");
  return fileRow(
    ctx,
    "at-hour-row",
    { title: c.title, path: c.path, t: c.t, deleted: c.kind === "deleted", isNew: c.kind === "created" && !c.est, onOpen: c.kind === "batch" ? () => ctx.openBatch(c) : undefined },
    (name) => [
      h("div", { cls: "at-what" }, name, h("p", { cls: "at-help", text: c.est ? "Time not known" : spans.map(spanText).join(", ") }), h("p", { cls: "at-help", text: facts })),
      h(
        "div",
        { cls: "at-track", attr: { "aria-hidden": "true" } },
        ...ticks.map((t) => h("i", { cls: "at-line", style: { left: x(t * 60) } })),
        ...spans.map((s) => h("i", { cls: "at-span", style: { left: x(s.from), width: `${((s.to - s.from) / 60 / (ax.to - ax.from)) * 100}%` } })),
      ),
      diffEl(isWritten(c) ? c.diff : undefined),
    ],
  );
}

/** A day by the hour: when each file was worked on. */
export function renderDayView(ctx: ViewContext, main: HTMLElement): void {
  main.appendChild(dayHead(ctx));
  const cards = [...ctx.index.cards(ctx.state.day)].sort((a, b) => a.t - b.t);
  if (!cards.length) {
    main.appendChild(noActivity(ctx));
    return;
  }
  const spans = cards.map((c) => cardSpans(c, ctx.mergeMinutes));
  const ax = hourAxis(spans.flat(), ctx.width < PANEL_FROM ? 4 : 6);
  const ticks: number[] = [];
  for (let t = ax.from; t <= ax.to; t += ax.step) ticks.push(t);
  const est = cards.every((c) => c.est);
  const list = h("ul", {}, ...cards.map((c, i) => hourRow(ctx, c, spans[i], ax, ticks)));
  main.appendChild(
    h(
      "div",
      { cls: "at-card at-hours" },
      h("header", {}, h("h3", { text: dayTopic(cards, ctx.source, ctx.nested) }), est ? h("p", { cls: "at-help", text: `${plural(cards.length, "file")} estimated from file dates` }) : null),
      h("div", { cls: "at-axis", attr: { "aria-hidden": "true" } }, h("div", {}, ...ticks.map((t) => h("span", { style: { left: `${((t - ax.from) / (ax.to - ax.from)) * 100}%` }, text: String(t).padStart(2, "0") })))),
      list,
    ),
  );
  rowKeys(list, ".at-title.is-link");
}
