import { addDays, dateRange, fmtNum, hm, longDate, mediumDate, plural } from "../dates";
import { baseName, parentFolder } from "../log";
import { batchSummary, batchTitle, cardTitle, dayStats, deltaParts, folderLabel, recordDiff, type Unit } from "../model";
import { diffEl } from "../ui/diff";
import type { ActivityRecord } from "../types";
import { h, icon } from "../ui/dom";
import { I } from "../ui/icons";
import type { ViewContext } from "./context";
import { cardKeys } from "./common";
import { neighbourButtons } from "./dayview";

const ACTION: Record<string, string> = { created: "Created", edited: "Edited", deleted: "Deleted", renamed: "Renamed", moved: "Moved" };
const BATCH_ACTION: Record<string, string> = { created: "Batch create", edited: "Batch edit", deleted: "Batch delete", renamed: "Batch rename", moved: "Batch move" };
const BACK_LABEL = { timeline: "Timeline", day: "Day view", heatmap: "Heatmap" } as const;
const FIRST_FILES = 5;
const MORE_FILES = 25;

function tile(label: string, value: string, sub: string): HTMLElement {
  return h("div", { cls: "at-tile" }, h("div", { cls: "at-tile-label", text: label }), h("div", { cls: "at-tile-value at-mono", text: value }), h("div", { cls: "at-tile-sub", text: sub }));
}

function removed(n: number, what = ""): string {
  return n ? `−${fmtNum(n)}${what} removed` : "none removed";
}

function pathLine(r: ActivityRecord): string {
  if ((r.kind === "renamed" || r.kind === "moved") && r.path && r.oldPath) {
    return r.kind === "renamed" ? `${r.oldPath} → ${r.path}` : `${folderLabel(parentFolder(r.oldPath))} → ${folderLabel(parentFolder(r.path))}`;
  }
  if (r.path) return folderLabel(parentFolder(r.path));
  return r.folder ? `${r.folder}/` : "Vault root";
}

function manualRow(ctx: ViewContext, r: ActivityRecord): HTMLElement {
  const time = r.end && r.end - r.t >= 60_000 ? `${hm(r.t)}–${hm(r.end)}` : hm(r.t);
  let action = ACTION[r.kind];
  if (r.kind === "edited" && (r.saves ?? 1) > 1) action += ` · ${fmtNum(r.saves ?? 1)} saves`;
  if (r.ext) action += " · outside the editor";
  const diff = recordDiff(r);
  const chips: string[] = r.est ? [] : deltaParts(r.delta, true, !!diff);
  if (!diff && r.kind === "deleted" && r.lastWords) chips.push(`had ${plural(r.lastWords, "word")}`);
  if (r.linkUpdates) chips.push(`${plural(r.linkUpdates, "link")} updated`);
  const clickable = !!r.path && r.kind !== "deleted";
  const row = h(
    "button",
    {
      cls: ["at-detail-row", r.kind === "deleted" && "is-deleted", r.est && "is-est", !clickable && "is-static"],
      attr: { type: "button", "aria-disabled": clickable ? null : "true", "aria-label": `${time}, ${action}: ${cardTitle(r.path)}` },
    },
    h("span", { cls: "at-detail-time at-mono", text: r.est ? "—" : time }),
    icon(I[r.kind], 14, "at-icon at-detail-icon"),
    h(
      "span",
      { cls: "at-detail-main" },
      h(
        "span",
        { cls: "at-detail-name" },
        h("span", { cls: "at-ell", text: cardTitle(r.path) }),
        r.est ? h("span", { cls: "at-pill is-dashed", text: "Estimated" }) : null,
        r.kind === "deleted" ? h("span", { cls: "at-pill", text: "File deleted" }) : null,
      ),
      h("span", { cls: "at-detail-path at-ell", text: pathLine(r) }),
    ),
    h(
      "span",
      { cls: "at-detail-side" },
      h("span", { cls: "at-detail-action", text: r.est ? (r.kind === "created" ? "Created · from file date" : "Last modified · from file date") : action }),
      chips.length || diff ? h("span", { cls: "at-detail-chips" }, diff ? diffEl(diff) : null, ...chips.map((c) => h("span", { cls: "at-chip is-static", text: c }))) : null,
    ),
  );
  row.addEventListener("click", (ev) => {
    if (clickable && r.path) ctx.openPath(r.path, ev.metaKey || ev.ctrlKey);
  });
  return row;
}

function batchRow(ctx: ViewContext, u: Extract<Unit, { type: "batch" }>): HTMLElement {
  const shown = ctx.state.openBatches[u.id] ?? 0;
  const open = shown > 0;
  const time = u.end - u.t >= 60_000 ? `${hm(u.t)}–${hm(u.end)}` : hm(u.t);
  const n = u.recs.length;
  const toggle = h(
    "button",
    { cls: "at-link at-batch-toggle", attr: { type: "button", "aria-expanded": String(open) } },
    open ? "Hide files" : `Show ${fmtNum(n)} files`,
    icon(open ? I.up : I.down, 12),
  );
  toggle.addEventListener("click", () => {
    const ob = { ...ctx.state.openBatches };
    if (open) delete ob[u.id];
    else ob[u.id] = FIRST_FILES;
    ctx.set({ openBatches: ob });
  });
  const kids = open
    ? h(
        "div",
        { cls: "at-batch-kids", attr: { role: "list" } },
        ...u.recs.slice(0, shown).map((r) => {
          const extra = deltaParts(r.delta);
          const line = (r.kind === "renamed" || r.kind === "moved") ? pathLine(r) : [folderLabel(r.path ? parentFolder(r.path) : r.folder), ...extra].join(" · ");
          const clickable = !!r.path && r.kind !== "deleted";
          const b = h(
            "button",
            { cls: ["at-batch-kid", !clickable && "is-static"], attr: { type: "button", role: "listitem", "aria-disabled": clickable ? null : "true" } },
            icon(I[r.kind], 12, "at-icon"),
            h("span", { cls: "at-ell at-kid-name", text: r.path ? baseName(r.path) : "File name hidden" }),
            h("span", { cls: "at-ell at-faint", text: line }),
          );
          b.addEventListener("click", (ev) => {
            if (clickable && r.path) ctx.openPath(r.path, ev.metaKey || ev.ctrlKey);
          });
          return b;
        }),
        n > shown
          ? h("button", {
              cls: "at-link at-batch-more",
              attr: { type: "button" },
              text: `Show ${fmtNum(Math.min(MORE_FILES, n - shown))} more files`,
              on: { click: () => ctx.set({ openBatches: { ...ctx.state.openBatches, [u.id]: shown + MORE_FILES } }) },
            })
          : null,
      )
    : null;
  return h(
    "div",
    { cls: "at-detail-batch", attr: { "data-batch": u.id } },
    h(
      "div",
      { cls: "at-detail-row is-batch-head" },
      h("span", { cls: "at-detail-time at-mono", text: time }),
      icon(I.batch, 14, "at-icon at-detail-icon"),
      h(
        "span",
        { cls: "at-detail-main" },
        h("span", { cls: "at-detail-name" }, h("span", { cls: "at-ell", text: batchTitle(u) }), h("span", { cls: "at-pill", text: "Batch" })),
        h("span", { cls: "at-detail-path at-ell", text: batchSummary(u) }),
      ),
      h("span", { cls: "at-detail-side" }, h("span", { cls: "at-detail-action", text: u.sync ? "Batch sync" : BATCH_ACTION[u.op] }), toggle),
    ),
    kids,
  );
}

export function renderDayDetail(ctx: ViewContext, root: HTMLElement): HTMLElement {
  const day = ctx.state.day;
  const units = ctx.index.units(day);
  const st = dayStats(units);
  const streak = ctx.index.streak(day);
  const back = ctx.state.back;
  const narrow = ctx.narrow;

  const backBtn = h("button", { cls: "at-btn", attr: { type: "button" }, on: { click: () => ctx.set({ mode: back }) } }, icon(I.back), BACK_LABEL[back]);
  const dayBtn = h("button", { cls: narrow ? "at-icon-btn" : "at-btn", attr: { type: "button", "aria-label": narrow ? "Day view" : null, title: narrow ? "Day view" : null }, on: { click: () => ctx.set({ mode: "day", back: "day" }) } }, icon(I.day), narrow ? null : "Day view");
  const prev = h("button", { cls: "at-icon-btn", attr: { type: "button", "aria-label": "Previous day", title: "Previous day" }, on: { click: () => ctx.set({ day: addDays(day, -1) }) } }, icon(I.left));
  const next = h("button", { cls: "at-icon-btn", attr: { type: "button", "aria-label": "Next day", title: "Next day", disabled: day >= ctx.today } }, icon(I.right));
  next.addEventListener("click", () => ctx.set({ day: addDays(day, 1) }));

  root.appendChild(
    h(
      "div",
      { cls: ["at-toolbar at-detail-head", narrow && "is-narrow"] },
      h("div", { cls: "at-tool-row" }, backBtn, h("span", { cls: "at-grow" }), dayBtn, prev, next),
      h("h1", { cls: "at-detail-title", text: narrow ? mediumDate(day) : longDate(day) }),
    ),
  );

  const scroll = h("div", { cls: "at-scroll at-detail", attr: { tabindex: "-1" } });
  root.appendChild(scroll);

  let streakSub: string;
  if (streak.n) streakSub = streak.n > 1 ? dateRange(streak.from, streak.to) : "this day only";
  else {
    const last = ctx.index.lastStreakBefore(day);
    streakSub = last ? `Last streak: ${plural(last.n, "day")}, ${dateRange(last.from, last.to)}` : "No earlier streak";
  }
  scroll.appendChild(
    h(
      "div",
      { cls: "at-tiles" },
      tile("Events", fmtNum(st.events), st.batches ? `${fmtNum(st.batches)} of them ${st.batches === 1 ? "a batch" : "batches"}` : "no batches"),
      tile("Files touched", fmtNum(st.files), `${fmtNum(st.filesByHand)} by hand`),
      tile("Words", `+${fmtNum(st.wordsAdded)}`, removed(st.wordsRemoved)),
      tile("Tasks", `${fmtNum(st.tasksDone)} done`, `${fmtNum(st.tasksAdded)} added`),
      tile("Links", `+${fmtNum(st.linksAdded)}`, removed(st.linksRemoved)),
      tile("Tags", `+${fmtNum(st.tagsAdded)}`, removed(st.tagsRemoved)),
      tile("Edit sessions", fmtNum(st.sessions), `${ctx.mergeMinutes}-min merge`),
      tile("Streak", plural(streak.n, "day"), streakSub),
    ),
  );

  if (!units.length) {
    scroll.appendChild(
      h(
        "div",
        { cls: "at-panel at-empty" },
        icon(I.calendar, 22, "at-icon at-faint"),
        h("div", { cls: "at-panel-title", text: "No activity on this day" }),
        h("p", { text: "Nothing in this vault was created, edited, deleted, renamed or moved." }),
        neighbourButtons(ctx, day),
      ),
    );
  } else {
    scroll.appendChild(
      h(
        "div",
        { cls: "at-detail-listhead" },
        h("span", { text: `${plural(units.length, "event")}, oldest first` }),
        h("span", { cls: "at-grow" }),
        h("span", { cls: "at-legend-item" }, h("span", { cls: "at-swatch" }), "Manual change"),
        h("span", { cls: "at-legend-item" }, h("span", { cls: "at-swatch is-batch" }), narrow ? "Batch" : "Batch: many files at once, collapsed"),
      ),
    );
    const list = h("div", { cls: "at-detail-list", attr: { role: "list" } });
    for (const u of units) list.appendChild(u.type === "batch" ? batchRow(ctx, u) : manualRow(ctx, u.rec));
    scroll.appendChild(list);
    cardKeys(list, ".at-detail-row:not(.is-batch-head), .at-batch-toggle, .at-batch-kid, .at-batch-more");
  }

  root.addEventListener("keydown", (ev) => {
    const t = ev.target as HTMLElement;
    if (t.tagName === "INPUT" || t.closest(".at-pop")) return;
    if (ev.key === "ArrowLeft") ctx.set({ day: addDays(day, -1) });
    else if (ev.key === "ArrowRight" && day < ctx.today) ctx.set({ day: addDays(day, 1) });
    else if (ev.key === "Escape") ctx.set({ mode: back });
  });
  return scroll;
}
