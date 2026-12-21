import type { Kind } from "../types";
import { h, s } from "./dom";
import { MARK } from "./icons";

export type MarkKind = Kind | "batch";

export interface MarkStyle {
  path: string;
  fill: string;
  sw: number;
  dash?: string;
}

/** Event type is carried by shape: filled circle, ring, crossed square, arrowhead. */
export function markStyle(kind: MarkKind, color: string, est: boolean, op?: Kind): MarkStyle {
  const k = kind === "batch" ? (op ?? "edited") : kind;
  let st: MarkStyle = { path: MARK.round, fill: color, sw: 1.5 };
  if (k === "edited") st = { path: MARK.round, fill: "var(--background-primary)", sw: 2.2 };
  if (k === "deleted") st = { path: MARK.del, fill: "var(--background-primary)", sw: 1.6 };
  if (k === "renamed" || k === "moved") st = { path: MARK.arrow, fill: color, sw: 1.2 };
  if (est) {
    st.dash = "2.5 2";
    if (st.fill === color) st.fill = `color-mix(in srgb, ${color} 30%, transparent)`;
    st.sw = Math.max(st.sw, 1.6);
  }
  return st;
}

/** A mark as a standalone SVG of `size` px. */
export function markSvg(kind: MarkKind, color: string, size: number, est = false, op?: Kind, cls = "at-mark"): SVGSVGElement {
  const st = markStyle(kind, color, est, op);
  return s(
    "svg",
    { cls, attr: { width: size, height: size, viewBox: "0 0 20 20", "aria-hidden": "true" } },
    s("path", {
      cls: "at-mark-shape",
      attr: { d: st.path, "stroke-dasharray": st.dash ?? null },
      style: { fill: st.fill, stroke: color, "stroke-width": String(st.sw) },
    }),
  );
}

/** The batch marker: the operation's shape inside a thin dashed ring. */
export function batchMarkSvg(op: Kind, color: string, size: number): SVGSVGElement {
  const st = markStyle(op, color, false);
  return s(
    "svg",
    { cls: "at-mark at-mark-batch", attr: { width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": "true" } },
    s("circle", { attr: { cx: 12, cy: 12, r: 11, "stroke-dasharray": "2.5 2" }, style: { fill: "none", stroke: color, "stroke-width": "1.2" } }),
    s("path", {
      attr: { d: st.path, transform: "translate(5 5) scale(0.7)" },
      style: { fill: st.fill, stroke: color, "stroke-width": String(st.sw) },
    }),
  );
}

/** Legend row shared by the timeline and day view. */
/** Legend of marks. `stacked` lays it out one item per line, for the summary panel. */
export function legend(narrow: boolean, laneNote: string, stacked = false): HTMLElement {
  const c = "var(--text-muted)";
  const item = (svg: SVGSVGElement, label: string): HTMLElement => h("span", { cls: "at-legend-item" }, svg, label);
  const sizes = h(
    "span",
    { cls: "at-legend-item" },
    markSvg("created", c, 7),
    markSvg("created", c, 10),
    markSvg("created", c, 13),
    "Size = amount of change",
  );
  const violin = s("svg", { attr: { width: 10, height: 16, viewBox: "0 0 12 20", "aria-hidden": "true" } },
    s("path", { attr: { d: "M6 0 Q5 4 2.5 8 Q1 10 2.5 12 Q5 16 6 20 Q7 16 9.5 12 Q11 10 9.5 8 Q7 4 6 0Z" }, style: { fill: c, opacity: ".55" } }));
  return h(
    "div",
    { cls: ["at-legend", stacked && "is-stacked"], attr: { "aria-label": "Legend" } },
    item(markSvg("created", c, 10), narrow ? "New" : "Created"),
    item(markSvg("edited", c, 10), narrow ? "Edit" : "Edited"),
    item(markSvg("deleted", c, 10), narrow ? "Delete" : "Deleted"),
    item(markSvg("moved", c, 10), narrow ? "Move" : "Renamed / moved"),
    item(markSvg("created", c, 10, true), narrow ? "Est." : "Estimated"),
    narrow ? null : sizes,
    narrow ? null : h("span", { cls: "at-legend-item" }, violin, laneNote),
  );
}
