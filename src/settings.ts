import { TAG_COLORS } from "./tagcolor";
import { DEFAULT_SETTINGS, HOUR_PX_MAX, ZOOM_MAX, ZOOM_MIN, type Settings } from "./types";

export function clampZoom(z: number): number {
  return Math.round(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z)) * 100) / 100;
}

export function clampHour(px: unknown): number {
  const n = Number(px);
  return Number.isFinite(n) && n > 0 ? Math.min(HOUR_PX_MAX, Math.round(n * 10) / 10) : 0;
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/**
 * Settings from the plugin's data file. Anything missing or malformed takes its default, and
 * settings from older versions are carried over: the lane source is now where topics come from,
 * and the folded summary panel keeps its state. The other lane settings have no use any more.
 */
export function readSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const hours = (r.hourPx && typeof r.hourPx === "object" ? r.hourPx : {}) as Record<string, unknown>;
  const closed = (r.panelClosed ?? (r.collapsed as Record<string, unknown> | undefined)?.panel ?? {}) as Record<string, unknown>;
  const colors = Object.entries((r.tagColors && typeof r.tagColors === "object" ? r.tagColors : {}) as Record<string, unknown>);
  return {
    look: r.look === "obsidian" ? "obsidian" : "loam",
    theme: r.theme === "light" || r.theme === "dark" ? r.theme : "auto",
    topics: (r.topics ?? r.laneSource) === "folders" ? "folders" : "tags",
    nestedTags: r.nestedTags === true,
    zoom: clampZoom(Number(r.zoom) || d.zoom),
    excludedFolders: strings(r.excludedFolders),
    excludedTags: strings(r.excludedTags),
    mergeMinutes: Math.max(1, Math.min(60, Number(r.mergeMinutes) || d.mergeMinutes)),
    privacy: r.privacy === true,
    privacyScope: r.privacyScope === "all" ? "all" : "new",
    estimatedOffered: r.estimatedOffered === true,
    panelClosed: { timeline: closed.timeline === true, day: closed.day === true },
    hourPx: { day: clampHour(hours.day), week: clampHour(hours.week) },
    tagColors: Object.fromEntries(colors.filter((e): e is [string, number] => Number.isInteger(e[1]) && (e[1] as number) >= 0 && (e[1] as number) < TAG_COLORS)),
  };
}
