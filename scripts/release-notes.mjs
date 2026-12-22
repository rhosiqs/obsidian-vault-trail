// Prints the release notes for one version: its section of CHANGELOG.md plus install steps.
// Usage: node scripts/release-notes.mjs 1.2.3
import { readFileSync } from "node:fs";

export function changelogSection(text, version) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && (l.startsWith("## [") || /^\[[^\]]+\]: /.test(l)));
  if (end < 0) end = lines.length;
  return lines.slice(start + 1, end).join("\n").trim();
}

const INSTALL =
  "To install, copy main.js, manifest.json and styles.css into <vault>/.obsidian/plugins/vault-trail/ and turn the plugin on in Settings > Community plugins, or add rhosiqs/obsidian-vault-trail in BRAT.";

if (process.argv[1] && process.argv[1].endsWith("release-notes.mjs")) {
  const version = process.argv[2];
  const section = changelogSection(readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8"), version);
  if (!section) {
    console.error(`CHANGELOG.md has no section for ${version}`);
    process.exit(1);
  }
  process.stdout.write(`${section}\n\n---\n\n${INSTALL}\n`);
}
