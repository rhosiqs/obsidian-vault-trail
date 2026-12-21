import { dayKey, hm } from "./dates";
import type { ActivityRecord, LogData } from "./types";

export const CSV_COLUMNS = [
  "id", "date", "time", "end_time", "kind", "path", "old_path", "folder", "tags",
  "words_added", "words_removed", "tasks_added", "tasks_done", "links_added", "links_removed",
  "tags_added", "tags_removed", "saves", "words_when_deleted", "estimated", "outside_editor",
] as const;

function cell(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\r\n]/.test(s) || /^[=+\-@\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function recordRow(r: ActivityRecord): (string | number | boolean | null | undefined)[] {
  const d = r.delta;
  return [
    r.id, dayKey(r.t), hm(r.t), r.end ? hm(r.end) : "", r.kind, r.path, r.oldPath ?? "", r.folder, r.tags.join(" "),
    d?.wordsAdded ?? 0, d?.wordsRemoved ?? 0, d?.tasksAdded ?? 0, d?.tasksDone ?? 0, d?.linksAdded ?? 0, d?.linksRemoved ?? 0,
    d?.tagsAdded.join(" ") ?? "", d?.tagsRemoved.join(" ") ?? "", r.saves ?? "", r.lastWords ?? "", !!r.est, !!r.ext,
  ];
}

export function toCSV(records: ActivityRecord[]): string {
  const lines = [CSV_COLUMNS.join(",")];
  for (const r of records) lines.push(recordRow(r).map(cell).join(","));
  return lines.join("\r\n") + "\r\n";
}

export function toJSON(log: LogData, exportedAt: number): string {
  return JSON.stringify(
    {
      format: "activity-timeline-export",
      version: 1,
      exportedAt: new Date(exportedAt).toISOString(),
      trackingStart: new Date(log.trackingStart).toISOString(),
      records: log.records,
    },
    null,
    2,
  );
}
