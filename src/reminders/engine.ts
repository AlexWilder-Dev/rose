/**
 * Reminder planning, after Duolingo's published approach:
 *
 *  1. Timing. Nudge just before the time she usually tends that part of her day.
 *     This is learned from her own check-off times, weighted heavily toward
 *     recent days (Duolingo found "the time you practised yesterday" a strong signal).
 *  2. Content. Many hand-written messages per moment, picked by a "recovering"
 *     softmax bandit: messages that get opened are favoured, but anything used
 *     recently is penalised and slowly recovers, because novelty matters
 *     (Yancey & Settles, KDD 2020, "A Sleeping, Recovering Bandit Algorithm for
 *     Optimizing Recurring Notifications").
 *  3. Restraint. Never nudge for things already done. Respect quiet hours. If she
 *     hasn't opened the app for a few days, drop to one gentle note a day, then
 *     send one last "we'll pause" message and stop until she returns.
 *
 * The whole plan for the next ~8 days is computed here and uploaded to the push
 * worker, which simply delivers each one on time. It's recomputed whenever she
 * ticks something off, so completed things never get a reminder.
 */
import { addDays, dateKey, diffDays, parseKey, weekDays, weekStart } from '../lib/dates';
import { fraction, isScheduled } from '../lib/scoring';
import type { BanditArm, Habit, Logs, PlannedNotification, ReminderSettings, Slot } from '../lib/types';
import { render, TEMPLATES, type Category, type Template } from './templates';

type TimedSlot = Exclude<Slot, 'anytime'>;
const TIMED: TimedSlot[] = ['morning', 'afternoon', 'evening'];

const WINDOW: Record<TimedSlot, [number, number]> = {
  morning: [6 * 60 + 30, 11 * 60 + 30],
  afternoon: [12 * 60, 17 * 60],
  evening: [17 * 60 + 30, 21 * 60 + 45],
};

export interface PlanInput {
  habits: Habit[];
  logs: Logs;
  settings: ReminderSettings;
  name: string;
  weekStartsOn: 0 | 1;
  arms: Record<string, BanditArm>;
  lastOpen: number;
  now: Date;
  /** weeks whose bloom has already been gathered */
  gathered: Set<string>;
  random?: () => number;
}

// ---------------------------------------------------------------------------
// 1. Timing

/**
 * The minute of day she tends this slot, from the first completion per day,
 * with weights halving every ~4 days. Needs a few data points before trusting it.
 */
export function learnedTime(slot: TimedSlot, habits: Habit[], logs: Logs, today: string): number | null {
  const ids = new Set(habits.filter((h) => h.slot === slot).map((h) => h.id));
  if (!ids.size) return null;
  const samples: Array<{ t: number; w: number }> = [];
  for (let i = 1; i <= 21; i++) {
    const day = addDays(today, -i);
    const entries = logs[day];
    if (!entries) continue;
    let first = Infinity;
    for (const [id, e] of Object.entries(entries)) if (ids.has(id) && e.t !== undefined && e.v > 0 && !e.skip) first = Math.min(first, e.t);
    if (!Number.isFinite(first)) continue;
    // ignore late back-filling (e.g. ticking the morning at 22:00)
    const [lo, hi] = WINDOW[slot];
    if (first < lo - 90 || first > hi + 120) continue;
    samples.push({ t: first, w: Math.pow(0.84, i - 1) });
  }
  if (samples.length < 3) return null;
  // weighted median is robust to the odd unusual day
  samples.sort((a, b) => a.t - b.t);
  const total = samples.reduce((s, x) => s + x.w, 0);
  let acc = 0;
  for (const s of samples) {
    acc += s.w;
    if (acc >= total / 2) return s.t;
  }
  return samples[samples.length - 1].t;
}

export function nudgeTime(slot: TimedSlot, input: Pick<PlanInput, 'habits' | 'logs' | 'settings'>, today: string): number {
  const fallback = input.settings.times[slot];
  if (!input.settings.smartTiming) return fallback;
  const learned = learnedTime(slot, input.habits, input.logs, today);
  if (learned === null) return fallback;
  const [lo, hi] = WINDOW[slot];
  // arrive a little before her usual time, so it helps rather than interrupts
  return Math.round(Math.min(hi, Math.max(lo, learned - 15)) / 5) * 5;
}

export function inQuietHours(minute: number, s: ReminderSettings): boolean {
  const { quietStart: a, quietEnd: b } = s;
  if (a === b) return false;
  return a > b ? minute >= a || minute < b : minute >= a && minute < b;
}

// ---------------------------------------------------------------------------
// 2. Content: sleeping, recovering softmax bandit

const PRIOR_OPEN = 1;
const PRIOR_SENT = 3;
const RECOVERY_HOURS = 60;
const PENALTY = 0.18;
const TEMPERATURE = 0.06;

export function armScore(arm: BanditArm | undefined, now: number): number {
  const sent = arm?.sent ?? 0;
  const opened = arm?.opened ?? 0;
  const mean = (opened + PRIOR_OPEN) / (sent + PRIOR_SENT);
  const hours = arm?.lastSent ? (now - arm.lastSent) / 3_600_000 : Infinity;
  const recency = Number.isFinite(hours) ? PENALTY * Math.exp(-hours / RECOVERY_HOURS) : 0;
  return mean - recency;
}

export function pickTemplate(cat: Category, arms: Record<string, BanditArm>, at: number, random: () => number): Template {
  // "sleeping" arms: only templates of this category are eligible right now
  const eligible = TEMPLATES.filter((t) => t.cat === cat);
  const scores = eligible.map((t) => armScore(arms[t.id], at));
  const max = Math.max(...scores);
  const weights = scores.map((s) => Math.exp((s - max) / TEMPERATURE));
  const sum = weights.reduce((a, b) => a + b, 0);
  let r = random() * sum;
  for (let i = 0; i < eligible.length; i++) {
    r -= weights[i];
    if (r <= 0) return eligible[i];
  }
  return eligible[eligible.length - 1];
}

// ---------------------------------------------------------------------------
// 3. The plan

function at(day: string, minute: number): number {
  const d = parseKey(day);
  d.setHours(Math.floor(minute / 60), minute % 60, 0, 0);
  return d.getTime();
}

function pending(habits: Habit[], logs: Logs, day: string, slot: Slot | 'any', isToday: boolean) {
  return habits.filter((h) => {
    if (h.archivedAt && h.archivedAt <= day) return false;
    if (slot !== 'any' && h.slot !== slot) return false;
    if (!isScheduled(h, day)) return false;
    if (h.schedule.type === 'weekly') return false; // weekly habits never nag
    const e = logs[day]?.[h.id];
    if (e?.skip) return false;
    return isToday ? fraction(h, e) < 1 : true;
  });
}

export function planReminders(input: PlanInput): PlannedNotification[] {
  const s = input.settings;
  if (s.style === 'off') return [];
  const random = input.random ?? Math.random;
  const now = input.now.getTime();
  const today = dateKey(input.now);
  const lastOpenDay = dateKey(new Date(input.lastOpen || now));
  const active = input.habits.filter((h) => !h.archivedAt);
  if (!active.length) return [];

  const arms: Record<string, BanditArm> = JSON.parse(JSON.stringify(input.arms ?? {}));
  const plan: PlannedNotification[] = [];
  const times = Object.fromEntries(TIMED.map((slot) => [slot, nudgeTime(slot, input, today)])) as Record<TimedSlot, number>;

  // which slot does she engage with most reliably? (used for single daily nudges)
  const slotWeight = TIMED.map((slot) => ({ slot, n: active.filter((h) => h.slot === slot).length }));
  const primary = (slotWeight.filter((x) => x.n > 0).sort((a, b) => b.n - a.n)[0]?.slot ?? 'evening') as TimedSlot;

  const push = (day: string, minute: number, cat: Category, key: string, habits: Habit[], query = '') => {
    const when = at(day, minute);
    if (when < now + 60_000) return;
    if (inQuietHours(minute, s)) return;
    const t = pickTemplate(cat, arms, when, random);
    arms[t.id] = { sent: (arms[t.id]?.sent ?? 0) + 1, opened: arms[t.id]?.opened ?? 0, lastSent: when };
    const { title, body } = render(t, { name: input.name, habits: habits.map((h) => ({ name: h.name, emoji: h.emoji })) });
    plan.push({ id: `${key}-${day}`, at: when, title, body, tag: `rose-${key}`, url: `./?n=${t.id}${query}`, data: { template: t.id } });
  };

  for (let i = 0; i <= 8; i++) {
    const day = addDays(today, i);
    const isToday = i === 0;
    const inactive = Math.max(0, diffDays(lastOpenDay, day));

    if (inactive >= 8) break;
    if (inactive === 7) {
      push(day, times[primary], 'pause', 'pause', []);
      break;
    }
    if (inactive >= 6) continue; // a quiet day before the last note

    const ws = weekStart(day, input.weekStartsOn);
    const weekEnds = s.weeklyBloom && weekDays(ws)[6] === day && !input.gathered.has(ws);
    const bloomMinute = Math.min(Math.max(times.evening + 45, 18 * 60 + 30), 21 * 60);

    if (inactive >= 2) {
      // she's been away: one warm note a day at her best time (the week's bloom on its last day)
      if (weekEnds) push(day, bloomMinute, 'weekly', 'weekly', [], '&go=reflect');
      else push(day, times[primary], 'comeback', 'comeback', pending(active, input.logs, day, 'any', false).slice(0, 1));
      continue;
    }

    const dayPlan: Array<{ slot: TimedSlot; habits: Habit[] }> = [];
    for (const slot of TIMED) {
      const hs = pending(active, input.logs, day, slot, isToday);
      if (hs.length) dayPlan.push({ slot, habits: hs });
    }
    const anytime = pending(active, input.logs, day, 'anytime', isToday);

    if (s.style === 'gentle') {
      // one nudge a day, at the slot she uses most (or the next one with something left)
      const choice = dayPlan.find((p) => p.slot === primary) ?? dayPlan[0];
      if (choice) push(day, times[choice.slot], choice.slot, choice.slot, [...choice.habits, ...anytime]);
      else if (anytime.length) push(day, times.evening, 'wrapup', 'evening', anytime);
    } else {
      for (const p of dayPlan) push(day, times[p.slot], p.slot, p.slot, p.slot === 'evening' ? [...p.habits, ...anytime] : p.habits);
      // a gentle evening note if the day is light and there's no evening nudge already
      if (!dayPlan.some((p) => p.slot === 'evening')) {
        const leftovers = [...dayPlan.flatMap((p) => p.habits), ...anytime];
        if (leftovers.length) push(day, Math.min(times.evening + 30, WINDOW.evening[1]), 'wrapup', 'evening', leftovers);
      }
    }

    // the end of the week: invite her to gather the bloom
    if (weekEnds) push(day, bloomMinute, 'weekly', 'weekly', [], '&go=reflect');
  }

  return plan.sort((a, b) => a.at - b.at).slice(0, 60);
}

/** Planned reminders whose time has passed were (almost certainly) delivered. */
export function deliveredSince(plan: PlannedNotification[], now: number): Array<{ template: string; at: number }> {
  return plan.filter((p) => p.at <= now).map((p) => ({ template: String((p.data as { template?: string } | undefined)?.template ?? ''), at: p.at })).filter((x) => x.template);
}
