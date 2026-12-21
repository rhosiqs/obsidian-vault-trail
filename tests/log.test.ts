import { describe, expect, it } from "vitest";
import { ActivityLog, buildEstimated, emptyLog, sanitizeLog, topFolder } from "../src/log";
import { hashPath } from "../src/stats";
import { DEFAULT_SETTINGS, type Settings } from "../src/types";

const stats = (words: number, tags: string[] = [], done = 0, open = 0, links = 0) => ({ words, tasksOpen: open, tasksDone: done, links, tags });
const T0 = new Date(2026, 11, 15, 9, 0).getTime();
const MIN = 60_000;

function mk(over: Partial<Settings> = {}) {
  const settings: Settings = { ...DEFAULT_SETTINGS, ...over };
  return { log: new ActivityLog(emptyLog(T0 - MIN), () => settings), settings };
}

describe("ActivityLog", () => {
  it("records a create with its initial content", () => {
    const { log } = mk();
    const r = log.recordCreate("Lab/Run.md", T0, stats(10, ["#exp"]), T0);
    expect(r?.kind).toBe("created");
    expect(r?.folder).toBe("Lab");
    expect(r?.delta?.wordsAdded).toBe(10);
    expect(log.snapshot("Lab/Run.md")?.words).toBe(10);
  });

  it("merges saves within the merge interval into one edit session", () => {
    const { log } = mk({ mergeMinutes: 10 });
    log.setSnapshot("a.md", stats(100), T0);
    log.recordModify("a.md", T0, stats(120), T0);
    log.recordModify("a.md", T0 + 5 * MIN, stats(110, [], 1, 0), T0);
    log.recordModify("a.md", T0 + 14 * MIN, stats(150), T0);
    expect(log.records).toHaveLength(1);
    const r = log.records[0];
    expect(r.saves).toBe(3);
    expect(r.end).toBe(T0 + 14 * MIN);
    expect(r.delta).toMatchObject({ wordsAdded: 60, wordsRemoved: 10, tasksDone: 1 });
  });

  it("starts a new session after the merge interval", () => {
    const { log } = mk({ mergeMinutes: 10 });
    log.recordModify("a.md", T0, stats(1), T0);
    log.recordModify("a.md", T0 + 11 * MIN, stats(2), T0);
    expect(log.records).toHaveLength(2);
  });

  it("does not merge outside-editor changes into sessions", () => {
    const { log } = mk();
    log.recordModify("a.md", T0, stats(1), T0, { ext: true });
    log.recordModify("a.md", T0 + MIN, stats(2), T0, { ext: true });
    expect(log.records).toHaveLength(2);
    expect(log.records.every((r) => r.ext)).toBe(true);
  });

  it("records deletes with the last word count", () => {
    const { log } = mk();
    log.setSnapshot("x.md", stats(1240, ["#exp"]), T0);
    const r = log.recordDelete("x.md", T0);
    expect(r?.lastWords).toBe(1240);
    expect(r?.tags).toEqual(["#exp"]);
    expect(log.snapshot("x.md")).toBeUndefined();
  });

  it("tells renames from moves and carries the snapshot", () => {
    const { log } = mk();
    log.setSnapshot("Methods/Buffers.md", stats(5), T0);
    expect(log.recordRename("Methods/Buffers.md", "Methods/Buffer recipes.md", T0)?.kind).toBe("renamed");
    expect(log.recordRename("Methods/Buffer recipes.md", "Archive/Buffer recipes.md", T0)?.kind).toBe("moved");
    expect(log.snapshot("Archive/Buffer recipes.md")?.words).toBe(5);
    expect(log.records[1].oldPath).toBe("Methods/Buffer recipes.md");
  });

  it("skips excluded folders and tags", () => {
    const { log } = mk({ excludedFolders: ["Templates/", "Archive/Private"], excludedTags: ["private"] });
    expect(log.recordCreate("Templates/t.md", T0, stats(1), T0)).toBeNull();
    expect(log.recordCreate("Archive/Private/a.md", T0, stats(1), T0)).toBeNull();
    expect(log.recordCreate("Archive/Public.md", T0, stats(1), T0)).not.toBeNull();
    expect(log.recordCreate("n.md", T0, stats(1, ["#private/diary"]), T0)).toBeNull();
    // snapshots are still kept so later diffs are right
    expect(log.snapshot("Templates/t.md")).toBeDefined();
  });

  it("stores no names in privacy mode and can scrub old ones", () => {
    const { log, settings } = mk();
    log.recordCreate("a/b.md", T0, stats(1), T0);
    settings.privacy = true;
    const r = log.recordCreate("a/c.md", T0 + 1, stats(1), T0);
    expect(r?.path).toBeNull();
    expect(r?.folder).toBe("a");
    expect(log.records[0].path).toBe("a/b.md");
    log.scrubNames();
    expect(log.records[0].path).toBeNull();
    expect(JSON.stringify(log.data.snapshots)).not.toContain("a/");
    expect(Object.keys(log.data.snapshots)).toContain(hashPath("a/c.md"));
  });

  it("keeps records in time order", () => {
    const { log } = mk();
    log.recordCreate("b.md", T0 + 10, null, T0);
    log.recordCreate("a.md", T0, null, T0);
    expect(log.records.map((r) => r.path)).toEqual(["a.md", "b.md"]);
  });
});

describe("buildEstimated", () => {
  it("makes at most two entries per file, only before tracking", () => {
    const start = new Date(2026, 9, 1).getTime();
    const files = [
      { path: "Thesis/Ch2.md", ctime: new Date(2026, 8, 24).getTime(), mtime: new Date(2026, 8, 28).getTime(), tags: ["#thesis"] },
      { path: "same.md", ctime: new Date(2026, 8, 10, 9).getTime(), mtime: new Date(2026, 8, 10, 18).getTime(), tags: [] },
      { path: "new.md", ctime: new Date(2026, 10, 1).getTime(), mtime: new Date(2026, 10, 2).getTime(), tags: [] },
      { path: "Templates/x.md", ctime: 1, mtime: 2, tags: [] },
    ];
    const est = buildEstimated(files, start, (p) => p.startsWith("Templates/"), false);
    expect(est.map((r) => `${r.path}:${r.kind}`)).toEqual(["same.md:created", "Thesis/Ch2.md:created", "Thesis/Ch2.md:edited"]);
    expect(est.every((r) => r.est)).toBe(true);
  });
});

describe("sanitizeLog / topFolder", () => {
  it("repairs bad input", () => {
    const l = sanitizeLog({ records: [{ t: 1, kind: "created" }, null, { foo: 1 }] }, 5);
    expect(l.records).toHaveLength(1);
    expect(l.trackingStart).toBe(5);
    expect(sanitizeLog("nope", 7).records).toEqual([]);
  });
  it("finds the top folder", () => {
    expect(topFolder("a/b/c.md")).toBe("a");
    expect(topFolder("c.md")).toBe("");
  });
});
