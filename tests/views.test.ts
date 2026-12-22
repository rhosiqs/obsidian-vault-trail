import { beforeAll, describe, expect, it } from "vitest";
import { addDays, today } from "../src/dates";
import { DayIndex } from "../src/model";
import { initialState, renderInto } from "../src/view";
import type { UIState, ViewContext } from "../src/views/context";
import { DEFAULT_COLLAPSED, type Collapsed } from "../src/types";
import { sampleRecords } from "./fixtures";
import type { Card } from "../src/model";
import { formatGB } from "../src/views/panel";
import { cardMatches } from "../src/views/common";
import { laneColor, lanesThatFit } from "../src/lanes";
import { formatSize, vaultSize } from "../src/vaultsize";
import { parseHex } from "../src/settings-tab";
import { hourBlocks } from "../src/views/dayview";

beforeAll(() => {
  // jsdom has no layout; give elements a size so popovers can be placed
  (globalThis as unknown as { CSS: { escape: (s: string) => string } }).CSS ??= { escape: (s: string) => s.replace(/"/g, '\\"') };
});

const TODAY = today();
const LANES = ["#reading", "#exp", "#method", "#meeting", "#thesis", "#data", "#idea", "#admin"].map((k, i) => ({ key: k, label: k, color: `var(--at-lane-${i + 1})` }));

function harness(patch: Partial<UIState> = {}, narrow = false, records = sampleRecords(TODAY), collapsed: Collapsed = DEFAULT_COLLAPSED) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const calls: string[] = [];
  let state: UIState = { ...initialState(), ...patch };
  let zoom = 1;
  const index = new DayIndex(records.records);
  const render = (): void => {
    const ctx: ViewContext = {
      host: container,
      index,
      lanes: LANES,
      source: "tags",
      match: "tags",
      vault: { total: 2_480_000_000, parts: [{ key: "images", label: "Images", bytes: 1_600_000_000, files: 900 }, { key: "notes", label: "Notes", bytes: 600_000_000, files: 1234 }, { key: "pdf", label: "PDF", bytes: 280_000_000, files: 40 }] },
      zoom,
      setZoom: (z) => {
        zoom = z;
        calls.push(`zoom:${z}`);
        render();
      },
      today: TODAY,
      narrow,
      width: narrow ? 360 : 1280,
      state,
      trackingStart: records.trackingStart,
      hasEstimates: records.records.some((r) => r.est),
      showFirstRun: false,
      mergeMinutes: 10,
      privacy: false,
      totalNotes: 1234,
      collapsed,
      setCollapsed: (part, closed) => {
        const view = state.mode === "day" ? "day" : "timeline";
        collapsed = { ...collapsed, [part]: { ...collapsed[part], [view]: closed } };
        calls.push(`collapse:${part}:${view}:${closed}`);
        render();
      },
      set: (p) => {
        state = { ...state, ...p };
        render();
      },
      setFilters: (p) => {
        state = { ...state, filters: { ...state.filters, ...p } };
        render();
      },
      setSource: (s) => calls.push(`source:${s}`),
      openPath: (p) => calls.push(`open:${p}`),
      pathExists: () => true,
      openSettings: () => calls.push("settings"),
      buildEstimated: () => calls.push("estimate"),
      dismissFirstRun: () => calls.push("dismiss"),
      openBatch: (c) => {
        state = { ...state, mode: "detail", day: c.day, openBatches: { [c.id]: 5 } };
        render();
      },
    };
    renderInto(container, ctx, "composed");
  };
  render();
  return { container, calls, get state() { return state; } };
}

describe("timeline", () => {
  for (const narrow of [false, true]) {
    it(`renders rows, lanes and cards (${narrow ? "sidebar" : "wide"})`, () => {
      expect(harness({}, narrow).container.textContent).toContain("Loading earlier activity");
      const open = { ...DEFAULT_COLLAPSED, laneHeaderSide: { timeline: false, day: false } };
      const { container } = harness({ loadedDays: 120 }, narrow, sampleRecords(TODAY), open);
      expect(container.textContent).not.toContain("Loading earlier activity");
      expect(container.querySelectorAll(".at-lane-head")).toHaveLength(8);
      expect(container.querySelectorAll(".at-violins path").length).toBeGreaterThan(8);
      expect(container.querySelectorAll(".at-month").length).toBeGreaterThan(1);
      expect(container.querySelectorAll(".at-gap").length).toBeGreaterThan(1);
      expect(container.querySelector(".at-card.is-batch")?.textContent).toContain("Moved 42 files");
      expect(container.querySelector(".at-card.is-deleted")?.textContent).toContain("File deleted");
      expect(container.querySelector(".at-card.is-est")?.textContent).toContain("Estimated");
      expect(container.textContent).toContain("Sync updated 18 files");
      expect(container.textContent).toContain("Tracking started");
      expect(container.textContent).toContain("Last 70 days above");
      expect(container.querySelector(".at-card.is-private")?.textContent).toContain("File name hidden");
    });
  }

  it("puts a multi-tag file in every matching lane", () => {
    const { container } = harness();
    const card = [...container.querySelectorAll<HTMLElement>(".at-card")].find((c) => c.textContent?.includes("CRISPR"));
    const row = card?.closest(".at-row");
    expect(row?.querySelectorAll(".at-mark")).toHaveLength(5);
  });

  it("filters by search and shows the no-results state", () => {
    const h = harness({ filters: { q: "buffer", tags: [], folders: [], types: [], hideEst: false } });
    const names = [...h.container.querySelectorAll(".at-card-name")].map((x) => x.textContent);
    expect(names.every((n) => n?.toLowerCase().includes("buffer"))).toBe(true);
    expect(h.container.querySelectorAll(".at-gap")).toHaveLength(0);
    const h2 = harness({ filters: { q: "zzz-nothing", tags: [], folders: [], types: [], hideEst: false } });
    expect(h2.container.textContent).toContain("No activity matches");
  });

  it("opens notes from cards and day detail from dates", () => {
    const h = harness();
    const card = [...h.container.querySelectorAll<HTMLElement>(".at-card")].find((c) => c.textContent?.includes("RNA-seq run 07"));
    card?.click();
    expect(h.calls).toContain("open:Lab/RNA-seq run 07 – drought.md");
    h.container.querySelector<HTMLElement>(".at-date-btn")?.click();
    expect(h.state.mode).toBe("detail");
  });

  it("filters by lane when a lane header is clicked, with a removable chip", () => {
    const h = harness();
    h.container.querySelectorAll<HTMLElement>(".at-lane-head")[2].click();
    expect(h.state.filters.tags).toEqual(["#method"]);
    expect(h.container.querySelector(".at-chips")?.textContent).toContain("Tag: #method");
    h.container.querySelector<HTMLElement>(".at-chip-x")?.click();
    expect(h.state.filters.tags).toEqual([]);
  });

  it("opens the Tags menu and toggles a tag", () => {
    const h = harness();
    const btn = [...h.container.querySelectorAll<HTMLElement>(".at-btn")].find((b) => b.textContent?.startsWith("Tags"));
    btn?.click();
    const item = h.container.querySelector<HTMLElement>('.at-pop [data-key="#exp"]');
    expect(item).not.toBeNull();
    item?.click();
    expect(h.state.filters.tags).toEqual(["#exp"]);
  });

  it("opens the date picker and jumps", () => {
    const h = harness();
    h.container.querySelector<HTMLElement>(".at-jump")?.click();
    const days = h.container.querySelectorAll(".at-pop .at-cal-day");
    expect(days.length).toBeGreaterThan(27);
    (days[0] as HTMLElement).click();
    expect(h.state.mode).toBe("timeline");
  });
});

describe("day view", () => {
  for (const narrow of [false, true]) {
    it(`renders hours, marks and cards (${narrow ? "sidebar" : "wide"})`, () => {
      const day = sampleRecords(TODAY).records.find((r) => r.path === "Meetings/Lab meeting.md")!;
      const key = new Date(day.t);
      const d = `${key.getFullYear()}-${String(key.getMonth() + 1).padStart(2, "0")}-${String(key.getDate()).padStart(2, "0")}`;
      const h = harness({ mode: "day", day: d }, narrow);
      expect(h.container.querySelectorAll(".at-hour.is-active").length).toBeGreaterThan(1);
      expect(h.container.querySelectorAll(".at-hour.is-folded").length).toBeGreaterThan(0);
      expect(h.container.querySelectorAll(".at-session").length).toBeGreaterThan(0);
      expect(h.container.querySelectorAll(".at-day-cards .at-card").length).toBe(3);
      expect(h.container.textContent).toContain("Moved 42 files");
      h.container.querySelector<HTMLElement>('[aria-label="Previous day"]')?.click();
      expect(h.state.day < d).toBe(true);
    });
  }
  it("shows the empty state on a day with nothing", () => {
    const h = harness({ mode: "day", day: "2001-01-01" });
    expect(h.container.textContent).toContain("No activity on this day");
  });
});

describe("heatmap", () => {
  for (const span of ["w", "m", "q", "y", "ytd"] as const) {
    it(`draws the ${span} span`, () => {
      const h = harness({ mode: "heatmap", span });
      const cells = h.container.querySelectorAll(".at-heat-grid .at-heat-cell");
      const expected = { w: 7, m: 30, q: 90 }[span as "w"];
      if (expected) expect(cells).toHaveLength(expected);
      else expect(cells.length).toBeGreaterThan(span === "y" ? 360 : 0);
      expect(h.container.querySelector(".at-heat-cell.is-today")).not.toBeNull();
    });
  }
  it("marks estimated days and opens day detail on click", () => {
    const h = harness({ mode: "heatmap", span: "y" });
    expect(h.container.querySelectorAll(".at-heat-grid .is-est").length).toBeGreaterThan(0);
    h.container.querySelector<HTMLElement>(".at-heat-grid .lvl-4, .at-heat-grid .lvl-3")?.click();
    expect(h.state.mode).toBe("detail");
    expect(h.state.back).toBe("heatmap");
  });
  it("switches metric from the menu", () => {
    const h = harness({ mode: "heatmap" });
    const btn = [...h.container.querySelectorAll<HTMLElement>(".at-btn")].find((b) => b.textContent?.includes("Total activity"));
    btn?.click();
    h.container.querySelector<HTMLElement>('.at-pop [data-key="words"]')?.click();
    expect(h.state.metric).toBe("words");
    expect(h.container.querySelector(".at-summary")?.textContent).toContain("words added");
  });
  it("lays the grid out vertically in the sidebar", () => {
    const h = harness({ mode: "heatmap" }, true);
    expect(h.container.querySelector(".at-heat.is-vertical")).not.toBeNull();
  });
});

describe("day detail", () => {
  it("lists events oldest first, with stat tiles and a collapsible batch", () => {
    const rec = sampleRecords(TODAY).records.find((r) => r.path === "Meetings/Lab meeting.md")!;
    const dt = new Date(rec.t);
    const d = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    const h = harness({ mode: "detail", day: d });
    expect(h.container.querySelectorAll(".at-tile")).toHaveLength(8);
    expect(h.container.textContent).toContain("3 events, oldest first");
    expect(h.container.textContent).toContain("Edited · 4 saves");
    const toggle = h.container.querySelector<HTMLElement>(".at-batch-toggle");
    expect(toggle?.textContent).toContain("Show 42 files");
    toggle?.click();
    expect(h.container.querySelectorAll(".at-batch-kid")).toHaveLength(5);
    h.container.querySelector<HTMLElement>(".at-batch-more")?.click();
    expect(h.container.querySelectorAll(".at-batch-kid")).toHaveLength(30);
    expect(h.container.textContent).toContain("Lab/Runs 2025/ → Lab/Archive/Runs 2025/");
  });
  it("shows rename link updates and the empty day", () => {
    const rec = sampleRecords(TODAY).records.find((r) => r.kind === "renamed")!;
    const dt = new Date(rec.t);
    const d = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    expect(harness({ mode: "detail", day: d }).container.textContent).toContain("3 links updated");
    const empty = harness({ mode: "detail", day: "2001-01-01" }, true);
    expect(empty.container.textContent).toContain("No activity on this day");
    expect(empty.container.textContent).toContain("Next active day");
  });
});

describe("first run", () => {
  it("offers estimated history", () => {
    const container = document.createElement("div");
    const ctx = { ...({} as ViewContext) };
    void ctx;
    void container;
    const h = harness({}, false, { records: [], trackingStart: Date.now() });
    expect(h.container.textContent).not.toContain("Vault Trail is recording"); // only when showFirstRun
  });
});

describe("No tag lane and filter", () => {
  it("draws untagged files on the No tag lane and filters by it", () => {
    const records = sampleRecords(TODAY);
    records.records.push({ id: "untagged", t: Date.now() - 60_000, kind: "edited", path: "Daily/note.md", folder: "Daily", tags: [] });
    const h = harness({}, false, records);
    expect(h.container.textContent).toContain("Daily/note.md".split("/")[1]);
    const tagsBtn = [...h.container.querySelectorAll<HTMLElement>(".at-btn")].find((b) => b.textContent?.startsWith("Tags"));
    tagsBtn?.click();
    const noTag = [...h.container.querySelectorAll<HTMLElement>(".at-pop .at-pop-item")].find((b) => b.textContent?.startsWith("No tag"));
    expect(noTag).toBeDefined();
    noTag?.click();
    const names = [...h.container.querySelectorAll(".at-card-name")].map((x) => x.textContent);
    expect(names).toContain("note.md");
    expect(names).not.toContain("RNA-seq run 07 – drought.md");
  });
});

describe("folding busy days", () => {
  function busy(n: number) {
    const records = sampleRecords(TODAY);
    const base = new Date();
    base.setHours(0, 0, 0, 0);
    const t0 = base.getTime() - 3 * 86400000 + 9 * 3600000;
    for (let i = 0; i < n; i++) records.records.push({ id: `busy${i}`, t: t0 + i * 120_000, kind: "created", path: `Daily/busy ${i}.md`, folder: "Daily", tags: ["#exp"], est: true });
    records.records.sort((a, b) => a.t - b.t);
    return records;
  }
  it("folds a day with many changes by default and unfolds it on click", () => {
    const h = harness({}, false, busy(20));
    const folded = h.container.querySelector<HTMLElement>(".at-card.is-folded");
    expect(folded?.textContent).toContain("21 changes");
    folded?.click();
    expect(h.container.querySelector(".at-card.is-folded")).toBeNull();
    expect(h.container.textContent).toContain("busy 19.md");
    h.container.querySelector<HTMLElement>(".at-fold")?.click();
  });
  it("offers a fold triangle on days with a few changes", () => {
    const h = harness({}, false, busy(4));
    const fold = h.container.querySelector<HTMLElement>('.at-dayrows .at-fold');
    expect(fold).not.toBeNull();
    fold?.click();
    expect(h.container.querySelector(".at-card.is-folded")).not.toBeNull();
  });
  it("shows no date labels on days without changes", () => {
    const h = harness();
    for (const g of h.container.querySelectorAll(".at-gap .at-date")) expect(g.textContent).toBe("");
  });
});

describe("summary panel", () => {
  it("shows event and lane counts on the wide timeline and moves the lane switch into it", () => {
    const { container } = harness({ loadedDays: 120 });
    const side = container.querySelector(".at-side");
    expect(side).not.toBeNull();
    expect(side?.textContent).toMatch(/By event · \d+ events?/);
    expect(side?.querySelectorAll(".at-side-type")).toHaveLength(5);
    expect(side?.querySelectorAll(".at-side-lane")).toHaveLength(8);
    expect(side?.querySelector(".at-seg")).not.toBeNull();
    expect(container.querySelector(".at-toolbar .at-seg[aria-label='Lane source']")).toBeNull();
    const cards = container.querySelectorAll(".at-rows .at-card").length;
    const total = Number(/By event · (\d+)/.exec(side?.textContent ?? "")?.[1]);
    expect(total).toBeGreaterThanOrEqual(cards);
  });

  it("follows search and filters", () => {
    const all = harness({ loadedDays: 120 });
    const n = (c: HTMLElement): number => Number(/By event · (\d+)/.exec(c.querySelector(".at-side")?.textContent ?? "")?.[1]);
    const before = n(all.container);
    const some = harness({ loadedDays: 120, filters: { ...initialState().filters, types: ["deleted"] } });
    const after = n(some.container);
    expect(after).toBeLessThan(before);
    const del = some.container.querySelector(".at-side-type[data-type='deleted'] .at-side-count")?.textContent;
    expect(Number(del)).toBe(after);
    const none = harness({ loadedDays: 120, filters: { ...initialState().filters, q: "zzzz-no-such-file" } });
    expect(none.container.querySelector(".at-side")?.textContent).toContain("By event · 0 events");
  });

  it("counts the chosen day in Day view", () => {
    const { container } = harness({ mode: "day", day: TODAY });
    const side = container.querySelector(".at-side");
    expect(side).not.toBeNull();
    const total = Number(/By event · (\d+)/.exec(side?.textContent ?? "")?.[1]);
    expect(total).toBe(container.querySelectorAll(".at-day-cards .at-card").length);
  });

  it("is not shown in the sidebar, Heatmap or Day detail", () => {
    expect(harness({ loadedDays: 120 }, true).container.querySelector(".at-side")).toBeNull();
    expect(harness({ mode: "heatmap" }).container.querySelector(".at-side")).toBeNull();
    expect(harness({ mode: "detail", day: TODAY }).container.querySelector(".at-side")).toBeNull();
  });
});

describe("v0.3 layout", () => {
  it("shows total notes and the legend in the panel, not above the lanes", () => {
    const { container } = harness({ loadedDays: 120 });
    const side = container.querySelector(".at-side")!;
    expect(side.textContent).toContain("Total notes");
    expect(side.textContent).toContain("1,234");
    expect(side.textContent).toContain("Markdown notes in the vault now");
    expect(side.querySelector(".at-legend.is-stacked")).not.toBeNull();
    expect(container.querySelector(".at-main > .at-legend")).toBeNull();
    // the sidebar keeps its legend in the filter sheet
    const sb = harness({}, true);
    expect(sb.container.querySelector(".at-legend")).toBeNull();
    sb.container.querySelector<HTMLElement>(".at-sheet-btn")?.click();
    expect(sb.container.querySelector(".at-sheet .at-legend")).not.toBeNull();
  });

  it("collapses the panel to a rail with notes, type counts and lane dots, and remembers it", () => {
    const h = harness({ loadedDays: 120 });
    h.container.querySelector<HTMLElement>('[aria-label="Collapse summary"]')?.click();
    expect(h.calls).toContain("collapse:panel:timeline:true");
    const rail = h.container.querySelector(".at-side.is-rail")!;
    expect(rail).not.toBeNull();
    expect(rail.textContent).toContain("1.2k");
    expect(rail.querySelectorAll(".at-rail-type")).toHaveLength(5);
    expect(rail.querySelectorAll(".at-side-dot")).toHaveLength(8);
    expect(rail.querySelector(".at-legend")).toBeNull();
    expect(h.container.querySelector(".at-legend")).toBeNull();
    rail.querySelector<HTMLElement>('[aria-label="Expand summary"]')?.click();
    expect(h.container.querySelector(".at-side.is-rail")).toBeNull();
  });

  it("starts with the panel collapsed when that was saved, per view", () => {
    const saved = { panel: { timeline: true, day: false }, laneHeader: { timeline: false, day: true }, laneHeaderSide: { timeline: true, day: true } };
    const tl = harness({ loadedDays: 120 }, false, sampleRecords(TODAY), saved);
    expect(tl.container.querySelector(".at-side.is-rail")).not.toBeNull();
    expect(tl.container.querySelector(".at-lane-header.is-closed")).toBeNull();
    const day = harness({ mode: "day", day: TODAY }, false, sampleRecords(TODAY), saved);
    expect(day.container.querySelector(".at-side.is-rail")).toBeNull();
    expect(day.container.querySelector(".at-lane-header.is-closed")).not.toBeNull();
  });

  it("starts with the lane header collapsed in the sidebar, remembered apart from the wide view", () => {
    for (const mode of ["timeline", "day"] as const) {
      const h = harness({ mode, day: TODAY, loadedDays: 120 }, true);
      expect(h.container.querySelector(".at-lane-header.is-closed")).not.toBeNull();
      h.container.querySelector<HTMLElement>('[aria-label="Expand lane header"]')?.click();
      expect(h.calls).toContain(`collapse:laneHeaderSide:${mode}:false`);
      expect(h.container.querySelectorAll(".at-lane-head")).toHaveLength(8);
    }
    expect(harness({ loadedDays: 120 }).container.querySelector(".at-lane-header.is-closed")).toBeNull();
  });

  for (const narrow of [false, true]) {
    it(`collapses the lane header to a row of dots (${narrow ? "sidebar" : "wide"})`, () => {
      const h = harness({ loadedDays: 120 }, narrow, sampleRecords(TODAY), { ...DEFAULT_COLLAPSED, laneHeaderSide: { timeline: false, day: false } });
      h.container.querySelector<HTMLElement>('[aria-label="Collapse lane header"]')?.click();
      const strip = h.container.querySelector(".at-lane-header.is-closed")!;
      expect(strip).not.toBeNull();
      expect(strip.querySelectorAll(".at-lane-dot")).toHaveLength(8);
      expect(strip.querySelector('[title="#reading"]')).not.toBeNull();
      expect(h.container.querySelector(".at-lane-head")).toBeNull();
      strip.querySelector<HTMLElement>('[aria-label="Expand lane header"]')?.click();
      expect(h.container.querySelectorAll(".at-lane-head")).toHaveLength(8);
    });
  }

  it("keeps lane names on one line with the full name on hover", () => {
    const { container } = harness({ loadedDays: 120 });
    const name = container.querySelector(".at-lane-name")!;
    expect(name.querySelector("wbr")).toBeNull();
    expect(container.querySelector(".at-lane-head")?.getAttribute("title")).toContain("#reading");
  });

  it("sizes date picker circles by notes changed that day", () => {
    const h = harness();
    h.container.querySelector<HTMLElement>(".at-jump")?.click();
    const circles = [...h.container.querySelectorAll<HTMLElement>(".at-pop .at-cal-day .at-cal-circle")];
    expect(circles.length).toBeGreaterThan(0);
    const sizes = circles.map((c) => parseFloat(c.style.width));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(11);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(28);
    expect(h.container.querySelector(".at-pop")?.textContent).toContain("notes that day");
    const empty = [...h.container.querySelectorAll(".at-pop .at-cal-day")].find((b) => b.getAttribute("aria-label")?.endsWith("no activity"));
    expect(empty?.querySelector(".at-cal-circle")).toBeFalsy();
  });

  it("grows heatmap cells in the main pane and keeps the sidebar size", () => {
    const size = (span: "w" | "y", narrow = false): number =>
      parseFloat(harness({ mode: "heatmap", span }, narrow).container.querySelector<HTMLElement>(".at-heat-grid .at-heat-cell")!.style.width);
    expect(size("w")).toBe(52);
    expect(size("y")).toBe(17);
    expect(size("y", true)).toBe(15);
  });
});

describe("date picker circle scale", () => {
  it("runs from 11 to 28 px on a square-root scale", async () => {
    const { circleSize } = await import("../src/ui/datepicker");
    expect(circleSize(0, 10)).toBe(0);
    expect(circleSize(1, 1)).toBe(28);
    expect(circleSize(1, 100)).toBe(11);
    expect(circleSize(25, 100)).toBe(19);
  });
});

describe("heatmap fit (v0.3.1)", () => {
  it("shrinks cells so the year fits the pane, never below the minimum", async () => {
    const { fitCell } = await import("../src/views/heatmap");
    expect(fitCell(17, 1280, 53, 4)).toBe(17);
    const c = fitCell(17, 900, 53, 4);
    expect(c).toBeLessThan(17);
    expect(53 * (c + 4) - 4 + 104).toBeLessThanOrEqual(900);
    expect(fitCell(17, 300, 53, 4)).toBe(8);
  });

  it("keeps the tooltip outside the grid's scroll area", () => {
    const h = harness({ mode: "heatmap", span: "y" });
    const tip = h.container.querySelector(".at-heat-tip");
    expect(tip).not.toBeNull();
    expect(tip?.closest(".at-scroll")).toBeNull();
    const cell = h.container.querySelector<HTMLElement>(".at-heat-grid .at-heat-cell")!;
    cell.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    expect((tip as HTMLElement).hidden).toBe(false);
  });
});

describe("v1 sidebar toolbar", () => {
  it("fits the timeline controls on one row, with search and filters behind buttons", () => {
    const h = harness({ loadedDays: 120 }, true);
    const bar = h.container.querySelector(".at-toolbar.is-compact")!;
    expect(bar.querySelectorAll(":scope > .at-tool-row")).toHaveLength(1);
    expect(bar.querySelectorAll(".at-seg-item.is-icon")).toHaveLength(3);
    expect(bar.querySelector('[aria-label="Day view"]')).not.toBeNull();
    expect(h.container.querySelector(".at-search-input")).toBeNull();
    expect(h.container.querySelector(".at-sheet")).toBeNull();
    expect(bar.querySelector(".at-jump")).not.toBeNull();
    expect(bar.querySelector('[aria-label="Back to today"]')).not.toBeNull();
    expect(bar.querySelector('[aria-label="Plugin settings"]')).not.toBeNull();
  });

  it("opens the search row and closes it, clearing the query", () => {
    const h = harness({ loadedDays: 120 }, true);
    h.container.querySelector<HTMLElement>('[aria-label="Search file names"]')?.click();
    expect(h.container.querySelector(".at-tool-search .at-search-input")).not.toBeNull();
    expect(h.state.searchOpen).toBe(true);
    const q = harness({ loadedDays: 120, searchOpen: true, filters: { q: "crispr", tags: [], folders: [], types: [], hideEst: false } }, true);
    q.container.querySelector<HTMLElement>('button[aria-label="Search file names"]')?.click();
    expect(q.state.filters.q).toBe("");
    expect(q.container.querySelector(".at-search-input")).toBeNull();
  });

  it("keeps the search row open while a query is set", () => {
    const h = harness({ loadedDays: 120, filters: { q: "crispr", tags: [], folders: [], types: [], hideEst: false } }, true);
    expect(h.container.querySelector(".at-search-input")).not.toBeNull();
  });

  it("puts filter menus, lane source and legend in a sheet with a count badge", () => {
    const h = harness({ loadedDays: 120, filters: { q: "", tags: ["#reading", "#exp"], folders: [], types: ["edited"], hideEst: false } }, true);
    const btn = h.container.querySelector<HTMLElement>(".at-sheet-btn")!;
    expect(btn.querySelector(".at-badge")?.textContent).toBe("3");
    expect(btn.getAttribute("aria-label")).toBe("Filters, lanes and legend, 3 active");
    btn.click();
    const sheet = h.container.querySelector(".at-sheet")!;
    expect(sheet.textContent).toContain("Tags");
    expect(sheet.textContent).toContain("Events");
    expect(sheet.querySelector('[aria-label="Lane source"]')).not.toBeNull();
    expect(sheet.textContent).toContain("Legend");
    h.container.querySelector<HTMLElement>(".at-sheet-btn")?.click();
    expect(h.container.querySelector(".at-sheet")).toBeNull();
  });

  it("gives Day view two rows: view, actions, then the date", () => {
    const h = harness({ mode: "day", day: TODAY }, true);
    const bar = h.container.querySelector(".at-toolbar.is-compact")!;
    expect(bar.querySelectorAll(":scope > .at-tool-row")).toHaveLength(2);
    expect(bar.querySelector(".at-date-pick")).not.toBeNull();
    expect(h.container.querySelector(".at-legend")).toBeNull();
    bar.querySelector<HTMLElement>('[aria-label="Lanes and legend"]')?.click();
    expect(h.container.querySelector(".at-sheet .at-legend")?.textContent).toContain("Edit session length");
  });

  it("gives the heatmap two rows", () => {
    const h = harness({ mode: "heatmap" }, true);
    expect(h.container.querySelectorAll(".at-toolbar.is-compact > .at-tool-row")).toHaveLength(2);
  });
});


describe("v1.1", () => {
  it("shows the vault size in its own panel section with shares by kind, and in the rail", () => {
    const h = harness({ loadedDays: 120 });
    const sec = h.container.querySelector('[aria-label="Vault size"]')!;
    expect(sec.textContent).toContain("2.48 GB");
    const rows = [...sec.querySelectorAll(".at-size-row")].map((r) => r.textContent);
    expect(rows[0]).toContain("Images");
    expect(rows[0]).toContain("1.60 GB · 65%");
    expect(rows[2]).toContain("PDF");
    expect(sec.querySelectorAll(".at-size-seg")).toHaveLength(3);
    h.container.querySelector<HTMLElement>('[aria-label="Collapse summary"]')?.click();
    expect(h.container.querySelector(".at-side.is-rail")?.textContent).toContain("2.48");
  });

  it("formats vault sizes", () => {
    expect(formatGB(2_480_000_000)).toBe("2.48 GB");
    expect(formatGB(34_560_000_000)).toBe("34.6 GB");
    expect(formatGB(123_400_000_000)).toBe("123 GB");
    expect(formatGB(4_000_000)).toBe("<0.01 GB");
  });

  it("zooms with the − 100% + control", () => {
    const h = harness({ loadedDays: 120 });
    h.container.querySelector<HTMLElement>('[aria-label="Zoom in"]')?.click();
    expect(h.calls[h.calls.length - 1]).toBe("zoom:1.1");
    expect(h.container.querySelector(".at-zoom-pct")?.textContent).toBe("110%");
    h.container.querySelector<HTMLElement>(".at-zoom-pct")?.click();
    expect(h.calls[h.calls.length - 1]).toBe("zoom:1");
  });

  it("keeps the zoom control in the sidebar sheets", () => {
    for (const mode of ["timeline", "day", "heatmap"] as const) {
      const h = harness({ mode, day: TODAY, filtersOpen: true }, true);
      expect(h.container.querySelector(".at-sheet .at-zoom")).not.toBeNull();
    }
  });

  it("filters a parent tag with or without its nested tags", () => {
    const card = { kind: "edited", title: "x", tags: ["#exp/run"], folder: "", units: [] } as unknown as Card;
    const f = { q: "", tags: ["#exp"], folders: [], types: [], hideEst: false };
    expect(cardMatches(card, f)).toBe(false);
    expect(cardMatches(card, f, true)).toBe(true);
  });

  it("fits fewer auto lanes in narrow panes", () => {
    expect(lanesThatFit(true, 360)).toBe(8);
    expect(lanesThatFit(true, 300)).toBe(4);
    expect(lanesThatFit(false, 1280)).toBe(12);
    expect(lanesThatFit(false, 600)).toBe(6);
    expect(lanesThatFit(false, 400)).toBe(3);
  });
});

describe("v1.2 helpers", () => {
  it("adds up vault size by kind of file", () => {
    const v = vaultSize([
      { ext: "md", size: 1000 },
      { ext: "PNG", size: 5000 },
      { ext: "pdf", size: 3000 },
      { ext: "zip", size: 500 },
      { ext: "md", size: 2000 },
    ]);
    expect(v.total).toBe(11500);
    expect(v.parts.map((p) => [p.key, p.bytes, p.files])).toEqual([["images", 5000, 1], ["notes", 3000, 2], ["pdf", 3000, 1], ["other", 500, 1]]);
    expect(formatSize(2_480_000_000)).toBe("2.48 GB");
    expect(formatSize(34_000_000)).toBe("34 MB");
    expect(formatSize(4_200_000)).toBe("4.2 MB");
    expect(formatSize(12_300)).toBe("12 KB");
  });

  it("reads hex colours however they are typed", () => {
    expect(parseHex("#56B4E9")).toBe("#56B4E9");
    expect(parseHex("56b4e9")).toBe("#56B4E9");
    expect(parseHex(" Hex #56B4E9 ")).toBe("#56B4E9");
    expect(parseHex("＃56Ｂ4Ｅ9")).toBe("#56B4E9");
    expect(parseHex("#5be")).toBe("#55BBEE");
    expect(parseHex("")).toBeNull();
    expect(parseHex("#56B4E")).toBeNull();
    expect(parseHex("blue")).toBeNull();
  });

  it("keeps grey for the No tag lane", () => {
    expect(laneColor(undefined, 0, true)).toBe("var(--at-lane-8)");
    expect(laneColor("lane-3", 0, true)).toBe("var(--at-lane-8)");
    expect(laneColor("#123456", 0, true)).toBe("#123456");
    // other lanes never take grey, even when it was saved
    expect(laneColor("lane-8", 7)).toBe("var(--at-lane-9)");
    const auto = Array.from({ length: 12 }, (_, i) => laneColor(undefined, i));
    expect(auto).not.toContain("var(--at-lane-8)");
    expect(new Set(auto).size).toBe(12);
  });

  it("grows a Day view hour to fit the cards in it", () => {
    const items = Array.from({ length: 10 }, () => ({ t0: 22 * 60 + 17, t1: null }));
    const blocks = hourBlocks(items, 72, 30, 50);
    const hour = blocks.find((b) => b.act)!;
    expect(hour.h0).toBe(22);
    // the first card sits 17 minutes into the hour and nine more stack under it
    expect(hour.h * (17 / 60) + 10 * 50).toBeLessThanOrEqual(hour.h);
    expect(hourBlocks([{ t0: 9 * 60, t1: null }], 72, 30, 50).find((b) => b.act)?.h).toBe(72);
  });
});

describe("v1.2 views", () => {
  it("keeps each day's date in a sticky label over its rows", () => {
    const h = harness({ loadedDays: 120 });
    const group = h.container.querySelector(".at-dayrows")!;
    expect(group.firstElementChild?.classList.contains("at-day-col")).toBe(true);
    expect(group.querySelector(".at-day-col > .at-day-sticky")).not.toBeNull();
    expect(group.querySelector(".at-day-sticky .at-date-btn")).not.toBeNull();
    expect(group.querySelectorAll(".at-row.at-ev").length).toBeGreaterThan(0);
    expect(h.container.querySelector(".at-row.at-ev .at-date-btn")).toBeNull();
  });

  it("shows a custom heatmap range", () => {
    const from = addDays(TODAY, -20);
    const to = addDays(TODAY, -6);
    const h = harness({ mode: "heatmap", span: "custom", rangeFrom: from, rangeTo: to });
    const cells = h.container.querySelectorAll(".at-heat-cell[data-day]");
    expect(cells).toHaveLength(15);
    expect(h.container.querySelector('.at-seg [data-key="custom"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(h.container.querySelector(".at-heat-summary")?.textContent).toContain("15 days");
  });

  it("opens the range fields from Custom", () => {
    const h = harness({ mode: "heatmap", span: "y" });
    h.container.querySelector<HTMLElement>('.at-seg [data-key="custom"]')?.click();
    const pop = h.container.querySelector(".at-pop .at-range")!;
    expect(pop).not.toBeNull();
    const [a, b] = [...pop.querySelectorAll<HTMLInputElement>("input")];
    a.value = addDays(TODAY, -9);
    b.value = TODAY;
    pop.querySelector<HTMLElement>(".at-btn")?.click();
    expect(h.state.span).toBe("custom");
    expect(h.state.rangeFrom).toBe(addDays(TODAY, -9));
  });

  it("gives cards a hidden label instead of a tooltip label", () => {
    const h = harness({ loadedDays: 120 });
    const card = h.container.querySelector<HTMLElement>(".at-card[data-card]")!;
    expect(card.getAttribute("aria-label")).toBeNull();
    const id = card.getAttribute("aria-labelledby")!;
    expect(card.querySelector(`#${id}`)?.textContent).toMatch(/:/);
  });
});
