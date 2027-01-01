import { addDays, dayKey, fmtNum, minuteOfDay, plural } from "./dates";
import { baseName, parentFolder } from "./log";
import { emptyDelta, mergeDelta } from "./stats";
import type { ActivityRecord, Delta, Kind, TopicSource } from "./types";

/** Topic key of files without any tag, when topics are tags. As a folder, "" is the vault root. */
export const NO_TAG = "";

/** Display name of a topic: a tag, or a top-level folder. */
export function topicLabel(key: string, source: TopicSource): string {
  if (key !== "") return key;
  return source === "tags" ? "No tag" : "Vault root";
}

/** Batches: this many files changed by one operation, with no pause longer than BATCH_GAP_MS. */
export const BATCH_MIN = 10;
/** Changes to files that were not open in the editor arriving this close together are a Sync batch. */
export const SYNC_MIN = 3;
export const BATCH_GAP_MS = 30_000;

export type Unit =
  | { type: "single"; rec: ActivityRecord; t: number }
  | { type: "batch"; recs: ActivityRecord[]; op: Kind; sync: boolean; t: number; end: number; id: string };

function batchKey(r: ActivityRecord): string {
  return r.kind + (r.kind === "edited" && r.ext ? ":ext" : "");
}

/** Groups records into single events and batch groups. Records must be sorted by time. */
export function groupUnits(records: ActivityRecord[]): Unit[] {
  const inBatch = new Map<ActivityRecord, number>();
  const clusters: ActivityRecord[][] = [];
  const open = new Map<string, ActivityRecord[]>();
  const flush = (key: string): void => {
    const c = open.get(key);
    open.delete(key);
    if (!c) return;
    const files = new Set(c.map((r) => r.path ?? r.id)).size;
    const sync = key === "edited:ext";
    if (files >= BATCH_MIN || (sync && files >= SYNC_MIN)) {
      const idx = clusters.length;
      clusters.push(c);
      for (const r of c) inBatch.set(r, idx);
    }
  };
  for (const r of records) {
    if (r.est) continue;
    const key = batchKey(r);
    const c = open.get(key);
    if (c && r.t - c[c.length - 1].t <= BATCH_GAP_MS) c.push(r);
    else {
      if (c) flush(key);
      open.set(key, [r]);
    }
  }
  for (const key of [...open.keys()]) flush(key);

  const out: Unit[] = [];
  const emitted = new Set<number>();
  for (const r of records) {
    const b = inBatch.get(r);
    if (b === undefined) {
      out.push({ type: "single", rec: r, t: r.t });
    } else if (!emitted.has(b)) {
      emitted.add(b);
      const recs = clusters[b];
      out.push({
        type: "batch",
        recs,
        op: recs[0].kind,
        sync: recs[0].kind === "edited" && !!recs[0].ext,
        t: recs[0].t,
        end: recs[recs.length - 1].t,
        id: "b" + recs[0].id,
      });
    }
  }
  return out;
}

const BATCH_VERB: Record<Kind, string> = { created: "created", edited: "edited", deleted: "deleted", renamed: "renamed", moved: "moved" };

/** Whether a path is a note, as opposed to an image, a PDF or a canvas. A hidden name counts as one. */
export function isNote(path: string | null): boolean {
  return path === null || /\.md$/i.test(path);
}

/** "42 notes moved", "18 files changed outside the editor". */
export function batchTitle(u: Extract<Unit, { type: "batch" }>): string {
  const what = plural(u.recs.length, u.recs.every((r) => isNote(r.path)) ? "note" : "file");
  return u.sync ? `${what} changed outside the editor` : `${what} ${BATCH_VERB[u.op]}`;
}

function commonFolder(paths: string[]): string | null {
  if (!paths.length) return null;
  const first = paths[0];
  return paths.every((p) => p === first) ? first : null;
}

/** A folder path as shown to the user. */
export function folderLabel(folder: string): string {
  return folder || "the vault root";
}

/** Where a batch happened, or what caused it. */
export function batchSummary(u: Extract<Unit, { type: "batch" }>): string {
  if (u.sync) return "By Sync or another app";
  if (u.op === "moved" || u.op === "renamed") {
    const from = commonFolder(u.recs.map((r) => (r.oldPath ? parentFolder(r.oldPath) : "?")));
    const to = commonFolder(u.recs.map((r) => (r.path ? parentFolder(r.path) : "?")));
    if (from !== null && to !== null && from !== "?" && to !== "?" && from !== to) return `From ${folderLabel(from)} to ${folderLabel(to)}`;
  }
  const folder = commonFolder(u.recs.map((r) => (r.path ? parentFolder(r.path) : "?")));
  if (folder !== null && folder !== "?") return `In ${folderLabel(folder)}`;
  return `In ${plural(new Set(u.recs.map((r) => r.folder)).size, "folder")}`;
}

/** What else changed besides words: "2 tasks done", "3 links added". */
export function deltaParts(d: Delta | undefined): string[] {
  if (!d) return [];
  const out: string[] = [];
  if (d.tasksDone) out.push(`${plural(d.tasksDone, "task")} done`);
  if (d.tasksAdded) out.push(`${plural(d.tasksAdded, "task")} added`);
  if (d.linksAdded) out.push(`${plural(d.linksAdded, "link")} added`);
  if (d.linksRemoved) out.push(`${plural(d.linksRemoved, "link")} removed`);
  if (d.tagsAdded.length) out.push(`${plural(d.tagsAdded.length, "tag")} added`);
  if (d.tagsRemoved.length) out.push(`${plural(d.tagsRemoved.length, "tag")} removed`);
  return out;
}

/** One file's activity on one day, or one batch: a row in the timeline and in Day view. */
export interface Card {
  id: string;
  day: string;
  t: number;
  kind: Kind | "batch";
  path: string | null;
  oldPath?: string | null;
  /** Number of files in a batch. */
  count?: number;
  title: string;
  folder: string;
  /** A batch has the tags of all its files, the most common first. */
  tags: string[];
  delta: Delta;
  /** Words added and removed by creating and editing, when there were any. */
  diff?: WordDiff;
  est: boolean;
  units: Unit[];
}

const KIND_RANK: Record<Kind, number> = { deleted: 5, created: 4, moved: 3, renamed: 2, edited: 1 };

/**
 * Words added and removed by an event. `exact` is false when only the net change is known,
 * because the text before the change was not in memory (Sync, another app, Obsidian closed).
 */
export interface WordDiff {
  add: number;
  del: number;
  exact: boolean;
}

/** Word counts of one record. Only creating and editing change words. */
export function recordDiff(r: ActivityRecord): WordDiff | undefined {
  if (r.est || (r.kind !== "created" && r.kind !== "edited")) return undefined;
  const add = r.delta?.wordsAdded ?? 0;
  const del = r.delta?.wordsRemoved ?? 0;
  if (!add && !del) return undefined;
  return { add, del, exact: r.kind === "created" || !!r.wordsExact };
}

const unitRecords = (u: Unit): ActivityRecord[] => (u.type === "batch" ? u.recs : [u.rec]);

/** Adds up the word counts of several records; one net-only count makes the sum net-only. */
export function sumDiffs(recs: ActivityRecord[]): WordDiff | undefined {
  let out: WordDiff | undefined;
  for (const r of recs) {
    const d = recordDiff(r);
    if (!d) continue;
    if (!out) out = { ...d };
    else out = { add: out.add + d.add, del: out.del + d.del, exact: out.exact && d.exact };
  }
  return out;
}

/** Number of words a change is about: added and removed together, or the net change. */
export function diffSize(d: WordDiff | undefined): number {
  if (!d) return 0;
  return d.exact ? d.add + d.del : Math.abs(d.add - d.del);
}

/** A file's name as Obsidian shows it: without .md, and hidden when it was recorded in privacy mode. */
export function cardTitle(path: string | null): string {
  return path === null ? "File name hidden" : baseName(path).replace(/\.md$/i, "");
}

function byFrequency(xs: string[]): string[] {
  const m = new Map<string, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
}

/** Builds the per-file cards for one day from that day's units. */
export function cardsForDay(day: string, units: Unit[]): Card[] {
  const cards: Card[] = [];
  const byFile = new Map<string, Card>();
  for (const u of units) {
    if (u.type === "batch") {
      cards.push({
        id: u.id,
        day,
        t: u.t,
        kind: "batch",
        path: null,
        count: u.recs.length,
        title: batchTitle(u),
        folder: byFrequency(u.recs.map((r) => r.folder))[0] ?? "",
        tags: byFrequency(u.recs.flatMap((r) => r.tags)),
        delta: u.recs.reduce((d, r) => mergeDelta(d, r.delta ?? emptyDelta()), emptyDelta()),
        est: false,
        units: [u],
      });
      continue;
    }
    const r = u.rec;
    const lookup = r.kind === "renamed" || r.kind === "moved" ? r.oldPath : r.path;
    let card = lookup ? byFile.get(lookup) : undefined;
    if (card && !!card.est !== !!r.est) card = undefined;
    if (!card) {
      card = { id: "c" + r.id, day, t: r.t, kind: r.kind, path: r.path, title: "", folder: r.folder, tags: r.tags, delta: emptyDelta(), est: !!r.est, units: [] };
      cards.push(card);
    } else if (lookup) {
      byFile.delete(lookup);
    }
    card.units.push(u);
    if (KIND_RANK[r.kind] >= KIND_RANK[card.kind as Kind]) card.kind = r.kind;
    if ((r.kind === "renamed" || r.kind === "moved") && card.oldPath === undefined) card.oldPath = r.oldPath;
    card.path = r.path;
    card.folder = r.folder;
    if (r.tags.length || !card.tags.length) card.tags = r.tags;
    if (r.delta) card.delta = mergeDelta(card.delta, r.delta);
    if (r.path) byFile.set(r.path, card);
  }
  for (const c of cards) {
    if (c.kind !== "batch") c.title = cardTitle(c.path);
    c.diff = sumDiffs(c.units.flatMap(unitRecords));
  }
  return cards;
}

/** "Renamed from Buffers", "Moved to Methods", "Deleted, had 1,240 words"; empty for other changes. */
export function moveNote(r: { kind: Kind | "batch"; path: string | null; oldPath?: string | null; lastWords?: number }): string {
  if (r.kind === "deleted") return r.lastWords ? `Deleted, had ${plural(r.lastWords, "word")}` : "Deleted";
  if (r.kind !== "renamed" && r.kind !== "moved") return "";
  if (!r.path || !r.oldPath) return r.kind === "moved" ? "Moved" : "Renamed";
  const from = cardTitle(r.oldPath);
  const renamed = from === cardTitle(r.path) ? "" : `renamed from ${from}`;
  if (r.kind === "renamed") return `Renamed from ${from}`;
  return [`Moved to ${folderLabel(parentFolder(r.path))}`, renamed].filter(Boolean).join(", ");
}

/** What happened to a card's file besides being written, or where a batch happened. */
export function cardNote(c: Card): string {
  if (c.est) return "Estimated";
  const u = c.units[c.units.length - 1];
  if (u.type === "batch") return batchSummary(u);
  const last = c.units.flatMap(unitRecords).filter((r) => r.kind === "deleted").pop();
  return moveNote({ kind: c.kind, path: c.path, oldPath: c.oldPath, lastWords: last?.lastWords });
}

/** Tasks, links and tags a card's file gained or lost, and what followed from the change. */
export function cardFacts(c: Card): string[] {
  const recs = c.units.flatMap(unitRecords);
  const links = recs.reduce((n, r) => n + (r.linkUpdates ?? 0), 0);
  const out = deltaParts(c.delta);
  if (links) out.push(`${plural(links, "link")} updated in other notes`);
  if (c.kind !== "batch" && recs.some((r) => r.ext)) out.push("changed outside the editor");
  return out;
}

/** Kinds of change as the filter and the summary panel list them. */
export type EventGroup = "created" | "edited" | "deleted" | "moved" | "batch";

export const EVENT_GROUPS: { key: EventGroup; label: string }[] = [
  { key: "created", label: "Created" },
  { key: "edited", label: "Edited" },
  { key: "deleted", label: "Deleted" },
  { key: "moved", label: "Renamed or moved" },
  { key: "batch", label: "Batch" },
];

/** The kind of each event of a card: a note created and edited later the same day has one of both. */
export function eventGroups(c: Card): EventGroup[] {
  return c.units.map((u) => (u.type === "batch" ? "batch" : u.rec.kind === "renamed" || u.rec.kind === "moved" ? "moved" : u.rec.kind));
}

/** One file or batch on the hour axis of Day view, in minutes since midnight. */
export interface TimeSpan {
  from: number;
  to: number;
}

/**
 * When a card's file was worked on. Creating a note and the first edits after it are one stretch:
 * anything closer together than the merge interval is joined.
 */
export function cardSpans(c: Card, mergeMinutes: number): TimeSpan[] {
  if (c.est) return [];
  const out: TimeSpan[] = [];
  for (const u of c.units) {
    const end = u.type === "batch" ? u.end : (u.rec.end ?? u.t);
    const from = minuteOfDay(u.t);
    // a session that runs past midnight ends with its day
    const to = dayKey(end) === c.day ? Math.max(from, minuteOfDay(end)) : 24 * 60;
    const last = out[out.length - 1];
    if (last && from - last.to <= mergeMinutes) last.to = Math.max(last.to, to);
    else out.push({ from, to });
  }
  return out;
}

// ---------- topics ----------

/** A tag and, with nested tags on, the tags it is nested in: #a/b/c gives #a/b/c, #a/b and #a. */
function withParents(tag: string, nested: boolean): string[] {
  const out = [tag];
  if (nested) for (let i = tag.lastIndexOf("/"); i > 0; i = tag.lastIndexOf("/", i - 1)) out.push(tag.slice(0, i));
  return out;
}

/**
 * Topics a card belongs to, for counts and filters: its tags (or none) or its top-level folder.
 * A batch belongs to the topics of all its files.
 */
export function cardTopics(c: Card, source: TopicSource, nested: boolean): string[] {
  const out = new Set<string>();
  const add = (tags: string[], folder: string): void => {
    if (source === "folders") out.add(folder);
    else if (!tags.length) out.add(NO_TAG);
    else for (const t of tags) for (const k of withParents(t, nested)) out.add(k);
  };
  if (c.kind === "batch") for (const r of c.units.flatMap(unitRecords)) add(r.tags, r.folder);
  else add(c.tags, c.folder);
  return [...out];
}

/** Whether a card stands for writing: a file created or edited, not deleted later that day. */
export function isWritten(c: Card): boolean {
  return c.kind !== "batch" && c.kind !== "deleted" && c.units.some((u) => u.type === "single" && (u.rec.kind === "created" || u.rec.kind === "edited"));
}

/**
 * The topic whose files changed by the most words on a day, with a close second, and whether
 * there were others. Without word counts every file weighs the same.
 */
export function topTopics(cards: Card[], source: TopicSource, nested: boolean): { top: string[]; more: boolean } {
  const written = cards.filter(isWritten);
  const known = written.some((c) => diffSize(c.diff));
  const sum = new Map<string, number>();
  for (const c of written) {
    // with nested tags on, a nested tag is part of its outermost tag
    const keys = source === "folders" ? [c.folder] : c.tags.length ? [...new Set(c.tags.map((t) => (nested ? t.split("/")[0] : t)))] : [NO_TAG];
    for (const k of keys) sum.set(k, (sum.get(k) ?? 0) + (known ? diffSize(c.diff) : 1));
  }
  const all = [...sum].sort((a, b) => b[1] - a[1]);
  const top = all.filter((e, i) => i === 0 || (i === 1 && e[1] >= all[0][1] * 0.6)).map((e) => e[0]);
  return { top, more: all.length > top.length };
}

/** What a day was mostly about, as words and tags or folders. */
export function dayTopicParts(cards: Card[], source: TopicSource, nested: boolean): (string | { topic: string })[] {
  const { top, more } = topTopics(cards, source, nested);
  if (!top.length) return ["Nothing written by hand"];
  const none = source === "tags" ? "notes without a tag" : "the vault root";
  const out = top.flatMap((k, i) => [...(i ? [" and "] : []), k ? { topic: k } : none]);
  if (more) out.unshift("Mostly ");
  return out.map((p, i) => (i === 0 && typeof p === "string" ? p[0].toUpperCase() + p.slice(1) : p));
}

/** The same as one text. */
export function dayTopic(cards: Card[], source: TopicSource, nested: boolean): string {
  return dayTopicParts(cards, source, nested).map((p) => (typeof p === "string" ? p : p.topic)).join("");
}

/** Days in one line. Words are kept apart so they can be drawn in green and red. */
export interface DaySum {
  before: string;
  add: number;
  del: number;
  after: string;
}

export function daySum(cards: Card[], ...more: string[]): DaySum {
  const single = cards.filter((c) => c.kind !== "batch");
  // over a week or a month a file counts once, however many days it was changed on
  const files = (cs: Card[]): number => new Set(cs.map((c) => c.path ?? c.id)).size;
  const notes = files(single.filter((c) => isNote(c.path)));
  const other = files(single.filter((c) => !isNote(c.path)));
  const batched = cards.reduce((n, c) => n + (c.count ?? 0), 0);
  const fresh = files(single.filter((c) => c.kind === "created"));
  const st = dayStats(cards.flatMap((c) => c.units));
  const list = (parts: (string | false)[]): string => parts.filter(Boolean).join(", ");
  return {
    before: list([notes > 0 && plural(notes, "note"), other > 0 && plural(other, notes ? "other file" : "file"), batched > 0 && `${fmtNum(batched)} in ${cards.length - single.length === 1 ? "a batch" : "batches"}`, fresh > 0 && `${fmtNum(fresh)} new`]),
    add: st.wordsAdded,
    del: st.wordsRemoved,
    after: list([st.tasksDone > 0 && `${plural(st.tasksDone, "task")} done`, ...more]),
  };
}

/** A day's cards, what was written first and the largest change at the top; changes without a size run from the newest. */
export function bySize(cards: Card[]): Card[] {
  const rank = (c: Card): number => (isWritten(c) ? 0 : 1);
  return [...cards].sort((a, b) => rank(a) - rank(b) || (rank(a) ? 0 : diffSize(b.diff) - diffSize(a.diff)) || b.t - a.t);
}

/** Records indexed by local day, with units and cards built on demand. */
export class DayIndex {
  readonly byDay = new Map<string, ActivityRecord[]>();
  readonly days: string[];
  private unitCache = new Map<string, Unit[]>();
  private cardCache = new Map<string, Card[]>();
  private topicCache = new Map<string, Map<string, number>>();
  private scale: number | null = null;

  constructor(records: ActivityRecord[]) {
    for (const r of records) {
      const k = dayKey(r.t);
      let a = this.byDay.get(k);
      if (!a) this.byDay.set(k, (a = []));
      a.push(r);
    }
    for (const a of this.byDay.values()) a.sort((x, y) => x.t - y.t);
    this.days = [...this.byDay.keys()].sort();
  }

  /** Every topic with its number of cards, the busiest first and "No tag" last. */
  topics(source: TopicSource, nested: boolean): Map<string, number> {
    const id = `${source}|${nested}`;
    let m = this.topicCache.get(id);
    if (!m) {
      const n = new Map<string, number>();
      for (const d of this.days) for (const c of this.cards(d)) for (const k of cardTopics(c, source, nested)) n.set(k, (n.get(k) ?? 0) + 1);
      const last = (k: string): number => (source === "tags" && k === NO_TAG ? 1 : 0);
      m = new Map([...n].sort((a, b) => last(a[0]) - last(b[0]) || b[1] - a[1] || a[0].localeCompare(b[0])));
      this.topicCache.set(id, m);
    }
    return m;
  }

  /**
   * Words that fill a whole bar: the 95th percentile of all changes to single files, so that one
   * pasted book does not shrink every other bar to nothing.
   */
  fullBar(): number {
    if (this.scale === null) {
      const sizes: number[] = [];
      for (const d of this.days) for (const c of this.cards(d)) if (c.kind !== "batch" && diffSize(c.diff)) sizes.push(diffSize(c.diff));
      sizes.sort((a, b) => a - b);
      this.scale = Math.max(1, sizes[Math.max(0, Math.ceil(sizes.length * 0.95) - 1)] ?? 1);
    }
    return this.scale;
  }

  records(day: string): ActivityRecord[] {
    return this.byDay.get(day) ?? [];
  }

  units(day: string): Unit[] {
    let u = this.unitCache.get(day);
    if (!u) {
      u = groupUnits(this.records(day));
      this.unitCache.set(day, u);
    }
    return u;
  }

  cards(day: string): Card[] {
    let c = this.cardCache.get(day);
    if (!c) {
      c = cardsForDay(day, this.units(day));
      this.cardCache.set(day, c);
    }
    return c;
  }

  hasLive(day: string): boolean {
    return this.records(day).some((r) => !r.est);
  }

  first(): string | null {
    return this.days[0] ?? null;
  }

  /** Nearest day with activity before (dir -1) or after (dir 1) the given day. */
  neighbour(day: string, dir: 1 | -1): string | null {
    if (dir < 0) {
      for (let i = this.days.length - 1; i >= 0; i--) if (this.days[i] < day) return this.days[i];
    } else {
      for (const d of this.days) if (d > day) return d;
    }
    return null;
  }

  /** Consecutive days with recorded (not estimated) activity, ending on `day`. */
  streak(day: string): { n: number; from: string; to: string } {
    let n = 0;
    let d = day;
    while (this.hasLive(d)) {
      n++;
      d = addDays(d, -1);
    }
    return { n, from: addDays(day, -(n - 1)), to: day };
  }

  /** The most recent streak that ended before `day`. */
  lastStreakBefore(day: string): { n: number; from: string; to: string } | null {
    for (let i = this.days.length - 1; i >= 0; i--) {
      const d = this.days[i];
      if (d < day && this.hasLive(d)) return this.streak(d);
    }
    return null;
  }
}

export interface DayStats {
  events: number;
  batches: number;
  files: number;
  filesByHand: number;
  wordsAdded: number;
  wordsRemoved: number;
  tasksDone: number;
  tasksAdded: number;
  linksAdded: number;
  linksRemoved: number;
  tagsAdded: number;
  tagsRemoved: number;
  sessions: number;
  structural: number;
  estimatedOnly: boolean;
  estFiles: number;
}

export function dayStats(units: Unit[]): DayStats {
  const s: DayStats = {
    events: 0, batches: 0, files: 0, filesByHand: 0, wordsAdded: 0, wordsRemoved: 0, tasksDone: 0, tasksAdded: 0,
    linksAdded: 0, linksRemoved: 0, tagsAdded: 0, tagsRemoved: 0, sessions: 0, structural: 0, estimatedOnly: false, estFiles: 0,
  };
  const files = new Set<string>();
  const hand = new Set<string>();
  const estFiles = new Set<string>();
  let live = 0;
  const addDelta = (d: Delta | undefined): void => {
    if (!d) return;
    s.wordsAdded += d.wordsAdded;
    s.wordsRemoved += d.wordsRemoved;
    s.tasksDone += d.tasksDone;
    s.tasksAdded += d.tasksAdded;
    s.linksAdded += d.linksAdded;
    s.linksRemoved += d.linksRemoved;
    s.tagsAdded += d.tagsAdded.length;
    s.tagsRemoved += d.tagsRemoved.length;
  };
  for (const u of units) {
    if (u.type === "batch") {
      live++;
      s.events++;
      s.batches++;
      if (u.op !== "edited") s.structural++;
      for (const r of u.recs) {
        files.add(r.path ?? r.id);
        addDelta(r.delta);
      }
      continue;
    }
    const r = u.rec;
    if (r.est) {
      estFiles.add(r.path ?? r.id);
      continue;
    }
    live++;
    s.events++;
    files.add(r.path ?? r.id);
    hand.add(r.path ?? r.id);
    if (r.kind === "edited") s.sessions++;
    else s.structural++;
    addDelta(r.delta);
  }
  s.files = files.size;
  s.filesByHand = hand.size;
  s.estFiles = estFiles.size;
  s.estimatedOnly = live === 0 && estFiles.size > 0;
  return s;
}

export const METRICS = [
  { id: "total", label: "Total activity", one: "event", unit: "events", knownForEstimates: true },
  { id: "files", label: "Files touched", one: "file touched", unit: "files touched", knownForEstimates: true },
  { id: "words", label: "Words added", one: "word added", unit: "words added", knownForEstimates: false },
  { id: "sessions", label: "Edit sessions", one: "edit session", unit: "edit sessions", knownForEstimates: false },
  { id: "structural", label: "Create, delete, rename", one: "create, delete or rename", unit: "creates, deletes and renames", knownForEstimates: true },
  { id: "tasks", label: "Tasks completed", one: "task completed", unit: "tasks completed", knownForEstimates: false },
] as const;
export type MetricId = (typeof METRICS)[number]["id"];

export function metricValue(s: DayStats, m: MetricId): number {
  if (s.estimatedOnly) {
    if (m === "total" || m === "files") return s.estFiles;
    if (m === "structural") return s.estFiles;
    return 0;
  }
  switch (m) {
    case "total": return s.events;
    case "files": return s.files;
    case "words": return s.wordsAdded;
    case "sessions": return s.sessions;
    case "structural": return s.structural;
    case "tasks": return s.tasksDone;
  }
}

/** Quartile thresholds of a metric's non-zero days. */
export function quartiles(values: number[]): [number, number, number] {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (!v.length) return [1, 1, 1];
  const q = (p: number): number => v[Math.min(v.length - 1, Math.floor(p * v.length))];
  return [q(0.25), q(0.5), q(0.75)];
}

export function heatLevel(v: number, th: [number, number, number]): number {
  if (v <= 0) return 0;
  if (v <= th[0]) return 1;
  if (v <= th[1]) return 2;
  if (v <= th[2]) return 3;
  return 4;
}
