/**
 * How the week is going.
 *
 * Everything is expressed as gentle fractions, never as failures:
 *  - each habit-day contributes partial credit (1.25 of 2 L is 62%),
 *  - planned rest days are simply not expected,
 *  - "expected so far" only counts parts of today that have already passed,
 *  - each habit counts equally toward the week, however often it's scheduled.
 */
import { addDays, dayOfWeek, diffDays, weekDays } from './dates';
import type { DayEntry, DayState, Habit, Logs, Slot, WeekHabitSummary } from './types';

/** By when (minutes after midnight) a slot is "due" for expected-progress purposes. */
export const SLOT_DUE: Record<Slot, number> = {
  morning: 12 * 60,
  afternoon: 17 * 60 + 30,
  evening: 23 * 60 + 59,
  anytime: 23 * 60 + 59,
};

export function isActiveOn(h: Habit, key: string): boolean {
  if (key < h.createdAt) return false;
  if (h.archivedAt && key >= h.archivedAt) return false;
  return true;
}

/** Whether the habit is offered on this day (weekly habits are offered every day). */
export function isScheduled(h: Habit, key: string): boolean {
  if (!isActiveOn(h, key)) return false;
  if (h.schedule.type === 'days') return h.schedule.days.includes(dayOfWeek(key));
  return true;
}

export function fraction(h: Habit, e: DayEntry | undefined): number {
  if (!e || e.skip) return 0;
  return Math.max(0, Math.min(1, e.v / (h.target || 1)));
}

export function isDone(h: Habit, e: DayEntry | undefined) {
  return fraction(h, e) >= 1;
}

export interface Clock {
  today: string;
  minutes: number;
}

/** 0..1 of a given day that counts as "elapsed" for a habit in `slot`. */
function dueFraction(slot: Slot, key: string, clock: Clock): number {
  if (key < clock.today) return 1;
  if (key > clock.today) return 0;
  return clock.minutes >= SLOT_DUE[slot] ? 1 : 0;
}

export interface HabitWeek {
  habit: Habit;
  done: number;
  expectedTotal: number;
  expectedSoFar: number;
  days: DayState[];
}

export function habitWeek(h: Habit, start: string, logs: Logs, clock: Clock): HabitWeek {
  const keys = weekDays(start);
  const days: DayState[] = [];
  let done = 0;
  let expectedTotal = 0;
  let expectedSoFar = 0;

  if (h.schedule.type === 'weekly') {
    let available = 0;
    let elapsed = 0;
    for (const k of keys) {
      const e = logs[k]?.[h.id];
      if (!isActiveOn(h, k) || e?.skip) {
        days.push(!isActiveOn(h, k) ? 'rest' : 'skipped');
        continue;
      }
      available++;
      elapsed += k < clock.today ? 1 : k === clock.today ? Math.min(1, clock.minutes / (24 * 60)) : 0;
      const f = fraction(h, e);
      done += f;
      days.push(f >= 1 ? 'done' : f > 0 ? 'partial' : k > clock.today ? 'future' : k === clock.today ? 'open' : 'rest');
    }
    const times = h.schedule.times;
    expectedTotal = Math.min(times, available);
    done = Math.min(done, expectedTotal);
    expectedSoFar = available > 0 ? (expectedTotal * elapsed) / available : 0;
    return { habit: h, done, expectedTotal, expectedSoFar, days };
  }

  for (const k of keys) {
    const e = logs[k]?.[h.id];
    if (!isScheduled(h, k)) {
      days.push('rest');
      continue;
    }
    if (e?.skip) {
      days.push('skipped');
      continue;
    }
    const f = fraction(h, e);
    // the day a habit is planted is a free day: it only counts if she does it
    if (k === h.createdAt && f < 1) {
      days.push(f > 0 ? 'partial' : k > clock.today ? 'future' : 'open');
      continue;
    }
    expectedTotal += 1;
    done += f;
    const due = dueFraction(h.slot, k, clock);
    // something already done today counts as "expected" too, so early birds are never behind
    expectedSoFar += Math.max(due, f > 0 && k === clock.today ? 1 : 0);
    if (f >= 1) days.push('done');
    else if (f > 0) days.push('partial');
    else if (k > clock.today) days.push('future');
    else if (k === clock.today) days.push('open');
    else days.push('missed');
  }
  return { habit: h, done, expectedTotal, expectedSoFar, days };
}

export interface WeekSummary {
  start: string;
  habits: HabitWeek[];
  /** 0..1 share of the whole week tended (drives the bloom) */
  bloom: number;
  /** 0..1 how the week is going relative to what's expected by now */
  pace: number;
  /** 0..100 */
  score: number;
  expectedSoFar: number;
  doneSoFar: number;
}

export function summariseWeek(habits: Habit[], start: string, logs: Logs, clock: Clock): WeekSummary {
  const weeks = habits.map((h) => habitWeek(h, start, logs, clock)).filter((w) => w.expectedTotal > 0 || w.days.some((d) => d !== 'rest'));
  const counted = weeks.filter((w) => w.expectedTotal > 0);
  const bloom = counted.length ? counted.reduce((s, w) => s + Math.min(1, w.done / w.expectedTotal), 0) / counted.length : 0;
  const withPace = counted.filter((w) => w.expectedSoFar > 0.001);
  const pace = withPace.length ? withPace.reduce((s, w) => s + Math.min(1, w.done / w.expectedSoFar), 0) / withPace.length : 1;
  return {
    start,
    habits: weeks,
    bloom,
    pace,
    score: Math.round(bloom * 100),
    expectedSoFar: counted.reduce((s, w) => s + w.expectedSoFar, 0),
    doneSoFar: counted.reduce((s, w) => s + w.done, 0),
  };
}

/** Map pace to the rose's vitality. It never drops below “resting”. */
export function vitalityFromPace(pace: number): number {
  return 0.3 + 0.7 * Math.max(0, Math.min(1, pace));
}

export function toSummaries(week: WeekSummary): WeekHabitSummary[] {
  return week.habits.map((w) => ({
    id: w.habit.id,
    name: w.habit.name,
    emoji: w.habit.emoji,
    color: w.habit.color,
    done: Math.round(w.done * 100) / 100,
    expected: w.expectedTotal,
    days: w.days,
  }));
}

// ---------------------------------------------------------------------------
// Today

export interface TodayItem {
  habit: Habit;
  entry?: DayEntry;
  fraction: number;
  /** weekly habits: how many done this week (including today) */
  weeklyDone?: number;
  /** weekly habit whose quota is already met — shown quietly */
  quotaMet?: boolean;
}

export function todayItems(habits: Habit[], key: string, logs: Logs, weekStartsOn: 0 | 1): TodayItem[] {
  const items: TodayItem[] = [];
  for (const h of habits) {
    if (!isScheduled(h, key)) continue;
    const entry = logs[key]?.[h.id];
    const item: TodayItem = { habit: h, entry, fraction: fraction(h, entry) };
    if (h.schedule.type === 'weekly') {
      const dow = dayOfWeek(key);
      const back = (dow - weekStartsOn + 7) % 7;
      let count = 0;
      for (let i = 0; i <= 6; i++) {
        const k = addDays(key, i - back);
        if (isDone(h, logs[k]?.[h.id])) count++;
      }
      item.weeklyDone = count;
      item.quotaMet = count >= h.schedule.times && item.fraction < 1;
    }
    items.push(item);
  }
  return items.sort((a, b) => a.habit.order - b.habit.order);
}

export function dayProgress(habits: Habit[], key: string, logs: Logs): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const h of habits) {
    if (!isScheduled(h, key)) continue;
    const e = logs[key]?.[h.id];
    if (e?.skip) continue;
    if (h.schedule.type === 'weekly') {
      // weekly habits only count on days they're actually done
      if (isDone(h, e)) {
        done++;
        total++;
      }
      continue;
    }
    total++;
    done += fraction(h, e);
  }
  return { done, total };
}

// ---------------------------------------------------------------------------
// Habit strength — a forgiving moving average, not a streak.
// Lally et al. (2010) found habits take ~66 days (median) to become automatic,
// and that missing a single day did not materially affect the process.

const ALPHA = 1 - Math.pow(0.5, 1 / 10); // half-life of ~10 scheduled days

export interface Strength {
  value: number; // 0..1
  label: string;
  journeyDay: number;
  bestRun: number;
  totalDone: number;
}

export function habitStrength(h: Habit, logs: Logs, today: string): Strength {
  let s = 0;
  let bestRun = 0;
  let run = 0;
  let totalDone = 0;
  const startKey = h.createdAt;
  const days = Math.max(0, diffDays(startKey, today));
  if (h.schedule.type === 'weekly') {
    const aw = 1 - Math.pow(0.5, 1 / 3);
    let weekDone = 0;
    let weekAvail = 0;
    for (let i = 0; i <= days; i++) {
      const k = addDays(startKey, i);
      const e = logs[k]?.[h.id];
      if (!e?.skip) weekAvail++;
      if (isDone(h, e)) {
        weekDone++;
        totalDone++;
      }
      const endOfWeek = (i + 1) % 7 === 0;
      if (endOfWeek || (k === today && weekDone > 0)) {
        const quota = Math.min(h.schedule.times, weekAvail);
        const c = quota > 0 ? Math.min(1, weekDone / quota) : 1;
        if (endOfWeek || c >= 1) s = s * (1 - aw) + aw * c;
        if (endOfWeek) {
          run = c >= 1 ? run + 1 : 0;
          bestRun = Math.max(bestRun, run);
          weekDone = 0;
          weekAvail = 0;
        }
      }
    }
  } else {
    for (let i = 0; i <= days; i++) {
      const k = addDays(startKey, i);
      if (!isScheduled(h, k)) continue;
      const e = logs[k]?.[h.id];
      if (e?.skip) continue;
      const f = fraction(h, e);
      if (k === today && f < 1) {
        if (f > 0) s = s * (1 - ALPHA * f) + ALPHA * f * f;
        continue; // today isn't over: never penalise it
      }
      s = s * (1 - ALPHA) + ALPHA * f;
      if (f >= 1) {
        totalDone++;
        run++;
        bestRun = Math.max(bestRun, run);
      } else run = 0;
    }
  }
  return { value: s, label: strengthLabel(s), journeyDay: days + 1, bestRun, totalDone };
}

export function strengthLabel(s: number): string {
  if (s < 0.15) return 'Seedling';
  if (s < 0.4) return 'Taking root';
  if (s < 0.65) return 'Growing';
  if (s < 0.85) return 'Strong roots';
  return 'Second nature';
}

// ---------------------------------------------------------------------------

export function scoreWord(score: number): { word: string; line: string } {
  if (score >= 90) return { word: 'In full bloom', line: 'A beautiful week. Every petal earned.' };
  if (score >= 75) return { word: 'Flourishing', line: 'You showed up for yourself, again and again.' };
  if (score >= 55) return { word: 'Blossoming', line: 'Real, steady growth — this is how habits take root.' };
  if (score >= 35) return { word: 'Budding', line: 'Something is opening. Keep it small and kind.' };
  if (score >= 12) return { word: 'Taking root', line: 'Quiet weeks still count. Roots grow before flowers.' };
  return { word: 'Resting', line: 'Every gardener has fallow weeks. Your rose will wait for you.' };
}

export function paceLine(pace: number, expectedSoFar: number): string {
  if (expectedSoFar < 0.5) return 'A fresh week, ready to grow';
  if (pace >= 0.95) return 'Right on track';
  if (pace >= 0.75) return 'Growing nicely';
  if (pace >= 0.5) return 'A little behind — one small step helps';
  return 'Resting a little — be gentle with yourself';
}
