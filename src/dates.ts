/** Date helpers. All days are local calendar days, written as YYYY-MM-DD. */

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
/** May is a whole word, so it has no full stop. */
export const MONTHS_ABBR = MONTHS.map((m) => (m.length > 3 ? m.slice(0, 3) + "." : m));
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const WEEKDAYS_SHORT = WEEKDAYS.map((d) => d.slice(0, 3));

const pad = (n: number): string => String(n).padStart(2, "0");

export function dayKey(ms: number | Date): string {
  const d = ms instanceof Date ? ms : new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDay(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function isDayKey(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return dayKey(parseDay(s)) === s;
}

export function addDays(key: string, n: number): string {
  const d = parseDay(key);
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
}

/** Whole calendar days from a to b (b later is positive). DST safe. */
export function daysBetween(a: string, b: string): number {
  const da = parseDay(a);
  const db = parseDay(b);
  return Math.round((Date.UTC(db.getFullYear(), db.getMonth(), db.getDate()) - Date.UTC(da.getFullYear(), da.getMonth(), da.getDate())) / 86400000);
}

export function startOfDay(key: string): number {
  return parseDay(key).getTime();
}

export function endOfDay(key: string): number {
  return startOfDay(addDays(key, 1));
}

export function today(now: number = Date.now()): string {
  return dayKey(now);
}

export function weekday(key: string): number {
  return parseDay(key).getDay();
}

export function monthKey(key: string): string {
  return key.slice(0, 7);
}

export function monthLabel(key: string): string {
  const d = parseDay(key.length === 7 ? key + "-01" : key);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "Dec. 28, 2026" */
export function dateOnly(key: string): string {
  const d = parseDay(key);
  return `${MONTHS_ABBR[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/** "Monday Dec. 28, 2026": how a day is written everywhere in the view. */
export function longDate(key: string): string {
  return `${WEEKDAYS[weekday(key)]} ${dateOnly(key)}`;
}

/** "Dec. 7 to Dec. 12, 2026", with both years when they differ; one day is written in full. */
export function dateRange(from: string, to: string): string {
  if (from === to) return longDate(from);
  const start = dateOnly(from);
  return `${from.slice(0, 4) === to.slice(0, 4) ? start.slice(0, -6) : start} to ${dateOnly(to)}`;
}

/** The Sunday a day's week starts on. */
export function weekStart(key: string): string {
  return addDays(key, -weekday(key));
}

export function isWeekend(key: string): boolean {
  return weekday(key) % 6 === 0;
}

/** The same day `n` months on, or the last day of that month when it is shorter. */
export function addMonths(key: string, n: number): string {
  const d = parseDay(key);
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return dayKey(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last)));
}

/** "09:40" */
export function hm(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Minutes since local midnight. */
export function minuteOfDay(ms: number): number {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
}

export function fmtNum(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export function plural(n: number, one: string, many = one + "s"): string {
  return `${fmtNum(n)} ${n === 1 ? one : many}`;
}
