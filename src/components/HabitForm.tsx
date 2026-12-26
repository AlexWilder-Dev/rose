import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { dayLetter } from '../lib/dates';
import { defaultSkincareSteps, isSkincare, SLOT_LABEL, skincareSuggestions } from '../lib/library';
import { stepId } from '../lib/store';
import { EMOJI_CHOICES, HABIT_COLORS } from '../lib/theme';
import { SLOTS, type HabitKind, type HabitStep, type Schedule, type Slot } from '../lib/types';
import { IconClose, IconPlus, SLOT_ICON } from './Icons';
import { Swatch } from './Paint';

export interface HabitDraft {
  name: string;
  emoji: string;
  color: string;
  /** one or more parts of the day (creating in several makes one habit per part) */
  slots: Slot[];
  kind: HabitKind;
  target: number;
  unit: string;
  step: number;
  schedule: Schedule;
  cue: string;
  /** checklist steps, per part of the day */
  steps: Partial<Record<Slot, HabitStep[]>>;
}

const toSteps = (labels: string[]): HabitStep[] => labels.map((label) => ({ id: stepId(), label }));

export const emptyDraft = (): HabitDraft => ({
  name: '',
  emoji: '🌱',
  color: 'rose',
  slots: ['morning'],
  kind: 'check',
  target: 1,
  unit: '',
  step: 1,
  schedule: { type: 'daily' },
  cue: '',
  steps: {},
});

/** Fill in checklist steps for any part of the day that has none yet. */
export function withSteps(d: HabitDraft, slots = d.slots): Partial<Record<Slot, HabitStep[]>> {
  const out = { ...d.steps };
  const first = d.slots.map((x) => d.steps[x]).find((x) => x && x.length);
  for (const sl of slots) {
    if (out[sl]?.length) continue;
    out[sl] = isSkincare(d.name) ? toSteps(defaultSkincareSteps(sl)) : first ? first.map((st) => ({ ...st, id: stepId() })) : [];
  }
  return out;
}

type Freq = 'daily' | 'weekdays' | 'days' | 'weekly';

function freqOf(s: Schedule): Freq {
  if (s.type === 'daily') return 'daily';
  if (s.type === 'weekly') return 'weekly';
  const wk = [1, 2, 3, 4, 5];
  if (s.days.length === 5 && wk.every((d) => s.days.includes(d))) return 'weekdays';
  return 'days';
}

export function scheduleText(s: Schedule): string {
  if (s.type === 'daily') return 'Every day';
  if (s.type === 'weekly') return s.times === 1 ? 'Once a week' : `${s.times}× a week`;
  const f = freqOf(s);
  if (f === 'weekdays') return 'Weekdays';
  if (s.days.length === 2 && s.days.includes(0) && s.days.includes(6)) return 'Weekends';
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return [...s.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => names[d]).join(', ');
}

interface Props {
  draft: HabitDraft;
  onChange: (patch: Partial<HabitDraft>, field?: keyof HabitDraft) => void;
  weekStartsOn: 0 | 1;
  /** let her pick more than one part of the day (when creating) */
  multiSlot?: boolean;
}

/** The options under the name. Every choice has a sensible default; nothing is required but the name. */
export function HabitOptions({ draft, onChange, weekStartsOn, multiSlot }: Props) {
  const [showLook, setShowLook] = useState(false);
  // the first tap replaces the time of day we guessed; after that, taps add or remove
  const [slotsChosen, setSlotsChosen] = useState(draft.slots.length > 1);
  const freq = freqOf(draft.schedule);
  const dayOrder = weekStartsOn === 1 ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];

  return (
    <div className="hform">
      <div className="field">
        <span className="field__label">{multiSlot ? 'When · pick more than one to do it twice' : 'When'}</span>
        <div className="chips">
          {SLOTS.map((s) => {
            const Icon = SLOT_ICON[s];
            const on = draft.slots.includes(s);
            return (
              <button
                key={s}
                className="chip"
                aria-pressed={on}
                onClick={() => {
                  let slots: Slot[];
                  if (!multiSlot || (!slotsChosen && !on)) slots = [s];
                  else if (on) slots = draft.slots.length > 1 ? draft.slots.filter((x) => x !== s) : draft.slots;
                  else slots = SLOTS.filter((x) => x === s || draft.slots.includes(x));
                  setSlotsChosen(true);
                  const patch: Partial<HabitDraft> = { slots };
                  if (draft.kind === 'steps') {
                    // moving a single-part checklist keeps its steps
                    if (!multiSlot && draft.steps[draft.slots[0]]?.length && !draft.steps[s]?.length) patch.steps = { [s]: draft.steps[draft.slots[0]] };
                    else patch.steps = withSteps({ ...draft, slots }, slots);
                  }
                  onChange(patch, 'slots');
                }}
              >
                <Icon />
                {SLOT_LABEL[s]}
              </button>
            );
          })}
        </div>
      </div>

      <div className="field">
        <span className="field__label">Goal</span>
        <div className="seg">
          {(['check', 'count', 'steps'] as const).map((k) => (
            <button
              key={k}
              aria-pressed={draft.kind === k}
              onClick={() =>
                onChange(
                  k === 'check'
                    ? { kind: k, target: 1, step: 1 }
                    : k === 'count'
                      ? { kind: k, target: draft.target > 1 ? draft.target : 10, step: draft.step > 1 ? draft.step : 1, unit: draft.unit || 'times' }
                      : { kind: k, step: 1, steps: withSteps(draft) },
                  'kind',
                )
              }
            >
              {draft.kind === k && <motion.span layoutId="kind-pill" className="seg__pill" />}
              {k === 'check' ? 'Just do it' : k === 'count' ? 'A number' : 'Checklist'}
            </button>
          ))}
        </div>
        <AnimatePresence initial={false}>
          {draft.kind === 'steps' && (
            <motion.div className="hform__count" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
              <StepsEditor draft={draft} onChange={onChange} />
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence initial={false}>
          {draft.kind === 'count' && (
            <motion.div className="hform__count" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
              <div className="hform__countrow">
                <label className="mini-field">
                  <span>Target</span>
                  <input className="input" inputMode="decimal" value={String(draft.target)} onChange={(e) => onChange({ target: Math.max(0.01, parseFloat(e.target.value.replace(',', '.')) || 0) }, 'target')} />
                </label>
                <label className="mini-field">
                  <span>Unit</span>
                  <input className="input" value={draft.unit} placeholder="glasses" onChange={(e) => onChange({ unit: e.target.value.slice(0, 16) }, 'unit')} />
                </label>
                <label className="mini-field">
                  <span>Each tap</span>
                  <input className="input" inputMode="decimal" value={String(draft.step)} onChange={(e) => onChange({ step: Math.max(0.01, parseFloat(e.target.value.replace(',', '.')) || 0) }, 'step')} />
                </label>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="field">
        <span className="field__label">How often</span>
        <div className="chips">
          {(
            [
              ['daily', 'Every day'],
              ['weekdays', 'Weekdays'],
              ['days', 'Pick days'],
              ['weekly', 'Times a week'],
            ] as const
          ).map(([f, label]) => (
            <button
              key={f}
              className="chip"
              aria-pressed={freq === f}
              onClick={() => {
                const schedule: Schedule =
                  f === 'daily' ? { type: 'daily' } : f === 'weekdays' ? { type: 'days', days: [1, 2, 3, 4, 5] } : f === 'days' ? { type: 'days', days: draft.schedule.type === 'days' ? draft.schedule.days : [1, 3, 5] } : { type: 'weekly', times: draft.schedule.type === 'weekly' ? draft.schedule.times : 3 };
                onChange({ schedule }, 'schedule');
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <AnimatePresence initial={false}>
          {draft.schedule.type === 'days' && freq === 'days' && (
            <motion.div className="daypick" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
              {dayOrder.map((d) => {
                const days = draft.schedule.type === 'days' ? draft.schedule.days : [];
                const on = days.includes(d);
                return (
                  <button
                    key={d}
                    className="daypick__d"
                    aria-pressed={on}
                    aria-label={['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d]}
                    onClick={() => {
                      const next = on ? days.filter((x) => x !== d) : [...days, d];
                      if (next.length) onChange({ schedule: { type: 'days', days: next.sort() } }, 'schedule');
                    }}
                  >
                    {dayLetter(d)}
                  </button>
                );
              })}
            </motion.div>
          )}
          {draft.schedule.type === 'weekly' && (
            <motion.div className="stepper" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
              <button aria-label="Fewer" onClick={() => draft.schedule.type === 'weekly' && onChange({ schedule: { type: 'weekly', times: Math.max(1, draft.schedule.times - 1) } }, 'schedule')}>
                −
              </button>
              <span>
                <strong>{draft.schedule.times}</strong> {draft.schedule.times === 1 ? 'time' : 'times'} a week, any days
              </span>
              <button aria-label="More" onClick={() => draft.schedule.type === 'weekly' && onChange({ schedule: { type: 'weekly', times: Math.min(6, draft.schedule.times + 1) } }, 'schedule')}>
                +
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="field">
        <span className="field__label">Make it stick · optional</span>
        <div className="cue">
          <span className="cue__lead">After I</span>
          <input className="input cue__input" value={draft.cue} placeholder="pour my morning coffee…" onChange={(e) => onChange({ cue: e.target.value.slice(0, 60) }, 'cue')} />
        </div>
        <p className="hint">Linking a new habit to something you already do is one of the best-evidenced ways to make it stick.</p>
      </div>

      <div className="field">
        <button className="look-toggle" onClick={() => setShowLook((s) => !s)} aria-expanded={showLook}>
          <span className="look-toggle__emoji">{draft.emoji}</span>
          <span className="field__label">Icon &amp; colour</span>
          <span className="look-toggle__sw">
            <Swatch fill={HABIT_COLORS[draft.color].base} deep={HABIT_COLORS[draft.color].deep} size={28} />
          </span>
        </button>
        <AnimatePresence initial={false}>
          {showLook && (
            <motion.div className="look" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
              <div className="swatches">
                {Object.values(HABIT_COLORS).map((c) => (
                  <button key={c.id} aria-label={c.id} aria-pressed={draft.color === c.id} onClick={() => onChange({ color: c.id }, 'color')}>
                    <Swatch fill={c.base} deep={c.deep} selected={draft.color === c.id} />
                  </button>
                ))}
              </div>
              <div className="emojis">
                {EMOJI_CHOICES.map((e) => (
                  <button key={e} className={draft.emoji === e ? 'is-on' : ''} onClick={() => onChange({ emoji: e }, 'emoji')} aria-label={`Icon ${e}`}>
                    {e}
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/** Edit the checklist, per part of the day, with ready-made skincare steps to tap in. */
function StepsEditor({ draft, onChange }: { draft: HabitDraft; onChange: Props['onChange'] }) {
  const [editSlot, setEditSlot] = useState<Slot>(draft.slots[0]);
  const [text, setText] = useState('');
  const slot = draft.slots.includes(editSlot) ? editSlot : draft.slots[0];
  const steps = draft.steps[slot] ?? [];
  const setSteps = (next: HabitStep[]) => onChange({ steps: { ...draft.steps, [slot]: next } }, 'steps');
  const add = (label: string) => {
    const l = label.trim().slice(0, 40);
    if (!l || steps.some((st) => st.label.toLowerCase() === l.toLowerCase())) return;
    setSteps([...steps, { id: stepId(), label: l }]);
  };
  const suggestions = isSkincare(draft.name) || steps.length === 0 ? skincareSuggestions(slot).filter((x) => !steps.some((st) => st.label.toLowerCase() === x.toLowerCase())) : [];
  return (
    <div className="steps-edit">
      {draft.slots.length > 1 && (
        <div className="seg seg--compact steps-edit__slots">
          {draft.slots.map((sl) => (
            <button key={sl} aria-pressed={sl === slot} onClick={() => setEditSlot(sl)}>
              {sl === slot && <motion.span layoutId="steps-slot" className="seg__pill" />}
              {SLOT_LABEL[sl]} steps
            </button>
          ))}
        </div>
      )}
      <ol className="steps-edit__list">
        {steps.map((st, i) => (
          <li key={st.id}>
            <span className="steps-edit__n">{i + 1}</span>
            <input
              className="steps-edit__label"
              value={st.label}
              aria-label={`Step ${i + 1}`}
              onChange={(e) => setSteps(steps.map((x) => (x.id === st.id ? { ...x, label: e.target.value.slice(0, 40) } : x)))}
            />
            <button className="steps-edit__rm" aria-label={`Remove ${st.label}`} onClick={() => setSteps(steps.filter((x) => x.id !== st.id))}>
              <IconClose />
            </button>
          </li>
        ))}
      </ol>
      <div className="steps-edit__add">
        <input
          className="input"
          value={text}
          placeholder="Add a step…"
          enterKeyHint="done"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              add(text);
              setText('');
            }
          }}
        />
        <button
          className="steps-edit__plus"
          aria-label="Add step"
          onClick={() => {
            add(text);
            setText('');
          }}
        >
          <IconPlus />
        </button>
      </div>
      {suggestions.length > 0 && (
        <div className="chips steps-edit__suggest">
          {suggestions.map((x) => (
            <button key={x} className="chip chip--small" onClick={() => add(x)}>
              + {x}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
