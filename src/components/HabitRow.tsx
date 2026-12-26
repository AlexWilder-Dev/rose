import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { increment, tickStep, toggleDone } from '../lib/actions';
import { dateKey, timeLabel } from '../lib/dates';
import { formatAmount } from '../lib/parse';
import type { TodayItem } from '../lib/scoring';
import { colorOf } from '../lib/theme';
import { useUI } from '../lib/ui';
import { IconPlus } from './Icons';
import { CheckDab, PetalBurst } from './Paint';

export function HabitRow({ item, day }: { item: TodayItem; day: string }) {
  const { habit: h, entry, fraction } = item;
  const done = fraction >= 1;
  const skipped = !!entry?.skip;
  const c = colorOf(h.color);
  const open = useUI((s) => s.open);
  const [burst, setBurst] = useState(0);
  const wasDone = useRef(done);

  useEffect(() => {
    if (done && !wasDone.current) setBurst(Date.now());
    wasDone.current = done;
  }, [done]);

  const doneTime = done && entry?.doneAt ? timeLabel(entry.doneAt) : null;
  const lastTime = !done && entry?.at && (entry.v ?? 0) > 0 && dateKey(new Date(entry.at)) === day ? timeLabel(entry.at) : null;
  const doneText = doneTime ? `Done at ${doneTime}` : 'Done';

  let meta: string | null = null;
  const steps = h.kind === 'steps' ? h.steps ?? [] : [];
  const ticked = new Set(entry?.skip ? [] : entry?.ticks ?? []);
  if (skipped) meta = 'Resting today';
  else if (h.kind === 'steps') meta = done ? `${doneText} · all ${steps.length} steps` : `${steps.filter((st) => ticked.has(st.id)).length} of ${steps.length} steps${lastTime ? ` · last at ${lastTime}` : ''}`;
  else if (h.kind === 'count') meta = `${formatAmount(entry?.v ?? 0)} of ${formatAmount(h.target, h.unit)}${doneTime ? ` · done at ${doneTime}` : lastTime ? ` · last at ${lastTime}` : ''}`;
  else if (h.schedule.type === 'weekly') meta = `${done ? `${doneText} · ` : ''}${item.weeklyDone ?? 0} of ${h.schedule.times} this week${item.quotaMet ? ' · bonus round' : ''}`;
  else if (done) meta = doneText;
  else if (h.cue) meta = `After I ${h.cue.replace(/^after i\s+/i, '')}`;

  const label = done ? `${h.name}, done. Tap to undo.` : h.kind === 'count' ? `Complete ${h.name}` : `Mark ${h.name} done`;

  return (
    <motion.div
      layout="position"
      className={`habit ${done ? 'is-done' : ''} ${skipped ? 'is-skipped' : ''} ${item.quotaMet ? 'is-quiet' : ''}`}
      style={{ ['--hc' as string]: c.base, ['--hc-soft' as string]: c.soft, ['--hc-deep' as string]: c.deep }}
    >
      <motion.span className="habit__wash" initial={false} animate={{ scaleX: done ? 1 : 0, opacity: done ? 1 : 0 }} transition={{ duration: done ? 0.7 : 0.35, ease: [0.22, 1, 0.36, 1] }} aria-hidden />
      <button className="habit__dab" onClick={() => toggleDone(h, day)} aria-label={label} aria-pressed={done}>
        <CheckDab done={done} progress={fraction} color={h.color} emoji={h.emoji} skipped={skipped} />
        <PetalBurst color={h.color} trigger={burst} />
      </button>
      <button className="habit__body" onClick={() => open({ type: 'habit', id: h.id, day })}>
        <span className="habit__name">{h.name}</span>
        {meta && <span className="habit__meta">{meta}</span>}
        {h.kind === 'count' && !skipped && (
          <span className="habit__bar" aria-hidden>
            <motion.span initial={false} animate={{ width: `${Math.min(100, fraction * 100)}%` }} transition={{ type: 'spring', stiffness: 140, damping: 22 }} />
          </span>
        )}
      </button>
      {steps.length > 0 && !skipped && !done && (
        <div className="habit__steps" role="group" aria-label={`${h.name} steps`}>
          {steps.map((st) => {
            const on = ticked.has(st.id);
            return (
              <motion.button key={st.id} className={`stepchip ${on ? 'is-on' : ''}`} whileTap={{ scale: 0.94 }} aria-pressed={on} onClick={() => tickStep(h, day, st.id)}>
                <span className="stepchip__box" aria-hidden>
                  {on && (
                    <svg viewBox="0 0 16 16">
                      <path d="M3.5 8.4 6.6 11.3 12.5 4.9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </span>
                {st.label}
              </motion.button>
            );
          })}
        </div>
      )}
      {h.kind === 'count' && !skipped && (
        <motion.button className="habit__plus" whileTap={{ scale: 0.9 }} onClick={() => increment(h, day)} aria-label={`Add ${formatAmount(h.step, h.unit)}`}>
          <IconPlus />
          <span>{formatAmount(h.step)}</span>
        </motion.button>
      )}
    </motion.div>
  );
}
