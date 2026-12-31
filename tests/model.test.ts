import { describe, expect, it } from "vitest";
import { addDays, addMonths, dateRange, dayKey, daysBetween, isDayKey, isWeekend, longDate, MONTHS, MONTHS_ABBR, weekStart } from "../src/dates";
import { toCSV } from "../src/export";
import {
  bySize, cardFacts, cardNote, cardSpans, cardsForDay, cardTopics, DayIndex, dayStats, daySum, dayTopic, eventGroups, groupUnits, heatLevel, metricValue, quartiles, topicLabel, type Card,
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
  });
  it("writes every day as Monday Dec. 28, 2026", () => {
    expect(longDate("2026-12-28")).toBe("Monday Dec. 28, 2026");
    expect(longDate("2025-05-01")).toBe("Thursday May 1, 2025");
    expect(dateRange("2026-12-07", "2026-12-12")).toBe("Dec. 7 to Dec. 12, 2026");
    expect(dateRange("2025-12-30", "2026-01-04")).toBe("Dec. 30, 2025 to Jan. 4, 2026");
    expect(dateRange("2026-12-28", "2026-12-28")).toBe("Monday Dec. 28, 2026");
    MONTHS_ABBR.forEach((m, i) => expect(m === MONTHS[i] || (m.endsWith(".") && MONTHS[i].startsWith(m.slice(0, -1))), m).toBe(true));
  });
  it("finds weeks, weekends and months", () => {
    expect([weekStart("2026-12-27"), weekStart("2027-01-02")]).toEqual(["2026-12-27", "2026-12-27"]);
    expect(["2026-12-26", "2026-12-27", "2026-12-28"].map(isWeekend)).toEqual([true, true, false]);
    expect([addMonths("2026-12-31", -1), addMonths("2026-12-31", 2), addMonths("2026-01-15", -1)]).toEqual(["2026-11-30", "2027-02-28", "2025-12-15"]);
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
    expect(cardFacts(cards[0])).toEqual(["1 task done", "4 tasks added"]);
    // the edit was not compared word by word, so only the net change is known
    expect(cards[0].diff).toEqual({ add: 450, del: 0, exact: false });
    expect(cards[1].diff).toBeUndefined();
    // deleting a note is not the same as removing its words
    expect(cards[2].diff).toBeUndefined();
    expect(cardNote(cards[2])).toBe("Deleted, had 1,240 words");
    expect(cardNote(cards[1])).toBe("Renamed from Seminar figs");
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
    expect(cardNote(cards[0])).toBe("Moved to B");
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
  it("scales the word bars to large days, not to the single largest one", () => {
    const many = Array.from({ length: 40 }, (_, i) => rec("edited", `n${i}.md`, day(1 + (i % 28)), { delta: { ...emptyDelta(), wordsAdded: i === 0 ? 50_000 : 100 + i } }));
    expect(new DayIndex(many).fullBar()).toBeLessThan(200);
    expect(new DayIndex([]).fullBar()).toBe(1);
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
  it("buckets values into quartiles", () => {
    const th = quartiles([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect([0, 1, 3, 5, 8].map((v) => heatLevel(v, th))).toEqual([0, 1, 1, 2, 4]);
  });
});

const words = (n: number, removed = 0) => ({ delta: { ...emptyDelta(), wordsAdded: n, wordsRemoved: removed }, wordsExact: true });
const cardsOf = (...recs: ActivityRecord[]): Card[] => cardsForDay("2026-12-15", groupUnits([...recs].sort((a, b) => a.t - b.t)));

describe("topics", () => {
  it("counts a nested tag as itself, and as its parents when that is on", () => {
    const [c] = cardsOf(rec("edited", "Lab/a.md", day(15), { tags: ["#exp/run/one", "#data"] }));
    expect(cardTopics(c, "tags", false)).toEqual(["#exp/run/one", "#data"]);
    expect(cardTopics(c, "tags", true)).toEqual(["#exp/run/one", "#exp/run", "#exp", "#data"]);
    expect(cardTopics(c, "folders", false)).toEqual(["Lab"]);
  });
  it("gives notes without a tag, and files in the vault root, a topic of their own", () => {
    const [c] = cardsOf(rec("edited", "a.md", day(15)));
    expect(topicLabel(cardTopics(c, "tags", false)[0], "tags")).toBe("No tag");
    expect(topicLabel(cardTopics(c, "folders", false)[0], "folders")).toBe("Vault root");
  });
  it("lists the busiest topic first and No tag last", () => {
    const idx = new DayIndex([
      rec("edited", "a.md", day(15)), rec("edited", "b.md", day(15)), rec("edited", "c.md", day(15)),
      rec("edited", "d.md", day(15), { tags: ["#x"] }), rec("edited", "e.md", day(15), { tags: ["#y"] }), rec("edited", "f.md", day(14), { tags: ["#y"] }),
    ]);
    expect([...idx.topics("tags", false)]).toEqual([["#y", 2], ["#x", 1], ["", 3]]);
  });
});

describe("a day in short", () => {
  it("is about the topic with the most words, and a close second", () => {
    const big = rec("edited", "a.md", day(15), { tags: ["#thesis"], ...words(900) });
    const small = rec("edited", "b.md", day(15), { tags: ["#admin"], ...words(20) });
    const close = rec("edited", "c.md", day(15), { tags: ["#exp"], ...words(800) });
    expect(dayTopic(cardsOf(big), "tags", false)).toBe("#thesis");
    expect(dayTopic(cardsOf(big, small), "tags", false)).toBe("Mostly #thesis");
    expect(dayTopic(cardsOf(big, close), "tags", false)).toBe("#thesis and #exp");
    expect(dayTopic(cardsOf(big, close, small), "tags", false)).toBe("Mostly #thesis and #exp");
  });
  it("names days without tags, and days on which nothing was written", () => {
    expect(dayTopic(cardsOf(rec("edited", "a.md", day(15), words(5))), "tags", false)).toBe("Notes without a tag");
    expect(dayTopic(cardsOf(rec("deleted", "a.md", day(15), { tags: ["#x"] })), "tags", false)).toBe("Nothing written by hand");
  });
  it("sums up notes, other files, batches and words", () => {
    const cards = cardsOf(
      rec("created", "a.md", day(15, 8), words(100)),
      rec("edited", "b.md", day(15, 9), { ...words(40, 12), delta: { ...emptyDelta(), wordsAdded: 40, wordsRemoved: 12, tasksDone: 2 } }),
      rec("created", "fig.png", day(15, 10)),
      ...Array.from({ length: 12 }, (_, i) => rec("moved", `X/f${i}.md`, day(15, 11, 0, i), { oldPath: `Y/f${i}.md` })),
    );
    expect(daySum(cards, "3 days in a row")).toEqual({ before: "2 notes, 1 other file, 12 in a batch, 2 new", add: 140, del: 12, after: "2 tasks done, 3 days in a row" });
  });
  it("lists what was written first, the largest change at the top", () => {
    const cards = cardsOf(rec("deleted", "gone.md", day(15, 8), { lastWords: 5000 }), rec("edited", "small.md", day(15, 9), words(3)), rec("edited", "large.md", day(15, 10), words(200, 100)));
    expect(bySize(cards).map((c) => c.title)).toEqual(["large", "small", "gone"]);
  });
  it("counts a note created and edited the same day as both", () => {
    const [c] = cardsOf(rec("created", "a.md", day(15, 8)), rec("edited", "a.md", day(15, 9)));
    expect(eventGroups(c)).toEqual(["created", "edited"]);
  });
});

describe("stretches of work", () => {
  it("joins what is closer together than the merge interval", () => {
    const [c] = cardsOf(
      rec("created", "a.md", day(15, 9)),
      rec("edited", "a.md", day(15, 9, 5), { end: day(15, 9, 30) }),
      rec("edited", "a.md", day(15, 14), { end: day(15, 14, 20) }),
    );
    expect(cardSpans(c, 10)).toEqual([{ from: 540, to: 570 }, { from: 840, to: 860 }]);
    expect(cardSpans(c, 1)).toHaveLength(3);
  });
  it("ends a session that runs past midnight with its day, and has none for estimates", () => {
    const [c] = cardsOf(rec("edited", "a.md", day(15, 23, 50), { end: day(16, 0, 20) }));
    expect(cardSpans(c, 10)).toEqual([{ from: 1430, to: 1440 }]);
    const [e] = cardsOf(rec("created", "a.md", day(15), { est: true }));
    expect(cardSpans(e, 10)).toEqual([]);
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
