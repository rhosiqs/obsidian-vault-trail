import { describe, expect, it } from "vitest";
import { changeAmount, computeStats, countWords, diffStats, hashPath, mergeDelta, normalizeTag } from "../src/stats";

describe("countWords", () => {
  it("counts latin words", () => {
    expect(countWords("Hello world, it's a test.")).toBe(5);
  });
  it("counts each CJK character as a word", () => {
    expect(countWords("植物科學 is fun")).toBe(6);
  });
  it("ignores punctuation-only text", () => {
    expect(countWords("— … !!")).toBe(0);
  });
});

describe("computeStats", () => {
  const note = `---
tags: [Exp, data]
aliases:
  - x
---
# Run 07

Some text with #idea and #method/qpcr and an issue #123.
- [ ] open task
- [x] done task
* [X] another done
1. [ ] numbered open
- [-] cancelled
See [[Other note]] and ![[img.png]] and [site](https://example.com).

\`\`\`
#notatag [[not a link]]
- [ ] not a task
\`\`\`
`;
  const s = computeStats(note);
  it("reads tasks", () => {
    expect(s.tasksOpen).toBe(2);
    expect(s.tasksDone).toBe(2);
  });
  it("reads links outside code", () => {
    expect(s.links).toBe(3);
  });
  it("reads frontmatter and inline tags, lower-cased, skipping numbers and code", () => {
    expect(s.tags).toEqual(["#data", "#exp", "#idea", "#method/qpcr"]);
  });
  it("counts words without frontmatter", () => {
    expect(s.words).toBeGreaterThan(20);
    expect(computeStats("---\ntitle: a b c\n---\none two").words).toBe(2);
  });
  it("reads list-style frontmatter tags", () => {
    expect(computeStats("---\ntags:\n  - a\n  - \"#b\"\n---\n").tags).toEqual(["#a", "#b"]);
  });
});

describe("diffStats / mergeDelta", () => {
  const a = { words: 100, tasksOpen: 2, tasksDone: 1, links: 3, tags: ["#a", "#b"] };
  const b = { words: 80, tasksOpen: 1, tasksDone: 3, links: 5, tags: ["#b", "#c"] };
  it("diffs counts", () => {
    const d = diffStats(a, b);
    expect(d).toMatchObject({ wordsAdded: 0, wordsRemoved: 20, tasksAdded: 1, tasksDone: 2, linksAdded: 2, linksRemoved: 0 });
    expect(d.tagsAdded).toEqual(["#c"]);
    expect(d.tagsRemoved).toEqual(["#a"]);
  });
  it("merges deltas and cancels tag add/remove", () => {
    const m = mergeDelta(diffStats(a, b), diffStats(b, a));
    expect(m.wordsAdded).toBe(20);
    expect(m.wordsRemoved).toBe(20);
    expect(m.tagsAdded).toEqual([]);
    expect(m.tagsRemoved).toEqual([]);
  });
  it("weights change amount", () => {
    expect(changeAmount(diffStats(a, b))).toBe(20 + 10 * 3 + 5 * 2 + 5 * 2);
  });
});

describe("helpers", () => {
  it("normalizes tags", () => {
    expect(normalizeTag("##Foo")).toBe("#foo");
    expect(normalizeTag(" bar ")).toBe("#bar");
  });
  it("hashes paths stably and differently", () => {
    expect(hashPath("a/b.md")).toBe(hashPath("a/b.md"));
    expect(hashPath("a/b.md")).not.toBe(hashPath("a/c.md"));
  });
});
