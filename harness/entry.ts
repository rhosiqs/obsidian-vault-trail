import { DEFAULT_COLLAPSED, type Collapsed } from "../src/types";
import { today } from "../src/dates";
import { DayIndex } from "../src/model";
import { initialState, renderInto } from "../src/view";
import type { UIState, ViewContext } from "../src/views/context";
import { sampleRecords } from "../tests/fixtures";

const LANES = ["#reading", "#exp", "#method", "#project/long-nested-name", "#thesis", "#data", "#idea", ""].map((k, i) => ({ key: k, label: k || "No tag", color: `var(--at-lane-${i + 1})` }));
const params = new URLSearchParams(location.search);
const TODAY = today();
const data = params.get("empty") ? { records: [], trackingStart: Date.now() } : sampleRecords(TODAY);
if (params.get("busy")) {
  const base = new Date(); base.setHours(0, 0, 0, 0);
  for (let i = 0; i < 30; i++) data.records.push({ id: "busyday" + i, t: base.getTime() - 4 * 86400000 + 8 * 3600000 + i * 900000, kind: i % 3 ? "edited" : "created", path: `Daily/2025-01-${String(i + 1).padStart(2, "0")}.md`, folder: "Daily", tags: i % 2 ? ["#idea"] : [], est: true });
  data.records.sort((a, b) => a.t - b.t);
}
const narrow = params.get("w") === "360";
const width = Number(params.get("w") ?? 1280);
const container = document.getElementById("app") as HTMLElement;
container.style.width = `${width}px`;
container.style.height = `${Number(params.get("h") ?? 900)}px`;
let collapsed: Collapsed = JSON.parse(params.get("collapsed") ?? "null") ?? DEFAULT_COLLAPSED;
let zoom = Number(params.get("zoom") ?? 1);
let state: UIState = { ...initialState(), ...(JSON.parse(params.get("state") ?? "{}") as Partial<UIState>) };
const index = new DayIndex(data.records);
function render(): void {
  const ctx: ViewContext = {
    host: container, index, lanes: LANES, source: (params.get("src") as "tags") ?? "tags", match: (params.get("src") as "tags") ?? "tags", today: TODAY, narrow, width: width / zoom, state,
    vault: { total: 2_480_000_000, parts: [{ key: "images", label: "Images", bytes: 1_510_000_000, files: 912 }, { key: "pdf", label: "PDF", bytes: 520_000_000, files: 64 }, { key: "notes", label: "Notes", bytes: 310_000_000, files: 1284 }, { key: "canvas", label: "Canvas and bases", bytes: 40_000_000, files: 12 }, { key: "other", label: "Other", bytes: 100_000_000, files: 37 }] }, zoom, setZoom: (z) => { zoom = Math.round(Math.max(0.5, Math.min(2, z)) * 100) / 100; render(); },
    trackingStart: data.trackingStart, hasEstimates: data.records.some((r) => r.est), showFirstRun: !!params.get("first"),
    mergeMinutes: 10, privacy: false, totalNotes: 1284, collapsed,
    setCollapsed: (part, closed) => { const v = state.mode === "day" ? "day" : "timeline"; collapsed = { ...collapsed, [part]: { ...collapsed[part], [v]: closed } }; render(); },
    set: (p) => { state = { ...state, ...p }; render(); },
    setFilters: (p) => { state = { ...state, filters: { ...state.filters, ...p } }; render(); },
    setSource: () => {}, openPath: () => {}, pathExists: () => true, openSettings: () => {}, buildEstimated: () => {}, dismissFirstRun: () => {},
    openBatch: (c) => { state = { ...state, mode: "detail", day: c.day, openBatches: { [c.id]: 5 } }; render(); },
  };
  renderInto(container, ctx, params.get("look") ?? "composed");
}
render();
(window as unknown as { ready: boolean }).ready = true;
