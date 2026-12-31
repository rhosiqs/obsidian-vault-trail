import { isDayKey } from "../dates";
import { cardTopics, EVENT_GROUPS, eventGroups, topicLabel, type Card } from "../model";
import type { TopicSource } from "../types";
import { h, icon } from "../ui/dom";
import { I } from "../ui/icons";
import { EMPTY_FILTERS, type Filters, type ViewContext } from "./context";

export interface SegItem {
  key: string;
  label: string;
  /** Show this icon alone; the label becomes the button's name and tooltip. */
  icon?: string;
}

/** Segmented control. Every item keeps the width of its bold label, so nothing moves when another is picked. */
export function segmented(label: string, items: SegItem[], selected: string, onPick: (key: string) => void): HTMLElement {
  return h(
    "div",
    { cls: "at-seg", attr: { role: "group", "aria-label": label } },
    ...items.map((it) =>
      h(
        "button",
        {
          cls: "at-seg-item",
          attr: { type: "button", "data-key": it.key, "data-t": it.icon ? null : it.label, "aria-pressed": String(it.key === selected), "aria-label": it.icon ? it.label : null, title: it.icon ? it.label : null },
          on: { click: () => it.key !== selected && onPick(it.key) },
        },
        it.icon ? icon(it.icon) : it.label,
      ),
    ),
  );
}

export function sourceSwitch(ctx: ViewContext): HTMLElement {
  return segmented("Topics from", [{ key: "tags", label: "Tags" }, { key: "folders", label: "Folders" }], ctx.source, (k) => ctx.setSource(k as TopicSource));
}

export function iconButton(label: string, ic: string, onClick: (b: HTMLButtonElement) => void, attr: Record<string, string | boolean> = {}): HTMLButtonElement {
  const b = h("button", { cls: "at-icon-btn", attr: { type: "button", "aria-label": label, title: label, ...attr } }, icon(ic));
  b.addEventListener("click", () => onClick(b));
  return b;
}

// ---------- filters ----------

export function filterCount(f: Filters): number {
  return f.tags.length + f.folders.length + f.types.length + (f.hideEst ? 1 : 0);
}

export function filtersActive(f: Filters): boolean {
  return !!f.q.trim() || filterCount(f) > 0;
}

export function clearFilters(ctx: ViewContext): void {
  ctx.set({ filters: { ...EMPTY_FILTERS }, searchOpen: false });
}

export function toggled<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export function cardMatches(c: Card, f: Filters, nested = false): boolean {
  const q = f.q.trim().toLowerCase();
  if (q) {
    const paths = c.units.flatMap((u) => (u.type === "batch" ? u.recs.map((r) => r.path) : [u.rec.path]));
    if (![c.path, ...paths].some((p) => p?.toLowerCase().includes(q))) return false;
  }
  const hit = (picked: string[], source: TopicSource): boolean => !picked.length || cardTopics(c, source, nested).some((k) => picked.includes(k));
  if (!hit(f.tags, "tags") || !hit(f.folders, "folders")) return false;
  if (f.types.length && !eventGroups(c).some((g) => f.types.includes(g))) return false;
  return !(f.hideEst && c.est);
}

/** The filters in use, each removable, with Clear all. */
export function filterChips(ctx: ViewContext): HTMLElement | null {
  const f = ctx.state.filters;
  const chip = (name: string, off: Partial<Filters>): HTMLElement =>
    h("button", { cls: "at-chip", attr: { type: "button", "aria-label": `Remove filter ${name}` }, on: { click: () => ctx.setFilters(off) } }, name, icon(I.close, 16));
  const chips = [
    ...f.tags.map((t) => chip(topicLabel(t, "tags"), { tags: toggled(f.tags, t) })),
    ...f.folders.map((x) => chip(topicLabel(x, "folders"), { folders: toggled(f.folders, x) })),
    ...f.types.map((x) => chip(EVENT_GROUPS.find((g) => g.key === x)?.label ?? x, { types: toggled(f.types, x) })),
    ...(f.hideEst ? [chip("Estimated hidden", { hideEst: false })] : []),
  ];
  if (!chips.length) return null;
  return h("div", { cls: "at-chips" }, ...chips, h("button", { cls: "at-text-btn", attr: { type: "button" }, text: "Clear all", on: { click: () => clearFilters(ctx) } }));
}

// ---------- rows ----------

export interface RowFile {
  title: string;
  path: string | null;
  /** When the path was recorded; the file may have been renamed or moved since. */
  t: number;
  deleted: boolean;
  isNew?: boolean;
  /** What pressing the row does, when it is not opening the file. */
  onOpen?: () => void;
}

/**
 * A row about one file. Pressing it opens the file where it is now, with Ctrl or Cmd in a new
 * tab. A deleted file, a hidden name and a file that has left the vault open nothing.
 */
export function fileRow(ctx: ViewContext, cls: string, f: RowFile, build: (name: HTMLElement) => (Node | null)[]): HTMLLIElement {
  const now = f.path !== null && !f.deleted ? (ctx.currentPath?.(f.path, f.t) ?? f.path) : null;
  const gone = now !== null && !ctx.pathExists(now);
  const open = f.onOpen ? f.onOpen : now !== null && !gone ? (newTab: boolean): void => ctx.openPath(now, newTab) : null;
  const text = h("span", {
    cls: ["at-title", !!open && "is-link"],
    attr: open ? { role: f.onOpen ? "button" : "link", tabindex: "0", title: now !== null && now !== f.path ? `Now ${now}` : null } : {},
    text: f.title,
  });
  const name = h("p", { cls: "at-name" }, text, f.isNew ? h("span", { cls: "at-tag", text: "New" }) : null, gone ? h("span", { cls: "at-tag is-plain", text: "Not in vault" }) : null);
  const li = h("li", { cls: [cls, !!open && "is-open", (f.deleted || gone) && "is-gone", f.path === null && !f.onOpen && "is-hidden"] }, ...build(name));
  if (open) {
    li.addEventListener("click", (ev) => {
      if (!(ev.target as HTMLElement).closest("button")) open(ev.ctrlKey || ev.metaKey);
    });
    text.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" && !(f.onOpen && ev.key === " ")) return;
      ev.preventDefault();
      open(ev.shiftKey || ev.ctrlKey || ev.metaKey);
    });
  }
  return li;
}

/** Tags or folder of a card, a few of them. */
export function topicText(ctx: ViewContext, c: Card, most = 3): string {
  if (ctx.source === "folders") return topicLabel(c.folder, "folders");
  if (!c.tags.length) return topicLabel("", "tags");
  const more = c.tags.length - most;
  return c.tags.slice(0, most).join(" ") + (more > 0 ? ` and ${more} more` : "");
}

/** ↑ and ↓ move between the rows of a list. */
export function rowKeys(container: HTMLElement, selector: string): void {
  container.addEventListener("keydown", (ev) => {
    if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
    const items = [...container.querySelectorAll<HTMLElement>(selector)];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    ev.preventDefault();
    const next = items[Math.max(0, Math.min(items.length - 1, i + (ev.key === "ArrowDown" ? 1 : -1)))];
    next.focus({ preventScroll: true });
    next.scrollIntoView?.({ block: "nearest" });
  });
}

// ---------- page parts ----------

/** A message in place of content, with what to do next. */
export function emptyState(ic: string, title: string, text: string, ...actions: (HTMLElement | null)[]): HTMLElement {
  const acts = actions.filter((a) => a !== null);
  return h("div", { cls: "at-empty", attr: { role: "status" } }, icon(ic, 28), h("h2", { text: title }), h("p", { text }), acts.length ? h("div", { cls: "at-actions" }, ...acts) : null);
}

/** A saved day, or `fallback` when it is not a real one. */
export function dayOr(v: unknown, fallback: string): string {
  return typeof v === "string" && isDayKey(v) ? v : fallback;
}
