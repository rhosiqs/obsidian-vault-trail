import { DayIndex } from "../src/model";
import { SettingsTab } from "../src/settings-tab";
import { DEFAULT_SETTINGS, type Settings } from "../src/types";
import { sampleRecords } from "../tests/fixtures";

const params = new URLSearchParams(location.search);
const records = sampleRecords(new Date().toISOString().slice(0, 10)).records;
const settings: Settings = {
  ...DEFAULT_SETTINGS,
  look: (params.get("look") as "composed") ?? "composed",
  excludedFolders: ["Templates/", "Archive/Private/"],
  excludedTags: ["#draft"],
};
const lanes = ["#reading", "#exp", "#method", "#project/long-nested-name", "#thesis", "#data", "#idea", ""];
const plugin = {
  settings,
  log: { records },
  getIndex: () => new DayIndex(records),
  laneDefs: () => lanes.map((key) => ({ key })),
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
