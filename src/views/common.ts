import { fmtNum } from "../dates";
import { cardLanes, tagInLane, tagLabel, type Card } from "../model";
import { h, icon, s } from "../ui/dom";
import { I } from "../ui/icons";
import { diffEl } from "../ui/diff";
import { markSvg } from "../ui/marks";
import { menuButton, openChecklist } from "../ui/menu";
import type { Filters, Mode, ViewContext } from "./context";
import { ZOOM_MAX, ZOOM_MIN } from "../types";
import { TYPE_LABELS } from "./context";

export interface SegItem {
  key: string;
  label: string;
  icon?: string;
  /** Show only the icon; the label becomes the button's name and tooltip. */
  iconOnly?: boolean;
  /** Pressing it again while selected calls onPick again. */
  repick?: boolean;
}

/** Segmented control: the selected item is a text-coloured ground with an ink label. */
export function segmented(label: string, items: SegItem[], selected: string, onPick: (key: string) => void, role: "nav" | "group" = "group"): HTMLElement {
  const wrap = h(role === "nav" ? "nav" : "div", { cls: "at-seg", attr: { "aria-label": label, role: role === "group" ? "group" : null } });
  for (const it of items) {
    const on = it.key === selected;
    const b = h(
      "button",
      {
        cls: ["at-seg-item", on && "is-on", it.iconOnly && "is-icon"],
        attr: { type: "button", "data-key": it.key, "aria-pressed": role === "group" ? String(on) : null, "aria-current": role === "nav" && on ? "page" : null, "aria-label": it.iconOnly ? it.label : null, title: it.iconOnly ? it.label : null },
      },
      it.icon ? icon(it.icon) : null,
      it.iconOnly ? null : it.label,
    );
    b.addEventListener("click", () => {
      if (!on || it.repick) onPick(it.key);
    });
    wrap.appendChild(b);
  }
  return wrap;
}

export function viewSwitch(ctx: ViewContext): HTMLElement {
  const cur: Mode = ctx.state.mode === "detail" ? ctx.state.back : ctx.state.mode;
  return segmented(
    "View",
    [
      { key: "timeline", label: "Timeline", icon: I.timeline, iconOnly: ctx.narrow },
      { key: "day", label: ctx.narrow ? "Day view" : "Day", icon: I.day, iconOnly: ctx.narrow },
      { key: "heatmap", label: "Heatmap", icon: I.heatmap, iconOnly: ctx.narrow },
    ],
    cur,
    (k) => ctx.set({ mode: k as Mode, back: k as Exclude<Mode, "detail"> }),
    "nav",
  );
}

export function sourceSwitch(ctx: ViewContext): HTMLElement {
  return segmented("Lane source", [{ key: "tags", label: "Tags" }, { key: "folders", label: "Folders" }], ctx.source, (k) => ctx.setSource(k as "tags" | "folders"));
}

export function settingsButton(ctx: ViewContext): HTMLElement {
  return h("button", { cls: "at-icon-btn", attr: { type: "button", "aria-label": "Plugin settings", title: "Plugin settings" }, on: { click: () => ctx.openSettings() } }, icon(I.gear));
}

/** Number of active filters, shown as a badge on the sidebar's filter button. The search query is not counted. */
export function filterCount(f: Filters): number {
  return f.tags.length + f.folders.length + f.types.length + (f.hideEst ? 1 : 0);
}

/**
 * Sidebar toolbar: one row of icon buttons so the content keeps most of the height. The search
 * field and a sheet with the filter menus, lane source and legend open from that row.
 */
export function sidebarToolbar(
  ctx: ViewContext,
  o: { search?: HTMLElement; sheet: (HTMLElement | null)[]; sheetLabel: string; sheetIcon: string; count?: number; end: HTMLElement[]; rows?: HTMLElement[] },
): HTMLElement {
  const st = ctx.state;
  const searchShown = !!o.search && (!!st.searchOpen || !!st.filters.q.trim());
  const sheetShown = !!st.filtersOpen;
  const container = ctx.host.parentElement;
  const row = h("div", { cls: "at-tool-row" }, viewSwitch(ctx), h("span", { cls: "at-grow" }));
  if (o.search) {
    const b = h(
      "button",
      { cls: ["at-icon-btn", searchShown && "is-on"], attr: { type: "button", "aria-label": "Search file names", title: "Search file names", "aria-pressed": String(searchShown) } },
      icon(I.search),
    );
    b.addEventListener("click", () => {
      if (searchShown) ctx.set({ searchOpen: false, filters: { ...st.filters, q: "" } });
      else {
        ctx.set({ searchOpen: true });
        (container ?? document).querySelector<HTMLInputElement>(".at-search-input")?.focus();
      }
    });
    row.appendChild(b);
  }
  const n = o.count ?? 0;
  const sheetBtn = h(
    "button",
    {
      cls: ["at-icon-btn at-sheet-btn", sheetShown && "is-on"],
      attr: { type: "button", "aria-label": n ? `${o.sheetLabel}, ${n} active` : o.sheetLabel, title: o.sheetLabel, "aria-expanded": String(sheetShown) },
      on: { click: () => ctx.set({ filtersOpen: !sheetShown }) },
    },
    icon(o.sheetIcon),
    n ? h("span", { cls: "at-badge at-mono", text: String(n) }) : null,
  );
  row.append(sheetBtn, h("span", { cls: "at-tool-div", attr: { "aria-hidden": "true" } }), ...o.end, settingsButton(ctx));
  return h(
    "div",
    { cls: "at-toolbar is-narrow is-compact" },
    row,
    ...(o.rows ?? []),
    searchShown && o.search ? h("div", { cls: "at-tool-search" }, o.search) : null,
    sheetShown ? h("div", { cls: "at-sheet" }, ...o.sheet) : null,
  );
}

/** − 100% + : zooms the view; the percentage resets to 100%. */
export function zoomControl(ctx: ViewContext): HTMLElement {
  const z = ctx.zoom;
  const pct = `${Math.round(z * 100)}%`;
  return h(
    "div",
    { cls: "at-zoom", attr: { role: "group", "aria-label": "Zoom" } },
    h("button", { cls: "at-zoom-btn", attr: { type: "button", "aria-label": "Zoom out", title: "Zoom out (Ctrl + wheel)", disabled: z <= ZOOM_MIN }, on: { click: () => ctx.setZoom(z - 0.1) } }, icon(I.minus, 12)),
    h("button", { cls: "at-zoom-pct at-mono", attr: { type: "button", "aria-label": `Zoom ${pct}, reset to 100%`, title: "Reset to 100%" }, text: pct, on: { click: () => ctx.setZoom(1) } }),
    h("button", { cls: "at-zoom-btn", attr: { type: "button", "aria-label": "Zoom in", title: "Zoom in (Ctrl + wheel)", disabled: z >= ZOOM_MAX }, on: { click: () => ctx.setZoom(z + 0.1) } }, icon(I.plus, 12)),
  );
}

/** Zoom control with its label, as one row of the sidebar sheet. */
export function zoomRow(ctx: ViewContext): HTMLElement {
  return h("div", { cls: "at-tool-row" }, h("span", { cls: "at-faint", text: "Zoom" }), zoomControl(ctx));
}

/** Lane source switch with its label, as one row. */
export function lanesRow(ctx: ViewContext): HTMLElement {
  return h("div", { cls: "at-tool-row" }, h("span", { cls: "at-faint", text: "Lanes" }), sourceSwitch(ctx));
}

/** The legend with a small heading, for the sidebar sheet. */
export function sheetLegend(lg: HTMLElement): HTMLElement {
  lg.classList.add("is-sheet");
  return h("div", { cls: "at-sheet-legend" }, h("div", { cls: "at-sheet-head", text: "Legend" }), lg);
}

export function textButton(label: string, ic: string | null, onClick: (b: HTMLButtonElement) => void, iconOnly = false): HTMLButtonElement {
  const b: HTMLButtonElement = h(
    "button",
    { cls: iconOnly ? "at-icon-btn" : "at-btn", attr: { type: "button", "aria-label": iconOnly ? label : null, title: iconOnly ? label : null } },
    ic ? icon(ic) : null,
    iconOnly ? null : label,
  );
  b.addEventListener("click", () => onClick(b));
  return b;
}

export function filtersActive(f: Filters): boolean {
  return !!(f.q.trim() || f.tags.length || f.folders.length || f.types.length || f.hideEst);
}

function batchPaths(c: Card): string[] {
  const out: string[] = [];
  for (const u of c.units) if (u.type === "batch") for (const r of u.recs) if (r.path) out.push(r.path);
  return out;
}

function batchTags(c: Card): string[] {
  const out = new Set<string>();
  for (const u of c.units) if (u.type === "batch") for (const r of u.recs) for (const t of r.tags) out.add(t);
  return [...out];
}

function batchFolders(c: Card): string[] {
  const out = new Set<string>();
  for (const u of c.units) if (u.type === "batch") for (const r of u.recs) out.add(r.folder);
  return [...out];
}

export function cardMatches(c: Card, f: Filters, nested = false): boolean {
  const q = f.q.trim().toLowerCase();
  const isBatch = c.kind === "batch";
  if (q) {
    const names = isBatch ? batchPaths(c) : c.path ? [c.path] : [];
    if (!c.title.toLowerCase().includes(q) && !names.some((p) => p.toLowerCase().includes(q))) return false;
  }
  if (f.tags.length) {
    const tags = isBatch ? batchTags(c) : c.tags;
    const noTag = f.tags.includes("") && (isBatch ? c.units.some((u) => u.type === "batch" && u.recs.some((r) => !r.tags.length)) : !c.tags.length);
    if (!noTag && !tags.some((t) => f.tags.some((k) => k !== "" && tagInLane(t, k, nested)))) return false;
  }
  if (f.folders.length) {
    const folders = isBatch ? batchFolders(c) : [c.folder];
    if (!folders.some((x) => f.folders.includes(x))) return false;
  }
  if (f.types.length && !f.types.includes(c.kind)) return false;
  if (f.hideEst && c.est) return false;
  return true;
}

export function folderName(f: string): string {
  return f === "" ? "Vault root" : f;
}

function toggle(list: string[], v: string): string[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

function countLabel(label: string, n: number): string {
  return n ? `${label} · ${n}` : label;
}

/** Search field plus the Tags, Folders and Events filter menus. */
export function filterControls(ctx: ViewContext): { search: HTMLElement; menus: HTMLElement[] } {
  const f = ctx.state.filters;
  const input = h("input", { cls: "at-search-input", attr: { type: "search", "aria-label": "Search file names", placeholder: "Search file names", value: f.q } });
  input.value = f.q;
  let t: number | undefined;
  input.addEventListener("input", () => {
    window.clearTimeout(t);
    t = window.setTimeout(() => ctx.setFilters({ q: input.value }), 200);
  });
  input.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && input.value) {
      ev.stopPropagation();
      input.value = "";
      ctx.setFilters({ q: "" });
    }
  });
  const search = h("label", { cls: "at-search" }, icon(I.search, 13), input);

  const laneColor = (key: string, mode: "tags" | "folders"): string | undefined => {
    if (ctx.source !== mode) return "var(--text-faint)";
    return ctx.lanes.find((l) => l.key === key)?.color ?? "var(--text-faint)";
  };

  const tagsBtn = menuButton(countLabel("Tags", f.tags.length), (b) =>
    openChecklist(ctx.host, b, {
      title: "Show tags",
      findLabel: "Find a tag",
      items: () => {
        const cur = ctx.state.filters.tags;
        const keys = [...ctx.index.allTags.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
        return keys.map(([k, n]) => ({ key: k, label: tagLabel(k), count: n, checked: cur.includes(k), color: laneColor(k, "tags") }));
      },
      onToggle: (k) => ctx.setFilters({ tags: toggle(ctx.state.filters.tags, k) }),
      onAll: () => ctx.setFilters({ tags: [...ctx.index.allTags.keys()] }),
      onClear: () => ctx.setFilters({ tags: [] }),
    }),
  );
  const foldersBtn = menuButton(countLabel("Folders", f.folders.length), (b) =>
    openChecklist(ctx.host, b, {
      title: "Show folders",
      findLabel: "Find a folder",
      items: () => {
        const cur = ctx.state.filters.folders;
        const keys = [...ctx.index.allFolders.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
        return keys.map(([k, n]) => ({ key: k, label: folderName(k), count: n, checked: cur.includes(k), color: laneColor(k, "folders") }));
      },
      onToggle: (k) => ctx.setFilters({ folders: toggle(ctx.state.filters.folders, k) }),
      onAll: () => ctx.setFilters({ folders: [...ctx.index.allFolders.keys()] }),
      onClear: () => ctx.setFilters({ folders: [] }),
    }),
  );
  const typeCounts = (): Map<string, number> => {
    const m = new Map<string, number>();
    let est = 0;
    for (const d of ctx.index.days) {
      for (const c of ctx.index.cards(d)) {
        m.set(c.kind, (m.get(c.kind) ?? 0) + 1);
        if (c.est) est++;
      }
    }
    m.set("est", est);
    return m;
  };
  const eventsBtn = menuButton(countLabel("Events", f.types.length + (f.hideEst ? 1 : 0)), (b) =>
    openChecklist(ctx.host, b, {
      title: "Show events",
      items: () => {
        const cur = ctx.state.filters.types;
        const counts = typeCounts();
        return Object.entries(TYPE_LABELS).map(([k, label]) => ({
          key: k,
          label,
          count: counts.get(k) ?? 0,
          checked: cur.includes(k),
          mark: () => markSvg(k === "batch" ? "moved" : (k as "created"), "var(--text-muted)", 12),
        }));
      },
      onToggle: (k) => ctx.setFilters({ types: toggle(ctx.state.filters.types, k) }),
      extra: () => [{ key: "est", label: "Hide estimated entries", count: typeCounts().get("est") ?? 0, checked: ctx.state.filters.hideEst }],
      onExtra: () => ctx.setFilters({ hideEst: !ctx.state.filters.hideEst }),
      onAll: () => ctx.setFilters({ types: Object.keys(TYPE_LABELS) }),
      onClear: () => ctx.setFilters({ types: [], hideEst: false }),
    }),
  );
  return { search, menus: [tagsBtn, foldersBtn, eventsBtn] };
}

/** Removable chips for active filters, with Clear all. */
export function filterChips(ctx: ViewContext): HTMLElement | null {
  const f = ctx.state.filters;
  const chips: { label: string; rm: () => void }[] = [];
  for (const t of f.tags) chips.push({ label: `Tag: ${tagLabel(t)}`, rm: () => ctx.setFilters({ tags: f.tags.filter((x) => x !== t) }) });
  for (const x of f.folders) chips.push({ label: `Folder: ${folderName(x)}`, rm: () => ctx.setFilters({ folders: f.folders.filter((y) => y !== x) }) });
  for (const x of f.types) chips.push({ label: `Events: ${x === "batch" ? "Batch" : TYPE_LABELS[x]}`, rm: () => ctx.setFilters({ types: f.types.filter((y) => y !== x) }) });
  if (f.hideEst) chips.push({ label: "Hiding estimated", rm: () => ctx.setFilters({ hideEst: false }) });
  if (!chips.length) return null;
  return h(
    "div",
    { cls: "at-chips" },
    ctx.narrow ? h("span", { cls: "at-faint", text: "Filters" }) : null,
    ...chips.map((c) =>
      h("span", { cls: "at-chip" }, c.label, h("button", { cls: "at-chip-x", attr: { type: "button", "aria-label": `Remove filter ${c.label}` }, on: { click: c.rm } }, icon(I.close, 10))),
    ),
    h("button", { cls: "at-link", attr: { type: "button" }, text: "Clear all", on: { click: () => ctx.setFilters({ q: "", tags: [], folders: [], types: [], hideEst: false }) } }),
  );
}

/** Lane header: mini bar chart and the lane's name. Clicking filters by that lane. */
export function laneHeaders(ctx: ViewContext, bars: number[][], laneW: number, barH: number, barTitle: string): HTMLElement {
  const wrap = h("div", { cls: "at-lane-heads", style: { width: ctx.lanes.length * laneW } });
  ctx.lanes.forEach((l, i) => {
    const on = ctx.source === "tags" ? ctx.state.filters.tags.includes(l.key) : ctx.state.filters.folders.includes(l.key);
    const chart = h("div", { cls: "at-bars", attr: { role: "img", "aria-label": `${l.label}, ${barTitle}` } });
    const b = bars[i] ?? [];
    const max = Math.max(1, ...b);
    b.forEach((v, j) => {
      chart.appendChild(h("div", { cls: "at-bar", style: { height: Math.max(2, Math.round((v / max) * barH)), background: l.color, opacity: j === b.length - 1 ? "1" : ".55" } }));
    });
    const head = h(
      "button",
      { cls: ["at-lane-head", on && "is-on"], attr: { type: "button", title: `${l.label} · click to filter by this lane`, "aria-pressed": String(on) }, style: { width: laneW } },
      chart,
      laneName(l.label, l.color),
    );
    head.addEventListener("click", () => {
      if (ctx.source === "tags") ctx.setFilters({ tags: toggle(ctx.state.filters.tags, l.key) });
      else ctx.setFilters({ folders: toggle(ctx.state.filters.folders, l.key) });
    });
    wrap.appendChild(head);
  });
  return wrap;
}

/** Lane name on one line, cut with an ellipsis; the full name is on hover. */
function laneName(label: string, color: string): HTMLElement {
  return h("span", { cls: "at-lane-name", text: label, style: { color } });
}

function caret(up: boolean): SVGSVGElement {
  return s("svg", { cls: "at-icon", attr: { width: 12, height: 12, viewBox: "0 0 16 16", "aria-hidden": "true" }, style: up ? { transform: "rotate(180deg)" } : {} }, s("path", { attr: { d: "M4 6l4 4 4-4" } }));
}

/**
 * The row above the lanes: bar charts and names, or, when collapsed, a thin strip with one
 * coloured dot per lane. The toggle at the right end is remembered per view.
 */
export function laneHeaderRow(ctx: ViewContext, o: { dateW: number; laneW: number; dateLabel: string; heads: () => HTMLElement; note: string }): HTMLElement {
  // the sidebar keeps its own setting, which starts collapsed
  const part = ctx.narrow ? "laneHeaderSide" : "laneHeader";
  const closed = ctx.collapsed[part][ctx.state.mode === "day" ? "day" : "timeline"];
  const toggle = h(
    "button",
    {
      cls: "at-head-toggle",
      attr: { type: "button", "aria-label": closed ? "Expand lane header" : "Collapse lane header", title: closed ? "Expand lane header" : "Collapse lane header", "aria-expanded": String(!closed) },
      on: { click: () => ctx.setCollapsed(part, !closed) },
    },
    caret(!closed),
    ctx.narrow ? null : closed ? "Lane header" : "Collapse",
  );
  const date = h("div", { cls: "at-lane-header-date", style: { width: o.dateW }, text: ctx.narrow ? "" : o.dateLabel });
  if (closed) {
    return h(
      "div",
      { cls: ["at-lane-header", "is-closed", ctx.narrow && "is-narrow"] },
      date,
      h(
        "div",
        { cls: "at-lane-dots", style: { width: ctx.lanes.length * o.laneW } },
        ...ctx.lanes.map((l) => h("span", { cls: "at-lane-dot-cell", attr: { title: l.label }, style: { width: o.laneW } }, h("span", { cls: "at-lane-dot", style: { background: l.color } }))),
      ),
      h("span", { cls: "at-grow" }),
      toggle,
    );
  }
  return h(
    "div",
    { cls: ["at-lane-header", ctx.narrow && "is-narrow"] },
    date,
    o.heads(),
    ctx.narrow ? null : h("div", { cls: "at-lane-header-note", text: o.note }),
    h("span", { cls: "at-grow" }),
    toggle,
  );
}

let labelSeq = 0;

/** The file card used in the timeline and day view. */
export function fileCard(ctx: ViewContext, c: Card, maxTags: number, timeLabel?: string): HTMLButtonElement {
  const isBatch = c.kind === "batch";
  const del = c.kind === "deleted";
  const clickable = isBatch || (!del && !!c.path);
  const iconKey = isBatch ? "batch" : c.kind;
  const lanes = cardLanes(c, ctx.lanes.map((l) => l.key), ctx.source);
  const tags = c.tags.slice(0, maxTags).map((t) => {
    const lane = ctx.source === "tags" ? ctx.lanes.find((l) => l.key === t) : undefined;
    return h("span", { cls: "at-tag-dot", attr: { title: t }, style: { background: lane?.color ?? "var(--text-faint)" } });
  });
  const more = c.tags.length - maxTags;
  // summary line: time (Day view), word counts, then the rest of the summary
  const sumParts: (string | Node)[] = [];
  const sep = (): void => {
    if (sumParts.length) sumParts.push(" · ");
  };
  if (timeLabel) sumParts.push(timeLabel);
  if (c.diff) {
    sep();
    sumParts.push(diffEl(c.diff));
  }
  if (c.summary) {
    sep();
    sumParts.push(c.summary);
  }
  const diffText = c.diff ? (c.diff.exact ? `${c.diff.add} words added, ${c.diff.del} removed` : `net change ${c.diff.add - c.diff.del} words`) : "";
  const summary = [diffText, c.summary].filter(Boolean).join(" · ");
  // a file renamed or moved later opens at its new path; one no longer in the vault is struck through
  const now = !isBatch && !del && c.path ? (ctx.currentPath?.(c.path, c.t) ?? c.path) : null;
  const gone = now !== null && !ctx.pathExists(now);
  const moved = now !== null && !gone && now !== c.path;
  const label =
    `${isBatch ? "Batch" : TYPE_LABELS[c.kind]}${c.est ? " (estimated)" : ""}: ${c.title}. ${summary}` +
    (lanes.length > 1 ? ` In ${lanes.length} lanes.` : "") +
    (gone ? " No longer in the vault." : moved ? ` Now at ${now}.` : "");
  // the name goes in a hidden label, not aria-label: Obsidian turns aria-label into a tooltip that covers the next card
  const labelId = `at-card-label-${++labelSeq}`;
  const btn = h(
    "button",
    {
      cls: ["at-card", isBatch && "is-batch", c.est && "is-est", del && "is-deleted", gone && "is-gone", !c.path && !isBatch && "is-private"],
      attr: { type: "button", "aria-labelledby": labelId, "aria-disabled": clickable && !gone ? null : "true", "data-card": c.id },
    },
    h("span", { cls: "at-sr-only", attr: { id: labelId }, text: label }),
    h(
      "span",
      { cls: "at-card-top" },
      icon(I[iconKey as keyof typeof I], 13, "at-icon at-card-icon"),
      h("span", { cls: "at-card-name at-ell", text: c.title }),
      isBatch ? h("span", { cls: "at-pill", text: `${fmtNum(c.count ?? 0)} files` }) : null,
      c.est ? h("span", { cls: "at-pill is-dashed", text: "Estimated" }) : null,
      del ? h("span", { cls: "at-pill", text: "File deleted" }) : null,
      gone ? h("span", { cls: "at-pill", text: "Not in vault" }) : null,
      h("span", { cls: "at-card-tags" }, ...tags, more > 0 ? h("span", { cls: "at-more", text: `+${more}` }) : null),
    ),
    h("span", { cls: "at-card-sum at-ell" }, ...sumParts),
  );
  btn.addEventListener("click", (ev) => {
    if (isBatch) ctx.openBatch(c);
    else if (clickable && !gone && c.path) ctx.openPath(now ?? c.path, ev.metaKey || ev.ctrlKey);
  });
  btn.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && ev.shiftKey && clickable && !gone && c.path && !isBatch) {
      ev.preventDefault();
      ctx.openPath(now ?? c.path, true);
    }
  });
  return btn;
}

/** ↑/↓ moves between cards; Esc leaves the list. */
export function cardKeys(container: HTMLElement, selector = ".at-card"): void {
  container.addEventListener("keydown", (ev) => {
    const target = ev.target as HTMLElement;
    if (target.tagName === "INPUT") return;
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      const items = [...container.querySelectorAll<HTMLElement>(selector)];
      if (!items.length) return;
      ev.preventDefault();
      const i = items.indexOf(document.activeElement as HTMLElement);
      const n = i < 0 ? 0 : Math.max(0, Math.min(items.length - 1, i + (ev.key === "ArrowDown" ? 1 : -1)));
      items[n].focus();
      items[n].scrollIntoView({ block: "nearest" });
    } else if (ev.key === "Escape" && container.contains(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
  });
}
