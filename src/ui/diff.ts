import { fmtNum, plural } from "../dates";
import { diffSize, type DaySum, type WordDiff } from "../model";
import { h } from "./dom";

const NET_NOTE = "The text before this change wasn't in memory, so words added and removed can't be told apart.";

/**
 * Word counts as in a code diff: green +N and red −N, each in its own column so that rows line
 * up. When only the net change is known it is one grey figure, such as "+85 net".
 */
export function diffEl(d: WordDiff | undefined): HTMLElement {
  if (!d) return h("span", { cls: "at-words" });
  if (!d.exact) {
    const net = d.add - d.del;
    const n = Math.abs(net);
    return h("span", { cls: "at-words", attr: { title: `${n ? `${plural(n, "word")} ${net < 0 ? "fewer" : "more"}` : "As many words as before"}. ${NET_NOTE}` } }, h("b", { cls: "at-net", text: `${net < 0 ? "−" : net ? "+" : "±"}${fmtNum(n)} net` }));
  }
  return h(
    "span",
    { cls: "at-words", attr: { title: `${plural(d.add, "word")} added, ${fmtNum(d.del)} removed` } },
    d.add ? h("b", { cls: "at-add", text: `+${fmtNum(d.add)}` }) : null,
    d.del ? h("b", { cls: "at-del", text: `−${fmtNum(d.del)}` }) : null,
  );
}

/** The same counts as a bar: `full` words fill it. A bar never disappears and never overflows. */
export function diffBar(d: WordDiff, full: number): HTMLElement {
  const size = diffSize(d);
  // a change past the full bar keeps its split of green and red
  const scale = 100 / Math.max(full, size, 1);
  const part = (n: number, cls: string): HTMLElement | null => (n > 0 ? h("i", { cls, style: { width: `${Math.max(2, n * scale)}%` } }) : null);
  return h("span", { cls: "at-bar-diff", attr: { "aria-hidden": "true" } }, ...(d.exact ? [part(d.add, "is-add"), part(d.del, "is-del")] : [part(size, "is-net")]));
}

/** A day in one line: "5 notes, 2 new, +2,662 −134 words, 4 tasks done". */
export function sumParts(s: DaySum): (Node | string)[] {
  const out: (Node | string)[] = [];
  const words = s.add > 0 || s.del > 0;
  if (s.before) out.push(s.before);
  if (words) {
    if (s.before) out.push(", ");
    if (s.add) out.push(h("span", { cls: "at-add", text: `+${fmtNum(s.add)}` }));
    if (s.add && s.del) out.push(" ");
    if (s.del) out.push(h("span", { cls: "at-del", text: `−${fmtNum(s.del)}` }));
    out.push(s.add + s.del === 1 ? " word" : " words");
  }
  if (s.after) out.push(out.length ? `, ${s.after}` : s.after);
  return out;
}
