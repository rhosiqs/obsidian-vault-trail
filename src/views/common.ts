import { dateOnly, isDayKey, weekday, WEEKDAYS } from "../dates";
import { cardTopics, dayTopicParts, EVENT_GROUPS, eventGroups, topicLabel, type Card } from "../model";
import type { TopicSource } from "../types";
import { drawScale, h, icon, nameFor } from "../ui/dom";
import { I } from "../ui/icons";
import { EMPTY_FILTERS, type Filters, type ViewContext } from "./context";

export interface SegItem {
  key: string;
  label: string;
  /** Show this icon alone; the label becomes the button's name, which Obsidian shows as its tooltip. */
  icon?: string;
}

/** Segmented control. Every item keeps the width of its bold label, so nothing moves when another is picked. */
export function segmented(label: string, items: SegItem[], selected: string, onPick: (key: string) => void): HTMLElement {
  const group = h(
    "div",
    { cls: "at-seg", attr: { role: "group" } },
    ...items.map((it) =>
      h(
        "button",
        {
          cls: "at-seg-item",
          attr: { type: "button", "data-key": it.key, "data-t": it.icon ? null : it.label, "aria-pressed": String(it.key === selected), "aria-label": it.icon ? it.label : null },
          on: { click: () => it.key !== selected && onPick(it.key) },
        },
        it.icon ? icon(it.icon) : it.label,
      ),
    ),
  );
  return nameFor(group, label);
}

export function sourceSwitch(ctx: ViewContext): HTMLElement {
  return segmented("Topics from", [{ key: "tags", label: "Tags" }, { key: "folders", label: "Folders" }], ctx.source, (k) => ctx.setSource(k as TopicSource));
}

export function iconButton(label: string, ic: string, onClick: (b: HTMLButtonElement) => void, attr: Record<string, string | boolean> = {}): HTMLButtonElement {
  const b = h("button", { cls: "at-icon-btn", attr: { type: "button", "aria-label": label, ...attr } }, icon(ic));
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
  const chip = (name: string, off: Partial<Filters>, tag = ""): HTMLElement =>
    h("button", { cls: ["at-chip", !!tag && `is-tag is-c${ctx.tagColor(tag)}`], attr: { type: "button", "aria-label": `Remove filter ${name}` }, on: { click: () => ctx.setFilters(off) } }, tag ? tag.slice(1) : name, icon(I.close, 16));
  const chips = [
    ...f.tags.map((t) => chip(topicLabel(t, "tags"), { tags: toggled(f.tags, t) }, t)),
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

/** Where a file is now, unless it was deleted or its name is hidden, and whether it has left the vault. */
function whereNow(ctx: ViewContext, f: { path: string | null; t: number; deleted: boolean }): { now: string | null; gone: boolean } {
  const now = f.path !== null && !f.deleted ? (ctx.currentPath?.(f.path, f.t) ?? f.path) : null;
  return { now, gone: now !== null && !ctx.pathExists(now) };
}

/** What pressing a card does: open its note or its batch. Null when there is nothing to open. */
export function cardOpener(ctx: ViewContext, c: Card): ((newTab: boolean) => void) | null {
  if (c.kind === "batch") return () => ctx.openBatch(c);
  const { now, gone } = whereNow(ctx, { path: c.path, t: c.t, deleted: c.kind === "deleted" });
  return now === null || gone ? null : (newTab) => ctx.openPath(now, newTab);
}

/**
 * A row about one file. Pressing it opens the file where it is now, with Ctrl or Cmd in a new
 * tab. A deleted file, a hidden name and a file that has left the vault open nothing.
 */
export function fileRow(ctx: ViewContext, cls: string, f: RowFile, build: (name: HTMLElement) => (Node | null)[]): HTMLLIElement {
  const { now, gone } = whereNow(ctx, f);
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

// ---------- tags ----------

/** A tag as a capsule in the colour of its main tag. A nested one that is too long breaks after a slash; `short` leaves out all but its end. */
export function tagPill(ctx: Pick<ViewContext, "tagColor">, tag: string, short = false): HTMLElement {
  const parts = tag.replace(/^#/, "").split("/");
  const shown = short && parts.length > 1 ? ["…", parts[parts.length - 1]] : parts;
  return h("span", { cls: `at-pill is-c${ctx.tagColor(tag)}` }, ...shown.flatMap((p, i) => (i < shown.length - 1 ? [`${p}/`, h("wbr")] : [p])));
}

/** Capsules with a space between them, so they wrap, and are copied, as words are. */
export function tagPills(ctx: ViewContext, tags: string[]): (Node | string)[] {
  return tags.flatMap((t, i) => [...(i ? [" "] : []), tagPill(ctx, t)]);
}

/** A topic in a list: a tag as its capsule, and a folder, or "No tag", as plain words. */
export function topicEl(ctx: ViewContext, key: string, source: TopicSource): HTMLElement {
  return source === "tags" && key ? tagPill(ctx, key) : h("span", { cls: source === "tags" ? "at-untagged" : "", text: topicLabel(key, source) });
}

/** What a day was mostly about. */
export function dayTopicEls(ctx: ViewContext, cards: Card[]): (Node | string)[] {
  return dayTopicParts(cards, ctx.source, ctx.nested).map((p) => (typeof p === "string" ? p : ctx.source === "tags" ? tagPill(ctx, p.topic) : p.topic));
}

/** Tags or folder of a card, a few of them, and then facts about it. */
export function topicsAnd(ctx: ViewContext, c: Card, facts: string[] = [], most = 3): (Node | string)[] {
  const rest = facts.filter(Boolean);
  if (ctx.source === "folders" || !c.tags.length) return [[topicLabel(ctx.source === "folders" ? c.folder : "", ctx.source), ...rest].join(", ")];
  const more = c.tags.length - most;
  const text = [...(more > 0 ? [`and ${more} more`] : []), ...rest].join(", ");
  return [...tagPills(ctx, c.tags.slice(0, most)), text && ` ${text}`];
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

/**
 * Marks a row that stays in view below the floating bar while it does so. The row then also
 * covers the space up to the bar, where the rest of the page would show as it passes.
 */
export function pinned(scroll: HTMLElement, root: HTMLElement, row: HTMLElement): void {
  const check = (): void => {
    const top = (row.getBoundingClientRect().top - scroll.getBoundingClientRect().top) / drawScale(root);
    row.classList.toggle("is-pinned", scroll.scrollTop > 0 && top <= parseFloat(getComputedStyle(row).top) + 0.5);
  };
  scroll.addEventListener("scroll", check, { passive: true });
}

/** A day as text, with the weekday in a softer colour than the date. */
export function dateEl(day: string): (Node | string)[] {
  return [h("span", { cls: "at-wd", text: WEEKDAYS[weekday(day)] }), ` ${dateOnly(day)}`];
}

export interface Tip {
  show(el: HTMLElement, ...content: (Node | null)[]): void;
  hide(): void;
}

/** A tooltip drawn in the view itself, where the scroll area can't cut it off. */
export function tooltip(root: HTMLElement, scroll: HTMLElement): Tip {
  const tip = h("div", { cls: "at-tip", attr: { role: "tooltip" } });
  tip.hidden = true;
  root.appendChild(tip);
  const hide = (): void => {
    tip.hidden = true;
  };
  scroll.addEventListener("scroll", hide, { passive: true });
  return {
    hide,
    show(el, ...content) {
      tip.replaceChildren(...content.filter((n) => n !== null));
      tip.hidden = false;
      // screen rectangles are zoomed; positions inside the view are not
      const k = drawScale(root);
      const box = root.getBoundingClientRect();
      const c = el.getBoundingClientRect();
      const x = (c.left + c.width / 2 - box.left) / k - tip.offsetWidth / 2;
      const below = (c.bottom - box.top) / k + 8;
      const fits = below + tip.offsetHeight + 8 <= box.height / k;
      tip.style.left = `${Math.round(Math.max(8, Math.min(box.width / k - tip.offsetWidth - 8, x)))}px`;
      tip.style.top = `${Math.round(fits ? below : Math.max(8, (c.top - box.top) / k - tip.offsetHeight - 8))}px`;
    },
  };
}

/** A message in place of content, with what to do next. */
export function emptyState(ic: string, title: string, text: string, ...actions: (HTMLElement | null)[]): HTMLElement {
  const acts = actions.filter((a) => a !== null);
  return h("div", { cls: "at-empty", attr: { role: "status" } }, icon(ic, 28), h("h2", { text: title }), h("p", { text }), acts.length ? h("div", { cls: "at-actions" }, ...acts) : null);
}

/** A saved day, or `fallback` when it is not a real one. */
export function dayOr(v: unknown, fallback: string): string {
  return typeof v === "string" && isDayKey(v) ? v : fallback;
}
