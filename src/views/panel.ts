import { fmtNum, plural } from "../dates";
import { cardLanes, type Card } from "../model";
import { h } from "../ui/dom";
import type { ViewContext } from "./context";
import { sourceSwitch } from "./common";

/** Width of the summary panel on the right of the main pane. */
export const PANEL_W = 248;
/** The panel only appears when the pane is at least this wide. */
export const PANEL_MIN_WIDTH = 900;

export type EventGroup = "created" | "edited" | "deleted" | "moved" | "batch";

export const EVENT_GROUPS: { key: EventGroup; label: string }[] = [
  { key: "created", label: "Created" },
  { key: "edited", label: "Edited" },
  { key: "deleted", label: "Deleted" },
  { key: "moved", label: "Renamed / moved" },
  { key: "batch", label: "Batch" },
];

export function hasPanel(narrow: boolean, mode: string, width: number): boolean {
  return !narrow && (mode === "timeline" || mode === "day") && width >= PANEL_MIN_WIDTH;
}

export function groupOf(c: Card): EventGroup {
  if (c.kind === "batch") return "batch";
  if (c.kind === "renamed" || c.kind === "moved") return "moved";
  return c.kind;
}

export interface PanelCounts {
  total: number;
  types: Record<EventGroup, number>;
  /** Events per lane; a card in several lanes counts once in each. */
  lanes: number[];
}

export function panelCounts(cards: Card[], laneKeys: string[], source: "tags" | "folders"): PanelCounts {
  const types: Record<EventGroup, number> = { created: 0, edited: 0, deleted: 0, moved: 0, batch: 0 };
  const lanes = laneKeys.map(() => 0);
  for (const c of cards) {
    types[groupOf(c)]++;
    for (const l of cardLanes(c, laneKeys, source)) lanes[l]++;
  }
  return { total: cards.length, types, lanes };
}

/** Fills the summary panel: counts by event type, then the lanes with the lane source switch. */
export function renderPanel(ctx: ViewContext, panel: HTMLElement, cards: Card[]): void {
  const n = panelCounts(cards, ctx.lanes.map((l) => l.key), ctx.source);
  const max = Math.max(1, ...EVENT_GROUPS.map((g) => n.types[g.key]));
  panel.replaceChildren(
    h(
      "section",
      { cls: "at-side-sec", attr: { "aria-label": "Events by type" } },
      h("div", { cls: "at-side-title", text: `By event · ${plural(n.total, "event")}` }),
      ...EVENT_GROUPS.map((g) =>
        h(
          "div",
          { cls: "at-side-type", attr: { "data-type": g.key } },
          h(
            "div",
            { cls: "at-side-line" },
            h("span", { cls: "at-side-name" }, h("span", { cls: `at-ev-swatch is-${g.key}` }), g.label),
            h("span", { cls: "at-mono at-side-count", text: fmtNum(n.types[g.key]) }),
          ),
          h("div", { cls: "at-side-track" }, h("div", { cls: `at-side-bar is-${g.key}`, style: { width: `${Math.round((n.types[g.key] / max) * 100)}%` } })),
        ),
      ),
    ),
    h(
      "section",
      { cls: "at-side-sec", attr: { "aria-label": "Lanes" } },
      h("div", { cls: "at-side-head" }, h("span", { cls: "at-side-title", text: "Lanes" }), sourceSwitch(ctx)),
      ...ctx.lanes.map((l, i) =>
        h(
          "div",
          { cls: "at-side-lane" },
          h("span", { cls: "at-side-dot", style: { background: l.color } }),
          h("span", { cls: "at-ell at-side-lane-name", text: l.label, attr: { title: l.label } }),
          h("span", { cls: "at-mono at-side-count", text: fmtNum(n.lanes[i]) }),
        ),
      ),
      ctx.lanes.length ? null : h("div", { cls: "at-faint", text: "No lanes yet" }),
    ),
  );
}
