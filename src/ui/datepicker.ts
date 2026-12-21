import { addDays, dayKey, isDayKey, monthLabel, parseDay } from "../dates";
import { h, icon } from "./dom";
import { I } from "./icons";
import { menuTitle, Popover } from "./menu";

export interface DatePickerOptions {
  title: string;
  value: string;
  today: string;
  isActive: (day: string) => boolean;
  onPick: (day: string) => void;
}

/** Month calendar with active-day dots, a typed date field and a Today link. */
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
    for (let d = 1; d <= daysIn; d++) {
      const key = `${month}-${String(d).padStart(2, "0")}`;
      const act = o.isActive(key);
      const b = h(
        "button",
        {
          cls: ["at-cal-day", key === sel && "is-sel", key === o.today && "is-today", key > o.today && "is-future", act && "is-active"],
          attr: { type: "button", "data-day": key, tabindex: key === sel ? "0" : "-1", "aria-label": key + (act ? ", has activity" : "") },
          text: String(d),
        },
        act ? h("span", { cls: "at-cal-dot", attr: { "aria-hidden": "true" } }) : null,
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
      h("span", { cls: "at-pop-hint", text: "• active day · Enter jumps" }),
    ),
  );
  pop = new Popover(host, anchor, content, { label: o.title, role: "dialog", width: 256, focus: () => input });
  return pop;
}
