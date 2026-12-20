import { describe, expect, it } from 'vitest';
import { addDays, weekStart } from '../src/lib/dates';
import { parseHabit } from '../src/lib/parse';
import { dayProgress, habitStrength, summariseWeek } from '../src/lib/scoring';
import type { Habit, Logs } from '../src/lib/types';

const base = (over: Partial<Habit>): Habit => ({
  id: 'h',
  name: 'x',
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

describe('dates', () => {
  it('finds Monday-start and Sunday-start weeks', () => {
    // 2026-12-20 is a Sunday
    expect(weekStart('2026-12-20', 1)).toBe('2026-12-14');
    expect(weekStart('2026-12-20', 0)).toBe('2026-12-20');
    expect(weekStart('2026-12-14', 1)).toBe('2026-12-14');
  });
});

describe('scoring', () => {
  const start = '2026-12-14'; // Monday
  it('gives partial credit and ignores planned rest', () => {
    const water = base({ id: 'w', kind: 'count', target: 2, unit: 'L', step: 0.25, slot: 'anytime' });
    const logs: Logs = {};
    for (let i = 0; i < 7; i++) logs[addDays(start, i)] = { w: { v: 1 } }; // half every day
    logs[addDays(start, 6)] = { w: { v: 0, skip: true } };
    const s = summariseWeek([water], start, logs, { today: '2026-12-21', minutes: 600 });
    expect(s.habits[0].expectedTotal).toBe(6);
    expect(s.score).toBe(50);
  });

  it('never counts the rest of today against you', () => {
    const evening = base({ id: 'e', slot: 'evening' });
    const morning = base({ id: 'm', slot: 'morning' });
    const logs: Logs = { [start]: { m: { v: 1 } } };
    const s = summariseWeek([evening, morning], start, logs, { today: start, minutes: 13 * 60 });
    // morning was due and done; evening not yet due → perfectly on pace
    expect(s.pace).toBe(1);
    expect(s.bloom).toBeCloseTo((1 / 7 + 0) / 2, 5);
  });

  it('treats weekly quotas pro-rata and caps them', () => {
    const gym = base({ id: 'g', slot: 'anytime', schedule: { type: 'weekly', times: 2 } });
    const logs: Logs = { [start]: { g: { v: 1 } }, [addDays(start, 1)]: { g: { v: 1 } }, [addDays(start, 2)]: { g: { v: 1 } } };
    const s = summariseWeek([gym], start, logs, { today: '2026-12-22', minutes: 0 });
    expect(s.score).toBe(100);
    expect(dayProgress([gym], addDays(start, 3), logs)).toEqual({ done: 0, total: 0 });
  });

  it('builds strength gently and keeps it after one miss', () => {
    const h = base({ id: 'r', createdAt: '2026-11-01' });
    const logs: Logs = {};
    for (let i = 0; i < 40; i++) if (i !== 30) logs[addDays('2026-11-01', i)] = { r: { v: 1 } };
    const st = habitStrength(h, logs, addDays('2026-11-01', 39));
    expect(st.value).toBeGreaterThan(0.85);
    expect(st.bestRun).toBe(30);
  });
});

describe('parseHabit', () => {
  it('understands water in litres', () => {
    const p = parseHabit('drink 2 litres of water');
    expect(p).toMatchObject({ kind: 'count', target: 2, unit: 'L', step: 0.25, emoji: '💧' });
  });
  it('understands steps with k and weekday schedules', () => {
    const p = parseHabit('Walk 8k steps on weekdays');
    expect(p).toMatchObject({ kind: 'count', target: 8000, unit: 'steps', step: 1000 });
    expect(p.schedule).toEqual({ type: 'days', days: [1, 2, 3, 4, 5] });
    expect(p.name).toBe('Walk 8k steps');
  });
  it('understands weekly frequency and evenings', () => {
    const p = parseHabit('gym 3 times a week');
    expect(p.schedule).toEqual({ type: 'weekly', times: 3 });
    expect(p.kind).toBe('check');
    expect(p.name).toBe('Gym');
    const r = parseHabit('read 10 pages before bed');
    expect(r).toMatchObject({ kind: 'count', target: 10, unit: 'pages', slot: 'evening' });
  });
  it('handles 5 a day and plain habits', () => {
    expect(parseHabit('5 a day')).toMatchObject({ kind: 'count', target: 5, unit: 'portions' });
    expect(parseHabit('journal')).toMatchObject({ kind: 'check', target: 1, emoji: '✍️' });
    expect(parseHabit('500ml water')).toMatchObject({ target: 0.5, unit: 'L' });
  });
});
