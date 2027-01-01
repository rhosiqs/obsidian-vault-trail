/**
 * Colours of tags. All tags under one main tag (#lab, #lab/mi) have the same colour. A main tag
 * gets its colour the first time it is seen and keeps it: the choice is stored with the settings,
 * so it is the same in every view and does not move when other tags come or go.
 */

/** How many colours there are; the styles are .is-c0 and up. Main tags beyond that share them. */
export const TAG_COLORS = 7;

/** "lab" for #lab, #lab/mi and #lab/x/y. */
export function mainTag(tag: string): string {
  return tag.replace(/^#/, "").split("/")[0];
}

export class TagColors {
  private of: Map<string, number>;

  constructor(saved: Record<string, number> = {}, private changed: (all: Record<string, number>) => void = () => {}) {
    this.of = new Map(Object.entries(saved));
  }

  /** Gives the main tags among these that have no colour yet the ones used least, in the order given. */
  learn(tags: Iterable<string>): void {
    const used = new Array<number>(TAG_COLORS).fill(0);
    for (const c of this.of.values()) used[c]++;
    let found = false;
    for (const t of tags) {
      const main = mainTag(t);
      if (!main || this.of.has(main)) continue;
      const c = used.indexOf(Math.min(...used));
      used[c]++;
      this.of.set(main, c);
      found = true;
    }
    if (found) this.changed(Object.fromEntries(this.of));
  }

  /** The colour of a tag, from 0 up. */
  get(tag: string): number {
    const main = mainTag(tag);
    if (!this.of.has(main)) this.learn([tag]);
    return this.of.get(main) ?? 0;
  }
}
