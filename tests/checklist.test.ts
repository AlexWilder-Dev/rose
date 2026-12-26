import { beforeEach, describe, expect, it } from 'vitest';
import { LIBRARY } from '../src/lib/library';
import { fraction, summariseWeek } from '../src/lib/scoring';
import { useStore } from '../src/lib/store';

describe('checklist habits', () => {
  beforeEach(() => useStore.getState().resetAll());

  it('adds the skincare idea twice, morning and evening, each with its own steps', () => {
    const skincare = LIBRARY.find((l) => l.id === 'skincare')!;
    useStore.getState().addFromLibrary(skincare);
    const hs = useStore.getState().habits;
    expect(hs.map((h) => h.slot)).toEqual(['morning', 'evening']);
    expect(hs[0].steps?.map((s) => s.label)).toContain('SPF 30+');
    expect(hs[1].steps?.map((s) => s.label)).toContain('Retinol or treatment');
    expect(hs.every((h) => h.kind === 'steps' && h.target === h.steps!.length)).toBe(true);
  });

  it('counts ticked steps as partial credit toward the day', () => {
    const s = useStore.getState();
    s.addFromLibrary(LIBRARY.find((l) => l.id === 'skincare')!);
    const am = useStore.getState().habits[0];
    const [a, b] = am.steps!.map((x) => x.id);
    const day = am.createdAt;
    s.setValue(day, am.id, 2, [a, b]);
    const e = useStore.getState().logs[day][am.id];
    expect(e.ticks).toEqual([a, b]);
    expect(fraction(am, e)).toBe(0.5);
    s.setValue(day, am.id, 4, am.steps!.map((x) => x.id));
    expect(fraction(am, useStore.getState().logs[day][am.id])).toBe(1);
    expect(useStore.getState().logs[day][am.id].doneAt).toBeTypeOf('number');
    const week = summariseWeek(useStore.getState().habits, day, useStore.getState().logs, { today: day, minutes: 23 * 60 });
    expect(week.habits.find((w) => w.habit.id === am.id)?.days[0]).toBe('done');
  });
});
