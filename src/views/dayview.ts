import { plural } from "../dates";
import { cardFacts, cardNote, cardSpans, isWritten, type Card, type TimeSpan } from "../model";
import { diffEl } from "../ui/diff";
import { drawScale, h } from "../ui/dom";
import { HOUR_PX_MAX } from "../types";
import { dayHead, noActivity } from "./calendar";
import { dayTopicEls, fileRow, pinned, rowKeys, topicsAnd } from "./common";
import type { ViewContext } from "./context";
import { fitHourPx, hourControl, hourRange, hourTicks, nextHourPx, spanText, stepFor, tickText, wheelScale, type HourRange } from "./hours";

/** Smallest distance between two lines, and room for half a label at either end, in px. */
const GAP = 60;
const PAD = 22;

/** Where a time is, for any spacing: `--at-h` is the width of an hour. */
const left = (min: number, r: HourRange): string => `calc(${PAD}px + ${(min / 60 - r.from).toFixed(4)} * var(--at-h))`;

function hourRow(ctx: ViewContext, c: Card, spans: TimeSpan[], range: HourRange): HTMLLIElement {
  const note = c.est ? "" : cardNote(c);
  const facts = topicsAnd(ctx, c, [note && note[0].toLowerCase() + note.slice(1), ...cardFacts(c)]);
  return fileRow(
    ctx,
    "at-hour-row",
    { title: c.title, path: c.path, t: c.t, deleted: c.kind === "deleted", isNew: c.kind === "created" && !c.est, onOpen: c.kind === "batch" ? () => ctx.openBatch(c) : undefined },
    (name) => [
      h("div", { cls: "at-what" }, name, h("p", { cls: "at-help", text: c.est ? "Time not known" : spans.map(spanText).join(", ") }), h("p", { cls: "at-help" }, ...facts)),
      h("div", { cls: "at-track", attr: { "aria-hidden": "true" } }, h("div", {}, ...spans.map((s) => h("i", { cls: "at-span", style: { left: left(s.from, range), width: `calc(${((s.to - s.from) / 60).toFixed(4)} * var(--at-h))` } })))),
      diffEl(isWritten(c) ? c.diff : undefined),
    ],
  );
}

/**
 * A day by the hour: when each file was worked on. The hours fill the width until they are given
 * more space; the ruler then scrolls, and every row with it.
 */
export function renderDayView(ctx: ViewContext, root: HTMLElement, main: HTMLElement, scroll: HTMLElement): void {
  const { day } = ctx.state;
  main.appendChild(dayHead(ctx));
  // the file worked on last is at the top
  const lastWork = (c: Card): number => c.units[c.units.length - 1]?.t ?? c.t;
  const cards = [...ctx.index.cards(day)].sort((a, b) => lastWork(b) - lastWork(a));
  if (!cards.length) {
    main.appendChild(noActivity(ctx));
    return;
  }
  const spans = cards.map((c) => cardSpans(c, ctx.mergeMinutes));
  const range = hourRange(spans.flat(), 4);
  const hours = range.to - range.from;
  const est = cards.every((c) => c.est);
  const list = h("ul", {}, ...cards.map((c, i) => hourRow(ctx, c, spans[i], range)));
  const labels = h("div");
  const ruler = h("div", { cls: "at-ruler", attr: { "aria-hidden": "true", tabindex: "-1", title: "Drag to change the space between hours" } }, labels);
  const control = hourControl("Fit the hours to the width", (dir) => change(nextHourPx(px, GAP, dir)), () => change(0));
  const axis = h("div", { cls: "at-axis" }, control.el, ruler);
  const card = h(
    "div",
    { cls: "at-card at-hours" },
    h("header", {}, h("h3", {}, ...dayTopicEls(ctx, cards)), est ? h("p", { cls: "at-help", text: `${plural(cards.length, "file")} estimated from file dates` }) : null),
    axis,
    list,
  );
  main.appendChild(card);
  pinned(scroll, root, axis);
  rowKeys(list, ".at-title.is-link");

  const room = ruler.clientWidth || Math.max(240, ctx.width - (ctx.room === "slim" ? 80 : 620));
  const fit = fitHourPx(room - 2 * PAD, hours, GAP);
  let px = 0;
  let step = 0;
  const draw = (want: number): void => {
    px = Math.min(HOUR_PX_MAX, Math.max(fit, want));
    const now = stepFor(px, GAP);
    const ticks = hourTicks(range, now);
    card.style.setProperty("--at-h", `${px}px`);
    card.style.setProperty("--at-tick", `${(now / 60) * px}px`);
    card.style.setProperty("--at-tick0", `${PAD + (ticks[0] / 60 - range.from) * px}px`);
    card.style.setProperty("--at-w", `${2 * PAD + hours * px}px`);
    if (now !== step) labels.replaceChildren(...ticks.map((t) => h("span", { style: { left: left(t, range) }, text: tickText(t, now) })));
    step = now;
    control.update(step, px > fit);
    card.classList.toggle("is-loose", px > fit);
  };
  const pan = (to: number): void => {
    ruler.scrollLeft = to;
    card.style.setProperty("--at-pan", `${ruler.scrollLeft}px`);
    Object.assign(ctx.dayPan, { day, at: ruler.scrollLeft / px });
  };
  /** Gives an hour `want` px, or the size that fits. What is at `x` in the ruler stays there. */
  const change = (want: number, x = room / 2): void => {
    const at = (ruler.scrollLeft + x - PAD) / px;
    draw(want);
    pan(at * px + PAD - x);
    ctx.setHourPx("day", px > fit ? px : 0);
  };
  draw(ctx.hourPx.day);
  pan(ctx.dayPan.day === day ? ctx.dayPan.at * px : 0);

  ruler.addEventListener("scroll", () => pan(ruler.scrollLeft), { passive: true });
  /** Position of the pointer in the ruler, in the view's own pixels. */
  const pointerX = (ev: MouseEvent): number => (ev.clientX - ruler.getBoundingClientRect().left) / drawScale(root);
  card.addEventListener(
    "wheel",
    (ev) => {
      if (!(ev.target as HTMLElement).closest(".at-track, .at-ruler")) return;
      const across = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.shiftKey ? ev.deltaY : 0;
      if (ev.ctrlKey || ev.metaKey) {
        ev.stopPropagation();
        change(px * wheelScale(ev), pointerX(ev));
      } else if (across && px > fit) pan(ruler.scrollLeft + across);
      else return;
      ev.preventDefault();
    },
    { passive: false },
  );
  // the rows can be taken hold of and moved along the hours; a press without moving still opens the file
  const holds = (ev: MouseEvent): boolean => ev.button === 0 && px > fit && !!(ev.target as HTMLElement).closest(".at-track");
  // or the browser selects text, and drags that the next time
  list.addEventListener("mousedown", (ev) => holds(ev) && ev.preventDefault());
  list.addEventListener("pointerdown", (ev) => {
    if (!holds(ev)) return;
    const x = pointerX(ev);
    const start = ruler.scrollLeft;
    let moved = false;
    const move = (e: PointerEvent): void => {
      if (!moved && Math.abs(pointerX(e) - x) < 4) return;
      if (!moved) list.setPointerCapture(ev.pointerId);
      moved = true;
      pan(start + x - pointerX(e));
    };
    const end = (): void => {
      list.removeEventListener("pointermove", move);
      for (const type of ["pointerup", "pointercancel"] as const) window.removeEventListener(type, end);
      if (!moved) return;
      const swallow = (e: Event): void => e.stopPropagation();
      list.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => list.removeEventListener("click", swallow, true));
    };
    list.addEventListener("pointermove", move);
    for (const type of ["pointerup", "pointercancel"] as const) window.addEventListener(type, end);
  });
  ruler.addEventListener("pointerdown", (ev) => {
    // the first hour in view stays where it is; the hour that was taken hold of follows the pointer
    const start = ruler.scrollLeft / px;
    const held = (pointerX(ev) - PAD) / px;
    if (ev.button !== 0 || held * px < PAD) return;
    ev.preventDefault();
    ruler.setPointerCapture(ev.pointerId);
    const move = (e: PointerEvent): void => {
      draw(Math.max(1, pointerX(e) - PAD) / held);
      pan(start * px);
    };
    ruler.addEventListener("pointermove", move);
    ruler.addEventListener(
      "lostpointercapture",
      () => {
        ruler.removeEventListener("pointermove", move);
        ctx.setHourPx("day", px > fit ? px : 0);
      },
      { once: true },
    );
  });
}
