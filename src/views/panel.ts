import { fmtNum } from "../dates";
import { cardTopics, dayStats, EVENT_GROUPS, eventGroups, topicLabel, type Card, type EventGroup } from "../model";
import { h } from "../ui/dom";
import { I } from "../ui/icons";
import { formatSize } from "../vaultsize";
import { iconButton, sourceSwitch, toggled } from "./common";
import { EMPTY_FILTERS, PANEL_FROM, type Mode, type VaultSize, type ViewContext } from "./context";

/** Topics listed before "Show all". */
const TOPICS_SHOWN = 12;

export function hasPanel(mode: Mode, width: number): boolean {
  // a week and a month need the whole width for their seven columns
  return (mode === "timeline" || mode === "day" || mode === "detail") && width >= PANEL_FROM;
}

/** Vault size in GB (1 GB = 1,000,000,000 bytes), like Finder and most file managers. */
export function formatGB(bytes: number): string {
  const gb = bytes / 1e9;
  if (gb > 0 && gb < 0.01) return "<0.01 GB";
  return `${gb.toFixed(gb < 10 ? 2 : gb < 100 ? 1 : 0)} GB`;
}

/** Files changed on a day, for the calendar: live files plus estimated ones; a batch counts its files. */
export function filesOn(ctx: ViewContext, day: string): number {
  const st = dayStats(ctx.index.units(day));
  return st.files + st.estFiles;
}

function section(title: string, side: HTMLElement | null, ...body: (Node | null)[]): HTMLElement {
  return h("section", { attr: { "aria-label": title } }, h("header", {}, h("h3", { text: title }), side), ...body);
}

/** Topics of the cards shown, most of them first; pressing one filters the timeline by it. */
function topics(ctx: ViewContext, cards: Card[]): HTMLElement {
  const key = ctx.source;
  const n = new Map<string, number>();
  for (const c of cards) for (const k of cardTopics(c, key, ctx.nested)) n.set(k, (n.get(k) ?? 0) + 1);
  const picked = ctx.state.mode === "timeline" ? ctx.state.filters[key] : [];
  const pick = (k: string): void => {
    if (ctx.state.mode === "timeline") ctx.setFilters({ [key]: toggled(picked, k) });
    else ctx.set({ mode: "timeline", back: "timeline", filters: { ...EMPTY_FILTERS, [key]: [k] } });
  };
  // the order is that of the whole history, so rows stay where they are while filters change
  const all = [...ctx.index.topics(key, ctx.nested).keys()];
  const row = (k: string): HTMLElement =>
    h("li", {}, h("button", { cls: "at-topic", attr: { type: "button", "data-key": k, "aria-pressed": String(picked.includes(k)) }, on: { click: () => pick(k) } }, h("span", { text: topicLabel(k, key) }), h("b", { text: n.get(k) ? fmtNum(n.get(k) ?? 0) : "" })));
  const list = h("ul", {}, ...all.filter((k, i) => i < TOPICS_SHOWN || picked.includes(k)).map(row));
  const rest =
    all.length > TOPICS_SHOWN
      ? h("button", { cls: "at-text-btn", attr: { type: "button" }, text: `Show all ${fmtNum(all.length)}`, on: { click: () => { list.replaceChildren(...all.map(row)); rest?.remove(); } } })
      : null;
  return section("Topics", sourceSwitch(ctx), all.length ? list : h("p", { cls: "at-help", text: "None yet" }), rest);
}

function events(cards: Card[]): HTMLElement {
  const n: Record<EventGroup, number> = { created: 0, edited: 0, deleted: 0, moved: 0, batch: 0 };
  for (const c of cards) for (const g of eventGroups(c)) n[g]++;
  const max = Math.max(1, ...Object.values(n));
  return section(
    "Events",
    null,
    ...EVENT_GROUPS.map((g) => h("div", { cls: "at-count", attr: { "data-type": g.key } }, h("span", { text: g.label }), h("b", { text: fmtNum(n[g.key]) }), h("i", { attr: { "aria-hidden": "true" } }, h("i", { style: { width: `${(n[g.key] / max) * 100}%` } })))),
  );
}

/** Vault size as one bar split by kind of file, largest first. */
function size(v: VaultSize): HTMLElement {
  const total = Math.max(1, v.total);
  return section(
    "Vault size",
    h("b", { attr: { title: `${fmtNum(v.total)} bytes` }, text: formatGB(v.total) }),
    h("div", { cls: "at-shares", attr: { "aria-hidden": "true" } }, ...v.parts.filter((p) => p.bytes > 0).map((p) => h("i", { cls: `is-${p.key}`, style: { width: `${(p.bytes / total) * 100}%` } }))),
    ...v.parts.map((p) => h("div", { cls: "at-size", attr: { "data-kind": p.key, title: `${fmtNum(p.files)} ${p.files === 1 ? "file" : "files"}` } }, h("i", { cls: `is-${p.key}`, attr: { "aria-hidden": "true" } }), h("span", { text: p.label }), h("b", { text: formatSize(p.bytes) }))),
  );
}

/** The summary beside the timeline and Day view, or only the button that brings it back. */
export function renderPanel(ctx: ViewContext, cards: Card[]): HTMLElement {
  if (ctx.panelClosed) return h("aside", { cls: "at-rail", attr: { "aria-label": "Summary" } }, iconButton("Show summary", I.left, () => ctx.setPanelClosed(false)));
  return h(
    "aside",
    { cls: "at-side", attr: { "aria-label": "Summary" } },
    section("Total notes", iconButton("Hide summary", I.right, () => ctx.setPanelClosed(true)), h("p", { cls: "at-total", text: fmtNum(ctx.totalNotes) })),
    topics(ctx, cards),
    events(cards),
    ctx.vault ? size(ctx.vault) : null,
  );
}
