import { motion } from 'motion/react';
import { atMinute, timeLabel } from '../lib/dates';
import type { TodayItem } from '../lib/scoring';
import { useStore } from '../lib/store';
import { nudgeTime } from '../reminders/engine';
import { HabitRow } from './HabitRow';

interface Node {
  item: TodayItem;
  /** minute of the day it sits at */
  minute: number | null;
  /** true when the time is when she actually did it */
  actual: boolean;
}

const minuteOf = (ms: number) => {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
};

/**
 * Today as a timeline: what she did, when she did it, and what's coming up
 * (at the time she usually gets to it), with a gentle "now" line.
 */
export function Timeline({ items, day, isToday, minutes }: { items: TodayItem[]; day: string; isToday: boolean; minutes: number }) {
  const habits = useStore((s) => s.habits);
  const logs = useStore((s) => s.logs);
  const reminders = useStore((s) => s.settings.reminders);

  const planned = (slot: TodayItem['habit']['slot']) => (slot === 'anytime' ? null : nudgeTime(slot, { habits, logs, settings: reminders }, day));

  const nodes: Node[] = items.map((it) => {
    const e = it.entry;
    if (it.fraction >= 1 && e?.doneAt) return { item: it, minute: minuteOf(e.doneAt), actual: true };
    return { item: it, minute: planned(it.habit.slot), actual: false };
  });
  const timed = nodes.filter((n) => n.minute !== null).sort((a, b) => a.minute! - b.minute! || Number(b.actual) - Number(a.actual));
  const whenever = nodes.filter((n) => n.minute === null);

  const rows: Array<{ type: 'node'; node: Node; showTime: boolean } | { type: 'now' }> = [];
  let nowPlaced = !isToday;
  let lastLabel = '';
  for (const n of timed) {
    if (!nowPlaced && n.minute! > minutes) {
      rows.push({ type: 'now' });
      nowPlaced = true;
      lastLabel = '';
    }
    const label = `${n.minute}-${n.actual}`;
    rows.push({ type: 'node', node: n, showTime: label !== lastLabel });
    lastLabel = label;
  }
  if (!nowPlaced) rows.push({ type: 'now' });

  return (
    <div className="tl">
      {rows.map((r) =>
        r.type === 'now' ? (
          <motion.div key="now" layout="position" className="tl__now" aria-label={`Now, ${timeLabel(atMinute(day, minutes))}`}>
            <span className="tl__time">{timeLabel(atMinute(day, minutes))}</span>
            <span className="tl__nowdot" />
            <span className="tl__nowline" />
            <span className="tl__nowtag">now</span>
          </motion.div>
        ) : (
          <motion.div key={r.node.item.habit.id} layout="position" className={`tl__node ${r.node.actual ? 'is-actual' : 'is-planned'}`} transition={{ type: 'spring', stiffness: 300, damping: 30 }}>
            <span className="tl__time">{r.showTime ? timeLabel(atMinute(day, r.node.minute!)) : ''}</span>
            <span className={`tl__dot ${r.node.item.fraction >= 1 ? 'is-done' : ''}`} />
            <div className="tl__card">
              <HabitRow item={r.node.item} day={day} />
            </div>
          </motion.div>
        ),
      )}
      {whenever.length > 0 && (
        <>
          <div className="tl__group">
            <span className="tl__time" />
            <span className="tl__dot tl__dot--soft" />
            <span className="tl__grouplabel">Whenever suits you</span>
          </div>
          {whenever.map((n) => (
            <motion.div key={n.item.habit.id} layout="position" className="tl__node is-planned">
              <span className="tl__time" />
              <span className={`tl__dot ${n.item.fraction >= 1 ? 'is-done' : ''}`} />
              <div className="tl__card">
                <HabitRow item={n.item} day={day} />
              </div>
            </motion.div>
          ))}
        </>
      )}
    </div>
  );
}
