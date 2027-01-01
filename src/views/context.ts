import type { Card, DayIndex, EventGroup, MetricId } from "../model";
import type { HourView, Look, Theme, TopicSource } from "../types";

export type Mode = "timeline" | "day" | "week" | "month" | "heatmap" | "detail";
/** What the calendar shows at a time. */
export type CalSpan = "day" | "week" | "month";
export type Span = "w" | "m" | "q" | "y" | "ytd" | "custom";

export interface Filters {
  q: string;
  tags: string[];
  folders: string[];
  types: EventGroup[];
  hideEst: boolean;
}

export const EMPTY_FILTERS: Filters = { q: "", tags: [], folders: [], types: [], hideEst: false };

export interface UIState {
  mode: Mode;
  /** Day shown in the calendar, or a day of the week or month shown. */
  day: string;
  span: Span;
  metric: MetricId;
  filters: Filters;
  /** Where Esc in Day detail returns to. */
  back: Exclude<Mode, "detail">;
  /** How Day view was last used; opening a day from the timeline shows it the same way. */
  dayAs: "day" | "detail";
  /** What the calendar showed last; its button in the bar opens that again. */
  cal: CalSpan;
  /** Days with activity drawn in the timeline, counting back from the newest. */
  loadedDays: number;
  /** Timeline should scroll to this day after rendering. */
  scrollTo?: string;
  /** Batches expanded in Day detail: id → number of files shown. */
  openBatches: Record<string, number>;
  /** Busy days shown in full in the timeline. */
  openDays: Record<string, boolean>;
  /** First and last day of the heatmap's custom range. */
  rangeFrom?: string;
  rangeTo?: string;
  /** Month in the heatmap, as YYYY-MM; the current one when not set. */
  heatMonth?: string;
  /** Heatmap cell with keyboard focus. */
  heatFocus?: string;
  /** Narrow pane only: the search field has replaced the other buttons in the bar. */
  searchOpen?: boolean;
}

/** What part of the calendar a mode is, or null outside it. */
export function calSpan(mode: Mode): CalSpan | null {
  return mode === "detail" ? "day" : mode === "timeline" || mode === "heatmap" ? null : mode;
}

/** The state after a change. */
export function nextState(s: UIState, patch: Partial<UIState>): UIState {
  const next = { ...s, ...patch };
  return { ...next, cal: calSpan(next.mode) ?? next.cal };
}

export interface VaultSize {
  total: number;
  /** Largest first; kinds with no files are left out. */
  parts: { key: string; label: string; bytes: number; files: number }[];
}

/** Room the view has: a wide pane, a medium one, or a sidebar. */
export type Room = "wide" | "mid" | "slim";
export const WIDE_FROM = 1100;
export const MID_FROM = 640;
/** Below this width the bar has room for the essentials only. */
export const TINY = 360;
/** The summary panel shows from this width up. */
export const PANEL_FROM = 900;
/** The bar names the three views from this width up, and has icons for them below it. */
export const NAMES_FROM = 800;
/** Widths from which the margins and the space beside the summary grow. */
export const ROOMY = [1280, 1440, 1600];
/** Widths at which the view is laid out anew. */
export const BREAKS = [TINY, MID_FROM, NAMES_FROM, PANEL_FROM, WIDE_FROM, ...ROOMY];

export function roomFor(width: number): Room {
  return width >= WIDE_FROM ? "wide" : width >= MID_FROM ? "mid" : "slim";
}

/** What a view needs from the plugin. */
export interface ViewContext {
  /** Element popovers are placed in. */
  host: HTMLElement;
  index: DayIndex;
  /** What topics are: tags or top-level folders. */
  source: TopicSource;
  /** #a also stands for #a/b. */
  nested: boolean;
  /** Number of a tag's colour; tags under one main tag have the same. */
  tagColor(tag: string): number;
  /** Size of the vault's files, in total and by kind, when known. */
  vault?: VaultSize;
  look: Look;
  theme: Theme;
  /** Whether the view is dark now, whichever way that came about. */
  dark: boolean;
  setTheme(theme: Theme): void;
  /** Zoom of the view, 1 = 100%. */
  zoom: number;
  setZoom(z: number): void;
  /** Pixels per hour chosen in Day and Week view; 0 is the size that fits. */
  hourPx: Record<HourView, number>;
  /** Remembers a new spacing. The view that calls it has drawn it already. */
  setHourPx(view: HourView, px: number): void;
  /** Hour at the left edge of Day view, so that it stays there when the view is redrawn. */
  dayPan: { day: string; at: number };
  today: string;
  /** Width of the view in its own pixels, after zoom. */
  width: number;
  room: Room;
  state: UIState;
  trackingStart: number;
  showFirstRun: boolean;
  mergeMinutes: number;
  /** Markdown notes in the vault right now. */
  totalNotes: number;
  /** Whether the summary panel is folded away in this view. */
  panelClosed: boolean;
  setPanelClosed(closed: boolean): void;
  set(patch: Partial<UIState>): void;
  setFilters(patch: Partial<Filters>): void;
  setSource(src: TopicSource): void;
  openPath(path: string, newTab: boolean): void;
  pathExists(path: string): boolean;
  /** Where a file recorded at `path` at time `t` is now, following later renames and moves. */
  currentPath?(path: string, t: number): string;
  openSettings(): void;
  buildEstimated(): void;
  dismissFirstRun(): void;
  openBatch(card: Card): void;
  /** The context as it is now. An open popover outlives the drawing it was opened from. */
  live(): ViewContext;
}
