import { addDays, parseDay, today } from "../src/dates";
import { DayIndex } from "../src/model";
import { clampZoom } from "../src/settings";
import { emptyDelta } from "../src/stats";
import { TagColors } from "../src/tagcolor";
import type { Look, Theme } from "../src/types";
import { popoverIn } from "../src/ui/menu";
import { initialState, renderInto } from "../src/view";
import { nextState, roomFor, type UIState, type ViewContext } from "../src/views/context";
import { FIRST_FILES } from "../src/views/daydetail";
import { scrollToDay } from "../src/views/timeline";
import { busyMonths, sampleRecords } from "../tests/fixtures";

/* Draws the view with sample records, for screenshots. Parameters: w, h, look, state, src, zoom, closed, empty, first, nested, gone, full (something on most days), many (days with 20 more records each, to time a large history). */
const params = new URLSearchParams(location.search);
const TODAY = params.get("today") ?? today();
const data = params.get("empty") ? { records: [], trackingStart: Date.now() } : sampleRecords(TODAY);
for (let d = Number(params.get("many") ?? 0); d > 0; d--)
  for (let i = 0; i < 20; i++) {
    const t = parseDay(addDays(TODAY, -d)).getTime() + (9 * 60 + i * 23) * 60_000;
    data.records.push({ id: `m${d}-${i}`, t, kind: i % 5 ? "edited" : "created", path: `Notes/${(d * 7 + i) % 900}.md`, folder: "Notes", tags: [`#t${i % 7}`, `#u${d % 40}`], delta: { ...emptyDelta(), wordsAdded: 10 + ((d * i) % 300), wordsRemoved: i % 9 }, wordsExact: true });
  }
if (params.get("full")) data.records.push(...busyMonths(TODAY));
// nested tags, to see that those under one main tag share its colour
const NESTED: Record<string, string> = { "#exp": "#lab/exp", "#data": "#lab/data", "#method": "#thesis/method", "#admin": "#lab/admin" };
const nest = (tags: string[]): string[] => tags.map((t) => NESTED[t] ?? t);
for (const r of data.records) {
  r.tags = nest(r.tags);
  if (r.delta) r.delta = { ...r.delta, tagsAdded: nest(r.delta.tagsAdded), tagsRemoved: nest(r.delta.tagsRemoved) };
}
if (params.get("many") || params.get("full")) data.records.sort((a, b) => a.t - b.t);
const width = Number(params.get("w") ?? 1280);
const container = document.getElementById("app") as HTMLElement;
container.style.width = `${width}px`;
container.style.height = `${Number(params.get("h") ?? 900)}px`;
const look: Look = params.get("look") === "obsidian" ? "obsidian" : "loam";
let theme = (params.get("force") ?? "auto") as Theme;
let zoom = Number(params.get("zoom") ?? 1);
let source: "tags" | "folders" = params.get("src") === "folders" ? "folders" : "tags";
let panelClosed = !!params.get("closed");
let state: UIState = { ...initialState(), day: TODAY, ...(JSON.parse(params.get("state") ?? "{}") as Partial<UIState>) };
let index = new DayIndex(data.records);
let hourPx = { day: Number(params.get("hday") ?? 0), week: Number(params.get("hweek") ?? 0) };
const colors = new TagColors();
colors.learn(index.topics("tags", false).keys());
const dayPan = { day: "", at: 0 };

function context(): ViewContext {
  return {
    host: container, index, source, nested: !!params.get("nested"), today: TODAY, width: width / zoom, room: roomFor(width / zoom), state,
    vault: { total: 2_480_000_000, parts: [{ key: "images", label: "Images", bytes: 1_510_000_000, files: 912 }, { key: "pdf", label: "PDF", bytes: 520_000_000, files: 64 }, { key: "notes", label: "Notes", bytes: 310_000_000, files: 1284 }, { key: "canvas", label: "Canvas and bases", bytes: 40_000_000, files: 12 }, { key: "other", label: "Other", bytes: 100_000_000, files: 37 }] },
    tagColor: (t) => colors.get(t),
    look, theme, dark: theme === "auto" ? document.body.classList.contains("theme-dark") : theme === "dark",
    setTheme: (t) => { theme = t; render(); },
    zoom, setZoom: (z) => { zoom = clampZoom(z); render(); },
    trackingStart: data.trackingStart, showFirstRun: !!params.get("first"), mergeMinutes: 10, totalNotes: 1284, panelClosed,
    setPanelClosed: (closed) => { panelClosed = closed; render(); },
    hourPx, setHourPx: (v, px) => { hourPx = { ...hourPx, [v]: px }; }, dayPan,
    set: (p) => { state = nextState(state, p); render(); if (p.searchOpen) container.querySelector<HTMLElement>(".at-search-input")?.focus(); },
    setFilters: (p) => { state = { ...state, filters: { ...state.filters, ...p } }; render(); },
    setSource: (s) => { source = s; render(); },
    openPath: (p, tab) => { document.title = `${tab ? "tab " : ""}${p}`; }, pathExists: (p) => p !== params.get("gone"), openSettings: () => { document.title = "settings"; }, buildEstimated: () => {}, dismissFirstRun: () => {},
    openBatch: (c) => { const u = c.units[0]; state = { ...state, mode: "detail", day: c.day, openBatches: { [u.type === "batch" ? u.id : c.id]: FIRST_FILES } }; render(); },
    live: context,
  };
}
function render(): void {
  const old = container.querySelector(".at-scroll")?.scrollTop ?? 0;
  const reopen = popoverIn(container)?.keep();
  const { root, scroll } = renderInto(container, context());
  scroll.scrollTop = old;
  reopen?.(root);
  if (state.scrollTo) { const d = state.scrollTo; state = { ...state, scrollTo: undefined }; scrollToDay(scroll, d, zoom); }
}
render();
Object.assign(window, { ready: true, redraw: render, reindex: () => { index = new DayIndex(data.records); render(); } });
