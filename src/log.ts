import { diffStats, EMPTY_STATS, emptyDelta, hashPath, isEmptyDelta, mergeDelta, normalizeTag } from "./stats";
import type { ActivityRecord, FileStats, Kind, LogData, Settings, SnapshotEntry } from "./types";

export function topFolder(path: string): string {
  const i = path.indexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

export function parentFolder(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

export function baseName(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? path : path.slice(i + 1);
}

export function emptyLog(now: number): LogData {
  return { version: 1, trackingStart: now, lastSeen: now, records: [], snapshots: {} };
}

/** Repairs a log read from disk so later code can rely on its shape. */
export function sanitizeLog(raw: unknown, now: number): LogData {
  if (!raw || typeof raw !== "object") return emptyLog(now);
  const r = raw as Partial<LogData>;
  return {
    version: 1,
    trackingStart: typeof r.trackingStart === "number" ? r.trackingStart : now,
    lastSeen: typeof r.lastSeen === "number" ? r.lastSeen : now,
    records: Array.isArray(r.records) ? r.records.filter((x) => x && typeof x.t === "number" && typeof x.kind === "string") : [],
    snapshots: r.snapshots && typeof r.snapshots === "object" ? r.snapshots : {},
  };
}

export interface RecordOptions {
  /** The change came from outside the editor (Sync, another app, or while Obsidian was closed). */
  ext?: boolean;
  /** Words added and removed, from comparing the text before and after. Without it only the net change is known. */
  words?: { added: number; removed: number };
  /**
   * `words` compare the text at the start of the open edit session with the text now, so they
   * replace the session's word counts instead of adding to them. A typo that was saved and then
   * fixed within the session then cancels out.
   */
  wordsSinceStart?: boolean;
}

let idCounter = 0;
export function newId(t: number): string {
  idCounter = (idCounter + 1) % 1679616;
  return t.toString(36) + idCounter.toString(36).padStart(4, "0");
}

/**
 * The activity log and the rules for turning vault events into records.
 * It has no Obsidian dependency so it can be tested on its own.
 */
export class ActivityLog {
  data: LogData;
  private sessions = new Map<string, ActivityRecord>();
  private getSettings: () => Settings;
  onChange: () => void = () => {};

  constructor(data: LogData, getSettings: () => Settings) {
    this.data = data;
    this.getSettings = getSettings;
  }

  get records(): ActivityRecord[] {
    return this.data.records;
  }

  snapshot(path: string): SnapshotEntry | undefined {
    return this.data.snapshots[hashPath(path)];
  }

  setSnapshot(path: string, stats: FileStats, mtime: number): void {
    this.data.snapshots[hashPath(path)] = { ...stats, mtime };
  }

  dropSnapshot(path: string): void {
    delete this.data.snapshots[hashPath(path)];
  }

  isExcluded(path: string, tags: string[]): boolean {
    const s = this.getSettings();
    for (const f of s.excludedFolders) {
      const folder = f.replace(/^\/+|\/+$/g, "");
      if (!folder) continue;
      if (path === folder || path.startsWith(folder + "/")) return true;
    }
    if (s.excludedTags.length && tags.length) {
      const ex = new Set(s.excludedTags.map(normalizeTag));
      for (const t of tags) {
        if (ex.has(t)) return true;
        // a nested tag (#private/x) is excluded by its parent (#private)
        for (const e of ex) if (t.startsWith(e + "/")) return true;
      }
    }
    return false;
  }

  private storedPath(path: string): string | null {
    return this.getSettings().privacy ? null : path;
  }

  private push(rec: ActivityRecord): ActivityRecord {
    const recs = this.data.records;
    // keep records sorted by start time; live events nearly always append
    if (!recs.length || recs[recs.length - 1].t <= rec.t) recs.push(rec);
    else {
      let i = recs.length - 1;
      while (i >= 0 && recs[i].t > rec.t) i--;
      recs.splice(i + 1, 0, rec);
    }
    this.onChange();
    return rec;
  }

  private base(kind: Kind, path: string, t: number, tags: string[], opts?: RecordOptions): ActivityRecord {
    const rec: ActivityRecord = { id: newId(t), t, kind, path: this.storedPath(path), folder: topFolder(path), tags };
    if (opts?.ext) rec.ext = true;
    return rec;
  }

  recordCreate(path: string, t: number, stats: FileStats | null, mtime: number, opts?: RecordOptions): ActivityRecord | null {
    const s = stats ?? EMPTY_STATS;
    if (stats) this.setSnapshot(path, s, mtime);
    if (this.isExcluded(path, s.tags)) return null;
    const rec = this.base("created", path, t, s.tags, opts);
    const d = diffStats(EMPTY_STATS, s);
    if (!isEmptyDelta(d)) rec.delta = d;
    return this.push(rec);
  }

  /** The edit session a save of `path` at `t` would join, if any. */
  openSession(path: string, t: number, ext: boolean): ActivityRecord | null {
    const open = this.sessions.get(hashPath(path));
    const mergeMs = Math.max(1, this.getSettings().mergeMinutes) * 60000;
    if (open && open.kind === "edited" && !ext && !open.ext && t - (open.end ?? open.t) <= mergeMs && t >= open.t) return open;
    return null;
  }

  recordModify(path: string, t: number, stats: FileStats | null, mtime: number, opts?: RecordOptions): ActivityRecord | null {
    const prev = this.snapshot(path);
    const tags = stats?.tags ?? prev?.tags ?? [];
    if (stats) this.setSnapshot(path, stats, mtime);
    if (this.isExcluded(path, tags)) return null;
    const delta = stats && prev ? diffStats(prev, stats) : stats ? diffStats(EMPTY_STATS, stats) : emptyDelta();
    const exact = !!opts?.words;
    if (opts?.words) {
      delta.wordsAdded = opts.words.added;
      delta.wordsRemoved = opts.words.removed;
    }
    // a save that changed nothing countable still counts as an edit, but does not open a new record
    // when it falls inside a running session
    const open = this.openSession(path, t, !!opts?.ext);
    if (open) {
      open.end = t;
      open.saves = (open.saves ?? 1) + 1;
      const merged = mergeDelta(open.delta ?? emptyDelta(), delta);
      if (opts?.words && opts.wordsSinceStart) {
        merged.wordsAdded = opts.words.added;
        merged.wordsRemoved = opts.words.removed;
      }
      open.delta = merged;
      if (open.wordsExact && !exact) delete open.wordsExact;
      open.tags = tags;
      this.onChange();
      return open;
    }
    const key = hashPath(path);
    const rec = this.base("edited", path, t, tags, opts);
    rec.saves = 1;
    if (!isEmptyDelta(delta)) rec.delta = delta;
    if (exact) rec.wordsExact = true;
    this.push(rec);
    if (!opts?.ext) this.sessions.set(key, rec);
    return rec;
  }

  recordDelete(path: string, t: number, opts?: RecordOptions): ActivityRecord | null {
    const prev = this.snapshot(path);
    const key = hashPath(path);
    this.sessions.delete(key);
    this.dropSnapshot(path);
    const tags = prev?.tags ?? [];
    if (this.isExcluded(path, tags)) return null;
    const rec = this.base("deleted", path, t, tags, opts);
    if (prev) rec.lastWords = prev.words;
    return this.push(rec);
  }

  recordRename(oldPath: string, newPath: string, t: number, opts?: RecordOptions): ActivityRecord | null {
    const oldKey = hashPath(oldPath);
    const prev = this.data.snapshots[oldKey];
    if (prev) {
      delete this.data.snapshots[oldKey];
      this.data.snapshots[hashPath(newPath)] = prev;
    }
    const sess = this.sessions.get(oldKey);
    this.sessions.delete(oldKey);
    if (sess) this.sessions.set(hashPath(newPath), sess);
    const tags = prev?.tags ?? [];
    if (this.isExcluded(newPath, tags) && this.isExcluded(oldPath, tags)) return null;
    if (this.foldIntoCreate(oldPath, newPath, t)) return null;
    const kind: Kind = parentFolder(oldPath) === parentFolder(newPath) ? "renamed" : "moved";
    const rec = this.base(kind, newPath, t, tags, opts);
    rec.oldPath = this.storedPath(oldPath);
    return this.push(rec);
  }

  /**
   * A note renamed soon after it was created (a new "Untitled" note given its name, a daily note
   * made and then named) reads as one new note under its final name. When the note was created
   * within the merge interval and nothing but edits happened to it since, its records move to
   * the new path and no rename is recorded. Returns whether it did that.
   */
  private foldIntoCreate(oldPath: string, newPath: string, t: number): boolean {
    if (this.getSettings().privacy) return false;
    const mergeMs = Math.max(1, this.getSettings().mergeMinutes) * 60000;
    const recs = this.data.records;
    const mine: ActivityRecord[] = [];
    for (let i = recs.length - 1; i >= 0 && t - recs[i].t <= mergeMs * 2; i--) {
      const r = recs[i];
      if (r.est) continue;
      if (r.path === newPath && r.kind !== "renamed" && r.kind !== "moved") return false;
      if (r.path !== oldPath) continue;
      if (r.kind !== "created" && r.kind !== "edited") return false;
      mine.push(r);
      if (r.kind === "created") break;
    }
    const created = mine[mine.length - 1];
    if (!created || created.kind !== "created" || t - created.t > mergeMs) return false;
    for (const r of mine) {
      r.path = newPath;
      r.folder = topFolder(newPath);
    }
    this.onChange();
    return true;
  }

  /** Replaces all estimated records with a fresh set. */
  replaceEstimated(est: ActivityRecord[]): void {
    const live = this.data.records.filter((r) => !r.est);
    this.data.records = [...live, ...est].sort((a, b) => a.t - b.t);
    this.onChange();
  }

  /** Removes file names from every existing record (privacy mode, "also existing records"). */
  scrubNames(): void {
    for (const r of this.data.records) {
      r.path = null;
      if (r.oldPath !== undefined) r.oldPath = null;
    }
    this.onChange();
  }

  clear(now: number): void {
    this.data.records = [];
    this.data.trackingStart = now;
    this.sessions.clear();
    this.onChange();
  }
}

export interface FileDates {
  path: string;
  ctime: number;
  mtime: number;
  tags: string[];
}

/**
 * Builds estimated history from file dates: at most a "created" entry at the file's creation date
 * and an "edited" entry at its last-modified date. Only days before live tracking began are used.
 */
export function buildEstimated(files: FileDates[], trackingStart: number, isExcluded: (path: string, tags: string[]) => boolean, privacy: boolean): ActivityRecord[] {
  const out: ActivityRecord[] = [];
  for (const f of files) {
    if (isExcluded(f.path, f.tags)) continue;
    const mk = (kind: Kind, t: number): ActivityRecord => ({
      id: newId(t),
      t,
      kind,
      path: privacy ? null : f.path,
      folder: topFolder(f.path),
      tags: f.tags,
      est: true,
    });
    const created = f.ctime > 0 && f.ctime < trackingStart;
    if (created) out.push(mk("created", f.ctime));
    const sameDay = new Date(f.mtime).toDateString() === new Date(f.ctime).toDateString();
    if (f.mtime > 0 && f.mtime < trackingStart && !(created && sameDay)) out.push(mk("edited", f.mtime));
  }
  return out.sort((a, b) => a.t - b.t);
}
