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

/** What a day's topics are: its notes' tags, or their top-level folders. */
export type TopicSource = "tags" | "folders";
/** The plugin's own look (the loam design system), or the installed theme's colours and font. */
export type Look = "loam" | "obsidian";
/** Light or dark in the plugin's own look: as Obsidian is, or always one of them. */
export type Theme = "auto" | "light" | "dark";
export type PrivacyScope = "new" | "all";

/** Views with an hour axis whose spacing can be set. */
export type HourView = "day" | "week";

/** Views with a summary panel. */
export type PanelView = "timeline" | "day";

export interface Settings {
  look: Look;
  theme: Theme;
  topics: TopicSource;
  /** #a also stands for its nested tags such as #a/b, in filters and topics. */
  nestedTags: boolean;
  /** Zoom of the Vault Trail view, 1 = 100%. */
  zoom: number;
  excludedFolders: string[];
  excludedTags: string[];
  mergeMinutes: number;
  privacy: boolean;
  privacyScope: PrivacyScope;
  /** First-run offer of estimated history has been answered. */
  estimatedOffered: boolean;
  /** Whether the summary panel is folded away, remembered per view. */
  panelClosed: Record<PanelView, boolean>;
  /** Pixels per hour chosen in Day and Week view; 0 is the size that fits. */
  hourPx: Record<HourView, number>;
  /** Colour of each main tag, chosen the first time it is seen. */
  tagColors: Record<string, number>;
}

export const DEFAULT_SETTINGS: Settings = {
  look: "loam",
  theme: "auto",
  topics: "tags",
  nestedTags: false,
  zoom: 1,
  excludedFolders: [],
  excludedTags: [],
  mergeMinutes: 10,
  privacy: false,
  privacyScope: "new",
  estimatedOffered: false,
  panelClosed: { timeline: false, day: false },
  hourPx: { day: 0, week: 0 },
  tagColors: {},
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

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 2;
/** Most pixels an hour can have: five minutes are then about 100 px. */
export const HOUR_PX_MAX = 1200;
