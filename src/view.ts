import { ItemView, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import { today } from "./dates";
import type { Card } from "./model";
import type { LaneSource, PanelView } from "./types";
import { closePopovers } from "./ui/menu";
import { EMPTY_FILTERS, type Filters, type Mode, type UIState, type ViewContext } from "./views/context";
import { renderDayDetail } from "./views/daydetail";
import { renderDayView } from "./views/dayview";
import { renderHeatmap } from "./views/heatmap";
import { hasPanel, PANEL_W, RAIL_W } from "./views/panel";
import { openJump, renderTimeline, scrollToDay } from "./views/timeline";
import type ActivityTimelinePlugin from "./main";
import { lanesThatFit } from "./lanes";

export const VIEW_TYPE = "vault-trail";
export const ICON = "vault-trail";
export const NARROW_WIDTH = 520;

export function initialState(): UIState {
  const d = today();
  return { mode: "timeline", day: d, span: "y", metric: "total", filters: { ...EMPTY_FILTERS }, back: "timeline", loadedDays: 90, openBatches: {}, collapsed: {} };
}

/** Renders one mode into a fresh root. Shared by the Obsidian view and the tests. */
export function renderInto(container: HTMLElement, ctx: ViewContext, look: string): { root: HTMLElement; scroll: HTMLElement } {
  const root = document.createElement("div");
  root.className = `at-root at-${look}${ctx.narrow ? " is-narrow" : ""} at-mode-${ctx.state.mode}`;
  // zoom scales the whole view; ctx.width is already the width after zoom
  if (ctx.zoom !== 1) root.style.setProperty("zoom", String(ctx.zoom));
  root.setAttribute("data-mode", ctx.state.mode);
  root.tabIndex = -1;
  container.replaceChildren(root);
  let main = root;
  let ctxWithHost: ViewContext = { ...ctx, host: root };
  if (hasPanel(ctx.narrow, ctx.state.mode, ctx.width)) {
    root.classList.add("has-panel");
    main = document.createElement("div");
    main.className = "at-main";
    const rail = ctx.collapsed.panel[ctx.state.mode as PanelView];
    const panel = document.createElement("aside");
    panel.className = rail ? "at-side is-rail" : "at-side";
    panel.setAttribute("aria-label", rail ? "Summary (collapsed)" : "Summary");
    root.append(main, panel);
    ctxWithHost = { ...ctxWithHost, width: ctx.width - (rail ? RAIL_W : PANEL_W), panel };
  }
  let scroll: HTMLElement;
  switch (ctx.state.mode) {
    case "day":
      scroll = renderDayView(ctxWithHost, main);
      break;
    case "heatmap":
      scroll = renderHeatmap(ctxWithHost, main);
      break;
    case "detail":
      scroll = renderDayDetail(ctxWithHost, main);
      break;
    default:
      scroll = renderTimeline(ctxWithHost, main);
  }
  return { root, scroll };
}

export class ActivityView extends ItemView {
  plugin: ActivityTimelinePlugin;
  state: UIState = initialState();
  private width = 0;
  private ro: ResizeObserver | null = null;
  private scrollEl: HTMLElement | null = null;
  private rootEl: HTMLElement | null = null;
  private scrollMemo = new Map<string, number>();
  private renderKey = "";
  private pendingFocus: string | null = null;
  private zoomFrame: number | null = null;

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
    this.ro = new ResizeObserver(() => {
      const w = this.contentEl.clientWidth;
      const z = this.plugin.settings.zoom;
      const crossed = (w / z < NARROW_WIDTH) !== (this.width / z < NARROW_WIDTH);
      // the heatmap sizes its cells to the pane, so it redraws on small changes too
      const changed = Math.abs(w - this.width) > (this.state.mode === "heatmap" ? 4 : 40);
      this.width = w;
      if (crossed || (changed && this.state.mode !== "detail")) this.render();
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
    return { mode: this.state.mode, day: this.state.day, span: this.state.span, metric: this.state.metric, back: this.state.back, rangeFrom: this.state.rangeFrom, rangeTo: this.state.rangeTo };
  }

  async setState(st: unknown, result: ViewStateResult): Promise<void> {
    const s = (st ?? {}) as Partial<UIState>;
    const patch: Partial<UIState> = {};
    if (s.mode === "timeline" || s.mode === "day" || s.mode === "heatmap" || s.mode === "detail") patch.mode = s.mode;
    if (typeof s.day === "string") patch.day = s.day;
    if (s.span) patch.span = s.span;
    if (typeof s.rangeFrom === "string") patch.rangeFrom = s.rangeFrom;
    if (typeof s.rangeTo === "string") patch.rangeTo = s.rangeTo;
    if (s.metric) patch.metric = s.metric;
    if (s.back) patch.back = s.back;
    this.state = { ...this.state, ...patch };
    await super.setState(st, result);
    this.render();
  }

  set(patch: Partial<UIState>): void {
    const prevMode = this.state.mode;
    const prevDay = this.state.day;
    this.state = { ...this.state, ...patch };
    if (patch.mode && patch.mode !== prevMode) closePopovers();
    if ((patch.day && patch.day !== prevDay) || (patch.mode && patch.mode !== prevMode)) this.pendingFocus = "first";
    this.render();
    if (patch.mode || patch.day || patch.span || patch.rangeFrom) this.app.workspace.requestSaveLayout();
  }

  setFilters(patch: Partial<Filters>): void {
    this.state = { ...this.state, filters: { ...this.state.filters, ...patch } };
    this.render();
  }

  /** Called when the log changes. */
  refresh(): void {
    if (this.rootEl?.querySelector(".at-pop")) return; // don't pull a menu out from under the user
    this.render();
  }

  focusSearch(): void {
    if (this.state.mode !== "timeline" || !this.state.searchOpen) this.set({ mode: "timeline", back: "timeline", searchOpen: true });
    this.rootEl?.querySelector<HTMLInputElement>(".at-search-input")?.focus();
  }

  openJumpToDate(): void {
    if (this.state.mode !== "timeline") this.set({ mode: "timeline", back: "timeline" });
    const btn = this.rootEl?.querySelector<HTMLElement>(".at-jump");
    if (btn && this.rootEl) openJump(this.context(), this.rootEl, btn);
  }

  backToToday(): void {
    this.set({ day: today(), scrollTo: this.state.mode === "timeline" ? today() : undefined });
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
    const zoom = p.settings.zoom;
    const width = (this.width || 1000) / zoom;
    const narrow = this.width > 0 && width < NARROW_WIDTH;
    const mode = this.state.mode;
    let laneW = width;
    if (hasPanel(narrow, mode, width)) laneW -= p.settings.collapsed.panel[mode as PanelView] ? RAIL_W : PANEL_W;
    return {
      host: this.rootEl ?? this.contentEl,
      index: p.getIndex(),
      lanes: p.resolveLanes(p.settings.laneSource, lanesThatFit(narrow, laneW)),
      source: p.settings.laneSource,
      match: p.laneMatch(),
      vault: p.vaultSize(),
      zoom,
      setZoom: (z) => p.setZoom(z),
      today: today(),
      narrow,
      width,
      state: this.state,
      trackingStart: p.log.data.trackingStart,
      hasEstimates: p.log.records.some((r) => r.est),
      showFirstRun: !p.settings.estimatedOffered,
      mergeMinutes: p.settings.mergeMinutes,
      privacy: p.settings.privacy,
      totalNotes: this.app.vault.getMarkdownFiles().length,
      collapsed: p.settings.collapsed,
      setCollapsed: (part, closed) => {
        const m = this.state.mode;
        if (m === "timeline" || m === "day") void p.setCollapsed(part, m, closed);
      },
      set: (patch) => this.set(patch),
      setFilters: (patch) => this.setFilters(patch),
      setSource: (src: LaneSource) => void p.setLaneSource(src),
      openPath: (path, newTab) => p.openPath(path, newTab),
      pathExists: (path) => !!this.app.vault.getAbstractFileByPath(path),
      currentPath: (path, t) => p.currentPath(path, t),
      openSettings: () => p.openSettings(),
      buildEstimated: () => void p.buildEstimatedHistory(),
      dismissFirstRun: () => void p.dismissFirstRun(),
      openBatch: (card: Card) => this.set({ mode: "detail", day: card.day, back: this.state.mode === "detail" ? this.state.back : (this.state.mode as Exclude<Mode, "detail">), openBatches: { ...this.state.openBatches, [card.id]: 5 } }),
    };
  }

  render(): void {
    if (!this.contentEl.isConnected) return;
    const key = `${this.state.mode}|${this.state.mode === "timeline" || this.state.mode === "heatmap" ? "" : this.state.day}`;
    if (this.scrollEl && this.renderKey) this.scrollMemo.set(this.renderKey, this.scrollEl.scrollTop);
    closePopovers();
    const active = document.activeElement as HTMLInputElement | null;
    const searchFocus = active?.classList.contains("at-search-input") && this.contentEl.contains(active) ? (active.selectionStart ?? active.value.length) : null;
    const ctx = this.context();
    const { root, scroll } = renderInto(this.contentEl, ctx, this.plugin.settings.look);
    this.rootEl = root;
    this.scrollEl = scroll;
    const sameKey = key === this.renderKey;
    this.renderKey = key;
    if (this.state.scrollTo && this.state.mode === "timeline") {
      const target = this.state.scrollTo;
      this.state = { ...this.state, scrollTo: undefined };
      scrollToDay(scroll, target);
    } else if (sameKey || this.scrollMemo.has(key)) {
      scroll.scrollTop = this.scrollMemo.get(key) ?? 0;
    }
    if (searchFocus !== null) {
      const inp = root.querySelector<HTMLInputElement>(".at-search-input");
      if (inp) {
        inp.focus();
        const pos = Math.min(searchFocus, inp.value.length);
        inp.setSelectionRange(pos, pos);
      }
    }
    if (this.pendingFocus) {
      this.pendingFocus = null;
      if (this.state.mode === "detail" || this.state.mode === "day") root.focus?.();
    }
  }
}
