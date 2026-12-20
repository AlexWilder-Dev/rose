import { addDays, dayLong, dayOfWeek, seedForWeek, weekDays } from './dates';
import { SLOT_LABEL } from './library';
import { formatAmount } from './parse';
import { summariseWeek, toSummaries, vitalityFromPace, type Clock, type WeekSummary } from './scoring';
import type { Habit, Logs, Settings, WeekReport } from './types';

export interface Insight {
  icon: string;
  title: string;
  body: string;
}

/** A few kind, specific observations — strengths first, one gentle suggestion at most. */
export function insightsFor(week: WeekSummary, prev: WeekSummary | null): Insight[] {
  const out: Insight[] = [];
  const counted = week.habits.filter((w) => w.expectedTotal > 0);
  if (!counted.length) return out;
  const ratio = (w: { done: number; expectedTotal: number }) => (w.expectedTotal ? w.done / w.expectedTotal : 0);
  const sorted = [...counted].sort((a, b) => ratio(b) - ratio(a));

  const best = sorted[0];
  if (best && ratio(best) >= 0.6) {
    const n = best.days.filter((d) => d === 'done').length;
    out.push({
      icon: best.habit.emoji,
      title: `${best.habit.name} took root`,
      body: best.habit.schedule.type === 'weekly' ? `You met your ${best.habit.schedule.times}× goal this week.` : `Tended ${n} ${n === 1 ? 'time' : 'times'} — your steadiest habit this week.`,
    });
  }

  if (prev) {
    let grown: { name: string; emoji: string; from: number; to: number } | null = null;
    for (const w of counted) {
      const p = prev.habits.find((x) => x.habit.id === w.habit.id && x.expectedTotal > 0);
      if (!p) continue;
      const a = Math.round(p.done);
      const b = Math.round(w.done);
      if (b - a >= 2 && (!grown || b - a > grown.to - grown.from)) grown = { name: w.habit.name, emoji: w.habit.emoji, from: a, to: b };
    }
    if (grown && grown.name !== best?.habit.name) out.push({ icon: '🌱', title: `${grown.name} is growing`, body: `Up from ${grown.from} to ${grown.to} days compared with last week.` });
    if (week.score > prev.score + 4 && week.habits.length) out.push({ icon: '📈', title: `Up ${week.score - prev.score} points on last week`, body: 'Small, steady improvements are exactly how lasting habits form.' });
  }

  // strongest day
  const keys = weekDays(week.start);
  const perDay = keys.map((_, i) => {
    let d = 0;
    let t = 0;
    for (const w of counted) {
      const s = w.days[i];
      if (s === 'rest' || s === 'skipped' || s === 'future') continue;
      t++;
      if (s === 'done') d++;
      else if (s === 'partial') d += 0.5;
    }
    return t ? d / t : -1;
  });
  const bestDay = perDay.indexOf(Math.max(...perDay));
  if (bestDay >= 0 && perDay[bestDay] > 0.5 && out.length < 3) out.push({ icon: '✨', title: `${dayLong(dayOfWeek(keys[bestDay]))} was your bloom day`, body: 'Notice what made it easy, and see if you can borrow that for other days.' });

  // one gentle suggestion
  const weakest = [...counted].reverse().find((w) => ratio(w) < 0.5 && w.expectedTotal >= 2);
  if (weakest) {
    const h = weakest.habit;
    let body: string;
    if (h.kind === 'count' && h.target > h.step) body = `Try a smaller goal for a week — maybe ${formatAmount(smaller(h.target, h.step), h.unit)}. Tiny, repeatable wins build habits faster than big, occasional ones.`;
    else if (!h.cue) body = 'Try anchoring it to something you already do every day, like “after I brush my teeth”. You can add a cue when you edit it.';
    else {
      const slotRatios = (['morning', 'afternoon', 'evening'] as const).map((s) => {
        const ws = counted.filter((w) => w.habit.slot === s);
        return { s, r: ws.length ? ws.reduce((a, w) => a + ratio(w), 0) / ws.length : -1 };
      });
      const bestSlot = slotRatios.sort((a, b) => b.r - a.r)[0];
      body = bestSlot && bestSlot.s !== h.slot && bestSlot.r > 0 ? `You’re most consistent in the ${SLOT_LABEL[bestSlot.s].toLowerCase()}. It might be easier to move it there.` : 'Make it smaller than feels useful. Doing two minutes still counts, and it keeps the habit alive.';
    }
    out.push({ icon: '🌿', title: `A gentle idea for ${h.name}`, body });
  }
  return out.slice(0, 4);
}

function smaller(target: number, step: number) {
  const half = target / 2;
  return Math.max(step, Math.round(half / step) * step);
}

export function buildReport(week: WeekSummary, settings: Settings, clock: Clock, note?: string): WeekReport {
  const end = addDays(week.start, 6);
  return {
    week: week.start,
    score: week.score,
    bloom: week.bloom,
    vitality: vitalityFromPace(week.pace),
    palette: settings.palette,
    seed: seedForWeek(week.start),
    createdAt: Date.now(),
    note,
    habits: toSummaries(week),
    final: clock.today > end,
  };
}

/** Every week from the first habit until last week, newest first. */
export function pastWeeks(habits: Habit[], logs: Logs, currentStart: string, clock: Clock, limit = 26): WeekSummary[] {
  if (!habits.length) return [];
  const first = habits.reduce((m, h) => (h.createdAt < m ? h.createdAt : m), habits[0].createdAt);
  const out: WeekSummary[] = [];
  let ws = addDays(currentStart, -7);
  while (ws >= addDays(first, -6) && out.length < limit) {
    const s = summariseWeek(habits, ws, logs, clock);
    if (s.habits.some((w) => w.expectedTotal > 0)) out.push(s);
    ws = addDays(ws, -7);
  }
  return out;
}
