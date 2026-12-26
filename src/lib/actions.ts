import { dateKey } from './dates';
import { haptic } from './haptics';
import { dayProgress, fraction } from './scoring';
import { chime } from './sound';
import { useStore } from './store';
import type { Habit } from './types';
import { useUI } from './ui';

const DAY_DONE_LINES = [
  'Every habit tended today. Beautiful.',
  'All done for today — your rose felt that.',
  'A full day of care. Rest well.',
  'Everything tended. That’s how roses grow.',
];

/** Set a habit's value for a day, with the feedback that makes it feel good. */
export function tend(h: Habit, day: string, value: number, ticks?: string[]) {
  const s = useStore.getState();
  const before = fraction(h, s.logs[day]?.[h.id]);
  const dayBefore = dayProgress(s.habits, day, s.logs);
  s.setValue(day, h.id, value, ticks);
  const after = useStore.getState();
  const now = fraction(h, after.logs[day]?.[h.id]);

  if (before < 1 && now >= 1) {
    haptic('success');
    chime('complete');
    useUI.getState().bumpCelebrate();
    const dp = dayProgress(after.habits, day, after.logs);
    const wasComplete = dayBefore.total > 0 && dayBefore.done >= dayBefore.total - 1e-6;
    if (dp.total > 0 && dp.done >= dp.total - 1e-6 && !wasComplete && day === dateKey()) {
      window.setTimeout(() => {
        chime('bloom');
        useUI.getState().showToast(DAY_DONE_LINES[Math.floor(Math.random() * DAY_DONE_LINES.length)]);
      }, 650);
    }
  } else if (now > before) {
    haptic('light');
    chime('tick');
  } else {
    haptic('soft');
  }
}

export function toggleDone(h: Habit, day: string) {
  const e = useStore.getState().logs[day]?.[h.id];
  const done = fraction(h, e) >= 1;
  if (h.kind === 'steps') {
    const all = (h.steps ?? []).map((st) => st.id);
    tend(h, day, done ? 0 : all.length, done ? [] : all);
    return;
  }
  tend(h, day, done ? 0 : h.target);
}

/** Tick or untick one step of a checklist habit. */
export function tickStep(h: Habit, day: string, stepId: string) {
  const e = useStore.getState().logs[day]?.[h.id];
  const valid = new Set((h.steps ?? []).map((st) => st.id));
  const ticks = (e?.skip ? [] : e?.ticks ?? []).filter((id) => valid.has(id));
  const next = ticks.includes(stepId) ? ticks.filter((id) => id !== stepId) : [...ticks, stepId];
  tend(h, day, next.length, next);
}

export function increment(h: Habit, day: string, dir: 1 | -1 = 1) {
  const e = useStore.getState().logs[day]?.[h.id];
  const v = e?.skip ? 0 : e?.v ?? 0;
  const next = Math.max(0, Math.min(h.target * 5, v + dir * h.step));
  tend(h, day, next);
}

export function skipToday(h: Habit, day: string) {
  const s = useStore.getState();
  const wasSkipped = !!s.logs[day]?.[h.id]?.skip;
  s.toggleSkip(day, h.id);
  haptic('soft');
  if (!wasSkipped) {
    useUI.getState().showToast(`${h.name} is resting today`, {
      label: 'Undo',
      run: () => useStore.getState().toggleSkip(day, h.id),
    });
  }
}
