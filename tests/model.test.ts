import { describe, expect, it } from "vitest";
import { addDays, dateRange, dayKey, daysBetween, isDayKey, longDate } from "../src/dates";
import { toCSV } from "../src/export";
import { lanePaths } from "../src/geometry";
import {
  cardsForDay, DayIndex, dayStats, groupUnits, heatLevel, laneIndices, metricValue, quartiles, sizeFor, sizeThresholds, topKeys, weeklyBars,
} from "../src/model";
import { emptyDelta } from "../src/stats";
import type { ActivityRecord, Kind } from "../src/types";

let n = 0;
function rec(kind: Kind, path: string | null, t: number, extra: Partial<ActivityRecord> = {}): ActivityRecord {
  return { id: "r" + n++, t, kind, path, folder: path?.includes("/") ? path.split("/")[0] : "", tags: [], ...extra };
}
const day = (d: number, h = 10, m = 0, s = 0) => new Date(2026, 11, d, h, m, s).getTime();

describe("dates", () => {
  it("handles keys, ranges and DST-safe differences", () => {
    expect(dayKey(day(15))).toBe("2026-12-15");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysBetween("2026-03-01", "2026-04-01")).toBe(31);
    expect(isDayKey("2026-02-30")).toBe(false);
    expect(dateRange("2026-12-07", "2026-12-12")).toBe("Dec 7–12");
    expect(dateRange("2026-10-30", "2026-11-04")).toBe("Oct 30 – Nov 4");
    expect(longDate("2026-12-15")).toBe("Tuesday, December 15, 2026");
  });
});

describe("groupUnits", () => {
  it("turns 10+ same-kind changes with short gaps into one batch", () => {
    const recs = Array.from({ length: 42 }, (_, i) => rec("moved", `Lab/Archive/Run ${i}.md`, day(15, 11, 2, i), { oldPath: `Lab/Runs/Run ${i}.md` }));
    recs.push(rec("edited", "Other.md", day(15, 11, 2, 10)));
    recs.sort((a, b) => a.t - b.t);
    const u = groupUnits(recs);
    expect(u).toHaveLength(2);
    const b = u.find((x) => x.type === "batch");
    expect(b && b.type === "batch" && b.recs.length).toBe(42);
  });
  it("leaves fewer than 10 as single events, and splits on a long pause", () => {
    const recs = [
      ...Array.from({ length: 9 }, (_, i) => rec("created", `a${i}.md`, day(15, 9, 0, i))),
      ...Array.from({ length: 9 }, (_, i) => rec("created", `b${i}.md`, day(15, 9, 5, i))),
    ];
    expect(groupUnits(recs).every((x) => x.type === "single")).toBe(true);
  });
  it("treats bursts of outside-editor edits as a Sync batch", () => {
    const recs = Array.from({ length: 4 }, (_, i) => rec("edited", `d${i}.md`, day(3, 16, 40, i * 5), { ext: true }));
    const u = groupUnits(recs);
    expect(u).toHaveLength(1);
    expect(u[0].type === "batch" && u[0].sync).toBe(true);
  });
  it("never batches estimated entries", () => {
    const recs = Array.from({ length: 20 }, (_, i) => rec("created", `e${i}.md`, day(1, 9, 0, i), { est: true }));
    expect(groupUnits(recs)).toHaveLength(20);
  });
});

describe("cardsForDay", () => {
  it("combines one file's records for the day into one card", () => {
    const recs = [
      rec("created", "Meetings/Lab meeting.md", day(15, 8, 55), { delta: { ...emptyDelta(), wordsAdded: 410, tasksAdded: 4 } }),
      rec("edited", "Meetings/Lab meeting.md", day(15, 9, 40), { delta: { ...emptyDelta(), wordsAdded: 40, tasksDone: 1 }, end: day(15, 10, 5), saves: 4 }),
      rec("renamed", "Thesis/Seminar report figures.md", day(15, 14, 31), { oldPath: "Thesis/Seminar figs.md" }),
      rec("deleted", "Lab/ABA assay draft.md", day(15, 15), { lastWords: 1240 }),
    ];
    const cards = cardsForDay("2026-12-15", groupUnits(recs));
    expect(cards.map((c) => c.kind)).toEqual(["created", "renamed", "deleted"]);
    expect(cards[0].summary).toBe("1 task done · 4 tasks added");
    // the edit was not compared word by word, so only the net change is known
    expect(cards[0].diff).toEqual({ add: 450, del: 0, exact: false });
    expect(cards[1].diff).toBeUndefined();
    expect(cards[2].diff).toEqual({ add: 0, del: 1240, exact: true });
    expect(cards[2].summary).toBe("Deleted");
    expect(cards[1].summary).toBe("Thesis/Seminar figs.md → Thesis/Seminar report figures.md");
    
  });
  it("follows a file through a rename and later edit", () => {
    const recs = [
      rec("edited", "A/x.md", day(15, 9), { delta: { ...emptyDelta(), wordsAdded: 5 } }),
      rec("moved", "B/x.md", day(15, 10), { oldPath: "A/x.md" }),
      rec("edited", "B/x.md", day(15, 11), { delta: { ...emptyDelta(), wordsAdded: 7 } }),
    ];
    const cards = cardsForDay("2026-12-15", groupUnits(recs));
    expect(cards).toHaveLength(1);
    expect(cards[0].kind).toBe("moved");
    expect(cards[0].summary).toBe("A/ → B/");
    expect(cards[0].delta.wordsAdded).toBe(12);
  });
  it("hides names in privacy mode", () => {
    const cards = cardsForDay("2026-12-15", groupUnits([rec("edited", null, day(15))]));
    expect(cards[0].title).toBe("File name hidden");
  });
});

describe("DayIndex", () => {
  const recs = [
    rec("edited", "a.md", day(13)), rec("edited", "a.md", day(14)), rec("edited", "a.md", day(15)),
    rec("edited", "b.md", day(18)), rec("created", "c.md", day(10), { est: true }),
  ];
  const idx = new DayIndex(recs);
  it("computes streaks from recorded days only", () => {
    expect(idx.streak("2026-12-15")).toEqual({ n: 3, from: "2026-12-13", to: "2026-12-15" });
    expect(idx.streak("2026-12-16").n).toBe(0);
    expect(idx.streak("2026-12-10").n).toBe(0);
    expect(idx.lastStreakBefore("2026-12-17")).toEqual({ n: 3, from: "2026-12-13", to: "2026-12-15" });
  });
  it("finds neighbouring active days", () => {
    expect(idx.neighbour("2026-12-16", -1)).toBe("2026-12-15");
    expect(idx.neighbour("2026-12-16", 1)).toBe("2026-12-18");
    expect(idx.neighbour("2026-12-18", 1)).toBeNull();
  });
  it("builds weekly bars per lane", () => {
    const bars = weeklyBars(idx, [""], "folders", "2026-12-19", 2);
    expect(bars[0]).toEqual([0, 4]);
  });
});

describe("dayStats and metrics", () => {
  it("counts a batch as one event and N files", () => {
    const recs = [
      ...Array.from({ length: 12 }, (_, i) => rec("moved", `X/f${i}.md`, day(15, 11, 0, i), { oldPath: `Y/f${i}.md` })),
      rec("edited", "a.md", day(15, 12), { delta: { ...emptyDelta(), wordsAdded: 30, tasksDone: 2 } }),
    ];
    const s = dayStats(groupUnits(recs));
    expect(s.events).toBe(2);
    expect(s.batches).toBe(1);
    expect(s.files).toBe(13);
    expect(s.filesByHand).toBe(1);
    expect(metricValue(s, "words")).toBe(30);
    expect(metricValue(s, "tasks")).toBe(2);
    expect(metricValue(s, "sessions")).toBe(1);
  });
  it("only knows file counts for estimated days", () => {
    const s = dayStats(groupUnits([rec("created", "a.md", day(1), { est: true })]));
    expect(s.estimatedOnly).toBe(true);
    expect(metricValue(s, "total")).toBe(1);
    expect(metricValue(s, "words")).toBe(0);
  });
  it("buckets values into quartiles and sizes into thirds", () => {
    const th = quartiles([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect([0, 1, 3, 5, 8].map((v) => heatLevel(v, th))).toEqual([0, 1, 1, 2, 4]);
    const st = sizeThresholds([10, 20, 30, 40, 50, 60]);
    expect([5, 25, 60].map((a) => sizeFor(a, st))).toEqual([0, 1, 2]);
  });
});

describe("lanes", () => {
  it("matches tags (with nested tags) and folders", () => {
    // nested tags are separate unless the nested option is on
    expect(laneIndices(["#exp/run", "#data"], "Lab", ["#reading", "#exp", "#data"], "tags")).toEqual([2]);
    expect(laneIndices(["#exp/run", "#data"], "Lab", ["#reading", "#exp", "#data"], "nested")).toEqual([1, 2]);
    expect(laneIndices(["#experiment"], "Lab", ["#exp"], "nested")).toEqual([]);
    expect(laneIndices(["#exp/run"], "Lab", ["#exp/run"], "tags")).toEqual([0]);
    expect(laneIndices([], "", ["Lab", ""], "folders")).toEqual([1]);
    expect(topKeys(new Map([["a", 1], ["b", 3], ["c", 3]]), 2)).toEqual(["b", "c"]);
  });
  it("draws violin paths for every lane", () => {
    const p = lanePaths([{ y: 50, w: { 0: 2 } }], { laneCount: 2, laneW: 76, height: 200, step: 8, sigma: 34, minW: 1.5, maxW: 44 }, 100);
    expect(p).toHaveLength(2);
    expect(p[0].recent.startsWith("M")).toBe(true);
    expect(p[0].older.endsWith("Z")).toBe(true);
  });
});

describe("export", () => {
  it("writes CSV with escaping and formula protection", () => {
    const csv = toCSV([rec("created", 'a, "b".md', day(15), { tags: ["#x"] }), rec("edited", "=cmd.md", day(15))]);
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('"a, ""b"".md"');
    expect(lines[2]).toContain('"=cmd.md"');
  });
});

describe("No tag lane", () => {
  it("collects files without tags", () => {
    expect(laneIndices([], "Daily", ["#exp", ""], "tags")).toEqual([1]);
    expect(laneIndices(["#exp"], "Lab", ["#exp", ""], "tags")).toEqual([0]);
    const idx = new DayIndex([rec("created", "Daily/a.md", day(15)), rec("edited", "b.md", day(15), { tags: ["#x"] })]);
    expect(idx.allTags.get("")).toBe(1);
  });
});

describe("violin widths", () => {
  it("gives a lane with one small event a visible bulge next to a very busy lane", async () => {
    const { widths } = await import("../src/geometry");
    const o = { laneCount: 2, laneW: 76, height: 100, step: 8, sigma: 34, minW: 1.5, maxW: 44 };
    const [quiet, busy] = widths([0.6, 60], 60, o);
    expect(quiet).toBeGreaterThan(10);
    expect(busy).toBeCloseTo(44);
    expect(widths([0], 60, o)[0]).toBe(1.5);
  });
});
