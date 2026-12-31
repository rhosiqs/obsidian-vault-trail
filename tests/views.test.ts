import { afterEach, describe, expect, it, vi } from "vitest";
import { addDays, dayKey, longDate, today } from "../src/dates";
import { DayIndex, type Card } from "../src/model";
import { DEFAULT_SETTINGS, type TopicSource } from "../src/types";
import { closePopovers, popoverIn } from "../src/ui/menu";
import { formatSize, vaultSize } from "../src/vaultsize";
import { ActivityView, initialState, markFocus, renderInto, restoreFocus, savedState } from "../src/view";
import { cardMatches } from "../src/views/common";
import { EMPTY_FILTERS, roomFor, type UIState, type ViewContext } from "../src/views/context";
import { FIRST_FILES } from "../src/views/daydetail";
import { hourAxis, spanText } from "../src/views/dayview";
import { fitCell, heatRange } from "../src/views/heatmap";
import { formatGB } from "../src/views/panel";
import { sampleRecords } from "./fixtures";

const TODAY = today();
const WIDE = 1280;
const MID = 760;
const SLIM = 360;
type Records = ReturnType<typeof sampleRecords>;
const dayOf = (find: (r: Records["records"][number]) => boolean): string => dayKey(sampleRecords(TODAY).records.find(find)!.t);
const MEETING = dayOf((r) => r.path === "Meetings/Lab meeting.md");

interface Options {
  width?: number;
  records?: Records;
  source?: TopicSource;
  firstRun?: boolean;
  closed?: boolean;
  gone?: string;
}

function harness(patch: Partial<UIState> = {}, o: Options = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const records = o.records ?? sampleRecords(TODAY);
  const calls: string[] = [];
  let state: UIState = { ...initialState(), ...patch };
  let zoom = 1;
  let source = o.source ?? "tags";
  let panelClosed = !!o.closed;
  const width = o.width ?? WIDE;
  const index = new DayIndex(records.records);
  const context = (): ViewContext => ({
    host: container, index, source, nested: false, zoom, today: TODAY, width, room: roomFor(width), state,
    vault: { total: 2_480_000_000, parts: [{ key: "images", label: "Images", bytes: 1_600_000_000, files: 900 }, { key: "notes", label: "Notes", bytes: 600_000_000, files: 1234 }, { key: "pdf", label: "PDF", bytes: 280_000_000, files: 40 }] },
    setZoom: (z) => { zoom = z; calls.push(`zoom:${z}`); render(); },
    trackingStart: records.trackingStart, showFirstRun: !!o.firstRun, mergeMinutes: 10, totalNotes: 1234, panelClosed,
    setPanelClosed: (closed) => { panelClosed = closed; render(); },
    set: (p) => { state = { ...state, ...p }; render(); },
    setFilters: (p) => { state = { ...state, filters: { ...state.filters, ...p } }; render(); },
    setSource: (s) => { source = s; render(); },
    openPath: (p, tab) => calls.push(`${tab ? "tab" : "open"}:${p}`),
    pathExists: (p) => p !== o.gone,
    openSettings: () => calls.push("settings"),
    buildEstimated: () => calls.push("estimate"),
    dismissFirstRun: () => calls.push("dismiss"),
    openBatch: (c) => { const u = c.units[0]; context().set({ mode: "detail", day: c.day, openBatches: { [u.type === "batch" ? u.id : c.id]: FIRST_FILES } }); },
    live: context,
  });
  const render = (): void => {
    const reopen = popoverIn(container)?.keep();
    const { root } = renderInto(container, context(), "loam");
    reopen?.(root);
  };
  render();
  const all = <T extends HTMLElement = HTMLElement>(q: string): T[] => [...container.querySelectorAll<T>(q)];
  const one = <T extends HTMLElement = HTMLElement>(q: string): T => {
    const el = container.querySelector<T>(q);
    if (!el) throw new Error(`nothing matches ${q}`);
    return el;
  };
  const row = (title: string): HTMLElement => all("li").find((r) => r.querySelector(".at-title")?.textContent === title)!;
  return { container, calls, all, one, row, press: (q: string) => one(q).click(), has: (q: string) => !!container.querySelector(q), text: () => container.textContent ?? "", get state() { return state; } };
}

const filters = (p: Partial<UIState["filters"]>): Partial<UIState> => ({ filters: { ...EMPTY_FILTERS, ...p } });

function busy(n: number): Records {
  const records = sampleRecords(TODAY);
  const t0 = new Date(TODAY + "T09:00:00").getTime() - 3 * 86400000;
  for (let i = 0; i < n; i++) records.records.push({ id: `busy${i}`, t: t0 + i * 120_000, kind: "created", path: `Daily/busy ${i}.md`, folder: "Daily", tags: ["#exp"], delta: { wordsAdded: 10 + i, wordsRemoved: 0, tasksAdded: 0, tasksDone: 0, linksAdded: 0, linksRemoved: 0, tagsAdded: [], tagsRemoved: [] } });
  records.records.sort((a, b) => a.t - b.t);
  return records;
}
const BUSY = addDays(TODAY, -3);

afterEach(() => {
  closePopovers();
  document.body.replaceChildren();
});

describe("timeline", () => {
  for (const width of [WIDE, MID, SLIM]) {
    it(`lists the files of each day, newest day first (${width} px)`, () => {
      const h = harness({}, { width });
      const days = h.all(".at-day").map((d) => d.dataset.day!);
      expect(days).toEqual([...days].sort().reverse());
      expect(days[0]).toBe(TODAY);
      expect(h.row("RNA-seq run 07 – drought").textContent).toContain("+640−14");
      expect(h.row("42 notes moved").textContent).toContain("From Lab/Runs 2025 to Lab/Archive/Runs 2025");
      expect(h.row("ABA assay draft").textContent).toContain("Deleted, had 1,240 words");
      expect(h.row("ABA assay draft").classList.contains("is-gone")).toBe(true);
      expect(h.row("18 notes changed outside the editor").textContent).toContain("By Sync or another app");
      expect(h.row("Buffer recipes").textContent).toContain("Renamed from Buffers");
      expect(h.row("File name hidden").classList.contains("is-open")).toBe(false);
      expect(h.all(".at-month").length).toBeGreaterThan(1);
      expect(h.text()).toContain("No activity for 8 days");
      expect(h.text()).toContain("Recording started on");
    });
  }

  it("has nothing left of the lanes", () => {
    for (const mode of ["timeline", "day", "detail", "heatmap"] as const) expect(harness({ mode }).container.innerHTML).not.toMatch(/lane|violin/i);
  });

  it("puts one line about the day above its files", () => {
    const h = harness();
    const head = h.one(`.at-day[data-day="${TODAY}"] header`);
    expect(head.querySelector("h3")?.textContent).toBe("Mostly #exp and #data");
    expect(head.querySelector("p")?.textContent).toBe("2 notes, 1 new, +820 −14 words, 2 tasks done");
  });

  it("shows words added in green and removed in red, in their own columns", () => {
    const words = harness().row("RNA-seq run 07 – drought").querySelector(".at-words")!;
    expect(words.querySelector(".at-add")?.textContent).toBe("+640");
    expect(words.querySelector(".at-del")?.textContent).toBe("−14");
    expect(words.getAttribute("title")).toBe("640 words added, 14 removed");
  });

  it("opens a note from its row, in a new tab with Ctrl", () => {
    const h = harness();
    h.row("RNA-seq run 07 – drought").click();
    h.row("RNA-seq run 07 – drought").dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true }));
    expect(h.calls).toEqual(["open:Lab/RNA-seq run 07 – drought.md", "tab:Lab/RNA-seq run 07 – drought.md"]);
  });

  it("opens no note that is gone", () => {
    const h = harness({}, { gone: "Lab/RNA-seq run 07 – drought.md" });
    h.row("RNA-seq run 07 – drought").click();
    h.row("ABA assay draft").click();
    expect(h.calls).toEqual([]);
  });

  it("opens a day from its date and a batch from its row", () => {
    const h = harness();
    h.press(`.at-day[data-day="${MEETING}"] .at-date`);
    expect([h.state.mode, h.state.day, h.state.back]).toEqual(["day", MEETING, "timeline"]);
    const b = harness();
    b.row("42 notes moved").click();
    expect(b.state.mode).toBe("detail");
    expect(b.all(".at-file")).toHaveLength(FIRST_FILES);
  });

  it("shortens a long day to its largest changes until asked for all", () => {
    const h = harness({}, { records: busy(9) });
    const names = (): string[] => h.all(`.at-day[data-day="${BUSY}"] .at-title`).map((x) => x.textContent!);
    expect(names()).toEqual(["CRISPR knockout – SlMYB12", "busy 8", "busy 7", "busy 6"]);
    expect(h.one(".at-more").textContent).toBe("Show 6 smaller changes");
    h.press(".at-more");
    expect(names()).toHaveLength(10);
    h.press(".at-more");
    expect(names()).toHaveLength(4);
  });

  it("draws more days near the end of the page", () => {
    const h = harness({ loadedDays: 3 });
    expect(h.all(".at-day")).toHaveLength(3);
    h.one(".at-scroll").dispatchEvent(new Event("scroll"));
    expect(h.all(".at-day").length).toBeGreaterThan(8);
  });

  it("offers estimated history on the first run", () => {
    const none = { records: [], trackingStart: Date.now() };
    const h = harness({}, { records: none, firstRun: true });
    expect(h.text()).toContain("Vault Trail is recording");
    h.press(".at-first .is-main");
    h.press(".at-first .at-btn:not(.is-main)");
    expect(h.calls).toEqual(["estimate", "dismiss"]);
    expect(harness({}, { records: none }).text()).toContain("Nothing recorded yet");
  });
});

describe("search and filters", () => {
  it("searches note names over the whole history, not only the days drawn", () => {
    const h = harness({ loadedDays: 2, ...filters({ q: "rna extraction" }) });
    expect(h.all(".at-title").map((x) => x.textContent)).toEqual(["Methods – RNA extraction"]);
    expect(h.has(".at-gap")).toBe(false);
  });

  it("says so when nothing fits, and clears all at once", () => {
    const h = harness(filters({ q: "zzz-nothing", tags: ["#exp"] }));
    expect(h.text()).toContain("Nothing found");
    h.press(".at-empty .at-btn");
    expect(h.state.filters).toEqual(EMPTY_FILTERS);
  });

  it("filters by the tags picked in a menu that stays open", () => {
    const h = harness();
    h.press('[data-pop="tags"]');
    h.press('.at-pop [data-key="#reading"]');
    h.press('.at-pop [data-key="#thesis"]');
    expect(h.state.filters.tags).toEqual(["#reading", "#thesis"]);
    expect(h.one('.at-pop [data-key="#thesis"]').getAttribute("aria-checked")).toBe("true");
    expect(h.one('[data-pop="tags"]').getAttribute("aria-expanded")).toBe("true");
    expect(h.one(".at-chips").textContent).toContain("#reading");
    h.press(".at-chip");
    expect(h.state.filters.tags).toEqual(["#thesis"]);
  });

  it("finds notes without a tag", () => {
    const records = sampleRecords(TODAY);
    records.records.push({ id: "untagged", t: Date.now(), kind: "edited", path: "Daily/note.md", folder: "Daily", tags: [] });
    const h = harness({}, { records });
    h.press('[data-pop="tags"]');
    h.all(".at-pop .at-menu-item").find((b) => b.textContent?.startsWith("No tag"))!.click();
    expect(h.all(".at-days .at-title").map((x) => x.textContent)).toEqual(["note"]);
  });

  it("filters by kind of change and hides estimated entries", () => {
    const h = harness();
    h.press('[data-pop="events"]');
    h.press('.at-pop [data-key="deleted"]');
    expect(h.all(".at-days .at-title").map((x) => x.textContent)).toEqual(["ABA assay draft"]);
    const e = harness(filters({ hideEst: true }));
    expect(e.text()).not.toContain("Recording started on");
  });

  it("matches nested tags only when they are included", () => {
    const card = { kind: "edited", title: "x", path: "x.md", tags: ["#exp/run"], folder: "", units: [] } as unknown as Card;
    const f = { ...EMPTY_FILTERS, tags: ["#exp"] };
    expect(cardMatches(card, f)).toBe(false);
    expect(cardMatches(card, f, true)).toBe(true);
  });

  it("waits for the end of a word typed with an input method", () => {
    vi.useFakeTimers();
    try {
      const h = harness();
      const input = h.one<HTMLInputElement>(".at-search-input");
      input.value = "ㄌ";
      input.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true }));
      vi.advanceTimersByTime(1000);
      expect(h.state.filters.q).toBe("");
      expect(h.one(".at-search-input")).toBe(input);
      input.value = "論文";
      input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
      vi.advanceTimersByTime(1000);
      expect(h.state.filters.q).toBe("論文");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("day view", () => {
  for (const width of [WIDE, SLIM]) {
    it(`shows when each file was worked on (${width} px)`, () => {
      const h = harness({ mode: "day", day: MEETING }, { width });
      expect(h.one("h2").textContent).toBe(longDate(MEETING, TODAY));
      expect(h.all(".at-hour-row .at-title").map((x) => x.textContent)).toEqual(["Lab meeting", "42 notes moved"]);
      expect(h.row("Lab meeting").textContent).toContain("08:55, 09:40 to 10:05");
      expect(h.row("Lab meeting").querySelectorAll(".at-span")).toHaveLength(2);
      expect(h.row("Lab meeting").textContent).toContain("+462−12");
    });
  }

  it("goes to the days before and after with buttons and arrow keys", () => {
    const h = harness({ mode: "day", day: MEETING });
    h.press('[aria-label="Day before"]');
    expect(h.state.day).toBe(addDays(MEETING, -1));
    h.one(".at-root").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    expect(h.state.day).toBe(MEETING);
    expect(harness({ mode: "day", day: TODAY }).one<HTMLButtonElement>('[aria-label="Day after"]').disabled).toBe(true);
  });

  it("leads out of a day without activity", () => {
    const h = harness({ mode: "day", day: addDays(MEETING, -1) });
    expect(h.text()).toContain("No activity");
    h.all(".at-empty .at-btn")[1].click();
    expect(h.state.day).toBe(MEETING);
  });

  it("keeps showing days as hours or in detail, whichever was used last", () => {
    const h = harness({ mode: "day", day: MEETING });
    h.press('.at-dayhead [data-key="detail"], .at-dayhead .at-seg-item:last-child');
    expect([h.state.mode, h.state.dayAs]).toEqual(["detail", "detail"]);
  });

  it("chooses an hour axis that covers the work", () => {
    expect(hourAxis([{ from: 545, to: 602 }], 6)).toEqual({ from: 9, to: 13, step: 1 });
    expect(hourAxis([{ from: 545, to: 602 }, { from: 1290, to: 1300 }], 6)).toEqual({ from: 9, to: 24, step: 3 });
    expect(hourAxis([{ from: 10, to: 1430 }], 4)).toEqual({ from: 0, to: 24, step: 6 });
    expect(hourAxis([], 6)).toEqual({ from: 8, to: 18, step: 2 });
    for (let from = 0; from < 1440; from += 37)
      for (let to = from; to <= 1440; to += 53)
        for (const room of [4, 6]) {
          const a = hourAxis([{ from, to }], room);
          expect(a.from * 60 <= from && a.to * 60 >= to && a.from >= 0 && a.to <= 24, `${from} to ${to}`).toBe(true);
          expect((a.to - a.from) / a.step).toBeLessThanOrEqual(room);
        }
    expect(spanText({ from: 545, to: 545.5 })).toBe("09:05");
  });
});

describe("day detail", () => {
  it("has eight figures and every event, oldest first", () => {
    const h = harness({ mode: "detail", day: MEETING });
    expect(h.all(".at-figs > div")).toHaveLength(8);
    expect(h.text()).toContain("3 events, oldest first");
    expect(h.all(".at-event .at-title").map((x) => x.textContent)).toEqual(["Lab meeting", "Lab meeting", "42 notes moved"]);
    expect(h.all(".at-event")[1].textContent).toContain("Edited4 saves, 1 task done");
  });

  it("unfolds a batch a few files at a time", () => {
    const h = harness({ mode: "detail", day: MEETING });
    expect(h.one(".at-unfold").textContent).toBe("Show 42 notes");
    h.press(".at-unfold");
    expect(h.all(".at-file")).toHaveLength(5);
    h.press(".at-files .at-text-btn");
    expect(h.all(".at-file")).toHaveLength(30);
    expect(h.text()).toContain("Show 12 more notes");
    h.press(".at-unfold");
    expect(h.all(".at-file")).toHaveLength(0);
  });

  it("tells about links updated by a rename, and goes back with Esc", () => {
    const h = harness({ mode: "detail", back: "heatmap", day: dayOf((r) => r.kind === "renamed") });
    expect(h.text()).toContain("3 links updated in other notes");
    h.one(".at-root").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(h.state.mode).toBe("heatmap");
  });

  it("marks estimated entries", () => {
    const h = harness({ mode: "detail", day: dayOf((r) => !!r.est) });
    expect(h.text()).toContain("Not known");
    expect(h.text()).toContain("From the file date");
  });
});

describe("summary panel", () => {
  const count = (h: ReturnType<typeof harness>, type: string): number => Number(h.one(`.at-count[data-type="${type}"] b`).textContent);

  it("counts notes, topics, events and vault size beside the timeline", () => {
    const h = harness();
    expect(h.one(".at-total").textContent).toBe("1,234");
    expect(h.all(".at-topic").length).toBeGreaterThan(5);
    expect(count(h, "deleted")).toBe(1);
    expect(count(h, "batch")).toBe(2);
    expect(h.one('[aria-label="Vault size"]').textContent).toContain("2.48 GB");
    expect(h.all(".at-shares i")).toHaveLength(3);
  });

  it("follows the filters, and the day in Day view", () => {
    expect(count(harness(filters({ types: ["deleted"] })), "edited")).toBe(0);
    for (const mode of ["day", "detail"] as const) {
      const h = harness({ mode, day: MEETING });
      expect([count(h, "created"), count(h, "edited"), count(h, "batch")]).toEqual([1, 1, 1]);
    }
  });

  it("filters the timeline by the topic pressed, from Day view too", () => {
    const h = harness();
    h.press('.at-topic[data-key="#method"]');
    expect(h.state.filters.tags).toEqual(["#method"]);
    expect(h.one('.at-topic[data-key="#method"]').getAttribute("aria-pressed")).toBe("true");
    h.press('.at-topic[data-key="#method"]');
    expect(h.state.filters.tags).toEqual([]);
    const d = harness({ mode: "day", day: MEETING });
    d.press('.at-topic[data-key="#exp"]');
    expect([d.state.mode, d.state.filters.tags]).toEqual(["timeline", ["#exp"]]);
  });

  it("switches topics to folders, in the days as well", () => {
    const h = harness();
    h.press('.at-side .at-seg [data-key="folders"], .at-side .at-seg .at-seg-item:last-child');
    expect(h.one(`.at-day[data-day="${TODAY}"] h3`).textContent).toBe("Mostly Lab");
    expect(h.has('.at-topic[data-key="Lab"]')).toBe(true);
  });

  it("folds away and comes back", () => {
    const h = harness();
    h.press('[aria-label="Hide summary"]');
    expect(h.has(".at-side")).toBe(false);
    h.press('[aria-label="Show summary"]');
    expect(h.has(".at-side")).toBe(true);
  });

  it("needs a wide pane and is not part of the heatmap", () => {
    expect(harness({}, { width: MID }).has(".at-side")).toBe(false);
    expect(harness({ mode: "heatmap" }).has(".at-side, .at-rail")).toBe(false);
  });
});

describe("bar", () => {
  it("has icons for the views in a sidebar, and the rest behind View options", () => {
    const h = harness({}, { width: SLIM });
    expect(h.all(".at-bar .at-seg-item .at-icon")).toHaveLength(3);
    expect(h.has(".at-search-input")).toBe(false);
    h.press('[data-pop="more"]');
    expect(h.has(".at-pop .at-zoom")).toBe(true);
    h.press('.at-pop [aria-label="Zoom in"]');
    expect(h.calls).toEqual(["zoom:1.1"]);
    expect(h.one(".at-pop .at-zoom-pct").textContent).toBe("110%");
  });

  it("opens search over the bar in a sidebar and closes it with its text", () => {
    const h = harness({}, { width: SLIM });
    h.press('[aria-label="Search note names"]');
    expect(h.state.searchOpen).toBe(true);
    const q = harness({ searchOpen: true, ...filters({ q: "crispr" }) }, { width: SLIM });
    q.press(".at-search button");
    expect([q.state.filters.q, q.state.searchOpen]).toEqual(["", false]);
    expect(q.has(".at-search-input")).toBe(false);
  });

  it("collects the filters behind one button when the pane is narrow, with their number", () => {
    const h = harness(filters({ tags: ["#reading", "#exp"], types: ["edited"] }), { width: SLIM });
    const btn = h.one('[data-pop="filters"]');
    expect(btn.getAttribute("aria-label")).toBe("Filters, 3 picked");
    btn.click();
    for (const t of ["Tags", "Folders", "Events"]) expect(h.one(".at-pop").textContent).toContain(t);
  });

  it("zooms with − 100% + and resets with the number", () => {
    const h = harness();
    h.press('[aria-label="Zoom in"]');
    h.press(".at-zoom-pct");
    expect(h.calls).toEqual(["zoom:1.1", "zoom:1"]);
  });

  it("jumps to a day in the calendar, drawing older days first when needed", () => {
    const h = harness({ loadedDays: 2 });
    h.press('[data-pop="jump"]');
    expect(h.all(".at-pop .at-cal-day").length).toBeGreaterThan(27);
    const field = h.one<HTMLInputElement>(".at-pop input");
    field.value = addDays(TODAY, -46);
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(h.state.scrollTo).toBe(addDays(TODAY, -46));
    expect(h.has(`.at-day[data-day="${addDays(TODAY, -46)}"]`)).toBe(true);
  });
});

describe("heatmap", () => {
  for (const span of ["w", "m", "q", "y", "ytd"] as const) {
    it(`draws the ${span} span`, () => {
      const h = harness({ mode: "heatmap", span });
      const cells = h.all(".at-map .at-cell");
      const exact = { w: 7, m: 30, q: 90 }[span as "w"];
      if (exact) expect(cells).toHaveLength(exact);
      else expect(cells.length).toBeGreaterThan(span === "y" ? 360 : 0);
      expect(h.has(".at-map .at-cell.is-today")).toBe(true);
    });
  }

  it("marks estimated days and opens a day in detail", () => {
    const h = harness({ mode: "heatmap", span: "y" });
    expect(h.all(".at-map .is-est").length).toBeGreaterThan(0);
    h.press(`.at-map [data-day="${MEETING}"]`);
    expect([h.state.mode, h.state.day, h.state.back, h.state.dayAs]).toEqual(["detail", MEETING, "heatmap", "day"]);
  });

  it("counts something else when asked", () => {
    const h = harness({ mode: "heatmap" });
    h.press('[data-pop="metric"]');
    h.press('.at-pop [data-key="words"]');
    expect(h.state.metric).toBe("words");
    expect(h.one("h2").textContent).toMatch(/words added$/);
    expect(h.text()).toContain("have no value here");
  });

  it("has every day of a custom range, picked in two fields", () => {
    const h = harness({ mode: "heatmap", span: "y" });
    h.press('[data-pop="range"]');
    const [from, to] = h.all<HTMLInputElement>(".at-pop input");
    from.value = "";
    h.press(".at-pop .is-main");
    expect(h.one(".at-error").textContent).toBe("Pick both days.");
    from.value = "2010-01-01";
    h.press(".at-pop .is-main");
    expect(h.one(".at-error").textContent).toBe("Pick a range of up to five years.");
    // the wrong way round is fine
    from.value = addDays(TODAY, -6);
    to.value = addDays(TODAY, -20);
    h.press(".at-pop .is-main");
    expect([h.state.span, h.state.rangeFrom, h.state.rangeTo]).toEqual(["custom", addDays(TODAY, -20), addDays(TODAY, -6)]);
    expect(h.all(".at-map .at-cell")).toHaveLength(15);
    expect(h.one('[data-pop="range"]').getAttribute("aria-pressed")).toBe("true");
  });

  it("shows a day under the pointer, outside the scroll area", () => {
    const h = harness({ mode: "heatmap", span: "y" });
    const tip = h.one(".at-tip");
    expect(tip.closest(".at-scroll")).toBeNull();
    h.one(`.at-map [data-day="${MEETING}"]`).dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    expect(tip.hidden).toBe(false);
    expect(tip.textContent).toContain(longDate(MEETING, TODAY));
    expect(tip.textContent).toContain("+462 −12 words");
  });

  it("moves with the arrow keys, a week across and a day down", () => {
    const h = harness({ mode: "heatmap", span: "q" });
    const cell = h.one(`.at-map [data-day="${TODAY}"]`);
    cell.focus();
    cell.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect((document.activeElement as HTMLElement).dataset.day).toBe(addDays(TODAY, -7));
  });

  it("fits its cells to the pane", () => {
    const size = (span: "w" | "y", width: number): number => parseFloat(harness({ mode: "heatmap", span }, { width }).one(".at-map .at-cell").style.width);
    expect(size("w", WIDE)).toBe(52);
    expect(size("y", WIDE)).toBe(17);
    expect(size("y", MID)).toBeLessThan(12);
    expect(size("y", SLIM)).toBe(17);
    for (const w of [560, 640, 760, 899, 900, 1000, 1100, 1280]) {
      const map = harness({ mode: "heatmap", span: "y" }, { width: w }).one(".at-map");
      const margin = w >= 1100 ? 32 : 24;
      expect(parseFloat(map.style.width), `${w} px`).toBeLessThanOrEqual(w - 2 * margin - 40 - 16);
    }
    // five years run downwards, so the page never has to scroll sideways
    const long = harness({ mode: "heatmap", span: "custom", rangeFrom: addDays(TODAY, -5 * 365), rangeTo: TODAY }).one(".at-map");
    expect(parseFloat(long.style.width)).toBeLessThan(200);
    expect(fitCell(17, 100, 53, 4)).toBe(7);
  });

  it("starts weeks on Sunday", () => {
    const r = heatRange("w", "2026-12-31");
    expect(r).toEqual({ first: "2026-12-25", last: "2026-12-31", gridStart: "2026-12-20", weeks: 2 });
    expect(heatRange("ytd", "2026-12-31").first).toBe("2026-01-01");
  });
});

describe("redrawing", () => {
  it("keeps the focus and the caret", () => {
    const a = harness();
    const input = a.one<HTMLInputElement>(".at-search-input");
    input.value = "crispr";
    input.focus();
    input.setSelectionRange(3, 3);
    const mark = markFocus(a.one(".at-root"))!;
    const b = harness(filters({ q: "crispr" }));
    restoreFocus(b.one(".at-root"), mark);
    expect(document.activeElement).toBe(b.one(".at-search-input"));
    expect(b.one<HTMLInputElement>(".at-search-input").selectionStart).toBe(3);
  });

  it("reads only sensible parts of a saved state", () => {
    expect(savedState({ mode: "detail", day: "2026-12-25", span: "q", metric: "words", back: "heatmap", dayAs: "detail" })).toEqual({ mode: "detail", day: "2026-12-25", span: "q", metric: "words", back: "heatmap", dayAs: "detail" });
    // as saved by 1.2, or damaged
    expect(savedState({ mode: "lanes", day: "2026-13-99", span: 5, metric: "x", rangeFrom: undefined, collapsed: {} })).toEqual({});
    expect(savedState(null)).toEqual({});
  });
});

describe("the view in Obsidian", () => {
  it("draws itself, survives saves and remembers its state", async () => {
    vi.stubGlobal("ResizeObserver", class { observe(): void {} disconnect(): void {} });
    const records = sampleRecords(TODAY);
    const settings = { ...DEFAULT_SETTINGS };
    const plugin = {
      settings, log: { data: records }, getIndex: () => new DayIndex(records.records), vaultSize: () => undefined, currentPath: (p: string) => p, openPath: () => {},
      setPanelClosed: (view: "timeline" | "day", closed: boolean) => { settings.panelClosed = { ...settings.panelClosed, [view]: closed }; view1.refresh(); },
    };
    const view1 = new ActivityView({} as never, plugin as never);
    document.body.appendChild(view1.contentEl);
    view1.contentEl.addClass = function (this: HTMLElement, ...c: string[]) { this.classList.add(...c); };
    await view1.onOpen();
    expect(view1.contentEl.querySelectorAll(".at-day").length).toBeGreaterThan(5);

    // a save while a menu is open redraws the view under it
    view1.contentEl.querySelector<HTMLElement>('[data-pop="jump"]')!.click();
    const pop = view1.contentEl.querySelector(".at-pop");
    expect(pop).not.toBeNull();
    records.records.push({ id: "new", t: Date.now(), kind: "edited", path: "Daily/just saved.md", folder: "Daily", tags: [] });
    view1.refresh();
    expect(view1.contentEl.querySelector(".at-pop")).toBe(pop);
    expect(view1.contentEl.textContent).toContain("just saved");
    // but not when its view is left
    view1.set({ mode: "heatmap" });
    expect(view1.contentEl.querySelector(".at-pop")).toBeNull();

    view1.set({ mode: "day", day: MEETING });
    view1.contentEl.querySelector<HTMLElement>('[aria-label="Hide summary"]')!.click();
    expect(settings.panelClosed).toEqual({ timeline: false, day: true });
    const view2 = new ActivityView({} as never, plugin as never);
    await view2.setState(view1.getState(), {} as never);
    expect([view2.state.mode, view2.state.day]).toEqual(["day", MEETING]);
    view1.focusSearch();
    expect(document.activeElement).toBe(view1.contentEl.querySelector(".at-search-input"));
    await view1.onClose();
    vi.unstubAllGlobals();
  });
});

describe("vault size", () => {
  it("is written in GB, or in the unit that fits a part", () => {
    expect([2_480_000_000, 34_560_000_000, 123_400_000_000, 4_000_000].map(formatGB)).toEqual(["2.48 GB", "34.6 GB", "123 GB", "<0.01 GB"]);
    expect([2_480_000_000, 34_000_000, 4_200_000, 12_300].map(formatSize)).toEqual(["2.48 GB", "34 MB", "4.2 MB", "12 KB"]);
  });

  it("adds up by kind of file", () => {
    const v = vaultSize([{ ext: "md", size: 1000 }, { ext: "PNG", size: 5000 }, { ext: "pdf", size: 3000 }, { ext: "zip", size: 500 }, { ext: "md", size: 2000 }]);
    expect(v.total).toBe(11500);
    expect(v.parts.map((p) => [p.key, p.bytes, p.files])).toEqual([["images", 5000, 1], ["notes", 3000, 2], ["pdf", 3000, 1], ["other", 500, 1]]);
  });
});
