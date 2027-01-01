import { describe, expect, it, vi } from "vitest";
import { mainTag, TagColors, TAG_COLORS } from "../src/tagcolor";

describe("TagColors", () => {
  it("has one colour for all tags under a main tag", () => {
    expect(["#lab", "#lab/mi", "#lab/x/y"].map(mainTag)).toEqual(["lab", "lab", "lab"]);
    const c = new TagColors();
    expect(c.get("#lab/mi")).toBe(c.get("#lab"));
    expect(c.get("#label")).not.toBe(c.get("#lab"));
  });

  it("uses every colour before one is shared", () => {
    const c = new TagColors();
    const tags = Array.from({ length: TAG_COLORS }, (_, i) => `#t${i}`);
    c.learn(tags);
    expect(new Set(tags.map((t) => c.get(t))).size).toBe(TAG_COLORS);
    expect(c.get("#one-more")).toBe(0);
  });

  it("keeps a colour when other tags come and go, and after a restart", () => {
    let saved: Record<string, number> = {};
    const changed = vi.fn((all: Record<string, number>) => (saved = all));
    const c = new TagColors({}, changed);
    c.learn(["#exam", "#lab"]);
    const lab = c.get("#lab");
    c.learn(["#new", "#lab"]);
    expect(c.get("#lab")).toBe(lab);
    expect(changed).toHaveBeenCalledTimes(2);
    const again = new TagColors(JSON.parse(JSON.stringify(saved)) as Record<string, number>, changed);
    again.learn(["#lab", "#new"]);
    expect(again.get("#lab")).toBe(lab);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it("takes names that objects have themselves", () => {
    const c = new TagColors();
    c.learn(["#constructor", "#__proto__"]);
    expect(c.get("#constructor")).not.toBe(c.get("#__proto__"));
  });
});
