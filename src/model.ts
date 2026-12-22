import { addDays, dayKey, daysBetween, fmtNum, plural } from "./dates";
import { baseName, parentFolder } from "./log";
import { changeAmount, emptyDelta, mergeDelta } from "./stats";
import type { ActivityRecord, Delta, Kind, LaneSource } from "./types";

/** Lane and filter key for files without any tag (in tag mode). */
export const NO_TAG = "";

/** Display name of a tag key. */
export function tagLabel(key: string): string {
  return key === NO_TAG ? "No tag" : key;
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

export function batchTitle(u: Extract<Unit, { type: "batch" }>): string {
  const n = fmtNum(u.recs.length);
  if (u.sync) return `Sync updated ${n} files`;
  switch (u.op) {
    case "created": return `Created ${n} files`;
    case "edited": return `Edited ${n} files`;
    case "deleted": return `Deleted ${n} files`;
    case "renamed": return `Renamed ${n} files`;
    case "moved": return `Moved ${n} files`;
  }
}

function commonFolder(paths: string[]): string | null {
  if (!paths.length) return null;
  const first = paths[0];
  return paths.every((p) => p === first) ? first : null;
}

export function folderLabel(folder: string): string {
  return folder ? folder + "/" : "Vault root";
}

export function batchSummary(u: Extract<Unit, { type: "batch" }>): string {
  if (u.sync) return "Changes to files not open in the editor (Sync or another app)";
  if (u.op === "moved" || u.op === "renamed") {
    const from = commonFolder(u.recs.map((r) => (r.oldPath ? parentFolder(r.oldPath) : "?")));
    const to = commonFolder(u.recs.map((r) => (r.path ? parentFolder(r.path) : "?")));
    if (from !== null && to !== null && from !== "?" && to !== "?") return `${folderLabel(from)} → ${folderLabel(to)}`;
  }
  const folders = commonFolder(u.recs.map((r) => (r.path ? parentFolder(r.path) : "?")));
  if (folders !== null && folders !== "?") return `In ${folderLabel(folders)}`;
  return `${fmtNum(new Set(u.recs.map((r) => r.folder)).size)} folders`;
}

/** Text pieces describing a delta: "+640 words", "2 tasks done"... */
export function deltaParts(d: Delta | undefined, withTagNames = false, skipWords = false): string[] {
  if (!d) return [];
  const out: string[] = [];
  if (!skipWords && d.wordsAdded) out.push(`+${plural(d.wordsAdded, "word")}`);
  if (!skipWords && d.wordsRemoved) out.push(`−${plural(d.wordsRemoved, "word")}`);
  if (d.tasksDone) out.push(`${plural(d.tasksDone, "task")} done`);
  if (d.tasksAdded) out.push(`${plural(d.tasksAdded, "task")} added`);
  if (d.linksAdded) out.push(`+${plural(d.linksAdded, "link")}`);
  if (d.linksRemoved) out.push(`−${plural(d.linksRemoved, "link")}`);
  if (d.tagsAdded.length) out.push(`+${plural(d.tagsAdded.length, "tag")}` + (withTagNames ? ": " + d.tagsAdded.join(" ") : ""));
  if (d.tagsRemoved.length) out.push(`−${plural(d.tagsRemoved.length, "tag")}` + (withTagNames ? ": " + d.tagsRemoved.join(" ") : ""));
  return out;
}

/** One file's activity on one day, as drawn on the timeline: one dot per lane and one card. */
export interface Card {
  id: string;
  day: string;
  t: number;
  kind: Kind | "batch";
  /** Operation of a batch. */
  op?: Kind;
  sync?: boolean;
  count?: number;
  path: string | null;
  oldPath?: string | null;
  title: string;
  summary: string;
  folder: string;
  tags: string[];
  delta: Delta;
  /** Words added and removed, for created, edited and deleted cards. */
  diff?: WordDiff;
  amount: number;
  est: boolean;
  /** 0 small, 1 medium, 2 large, 3 batch */
  size: number;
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

/** Word counts for one record: created +N −0, deleted +0 −N, edited from its delta. */
export function recordDiff(r: ActivityRecord): WordDiff | undefined {
  if (r.est) return undefined;
  if (r.kind === "created") return { add: r.delta?.wordsAdded ?? 0, del: 0, exact: true };
  if (r.kind === "deleted") return { add: 0, del: r.lastWords ?? 0, exact: true };
  if (r.kind === "edited") return { add: r.delta?.wordsAdded ?? 0, del: r.delta?.wordsRemoved ?? 0, exact: !!r.wordsExact };
  return undefined;
}

function cardDiff(c: Card): WordDiff | undefined {
  if (c.est || c.kind === "batch" || c.kind === "renamed" || c.kind === "moved") return undefined;
  const out: WordDiff = { add: 0, del: 0, exact: true };
  for (const u of c.units) {
    if (u.type !== "single") continue;
    const d = recordDiff(u.rec);
    if (!d) continue;
    out.add += d.add;
    out.del += d.del;
    if (!d.exact) out.exact = false;
  }
  return out;
}

export function cardTitle(path: string | null): string {
  return path ? baseName(path) : "File name hidden";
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
        op: u.op,
        sync: u.sync,
        count: u.recs.length,
        path: null,
        title: batchTitle(u),
        summary: batchSummary(u),
        folder: mostCommon(u.recs.map((r) => r.folder)),
        tags: [],
        delta: u.recs.reduce((d, r) => mergeDelta(d, r.delta ?? emptyDelta()), emptyDelta()),
        amount: 0,
        est: false,
        size: 3,
        units: [u],
      });
      continue;
    }
    const r = u.rec;
    const lookup = r.kind === "renamed" || r.kind === "moved" ? r.oldPath : r.path;
    let card = lookup ? byFile.get(lookup) : undefined;
    if (card && !!card.est !== !!r.est) card = undefined;
    if (!card) {
      card = {
        id: "c" + r.id,
        day,
        t: r.t,
        kind: r.kind,
        path: r.path,
        title: "",
        summary: "",
        folder: r.folder,
        tags: r.tags,
        delta: emptyDelta(),
        amount: 0,
        est: !!r.est,
        size: 0,
        units: [],
      };
      cards.push(card);
    } else if (lookup) {
      byFile.delete(lookup);
    }
    card.units.push(u);
    if (KIND_RANK[r.kind] >= KIND_RANK[card.kind as Kind]) {
      card.kind = r.kind;
      if (r.kind === "renamed" || r.kind === "moved") card.oldPath = card.oldPath ?? r.oldPath;
    }
    if ((r.kind === "renamed" || r.kind === "moved") && card.oldPath === undefined) card.oldPath = r.oldPath;
    card.path = r.path;
    card.folder = r.folder;
    if (r.tags.length || !card.tags.length) card.tags = r.tags;
    if (r.delta) card.delta = mergeDelta(card.delta, r.delta);
    if (r.path) byFile.set(r.path, card);
  }
  for (const c of cards) {
    if (c.kind === "batch") continue;
    c.title = cardTitle(c.path);
    c.amount = changeAmount(c.delta);
    c.diff = cardDiff(c);
    c.summary = cardSummary(c);
  }
  return cards;
}

function mostCommon(xs: string[]): string {
  const m = new Map<string, number>();
  let best = xs[0] ?? "";
  let n = 0;
  for (const x of xs) {
    const c = (m.get(x) ?? 0) + 1;
    m.set(x, c);
    if (c > n) {
      n = c;
      best = x;
    }
  }
  return best;
}

export function cardSummary(c: Card): string {
  if (c.est) return c.kind === "created" ? "Created · from file date" : "Last modified · from file date";
  if (c.kind === "deleted") {
    if (c.diff) return "Deleted";
    const r = c.units[c.units.length - 1];
    const words = r.type === "single" ? r.rec.lastWords : undefined;
    return words ? `Deleted · had ${plural(words, "word")}` : "Deleted";
  }
  if (c.kind === "renamed" || c.kind === "moved") {
    if (c.path && c.oldPath) {
      if (c.kind === "renamed") return `${c.oldPath} → ${c.path}`;
      return `${folderLabel(parentFolder(c.oldPath))} → ${folderLabel(parentFolder(c.path))}`;
    }
    return c.kind === "renamed" ? "Renamed" : "Moved";
  }
  // with word counts in front of the summary, the summary leaves words out
  const parts = deltaParts(c.delta, false, !!c.diff);
  if (parts.length) return parts.join(" · ");
  if (c.diff) return c.kind === "created" ? "New file" : "";
  return c.kind === "created" ? "New file" : "Saved, no countable change";
}

/** A card for one unit on its own, as Day view and Day detail show them. */
export function unitCard(day: string, u: Unit, th: [number, number]): Card {
  const c = cardsForDay(day, [u])[0];
  if (c.kind !== "batch") c.size = sizeFor(c.amount, th);
  return c;
}

/** Sorts amounts into thirds: lower third small, top third large. */
export function sizeThresholds(amounts: number[]): [number, number] {
  const a = amounts.filter((x) => x > 0).sort((x, y) => x - y);
  if (!a.length) return [0, 0];
  const at = (p: number): number => a[Math.max(0, Math.min(a.length - 1, Math.ceil(p * a.length) - 1))];
  return [at(1 / 3), at(2 / 3)];
}

export function sizeFor(amount: number, th: [number, number]): number {
  if (amount <= 0 || amount <= th[0]) return 0;
  if (amount <= th[1]) return 1;
  return 2;
}

/** Records indexed by local day, with units and cards built on demand. */
export class DayIndex {
  readonly byDay = new Map<string, ActivityRecord[]>();
  readonly days: string[];
  private unitCache = new Map<string, Unit[]>();
  private cardCache = new Map<string, Card[]>();
  readonly thresholds: [number, number];
  readonly allTags: Map<string, number>;
  readonly allFolders: Map<string, number>;

  constructor(records: ActivityRecord[]) {
    for (const r of records) {
      const k = dayKey(r.t);
      let a = this.byDay.get(k);
      if (!a) this.byDay.set(k, (a = []));
      a.push(r);
    }
    for (const a of this.byDay.values()) a.sort((x, y) => x.t - y.t);
    this.days = [...this.byDay.keys()].sort();
    const amounts: number[] = [];
    this.allTags = new Map();
    this.allFolders = new Map();
    for (const d of this.days) {
      for (const c of this.cards(d)) {
        if (!c.est && c.kind !== "batch") amounts.push(c.amount);
      }
    }
    for (const r of records) {
      if (!r.tags.length) this.allTags.set(NO_TAG, (this.allTags.get(NO_TAG) ?? 0) + 1);
      for (const t of r.tags) this.allTags.set(t, (this.allTags.get(t) ?? 0) + 1);
      this.allFolders.set(r.folder, (this.allFolders.get(r.folder) ?? 0) + 1);
    }
    this.thresholds = sizeThresholds(amounts);
    for (const d of this.days) for (const c of this.cards(d)) if (c.kind !== "batch") c.size = sizeFor(c.amount, this.thresholds);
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
  { id: "total", label: "Total activity", unit: "events", knownForEstimates: true },
  { id: "files", label: "Files touched", unit: "files touched", knownForEstimates: true },
  { id: "words", label: "Words added", unit: "words added", knownForEstimates: false },
  { id: "sessions", label: "Edit sessions", unit: "edit sessions", knownForEstimates: false },
  { id: "structural", label: "Create / delete / rename", unit: "creates, deletes and renames", knownForEstimates: true },
  { id: "tasks", label: "Tasks completed", unit: "tasks completed", knownForEstimates: false },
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

/** Lane indices a record or card belongs to. */
/**
 * How a file is matched to lanes: by top-level folder, by exact tag, or by tag including nested
 * tags (a lane for #a also takes #a/b).
 */
export type LaneMatch = LaneSource | "nested";

export function laneMatch(source: LaneSource, nested: boolean): LaneMatch {
  return source === "tags" && nested ? "nested" : source;
}

/** Whether tag `t` belongs to a lane for `key`. */
export function tagInLane(t: string, key: string, nested: boolean): boolean {
  return t === key || (nested && t.startsWith(key + "/"));
}

export function laneIndices(tags: string[], folder: string, laneKeys: string[], source: LaneMatch): number[] {
  if (source === "folders") {
    const i = laneKeys.indexOf(folder);
    return i >= 0 ? [i] : [];
  }
  const out: number[] = [];
  laneKeys.forEach((k, i) => {
    if (k === NO_TAG ? tags.length === 0 : tags.some((t) => tagInLane(t, k, source === "nested"))) out.push(i);
  });
  return out;
}

/** Picks up to `max` most-used keys from a count map. */
export function topKeys(counts: Map<string, number>, max: number): string[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map((e) => e[0]);
}

/** Weekly file counts per lane, oldest first, for the mini bar charts. */
export function weeklyBars(index: DayIndex, laneKeys: string[], source: LaneMatch, endDay: string, weeks: number): number[][] {
  const out = laneKeys.map(() => new Array<number>(weeks).fill(0));
  const start = addDays(endDay, -(weeks * 7 - 1));
  for (const d of index.days) {
    if (d < start || d > endDay) continue;
    const w = Math.floor(daysBetween(start, d) / 7);
    for (const c of index.cards(d)) {
      if (c.est) continue;
      const n = c.kind === "batch" ? (c.count ?? 1) : 1;
      const lanes = c.kind === "batch" ? batchLanes(c, laneKeys, source) : laneIndices(c.tags, c.folder, laneKeys, source);
      for (const l of lanes) out[l][w] += n;
    }
  }
  return out;
}

/** Lanes of a batch card: the lanes its files belong to. */
export function batchLanes(c: Card, laneKeys: string[], source: LaneMatch): number[] {
  const set = new Set<number>();
  for (const u of c.units) {
    if (u.type !== "batch") continue;
    for (const r of u.recs) for (const l of laneIndices(r.tags, r.folder, laneKeys, source)) set.add(l);
  }
  return [...set].sort((a, b) => a - b);
}

export function cardLanes(c: Card, laneKeys: string[], source: LaneMatch): number[] {
  return c.kind === "batch" ? batchLanes(c, laneKeys, source) : laneIndices(c.tags, c.folder, laneKeys, source);
}
