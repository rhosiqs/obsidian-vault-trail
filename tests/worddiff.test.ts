import { describe, expect, it } from "vitest";
import { ActivityLog, emptyLog } from "../src/log";
import { cardsForDay, groupUnits } from "../src/model";
import { computeStats, countWords, wordDiff, wordTokens } from "../src/stats";
import { TextCache } from "../src/textcache";
import { DEFAULT_SETTINGS } from "../src/types";
import { diffEl } from "../src/ui/diff";

describe("word diff", () => {
  it("splits words like the word count, one word per CJK character", () => {
    expect(wordTokens("Hello world 植物學研究 ok")).toEqual(["Hello", "world", "植", "物", "學", "研", "究", "ok"]);
    const t = "Lab notes on 光合作用, part two.";
    expect(wordTokens(t).length).toBe(countWords(t));
  });

  it("counts a changed word as one removed and one added", () => {
    expect(wordDiff("the quick brown fox", "the slow brown fox")).toEqual({ added: 1, removed: 1 });
    expect(wordDiff("a b c", "a b c d e")).toEqual({ added: 2, removed: 0 });
    expect(wordDiff("a b c d", "a d")).toEqual({ added: 0, removed: 2 });
    expect(wordDiff("same\ntext", "same\ntext")).toEqual({ added: 0, removed: 0 });
  });

  it("counts Chinese per character and skips frontmatter", () => {
    expect(wordDiff("今天天氣很好", "今天天氣不好")).toEqual({ added: 1, removed: 1 });
    expect(wordDiff("---\ntags: [a]\n---\nbody", "---\ntags: [a, b, c]\n---\nbody")).toEqual({ added: 0, removed: 0 });
  });

  it("only looks at the changed lines of a long note", () => {
    const lines = Array.from({ length: 3000 }, (_, i) => `line ${i} with some words`);
    const after = [...lines];
    after[1500] = "line 1500 with different words";
    expect(wordDiff(lines.join("\n"), after.join("\n"))).toEqual({ added: 1, removed: 1 });
  });

  it("falls back to counting words for very large rewrites", () => {
    const a = Array.from({ length: 3000 }, (_, i) => `w${i}`).join(" ");
    const b = Array.from({ length: 3000 }, (_, i) => `w${i + 100}`).join(" ");
    expect(wordDiff(a, b)).toEqual({ added: 100, removed: 100 });
  });
});

describe("text cache", () => {
  it("keeps only the most recently used notes and follows renames", () => {
    const c = new TextCache(3);
    c.set("a.md", "A");
    c.set("b.md", "B");
    c.set("c.md", "C");
    c.get("a.md");
    c.set("d.md", "D");
    expect(c.has("b.md")).toBe(false);
    expect(c.has("a.md")).toBe(true);
    c.rename("a.md", "z.md");
    expect(c.get("z.md")).toBe("A");
    expect(c.has("a.md")).toBe(false);
  });
});

describe("exact and net counts in the log", () => {
  const log = (): ActivityLog => new ActivityLog(emptyLog(0), () => DEFAULT_SETTINGS);
  const T = new Date(2026, 11, 15, 9).getTime();

  it("stores words added and removed when the text was compared", () => {
    const l = log();
    l.recordCreate("n.md", T, computeStats("one two three"), T);
    const r = l.recordModify("n.md", T + 60_000, computeStats("one 2 three four"), T + 60_000, { words: { added: 2, removed: 1 } });
    expect(r?.delta?.wordsAdded).toBe(2);
    expect(r?.delta?.wordsRemoved).toBe(1);
    expect(r?.wordsExact).toBe(true);
  });

  it("keeps only the net change when a save in the session was not compared", () => {
    const l = log();
    l.recordCreate("n.md", T, computeStats("one two three"), T);
    l.recordModify("n.md", T + 60_000, computeStats("one two three four"), T + 60_000, { words: { added: 1, removed: 0 } });
    const r = l.recordModify("n.md", T + 120_000, computeStats("one two three four five"), T + 120_000);
    expect(r?.wordsExact).toBeUndefined();
    const card = cardsForDay("2026-12-15", groupUnits([r!]))[0];
    expect(card.diff?.exact).toBe(false);
    expect(diffEl(card.diff!).textContent).toBe("+2 net");
  });

  it("lets a typo that was saved and then fixed cancel out within a session", () => {
    const l = log();
    const start = "the quick fox";
    l.recordCreate("n.md", T, computeStats(start), T);
    // first save of the session: a typo
    const typo = "the quikc fox";
    const s1 = l.recordModify("n.md", T + 60_000, computeStats(typo), T + 60_000, { words: wordDiff(start, typo) });
    expect(s1?.delta?.wordsAdded).toBe(1);
    expect(s1?.delta?.wordsRemoved).toBe(1);
    expect(l.openSession("n.md", T + 62_000, false)?.id).toBe(s1?.id);
    // second save fixes it; the words compare the session's start with now
    const fixed = "the quick fox";
    const s2 = l.recordModify("n.md", T + 62_000, computeStats(fixed), T + 62_000, { words: wordDiff(start, fixed), wordsSinceStart: true });
    expect(s2?.id).toBe(s1?.id);
    expect(s2?.delta?.wordsAdded ?? 0).toBe(0);
    expect(s2?.delta?.wordsRemoved ?? 0).toBe(0);
    expect(s2?.wordsExact).toBe(true);
    // a real addition after that still counts once
    const more = "the quick brown fox";
    const s3 = l.recordModify("n.md", T + 64_000, computeStats(more), T + 64_000, { words: wordDiff(start, more), wordsSinceStart: true });
    expect(s3?.delta?.wordsAdded).toBe(1);
    expect(s3?.delta?.wordsRemoved).toBe(0);
  });

  it("starts a new session after the merge interval", () => {
    const l = log();
    l.recordCreate("n.md", T, computeStats("a"), T);
    l.recordModify("n.md", T + 60_000, computeStats("a b"), T + 60_000, { words: { added: 1, removed: 0 } });
    expect(l.openSession("n.md", T + 60_000 + 11 * 60_000, false)).toBeNull();
    expect(l.openSession("n.md", T + 61_000, true)).toBeNull();
  });

  it("folds a rename soon after creating into one new note under the final name", () => {
    const l = log();
    l.recordCreate("Untitled.md", T, computeStats(""), T);
    l.recordModify("Untitled.md", T + 30_000, computeStats("hello"), T + 30_000, { words: { added: 1, removed: 0 } });
    expect(l.recordRename("Untitled.md", "Daily/2026-12-22.md", T + 60_000)).toBeNull();
    const recs = l.records.filter((r) => !r.est);
    expect(recs.map((r) => [r.kind, r.path, r.folder])).toEqual([
      ["created", "Daily/2026-12-22.md", "Daily"],
      ["edited", "Daily/2026-12-22.md", "Daily"],
    ]);
  });

  it("records a rename that comes long after creating", () => {
    const l = log();
    l.recordCreate("Untitled.md", T, computeStats(""), T);
    const r = l.recordRename("Untitled.md", "Real name.md", T + 30 * 60_000);
    expect(r?.kind).toBe("renamed");
    expect(l.records.find((x) => x.kind === "created")?.path).toBe("Untitled.md");
  });

  it("draws green and red counts for an exact diff", () => {
    const el = diffEl({ add: 640, del: 14, exact: true });
    expect(el.querySelector(".at-diff-add")?.textContent).toBe("+640");
    expect(el.querySelector(".at-diff-del")?.textContent).toBe("−14");
    expect(el.getAttribute("title")).toBe("640 words added, 14 removed");
  });
});
