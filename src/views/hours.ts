import { h } from "../ui/dom";
import { I } from "../ui/icons";
import type { TimeSpan } from "../model";
import { HOUR_PX_MAX } from "../types";
import { iconButton } from "./common";

/** Minutes between two lines, from the finest to the coarsest. */
export const STEPS = [5, 10, 15, 30, 60, 120, 180, 240, 360];

export interface HourRange {
  from: number;
  to: number;
}

/** The whole hours that work covers, `least` of them or more. */
export function hourRange(spans: TimeSpan[], least: number): HourRange {
  const start = spans.length ? Math.floor(Math.min(...spans.map((s) => s.from)) / 60) : 8;
  const end = spans.length ? Math.ceil(Math.max(...spans.map((s) => s.to)) / 60) : 18;
  const to = Math.min(24, Math.max(end, start + least));
  return { from: Math.max(0, Math.min(start, to - least)), to };
}

/** The finest step whose lines are `gap` px apart or more. */
export function stepFor(px: number, gap: number): number {
  return STEPS.find((s) => (s / 60) * px >= gap) ?? STEPS[STEPS.length - 1];
}

/** Pixels per hour at which the next finer (1) or coarser (-1) step is shown. */
export function nextHourPx(px: number, gap: number, dir: 1 | -1): number {
  const i = STEPS.indexOf(stepFor(px, gap)) - dir;
  return Math.min(HOUR_PX_MAX, (gap * 75) / STEPS[Math.max(0, Math.min(STEPS.length - 1, i))]);
}

/** Pixels per hour that fill `room` px with `hours`, with lines on whole pixels. */
export function fitHourPx(room: number, hours: number, gap: number): number {
  const px = Math.max(1, room / hours);
  const step = stepFor(px, gap) / 60;
  return Math.max(1, Math.floor(px * step) / step);
}

/** Minutes since midnight of every line in a range. */
export function hourTicks(r: HourRange, step: number): number[] {
  const out: number[] = [];
  for (let t = Math.ceil((r.from * 60) / step) * step; t <= r.to * 60; t += step) out.push(t);
  return out;
}

export const clock = (min: number): string => {
  const m = Math.floor(min);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** Text at a line: "09", or "09:30" where lines are closer than an hour. */
export const tickText = (min: number, step: number): string => (step < 60 ? clock(min) : clock(min).slice(0, 2));

/** "09:12 to 10:40", or one time when it took less than a minute. */
export function spanText(s: TimeSpan): string {
  return s.to - s.from < 1 ? clock(s.from) : `${clock(s.from)} to ${clock(s.to)}`;
}

export function stepText(step: number): string {
  return step < 60 ? `${step} min` : step === 60 ? "1 hour" : `${step / 60} hours`;
}

export interface HourControl {
  el: HTMLElement;
  update(step: number, canShrink: boolean): void;
}

/** − 1 hour + : the space between the hour lines; the step in the middle goes back to the usual space. */
export function hourControl(reset: string, onStep: (dir: 1 | -1) => void, onReset: () => void): HourControl {
  const less = iconButton("Less space between hours", I.minus, () => onStep(-1));
  const more = iconButton("More space between hours", I.plus, () => onStep(1));
  const now = h("button", { cls: "at-zoom-pct at-step", attr: { type: "button", title: reset }, on: { click: onReset } });
  return {
    el: h("div", { cls: "at-grp at-hour-size", attr: { role: "group", "aria-label": "Space between hours" } }, less, now, more),
    update(step, canShrink) {
      now.textContent = stepText(step);
      now.setAttribute("aria-label", `A line every ${stepText(step)}. ${reset}`);
      less.disabled = !canShrink;
      more.disabled = step === STEPS[0];
    },
  };
}

/** How much a turn of the wheel, or a pinch, scales by. */
export const wheelScale = (ev: WheelEvent): number => Math.exp(-Math.max(-60, Math.min(60, ev.deltaY)) * 0.004);
