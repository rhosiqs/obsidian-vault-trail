import { MAX_LANES } from "./types";

/** A lane's colour: a custom hex, a preset ("lane-3"), or the preset for its position. */
export function laneColor(c: string | undefined, i: number): string {
  if (c && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(c)) return c;
  const m = c ? /^lane-([1-9]|1[0-2])$/.exec(c) : null;
  return `var(--at-lane-${m ? m[1] : (i % MAX_LANES) + 1})`;
}

/**
 * How many lanes fit beside the file cards in a pane of `width` (CSS px, after zoom). Auto mode
 * shows at most this many. Wide panes give each lane at least 36 px; the sidebar uses 16 px lanes.
 */
export function lanesThatFit(narrow: boolean, width: number): number {
  const n = narrow ? Math.floor((width - 44 - 180) / 16) : Math.floor((width - 84 - 300) / 36);
  return Math.max(3, Math.min(MAX_LANES, n));
}
