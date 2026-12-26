import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { HabitOptions, scheduleText, type HabitDraft } from '../components/HabitForm';
import { IconArchive, IconEdit, IconMinus, IconPlus, IconTrash } from '../components/Icons';
import { Sheet } from '../components/Sheet';
import { increment, skipToday, tend, tickStep, toggleDone } from '../lib/actions';
import { addDays, dateKey, dayLetter, dayOfWeek, dayShort, formatClock, shortDate, timeLabel, weekStart } from '../lib/dates';
import { haptic } from '../lib/haptics';
import { EVIDENCE_LABEL, libraryById, SLOT_LABEL } from '../lib/library';
import { formatAmount } from '../lib/parse';
import { fraction, habitStrength, isScheduled } from '../lib/scoring';
import { useStore } from '../lib/store';
import { colorOf } from '../lib/theme';
import type { Habit } from '../lib/types';
import { useUI, type Sheet as SheetState } from '../lib/ui';
import { EvidenceDots } from './AddHabit';

type Props = { sheet: Extract<SheetState, { type: 'habit' } | { type: 'edit' }> | null; onClose: () => void };

export function HabitSheet({ sheet, onClose }: Props) {
  const habit = useStore((s) => (sheet ? s.habits.find((h) => h.id === sheet.id) : undefined));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    setEditing(sheet?.type === 'edit');
  }, [sheet?.id, sheet?.type]);
  const open = !!sheet && !!habit;
  return (
    <Sheet open={open} onClose={onClose} height={editing ? 'full' : 'auto'} title={habit ? (editing ? 'Edit habit' : `${habit.emoji}  ${habit.name}`) : ''}>
      {habit && sheet && (editing ? <EditHabit habit={habit} onDone={() => (sheet.type === 'edit' ? onClose() : setEditing(false))} onDeleted={onClose} /> : <HabitDetail habit={habit} day={sheet.type === 'habit' ? sheet.day : dateKey()} onEdit={() => setEditing(true)} onClose={onClose} />)}
    </Sheet>
  );
}

function HabitDetail({ habit: h, day, onEdit, onClose }: { habit: Habit; day: string; onEdit: () => void; onClose: () => void }) {
  const logs = useStore((s) => s.logs);
  const archiveHabit = useStore((s) => s.archiveHabit);
  const restoreHabit = useStore((s) => s.restoreHabit);
  const showToast = useUI((s) => s.showToast);
  const today = dateKey();
  const entry = logs[day]?.[h.id];
  const f = fraction(h, entry);
  const done = f >= 1;
  const skipped = !!entry?.skip;
  const c = colorOf(h.color);
  const strength = useMemo(() => habitStrength(h, logs, today), [h, logs, today]);
  const lib = libraryById(h.libraryId);
  const scheduledToday = isScheduled(h, day);

  return (
    <div className="hdetail" style={{ ['--hc' as string]: c.base, ['--hc-deep' as string]: c.deep, ['--hc-soft' as string]: c.soft }}>
      <p className="hdetail__sub muted">
        {SLOT_LABEL[h.slot]} · {scheduleText(h.schedule)}
        {h.cue ? ` · after I ${h.cue.replace(/^after i\s+/i, '')}` : ''}
      </p>

      {scheduledToday && !h.archivedAt && (
        <div className="hdetail__act card">
          {h.kind === 'steps' ? (
            <div className="checklist">
              {(h.steps ?? []).map((st, i) => {
                const on = !skipped && (entry?.ticks ?? []).includes(st.id);
                return (
                  <button key={st.id} className={`checklist__row ${on ? 'is-on' : ''}`} onClick={() => tickStep(h, day, st.id)} aria-pressed={on} disabled={skipped}>
                    <span className="checklist__n">{i + 1}</span>
                    <span className="checklist__label">{st.label}</span>
                    <span className="checklist__box" aria-hidden>
                      {on && (
                        <svg viewBox="0 0 16 16">
                          <path d="M3.5 8.4 6.6 11.3 12.5 4.9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </span>
                  </button>
                );
              })}
              {!skipped && (
                <button className="link checklist__all" onClick={() => toggleDone(h, day)}>
                  {done ? 'Untick all' : 'Tick them all'}
                </button>
              )}
            </div>
          ) : h.kind === 'check' ? (
            <button className={`bigcheck ${done ? 'is-done' : ''}`} onClick={() => toggleDone(h, day)} disabled={skipped}>
              <motion.span className="bigcheck__fill" initial={false} animate={{ scaleX: done ? 1 : 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} />
              <span>{done ? 'Done ✓ · tap to undo' : day === today ? 'Mark as done' : 'Mark as done that day'}</span>
            </button>
          ) : (
            <div className="counter">
              <button className="counter__btn" aria-label={`Remove ${formatAmount(h.step, h.unit)}`} onClick={() => increment(h, day, -1)} disabled={skipped}>
                <IconMinus />
              </button>
              <div className="counter__val">
                <span className="display">{formatAmount(entry?.v ?? 0)}</span>
                <span className="muted">of {formatAmount(h.target, h.unit)}</span>
              </div>
              <button className="counter__btn counter__btn--plus" aria-label={`Add ${formatAmount(h.step, h.unit)}`} onClick={() => increment(h, day, 1)} disabled={skipped}>
                <IconPlus />
              </button>
              <div className="counter__bar">
                <motion.span initial={false} animate={{ width: `${Math.min(100, f * 100)}%` }} />
              </div>
              {!done && !skipped && (
                <button className="link counter__fill" onClick={() => tend(h, day, h.target)}>
                  All done — fill to goal
                </button>
              )}
            </div>
          )}
          {done && <DoneTime habit={h} day={day} doneAt={entry?.doneAt} />}
          {!done && !skipped && entry?.at && entry.v > 0 && dateKey(new Date(entry.at)) === day && (
            <p className="donetime muted">Last added at {timeLabel(entry.at)}</p>
          )}
          <button className="restrow" onClick={() => skipToday(h, day)} aria-pressed={skipped}>
            <span className="toggle" role="switch" aria-checked={skipped} />
            <span>
              <strong>Rest {day === today ? 'today' : 'this day'}</strong>
              <span className="muted"> · won’t count against your week</span>
            </span>
          </button>
        </div>
      )}

      <div className="strength card">
        <StrengthRing value={strength.value} />
        <div className="strength__text">
          <p className="display strength__label">{strength.label}</p>
          <p className="muted">
            Day {strength.journeyDay} of roughly 66. That’s how long habits typically take to feel automatic. Missing a day won’t undo it.
          </p>
          <p className="strength__stats">
            <span>
              <strong>{strength.totalDone}</strong> times tended
            </span>
            <span>
              <strong>{strength.bestRun}</strong> best run
            </span>
          </p>
        </div>
      </div>

      <History habit={h} />

      {lib && (
        <div className="why card">
          <p className="field__label">Why it works</p>
          <p>{lib.why}</p>
          {lib.tip && (
            <p className="why__tip">
              <strong>Make it easy:</strong> {lib.tip}
            </p>
          )}
          <p className="why__src muted">
            <EvidenceDots level={lib.evidence} /> {EVIDENCE_LABEL[lib.evidence]} · {lib.source}
          </p>
        </div>
      )}

      <div className="hdetail__actions">
        <button className="btn btn--soft" onClick={onEdit}>
          <IconEdit width={18} /> Edit
        </button>
        {h.archivedAt ? (
          <button
            className="btn btn--soft"
            onClick={() => {
              restoreHabit(h.id);
              haptic('success');
              showToast(`${h.name} is back in your garden`);
            }}
          >
            Bring back
          </button>
        ) : (
          <button
            className="btn btn--soft"
            onClick={() => {
              archiveHabit(h.id);
              haptic('soft');
              onClose();
              showToast(`${h.name} is resting in your archive`, { label: 'Undo', run: () => restoreHabit(h.id) });
            }}
          >
            <IconArchive width={18} /> Archive
          </button>
        )}
      </div>
    </div>
  );
}

function StrengthRing({ value }: { value: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <div className="sring">
      <svg viewBox="0 0 76 76">
        <circle cx="38" cy="38" r={r} fill="none" stroke="var(--line)" strokeWidth="7" />
        <motion.circle cx="38" cy="38" r={r} fill="none" stroke="var(--hc)" strokeWidth="7" strokeLinecap="round" transform="rotate(-90 38 38)" filter="url(#wc-rough)" initial={{ strokeDasharray: `0 ${c}` }} animate={{ strokeDasharray: `${c * value} ${c}` }} transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }} />
      </svg>
      <span>{Math.round(value * 100)}%</span>
    </div>
  );
}

/** Twelve weeks of little painted dots. */
function History({ habit: h }: { habit: Habit }) {
  const logs = useStore((s) => s.logs);
  const weekStartsOn = useStore((s) => s.settings.weekStartsOn);
  const today = dateKey();
  const first = addDays(weekStart(today, weekStartsOn), -7 * 11);
  const weeks = Array.from({ length: 12 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(first, w * 7 + d)));
  return (
    <div className="history card">
      <p className="field__label">Last 12 weeks</p>
      <div className="history__grid">
        <div className="history__days">
          {weeks[0].map((d) => (
            <span key={d}>{dayLetter(dayOfWeek(d))}</span>
          ))}
        </div>
        {weeks.map((wk, i) => (
          <div key={i} className="history__col">
            {wk.map((d) => {
              const e = logs[d]?.[h.id];
              const f = fraction(h, e);
              const sched = isScheduled(h, d) && d <= today;
              const cls = e?.skip ? 'is-skip' : !sched ? 'is-off' : f >= 1 ? 'is-done' : f > 0 ? 'is-part' : 'is-open';
              return <span key={d} className={`hdot ${cls}`} style={f > 0 && f < 1 ? { opacity: 0.35 + f * 0.6 } : undefined} title={d} />;
            })}
          </div>
        ))}
      </div>
      <Recent habit={h} />
    </div>
  );
}

/** The last few times it was done, with the time when Rose knows it. */
function Recent({ habit: h }: { habit: Habit }) {
  const logs = useStore((s) => s.logs);
  const today = dateKey();
  const rows: Array<{ day: string; doneAt?: number }> = [];
  for (let i = 0; i < 60 && rows.length < 6; i++) {
    const d = addDays(today, -i);
    const e = logs[d]?.[h.id];
    if (e && fraction(h, e) >= 1) rows.push({ day: d, doneAt: e.doneAt });
  }
  if (!rows.length) return null;
  const dayName = (d: string) => (d === today ? 'Today' : d === addDays(today, -1) ? 'Yesterday' : `${dayShort(dayOfWeek(d))} ${shortDate(d)}`);
  return (
    <div className="recent">
      <p className="field__label">Recently</p>
      {rows.map((r) => (
        <div key={r.day} className="recent__row">
          <span>{dayName(r.day)}</span>
          <span className="muted">{r.doneAt ? timeLabel(r.doneAt) : '—'}</span>
        </div>
      ))}
    </div>
  );
}

function DoneTime({ habit: h, day, doneAt }: { habit: Habit; day: string; doneAt?: number }) {
  const setDoneTime = useStore((s) => s.setDoneTime);
  const value = doneAt ? formatClock(new Date(doneAt).getHours() * 60 + new Date(doneAt).getMinutes()) : '';
  return (
    <label className="donetime">
      <span>
        <strong>Done at</strong>
        <span className="muted"> · {doneAt ? 'change it if you did it earlier' : 'add the time if you remember'}</span>
      </span>
      <input
        className="input time-input"
        type="time"
        value={value}
        aria-label={`Time ${h.name} was done`}
        onChange={(e) => {
          if (!e.target.value) return;
          const [hh, mm] = e.target.value.split(':').map(Number);
          setDoneTime(day, h.id, hh * 60 + mm);
        }}
      />
    </label>
  );
}

function EditHabit({ habit: h, onDone, onDeleted }: { habit: Habit; onDone: () => void; onDeleted: () => void }) {
  const updateHabit = useStore((s) => s.updateHabit);
  const deleteHabit = useStore((s) => s.deleteHabit);
  const weekStartsOn = useStore((s) => s.settings.weekStartsOn);
  const showToast = useUI((s) => s.showToast);
  const [confirm, setConfirm] = useState(false);
  const [draft, setDraft] = useState<HabitDraft>({ name: h.name, emoji: h.emoji, color: h.color, slots: [h.slot], kind: h.kind, target: h.target, unit: h.unit ?? '', step: h.step, schedule: h.schedule, cue: h.cue ?? '', steps: h.steps ? { [h.slot]: h.steps } : {} });
  const slot = draft.slots[0];
  const steps = draft.kind === 'steps' ? (draft.steps[slot] ?? []).filter((st) => st.label.trim()) : undefined;
  const save = () => {
    if (!draft.name.trim() || (steps && !steps.length)) return;
    updateHabit(h.id, {
      name: draft.name.trim(),
      emoji: draft.emoji,
      color: draft.color,
      slot,
      kind: draft.kind,
      target: draft.kind === 'check' ? 1 : steps ? steps.length : draft.target,
      unit: draft.kind === 'count' ? draft.unit.trim() || undefined : undefined,
      step: draft.kind === 'count' ? Math.min(draft.step, draft.target) : 1,
      steps,
      schedule: draft.schedule,
      cue: draft.cue.trim() || undefined,
    });
    haptic('success');
    showToast('Saved');
    onDone();
  };
  return (
    <div className="create">
      <div className="create__name">
        <input className="create__input display" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} aria-label="Habit name" maxLength={60} />
        <span className="create__emoji" aria-hidden>
          {draft.emoji}
        </span>
      </div>
      <HabitOptions draft={draft} onChange={(p) => setDraft((d) => ({ ...d, ...p }))} weekStartsOn={weekStartsOn} />
      <div className="create__foot">
        <button className="btn btn--primary btn--block" onClick={save} disabled={!draft.name.trim()}>
          Save changes
        </button>
        {!confirm ? (
          <button className="btn btn--ghost btn--block" onClick={() => setConfirm(true)}>
            <IconTrash width={18} /> Delete habit
          </button>
        ) : (
          <div className="confirm">
            <p className="muted">This removes the habit and all its history. Archiving keeps the history instead.</p>
            <div className="confirm__row">
              <button className="btn btn--soft" onClick={() => setConfirm(false)}>
                Keep it
              </button>
              <button
                className="btn btn--danger"
                onClick={() => {
                  deleteHabit(h.id);
                  showToast('Habit deleted');
                  onDeleted();
                }}
              >
                Delete forever
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
