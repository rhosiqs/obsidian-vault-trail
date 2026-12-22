import { fmtNum, plural } from "../dates";
import { cardLanes, dayStats, type Card, type LaneMatch } from "../model";
import { h, s } from "../ui/dom";
import type { VaultSize, ViewContext } from "./context";
import { formatSize } from "../vaultsize";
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

export function panelCounts(cards: Card[], laneKeys: string[], source: LaneMatch): PanelCounts {
  const types: Record<EventGroup, number> = { created: 0, edited: 0, deleted: 0, moved: 0, batch: 0 };
  const lanes = laneKeys.map(() => 0);
  for (const c of cards) {
    types[groupOf(c)]++;
    for (const l of cardLanes(c, laneKeys, source)) lanes[l]++;
  }
  return { total: cards.length, types, lanes };
}

/** Vault size in GB (1 GB = 1,000,000,000 bytes), like Finder and most file managers. */
export function formatGB(bytes: number): string {
  const gb = bytes / 1e9;
  if (gb > 0 && gb < 0.01) return "<0.01 GB";
  return `${gb.toFixed(gb < 10 ? 2 : gb < 100 ? 1 : 0)} GB`;
}

/** Vault size with a stacked bar and one row per kind of file, largest first. */
function vaultSection(v: VaultSize): HTMLElement {
  const total = Math.max(1, v.total);
  const pct = (b: number): string => {
    const p = (b / total) * 100;
    return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
  };
  return h(
    "section",
    { cls: "at-side-sec", attr: { "aria-label": "Vault size" } },
    h("div", { cls: "at-side-head" }, h("span", { cls: "at-side-title", text: "Vault size" }), h("span", { cls: "at-mono at-side-size-num", attr: { title: `${fmtNum(v.total)} bytes` }, text: formatGB(v.total) })),
    h(
      "div",
      { cls: "at-size-bar", attr: { role: "img", "aria-label": v.parts.map((p) => `${p.label} ${pct(p.bytes)}`).join(", ") } },
      ...v.parts.filter((p) => p.bytes > 0).map((p) => h("span", { cls: `at-size-seg is-${p.key}`, style: { width: `${(p.bytes / total) * 100}%` }, attr: { title: `${p.label}: ${formatSize(p.bytes)}` } })),
    ),
    ...v.parts.map((p) =>
      h(
        "div",
        { cls: "at-side-line at-size-row", attr: { "data-kind": p.key, title: `${fmtNum(p.files)} ${p.files === 1 ? "file" : "files"}` } },
        h("span", { cls: "at-side-name" }, h("span", { cls: `at-size-swatch is-${p.key}` }), p.label),
        h("span", { cls: "at-mono at-side-count" }, formatSize(p.bytes), h("span", { cls: "at-size-pct", text: ` · ${pct(p.bytes)}` })),
      ),
    ),
    h("div", { cls: "at-side-note", text: "All files Obsidian sees in the vault" }),
  );
}

/** Width of the collapsed panel rail. */
export const RAIL_W = 44;

export function shortCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${Math.round(n / 100) / 10}k`;
  return `${Math.round(n / 100_000) / 10}m`;
}

function chevron(dir: "left" | "right"): SVGSVGElement {
  return s("svg", { attr: { width: 14, height: 14, viewBox: "0 0 16 16", "aria-hidden": "true" }, cls: "at-icon" }, s("path", { attr: { d: dir === "right" ? "M6 4l4 4-4 4" : "M10 4L6 8l4 4" } }));
}

/**
 * Fills the summary panel: total notes, counts by event type, the lanes with the lane source
 * switch, and the legend. Collapsed, it is a narrow rail with the same numbers and no labels.
 */
export function renderPanel(ctx: ViewContext, panel: HTMLElement, cards: Card[], legendEl?: HTMLElement): void {
  const n = panelCounts(cards, ctx.lanes.map((l) => l.key), ctx.match);
  const closed = panel.classList.contains("is-rail");
  if (closed) {
    panel.replaceChildren(
      h("button", { cls: "at-side-toggle", attr: { type: "button", "aria-label": "Expand summary", title: "Expand summary" }, on: { click: () => ctx.setCollapsed("panel", false) } }, chevron("left")),
      h("div", { cls: "at-rail-notes", attr: { title: `Total notes: ${fmtNum(ctx.totalNotes)}` } }, h("span", { cls: "at-rail-label", text: "NOTES" }), h("span", { cls: "at-mono", text: shortCount(ctx.totalNotes) })),
      ...(ctx.vault === undefined
        ? []
        : [h("div", { cls: "at-rail-notes", attr: { title: `Vault size: ${formatGB(ctx.vault.total)}` } }, h("span", { cls: "at-rail-label", text: "GB" }), h("span", { cls: "at-mono", text: formatGB(ctx.vault.total).replace(" GB", "") }))]),
      h("div", { cls: "at-rail-rule" }),
      ...EVENT_GROUPS.map((g) =>
        h("div", { cls: "at-rail-type", attr: { title: `${g.label}: ${fmtNum(n.types[g.key])}`, "data-type": g.key } }, h("span", { cls: `at-ev-swatch is-${g.key}` }), h("span", { cls: "at-mono at-side-count", text: shortCount(n.types[g.key]) })),
      ),
      h("div", { cls: "at-rail-rule" }),
      ...ctx.lanes.map((l, i) => h("span", { cls: "at-side-dot", attr: { title: `${l.label}: ${fmtNum(n.lanes[i])}` }, style: { background: l.color } })),
    );
    return;
  }
  const max = Math.max(1, ...EVENT_GROUPS.map((g) => n.types[g.key]));
  if (legendEl) legendEl.setAttribute("aria-label", "Legend");
  panel.replaceChildren(
    h(
      "section",
      { cls: "at-side-sec", attr: { "aria-label": "Total notes" } },
      h(
        "div",
        { cls: "at-side-head" },
        h("span", { cls: "at-side-title", text: "Total notes" }),
        h("button", { cls: "at-side-toggle", attr: { type: "button", "aria-label": "Collapse summary", title: "Collapse summary" }, on: { click: () => ctx.setCollapsed("panel", true) } }, chevron("right")),
      ),
      h("div", { cls: "at-mono at-side-total", text: fmtNum(ctx.totalNotes) }),
      h("div", { cls: "at-side-note", text: "Markdown notes in the vault now" }),
    ),
    ...(ctx.vault ? [vaultSection(ctx.vault)] : []),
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
  if (legendEl) panel.appendChild(h("section", { cls: "at-side-sec" }, h("div", { cls: "at-side-title", text: "Legend" }), legendEl));
}

/** Notes changed on a day, for the date picker: live files plus estimated entries; a batch counts its files. */
export function notesOn(ctx: ViewContext, day: string): number {
  const st = dayStats(ctx.index.units(day));
  return st.files + st.estFiles;
}
