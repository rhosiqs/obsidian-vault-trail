import { EVENT_GROUPS, eventGroups, topicLabel, type EventGroup } from "../model";
import { openDatePicker } from "../ui/datepicker";
import { h, icon, nameFor } from "../ui/dom";
import { I } from "../ui/icons";
import { menuButton, openChecklist, opener, Popover, type CheckGroup } from "../ui/menu";
import { ZOOM_MAX, ZOOM_MIN, type TopicSource } from "../types";
import { calMove } from "./calendar";
import { filterCount, iconButton, segmented, sourceSwitch, toggled, topicEl } from "./common";
import { calSpan, NAMES_FROM, PANEL_FROM, TINY, type ViewContext } from "./context";
import { filesOn } from "./panel";

/** − 100% + : zooms the view; the percentage resets to 100%. */
export function zoomControl(ctx: ViewContext): HTMLElement {
  const z = ctx.zoom;
  const pct = `${Math.round(z * 100)}%`;
  const group = h(
    "div",
    { cls: "at-grp at-zoom", attr: { role: "group" } },
    iconButton("Zoom out", I.minus, () => ctx.setZoom(z - 0.1), { disabled: z <= ZOOM_MIN }),
    h("button", { cls: "at-zoom-pct", attr: { type: "button", "aria-label": `Zoom ${pct}, back to 100%` }, text: pct, on: { click: () => ctx.setZoom(1) } }),
    iconButton("Zoom in", I.plus, () => ctx.setZoom(z + 0.1), { disabled: z >= ZOOM_MAX }),
  );
  return nameFor(group, "Zoom");
}

/** A sun in the dark and a moon in the light. Null in the look that belongs to the installed theme. */
export function themeButton(ctx: ViewContext): HTMLElement | null {
  if (ctx.look !== "loam") return null;
  const to = ctx.dark ? "light" : "dark";
  return iconButton(`Switch to ${to}`, ctx.dark ? I.sun : I.moon, () => ctx.setTheme(to));
}

/** One line of a popover: what it is, and its control. */
function option(label: string, control: HTMLElement): HTMLElement {
  return h("div", { cls: "at-option" }, h("span", { text: label }), control);
}

/** The three filters as tick lists. They read the filters as they are now, not when the popover opened. */
export function filterGroups(ctx: ViewContext): Record<"tags" | "folders" | "events", CheckGroup> {
  const f = (): ViewContext["state"]["filters"] => ctx.live().state.filters;
  const topics = (source: TopicSource): CheckGroup => ({
    title: source === "tags" ? "Tags" : "Folders",
    items: () => [...ctx.live().index.topics(source, ctx.nested)].map(([key, count]) => ({ key, label: topicLabel(key, source), el: () => topicEl(ctx, key, source), count, checked: f()[source].includes(key) })),
    onToggle: (k) => ctx.setFilters({ [source]: toggled(f()[source], k) }),
    onClear: () => ctx.setFilters({ [source]: [] }),
  });
  const events: CheckGroup = {
    title: "Events",
    items: () => {
      const { index } = ctx.live();
      const n = new Map<string, number>();
      for (const d of index.days) {
        for (const c of index.cards(d)) {
          for (const g of eventGroups(c)) n.set(g, (n.get(g) ?? 0) + 1);
          if (c.est) n.set("est", (n.get("est") ?? 0) + 1);
        }
      }
      return [
        ...EVENT_GROUPS.map((g) => ({ key: g.key as string, label: g.label, count: n.get(g.key) ?? 0, checked: f().types.includes(g.key) })),
        ...(n.get("est") ? [{ key: "est", label: "Hide estimated", count: n.get("est"), checked: f().hideEst }] : []),
      ];
    },
    onToggle: (k) => (k === "est" ? ctx.setFilters({ hideEst: !f().hideEst }) : ctx.setFilters({ types: toggled(f().types, k as EventGroup) })),
    onClear: () => ctx.setFilters({ types: [], hideEst: false }),
  };
  return { tags: topics("tags"), folders: topics("folders"), events };
}

function searchField(ctx: ViewContext, inBar: boolean): HTMLElement {
  const q = ctx.state.filters.q;
  const input = h("input", { cls: "at-search-input", attr: { type: "search", "aria-label": "Search note names", placeholder: ctx.width < PANEL_FROM && !inBar ? "Search" : "Search note names", value: q, spellcheck: "false" } });
  input.value = q;
  let t: number | undefined;
  const search = (): void => {
    window.clearTimeout(t);
    t = window.setTimeout(() => ctx.setFilters({ q: input.value }), 200);
  };
  const leave = (): void => {
    window.clearTimeout(t);
    input.value = "";
    ctx.set({ filters: { ...ctx.live().state.filters, q: "" }, searchOpen: false });
  };
  // redrawing in the middle of a word typed with an input method (Zhuyin, Pinyin, Kana) would drop it
  input.addEventListener("input", (ev) => (ev as InputEvent).isComposing || search());
  input.addEventListener("compositionend", search);
  input.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || ev.isComposing || (!input.value && !inBar)) return;
    ev.stopPropagation();
    leave();
  });
  const label = inBar ? "Close search" : "Clear search";
  return h("div", { cls: ["at-search", inBar && "is-open"] }, icon(I.search), input, q || inBar ? h("button", { cls: "at-icon-btn", attr: { type: "button", "aria-label": label }, on: { click: leave } }, icon(I.close, 16)) : null);
}

function viewSwitch(ctx: ViewContext): HTMLElement {
  const icons = ctx.width < NAMES_FROM;
  const { mode, cal, dayAs } = ctx.state;
  const item = (key: string, label: string, ic: string): { key: string; label: string; icon?: string } => ({ key, label, icon: icons ? ic : undefined });
  return segmented("View", [item("timeline", "Timeline", I.timeline), item("calendar", "Calendar", I.columns), item("heatmap", "Heatmap", I.heatmap)], calSpan(mode) ? "calendar" : mode, (k) => {
    if (k === "calendar") ctx.set({ mode: cal === "day" ? dayAs : cal, back: "day" });
    else ctx.set({ mode: k as "timeline" | "heatmap", back: k as "timeline" | "heatmap" });
  });
}

/** Topics, zoom, light or dark, and settings in one popover, for a pane too narrow to show them in the bar. */
function openMore(ctx: ViewContext, root: HTMLElement, anchor: HTMLElement): void {
  const body = h("div", { cls: "at-menu" });
  const draw = (): void => {
    const now = ctx.live();
    const i = [...body.querySelectorAll("button")].indexOf(document.activeElement as HTMLButtonElement);
    const theme = themeButton(now);
    body.replaceChildren(
      option("Topics", sourceSwitch(now)),
      option("Zoom", zoomControl(now)),
      ...(theme ? [option(now.dark ? "Dark" : "Light", theme)] : []),
      h("button", { cls: "at-menu-item", attr: { type: "button" }, text: "Settings", on: { click: () => now.openSettings() } }),
    );
    if (i >= 0) body.querySelectorAll("button")[i]?.focus();
  };
  draw();
  body.addEventListener("click", draw);
  new Popover(root, anchor, body, { label: "View options", key: "more", width: 248 });
}

export function openJump(ctx: ViewContext, root: HTMLElement, anchor: HTMLElement): void {
  const inCal = calSpan(ctx.state.mode) !== null;
  openDatePicker(root, anchor, {
    title: "Jump to a day",
    key: "jump",
    value: inCal ? ctx.state.day : ctx.today,
    today: ctx.today,
    notes: (d) => filesOn(ctx, d),
    onPick: (d) => (inCal ? ctx.set({ day: d }) : jumpTo(ctx, d)),
  });
}

/** Scrolls the timeline to a day, drawing older days first when it is not there yet. */
export function jumpTo(ctx: ViewContext, d: string): void {
  const upTo = ctx.index.days.filter((x) => x >= d).length;
  ctx.set({ mode: "timeline", day: d, scrollTo: d, loadedDays: Math.max(ctx.state.loadedDays, upTo + 8) });
}

/** The floating bar at the top of every view. */
export function renderBar(ctx: ViewContext, root: HTMLElement): HTMLElement {
  const { mode, filters } = ctx.state;
  const slim = ctx.room === "slim";
  const onTimeline = mode === "timeline";
  const span = calSpan(mode);
  if (slim && onTimeline && (ctx.state.searchOpen || filters.q)) return h("header", { cls: "at-bar" }, searchField(ctx, true));

  const popButton = (label: string, ic: string, key: string, onOpen: (b: HTMLElement) => void): HTMLButtonElement =>
    opener(h("button", { cls: "at-icon-btn", attr: { type: "button", "aria-label": label, "data-pop": key, "aria-expanded": "false" } }, icon(ic)), onOpen);
  const groups = filterGroups(ctx);
  const filterMenu = (key: "tags" | "folders" | "events", n: number): HTMLElement => {
    const b = menuButton(groups[key].title, key, (a) => openChecklist(root, a, { label: groups[key].title, key, groups: [groups[key]] }));
    if (n) b.setAttribute("aria-label", `${groups[key].title}, ${n} picked`);
    return b;
  };
  const filterButton = (): HTMLElement => {
    const n = filterCount(filters);
    const b = popButton(n ? `Filters, ${n} picked` : "Filters", I.filter, "filters", (a) =>
      openChecklist(root, a, {
        label: "Filters",
        key: "filters",
        groups: [groups.tags, groups.folders, groups.events],
        // the summary panel has this switch from 900 px up, and the View options in a sidebar
        head: ctx.width < PANEL_FROM && !slim ? () => [option("Topics", sourceSwitch(ctx.live()))] : undefined,
      }),
    );
    return b;
  };
  const jump = popButton("Jump to a day", I.calendar, "jump", (a) => openJump(ctx, root, a));
  const step = (dir: 1 | -1): HTMLElement => {
    const to = calMove(ctx, dir);
    return iconButton(`${span ? span[0].toUpperCase() + span.slice(1) : ""} ${dir < 0 ? "before" : "after"}`, dir < 0 ? I.left : I.right, () => to && ctx.set({ day: to }), { disabled: !to });
  };

  return h(
    "header",
    { cls: "at-bar" },
    viewSwitch(ctx),
    mode === "heatmap"
      ? null
      : h("div", { cls: "at-grp" }, ctx.width < TINY ? null : iconButton("Back to today", I.today, () => (span ? ctx.set({ day: ctx.today }) : ctx.set({ scrollTo: ctx.today }))), jump),
    span ? h("div", { cls: "at-grp" }, step(-1), step(1)) : null,
    h("span", { cls: "at-grow" }),
    onTimeline && !slim ? searchField(ctx, false) : null,
    ...(onTimeline && ctx.room === "wide" ? [filterMenu("tags", filters.tags.length), filterMenu("folders", filters.folders.length), filterMenu("events", filters.types.length + (filters.hideEst ? 1 : 0))] : []),
    onTimeline && slim ? iconButton("Search note names", I.search, () => ctx.set({ searchOpen: true })) : null,
    onTimeline && ctx.room !== "wide" ? filterButton() : null,
    slim ? popButton("View options", I.more, "more", (a) => openMore(ctx, root, a)) : zoomControl(ctx),
    slim ? null : themeButton(ctx),
    slim ? null : iconButton("Settings", I.settings, () => ctx.openSettings()),
  );
}
