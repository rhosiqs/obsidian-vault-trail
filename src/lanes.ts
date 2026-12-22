import { MAX_LANES } from "./types";

/** The neutral grey preset, kept for the No tag lane. */
export const GREY_PRESET = 8;
/** Presets every other lane takes, in order of position: all colours but grey. */
export const LANE_PRESETS = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13];

/** The preset name ("lane-3") a lane at position `i` gets by default. */
export function presetFor(i: number, noTag = false): string {
  return `lane-${noTag ? GREY_PRESET : LANE_PRESETS[i % LANE_PRESETS.length]}`;
}

/**
 * A lane's colour: a custom hex, a preset ("lane-3"), or the preset for its position. Grey is
 * kept for the No tag lane: that lane is grey unless it has a custom hex, and any other lane
 * saved with the grey preset takes its position's colour instead.
 */
export function laneColor(c: string | undefined, i: number, noTag = false): string {
  if (c && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(c)) return c;
  if (noTag) return `var(--at-lane-${GREY_PRESET})`;
  const m = c ? /^lane-(\d{1,2})$/.exec(c) : null;
  const n = m ? Number(m[1]) : 0;
  return `var(--at-lane-${n >= 1 && n <= 13 && n !== GREY_PRESET ? n : LANE_PRESETS[i % LANE_PRESETS.length]})`;
}

/**
 * How many lanes fit beside the file cards in a pane of `width` (CSS px, after zoom). Auto mode
 * shows at most this many. Wide panes give each lane at least 36 px; the sidebar uses 16 px lanes.
 */
export function lanesThatFit(narrow: boolean, width: number): number {
  const n = narrow ? Math.floor((width - 44 - 180) / 16) : Math.floor((width - 84 - 300) / 36);
  return Math.max(3, Math.min(MAX_LANES, n));
}
