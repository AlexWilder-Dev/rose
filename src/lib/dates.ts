// Local-calendar date helpers. Dates are stored as 'YYYY-MM-DD' keys in the
// user's local time so a habit ticked at 23:50 belongs to that evening.

export function dateKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: string, n: number): string {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

export function dayOfWeek(key: string): number {
  return parseKey(key).getDay();
}

export function weekStart(key: string, weekStartsOn: 0 | 1): string {
  const dow = dayOfWeek(key);
  const back = (dow - weekStartsOn + 7) % 7;
  return addDays(key, -back);
}

export function weekDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function diffDays(a: string, b: string): number {
  // whole days from a to b (b − a), DST-safe via UTC
  const pa = parseKey(a);
  const pb = parseKey(b);
  const ua = Date.UTC(pa.getFullYear(), pa.getMonth(), pa.getDate());
  const ub = Date.UTC(pb.getFullYear(), pb.getMonth(), pb.getDate());
  return Math.round((ub - ua) / 86400000);
}

export function minutesOfDay(d: Date = new Date()): number {
  return d.getHours() * 60 + d.getMinutes();
}

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const dayLetter = (dow: number) => 'SMTWTFS'[dow];
export const dayShort = (dow: number) => DAY_SHORT[dow];
export const dayLong = (dow: number) => DAY_LONG[dow];

export function longDate(key: string): string {
  const d = parseKey(key);
  return `${DAY_LONG[d.getDay()]}, ${d.getDate()} ${MONTH_LONG[d.getMonth()]}`;
}

export function shortDate(key: string): string {
  const d = parseKey(key);
  return `${d.getDate()} ${MONTH_SHORT[d.getMonth()]}`;
}

export function weekRangeLabel(start: string): string {
  const a = parseKey(start);
  const b = parseKey(addDays(start, 6));
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}–${b.getDate()} ${MONTH_SHORT[b.getMonth()]}`;
  return `${a.getDate()} ${MONTH_SHORT[a.getMonth()]} – ${b.getDate()} ${MONTH_SHORT[b.getMonth()]}`;
}

export function formatClock(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = Math.round(minutes % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function partOfDay(minutes: number): 'morning' | 'afternoon' | 'evening' | 'night' {
  if (minutes < 4 * 60) return 'night';
  if (minutes < 12 * 60) return 'morning';
  if (minutes < 17 * 60) return 'afternoon';
  if (minutes < 22 * 60) return 'evening';
  return 'night';
}

/** A stable seed per week, so each week grows its own slightly different rose. */
export function seedForWeek(week: string): number {
  let h = 2166136261;
  for (const c of week) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return (h % 9973) + 1;
}

/** A time in her phone's own style, e.g. "07:42" or "7:42 am". */
export function timeLabel(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** Epoch ms for a minute of a given day. */
export function atMinute(day: string, minutes: number): number {
  const d = parseKey(day);
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return d.getTime();
}
