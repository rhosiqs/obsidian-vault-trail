import type { Delta, FileStats } from "./types";

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
const FENCE = /^(\s*)(```|~~~)[\s\S]*?^\1\2[^\n]*$/gm;
const INLINE_CODE = /`[^`\n]*`/g;
const TASK = /^\s*(?:[-*+]|\d+[.)])\s+\[(.)\]/gm;
const WIKILINK = /!?\[\[[^\]\n]+\]\]/g;
const MDLINK = /!?\[[^\]\n]*\]\([^)\n]+\)/g;
const INLINE_TAG = /(^|[\s(,])#([\p{L}\p{N}_/-]+)/gu;
// Han, Hiragana, Katakana, Hangul and CJK punctuation-free ranges are counted per character.
const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff]/gu;
const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu;

/** Lower-cases a tag and makes sure it starts with #. */
export function normalizeTag(tag: string): string {
  const t = tag.trim().replace(/^#+/, "").toLowerCase();
  return t ? "#" + t : "";
}

function isValidTag(body: string): boolean {
  // A tag needs at least one character that is not a digit.
  return /[^\d/]/u.test(body);
}

function frontmatterTags(yaml: string): string[] {
  const out: string[] = [];
  const lines = yaml.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = /^(tags?|Tags?)\s*:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const rest = m[2].trim();
    if (rest) {
      rest
        .replace(/^\[|\]$/g, "")
        .split(/[,\s]+/)
        .map((s) => s.replace(/^["']|["']$/g, ""))
        .filter(Boolean)
        .forEach((s) => out.push(s));
    } else {
      for (let j = i + 1; j < lines.length; j++) {
        const item = /^\s*-\s*(.+)$/.exec(lines[j]);
        if (!item) break;
        out.push(item[1].trim().replace(/^["']|["']$/g, ""));
      }
    }
  }
  return out;
}

/** Counts words. Each CJK character counts as one word, like Obsidian's own word count. */
export function countWords(text: string): number {
  let n = 0;
  const cjk = text.match(CJK);
  if (cjk) n += cjk.length;
  const rest = text.replace(CJK, " ");
  const words = rest.match(WORD);
  if (words) n += words.length;
  return n;
}

const TOKEN = new RegExp(`${CJK.source}|${WORD.source}`, "gu");

/** The words of a piece of text in order, split the same way as `countWords`. */
export function wordTokens(text: string): string[] {
  return text.replace(CJK, " $& ").match(TOKEN) ?? [];
}

/** Note text without its frontmatter, the part whose words are counted. */
export function bodyText(text: string): string {
  const fm = FRONTMATTER.exec(text);
  return fm ? text.slice(fm[0].length) : text;
}

/** Above this many token pairs the diff counts words instead of aligning them, to stay fast. */
const LCS_LIMIT = 4_000_000;

/**
 * Words added and removed between two versions of a note, as git counts lines: a changed word
 * is one removed and one added. Unchanged lines at the start and end are skipped first; the rest
 * is aligned word by word, or for very large changes compared as word counts.
 */
export function wordDiff(before: string, after: string): { added: number; removed: number } {
  const a = bodyText(before).split(/\r?\n/);
  const b = bodyText(after).split(/\r?\n/);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let ea = a.length;
  let eb = b.length;
  while (ea > i && eb > i && a[ea - 1] === b[eb - 1]) {
    ea--;
    eb--;
  }
  const ta = wordTokens(a.slice(i, ea).join("\n"));
  const tb = wordTokens(b.slice(i, eb).join("\n"));
  if (!ta.length || !tb.length) return { added: tb.length, removed: ta.length };
  let common: number;
  if (ta.length * tb.length <= LCS_LIMIT) {
    let prev = new Int32Array(tb.length + 1);
    let cur = new Int32Array(tb.length + 1);
    for (let x = 1; x <= ta.length; x++) {
      for (let y = 1; y <= tb.length; y++) cur[y] = ta[x - 1] === tb[y - 1] ? prev[y - 1] + 1 : Math.max(prev[y], cur[y - 1]);
      [prev, cur] = [cur, prev];
    }
    common = prev[tb.length];
  } else {
    const n = new Map<string, number>();
    for (const t of ta) n.set(t, (n.get(t) ?? 0) + 1);
    common = 0;
    for (const t of tb) {
      const c = n.get(t) ?? 0;
      if (c > 0) {
        common++;
        n.set(t, c - 1);
      }
    }
  }
  return { added: tb.length - common, removed: ta.length - common };
}

/** Reads the counts the plugin compares between saves. Note text itself is never stored. */
export function computeStats(text: string): FileStats {
  let body = text;
  const tags = new Set<string>();
  const fm = FRONTMATTER.exec(text);
  if (fm) {
    body = text.slice(fm[0].length);
    for (const t of frontmatterTags(fm[1])) {
      const n = normalizeTag(t);
      if (n && isValidTag(n.slice(1))) tags.add(n);
    }
  }
  const noCode = body.replace(FENCE, "").replace(INLINE_CODE, "");

  let tasksOpen = 0;
  let tasksDone = 0;
  for (const m of noCode.matchAll(TASK)) {
    if (m[1] === " ") tasksOpen++;
    else if (m[1] === "x" || m[1] === "X") tasksDone++;
  }

  const links = (noCode.match(WIKILINK)?.length ?? 0) + (noCode.match(MDLINK)?.length ?? 0);

  for (const m of noCode.matchAll(INLINE_TAG)) {
    const raw = m[2].replace(/[/-]+$/, "");
    if (raw && isValidTag(raw)) tags.add(normalizeTag(raw));
  }

  return {
    words: countWords(body),
    tasksOpen,
    tasksDone,
    links,
    tags: [...tags].sort(),
  };
}

export const EMPTY_STATS: FileStats = { words: 0, tasksOpen: 0, tasksDone: 0, links: 0, tags: [] };

export function emptyDelta(): Delta {
  return {
    wordsAdded: 0,
    wordsRemoved: 0,
    tasksAdded: 0,
    tasksDone: 0,
    linksAdded: 0,
    linksRemoved: 0,
    tagsAdded: [],
    tagsRemoved: [],
  };
}

/** Compares two snapshots of the same file. */
export function diffStats(prev: FileStats, next: FileStats): Delta {
  const d = emptyDelta();
  const dw = next.words - prev.words;
  if (dw > 0) d.wordsAdded = dw;
  else d.wordsRemoved = -dw;
  const totalPrev = prev.tasksOpen + prev.tasksDone;
  const totalNext = next.tasksOpen + next.tasksDone;
  d.tasksAdded = Math.max(0, totalNext - totalPrev);
  d.tasksDone = Math.max(0, next.tasksDone - prev.tasksDone);
  const dl = next.links - prev.links;
  if (dl > 0) d.linksAdded = dl;
  else d.linksRemoved = -dl;
  const before = new Set(prev.tags);
  const after = new Set(next.tags);
  d.tagsAdded = next.tags.filter((t) => !before.has(t));
  d.tagsRemoved = prev.tags.filter((t) => !after.has(t));
  return d;
}

/** Adds one delta into another, as saves merge into an edit session. */
export function mergeDelta(into: Delta, add: Delta): Delta {
  const tagsAdded = new Set(into.tagsAdded);
  const tagsRemoved = new Set(into.tagsRemoved);
  for (const t of add.tagsAdded) {
    if (tagsRemoved.has(t)) tagsRemoved.delete(t);
    else tagsAdded.add(t);
  }
  for (const t of add.tagsRemoved) {
    if (tagsAdded.has(t)) tagsAdded.delete(t);
    else tagsRemoved.add(t);
  }
  return {
    wordsAdded: into.wordsAdded + add.wordsAdded,
    wordsRemoved: into.wordsRemoved + add.wordsRemoved,
    tasksAdded: into.tasksAdded + add.tasksAdded,
    tasksDone: into.tasksDone + add.tasksDone,
    linksAdded: into.linksAdded + add.linksAdded,
    linksRemoved: into.linksRemoved + add.linksRemoved,
    tagsAdded: [...tagsAdded],
    tagsRemoved: [...tagsRemoved],
  };
}

export function isEmptyDelta(d: Delta): boolean {
  return (
    !d.wordsAdded &&
    !d.wordsRemoved &&
    !d.tasksAdded &&
    !d.tasksDone &&
    !d.linksAdded &&
    !d.linksRemoved &&
    !d.tagsAdded.length &&
    !d.tagsRemoved.length
  );
}

/** Amount of change used for dot size: words plus weighted tasks, links and tags. */
export function changeAmount(d: Delta | undefined): number {
  if (!d) return 0;
  return (
    d.wordsAdded +
    d.wordsRemoved +
    10 * (d.tasksAdded + d.tasksDone) +
    5 * (d.linksAdded + d.linksRemoved) +
    5 * (d.tagsAdded.length + d.tagsRemoved.length)
  );
}

/** Small stable string hash (53-bit), used to key snapshots without storing paths. */
export function hashPath(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
