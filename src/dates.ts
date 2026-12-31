/** Date helpers. All days are local calendar days, written as YYYY-MM-DD. */

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));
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

/** The year in front of a space, or nothing when it is the same year as `ref`. */
function otherYear(d: Date, ref: string): string {
  return ref && d.getFullYear() === parseDay(ref).getFullYear() ? "" : ` ${d.getFullYear()}`;
}

/** "Tuesday 15 December", with the year when it is not the year of `ref`. */
export function longDate(key: string, ref = ""): string {
  const d = parseDay(key);
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${otherYear(d, ref)}`;
}

/** "15 December", with the year when it is not the year of `ref`. */
export function dayMonth(key: string, ref = ""): string {
  const d = parseDay(key);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${otherYear(d, ref)}`;
}

/** "15 Dec", with the year when it is not the year of `ref`. */
export function shortDate(key: string, ref = ""): string {
  const d = parseDay(key);
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}${otherYear(d, ref)}`;
}

/** "7 Dec to 12 Dec". Years are written when the days are not all in the year of `ref`. */
export function dateRange(from: string, to: string, ref: string, write = shortDate): string {
  if (from === to) return write(from, ref);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  // one year for both ends is enough when they share it
  return `${write(from, sameYear ? from : "")} to ${write(to, sameYear ? ref : "")}`;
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
