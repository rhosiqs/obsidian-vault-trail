import { describe, expect, it } from "vitest";
import { importOldData, type MiniAdapter } from "../src/migrate";

function fs(files: Record<string, string>): MiniAdapter & { files: Record<string, string> } {
  return {
    files,
    exists: async (p) => p in files,
    read: async (p) => files[p],
    write: async (p, d) => {
      files[p] = d;
    },
  };
}

const NEW = ".obsidian/plugins/vault-trail";
const OLD = ".obsidian/plugins/activity-timeline";
const ours = JSON.stringify({ id: "activity-timeline", author: "rhosiqs" });

describe("one-time import from the old folder", () => {
  it("copies the log and settings and leaves the old folder", async () => {
    const a = fs({ [`${OLD}/manifest.json`]: ours, [`${OLD}/activity-log.json`]: "LOG", [`${OLD}/data.json`]: "SET" });
    expect(await importOldData(a, NEW)).toBe(true);
    expect(a.files[`${NEW}/activity-log.json`]).toBe("LOG");
    expect(a.files[`${NEW}/data.json`]).toBe("SET");
    expect(a.files[`${OLD}/activity-log.json`]).toBe("LOG");
    expect(await importOldData(a, NEW)).toBe(false);
  });

  it("never overwrites existing Vault Trail data", async () => {
    const a = fs({ [`${OLD}/manifest.json`]: ours, [`${OLD}/activity-log.json`]: "OLD", [`${NEW}/activity-log.json`]: "NEW" });
    expect(await importOldData(a, NEW)).toBe(false);
    expect(a.files[`${NEW}/activity-log.json`]).toBe("NEW");
  });

  it("ignores another plugin that uses the same id", async () => {
    const a = fs({ [`${OLD}/manifest.json`]: JSON.stringify({ id: "activity-timeline", author: "someone else" }), [`${OLD}/data.json`]: "X" });
    expect(await importOldData(a, NEW)).toBe(false);
    expect(a.files[`${NEW}/data.json`]).toBeUndefined();
  });

  it("does nothing without an old folder", async () => {
    expect(await importOldData(fs({}), NEW)).toBe(false);
  });
});
