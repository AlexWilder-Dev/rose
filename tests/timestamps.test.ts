import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atMinute } from '../src/lib/dates';
import { useStore } from '../src/lib/store';

describe('completion timestamps', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 21, 7, 42));
    useStore.getState().resetAll();
  });
  afterEach(() => vi.useRealTimers());

  it('records when a habit is done, keeps it as more is added, and forgets it when undone', () => {
    const s = useStore.getState();
    const id = s.addHabit({ name: 'Water', emoji: '💧', slot: 'anytime', kind: 'count', target: 2, unit: 'L', step: 0.25, schedule: { type: 'daily' }, color: 'sky', createdAt: '2026-12-01' });
    s.setValue('2026-12-21', id, 1);
    let e = useStore.getState().logs['2026-12-21'][id];
    expect(e.doneAt).toBeUndefined();
    expect(e.at).toBe(Date.now());

    s.setValue('2026-12-21', id, 2);
    e = useStore.getState().logs['2026-12-21'][id];
    expect(e.doneAt).toBe(new Date(2026, 11, 21, 7, 42).getTime());
    expect(e.t).toBe(7 * 60 + 42);

    vi.setSystemTime(new Date(2026, 11, 21, 15, 0));
    s.setValue('2026-12-21', id, 2.25);
    expect(useStore.getState().logs['2026-12-21'][id].doneAt).toBe(new Date(2026, 11, 21, 7, 42).getTime());

    s.setValue('2026-12-21', id, 0);
    expect(useStore.getState().logs['2026-12-21'][id]).toBeUndefined();
  });

  it('does not invent a time for days filled in later, but lets her set one', () => {
    const s = useStore.getState();
    const id = s.addHabit({ name: 'Journal', emoji: '✍️', slot: 'evening', kind: 'check', target: 1, step: 1, schedule: { type: 'daily' }, color: 'rose', createdAt: '2026-12-01' });
    s.setValue('2026-12-20', id, 1);
    let e = useStore.getState().logs['2026-12-20'][id];
    expect(e.doneAt).toBeUndefined();
    expect(e.t).toBeUndefined(); // back-filling must not skew learned reminder times

    s.setDoneTime('2026-12-20', id, 21 * 60 + 15);
    e = useStore.getState().logs['2026-12-20'][id];
    expect(e.doneAt).toBe(atMinute('2026-12-20', 21 * 60 + 15));
    expect(e.t).toBe(21 * 60 + 15);
  });
});
