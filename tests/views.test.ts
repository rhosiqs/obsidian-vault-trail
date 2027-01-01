import { afterEach, describe, expect, it, vi } from "vitest";
import { addDays, addMonths, dayKey, daysBetween, isWeekend, longDate, MONTHS, monthLabel, today, weekStart } from "../src/dates";
import { DayIndex, type Card } from "../src/model";
import { DEFAULT_SETTINGS, type HourView, type Look, type Theme, type TopicSource } from "../src/types";
import { TagColors } from "../src/tagcolor";
import { closePopovers, popoverIn } from "../src/ui/menu";
import { formatSize, vaultSize } from "../src/vaultsize";
import { ActivityView, initialState, markFocus, renderInto, restoreFocus, savedState } from "../src/view";
import { cardMatches } from "../src/views/common";
import { calMove, calRange, placeSlots } from "../src/views/calendar";
import { EMPTY_FILTERS, nextState, roomFor, type UIState, type ViewContext } from "../src/views/context";
import { FIRST_FILES } from "../src/views/daydetail";
import { fitLines, fitRow, heatRange, spread } from "../src/views/heatmap";
import { fitHourPx, hourRange, hourTicks, nextHourPx, spanText, stepFor, STEPS, tickText } from "../src/views/hours";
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
  hourPx?: Partial<Record<HourView, number>>;
  look?: Look;
}

function harness(patch: Partial<UIState> = {}, o: Options = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const records = o.records ?? sampleRecords(TODAY);
  const calls: string[] = [];
  let state: UIState = { ...initialState(), ...patch };
  let zoom = 1;
  let theme: Theme = "auto";
  let source = o.source ?? "tags";
  let panelClosed = !!o.closed;
  let hourPx = { day: 0, week: 0, ...o.hourPx };
  const dayPan = { day: "", at: 0 };
  const width = o.width ?? WIDE;
  const index = new DayIndex(records.records);
  const colors = new TagColors();
  const context = (): ViewContext => ({
    tagColor: (t) => colors.get(t),
    host: container, index, source, nested: false, zoom, today: TODAY, width, room: roomFor(width), state,
    vault: { total: 2_480_000_000, parts: [{ key: "images", label: "Images", bytes: 1_600_000_000, files: 900 }, { key: "notes", label: "Notes", bytes: 600_000_000, files: 1234 }, { key: "pdf", label: "PDF", bytes: 280_000_000, files: 40 }] },
    look: o.look ?? "loam", theme, dark: theme === "dark", setTheme: (t) => { theme = t; render(); },
    setZoom: (z) => { zoom = z; calls.push(`zoom:${z}`); render(); },
    trackingStart: records.trackingStart, showFirstRun: !!o.firstRun, mergeMinutes: 10, totalNotes: 1234, panelClosed,
    setPanelClosed: (closed) => { panelClosed = closed; render(); },
    hourPx, setHourPx: (view, px) => { hourPx = { ...hourPx, [view]: px }; }, dayPan,
    set: (p) => { state = nextState(state, p); render(); },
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
    const { root } = renderInto(container, context());
    reopen?.(root);
  };
  render();
  const all = <T extends HTMLElement = HTMLElement>(q: string): T[] => [...container.querySelectorAll<T>(q)];
  const one = <T extends HTMLElement = HTMLElement>(q: string): T => {
    const el = container.querySelector<T>(q);
    if (!el) throw new Error(`nothing matches ${q}`);
    return el;
  };
  /** A group by the name it has for screen readers. */
  const group = (name: string): HTMLElement => {
    const el = all("[aria-labelledby]").find((g) => one(`[id="${g.getAttribute("aria-labelledby")}"]`).textContent === name);
    if (!el) throw new Error(`nothing is named ${name}`);
    return el;
  };
  const row = (title: string): HTMLElement => all("li").find((r) => r.querySelector(".at-title")?.textContent === title)!;
  return { container, calls, all, one, group, row, press: (q: string) => one(q).click(), has: (q: string) => !!container.querySelector(q), text: () => container.textContent ?? "", get state() { return state; }, get hourPx() { return hourPx; } };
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
    for (const mode of ["timeline", "day", "week", "month", "detail", "heatmap"] as const) expect(harness({ mode }).container.innerHTML).not.toMatch(/lane|violin/i);
  });

  it("puts one line about the day above its files", () => {
    const h = harness();
    const head = h.one(`.at-day[data-day="${TODAY}"] header`);
    expect(head.querySelector("h3")?.textContent).toBe("Mostly exp and data");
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

  it("marks Saturdays and Sundays, and no other day", () => {
    for (const width of [WIDE, SLIM]) for (const d of harness({}, { width }).all(".at-day")) expect(d.querySelector(".at-date")!.classList.contains("is-weekend"), d.dataset.day).toBe(isWeekend(d.dataset.day!));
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
    expect(h.one(".at-chips").textContent).toContain("reading");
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
      expect(h.one("h2").textContent).toBe(longDate(MEETING));
      expect(h.one("h2 .at-wd").textContent).toBe(longDate(MEETING).split(" ")[0]);
      expect(h.all(".at-hour-row .at-title").map((x) => x.textContent)).toEqual(["42 notes moved", "Lab meeting"]);
      expect(h.row("Lab meeting").textContent).toContain("08:55, 09:40~10:05");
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
    h.group("Show the day as").querySelector<HTMLElement>('[data-key="detail"]')!.click();
    expect([h.state.mode, h.state.dayAs]).toEqual(["detail", "detail"]);
  });

  it("covers the work with whole hours", () => {
    expect(hourRange([{ from: 545, to: 602 }], 4)).toEqual({ from: 9, to: 13 });
    expect(hourRange([{ from: 1290, to: 1300 }], 4)).toEqual({ from: 20, to: 24 });
    expect(hourRange([], 4)).toEqual({ from: 8, to: 18 });
    for (let from = 0; from < 1440; from += 37)
      for (let to = from; to <= 1440; to += 53) {
        const r = hourRange([{ from, to }], 8);
        expect(r.from * 60 <= from && r.to * 60 >= to && r.from >= 0 && r.to <= 24 && r.to - r.from >= 8, `${from} to ${to}`).toBe(true);
      }
    expect(spanText({ from: 545, to: 545.5 })).toBe("09:05");
  });

  it("draws finer lines when an hour gets more space", () => {
    expect([10, 30, 60, 120, 240, 720].map((px) => stepFor(px, 60))).toEqual([360, 120, 60, 30, 15, 5]);
    expect(hourTicks({ from: 9, to: 11 }, 30).map((t) => tickText(t, 30))).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00"]);
    expect(hourTicks({ from: 7, to: 13 }, 180).map((t) => tickText(t, 180))).toEqual(["09", "12"]);
    // + and − reach every step, one at a time
    for (let i = 1; i < STEPS.length; i++) {
      const px = nextHourPx((60 * 75) / STEPS[i], 60, 1);
      expect(stepFor(px, 60)).toBe(STEPS[i - 1]);
      expect(stepFor(nextHourPx(px, 60, -1), 60)).toBe(STEPS[i]);
    }
    for (let room = 200; room < 1500; room += 7) for (const hours of [4, 9, 15, 24]) expect(fitHourPx(room, hours, 60) * hours).toBeLessThanOrEqual(room);
  });

  it("gives the hours more space and less, and remembers it", () => {
    const h = harness({ mode: "day", day: MEETING });
    const less = h.one<HTMLButtonElement>('[aria-label="Less space between hours"]');
    const fits = h.one(".at-step").textContent;
    expect(less.disabled).toBe(true);
    h.press('[aria-label="More space between hours"]');
    expect([h.hourPx.day > 0, less.disabled]).toEqual([true, false]);
    expect(h.one(".at-step").textContent).not.toBe(fits);
    // the next day has the same space
    const wide = h.one(".at-hours").style.getPropertyValue("--at-h");
    h.press('[aria-label="Day after"]');
    expect(h.one(".at-hours").style.getPropertyValue("--at-h")).toBe(wide);
    h.press(".at-step");
    expect([h.hourPx.day, h.one(".at-step").textContent]).toEqual([0, fits]);
  });

  it("spaces the hours with Ctrl and the wheel, without zooming the view", () => {
    const h = harness({ mode: "day", day: MEETING });
    const ev = new WheelEvent("wheel", { deltaY: -50, ctrlKey: true, bubbles: true, cancelable: true });
    h.one(".at-track").dispatchEvent(ev);
    expect([h.hourPx.day > 0, ev.defaultPrevented]).toEqual([true, true]);
    expect(h.calls).toEqual([]);
  });

  it("moves along the hours when a row is dragged, and opens the note only on a plain press", () => {
    const h = harness({ mode: "day", day: MEETING }, { hourPx: { day: 600 } });
    const list = h.one(".at-hours ul");
    list.setPointerCapture = () => {};
    const track = h.row("Lab meeting").querySelector<HTMLElement>(".at-track")!;
    const at = (type: string, clientX: number): void => void track.dispatchEvent(new MouseEvent(type, { clientX, bubbles: true, cancelable: true }));
    const press = (...x: number[]): void => {
      at("pointerdown", x[0]);
      for (const to of x) at("pointermove", to);
      at("pointerup", x[x.length - 1]);
      at("click", x[x.length - 1]);
    };
    press(300, 260, 180);
    expect(h.one(".at-hours").style.getPropertyValue("--at-pan")).toBe("120px");
    expect(h.calls).toEqual([]);
    press(300, 302);
    expect(h.one(".at-hours").style.getPropertyValue("--at-pan")).toBe("120px");
    expect(h.calls).toEqual(["open:Meetings/Lab meeting.md"]);
  });
});

describe("week view", () => {
  for (const width of [WIDE, MID, SLIM]) {
    it(`shows seven days from Sunday, with each file at its time (${width} px)`, () => {
      const h = harness({ mode: "week", day: MEETING }, { width });
      const days = h.all(".at-wk-col").map((c) => c.dataset.day!);
      expect(days).toEqual(Array.from({ length: 7 }, (_, i) => addDays(weekStart(MEETING), i)));
      expect(h.all(".at-dayno").map((b) => [b.dataset.day, b.classList.contains("is-weekend")])).toEqual(days.map((d) => [d, isWeekend(d)]));
      // two stretches of work on one note, and a batch
      expect(h.all(`.at-wk-col[data-day="${MEETING}"] .at-ev`)).toHaveLength(3);
      expect(h.has(".at-side")).toBe(false);
    });
  }

  it("opens a note from its block, a batch in its day and a day from its number", () => {
    const h = harness({ mode: "week", day: MEETING });
    const blocks = h.all(`.at-wk-col[data-day="${MEETING}"] .at-ev`);
    blocks[0].click();
    blocks[0].dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true }));
    expect(h.calls).toEqual(["open:Meetings/Lab meeting.md", "tab:Meetings/Lab meeting.md"]);
    blocks[0].dispatchEvent(new MouseEvent("mouseenter"));
    expect(h.one(".at-tip").textContent).toContain("08:55, 09:40~10:05");
    blocks[2].click();
    expect(h.state.mode).toBe("detail");
    const d = harness({ mode: "week", day: MEETING });
    d.press(`.at-dayno[data-day="${MEETING}"]`);
    expect([d.state.mode, d.state.day, d.state.back]).toEqual(["day", MEETING, "week"]);
    d.one(".at-root").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(d.state.mode).toBe("week");
  });

  it("has its own space between hours", () => {
    const h = harness({ mode: "week", day: MEETING });
    const height = parseFloat(h.one(".at-wk-grid").style.height);
    h.press('[aria-label="More space between hours"]');
    expect(h.one(".at-step").textContent).toBe("30 min");
    expect(parseFloat(h.one(".at-wk-grid").style.height)).toBeGreaterThan(height);
    expect([h.hourPx.day, h.hourPx.week > 0]).toEqual([0, true]);
    h.press(".at-step");
    expect([h.hourPx.week, parseFloat(h.one(".at-wk-grid").style.height)]).toEqual([0, height]);
  });

  it("puts work at the same time side by side, and shares a place when there is no room", () => {
    const card = (title: string): Card => ({ title }) as Card;
    const at = (from: number, to: number, title: string) => ({ from, to, card: card(title) });
    const apart = placeSlots([at(60, 70, "a"), at(200, 210, "b")], 30, 2);
    expect(apart.map((s) => [s.lane, s.lanes])).toEqual([[0, 1], [0, 1]]);
    const beside = placeSlots([at(60, 120, "a"), at(80, 90, "b"), at(115, 130, "c")], 30, 2);
    expect(beside.map((s) => [s.cards[0].title, s.lane, s.lanes])).toEqual([["a", 0, 2], ["b", 1, 2], ["c", 1, 2]]);
    const full = placeSlots([at(60, 120, "a"), at(62, 90, "b"), at(64, 90, "c"), at(66, 100, "d")], 30, 2);
    expect(full.map((s) => s.cards.map((c) => c.title).join(""))).toEqual(["a", "bcd"]);
    // nothing is lost and nothing overlaps
    const many = Array.from({ length: 60 }, (_, i) => at((i * 37) % 600, ((i * 37) % 600) + (i % 5) * 20, `n${i}`));
    for (const most of [1, 2, 3]) {
      const slots = placeSlots(many, 30, most);
      expect(new Set(slots.flatMap((s) => s.cards)).size).toBe(60);
      for (const a of slots) for (const b of slots) if (a !== b && a.lane === b.lane) expect(a.from >= Math.max(b.to, b.from + 30) || b.from >= Math.max(a.to, a.from + 30), `${most} side by side`).toBe(true);
    }
  });
});

describe("month view", () => {
  it("shows every day of the month with its largest changes", () => {
    const h = harness({ mode: "month", day: BUSY }, { records: busy(9) });
    expect(h.one("h2").textContent).toBe(`${MONTHS[Number(BUSY.slice(5, 7)) - 1]} ${BUSY.slice(0, 4)}`);
    const cells = h.all(".at-mo-day:not(.is-out)");
    expect(cells).toHaveLength(Number(calRange("month", BUSY).last.slice(8)));
    expect(h.all(".at-mo-day").length % 7).toBe(0);
    const day = h.one(`.at-mo-day[data-day="${BUSY}"]`);
    expect([...day.querySelectorAll(".at-ev")].map((e) => e.textContent)).toEqual(["CRISPR knockout – SlMYB12", "busy 8", "busy 7"]);
    expect(day.textContent).toContain("+7 more files");
    day.click();
    expect([h.state.mode, h.state.day, h.state.back]).toEqual(["day", BUSY, "month"]);
  });

  it("has only numbers and marks in a sidebar", () => {
    const h = harness({ mode: "month", day: MEETING }, { width: SLIM });
    expect([h.has(".at-ev"), h.has(`.at-mo-day[data-day="${MEETING}"] .at-mo-dot`)]).toEqual([false, true]);
  });
});

describe("going through the calendar", () => {
  it("moves by what is shown, and not past today or before the first record", () => {
    const at = (mode: "day" | "week" | "month", day: string, first: string): (string | null)[] => {
      const ctx = { state: { ...initialState(), mode, day }, today: "2026-12-31", index: { first: () => first } } as unknown as ViewContext;
      return [calMove(ctx, -1), calMove(ctx, 1)];
    };
    expect(at("day", "2026-12-31", "2026-12-30")).toEqual(["2026-12-30", null]);
    expect(at("week", "2026-12-25", "2026-12-14")).toEqual(["2026-12-18", "2026-12-31"]);
    expect(at("week", "2026-12-18", "2026-12-14")).toEqual([null, "2026-12-25"]);
    expect(at("month", "2026-11-30", "2026-11-02")).toEqual([null, "2026-12-30"]);
    expect(at("month", "2026-12-31", "2026-11-30")).toEqual(["2026-11-30", null]);
  });

  it("comes back to the day, week or month that was open", () => {
    const h = harness({ mode: "day", day: MEETING });
    const pick = (group: string, text: string): void => [...h.group(group).querySelectorAll<HTMLElement>(".at-seg-item")].find((b) => b.textContent === text)!.click();
    pick("Show a", "Month");
    expect([h.state.mode, h.state.day]).toEqual(["month", MEETING]);
    pick("View", "Heatmap");
    pick("View", "Calendar");
    expect(h.state.mode).toBe("month");
    pick("Show a", "Day");
    pick("Show the day as", "Detail");
    pick("Show a", "Week");
    pick("Show a", "Day");
    expect(h.state.mode).toBe("detail");
  });
});

describe("day detail", () => {
  it("has eight figures and every event, newest first", () => {
    const h = harness({ mode: "detail", day: MEETING });
    expect(h.all(".at-figs > div")).toHaveLength(8);
    expect(h.text()).toContain("3 events, newest first");
    expect(h.all(".at-event .at-title").map((x) => x.textContent)).toEqual(["42 notes moved", "Lab meeting", "Lab meeting"]);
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
    expect(h.group("Vault size").textContent).toContain("2.48 GB");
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

  it("switches to light or dark, in the plugin's own look only", () => {
    const looks = (h: ReturnType<typeof harness>): boolean[] => ["is-light", "is-dark"].map((c) => h.one(".at-root").classList.contains(c));
    const h = harness();
    expect(looks(h)).toEqual([false, false]);
    h.press('.at-bar [aria-label="Switch to dark"]');
    expect(looks(h)).toEqual([false, true]);
    h.press('.at-bar [aria-label="Switch to light"]');
    expect(looks(h)).toEqual([true, false]);
    const slim = harness({}, { width: SLIM });
    slim.press('[data-pop="more"]');
    slim.press('.at-pop [aria-label="Switch to dark"]');
    expect(looks(slim)).toEqual([false, true]);
    expect(slim.has('.at-pop [aria-label="Switch to light"]')).toBe(true);
    expect(harness({}, { look: "obsidian" }).has('[aria-label^="Switch to"]')).toBe(false);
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

describe("tags", () => {
  const color = (el: Element): string => [...el.classList].find((c) => /^is-c\d$/.test(c)) ?? "";

  it("are capsules wherever they are shown, one colour for each", () => {
    const seen = new Map<string, string>();
    const look = (h: ReturnType<typeof harness>, q: string): void => {
      const pills = h.all(`${q} .at-pill`);
      expect(pills.length, q).toBeGreaterThan(0);
      for (const p of pills) {
        expect(p.textContent).not.toContain("#");
        expect(color(p)).not.toBe("");
      }
    };
    const t = harness();
    for (const q of [".at-day h3", ".at-topics", ".at-topic"]) look(t, q);
    t.press('[data-pop="tags"]');
    look(t, ".at-pop");
    for (const p of t.all(".at-pill")) {
      expect(seen.get(p.textContent!) ?? color(p)).toBe(color(p));
      seen.set(p.textContent!, color(p));
    }
    look(harness({ mode: "day", day: MEETING }), ".at-hour-row");
    look(harness({ mode: "detail", day: MEETING }), ".at-event");
    look(harness({ mode: "week", day: MEETING }), ".at-wk-topic");
    const m = harness({ mode: "month", day: MEETING });
    m.all(".at-ev").find((b) => b.textContent === "Lab meeting")!.dispatchEvent(new MouseEvent("mouseenter"));
    look(m, ".at-tip");
    const y = harness({ mode: "heatmap", span: "y" });
    y.one(`.at-map [data-day="${MEETING}"]`).dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    look(y, ".at-tip");
    look(harness({ mode: "heatmap", span: "m", heatMonth: MEETING.slice(0, 7) }), ".at-map");
    const f = harness(filters({ tags: ["#exp"] }));
    expect(f.one(".at-chip").textContent).toBe("exp");
    expect(color(f.one(".at-chip"))).not.toBe("");
  });

  it("leaves folders, and notes without a tag, as plain words", () => {
    const folders = harness({}, { source: "folders" });
    expect(folders.has(".at-pill")).toBe(false);
    const records = sampleRecords(TODAY);
    records.records.push({ id: "bare", t: Date.now(), kind: "edited", path: "Daily/bare.md", folder: "Daily", tags: [] });
    const none = harness({}, { records }).all(".at-topics").filter((el) => el.textContent === "No tag");
    expect(none.length).toBeGreaterThan(0);
    expect(none.some((el) => el.querySelector(".at-pill"))).toBe(false);
  });

  it("covers the space above the hours only while they are held below the bar", () => {
    const h = harness({ mode: "day", day: MEETING });
    const scroll = h.one(".at-scroll");
    const axis = h.one(".at-axis");
    axis.style.top = "72px";
    let at = 200;
    axis.getBoundingClientRect = () => ({ top: at }) as DOMRect;
    const moved = (top: number, scrolled: number): boolean => {
      at = top;
      scroll.scrollTop = scrolled;
      scroll.dispatchEvent(new Event("scroll"));
      return axis.classList.contains("is-pinned");
    };
    expect([moved(200, 0), moved(120, 80), moved(72, 200), moved(200, 0)]).toEqual([false, false, true, false]);
  });
});

describe("heatmap", () => {
  for (const span of ["w", "m", "q", "y", "ytd"] as const) {
    it(`draws the ${span} span`, () => {
      const h = harness({ mode: "heatmap", span });
      const cells = h.all(".at-map .at-cell");
      const exact = { w: 7, m: Number(TODAY.slice(8)), q: 90 }[span as "w"];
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
    expect(tip.textContent).toContain(longDate(MEETING));
    expect(tip.textContent).toContain("+462 −12 words");
    expect(tip.textContent).toContain("3 events");
  });

  it("moves with the arrow keys, a week across and a day down", () => {
    const h = harness({ mode: "heatmap", span: "q" });
    const cell = h.one(`.at-map [data-day="${TODAY}"]`);
    cell.focus();
    cell.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect((document.activeElement as HTMLElement).dataset.day).toBe(addDays(TODAY, -7));
  });

  it("fills the pane from side to side", () => {
    for (const width of [340, SLIM, 560, 640, MID, 899, 900, 1000, 1100, WIDE, 1768])
      for (const span of ["w", "m", "q", "y", "ytd"] as const) {
        const h = harness({ mode: "heatmap", span }, { width });
        const side = width >= 1100 ? 32 : width >= 640 ? 24 : width < 360 ? 8 : 16;
        const inside = Math.min(width, 1680) - 2 * side - 16 - 2 * (width < 360 ? 6 : width < 640 ? 12 : 20);
        expect(Math.abs(parseFloat(h.one(".at-map").style.width) - inside), `${span} at ${width} px`).toBeLessThanOrEqual(1);
      }
    // five years run downwards, so the page never has to scroll sideways
    const long = harness({ mode: "heatmap", span: "custom", rangeFrom: addDays(TODAY, -5 * 365), rangeTo: TODAY }).one(".at-map");
    expect(parseFloat(long.style.height)).toBeGreaterThan(5000);
    const cells = spread(500, 53, 2);
    expect(cells[52].at + cells[52].size).toBe(500);
    expect(new Set(cells.map((c) => c.size)).size).toBeLessThanOrEqual(2);
  });

  /** What a cell shows, without its name for screen readers. */
  const shown = (el: HTMLElement): string[] => [...el.children].filter((c) => !c.classList.contains("at-sr")).map((c) => c.textContent!);
  const nameOf = (h: ReturnType<typeof harness>, el: HTMLElement): string => h.one(`[id="${el.getAttribute("aria-labelledby")}"]`).textContent!;
  const hover = (el: HTMLElement): boolean => el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  /** The month of the lab meeting, with its cell. */
  const month = (o: Options = {}, patch: Partial<UIState> = {}) => {
    const h = harness({ mode: "heatmap", span: "m", heatMonth: MEETING.slice(0, 7), ...patch }, o);
    return { h, cell: h.one(`.at-map [data-day="${MEETING}"]`) };
  };

  it("says in a wide cell what the day was about, with no box over it", () => {
    const { h, cell } = month();
    const date = String(Number(MEETING.slice(8)));
    expect(shown(cell)).toEqual([`${date}3 events`, "Mostly meeting and exp", "1\u00a0note, 42\u00a0in a batch, 1\u00a0new, 1\u00a0task done", "+462−12"]);
    expect(nameOf(h, cell)).toContain(`${longDate(MEETING)}, 3 events. `);
    expect(nameOf(h, cell)).toContain("+462 −12 words, 1 task done");
    hover(cell);
    expect(h.one(".at-tip").hidden).toBe(true);
    // a topic too long for its cell is cut there, so the box has it in full
    const topic = cell.querySelector(".at-cell-topic")!;
    Object.defineProperties(topic, { scrollHeight: { value: 100 }, clientHeight: { value: 80 } });
    hover(cell);
    expect(h.one(".at-tip").hidden).toBe(false);
    // words and tasks are not written twice
    expect(shown(month({}, { metric: "words" }).cell)[0]).toBe(date);
  });

  it("keeps the lines that matter most when a cell is low", () => {
    // heights of: topic (both or one), words, files (in full or as a number), count
    const day = [[40, 20], [20], [60, 20], [20]];
    expect(fitLines(160, day)).toEqual([0, 0, 0, 0]);
    expect(fitLines(100, day)).toEqual([0, 0, 1, 0]);
    expect(fitLines(60, day)).toEqual([1, 0, 1, -1]);
    expect(fitLines(39, day)).toEqual([1, -1, -1, -1]);
    expect(fitLines(10, day)).toEqual([-1, -1, -1, -1]);
    // as tall as usual, lower to fit, or as usual again when the page has to scroll anyway
    expect([fitRow(400, 6, 4, 40, 22), fitRow(200, 6, 4, 40, 22), fitRow(100, 6, 4, 40, 22), fitRow(Infinity, 6, 4, 40, 22)]).toEqual([40, 30, 40, 40]);
  });

  /** Draws in a pane `pane` px high, where the page around the cells takes 180 px, a full cell 156 px and a line 20 px. */
  const inPane = (pane: number, run: () => void): void => {
    const is = (el: HTMLElement, cls: string): boolean => el.classList.contains(cls);
    const height = (el: HTMLElement): number =>
      is(el, "at-page") ? 180 : is(el, "at-map") ? (is(el, "is-full") ? 960 : 0) : is(el, "at-cell") ? 156 : el.tagName === "SPAN" ? 20 : 26;
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) { return height(this); });
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return is(this, "at-scroll") ? pane : is(this, "at-cell") ? parseFloat(this.parentElement!.style.gridTemplateRows.split(" ")[1]) : 0;
    });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return is(this, "at-cell-top") ? 140 : 0; });
    try {
      run();
    } finally {
      vi.restoreAllMocks();
    }
  };

  it("shares the height of the pane between the weeks, and gives low cells their box back", () => {
    inPane(650, () => {
      const { h, cell } = month();
      const map = h.one(".at-map");
      const weeks = heatRange("m", TODAY, { month: MEETING.slice(0, 7) }).weeks;
      const rows = map.style.gridTemplateRows.split(" ").map(parseFloat);
      expect(map.classList.contains("is-brief")).toBe(true);
      expect(rows).toHaveLength(weeks + 1);
      // labels, weeks and the space between them fill what the page leaves, and no more
      const total = rows.reduce((a, b) => a + b, 0) + weeks * 4;
      expect(total).toBeLessThanOrEqual(650 - 180);
      expect(total).toBeGreaterThan(650 - 180 - weeks - 1);
      expect(cell.querySelector(".at-cell-top")!.textContent).toBe(`${Number(MEETING.slice(8))}+462−12`);
      expect(cell.querySelector(".at-cell-topic")!.textContent).toBe("meeting exp");
      hover(cell);
      expect(h.one(".at-tip").hidden).toBe(false);
      // nothing more to tell about a day without activity
      hover(h.all(".at-map .at-cell").find((c) => c.textContent!.includes("No activity"))!);
      expect(h.one(".at-tip").hidden).toBe(true);
    });
    inPane(1300, () => expect(month().h.one(".at-map").className).toBe("at-map is-full"));
    // too low for text: numbers; lower still: the usual cells, and the page scrolls
    inPane(420, () => expect(month().h.has(".at-map.is-full, .at-cell-topic")).toBe(false));
    inPane(200, () => expect(parseFloat(month().cell.style.height)).toBe(64));
  });

  it("has the number of the day, or nothing, in smaller cells, and the box", () => {
    for (const width of [340, SLIM, 560, 700]) {
      const { h, cell } = month({ width });
      expect(shown(cell), `${width} px`).toEqual(width === 340 ? expect.anything() : [String(Number(MEETING.slice(8)))]);
      hover(cell);
      expect(h.one(".at-tip").hidden).toBe(false);
    }
    const year = harness({ mode: "heatmap", span: "y" });
    const cell = year.one(`.at-map [data-day="${MEETING}"]`);
    expect(shown(cell)).toEqual([]);
    expect(nameOf(year, cell)).toBe(`${longDate(MEETING)}, 3 events`);
  });

  it("goes through the months, from the first record to this one", () => {
    const h = harness({ mode: "heatmap", span: "m" });
    const title = (): string => h.one(".at-heatmonth p").textContent!;
    const end = addDays(addMonths(`${TODAY.slice(0, 7)}-01`, 1), -1);
    expect(title()).toBe(monthLabel(TODAY));
    expect(h.one<HTMLButtonElement>('[aria-label="Month after"]').disabled).toBe(true);
    // the days still to come are drawn, but can't be opened
    expect(h.all(".at-map .at-cell, .at-map .at-later")).toHaveLength(Number(end.slice(8)));
    expect(h.all(".at-map .at-later")).toHaveLength(daysBetween(TODAY, end));
    h.press('[aria-label="Month before"]');
    const before = addMonths(`${TODAY.slice(0, 7)}-01`, -1);
    expect(title()).toBe(monthLabel(before));
    expect(h.all(".at-map .at-cell")).toHaveLength(daysBetween(before, `${TODAY.slice(0, 7)}-01`));
    expect(h.has(".at-map .at-later")).toBe(false);
    let n = 0;
    while (!h.one<HTMLButtonElement>('[aria-label="Month before"]').disabled && n++ < 20) h.press('[aria-label="Month before"]');
    expect(h.state.heatMonth).toBe(new DayIndex(sampleRecords(TODAY).records).first()!.slice(0, 7));
    // another span and back is this month again
    h.press('[data-key="q"]');
    h.press('[data-key="m"]');
    expect(title()).toBe(monthLabel(TODAY));
  });

  it("marks Saturdays and Sundays, above the cells and in them", () => {
    for (const [span, width] of [["w", WIDE], ["m", WIDE], ["m", SLIM], ["q", WIDE]] as const) {
      const h = harness({ mode: "heatmap", span }, { width });
      expect(h.all(".at-label.is-weekend").map((l) => l.textContent![0])).toEqual(["S", "S"]);
      for (const c of h.all(".at-map [data-day]")) expect(c.classList.contains("is-weekend")).toBe(isWeekend(c.dataset.day!));
    }
  });

  it("starts weeks on Sunday, seven days on their first, and a month on the 1st", () => {
    expect(heatRange("m", "2026-12-20")).toEqual({ first: "2026-12-01", last: "2026-12-20", end: "2026-12-31", gridStart: "2026-11-29", weeks: 5 });
    expect(heatRange("m", "2027-01-01")).toEqual({ first: "2027-01-01", last: "2027-01-01", end: "2027-01-31", gridStart: "2026-12-27", weeks: 6 });
    expect(heatRange("m", "2027-01-01", { month: "2026-02" })).toEqual({ first: "2026-02-01", last: "2026-02-28", end: "2026-02-28", gridStart: "2026-02-01", weeks: 4 });
    expect(heatRange("m", "2026-12-20", { month: "2027-03" }).first).toBe("2026-12-01");
    expect(heatRange("w", "2026-12-31")).toEqual({ first: "2026-12-25", last: "2026-12-31", end: "2026-12-31", gridStart: "2026-12-25", weeks: 1 });
    expect(heatRange("ytd", "2026-12-31").first).toBe("2026-01-01");
    // a custom range that was saved without its days
    expect(heatRange("custom", "2026-12-31")).toMatchObject({ first: "2026-12-02", last: "2026-12-31" });
  });
});

describe("tooltips", () => {
  // Obsidian shows a tooltip of its own for an aria-label, also while the pointer is on something
  // inside that element; a title, or the box the view draws, would be a second one over it
  const check = (h: ReturnType<typeof harness>, where: string): void => {
    for (const el of h.all("[aria-label]")) {
      expect(el.matches("button, input"), `${where}: ${el.className} is a group with an aria-label`).toBe(true);
      expect(el.hasAttribute("title") || !!el.querySelector("[title]"), `${where}: "${el.getAttribute("aria-label")}" has two tooltips`).toBe(false);
    }
    for (const el of h.all(".at-map .at-cell, button.at-ev")) expect(el.closest("[aria-label]"), `${where}: two boxes on a cell`).toBeNull();
    // every name is there, once
    for (const el of h.all("[aria-labelledby]")) expect(h.all(`[id="${el.getAttribute("aria-labelledby")}"]`)).toHaveLength(1);
  };

  it("never shows two at a time", () => {
    for (const width of [WIDE, MID, SLIM])
      for (const mode of ["timeline", "day", "week", "month", "detail", "heatmap"] as const)
        for (const span of mode === "heatmap" ? (["w", "m", "q", "y"] as const) : (["y"] as const)) check(harness({ mode, span, day: MEETING }, { width }), `${mode} ${span} at ${width} px`);
  });

  it("nor in the menus", () => {
    for (const [mode, width] of [["timeline", WIDE], ["timeline", SLIM], ["heatmap", WIDE]] as const) {
      const h = harness({ mode }, { width });
      for (const key of h.all("[data-pop]").map((b) => b.dataset.pop!)) {
        h.press(`[data-pop="${key}"]`);
        expect(h.has(".at-pop")).toBe(true);
        check(h, `${key} menu`);
      }
    }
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
    const saved = { mode: "detail", day: "2026-12-25", span: "q", metric: "words", back: "month", dayAs: "detail", cal: "day" };
    expect(savedState(saved)).toEqual(saved);
    // as saved by 1.2, or damaged
    expect(savedState({ mode: "lanes", day: "2026-13-99", span: 5, metric: "x", rangeFrom: undefined, collapsed: {} })).toEqual({});
    expect(savedState(null)).toEqual({});
  });
});

describe("the view in Obsidian", () => {
  it("draws itself, survives saves and remembers its state", async () => {
    const resized: (() => void)[] = [];
    vi.stubGlobal("ResizeObserver", class { constructor(f: () => void) { resized.push(f); } observe(): void {} disconnect(): void {} });
    const records = sampleRecords(TODAY);
    const settings = { ...DEFAULT_SETTINGS };
    const plugin = {
      settings, log: { data: records }, getIndex: () => new DayIndex(records.records), vaultSize: () => undefined, currentPath: (p: string) => p, tagColor: () => 0, openPath: () => {},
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

    // the cells follow the height of the pane as well as its width
    const drawn = view1.contentEl.querySelector(".at-root");
    resized.forEach((f) => f());
    expect(view1.contentEl.querySelector(".at-root")).toBe(drawn);
    Object.defineProperties(view1.contentEl, { clientWidth: { value: 1000 }, clientHeight: { value: 600, configurable: true } });
    resized.forEach((f) => f());
    const at600 = view1.contentEl.querySelector(".at-root");
    Object.defineProperty(view1.contentEl, "clientHeight", { value: 500 });
    resized.forEach((f) => f());
    expect(view1.contentEl.querySelector(".at-root")).not.toBe(at600);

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
