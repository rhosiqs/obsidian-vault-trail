import { DEFAULT_SETTINGS, ZOOM_MAX, ZOOM_MIN, type Settings } from "./types";

export function clampZoom(z: number): number {
  return Math.round(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z)) * 100) / 100;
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
  const closed = (r.panelClosed ?? (r.collapsed as Record<string, unknown> | undefined)?.panel ?? {}) as Record<string, unknown>;
  return {
    look: r.look === "obsidian" ? "obsidian" : "loam",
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
  };
}
