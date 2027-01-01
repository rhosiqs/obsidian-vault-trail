import { ItemView, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import { today } from "./dates";
import { METRICS, type Card } from "./model";
import type { PanelView } from "./types";
import { closePopovers, popoverIn } from "./ui/menu";
import { openJump, renderBar } from "./views/bar";
import { dayOr } from "./views/common";
import { renderMonth, renderWeek, calKeys } from "./views/calendar";
import { BREAKS, calSpan, EMPTY_FILTERS, nextState, roomFor, ROOMY, TINY, type Filters, type Mode, type UIState, type ViewContext } from "./views/context";
import { FIRST_FILES, renderDayDetail } from "./views/daydetail";
import { renderDayView } from "./views/dayview";
import { renderHeatmap } from "./views/heatmap";
import { hasPanel, renderPanel } from "./views/panel";
import { matchingDays, renderTimeline, scrollToDay } from "./views/timeline";
import type ActivityTimelinePlugin from "./main";

export const VIEW_TYPE = "vault-trail";
export const ICON = "vault-trail";

export function initialState(): UIState {
  return { mode: "timeline", day: today(), span: "y", metric: "total", filters: { ...EMPTY_FILTERS }, back: "timeline", dayAs: "day", cal: "day", loadedDays: 40, openBatches: {}, openDays: {} };
}

/** The parts of a saved view state that make sense; the rest keeps its value. */
export function savedState(st: unknown): Partial<UIState> {
  const s = (st && typeof st === "object" ? st : {}) as Record<string, unknown>;
  const one = <T extends string>(v: unknown, of: readonly T[]): T | undefined => of.find((x) => x === v);
  const patch: Partial<UIState> = {
    mode: one(s.mode, ["timeline", "day", "week", "month", "heatmap", "detail"] as const),
    back: one(s.back, ["timeline", "day", "week", "month", "heatmap"] as const),
    dayAs: one(s.dayAs, ["day", "detail"] as const),
    cal: one(s.cal, ["day", "week", "month"] as const),
    span: one(s.span, ["w", "m", "q", "y", "ytd", "custom"] as const),
    metric: one(s.metric, METRICS.map((m) => m.id)),
    day: dayOr(s.day, "") || undefined,
    rangeFrom: dayOr(s.rangeFrom, "") || undefined,
    rangeTo: dayOr(s.rangeTo, "") || undefined,
  };
  for (const k of Object.keys(patch) as (keyof UIState)[]) if (patch[k] === undefined) delete patch[k];
  return patch;
}

/** Draws one mode into a fresh root. Shared by the Obsidian view, the tests and the screenshots. */
export function renderInto(container: HTMLElement, given: ViewContext): { root: HTMLElement; scroll: HTMLElement } {
  const { mode } = given.state;
  const root = document.createElement("div");
  const ctx: ViewContext = { ...given, host: root };
  const panel = hasPanel(mode, ctx.width);
  root.className = `at-root at-${ctx.look} is-${ctx.room}`;
  if (ctx.theme !== "auto") root.classList.add(`is-${ctx.theme}`);
  root.classList.toggle("is-tiny", ctx.width < TINY);
  for (const from of ROOMY) root.classList.toggle(`from-${from}`, ctx.width >= from);
  if (panel) root.classList.add(ctx.panelClosed ? "has-rail" : "has-panel");
  // zoom scales the whole view; ctx.width is already the width after zoom
  if (ctx.zoom !== 1) root.style.setProperty("zoom", String(ctx.zoom));
  root.setAttribute("data-mode", mode);
  root.tabIndex = -1;

  const band = document.createElement("div");
  band.className = "at-band";
  const scroll = document.createElement("div");
  scroll.className = "at-scroll";
  scroll.tabIndex = -1;
  const page = document.createElement("div");
  page.className = "at-page";
  const main = document.createElement("main");
  main.className = "at-main";
  page.appendChild(main);
  scroll.appendChild(page);
  root.append(band, renderBar(ctx, root), scroll);
  container.replaceChildren(root);
  // the bar floats over the scroll area; this keeps its right edge on that of the page
  root.style.setProperty("--at-scrollbar", `${scroll.offsetWidth - scroll.clientWidth}px`);

  let cards: Card[] = [];
  if (mode === "timeline") {
    const days = matchingDays(ctx);
    if (panel) cards = days.flatMap((d) => d.cards);
    renderTimeline(ctx, main, scroll, days);
  } else if (mode === "heatmap") {
    renderHeatmap(ctx, root, main, scroll);
  } else {
    if (panel) cards = ctx.index.cards(ctx.state.day);
    if (mode === "day") renderDayView(ctx, root, main, scroll);
    else if (mode === "week") renderWeek(ctx, root, main, scroll);
    else if (mode === "month") renderMonth(ctx, root, main, scroll);
    else renderDayDetail(ctx, main);
    calKeys(ctx, root);
  }
  if (panel) page.appendChild(renderPanel(ctx, cards));
  return { root, scroll };
}

/** What the focus was on, so the same control can have it again after the view is redrawn. */
interface FocusMark {
  cls: string;
  name: string;
  at: number;
  caret: number | null;
}

const nameOf = (el: Element): string => (el as HTMLElement).dataset.key ?? (el as HTMLElement).dataset.day ?? el.getAttribute("aria-label") ?? el.textContent ?? "";

export function markFocus(root: HTMLElement): FocusMark | null {
  const el = document.activeElement as HTMLElement | null;
  if (!el || !root.contains(el) || !el.classList.length || el.closest(".at-pop")) return null;
  const cls = el.classList[0];
  return { cls, name: nameOf(el), at: [...root.getElementsByClassName(cls)].indexOf(el), caret: el instanceof HTMLInputElement ? el.selectionStart : null };
}

export function restoreFocus(root: HTMLElement, m: FocusMark): void {
  const all = [...root.getElementsByClassName(m.cls)] as HTMLElement[];
  const same = all.filter((e) => nameOf(e) === m.name);
  const el = same.find((e) => all.indexOf(e) === m.at) ?? same[0] ?? all[m.at];
  if (!el) return;
  el.focus({ preventScroll: true });
  if (el instanceof HTMLInputElement && m.caret !== null) el.setSelectionRange(Math.min(m.caret, el.value.length), Math.min(m.caret, el.value.length));
}

export class ActivityView extends ItemView {
  plugin: ActivityTimelinePlugin;
  state: UIState = initialState();
  private width = 0;
  private height = 0;
  private ro: ResizeObserver | null = null;
  private scrollEl: HTMLElement | null = null;
  private rootEl: HTMLElement | null = null;
  private scrollMemo = new Map<string, number>();
  private renderKey = "";
  private zoomFrame: number | null = null;
  private dayPan = { day: "", at: 0 };

  constructor(leaf: WorkspaceLeaf, plugin: ActivityTimelinePlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string {
    return VIEW_TYPE;
  }

  getDisplayText(): string {
    return "Vault Trail";
  }

  getIcon(): string {
    return ICON;
  }

  async onOpen(): Promise<void> {
    this.contentEl.addClass("at-view-content");
    this.width = this.contentEl.clientWidth;
    this.height = this.contentEl.clientHeight;
    this.ro = new ResizeObserver(() => {
      const w = this.contentEl.clientWidth;
      const taller = this.contentEl.clientHeight;
      // the cells of the heatmap share the height of the pane
      const refit = this.state.mode === "heatmap" && taller !== this.height;
      this.height = taller;
      if (!w || (w === this.width && !refit)) return;
      const z = this.plugin.settings.zoom;
      const layout = (px: number): number => BREAKS.filter((from) => px / z >= from).length;
      // the heatmap and the hours are drawn to the width; everything else follows by itself between two layouts
      const redraw = layout(w) !== layout(this.width) || !this.width || ["heatmap", "day", "week"].includes(this.state.mode);
      this.width = w;
      if (redraw) this.render();
    });
    this.ro.observe(this.contentEl);
    // Ctrl (or Cmd) + wheel, and trackpad pinch, zoom this view only
    this.registerDomEvent(
      this.contentEl,
      "wheel",
      (ev: WheelEvent) => {
        if (!ev.ctrlKey && !ev.metaKey) return;
        ev.preventDefault();
        const z = this.plugin.settings.zoom;
        this.plugin.setZoom(z * Math.exp(-Math.max(-60, Math.min(60, ev.deltaY)) * 0.003));
      },
      { passive: false },
    );
    this.render();
  }

  async onClose(): Promise<void> {
    this.ro?.disconnect();
    closePopovers();
  }

  getState(): Record<string, unknown> {
    const { mode, day, span, metric, back, dayAs, cal, rangeFrom, rangeTo } = this.state;
    return { mode, day, span, metric, back, dayAs, cal, rangeFrom, rangeTo };
  }

  async setState(st: unknown, result: ViewStateResult): Promise<void> {
    this.state = { ...this.state, ...savedState(st) };
    await super.setState(st, result);
    this.render();
  }

  set(patch: Partial<UIState>): void {
    const turned = (!!patch.mode && patch.mode !== this.state.mode) || (!!patch.day && patch.day !== this.state.day);
    this.state = nextState(this.state, patch);
    this.render();
    if (patch.searchOpen) this.searchInput()?.focus();
    // on a new page the keyboard starts at the view, so the arrow keys and Esc work at once
    else if (turned && !this.contentEl.contains(document.activeElement)) this.rootEl?.focus({ preventScroll: true });
    if (patch.mode || patch.day || patch.span || patch.rangeFrom || patch.metric || patch.dayAs) this.app.workspace.requestSaveLayout();
  }

  /** Called when the log or a setting changes. */
  refresh(): void {
    this.render();
  }

  private searchInput(): HTMLInputElement | null {
    return this.rootEl?.querySelector<HTMLInputElement>(".at-search-input") ?? null;
  }

  focusSearch(): void {
    this.set({ mode: "timeline", back: "timeline", searchOpen: true });
  }

  openJumpToDate(): void {
    if (this.state.mode !== "timeline") this.set({ mode: "timeline", back: "timeline" });
    const btn = this.rootEl?.querySelector<HTMLElement>('[data-pop="jump"]');
    if (btn && this.rootEl) openJump(this.context(), this.rootEl, btn);
  }

  backToToday(): void {
    if (this.state.mode === "timeline") this.set({ scrollTo: today() });
    else if (calSpan(this.state.mode)) this.set({ day: today() });
    else this.set({ mode: this.state.dayAs, day: today(), back: "day" });
  }

  /** Redraws after a zoom change, at most once a frame. */
  zoomChanged(): void {
    if (this.zoomFrame !== null) return;
    this.zoomFrame = window.requestAnimationFrame(() => {
      this.zoomFrame = null;
      this.render();
    });
  }

  context(): ViewContext {
    const p = this.plugin;
    const { look, theme, zoom, topics, nestedTags, panelClosed, hourPx } = p.settings;
    const width = (this.width || 1000) / zoom;
    const { mode } = this.state;
    const panel: PanelView = mode === "timeline" ? "timeline" : "day";
    return {
      host: this.rootEl ?? this.contentEl,
      index: p.getIndex(),
      source: topics,
      nested: nestedTags,
      tagColor: (tag) => p.tagColor(tag),
      vault: p.vaultSize(),
      zoom,
      setZoom: (z) => p.setZoom(z),
      look,
      theme,
      dark: theme === "auto" ? this.contentEl.ownerDocument.body.classList.contains("theme-dark") : theme === "dark",
      setTheme: (t) => void p.setTheme(t),
      hourPx,
      setHourPx: (view, px) => p.setHourPx(view, px),
      dayPan: this.dayPan,
      today: today(),
      width,
      room: roomFor(width),
      state: this.state,
      trackingStart: p.log.data.trackingStart,
      showFirstRun: !p.settings.estimatedOffered,
      mergeMinutes: p.settings.mergeMinutes,
      totalNotes: this.app.vault.getMarkdownFiles().length,
      panelClosed: panelClosed[panel],
      setPanelClosed: (closed) => void p.setPanelClosed(panel, closed),
      set: (patch) => this.set(patch),
      setFilters: (patch: Partial<Filters>) => this.set({ filters: { ...this.state.filters, ...patch } }),
      setSource: (src) => void p.setTopicSource(src),
      openPath: (path, newTab) => p.openPath(path, newTab),
      pathExists: (path) => !!this.app.vault.getAbstractFileByPath(path),
      currentPath: (path, t) => p.currentPath(path, t),
      openSettings: () => p.openSettings(),
      buildEstimated: () => void p.buildEstimatedHistory(),
      dismissFirstRun: () => void p.dismissFirstRun(),
      openBatch: (card: Card) => {
        const u = card.units[0];
        const id = u.type === "batch" ? u.id : card.id;
        this.set({ mode: "detail", day: card.day, back: this.state.mode as Exclude<Mode, "detail">, openBatches: { ...this.state.openBatches, [id]: FIRST_FILES } });
        this.rootEl?.querySelector(`[data-batch="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });
      },
      live: () => this.context(),
    };
  }

  render(): void {
    if (!this.contentEl.isConnected) return;
    const { mode, day, scrollTo } = this.state;
    const key = calSpan(mode) ? `${mode}|${day}` : mode;
    if (this.scrollEl && this.renderKey) this.scrollMemo.set(this.renderKey, this.scrollEl.scrollTop);
    const focus = this.rootEl ? markFocus(this.rootEl) : null;
    if (this.renderKey.split("|")[0] !== mode) closePopovers();
    const reopen = popoverIn(this.contentEl)?.keep();
    if (scrollTo) this.state = { ...this.state, scrollTo: undefined };

    const { root, scroll } = renderInto(this.contentEl, this.context());
    this.rootEl = root;
    this.scrollEl = scroll;
    this.renderKey = key;
    scroll.scrollTop = this.scrollMemo.get(key) ?? 0;
    reopen?.(root);
    if (focus) restoreFocus(root, focus);
    if (scrollTo && mode === "timeline") scrollToDay(scroll, scrollTo, this.plugin.settings.zoom);
  }
}
