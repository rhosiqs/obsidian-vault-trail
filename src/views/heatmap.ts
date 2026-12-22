import { addDays, dateRange, dayKey, daysBetween, fmtNum, isDayKey, MONTHS_SHORT, mediumDate, parseDay, plural } from "../dates";
import { dayStats, heatLevel, METRICS, metricValue, quartiles, type MetricId } from "../model";
import { drawScale, h } from "../ui/dom";
import { menuButton, menuTitle, openChoice, Popover } from "../ui/menu";
import type { Span, ViewContext } from "./context";
import { segmented, settingsButton, sidebarToolbar, viewSwitch, zoomControl, zoomRow } from "./common";
import { I } from "../ui/icons";

const SPANS: { key: Span; label: string; days?: number }[] = [
  { key: "w", label: "7 days", days: 7 },
  { key: "m", label: "30 days", days: 30 },
  { key: "q", label: "90 days", days: 90 },
  { key: "y", label: "Year" },
  { key: "ytd", label: "YTD" },
  { key: "custom", label: "Custom" },
];

/** Cell size per span: [main pane, sidebar]. In the main pane cells grow so the grid fills the width. */
const CELL: Record<Exclude<Span, "custom">, [number, number]> = { w: [52, 30], m: [44, 22], q: [38, 18], y: [17, 15], ytd: [17, 15] };

/** A custom range takes the cell size of the preset span closest to its length. */
function cellSpan(span: Span, R: HeatRange): Exclude<Span, "custom"> {
  if (span !== "custom") return span;
  const days = daysBetween(R.first, R.last) + 1;
  return days <= 7 ? "w" : days <= 31 ? "m" : days <= 100 ? "q" : "y";
}
/** Smallest main-pane cell when the pane is too narrow for the full size. */
const MIN_CELL = 8;
/** Room kept for a vertical scrollbar. */
const SCROLLBAR = 16;
/** Horizontal room the grid does not get: pane padding, the weekday column and a safety margin. */
const HEAT_CHROME = 24 * 2 + 44 + 12;

/** Cell size that lets `weeks` columns fit in `avail` px: the span's target, smaller if needed. */
export function fitCell(target: number, avail: number, weeks: number, gap: number): number {
  const fit = Math.floor((avail - HEAT_CHROME + gap) / Math.max(1, weeks)) - gap;
  return Math.max(MIN_CELL, Math.min(target, fit));
}

export interface HeatRange {
  first: string;
  last: string;
  /** Sunday of the first week shown. */
  gridStart: string;
  weeks: number;
}

/** Days covered by a span, with weeks starting on Sunday. A custom range runs from `from` to `to`. */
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
  const gridStart = addDays(first, -parseDay(first).getDay());
  const weeks = Math.floor(daysBetween(gridStart, last) / 7) + 1;
  return { first, last, gridStart, weeks };
}

/** From and To fields for the heatmap's custom range. */
export function openRange(ctx: ViewContext, host: HTMLElement, anchor: HTMLElement, R: HeatRange): Popover {
  const from = h("input", { cls: "at-range-input at-mono", attr: { type: "date", "aria-label": "From", max: ctx.today, value: R.first } });
  const to = h("input", { cls: "at-range-input at-mono", attr: { type: "date", "aria-label": "To", max: ctx.today, value: R.last } });
  from.value = R.first;
  to.value = R.last;
  const err = h("div", { cls: "at-hex-err" });
  let pop: Popover | null = null;
  const apply = (): void => {
    const a = from.value.trim();
    const b = to.value.trim();
    if (!isDayKey(a) || !isDayKey(b)) {
      err.textContent = "Pick both days.";
      return;
    }
    const [f, t] = a <= b ? [a, b] : [b, a];
    if (daysBetween(f, t) > 5 * 366) {
      err.textContent = "Pick a range of up to five years.";
      return;
    }
    pop?.close(true);
    ctx.set({ span: "custom", rangeFrom: f, rangeTo: t });
  };
  for (const i of [from, to]) i.addEventListener("keydown", (ev) => ev.key === "Enter" && (ev.preventDefault(), apply()));
  const content = h(
    "div",
    { cls: "at-range" },
    menuTitle("Custom range"),
    h("label", { cls: "at-range-row" }, h("span", { cls: "at-faint", text: "From" }), from),
    h("label", { cls: "at-range-row" }, h("span", { cls: "at-faint", text: "To" }), to),
    err,
    h("div", { cls: "at-pop-foot" }, h("button", { cls: "at-btn is-primary", attr: { type: "button" }, text: "Show range", on: { click: apply } })),
  );
  pop = new Popover(host, anchor, content, { label: "Custom range", role: "dialog", width: 240, focus: () => from });
  return pop;
}

function tipLines(ctx: ViewContext, day: string): string[] {
  const st = dayStats(ctx.index.units(day));
  if (st.estimatedOnly) return [`${plural(st.estFiles, "file")} created or modified`, "Estimated from file dates"];
  if (!st.events) return ["No activity"];
  return [
    `${plural(st.events, "event")} · ${plural(st.files, "file")}`,
    `+${fmtNum(st.wordsAdded)} words · ${plural(st.sessions, "edit session")}`,
    `${plural(st.tasksDone, "task")} done · ${fmtNum(st.structural)} created, deleted or renamed`,
  ];
}

export function renderHeatmap(ctx: ViewContext, root: HTMLElement): HTMLElement {
  const span = ctx.state.span;
  const metric = ctx.state.metric;
  const mdef = METRICS.find((m) => m.id === metric) ?? METRICS[0];
  const vertical = ctx.narrow;
  const gap = vertical ? 3 : 4;
  const R = heatRange(span, ctx.today, ctx.state.rangeFrom, ctx.state.rangeTo);
  const [cw, cn] = CELL[cellSpan(span, R)];
  // width actually free inside the pane (no padding, no scrollbar); the view's own width as fallback
  const probe = root.clientWidth;
  const avail = probe > 0 ? probe - SCROLLBAR : ctx.width;
  const cs = vertical ? cn : fitCell(cw, avail, R.weeks, gap);

  const metricBtn = menuButton(mdef.label, (b) =>
    openChoice(root, b, "Metric", METRICS.map((m) => ({ key: m.id, label: m.label })), metric, (k) => ctx.set({ metric: k as MetricId })),
  );
  metricBtn.setAttribute("aria-label", `Metric: ${mdef.label}`);
  const spanSeg = segmented("Time span", SPANS.map((s) => ({ key: s.key, label: s.label, repick: s.key === "custom" })), span, (k) => {
    if (k === "custom") {
      const anchor = spanSeg.querySelector<HTMLElement>('[data-key="custom"]') ?? spanSeg;
      openRange(ctx, root, anchor, R);
    } else ctx.set({ span: k as Span });
  });
  if (span === "custom") {
    const c = spanSeg.querySelector<HTMLElement>('[data-key="custom"]');
    if (c) {
      c.textContent = dateRange(R.first, R.last);
      c.setAttribute("aria-label", `Custom range ${mediumDate(R.first)} to ${mediumDate(R.last)}. Change it.`);
      c.setAttribute("aria-haspopup", "dialog");
    }
  }
  root.appendChild(
    ctx.narrow
      ? sidebarToolbar(ctx, {
          sheetLabel: "Metric and zoom",
          sheetIcon: I.sliders,
          end: [],
          rows: [h("div", { cls: "at-tool-row is-wrap" }, spanSeg)],
          sheet: [h("div", { cls: "at-tool-row" }, h("span", { cls: "at-faint", text: "Metric" }), metricBtn), zoomRow(ctx)],
        })
      : h("div", { cls: "at-toolbar" }, viewSwitch(ctx), spanSeg, h("span", { cls: "at-faint", text: "Metric" }), metricBtn, h("div", { cls: "at-tool-end" }, zoomControl(ctx), settingsButton(ctx))),
  );

  // values and quartiles over all recorded days, so colours mean the same in every span
  const values: number[] = [];
  for (const d of ctx.index.days) {
    const st = dayStats(ctx.index.units(d));
    if (!st.estimatedOnly) values.push(metricValue(st, metric));
  }
  const th = quartiles(values);
  let total = 0;
  for (let d = R.first; d <= R.last; d = addDays(d, 1)) {
    const st = dayStats(ctx.index.units(d));
    if (!st.estimatedOnly) total += metricValue(st, metric);
  }
  const spanLabel =
    span === "custom" ? `${mediumDate(R.first)} to ${mediumDate(R.last)} · ${plural(daysBetween(R.first, R.last) + 1, "day")}` : span === "y" ? "last 53 weeks" : span === "ytd" ? "since Jan 1" : `last ${SPANS.find((s) => s.key === span)?.days} days`;
  const estNote = ctx.hasEstimates && R.first < dayKey(ctx.trackingStart)
    ? (mdef.knownForEstimates ? "Days before tracking started are estimated from file dates." : "Days before tracking started are estimated and have no value for this metric.")
    : "";

  const scroll = h("div", { cls: "at-scroll at-heat-scroll", attr: { tabindex: "-1" } });
  root.appendChild(scroll);
  scroll.appendChild(h("div", { cls: "at-summary at-heat-summary" }, h("strong", { text: `${fmtNum(total)} ${mdef.unit}` }), ` · ${spanLabel}`, estNote ? h("div", { cls: "at-faint", text: estNote }) : null));

  const wrap = h("div", { cls: ["at-heat", vertical && "is-vertical"] });
  scroll.appendChild(wrap);
  const grid = h("div", { cls: "at-heat-grid", attr: { role: "grid", "aria-label": `${mdef.label} per day` } });
  const tip = h("div", { cls: "at-heat-tip", attr: { role: "tooltip" } });
  tip.hidden = true;

  // axis labels
  const months = h("div", { cls: "at-heat-months" });
  const wdays = h("div", { cls: "at-heat-wdays" });
  const wdLabels = vertical ? ["S", "M", "T", "W", "T", "F", "S"] : ["", "Mon", "", "Wed", "", "Fri", ""];
  wdLabels.forEach((t, i) => {
    const el = h("span", { text: t });
    if (vertical) el.style.left = `${i * (cs + gap)}px`;
    else el.style.top = `${i * (cs + gap)}px`;
    el.style.setProperty(vertical ? "width" : "height", `${cs}px`);
    wdays.appendChild(el);
  });
  let lastMonth = -1;
  const cellEls = new Map<string, HTMLElement>();
  const along = (w: number): number => w * (cs + gap);
  for (let w = 0; w < R.weeks; w++) {
    for (let d = 0; d < 7; d++) {
      const day = addDays(R.gridStart, w * 7 + d);
      const date = parseDay(day);
      if (day >= R.first && date.getMonth() !== lastMonth && (d === 0 || day === R.first)) {
        lastMonth = date.getMonth();
        const lab = h("span", { text: MONTHS_SHORT[lastMonth] });
        lab.style.setProperty(vertical ? "top" : "left", `${along(w)}px`);
        // a partial first month whose label would run into the next one is left unlabelled
        const prev = months.lastElementChild as HTMLElement | null;
        if (prev && along(w) - parseFloat(prev.style.getPropertyValue(vertical ? "top" : "left")) < 34) prev.remove();
        months.appendChild(lab);
      }
      if (day < R.first || day > R.last) continue;
      const st = dayStats(ctx.index.units(day));
      const v = metricValue(st, metric);
      let cls = "at-heat-cell";
      let aria: string;
      let lvl: number;
      if (st.estimatedOnly) {
        lvl = mdef.knownForEstimates ? heatLevel(v, th) : 0;
        cls += " is-est" + (lvl ? ` est-${Math.max(2, lvl)}` : mdef.knownForEstimates ? "" : " is-unknown");
        aria = `${mediumDate(day)}, estimated`;
      } else {
        lvl = heatLevel(v, th);
        aria = `${mediumDate(day)}, ${fmtNum(v)} ${mdef.unit}`;
      }
      if (day === ctx.today) cls += " is-today";
      const cell = h("button", {
        cls: cls + ` lvl-${st.estimatedOnly ? 0 : lvl}`,
        attr: { type: "button", role: "gridcell", "aria-label": aria, "data-day": day, tabindex: "-1" },
        style: vertical ? { top: along(w), left: d * (cs + gap), width: cs, height: cs } : { left: along(w), top: d * (cs + gap), width: cs, height: cs },
      });
      cellEls.set(day, cell);
      grid.appendChild(cell);
    }
  }
  const gridW = vertical ? 7 * (cs + gap) - gap : along(R.weeks) - gap;
  const gridH = vertical ? along(R.weeks) - gap : 7 * (cs + gap) - gap;
  grid.style.width = `${gridW}px`;
  grid.style.height = `${gridH}px`;
  months.style.setProperty(vertical ? "height" : "width", `${vertical ? gridH : gridW}px`);
  wrap.append(h("div", { cls: "at-heat-corner" }), vertical ? wdays : months, vertical ? months : wdays, grid);
  // the tooltip lives in the view root so no scroll area clips it
  const layer = ctx.host;
  layer.appendChild(tip);

  const showTip = (day: string): void => {
    const cell = cellEls.get(day);
    if (!cell) return;
    tip.replaceChildren(
      h("div", { cls: "at-heat-tip-date", text: mediumDate(day) }),
      ...tipLines(ctx, day).map((t) => h("div", { text: t })),
      h("div", { cls: "at-faint", text: "Click to open the day" }),
    );
    tip.hidden = false;
    // screen rectangles are zoomed; positions inside the layer are not
    const k = drawScale(layer);
    const b0 = layer.getBoundingClientRect();
    const c0 = cell.getBoundingClientRect();
    const box = { width: b0.width / k, height: b0.height / k, top: 0, left: 0 };
    const c = { left: (c0.left - b0.left) / k, top: (c0.top - b0.top) / k, width: c0.width / k, bottom: (c0.bottom - b0.top) / k };
    const tw = tip.offsetWidth || 200;
    const tipH = tip.offsetHeight || 90;
    const pad = 8;
    const left = Math.max(pad, Math.min(box.width - tw - pad, c.left - box.left + c.width / 2 - tw / 2));
    const below = c.bottom - box.top + 8;
    const top = below + tipH + pad <= box.height ? below : Math.max(pad, c.top - box.top - tipH - 8);
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  };
  const hideTip = (): void => {
    tip.hidden = true;
  };
  const focusDay = ctx.state.heatFocus && cellEls.has(ctx.state.heatFocus) ? ctx.state.heatFocus : cellEls.has(ctx.today) ? ctx.today : [...cellEls.keys()].pop();
  if (focusDay) cellEls.get(focusDay)?.setAttribute("tabindex", "0");

  grid.addEventListener("mouseover", (ev) => {
    const d = (ev.target as HTMLElement).dataset?.day;
    if (d) showTip(d);
  });
  grid.addEventListener("mouseleave", hideTip);
  scroll.addEventListener("scroll", hideTip, { passive: true });
  grid.addEventListener("focusin", (ev) => {
    const d = (ev.target as HTMLElement).dataset?.day;
    if (d) showTip(d);
  });
  grid.addEventListener("focusout", hideTip);
  grid.addEventListener("click", (ev) => {
    const d = (ev.target as HTMLElement).dataset?.day;
    if (d) ctx.set({ mode: "detail", day: d, back: "heatmap", heatFocus: d });
  });
  grid.addEventListener("keydown", (ev) => {
    const cur = (document.activeElement as HTMLElement | null)?.dataset?.day;
    if (!cur) return;
    const keys = [...cellEls.keys()];
    let next: string | undefined;
    const stepAlong = vertical ? { ArrowUp: -7, ArrowDown: 7, ArrowLeft: -1, ArrowRight: 1 } : { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
    if (ev.key in stepAlong) next = addDays(cur, stepAlong[ev.key as keyof typeof stepAlong]);
    else if (ev.key === "Home") next = keys[0];
    else if (ev.key === "End") next = keys[keys.length - 1];
    else if (ev.key === "Enter") {
      ev.preventDefault();
      ctx.set({ mode: "detail", day: cur, back: "heatmap", heatFocus: cur });
      return;
    }
    if (next && cellEls.has(next)) {
      ev.preventDefault();
      cellEls.get(cur)?.setAttribute("tabindex", "-1");
      const el = cellEls.get(next);
      el?.setAttribute("tabindex", "0");
      el?.focus();
    }
  });

  // legend
  scroll.appendChild(
    h(
      "div",
      { cls: "at-heat-legend" },
      h("span", { text: "Less" }),
      ...[0, 1, 2, 3, 4].map((l) => h("span", { cls: `at-heat-cell is-swatch lvl-${l}` })),
      h("span", { text: "More" }),
      h("span", { cls: "at-heat-cell is-swatch is-est est-3" }),
      h("span", { text: "Estimated" }),
      h("span", { cls: "at-heat-cell is-swatch is-today lvl-0" }),
      h("span", { text: "Today" }),
    ),
  );
  if (!ctx.index.days.length) {
    scroll.appendChild(h("p", { cls: "at-faint at-pad", text: "Nothing recorded yet. Activity appears here as you create, edit, delete, rename and move files." }));
  }
  return scroll;
}
