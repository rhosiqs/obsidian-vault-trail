import { normalizePath } from "obsidian";

/** Plugin id used before the rename to Vault Trail. */
export const OLD_ID = "activity-timeline";
const FILES = ["activity-log.json", "data.json"];

export interface MiniAdapter {
  exists(path: string): Promise<boolean>;
  read(path: string): Promise<string>;
  write(path: string, data: string): Promise<void>;
}

/**
 * The plugin was first released as "activity-timeline". If that folder holds this plugin's
 * data (same author) and the new folder has none of it yet, copy each file over once.
 * The old folder is left untouched. Returns true when anything was copied.
 */
export async function importOldData(adapter: MiniAdapter, dir: string | undefined): Promise<boolean> {
  if (!dir) return false;
  const parent = dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : "";
  const oldDir = normalizePath(parent ? `${parent}/${OLD_ID}` : OLD_ID);
  if (oldDir === normalizePath(dir)) return false;
  if (await adapter.exists(normalizePath(`${dir}/activity-log.json`))) return false;
  const oldManifest = normalizePath(`${oldDir}/manifest.json`);
  if (!(await adapter.exists(oldManifest))) return false;
  const m = JSON.parse(await adapter.read(oldManifest)) as { id?: string; author?: string };
  if (m.id !== OLD_ID || m.author !== "rhosiqs") return false; // another plugin that uses the same id
  let copied = false;
  for (const f of FILES) {
    const from = normalizePath(`${oldDir}/${f}`);
    const to = normalizePath(`${dir}/${f}`);
    if ((await adapter.exists(from)) && !(await adapter.exists(to))) {
      await adapter.write(to, await adapter.read(from));
      copied = true;
    }
  }
  return copied;
}
