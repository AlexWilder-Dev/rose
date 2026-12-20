import { describe, expect, it } from 'vitest';
import { addDays, dateKey } from '../src/lib/dates';
import { DEFAULT_SETTINGS } from '../src/lib/store';
import type { Habit, Logs } from '../src/lib/types';
import { armScore, inQuietHours, learnedTime, pickTemplate, planReminders, type PlanInput } from '../src/reminders/engine';

const habit = (over: Partial<Habit>): Habit => ({
  id: 'h',
  name: 'Habit',
  emoji: '🌱',
  slot: 'morning',
  kind: 'check',
  target: 1,
  step: 1,
  schedule: { type: 'daily' },
  color: 'rose',
  createdAt: '2026-01-01',
  order: 0,
  ...over,
});

const habits = [
  habit({ id: 'm', name: 'Morning daylight', slot: 'morning' }),
  habit({ id: 'a', name: '8,000 steps', slot: 'afternoon', kind: 'count', target: 8000, step: 1000 }),
  habit({ id: 'e', name: 'Journal', slot: 'evening' }),
];

let seq = 0;
const rnd = () => ((seq = (seq * 9301 + 49297) % 233280) / 233280);

function input(now: Date, over: Partial<PlanInput> = {}): PlanInput {
  return {
    habits,
    logs: {},
    settings: { ...DEFAULT_SETTINGS.reminders },
    name: 'Sophie',
    weekStartsOn: 1,
    arms: {},
    lastOpen: now.getTime(),
    now,
    gathered: new Set(),
    random: rnd,
    ...over,
  };
}

describe('reminder plan', () => {
  // Wednesday 16 Dec 2026, 07:00
  const now = new Date(2026, 11, 16, 7, 0);
  const today = dateKey(now);

  it('is empty when reminders are off', () => {
    expect(planReminders(input(now, { settings: { ...DEFAULT_SETTINGS.reminders, style: 'off' } }))).toEqual([]);
  });

  it('nudges each part of the day, but never for what is already done', () => {
    const plan = planReminders(input(now));
    const todays = plan.filter((p) => p.id.endsWith(today));
    expect(todays.map((p) => p.tag)).toEqual(['rose-morning', 'rose-afternoon', 'rose-evening']);
    expect(todays[0].body).toContain('Morning daylight');

    const logs: Logs = { [today]: { m: { v: 1, t: 420 }, a: { v: 8000, t: 420 } } };
    const later = planReminders(input(now, { logs })).filter((p) => p.id.endsWith(today));
    expect(later.map((p) => p.tag)).toEqual(['rose-evening']);
  });

  it('gentle style sends at most one a day', () => {
    const plan = planReminders(input(now, { settings: { ...DEFAULT_SETTINGS.reminders, style: 'gentle' } }));
    const perDay = new Map<string, number>();
    for (const p of plan) perDay.set(new Date(p.at).toDateString(), (perDay.get(new Date(p.at).toDateString()) ?? 0) + 1);
    expect(Math.max(...perDay.values())).toBe(1);
  });

  it('backs off when she has been away, then pauses with one last note', () => {
    const lastOpen = new Date(2026, 11, 13, 9, 0).getTime(); // 3 days ago
    const plan = planReminders(input(now, { lastOpen }));
    const tags = plan.map((p) => `${dateKey(new Date(p.at))}:${p.tag}`);
    // days 3–5 after last open: one comeback note a day; day 6 quiet; day 7 pause; then nothing
    expect(tags).toEqual([`${today}:rose-comeback`, `${addDays(today, 1)}:rose-comeback`, `${addDays(today, 2)}:rose-comeback`, `${addDays(today, 4)}:rose-pause`]);
  });

  it('respects quiet hours', () => {
    const s = { ...DEFAULT_SETTINGS.reminders, quietStart: 22 * 60, quietEnd: 7 * 60 + 30 };
    expect(inQuietHours(23 * 60, s)).toBe(true);
    expect(inQuietHours(6 * 60, s)).toBe(true);
    expect(inQuietHours(12 * 60, s)).toBe(false);
    const early = planReminders(input(now, { settings: { ...s, times: { morning: 7 * 60, afternoon: 13 * 60, evening: 20 * 60 } } }));
    expect(early.some((p) => new Date(p.at).getHours() * 60 + new Date(p.at).getMinutes() < 7 * 60 + 30)).toBe(false);
  });

  it('invites her to gather the week on its last evening, unless already gathered', () => {
    const plan = planReminders(input(now));
    const weekly = plan.find((p) => p.tag === 'rose-weekly');
    expect(weekly && dateKey(new Date(weekly.at))).toBe('2026-12-20');
    expect(weekly?.url).toContain('go=reflect');
    const gathered = planReminders(input(now, { gathered: new Set(['2026-12-14']) }));
    expect(gathered.find((p) => p.tag === 'rose-weekly' && dateKey(new Date(p.at)) === '2026-12-20')).toBeUndefined();
  });
});

describe('learned timing', () => {
  it('uses a recency-weighted median of first completions', () => {
    const logs: Logs = {};
    const today = '2026-12-16';
    const times = [455, 460, 470, 600, 465, 458];
    times.forEach((t, i) => (logs[addDays(today, -(i + 1))] = { m: { v: 1, t } }));
    const t = learnedTime('morning', habits, logs, today)!;
    expect(t).toBeGreaterThanOrEqual(455);
    expect(t).toBeLessThanOrEqual(470);
    expect(learnedTime('evening', habits, logs, today)).toBeNull();
  });
});

describe('recovering bandit', () => {
  it('penalises recently used messages and lets them recover', () => {
    const now = Date.now();
    const fresh = armScore(undefined, now);
    const justUsed = armScore({ sent: 1, opened: 0, lastSent: now }, now);
    const weekAgo = armScore({ sent: 1, opened: 0, lastSent: now - 7 * 86400000 }, now);
    expect(justUsed).toBeLessThan(weekAgo);
    expect(weekAgo).toBeLessThan(fresh);
    const loved = armScore({ sent: 4, opened: 4, lastSent: now - 7 * 86400000 }, now);
    expect(loved).toBeGreaterThan(fresh);
  });

  it('rarely repeats the same message twice in a row', () => {
    const arms: Record<string, { sent: number; opened: number; lastSent?: number }> = {};
    let repeats = 0;
    let prev = '';
    let t = Date.now();
    for (let i = 0; i < 60; i++) {
      const tpl = pickTemplate('morning', arms, t, rnd);
      if (tpl.id === prev) repeats++;
      prev = tpl.id;
      arms[tpl.id] = { sent: (arms[tpl.id]?.sent ?? 0) + 1, opened: arms[tpl.id]?.opened ?? 0, lastSent: t };
      t += 86400000;
    }
    expect(repeats).toBeLessThan(6);
  });
});
