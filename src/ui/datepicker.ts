import { addDays, dayKey, isDayKey, monthLabel, parseDay } from "../dates";
import { h, icon } from "./dom";
import { I } from "./icons";
import { menuTitle, Popover } from "./menu";

export interface DatePickerOptions {
  title: string;
  value: string;
  today: string;
  /** Notes changed that day; a batch counts its files. 0 means no activity. */
  notes: (day: string) => number;
  onPick: (day: string) => void;
}

/** Diameter of the activity circle behind a day number: square-root scale, 11 to 28 px. */
export function circleSize(n: number, monthMax: number): number {
  if (n <= 0) return 0;
  return Math.max(11, Math.min(28, Math.round(9 + 19 * Math.sqrt(n / Math.max(1, monthMax)))));
}

/** Month calendar with activity circles, a typed date field and a Today link. */
export function openDatePicker(host: HTMLElement, anchor: HTMLElement, o: DatePickerOptions): Popover {
  let sel = o.value;
  let month = sel.slice(0, 7);
  let pop: Popover | null = null;
  const input = h("input", { cls: "at-mono at-date-input", attr: { "aria-label": "Date, year-month-day", value: sel, type: "text", spellcheck: "false" } });
  const title = h("div", { cls: "at-cal-month" });
  const grid = h("div", { cls: "at-cal-grid", attr: { role: "grid", "aria-label": "Calendar" } });

  const pick = (d: string): void => {
    pop?.close(true);
    o.onPick(d);
  };

  const render = (focusDay?: string): void => {
    title.textContent = monthLabel(month);
    grid.replaceChildren();
    for (const w of ["S", "M", "T", "W", "T", "F", "S"]) grid.appendChild(h("div", { cls: "at-cal-wd", text: w, attr: { "aria-hidden": "true" } }));
    const first = parseDay(month + "-01");
    const lead = first.getDay();
    for (let i = 0; i < lead; i++) grid.appendChild(h("span", { cls: "at-cal-blank" }));
    const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const counts: number[] = [];
    for (let d = 1; d <= daysIn; d++) counts.push(o.notes(`${month}-${String(d).padStart(2, "0")}`));
    const max = Math.max(1, ...counts);
    for (let d = 1; d <= daysIn; d++) {
      const key = `${month}-${String(d).padStart(2, "0")}`;
      const n = counts[d - 1];
      const size = circleSize(n, max);
      const label = n ? `${n} ${n === 1 ? "note" : "notes"}` : "no activity";
      const b = h(
        "button",
        {
          cls: ["at-cal-day", key === sel && "is-sel", key === o.today && "is-today", key > o.today && "is-future", n > 0 && "is-active"],
          attr: { type: "button", "data-day": key, tabindex: key === sel ? "0" : "-1", "aria-label": `${key}, ${label}`, title: label },
        },
        size ? h("span", { cls: "at-cal-circle", attr: { "aria-hidden": "true" }, style: { width: size, height: size, margin: `${-size / 2}px 0 0 ${-size / 2}px` } }) : null,
        h("span", { cls: "at-cal-num", text: String(d) }),
      );
      b.addEventListener("click", () => pick(key));
      grid.appendChild(b);
    }
    if (focusDay) grid.querySelector<HTMLElement>(`[data-day="${focusDay}"]`)?.focus();
  };

  grid.addEventListener("keydown", (ev) => {
    const cur = (document.activeElement as HTMLElement | null)?.dataset?.day;
    if (!cur) return;
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (ev.key in step) {
      ev.preventDefault();
      const next = addDays(cur, step[ev.key]);
      sel = next;
      input.value = next;
      if (next.slice(0, 7) !== month) month = next.slice(0, 7);
      render(next);
    }
  });

  const shiftMonth = (n: number): void => {
    const d = parseDay(month + "-01");
    month = dayKey(new Date(d.getFullYear(), d.getMonth() + n, 1)).slice(0, 7);
    render();
  };

  input.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      const v = input.value.trim();
      if (isDayKey(v)) pick(v);
      else input.classList.add("is-invalid");
    }
  });
  input.addEventListener("input", () => {
    input.classList.remove("is-invalid");
    const v = input.value.trim();
    if (isDayKey(v)) {
      sel = v;
      month = v.slice(0, 7);
      render();
    }
  });

  render();
  const content = h(
    "div",
    { cls: "at-cal" },
    menuTitle(o.title),
    h("label", { cls: "at-pop-find is-accent" }, icon(I.calendar, 12), input),
    h(
      "div",
      { cls: "at-cal-head" },
      h("button", { cls: "at-icon-btn is-small", attr: { type: "button", "aria-label": "Previous month" }, on: { click: () => shiftMonth(-1) } }, icon(I.left)),
      title,
      h("button", { cls: "at-icon-btn is-small", attr: { type: "button", "aria-label": "Next month" }, on: { click: () => shiftMonth(1) } }, icon(I.right)),
    ),
    grid,
    h(
      "div",
      { cls: "at-pop-foot" },
      h("button", { cls: "at-link", attr: { type: "button" }, text: "Today", on: { click: () => pick(o.today) } }),
      h(
        "span",
        { cls: "at-cal-key" },
        h("span", { cls: "at-cal-circle is-sample", style: { width: 6, height: 6 } }),
        h("span", { cls: "at-cal-circle is-sample", style: { width: 11, height: 11 } }),
        "notes that day",
      ),
    ),
  );
  pop = new Popover(host, anchor, content, { label: o.title, role: "dialog", width: 256, focus: () => input });
  return pop;
}
