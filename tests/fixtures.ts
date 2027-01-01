import { addDays, parseDay } from "../src/dates";
import { emptyDelta } from "../src/stats";
import type { ActivityRecord, Delta, Kind } from "../src/types";

let n = 0;
const at = (day: string, h: number, m = 0, s = 0): number => {
  const d = parseDay(day);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m, s).getTime();
};
const dl = (p: Partial<Delta>): Delta => ({ ...emptyDelta(), ...p });

function rec(kind: Kind, path: string | null, t: number, tags: string[], extra: Partial<ActivityRecord> = {}): ActivityRecord {
  return { id: "f" + (n++).toString(36), t, kind, path, folder: path && path.includes("/") ? path.split("/")[0] : extra.folder ?? "", tags, ...extra };
}

/** A research vault spread over several months, with every kind of event. */
export function sampleRecords(today: string): { records: ActivityRecord[]; trackingStart: number } {
  const d = (back: number): string => addDays(today, -back);
  const r: ActivityRecord[] = [];
  const T = (back: number, h: number, m = 0, s = 0) => at(d(back), h, m, s);
  r.push(rec("created", `Daily/${d(0)}.md`, T(0, 8, 5), ["#admin"], { delta: dl({ wordsAdded: 180, tasksAdded: 3 }) }));
  r.push(rec("edited", "Lab/RNA-seq run 07 – drought.md", T(0, 9, 10), ["#exp", "#data"], { end: T(0, 10, 2), saves: 9, wordsExact: true, delta: dl({ wordsAdded: 640, wordsRemoved: 14, tasksDone: 2, linksAdded: 3 }) }));
  r.push(rec("edited", "Papers/Chloroplast import – reading notes.md", T(1, 21, 0), ["#reading"], { saves: 1, wordsExact: true, delta: dl({ wordsAdded: 338, wordsRemoved: 18, linksAdded: 2 }) }));
  r.push(rec("created", "Lab/CRISPR knockout – SlMYB12.md", T(3, 14, 0), ["#exp", "#method", "#idea", "#data", "#thesis"], { delta: dl({ wordsAdded: 910, tasksAdded: 5, tagsAdded: ["#exp", "#method", "#idea", "#data"] }) }));
  r.push(rec("edited", "Data/DEG table – drought vs control.md", T(4, 11, 0), ["#data", "#exp"], { saves: 2, delta: dl({ wordsAdded: 220, linksAdded: 1 }) }));
  r.push(rec("deleted", "Lab/ABA assay draft.md", T(4, 16, 30), ["#exp"], { lastWords: 1240 }));
  r.push(rec("renamed", "Methods/Buffer recipes.md", T(5, 10, 0), ["#method"], { oldPath: "Methods/Buffers.md", linkUpdates: 3 }));
  r.push(rec("edited", "Thesis/Thesis Ch2 – Methods.md", T(5, 13, 15), ["#thesis", "#method"], { end: T(5, 14, 20), saves: 7, wordsExact: true, delta: dl({ wordsAdded: 1380, wordsRemoved: 120, tasksDone: 2 }) }));
  r.push(rec("created", "Meetings/Lab meeting.md", T(6, 8, 55), ["#meeting", "#exp", "#admin"], { delta: dl({ wordsAdded: 410, tasksAdded: 4, linksAdded: 2 }) }));
  r.push(rec("edited", "Meetings/Lab meeting.md", T(6, 9, 40), ["#meeting", "#exp", "#admin"], { end: T(6, 10, 5), saves: 4, wordsExact: true, delta: dl({ wordsAdded: 52, wordsRemoved: 12, tasksDone: 1 }) }));
  for (let i = 0; i < 42; i++) r.push(rec("moved", `Lab/Archive/Runs 2025/Run ${String(i + 1).padStart(2, "0")}.md`, T(6, 11, 2, i), ["#exp"], { oldPath: `Lab/Runs 2025/Run ${String(i + 1).padStart(2, "0")}.md` }));
  r.push(rec("moved", "Methods/Confocal imaging settings.md", T(15, 15, 0), ["#method", "#exp"], { oldPath: "Confocal imaging settings.md" }));
  for (let i = 0; i < 18; i++) r.push(rec("edited", `Daily/2026-11-${String(10 + i).padStart(2, "0")}.md`, T(18, 16, 40, i * 2), ["#admin"], { ext: true, saves: 1, delta: dl({ wordsAdded: 20 + i }) }));
  r.push(rec("edited", "Lab supply order.md", T(46, 10, 0), ["#admin"], { saves: 1, delta: dl({ wordsAdded: 40, tasksDone: 3 }) }));
  r.push(rec("created", "Papers/Sharma 2025 – PIN efflux review.md", T(62, 9, 0), ["#reading", "#idea"], { delta: dl({ wordsAdded: 600, linksAdded: 6 }) }));
  r.push(rec("created", "Methods/Methods – RNA extraction.md", T(80, 10, 0), ["#method"], { delta: dl({ wordsAdded: 340, tasksAdded: 2 }) }));
  r.push(rec("edited", null, T(2, 12, 0), ["#idea"], { folder: "Thesis", saves: 1, delta: dl({ wordsAdded: 50 }) }));
  const trackingStart = at(d(85), 0);
  r.push(rec("created", "Thesis/Thesis Ch2 – Methods.md", T(92, 10), ["#thesis", "#method"], { est: true }));
  r.push(rec("edited", "Methods/Buffers.md", T(92, 18), ["#method"], { est: true }));
  r.push(rec("created", "Papers/Auxin transport – reading list.md", T(106, 9), ["#reading"], { est: true }));
  r.sort((a, b) => a.t - b.t);
  return { records: r, trackingStart };
}

/** Work on most days of the last ten weeks, to go with the sample records. */
export function busyMonths(today: string): ActivityRecord[] {
  const notes: [string, string[]][] = [
    ["Lab/qPCR plate 12 – drought genes.md", ["#exp", "#data"]], ["Papers/Stomata and ABA – notes.md", ["#reading"]], ["Thesis/Thesis Ch1 – Introduction.md", ["#thesis"]],
    ["Methods/Protoplast isolation.md", ["#method"]], ["Meetings/Journal club.md", ["#meeting", "#reading"]], ["Ideas/Root hair reporter line.md", ["#idea"]], ["Inbox.md", []], ["Data/Gel images week 50.canvas", []],
    ["Lab/Plates/Plate map 12.png", []], ["Papers/Kim 2024 – root plasticity.pdf", []],
  ];
  const out: ActivityRecord[] = [];
  for (let back = 0; back < 70; back++) {
    const day = addDays(today, -back);
    // most weekends and a few other days are free
    const files = (back * 7 + 3) % 11 === 0 || (parseDay(day).getDay() % 6 === 0 && back % 3 !== 1) ? 0 : 1 + ((back * 5) % 7);
    for (let i = 0; i < files; i++) {
      const [path, tags] = notes[(back * 3 + i) % notes.length];
      const isNote = path.endsWith(".md");
      const fresh = (back + i) % 4 === 0;
      out.push(rec(fresh ? "created" : "edited", path, at(day, 9 + i, (back * 13) % 60), tags, isNote ? { wordsExact: true, saves: 2, delta: dl({ wordsAdded: 40 + ((back * 97 + i * 211) % 900), wordsRemoved: fresh ? 0 : (back * 31 + i * 17) % 140, tasksDone: (back + i) % 5 === 0 ? 2 : 0 }) } : {}));
    }
  }
  return out;
}
