import { fmtNum, plural } from "../dates";
import type { WordDiff } from "../model";
import { h } from "./dom";

/**
 * Git-style word counts: green "+N" and red "−N". When only the net change is known it is one
 * grey figure, such as "+85 net".
 */
export function diffEl(d: WordDiff): HTMLElement {
  if (!d.exact) {
    const net = d.add - d.del;
    const text = `${net > 0 ? "+" : net < 0 ? "−" : "±"}${fmtNum(Math.abs(net))} net`;
    return h("span", {
      cls: "at-diff is-net at-mono",
      text,
      attr: { title: `Net change: ${plural(Math.abs(net), "word")} ${net < 0 ? "fewer" : "more"}. The text before this change wasn't in memory, so words added and removed can't be told apart.` },
    });
  }
  return h(
    "span",
    { cls: "at-diff at-mono", attr: { title: `${plural(d.add, "word")} added, ${fmtNum(d.del)} removed` } },
    h("span", { cls: "at-diff-add", text: `+${fmtNum(d.add)}` }),
    h("span", { cls: "at-diff-del", text: `−${fmtNum(d.del)}` }),
  );
}
