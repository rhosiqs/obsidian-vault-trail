import { dateRange, dayKey, fmtNum, minuteOfDay, plural } from "../dates";
import { parentFolder } from "../log";
import { batchSummary, batchTitle, cardTitle, dayStats, deltaParts, isNote, moveNote, recordDiff, sumDiffs, type Unit } from "../model";
import type { ActivityRecord } from "../types";
import { diffEl } from "../ui/diff";
import { h, icon } from "../ui/dom";
import { I } from "../ui/icons";
import { fileRow, rowKeys, tagPills } from "./common";
import type { ViewContext } from "./context";
import { dayHead, noActivity } from "./calendar";
import { spanText } from "./hours";

/** Files of a batch shown at first, and added by each further press. */
export const FIRST_FILES = 5;
const MORE_FILES = 25;

const plus = (n: number): string => (n ? `+${fmtNum(n)}` : "0");

/** One of the eight figures: a name, the value, and what was removed or a remark. */
function figure(name: string, value: string, note: string, added = 0, removed = 0): HTMLElement {
  return h(
    "div",
    {},
    h("span", { cls: "at-help", text: name }),
    h("b", { cls: added > 0 ? "at-add" : "", text: value }),
    h("span", { cls: "at-help" }, removed ? h("span", { cls: "at-del", text: `−${fmtNum(removed)}` }) : null, removed ? " removed" : note),
  );
}

function figures(ctx: ViewContext, units: Unit[]): HTMLElement {
  const { day } = ctx.state;
  const st = dayStats(units);
  const streak = ctx.index.streak(day);
  let streakNote = "This day only";
  if (streak.n > 1) streakNote = dateRange(streak.from, streak.to);
  else if (!streak.n) {
    const last = ctx.index.lastStreakBefore(day);
    streakNote = last ? `Last one: ${plural(last.n, "day")}, ${dateRange(last.from, last.to)}` : "None before it";
  }
  return h(
    "div",
    { cls: "at-card at-figs" },
    figure("Events", fmtNum(st.events), st.batches ? `${fmtNum(st.batches)} of them ${st.batches === 1 ? "a batch" : "batches"}` : "No batches"),
    figure("Files touched", fmtNum(st.files), `${fmtNum(st.filesByHand)} by hand`),
    figure("Words", plus(st.wordsAdded), "None removed", st.wordsAdded, st.wordsRemoved),
    figure("Tasks", `${fmtNum(st.tasksDone)} done`, `${fmtNum(st.tasksAdded)} added`),
    figure("Links", plus(st.linksAdded), "None removed", st.linksAdded, st.linksRemoved),
    figure("Tags", plus(st.tagsAdded), "None removed", st.tagsAdded, st.tagsRemoved),
    figure("Edit sessions", fmtNum(st.sessions), `${ctx.mergeMinutes}-minute merge`),
    figure("Streak", plural(streak.n, "day"), streakNote),
  );
}

function timeText(t: number, end: number): string {
  const from = minuteOfDay(t);
  return spanText({ from, to: dayKey(end) === dayKey(t) ? minuteOfDay(end) : 24 * 60 });
}

/** The folder a file was in, with its tags. */
function whereEls(ctx: ViewContext, r: ActivityRecord): (Node | string)[] {
  const folder = r.path ? parentFolder(r.path) : r.folder;
  return [`${folder || "Vault root"}${r.tags.length ? " " : ""}`, ...tagPills(ctx, r.tags)];
}

/** "1 tag added" and which one. */
function tagsEls(ctx: ViewContext, tags: string[], what: string): (Node | string)[] {
  return tags.length ? [h("p", { cls: "at-help" }, `${plural(tags.length, "tag")} ${what} `, ...tagPills(ctx, tags))] : [];
}

function eventRow(ctx: ViewContext, r: ActivityRecord): HTMLLIElement {
  const kind = r.kind === "created" ? "Created" : r.kind === "edited" ? "Edited" : moveNote(r);
  const facts = r.est ? ["From the file date"] : deltaParts(r.delta && { ...r.delta, tagsAdded: [], tagsRemoved: [] });
  const tags = r.est ? [] : [...tagsEls(ctx, r.delta?.tagsAdded ?? [], "added"), ...tagsEls(ctx, r.delta?.tagsRemoved ?? [], "removed")];
  if (!r.est && (r.saves ?? 1) > 1) facts.unshift(plural(r.saves ?? 1, "save"));
  if (r.linkUpdates) facts.push(`${plural(r.linkUpdates, "link")} updated in other notes`);
  if (r.ext) facts.push("changed outside the editor");
  return fileRow(ctx, "at-event", { title: cardTitle(r.path), path: r.path, t: r.t, deleted: r.kind === "deleted" }, (name) => [
    h("p", { cls: "at-time at-help", text: r.est ? "Not known" : timeText(r.t, r.end ?? r.t) }),
    h("div", { cls: "at-what" }, name, h("p", { cls: "at-help" }, ...whereEls(ctx, r))),
    h("div", { cls: "at-act" }, h("p", { cls: "at-help", text: kind }), facts.length ? h("p", { cls: "at-help", text: facts.join(", ") }) : null, ...tags),
    diffEl(recordDiff(r)),
  ]);
}

function batchRow(ctx: ViewContext, u: Extract<Unit, { type: "batch" }>): HTMLLIElement {
  const shown = ctx.state.openBatches[u.id] ?? 0;
  const n = u.recs.length;
  const show = (k: number): void => ctx.set({ openBatches: { ...ctx.state.openBatches, [u.id]: k } });
  const what = u.recs.every((r) => isNote(r.path)) ? "note" : "file";
  const files = shown
    ? h(
        "ul",
        { cls: "at-files" },
        ...[...u.recs].reverse().slice(0, shown).map((r) =>
          fileRow(ctx, "at-file", { title: cardTitle(r.path), path: r.path, t: r.t, deleted: r.kind === "deleted" }, (name) => {
            const facts = deltaParts(r.delta);
            return [name, h("p", { cls: "at-help" }, ...(moveNote(r) ? [moveNote(r)] : whereEls(ctx, r)), ...facts.map((f) => `, ${f}`)), diffEl(recordDiff(r))];
          }),
        ),
        n > shown ? h("li", {}, h("button", { cls: "at-text-btn", attr: { type: "button" }, text: `Show ${plural(Math.min(MORE_FILES, n - shown), `more ${what}`)}`, on: { click: () => show(shown + MORE_FILES) } })) : null,
      )
    : null;
  return h(
    "li",
    { cls: "at-event is-batch", attr: { "data-batch": u.id } },
    h("p", { cls: "at-time at-help", text: timeText(u.t, u.end) }),
    h("div", { cls: "at-what" }, h("p", { cls: "at-name" }, h("span", { cls: "at-title", text: batchTitle(u) })), h("p", { cls: "at-help", text: batchSummary(u) })),
    h("div", { cls: "at-act" }, h("p", { cls: "at-help", text: "Batch" })),
    diffEl(sumDiffs(u.recs)),
    h(
      "button",
      { cls: "at-text-btn at-unfold", attr: { type: "button", "aria-expanded": String(shown > 0) }, on: { click: () => show(shown ? 0 : FIRST_FILES) } },
      shown ? `Hide ${what}s` : `Show ${plural(n, what)}`,
      icon(I.down, 16),
    ),
    files,
  );
}

/** A day in detail: eight figures and every event, newest first. */
export function renderDayDetail(ctx: ViewContext, main: HTMLElement): void {
  main.appendChild(dayHead(ctx));
  const units = ctx.index.units(ctx.state.day);
  if (!units.length) {
    main.appendChild(noActivity(ctx));
    return;
  }
  const list = h("ul", {}, ...[...units].reverse().map((u) => (u.type === "batch" ? batchRow(ctx, u) : eventRow(ctx, u.rec))));
  main.append(figures(ctx, units), h("div", { cls: "at-card at-events" }, h("header", {}, h("h3", { text: units.length === 1 ? "1 event" : `${fmtNum(units.length)} events, newest first` })), list));
  rowKeys(list, ".at-title.is-link, .at-text-btn");
}
