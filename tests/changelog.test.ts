import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- plain ES module script without types
import { changelogSection } from "../scripts/release-notes.mjs";

// tests run from the repository root
const read = (p: string): string => readFileSync(join(process.cwd(), p), "utf8");

describe("release notes", () => {
  it("has a CHANGELOG section for the version being released", () => {
    const version = (JSON.parse(read("manifest.json")) as { version: string }).version;
    const section = (changelogSection as (t: string, v: string) => string | null)(read("CHANGELOG.md"), version);
    expect(section, `CHANGELOG.md needs a "## [${version}]" section`).toBeTruthy();
    expect(section).toMatch(/^### /m);
  });

  it("stops a section at the next version", () => {
    const text = "# C\n\n## [1.1.0] - x\n\n### Added\n\n- b\n\n## [1.0.0] - y\n\n- a\n\n[1.1.0]: url\n";
    expect((changelogSection as (t: string, v: string) => string | null)(text, "1.1.0")).toBe("### Added\n\n- b");
    expect((changelogSection as (t: string, v: string) => string | null)(text, "1.0.0")).toBe("- a");
    expect((changelogSection as (t: string, v: string) => string | null)(text, "2.0.0")).toBeNull();
  });
});
