import { SettingsTab } from "../src/settings-tab";
import { TagColors } from "../src/tagcolor";
import { DEFAULT_SETTINGS, type Settings } from "../src/types";
import { sampleRecords } from "../tests/fixtures";

const params = new URLSearchParams(location.search);
const records = sampleRecords(new Date().toISOString().slice(0, 10)).records;
const settings: Settings = {
  ...DEFAULT_SETTINGS,
  excludedFolders: ["Templates/", "Archive/Private/"],
  excludedTags: ["#draft"],
};
const colors = new TagColors();
const plugin = {
  settings,
  tagColor: (t: string) => colors.get(t),
  log: { records },
  saveSettings: async () => {},
  setPrivacy: async () => {},
  buildEstimatedHistory: async () => {},
  exportHistory: async () => {},
  clearHistory: async () => {},
};
const tab = new SettingsTab({} as never, plugin as never);
const host = document.getElementById("app") as HTMLElement;
host.className = "vertical-tab-content";
host.style.width = `${Number(params.get("w") ?? 760)}px`;
host.appendChild((tab as unknown as { containerEl: HTMLElement }).containerEl);
tab.display();
(window as unknown as { ready: boolean }).ready = true;
