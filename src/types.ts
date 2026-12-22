/** Kind of change a record describes. */
export type Kind = "created" | "edited" | "deleted" | "renamed" | "moved";

/** Per-file counts the plugin keeps so each change can be compared with the one before. */
export interface FileStats {
  words: number;
  tasksOpen: number;
  tasksDone: number;
  links: number;
  tags: string[];
}

/** What changed in one record, compared with the plugin's previous snapshot of the file. */
export interface Delta {
  wordsAdded: number;
  wordsRemoved: number;
  tasksAdded: number;
  tasksDone: number;
  linksAdded: number;
  linksRemoved: number;
  tagsAdded: string[];
  tagsRemoved: string[];
}

/** One entry in the activity log. */
export interface ActivityRecord {
  id: string;
  /** Start time, ms since epoch. */
  t: number;
  /** End time of an edit session, when it spans more than one save. */
  end?: number;
  /** Number of saves merged into an edit session. */
  saves?: number;
  kind: Kind;
  /** Vault path; null when recorded in privacy mode. */
  path: string | null;
  /** Previous path of a rename or move; null in privacy mode. */
  oldPath?: string | null;
  /** Top-level folder at the time of the event; "" for the vault root. */
  folder: string;
  /** Tags of the file at the time of the event (with leading #). */
  tags: string[];
  delta?: Delta;
  /** Word count of the file when it was deleted. */
  lastWords?: number;
  /** Estimated from file dates rather than recorded live. */
  est?: boolean;
  /** Links in other notes that Obsidian updated right after a rename or move. */
  linkUpdates?: number;
  /** Change arrived for a file that was not open in an editor (Sync, another app, or while Obsidian was closed). */
  ext?: boolean;
  /**
   * The word counts in `delta` come from comparing the note's text before and after, so they are
   * words added and removed. Without it they are only the net change of the word count.
   */
  wordsExact?: boolean;
}

export type LaneSource = "tags" | "folders";
/**
 * How lanes are chosen: all by the plugin from recent activity, your pinned lanes with the rest
 * picked by the plugin, or only the list in Settings.
 */
export type LaneMode = "auto" | "mixed" | "manual";
export type Look = "composed" | "obsidian";
export type PrivacyScope = "new" | "all";

export interface LaneDef {
  /** "#tag" in tag mode, folder name (or "" for Vault root) in folder mode. */
  key: string;
  /** Custom hex colour; falls back to the preset for the lane's position. */
  color?: string;
}

export interface Settings {
  look: Look;
  laneSource: LaneSource;
  /** How lanes are chosen, per source. */
  laneMode: Record<LaneSource, LaneMode>;
  /** Most lanes Auto mode shows; it shows fewer when the pane is narrow. */
  autoMax: number;
  /** A lane for #a also counts nested tags such as #a/b. */
  nestedTags: boolean;
  /** Zoom of the Vault Trail view, 1 = 100%. */
  zoom: number;
  /** Chosen lanes per source, used in manual mode. */
  tagLanes: LaneDef[];
  folderLanes: LaneDef[];
  excludedFolders: string[];
  excludedTags: string[];
  mergeMinutes: number;
  privacy: boolean;
  privacyScope: PrivacyScope;
  /** First-run offer of estimated history has been answered. */
  estimatedOffered: boolean;
  /** Collapsed panels, remembered per view. */
  collapsed: Collapsed;
}

export type PanelView = "timeline" | "day";
export interface Collapsed {
  panel: Record<PanelView, boolean>;
  laneHeader: Record<PanelView, boolean>;
  /** Lane header in the sidebar, where it starts collapsed. */
  laneHeaderSide: Record<PanelView, boolean>;
}
export const DEFAULT_COLLAPSED: Collapsed = {
  panel: { timeline: false, day: false },
  laneHeader: { timeline: false, day: false },
  laneHeaderSide: { timeline: true, day: true },
};

export const DEFAULT_SETTINGS: Settings = {
  look: "composed",
  laneSource: "tags",
  laneMode: { tags: "auto", folders: "auto" },
  autoMax: 8,
  nestedTags: false,
  zoom: 1,
  tagLanes: [],
  folderLanes: [],
  excludedFolders: [],
  excludedTags: [],
  mergeMinutes: 10,
  privacy: false,
  privacyScope: "new",
  estimatedOffered: false,
  collapsed: DEFAULT_COLLAPSED,
};

export interface SnapshotEntry extends FileStats {
  mtime: number;
}

/** Everything kept in the plugin's log file. */
export interface LogData {
  version: 1;
  /** When live recording began (ms). */
  trackingStart: number;
  /** Last time the plugin was running (ms), used to find changes made while closed. */
  lastSeen: number;
  records: ActivityRecord[];
  /** Per-file counts keyed by a hash of the path, so no file names are stored here. */
  snapshots: Record<string, SnapshotEntry>;
}

export const MAX_LANES = 12;
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 2;
