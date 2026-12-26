import { AnimatePresence, motion, Reorder, useDragControls } from 'motion/react';
import { useMemo, useState } from 'react';
import { scheduleText } from '../components/HabitForm';
import { IconChevron, IconDrag, IconSparkle, SLOT_ICON } from '../components/Icons';
import { dateKey } from '../lib/dates';
import { SLOT_LABEL } from '../lib/library';
import { formatAmount } from '../lib/parse';
import { habitStrength } from '../lib/scoring';
import { useStore } from '../lib/store';
import { colorOf } from '../lib/theme';
import { SLOTS, type Habit, type Slot } from '../lib/types';
import { useUI } from '../lib/ui';

export function Habits() {
  const habits = useStore((s) => s.habits);
  const open = useUI((s) => s.open);
  const [showArchived, setShowArchived] = useState(false);
  const active = habits.filter((h) => !h.archivedAt).sort((a, b) => a.order - b.order);
  const archived = habits.filter((h) => h.archivedAt);

  return (
    <div className="screen habits">
      <header className="screen__head">
        <span className="eyebrow">Your garden</span>
      </header>
      <h1 className="screen__title display">Habits</h1>
      <p className="muted habits__lead">{active.length ? `${active.length} growing. Hold the handle to reorder, tap one to see how it’s doing.` : 'Nothing planted yet.'}</p>

      <button className="ideas-card card" onClick={() => open({ type: 'add', mode: 'ideas' })}>
        <span className="ideas-card__icon">
          <IconSparkle />
        </span>
        <span className="ideas-card__text">
          <strong>Science-backed ideas</strong>
          <span>Morning light, 8,000 steps, reading before bed…</span>
        </span>
        <IconChevron />
      </button>

      {SLOTS.map((slot) => {
        const list = active.filter((h) => h.slot === slot);
        if (!list.length) return null;
        return <SlotList key={slot} slot={slot} list={list} />;
      })}

      {archived.length > 0 && (
        <div className="archived">
          <button className="section-title archived__toggle" onClick={() => setShowArchived((s) => !s)} aria-expanded={showArchived}>
            Archived · {archived.length} <IconChevron dir={showArchived ? 'up' : 'down'} width={14} />
          </button>
          <AnimatePresence initial={false}>
            {showArchived && (
              <motion.div className="group" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                {archived.map((h) => (
                  <button key={h.id} className="row" onClick={() => open({ type: 'habit', id: h.id, day: dateKey() })}>
                    <span className="hlist__emoji">{h.emoji}</span>
                    <span className="row__main">
                      <span className="row__title">{h.name}</span>
                      <span className="row__sub">Resting since {h.archivedAt}</span>
                    </span>
                    <IconChevron width={16} />
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

function SlotList({ slot, list }: { slot: Slot; list: Habit[] }) {
  const reorder = useStore((s) => s.reorder);
  const habits = useStore((s) => s.habits);
  const Icon = SLOT_ICON[slot];
  const ids = list.map((h) => h.id);
  const onReorder = (next: string[]) => {
    // rewrite this slot's order, keep everything else as it was
    const ordered = SLOTS.flatMap((s) =>
      s === slot
        ? next
        : habits
            .filter((h) => !h.archivedAt && h.slot === s)
            .sort((x, y) => x.order - y.order)
            .map((h) => h.id),
    );
    reorder(ordered);
  };
  return (
    <section className="hlist">
      <h2 className="section-title hlist__title">
        <Icon width={16} /> {SLOT_LABEL[slot]}
      </h2>
      <Reorder.Group axis="y" values={ids} onReorder={onReorder} className="group hlist__group" as="div">
        {list.map((h) => (
          <HabitListItem key={h.id} habit={h} />
        ))}
      </Reorder.Group>
    </section>
  );
}

function HabitListItem({ habit: h }: { habit: Habit }) {
  const controls = useDragControls();
  const open = useUI((s) => s.open);
  const logs = useStore((s) => s.logs);
  const strength = useMemo(() => habitStrength(h, logs, dateKey()), [h, logs]);
  const c = colorOf(h.color);
  return (
    <Reorder.Item value={h.id} as="div" className="hlist__item" dragListener={false} dragControls={controls} whileDrag={{ scale: 1.02, boxShadow: 'var(--shadow-lift)', zIndex: 2 }}>
      <button className="row" onClick={() => open({ type: 'habit', id: h.id, day: dateKey() })}>
        <span className="hlist__emoji" style={{ background: c.soft }}>
          {h.emoji}
        </span>
        <span className="row__main">
          <span className="row__title">{h.name}</span>
          <span className="row__sub">
            {scheduleText(h.schedule)}
            {h.kind === 'count' ? ` · ${formatAmount(h.target, h.unit)}` : h.kind === 'steps' ? ` · ${h.steps?.length ?? 0} steps` : ''} · {strength.label.toLowerCase()}
          </span>
          <span className="hlist__strength" aria-label={`Strength ${Math.round(strength.value * 100)}%`}>
            <span style={{ width: `${Math.max(4, strength.value * 100)}%`, background: c.base }} />
          </span>
        </span>
      </button>
      <span className="hlist__handle" onPointerDown={(e) => controls.start(e)} aria-label="Drag to reorder" role="button">
        <IconDrag />
      </span>
    </Reorder.Item>
  );
}
