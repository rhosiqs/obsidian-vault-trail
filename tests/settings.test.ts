import { describe, expect, it } from "vitest";
import { readSettings } from "../src/settings";
import { DEFAULT_SETTINGS } from "../src/types";

describe("readSettings", () => {
  it("starts with the defaults", () => {
    for (const raw of [null, undefined, "x", {}]) expect(readSettings(raw)).toEqual(DEFAULT_SETTINGS);
  });

  it("carries over the settings of 1.2 and drops the lanes", () => {
    const old = {
      look: "composed", laneSource: "folders", laneMode: "manual", manualTagLanes: [{ key: "#a", color: "lane-1" }], autoLaneCount: 6, nestedTags: true,
      zoom: 1.1, excludedFolders: ["Templates/"], excludedTags: ["#draft"], mergeMinutes: 25, privacy: true, privacyScope: "all", estimatedOffered: true,
      collapsed: { panel: { timeline: true, day: false }, laneHeader: { timeline: true, day: true }, laneHeaderSide: { timeline: true, day: true } },
    };
    expect(readSettings(old)).toEqual({
      look: "loam", theme: "auto", topics: "folders", nestedTags: true, zoom: 1.1, excludedFolders: ["Templates/"], excludedTags: ["#draft"], mergeMinutes: 25,
      privacy: true, privacyScope: "all", estimatedOffered: true, panelClosed: { timeline: true, day: false }, hourPx: { day: 0, week: 0 }, tagColors: {},
    });
    expect(readSettings({ look: "obsidian" }).look).toBe("obsidian");
  });

  it("keeps its own settings when they are read again", () => {
    const s = readSettings({ theme: "light", topics: "folders", panelClosed: { timeline: false, day: true }, zoom: 0.8, hourPx: { day: 0, week: 96.5 }, tagColors: { lab: 3, __proto__x: 0 } });
    expect(s.tagColors.lab).toBe(3);
    expect(readSettings(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it("replaces values that make no sense", () => {
    expect(readSettings({ theme: "sepia", zoom: 99, mergeMinutes: "abc", excludedTags: ["#a", 3, null], panelClosed: null, collapsed: 5, hourPx: { day: -3, week: "wide" }, tagColors: { a: 99, b: "x", c: -1 } })).toEqual({ ...DEFAULT_SETTINGS, zoom: 2, excludedTags: ["#a"] });
  });
});
