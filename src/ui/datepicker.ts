import { addDays, dayKey, isDayKey, isWeekend, longDate, monthLabel, parseDay, plural } from "../dates";
import { h, icon } from "./dom";
import { I } from "./icons";
import { Popover } from "./menu";

export interface DatePickerOptions {
  title: string;
  /** Name of the button that opens it. */
  key: string;
  value: string;
  today: string;
  /** Files changed that day; a batch counts its files. 0 means no activity. */
  notes: (day: string) => number;
  onPick: (day: string) => void;
}

/** Diameter of the dot under a day with activity: small, medium or large, in px. */
export function dotSize(n: number): number {
  return n <= 0 ? 0 : n > 8 ? 8 : n > 3 ? 6 : 4;
}

/** Month calendar with activity dots, a typed date field and a Today button. */
export function openDatePicker(host: HTMLElement, anchor: HTMLElement, o: DatePickerOptions): Popover {
  let sel = o.value;
  let month = sel.slice(0, 7);
  let pop: Popover | null = null;
  const input = h("input", { cls: "at-field", attr: { "aria-label": "Day, written as year-month-day", value: sel, type: "text", spellcheck: "false" } });
  const title = h("b", { attr: { "aria-live": "polite" } });
  const grid = h("div", { cls: "at-cal-grid", attr: { role: "group", "aria-label": "Days" } });

  const pick = (d: string): void => {
    if (d > o.today) d = o.today;
    pop?.close(true);
    o.onPick(d);
  };

  const shiftMonth = (n: number): void => {
    const d = parseDay(month + "-01");
    month = dayKey(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7);
    render();
  };
  const prev = h("button", { cls: "at-icon-btn", attr: { type: "button", "aria-label": "Previous month", title: "Previous month" }, on: { click: () => shiftMonth(-1) } }, icon(I.left));
  const next = h("button", { cls: "at-icon-btn", attr: { type: "button", "aria-label": "Next month", title: "Next month" }, on: { click: () => shiftMonth(1) } }, icon(I.right));

  const render = (focusDay?: string): void => {
    title.textContent = monthLabel(month);
    next.disabled = month >= o.today.slice(0, 7);
    grid.replaceChildren();
    for (const w of ["S", "M", "T", "W", "T", "F", "S"]) grid.appendChild(h("span", { cls: "at-cal-weekday", text: w, attr: { "aria-hidden": "true" } }));
    const first = parseDay(month + "-01");
    for (let i = 0; i < first.getDay(); i++) grid.appendChild(h("span"));
    const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    // one day of the month is in the tab order; the arrow keys reach the others
    const stop = sel.slice(0, 7) === month ? sel : `${month}-01`;
    for (let d = 1; d <= daysIn; d++) {
      const key = `${month}-${String(d).padStart(2, "0")}`;
      const n = o.notes(key);
      const dot = dotSize(n);
      const label = n ? `${plural(n, "file")} changed` : "no activity";
      const b = h(
        "button",
        {
          cls: ["at-cal-day", key === o.today && "is-today", !n && "is-quiet", isWeekend(key) && "is-weekend"],
          attr: { type: "button", "data-day": key, tabindex: key === stop ? "0" : "-1", disabled: key > o.today, "aria-pressed": String(key === sel), "aria-label": `${longDate(key)}, ${label}`, title: n ? label : null },
        },
        String(d),
        dot ? h("i", { attr: { "aria-hidden": "true" }, style: { width: dot, height: dot } }) : null,
      );
      b.addEventListener("click", () => pick(key));
      grid.appendChild(b);
    }
    if (focusDay) grid.querySelector<HTMLElement>(`[data-day="${focusDay}"]`)?.focus();
  };

  grid.addEventListener("keydown", (ev) => {
    const cur = (document.activeElement as HTMLElement | null)?.dataset?.day;
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (!cur || !(ev.key in step)) return;
    ev.preventDefault();
    const to = addDays(cur, step[ev.key]);
    if (to > o.today) return;
    sel = to;
    input.value = to;
    month = to.slice(0, 7);
    render(to);
  });

  input.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    const v = input.value.trim();
    if (isDayKey(v)) pick(v);
    else input.setAttribute("aria-invalid", "true");
  });
  input.addEventListener("input", () => {
    input.removeAttribute("aria-invalid");
    const v = input.value.trim();
    if (!isDayKey(v)) return;
    sel = v;
    month = v.slice(0, 7);
    render();
  });

  render();
  const content = h(
    "div",
    { cls: "at-cal" },
    h("div", { cls: "at-cal-head" }, title, prev, next),
    grid,
    h("p", { cls: "at-help", text: "A larger dot means more files changed." }),
    h("div", { cls: "at-cal-foot" }, input, h("button", { cls: "at-btn", attr: { type: "button" }, text: "Today", on: { click: () => pick(o.today) } })),
  );
  pop = new Popover(host, anchor, content, { label: o.title, key: o.key, role: "dialog", width: 280, focus: () => grid.querySelector<HTMLElement>('[tabindex="0"]') });
  return pop;
}
