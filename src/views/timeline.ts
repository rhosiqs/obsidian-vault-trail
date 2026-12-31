import { dateRange, dayKey, dayMonth, daysBetween, addDays, longDate, monthKey, monthLabel, parseDay, plural, WEEKDAYS, WEEKDAYS_SHORT } from "../dates";
import { bySize, cardFacts, cardNote, daySum, dayTopic, isNote, isWritten, type Card } from "../model";
import { diffBar, diffEl, sumParts } from "../ui/diff";
import { h, icon } from "../ui/dom";
import { I } from "../ui/icons";
import { cardMatches, clearFilters, emptyState, fileRow, filterChips, filtersActive, rowKeys, topicText } from "./common";
import type { ViewContext } from "./context";

/** Days added to the timeline when its end comes near. */
export const LOAD_STEP = 30;
/** A day with more rows than this shows only its largest changes, SHORT_ROWS of them, until asked. */
export const LONG_DAY = 6;
export const SHORT_ROWS = 4;

export interface DayEntry {
  day: string;
  cards: Card[];
}

/** Days with activity that fits the filters, newest first. */
export function matchingDays(ctx: ViewContext): DayEntry[] {
  const f = ctx.state.filters;
  const all = !filtersActive(f);
  const out: DayEntry[] = [];
  for (let i = ctx.index.days.length - 1; i >= 0; i--) {
    const day = ctx.index.days[i];
    const cards = all ? ctx.index.cards(day) : ctx.index.cards(day).filter((c) => cardMatches(c, f, ctx.nested));
    if (cards.length) out.push({ day, cards });
  }
  return out;
}

/** What stands in the place of word counts when a change has none. */
function wordless(c: Card): string {
  const facts = cardFacts(c).join(", ");
  if (facts) return facts;
  if (!isNote(c.path)) return "";
  return c.kind === "created" ? "No words yet" : "No words changed";
}

function cardRow(ctx: ViewContext, c: Card, full: number): HTMLLIElement {
  const words = isWritten(c) && c.diff;
  const note = cardNote(c);
  return fileRow(
    ctx,
    "at-row",
    { title: c.title, path: c.path, t: c.t, deleted: c.kind === "deleted", isNew: c.kind === "created" && !c.est, onOpen: c.kind === "batch" ? () => ctx.openBatch(c) : undefined },
    (name) => {
      if (words && note) name.appendChild(h("span", { cls: "at-help", text: note }));
      return [name, h("p", { cls: "at-topics at-help", text: topicText(ctx, c) }), ...(words ? [diffBar(words, full), diffEl(words)] : [h("p", { cls: "at-note at-help", text: note || wordless(c) })])];
    },
  );
}

function dayBlock(ctx: ViewContext, { day, cards }: DayEntry): HTMLElement {
  const slim = ctx.room === "slim";
  const wd = parseDay(day).getDay();
  const open = h(
    "button",
    { cls: ["at-date", day === ctx.today && "is-today"], attr: { type: "button", title: "Open this day", "aria-label": `Open ${longDate(day, ctx.today)}` } },
    h("b", { text: String(parseDay(day).getDate()) }),
    h("span", { text: day === ctx.today ? "Today" : (slim ? WEEKDAYS : WEEKDAYS_SHORT)[wd] }),
  );
  open.addEventListener("click", () => ctx.set({ mode: ctx.state.dayAs, day, back: "timeline" }));

  const rows = bySize(cards);
  const long = rows.length > LONG_DAY;
  const whole = !long || !!ctx.state.openDays[day];
  const full = ctx.index.fullBar();
  const smaller = rows.slice(SHORT_ROWS).every((c) => isWritten(c) && c.diff);
  const more = long
    ? h("button", {
        cls: "at-text-btn at-more",
        attr: { type: "button", "aria-expanded": String(whole), "data-day": day },
        text: whole ? "Show less" : `Show ${plural(rows.length - SHORT_ROWS, smaller ? "smaller change" : "more change")}`,
        on: { click: () => ctx.set({ openDays: { ...ctx.state.openDays, [day]: !whole } }) },
      })
    : null;
  return h(
    "section",
    { cls: "at-day", attr: { "data-day": day, "aria-label": longDate(day, ctx.today) } },
    open,
    h(
      "div",
      { cls: "at-card" },
      h("header", {}, h("h3", { text: dayTopic(cards, ctx.source, ctx.nested) }), h("p", { cls: "at-help" }, ...sumParts(daySum(cards)))),
      h("ul", {}, ...(whole ? rows : rows.slice(0, SHORT_ROWS)).map((c) => cardRow(ctx, c, full))),
      more,
    ),
  );
}

function gapLine(ctx: ViewContext, from: string, to: string): HTMLElement {
  return h("p", { cls: "at-gap at-help", attr: { "data-day": to, "data-from": from, title: dateRange(from, to, ctx.today) }, text: `No activity for ${plural(daysBetween(from, to) + 1, "day")}` });
}

function recordingNote(ctx: ViewContext): HTMLElement {
  return h(
    "div",
    { cls: "at-msg" },
    h("i", {}, icon(I.info, 16)),
    h("p", {}, h("b", { text: `Recording started on ${dayMonth(dayKey(ctx.trackingStart), ctx.today)}.` }), " Older days are estimated from file dates, so they have no word counts."),
  );
}

function firstRun(ctx: ViewContext): HTMLElement {
  return h(
    "section",
    { cls: "at-card at-first" },
    h("h3", { text: "Vault Trail is recording" }),
    h("p", { text: "From now on, every note you create, edit, rename, move or delete is listed here, newest day first. The text of your notes is never stored." }),
    h("p", { text: "Earlier days can be estimated from the dates of your files. Estimated days have no word counts, and you can also add them later in the settings." }),
    h(
      "div",
      { cls: "at-actions" },
      h("button", { cls: "at-btn is-main", attr: { type: "button" }, text: "Build estimated history", on: { click: () => ctx.buildEstimated() } }),
      h("button", { cls: "at-btn", attr: { type: "button" }, text: "Not now", on: { click: () => ctx.dismissFirstRun() } }),
    ),
  );
}

/** Draws the timeline into the page: one card per day with activity, newest first. */
export function renderTimeline(ctx: ViewContext, main: HTMLElement, scroll: HTMLElement, days: DayEntry[]): void {
  const filtering = filtersActive(ctx.state.filters);
  const chips = filterChips(ctx);
  if (chips) main.appendChild(chips);
  if (ctx.showFirstRun) main.appendChild(firstRun(ctx));
  if (!days.length) {
    if (filtering) main.appendChild(emptyState(I.search, "Nothing found", "No recorded change fits this search and these filters.", h("button", { cls: "at-btn", attr: { type: "button" }, text: "Clear all", on: { click: () => clearFilters(ctx) } })));
    else if (!ctx.showFirstRun) main.appendChild(emptyState(I.timeline, "Nothing recorded yet", "Every note you create, edit, rename, move or delete from now on is listed here."));
    return;
  }

  const list = h("div", { cls: "at-days" });
  let prev: DayEntry | null = null;
  let estimated = false;
  for (const e of days.slice(0, ctx.state.loadedDays)) {
    const est = !ctx.index.hasLive(e.day);
    // a stretch without activity means nothing between estimated days, or while filters hide days
    if (prev && !filtering && !est && daysBetween(e.day, prev.day) > 1) list.appendChild(gapLine(ctx, addDays(e.day, 1), addDays(prev.day, -1)));
    if (!prev || monthKey(prev.day) !== monthKey(e.day)) list.appendChild(h("h2", { cls: "at-month", text: monthLabel(e.day) }));
    if (est && !estimated) {
      estimated = true;
      list.appendChild(recordingNote(ctx));
    }
    list.appendChild(dayBlock(ctx, e));
    prev = e;
  }
  main.appendChild(list);
  rowKeys(list, ".at-date, .at-title.is-link, .at-more");

  if (days.length > ctx.state.loadedDays) {
    let asked = false;
    scroll.addEventListener(
      "scroll",
      () => {
        if (asked || scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight > 700) return;
        asked = true;
        ctx.set({ loadedDays: ctx.state.loadedDays + LOAD_STEP });
      },
      { passive: true },
    );
  }
}

/** Room the floating bar covers at the top of the scroll area, in the view's own pixels. */
const UNDER_BAR = 72;

/** Scrolls the timeline to a day, or to the nearest day with activity before it. */
export function scrollToDay(scroll: HTMLElement, day: string, scale = 1): void {
  const all = [...scroll.querySelectorAll<HTMLElement>("[data-day].at-day, [data-day].at-gap")];
  const at = all.findIndex((r) => (r.dataset.day ?? "") <= day || (r.dataset.from ?? "9") <= day);
  const target = all[at];
  if (at <= 0 || !target) scroll.scrollTop = 0;
  else {
    // start at the month heading when the day is the first under it
    const above = target.previousElementSibling as HTMLElement | null;
    const el = above?.classList.contains("at-month") ? above : target;
    scroll.scrollTop = Math.max(0, scroll.scrollTop + (el.getBoundingClientRect().top - scroll.getBoundingClientRect().top) / scale - UNDER_BAR);
  }
  target?.querySelector<HTMLElement>(".at-date")?.focus({ preventScroll: true });
}
