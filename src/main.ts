import { addIcon, type MarkdownView, Notice, normalizePath, Plugin, TAbstractFile, TFile, TFolder, getAllTags } from "obsidian";
import { dayKey } from "./dates";
import { toCSV, toJSON } from "./export";
import { ActivityLog, buildEstimated, emptyLog, sanitizeLog, type FileDates } from "./log";
import { DayIndex, laneMatch, NO_TAG, tagLabel, topKeys, type LaneMatch } from "./model";
import { SettingsTab } from "./settings-tab";
import { computeStats, EMPTY_STATS, hashPath, normalizeTag, wordDiff } from "./stats";
import { TextCache } from "./textcache";
import { DEFAULT_SETTINGS, MAX_LANES, DEFAULT_COLLAPSED, ZOOM_MAX, ZOOM_MIN, type Collapsed, type PanelView, type ActivityRecord, type LaneDef, type LaneMode, type LaneSource, type Settings } from "./types";
import { ActivityView, ICON, VIEW_TYPE } from "./view";
import { laneColor } from "./lanes";
import type { LaneInfo, Mode, VaultSize } from "./views/context";
import { vaultSize } from "./vaultsize";

const LOG_FILE = "activity-log.json";
const SAVE_DELAY = 2000;
/** Modifies of closed files this soon after a rename are Obsidian updating links. */
const LINK_UPDATE_WINDOW = 3000;
/** Vault Trail mark: a winding trail from a start dot to a small flag (16-unit grid, scaled to Obsidian's 100). */
const ICON_SVG = `<g transform="scale(6.25)" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.2 13.6c.4-2.6 2.2-3.4 4.4-3.9 2.3-.5 3.6-1.6 3.9-4.1M3.2 13.6m-1.3 0a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0M11.5 4.2l.1-1.8M11.6 2.4l2 .9-1.9.9"/></g>`;

export default class ActivityTimelinePlugin extends Plugin {
  settings: Settings = { ...DEFAULT_SETTINGS };
  log!: ActivityLog;
  private index: DayIndex | null = null;
  private saveTimer: number | null = null;
  private refreshTimer: number | null = null;
  private autoLanes: Partial<Record<string, { n: number; at: number; keys: string[] }>> = {};
  /** Size of all vault files by kind; recounted after the next change. */
  private bytes: VaultSize | null = null;
  private zoomTimer: number | null = null;
  private ready = false;
  private renameWindow: { until: number; rec: ActivityRecord } | null = null;
  private recentRenames = new Map<string, number>();
  /** Text of up to 200 recently opened notes, in memory only, for word-level change counts. */
  private texts = new TextCache(200);
  /** Text of a note when its current edit session began, in memory only, keyed to that session's record. */
  private baselines = new TextCache<{ id: string; text: string }>(200);
  settingsTab: SettingsTab | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();
    await this.loadLog();
    addIcon(ICON, ICON_SVG);
    this.registerView(VIEW_TYPE, (leaf) => new ActivityView(leaf, this));
    this.settingsTab = new SettingsTab(this.app, this);
    this.addSettingTab(this.settingsTab);

    this.addRibbonIcon(ICON, "Open Vault Trail", () => void this.activate());
    this.addCommand({ id: "open-timeline", name: "Open timeline", callback: () => void this.activate("timeline") });
    this.addCommand({ id: "open-day-view", name: "Open day view", callback: () => void this.activate("day") });
    this.addCommand({ id: "open-heatmap", name: "Open heatmap", callback: () => void this.activate("heatmap") });
    this.addCommand({ id: "back-to-today", name: "Back to today", callback: async () => (await this.activate())?.backToToday() });
    this.addCommand({ id: "jump-to-date", name: "Jump to date", callback: async () => (await this.activate("timeline"))?.openJumpToDate() });
    this.addCommand({ id: "zoom-in", name: "Zoom in", callback: () => this.setZoom(this.settings.zoom + 0.1) });
    this.addCommand({ id: "zoom-out", name: "Zoom out", callback: () => this.setZoom(this.settings.zoom - 0.1) });
    this.addCommand({ id: "reset-zoom", name: "Reset zoom", callback: () => this.setZoom(1) });
    this.addCommand({ id: "search-file-names", name: "Search file names", callback: async () => (await this.activate("timeline"))?.focusSearch() });

    this.app.workspace.onLayoutReady(() => void this.start());
  }

  onunload(): void {
    this.texts.clear();
    this.baselines.clear();
    if (this.ready) {
      this.log.data.lastSeen = Date.now();
      void this.saveLog();
    }
  }

  // ---------- storage ----------

  private logPath(): string {
    return normalizePath(`${this.manifest.dir ?? `.obsidian/plugins/${this.manifest.id}`}/${LOG_FILE}`);
  }

  async loadSettings(): Promise<void> {
    const raw = ((await this.loadData()) ?? {}) as Partial<Settings>;
    this.settings = { ...DEFAULT_SETTINGS, ...raw, collapsed: readCollapsed(raw.collapsed) };
    // before 1.1 an empty lane list meant "pick automatically"
    const mode = (list: unknown, saved: unknown): LaneMode => (saved === "auto" || saved === "mixed" || saved === "manual" ? saved : Array.isArray(list) && list.length ? "manual" : "auto");
    const rm = (raw.laneMode ?? {}) as Partial<Record<LaneSource, unknown>>;
    this.settings.laneMode = { tags: mode(raw.tagLanes, rm.tags), folders: mode(raw.folderLanes, rm.folders) };
    this.settings.autoMax = Math.max(3, Math.min(MAX_LANES, Math.round(Number(this.settings.autoMax)) || 8));
    this.settings.nestedTags = this.settings.nestedTags === true;
    this.settings.zoom = clampZoom(Number(this.settings.zoom) || 1);
    this.settings.mergeMinutes = Math.max(1, Math.min(60, Number(this.settings.mergeMinutes) || 10));
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.autoLanes = {};
    this.refreshViews(true);
  }

  private firstRun = false;

  private async loadLog(): Promise<void> {
    const now = Date.now();
    const path = this.logPath();
    let data = emptyLog(now);
    try {
      if (await this.app.vault.adapter.exists(path)) data = sanitizeLog(JSON.parse(await this.app.vault.adapter.read(path)), now);
      else this.firstRun = true;
    } catch (e) {
      console.error("Vault Trail: could not read the activity log; starting a new one.", e);
      // keep the unreadable file so nothing is lost
      try {
        await this.app.vault.adapter.rename(path, `${path}.unreadable-${now}`);
      } catch {
        /* ignore */
      }
      this.firstRun = true;
    }
    this.log = new ActivityLog(data, () => this.settings);
    this.log.onChange = () => this.changed();
  }

  async saveLog(): Promise<void> {
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.log.data.lastSeen = Date.now();
    await this.app.vault.adapter.write(this.logPath(), JSON.stringify(this.log.data));
  }

  private changed(): void {
    this.index = null;
    if (this.saveTimer === null) {
      this.saveTimer = window.setTimeout(() => {
        this.saveTimer = null;
        void this.saveLog();
      }, SAVE_DELAY);
    }
    this.refreshViews(false);
  }

  refreshViews(now: boolean): void {
    this.index = null;
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    const run = (): void => {
      this.refreshTimer = null;
      for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
        const v = leaf.view;
        if (v instanceof ActivityView) v.refresh();
      }
    };
    if (now) run();
    else this.refreshTimer = window.setTimeout(run, 800);
  }

  getIndex(): DayIndex {
    if (!this.index) this.index = new DayIndex(this.log.records);
    return this.index;
  }

  // ---------- recording ----------

  private async start(): Promise<void> {
    await this.reconcile();
    this.ready = true;
    this.registerEvent(this.app.vault.on("create", (f) => void this.onCreate(f)));
    this.registerEvent(this.app.vault.on("modify", (f) => void this.onModify(f)));
    this.registerEvent(this.app.workspace.on("file-open", (f) => void this.remember(f)));
    this.app.workspace.iterateAllLeaves((leaf) => {
      const v = leaf.view as Partial<MarkdownView> & { file?: TFile | null };
      if (v.file) void this.remember(v.file);
    });
    this.registerEvent(this.app.vault.on("delete", (f) => this.onDelete(f)));
    this.registerEvent(this.app.vault.on("rename", (f, old) => this.onRename(f, old)));
    this.registerEvent(this.app.metadataCache.on("resolved", () => (this.autoLanes = {})));
    for (const ev of ["create", "modify", "delete", "rename"] as const) this.registerEvent(this.app.vault.on(ev as "create", () => (this.bytes = null)));
    this.registerInterval(window.setInterval(() => void this.saveLog(), 5 * 60_000));
    if (this.firstRun) {
      void this.saveLog();
      void this.activate("timeline");
    }
  }

  /** Keeps an opened note's text in memory, so its next save can be compared word by word. */
  private async remember(f: TFile | null): Promise<void> {
    if (!f || f.extension !== "md") return;
    try {
      this.texts.set(f.path, await this.app.vault.cachedRead(f));
    } catch {
      // nothing to compare against; the next save shows the net change
    }
  }

  private async readStats(file: TFile): Promise<ReturnType<typeof computeStats> | null> {
    if (file.extension !== "md") return null;
    try {
      return computeStats(await this.app.vault.cachedRead(file));
    } catch {
      return null;
    }
  }

  /** Compares the vault with the last snapshots to pick up changes made while Obsidian was closed. */
  private async reconcile(): Promise<void> {
    const files = this.app.vault.getFiles();
    const lastSeen = this.log.data.lastSeen;
    const first = this.firstRun;
    let n = 0;
    for (const f of files) {
      if (++n % 200 === 0) await new Promise((r) => window.setTimeout(r, 0));
      const snap = this.log.snapshot(f.path);
      if (!snap) {
        const stats = await this.readStats(f);
        if (!first && f.stat.ctime > lastSeen) this.log.recordCreate(f.path, f.stat.ctime, stats, f.stat.mtime, { ext: true });
        else this.log.setSnapshot(f.path, stats ?? EMPTY_STATS, f.stat.mtime);
      } else if (f.stat.mtime > snap.mtime + 1000) {
        const stats = await this.readStats(f);
        this.log.recordModify(f.path, f.stat.mtime, stats, f.stat.mtime, { ext: true });
      }
    }
    // drop snapshots of files that are gone (their names are not stored, so they cannot be shown)
    const live = new Set(files.map((f) => f.path));
    const keep = new Set<string>();
    for (const p of live) keep.add(hashPath(p));
    for (const k of Object.keys(this.log.data.snapshots)) if (!keep.has(k)) delete this.log.data.snapshots[k];
  }

  private isOpen(path: string): boolean {
    let open = false;
    this.app.workspace.iterateAllLeaves((leaf) => {
      const v = leaf.view as Partial<MarkdownView> & { file?: TFile | null };
      if (v.file?.path === path) open = true;
    });
    return open;
  }

  private async onCreate(f: TAbstractFile): Promise<void> {
    if (!(f instanceof TFile)) return;
    const t = Date.now();
    const stats = await this.readStats(f);
    this.log.recordCreate(f.path, t, stats ?? EMPTY_STATS, f.stat.mtime);
  }

  private async onModify(f: TAbstractFile): Promise<void> {
    if (!(f instanceof TFile)) return;
    const t = Date.now();
    let text: string | null = null;
    if (f.extension === "md") {
      try {
        text = await this.app.vault.cachedRead(f);
      } catch {
        text = null;
      }
    }
    const stats = text === null ? null : computeStats(text);
    // words added and removed need the text before this save, which only recently opened notes have
    const before = this.texts.get(f.path);
    const open = this.isOpen(f.path);
    // inside an edit session, compare with the text the session started from, so a typo that was
    // saved and then fixed cancels out; the first save of a session starts from the text before it
    const session = this.log.openSession(f.path, t, !open);
    const base = this.baselines.get(f.path);
    const sinceStart = !!session && base?.id === session.id;
    const from = sinceStart ? base?.text : before;
    const words = text !== null && from !== undefined ? wordDiff(from, text) : undefined;
    if (text !== null && (before !== undefined || open)) this.texts.set(f.path, text);
    const rw = this.renameWindow;
    if (!open && rw && t <= rw.until) {
      // Obsidian updating links after a rename: keep the snapshot right, count it on the rename
      if (stats) this.log.setSnapshot(f.path, stats, f.stat.mtime);
      rw.rec.linkUpdates = (rw.rec.linkUpdates ?? 0) + 1;
      this.changed();
      return;
    }
    const rec = this.log.recordModify(f.path, t, stats, f.stat.mtime, { ext: !open, words, wordsSinceStart: sinceStart });
    // a new session starts here: remember where it started from
    if (rec && !session && rec.saves === 1 && !rec.ext && before !== undefined) this.baselines.set(f.path, { id: rec.id, text: before });
  }

  private onDelete(f: TAbstractFile): void {
    const t = Date.now();
    const files: TFile[] = [];
    if (f instanceof TFile) files.push(f);
    else if (f instanceof TFolder) collect(f, files);
    for (const file of files) {
      // the snapshot doubles as "not recorded yet", so folder and file events don't both count
      this.texts.delete(file.path);
      this.baselines.delete(file.path);
      if (!this.log.snapshot(file.path)) continue;
      this.log.recordDelete(file.path, t);
    }
  }

  private onRename(f: TAbstractFile, oldPath: string): void {
    const t = Date.now();
    const pairs: [string, string][] = [];
    if (f instanceof TFile) pairs.push([oldPath, f.path]);
    else if (f instanceof TFolder) {
      const files: TFile[] = [];
      collect(f, files);
      for (const file of files) pairs.push([oldPath + file.path.slice(f.path.length), file.path]);
    }
    for (const [k, ts] of this.recentRenames) if (t - ts > 10_000) this.recentRenames.delete(k);
    for (const [from, to] of pairs) {
      this.texts.rename(from, to);
      this.baselines.rename(from, to);
      const key = `${from}\u0000${to}`;
      if (this.recentRenames.has(key)) continue;
      this.recentRenames.set(key, t);
      const rec = this.log.recordRename(from, to, t);
      if (rec) this.renameWindow = { until: t + LINK_UPDATE_WINDOW, rec };
    }
  }

  // ---------- lanes ----------

  /** How cards are matched to lanes under the current settings. */
  laneMatch(source: LaneSource = this.settings.laneSource): LaneMatch {
    return laneMatch(source, this.settings.nestedTags);
  }

  /**
   * Lanes Auto mode picks: the tags or folders with the most recorded changes in the last 90 days,
   * then, to fill up, the ones on the most notes. With nested tags on, a nested tag also counts
   * for its parents, and a tag is skipped when its parent or child is already a lane.
   */
  private autoKeys(source: LaneSource, max: number, skip: string[] = []): string[] {
    const nested = source === "tags" && this.settings.nestedTags;
    const key = `${source}|${max}|${nested}|${skip.join("\u0000")}`;
    const recs = this.log.records;
    const cached = this.autoLanes[key];
    if (cached && cached.n === recs.length && Date.now() - cached.at < 10 * 60_000) return cached.keys;
    const exFolders = this.settings.excludedFolders.map((x) => x.replace(/^\/+|\/+$/g, "")).filter(Boolean);
    const excluded = (p: string): boolean => exFolders.some((e) => p === e || p.startsWith(e + "/"));
    const exTags = new Set(this.settings.excludedTags.map(normalizeTag));
    const expand = (tags: string[]): string[] => {
      const out = new Set<string>();
      for (const t of tags) {
        if (exTags.has(t)) continue;
        out.add(t);
        if (nested) for (let i = t.indexOf("/"); i > 0; i = t.indexOf("/", i + 1)) out.add(t.slice(0, i));
      }
      return [...out];
    };
    const recent = new Map<string, number>();
    const since = Date.now() - 90 * 86_400_000;
    for (const r of recs) {
      if (r.t < since || r.est) continue;
      if (source === "folders") recent.set(r.folder, (recent.get(r.folder) ?? 0) + 1);
      else {
        const tags = expand(r.tags);
        if (!r.tags.length) recent.set(NO_TAG, (recent.get(NO_TAG) ?? 0) + 1);
        for (const t of tags) recent.set(t, (recent.get(t) ?? 0) + 1);
      }
    }
    const notes = new Map<string, number>();
    if (source === "tags") {
      for (const file of this.app.vault.getMarkdownFiles()) {
        if (excluded(file.path)) continue;
        const cache = this.app.metadataCache.getFileCache(file);
        if (!cache) continue;
        const raw = [...new Set((getAllTags(cache) ?? []).map(normalizeTag).filter(Boolean))];
        if (!raw.length) notes.set(NO_TAG, (notes.get(NO_TAG) ?? 0) + 1);
        for (const t of expand(raw)) notes.set(t, (notes.get(t) ?? 0) + 1);
      }
      // fall back to tags seen in the log if the metadata cache is still empty
      if (!notes.size) for (const [t, n] of this.getIndex().allTags) notes.set(t, n);
    } else {
      for (const file of this.app.vault.getFiles()) {
        if (excluded(file.path)) continue;
        const i = file.path.indexOf("/");
        const k = i < 0 ? "" : file.path.slice(0, i);
        notes.set(k, (notes.get(k) ?? 0) + 1);
      }
    }
    const order = [...topKeys(recent, Infinity), ...topKeys(notes, Infinity)];
    const keys: string[] = [];
    const picked: string[] = [...skip];
    const related = (a: string, b: string): boolean => a === b || (nested && a !== NO_TAG && b !== NO_TAG && (a.startsWith(b + "/") || b.startsWith(a + "/")));
    for (const k of order) {
      if (keys.length >= max) break;
      if (!picked.some((x) => related(x, k))) {
        keys.push(k);
        picked.push(k);
      }
    }
    this.autoLanes[key] = { n: recs.length, at: Date.now(), keys };
    return keys;
  }

  /**
   * Lanes for a source. In Auto mode `fit` is how many lanes the pane has room for, so a narrow
   * pane shows fewer; without it, Auto shows its maximum.
   */
  laneDefs(source: LaneSource, fit?: number): LaneDef[] {
    const mode = this.settings.laneMode[source];
    const chosen = (source === "tags" ? this.settings.tagLanes : this.settings.folderLanes).slice(0, MAX_LANES);
    if (mode === "manual") return chosen;
    const max = Math.max(1, Math.min(this.settings.autoMax, fit ?? this.settings.autoMax));
    if (mode === "mixed") {
      // pinned lanes always show; Auto fills what room is left, and gives up its slots first
      const room = Math.max(0, max - chosen.length);
      return [...chosen, ...this.autoKeys(source, room, chosen.map((d) => d.key)).map((key) => ({ key }))];
    }
    return this.autoKeys(source, max).map((key) => ({ key }));
  }

  resolveLanes(source: LaneSource = this.settings.laneSource, fit?: number): LaneInfo[] {
    return this.laneDefs(source, fit).map((d, i) => ({
      key: d.key,
      label: source === "folders" ? (d.key === "" ? "Vault root" : d.key) : tagLabel(d.key),
      color: laneColor(d.color, i, source === "tags" && d.key === NO_TAG),
    }));
  }

  private renameCache: { n: number; list: { t: number; from: string; to: string }[] } | null = null;

  /** Where a file recorded at `path` at time `t` is now, following the renames and moves after it. */
  currentPath(path: string, t: number): string {
    const recs = this.log.records;
    if (!this.renameCache || this.renameCache.n !== recs.length) {
      const list: { t: number; from: string; to: string }[] = [];
      for (const r of recs) if ((r.kind === "renamed" || r.kind === "moved") && r.oldPath && r.path) list.push({ t: r.t, from: r.oldPath, to: r.path });
      this.renameCache = { n: recs.length, list };
    }
    let cur = path;
    for (const r of this.renameCache.list) if (r.t > t && r.from === cur) cur = r.to;
    return cur;
  }

  /** Size of the files in the vault by kind (what Obsidian indexes, not its config folder). */
  vaultSize(): VaultSize {
    if (this.bytes === null) this.bytes = vaultSize(this.app.vault.getFiles().map((f) => ({ ext: f.extension, size: f.stat?.size ?? 0 })));
    return this.bytes;
  }

  /** Sets the view zoom, redraws at once and saves shortly after. */
  setZoom(z: number): void {
    const next = clampZoom(z);
    if (next === this.settings.zoom) return;
    this.settings.zoom = next;
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      if (leaf.view instanceof ActivityView) leaf.view.zoomChanged();
    }
    if (this.zoomTimer !== null) window.clearTimeout(this.zoomTimer);
    this.zoomTimer = window.setTimeout(() => {
      this.zoomTimer = null;
      void this.saveData(this.settings);
    }, 500);
  }

  /** Remembers a collapsed panel or lane header for one view. Only redraws, lanes stay as they are. */
  async setCollapsed(part: keyof Collapsed, view: PanelView, closed: boolean): Promise<void> {
    const c = this.settings.collapsed;
    this.settings.collapsed = { ...c, [part]: { ...c[part], [view]: closed } };
    await this.saveData(this.settings);
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      if (leaf.view instanceof ActivityView) leaf.view.refresh();
    }
  }

  async setLaneSource(src: LaneSource): Promise<void> {
    this.settings.laneSource = src;
    await this.saveSettings();
  }

  // ---------- actions ----------

  async activate(mode?: Exclude<Mode, "detail">): Promise<ActivityView | null> {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      leaf = ws.getLeaf("tab");
      await leaf.setViewState({ type: VIEW_TYPE, active: true, state: mode ? { mode } : {} });
    }
    await ws.revealLeaf(leaf);
    const v = leaf.view;
    if (!(v instanceof ActivityView)) return null;
    if (mode && v.state.mode !== mode) v.set({ mode, back: mode });
    return v;
  }

  openPath(path: string, newTab: boolean): void {
    const f = this.app.vault.getAbstractFileByPath(path);
    if (f instanceof TFile) void this.app.workspace.getLeaf(newTab ? "tab" : false).openFile(f);
    else new Notice("That file is no longer at this path.");
  }

  openSettings(): void {
    const setting = (this.app as unknown as { setting?: { open: () => void; openTabById: (id: string) => void } }).setting;
    if (setting) {
      setting.open();
      setting.openTabById(this.manifest.id);
    }
  }

  async dismissFirstRun(): Promise<void> {
    this.settings.estimatedOffered = true;
    await this.saveSettings();
  }

  /** Rebuilds estimated history from file dates. */
  async buildEstimatedHistory(): Promise<number> {
    const files: FileDates[] = this.app.vault.getFiles().map((f) => {
      const cache = f.extension === "md" ? this.app.metadataCache.getFileCache(f) : null;
      const tags = cache ? [...new Set((getAllTags(cache) ?? []).map(normalizeTag))].filter(Boolean).sort() : [];
      return { path: f.path, ctime: f.stat.ctime, mtime: f.stat.mtime, tags };
    });
    const est = buildEstimated(files, this.log.data.trackingStart, (p, t) => this.log.isExcluded(p, t), this.settings.privacy);
    this.log.replaceEstimated(est);
    this.settings.estimatedOffered = true;
    await this.saveSettings();
    await this.saveLog();
    new Notice(est.length ? `Estimated history built: ${est.length.toLocaleString("en-US")} entries before ${dayKey(this.log.data.trackingStart)}.` : "No files are older than the start of tracking, so there is nothing to estimate.");
    return est.length;
  }

  async exportHistory(kind: "json" | "csv"): Promise<void> {
    const now = Date.now();
    const content = kind === "json" ? toJSON(this.log.data, now) : toCSV(this.log.records);
    let name = `Vault Trail export ${dayKey(now)}.${kind}`;
    let i = 2;
    while (this.app.vault.getAbstractFileByPath(name)) name = `Vault Trail export ${dayKey(now)} (${i++}).${kind}`;
    await this.app.vault.create(name, content);
    new Notice(`Exported ${this.log.records.length.toLocaleString("en-US")} entries to “${name}”.`);
  }

  async clearHistory(): Promise<void> {
    this.log.clear(Date.now());
    await this.saveLog();
    new Notice("Activity history cleared.");
  }

  async setPrivacy(on: boolean, scrubExisting: boolean): Promise<void> {
    this.settings.privacy = on;
    if (on && scrubExisting) {
      this.log.scrubNames();
      await this.saveLog();
    }
    await this.saveSettings();
  }
}

function collect(folder: TFolder, out: TFile[]): void {
  for (const c of folder.children) {
    if (c instanceof TFile) out.push(c);
    else if (c instanceof TFolder) collect(c, out);
  }
}


export function clampZoom(z: number): number {
  return Math.round(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z)) * 100) / 100;
}

function readCollapsed(raw: unknown): Collapsed {
  const r = (raw ?? {}) as Partial<Record<keyof Collapsed, Partial<Record<PanelView, unknown>>>>;
  if (!raw || typeof raw !== "object") return JSON.parse(JSON.stringify(DEFAULT_COLLAPSED)) as Collapsed;
  // anything not saved yet keeps its default, so the sidebar lane header starts collapsed
  const pick = (k: keyof Collapsed): Record<PanelView, boolean> => ({
    timeline: typeof r[k]?.timeline === "boolean" ? (r[k]?.timeline as boolean) : DEFAULT_COLLAPSED[k].timeline,
    day: typeof r[k]?.day === "boolean" ? (r[k]?.day as boolean) : DEFAULT_COLLAPSED[k].day,
  });
  return { panel: pick("panel"), laneHeader: pick("laneHeader"), laneHeaderSide: pick("laneHeaderSide") };
}
