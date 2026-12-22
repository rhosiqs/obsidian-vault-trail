import type { Card, DayIndex, LaneMatch, MetricId } from "../model";
import type { Collapsed, LaneSource } from "../types";

export type Mode = "timeline" | "day" | "heatmap" | "detail";
export type Span = "w" | "m" | "q" | "y" | "ytd" | "custom";

export interface Filters {
  q: string;
  tags: string[];
  folders: string[];
  /** created | edited | deleted | renamed | moved | batch */
  types: string[];
  hideEst: boolean;
}

export const EMPTY_FILTERS: Filters = { q: "", tags: [], folders: [], types: [], hideEst: false };

export interface UIState {
  mode: Mode;
  /** Day shown in Day view and Day detail. */
  day: string;
  span: Span;
  metric: MetricId;
  filters: Filters;
  /** Where Day detail's back button returns to. */
  back: Exclude<Mode, "detail">;
  /** Days loaded into the timeline, counting back from today. */
  loadedDays: number;
  /** Timeline should scroll to this day after rendering. */
  scrollTo?: string;
  /** Batch groups expanded in Day detail: id → number of files shown. */
  openBatches: Record<string, number>;
  /** Days the user folded (true) or unfolded (false) in the timeline. */
  collapsed: Record<string, boolean>;
  /** First and last day of the heatmap's custom range. */
  rangeFrom?: string;
  rangeTo?: string;
  /** Heatmap cell with keyboard focus. */
  heatFocus?: string;
  /** Sidebar only: the search row is shown. */
  searchOpen?: boolean;
  /** Sidebar only: the filters, lanes and legend sheet is shown. */
  filtersOpen?: boolean;
}

export interface VaultSize {
  total: number;
  /** Largest first; kinds with no files are left out. */
  parts: { key: string; label: string; bytes: number; files: number }[];
}

export interface LaneInfo {
  key: string;
  label: string;
  color: string;
}

/** What a view needs from the plugin. */
export interface ViewContext {
  /** Element popovers are placed in. */
  host: HTMLElement;
  /** Summary panel on the right of the main pane, when there is room for it. */
  panel?: HTMLElement;
  index: DayIndex;
  lanes: LaneInfo[];
  source: LaneSource;
  /** How cards are matched to lanes (folders, exact tags, or tags with nested tags). */
  match: LaneMatch;
  /** Size of the vault's files, in total and by kind, when known. */
  vault?: VaultSize;
  /** Zoom of the view, 1 = 100%. */
  zoom: number;
  setZoom(z: number): void;
  today: string;
  narrow: boolean;
  width: number;
  state: UIState;
  trackingStart: number;
  hasEstimates: boolean;
  showFirstRun: boolean;
  mergeMinutes: number;
  privacy: boolean;
  /** Markdown notes in the vault right now. */
  totalNotes: number;
  /** Collapsed summary panel and lane header, per view. */
  collapsed: Collapsed;
  setCollapsed(part: keyof Collapsed, closed: boolean): void;
  set(patch: Partial<UIState>): void;
  setFilters(patch: Partial<Filters>): void;
  setSource(src: LaneSource): void;
  openPath(path: string, newTab: boolean): void;
  pathExists(path: string): boolean;
  /** Where a file recorded at `path` at time `t` is now, following later renames and moves. */
  currentPath?(path: string, t: number): string;
  openSettings(): void;
  buildEstimated(): void;
  dismissFirstRun(): void;
  openBatch(card: Card): void;
}

export const TYPE_LABELS: Record<string, string> = {
  created: "Created",
  edited: "Edited",
  deleted: "Deleted",
  renamed: "Renamed",
  moved: "Moved",
  batch: "Batch operations",
};
