import { useEffect, useMemo, useState } from 'react';
import { dateKey, minutesOfDay, partOfDay, weekStart } from './dates';
import { summariseWeek, type Clock, type WeekSummary } from './scoring';
import { useStore } from './store';

/** Current time, refreshed every 30s and whenever the app comes back to the foreground. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = window.setInterval(tick, 30_000);
    const vis = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('focus', tick);
    };
  }, []);
  return now;
}

export function useClock(): Clock {
  const now = useNow();
  const today = dateKey(now);
  const minutes = minutesOfDay(now);
  // only re-render dependents when the minute changes
  return useMemo(() => ({ today, minutes }), [today, minutes]);
}

export function useWeekSummary(start?: string): WeekSummary {
  const clock = useClock();
  const habits = useStore((s) => s.habits);
  const logs = useStore((s) => s.logs);
  const weekStartsOn = useStore((s) => s.settings.weekStartsOn);
  const ws = start ?? weekStart(clock.today, weekStartsOn);
  return useMemo(() => summariseWeek(habits, ws, logs, clock), [habits, ws, logs, clock]);
}

/** Tint the paper with the time of day. */
export function useTimeOfDayTint() {
  const now = useNow();
  const tod = partOfDay(minutesOfDay(now));
  useEffect(() => {
    document.documentElement.dataset.tod = tod;
  }, [tod]);
  return tod;
}

export function useReducedMotion(): boolean {
  const [r, setR] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const m = matchMedia('(prefers-reduced-motion: reduce)');
    const f = () => setR(m.matches);
    m.addEventListener?.('change', f);
    return () => m.removeEventListener?.('change', f);
  }, []);
  return r;
}
