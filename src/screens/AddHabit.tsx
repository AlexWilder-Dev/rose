import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { emptyDraft, HabitOptions, scheduleText, withSteps, type HabitDraft } from '../components/HabitForm';
import { stepId } from '../lib/store';
import { IconCheck, IconChevron, IconPlus, SLOT_ICON } from '../components/Icons';
import { Sheet } from '../components/Sheet';
import { haptic } from '../lib/haptics';
import { EVIDENCE_LABEL, isSkincare, LIBRARY, searchLibrary, SLOT_LABEL, type Evidence, type LibraryHabit } from '../lib/library';
import { formatAmount, parseHabit } from '../lib/parse';
import { useStore } from '../lib/store';
import { SLOTS, type Slot } from '../lib/types';
import { useUI } from '../lib/ui';

const EXAMPLES = ['Drink 2 litres of water', 'Read 10 pages before bed', 'Walk 8,000 steps', 'Stretch for 5 minutes', 'Call a friend twice a week', 'No phone in bed'];

export function EvidenceDots({ level }: { level: Evidence }) {
  const n = level === 'strong' ? 3 : level === 'good' ? 2 : 1;
  return (
    <span className="evidence" title={EVIDENCE_LABEL[level]} aria-label={EVIDENCE_LABEL[level]}>
      {[0, 1, 2].map((i) => (
        <i key={i} className={i < n ? 'on' : ''} />
      ))}
    </span>
  );
}

function defaultSlot(): Slot {
  const h = new Date().getHours();
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}

export function AddHabitSheet({ open, mode, prefill, onClose }: { open: boolean; mode?: 'create' | 'ideas'; prefill?: string; onClose: () => void }) {
  const [tab, setTab] = useState<'create' | 'ideas'>(mode ?? 'create');
  const [fromLibrary, setFromLibrary] = useState<LibraryHabit | null>(null);
  useEffect(() => {
    if (open) {
      setTab(mode ?? 'create');
      setFromLibrary(null);
    }
  }, [open, mode]);

  return (
    <Sheet open={open} onClose={onClose} height="full" label="Plant a habit" title={tab === 'create' ? 'Plant a habit' : 'Ideas that work'}>
      <div className="seg add__seg">
        {(['create', 'ideas'] as const).map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {tab === t && <motion.span layoutId="add-tab" className="seg__pill" />}
            {t === 'create' ? 'Create your own' : 'Science-backed ideas'}
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={tab} initial={{ opacity: 0, x: tab === 'create' ? -12 : 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
          {tab === 'create' ? (
            <CreateForm key={fromLibrary?.id ?? 'blank'} prefill={prefill} fromLibrary={fromLibrary} onDone={onClose} />
          ) : (
            <IdeasList
              onCustomise={(l) => {
                setFromLibrary(l);
                setTab('create');
              }}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </Sheet>
  );
}

function draftFromLibrary(l: LibraryHabit): HabitDraft {
  const slots = l.slots ?? [l.slot];
  const steps: HabitDraft['steps'] = {};
  for (const sl of slots) {
    const labels = l.stepsBySlot?.[sl] ?? l.steps;
    if (labels) steps[sl] = labels.map((label) => ({ id: stepId(), label }));
  }
  return { name: l.name, emoji: l.emoji, color: l.color, slots, kind: l.kind, target: l.target, unit: l.unit ?? '', step: l.step, schedule: l.schedule, cue: l.cue ?? '', steps };
}

function CreateForm({ prefill, fromLibrary, onDone }: { prefill?: string; fromLibrary: LibraryHabit | null; onDone: () => void }) {
  const addHabit = useStore((s) => s.addHabit);
  const weekStartsOn = useStore((s) => s.settings.weekStartsOn);
  const habits = useStore((s) => s.habits);
  const showToast = useUI((s) => s.showToast);
  const [draft, setDraft] = useState<HabitDraft>(() => (fromLibrary ? draftFromLibrary(fromLibrary) : { ...emptyDraft(), slots: [defaultSlot()] }));
  const [libraryId, setLibraryId] = useState<string | undefined>(fromLibrary?.id);
  const touched = useRef(new Set<keyof HabitDraft>());
  const [example, setExample] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = window.setInterval(() => setExample((e) => (e + 1) % EXAMPLES.length), 2800);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (prefill && !fromLibrary) onName(prefill);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onName = (name: string) => {
    setLibraryId(undefined);
    const p = parseHabit(name);
    setDraft((d) => {
      const next: HabitDraft = { ...d, name };
      const t = touched.current;
      if (!t.has('emoji')) next.emoji = p.emoji;
      if (!t.has('color')) next.color = p.color;
      if (!t.has('slots') && p.slot) next.slots = [p.slot];
      if (!t.has('schedule') && p.schedule) next.schedule = p.schedule;
      if (!t.has('kind') && !t.has('target')) {
        next.kind = p.kind;
        next.target = p.target;
        next.step = p.step;
        next.unit = p.unit ?? (p.kind === 'count' ? d.unit : '');
        // "skincare" reads best as a checklist of steps
        if (isSkincare(name) && /routine|skin ?care/i.test(name)) next.kind = 'steps';
      }
      if (next.kind === 'steps') next.steps = withSteps(next);
      return next;
    });
  };

  const onChange = (patch: Partial<HabitDraft>, field?: keyof HabitDraft) => {
    if (field) touched.current.add(field);
    setDraft((d) => ({ ...d, ...patch }));
  };

  const suggestions = useMemo(() => {
    if (libraryId || draft.name.trim().length < 3) return [];
    const have = new Set(habits.filter((h) => !h.archivedAt).map((h) => h.libraryId));
    return searchLibrary(draft.name, 3).filter((l) => !have.has(l.id));
  }, [draft.name, libraryId, habits]);

  const useSuggestion = (l: LibraryHabit) => {
    haptic('light');
    touched.current = new Set();
    setDraft(draftFromLibrary(l));
    setLibraryId(l.id);
  };

  const parsedName = draft.name.trim().length > 0 ? parseHabit(draft.name).name : '';
  const stepsOk = draft.kind !== 'steps' || draft.slots.every((sl) => (draft.steps[sl]?.filter((st) => st.label.trim()).length ?? 0) > 0);
  const canSave = parsedName.length > 0 && stepsOk;

  const save = () => {
    if (!canSave) return;
    const name = libraryId ? draft.name.trim() : parsedName;
    // one habit per part of the day she picked, each with its own checklist
    for (const slot of draft.slots) {
      const steps = draft.kind === 'steps' ? (draft.steps[slot] ?? []).filter((st) => st.label.trim()) : undefined;
      addHabit({
        name,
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
        libraryId,
      });
    }
    haptic('success');
    showToast(`${draft.emoji} ${name} is planted`);
    onDone();
  };

  return (
    <div className="create">
      <div className="create__name">
        <input
          ref={inputRef}
          className="create__input display"
          value={draft.name}
          onChange={(e) => onName(e.target.value)}
          placeholder={EXAMPLES[example]}
          aria-label="What would you like to grow?"
          enterKeyHint="done"
          autoCapitalize="sentences"
          maxLength={60}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        <span className="create__emoji" aria-hidden>
          {draft.emoji}
        </span>
      </div>
      <p className="create__summary">
        {canSave ? (
          <>
            {draft.slots.map((sl) => SLOT_LABEL[sl]).join(' & ')} · {scheduleText(draft.schedule)}
            {draft.kind === 'count' && ` · ${formatAmount(draft.target, draft.unit)}`}
            {draft.kind === 'steps' && ` · ${draft.slots.map((sl) => draft.steps[sl]?.length ?? 0).join(' + ')} steps`}
          </>
        ) : (
          'Type it the way you’d say it. I’ll work out the details.'
        )}
      </p>

      <AnimatePresence>
        {suggestions.length > 0 && (
          <motion.div className="suggest" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <span className="field__label">From the science-backed list</span>
            {suggestions.map((l) => (
              <button key={l.id} className="suggest__item" onClick={() => useSuggestion(l)}>
                <span className="suggest__emoji">{l.emoji}</span>
                <span className="suggest__text">
                  <strong>{l.name}</strong>
                  <span>{l.short}</span>
                </span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      <HabitOptions draft={draft} onChange={onChange} weekStartsOn={weekStartsOn} multiSlot />

      <div className="create__foot">
        <button className="btn btn--primary btn--block" disabled={!canSave} onClick={save}>
          Plant habit 🌱
        </button>
      </div>
    </div>
  );
}

function IdeasList({ onCustomise }: { onCustomise: (l: LibraryHabit) => void }) {
  const [filter, setFilter] = useState<Slot | 'all'>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const habits = useStore((s) => s.habits);
  const addFromLibrary = useStore((s) => s.addFromLibrary);
  const archiveHabit = useStore((s) => s.archiveHabit);
  const showToast = useUI((s) => s.showToast);
  const active = new Map(habits.filter((h) => !h.archivedAt && h.libraryId).map((h) => [h.libraryId!, h.id]));
  const list = LIBRARY.filter((l) => filter === 'all' || l.slot === filter);

  const toggle = (l: LibraryHabit) => {
    const existing = active.get(l.id);
    if (existing) {
      archiveHabit(existing);
      haptic('soft');
      return;
    }
    addFromLibrary(l);
    haptic('success');
    showToast(`${l.emoji} ${l.name} is planted`);
  };

  return (
    <div className="ideas">
      <p className="ideas__intro muted">Small habits with real research behind them. The dots show how strong the evidence is. Tap one to read why it works.</p>
      <div className="chips ideas__filter">
        <button className="chip" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
          All
        </button>
        {SLOTS.map((s) => {
          const Icon = SLOT_ICON[s];
          return (
            <button key={s} className="chip" aria-pressed={filter === s} onClick={() => setFilter(s)}>
              <Icon />
              {SLOT_LABEL[s]}
            </button>
          );
        })}
      </div>
      <div className="ideas__list">
        {list.map((l) => {
          const added = active.has(l.id);
          const isOpen = openId === l.id;
          return (
            <motion.div layout="position" key={l.id} className={`idea card ${isOpen ? 'is-open' : ''}`}>
              <div className="idea__row">
                <button className="idea__main" onClick={() => setOpenId(isOpen ? null : l.id)} aria-expanded={isOpen}>
                  <span className="idea__emoji">{l.emoji}</span>
                  <span className="idea__text">
                    <strong>{l.name}</strong>
                    <span>{l.short}</span>
                  </span>
                </button>
                <motion.button className={`idea__add ${added ? 'is-added' : ''}`} whileTap={{ scale: 0.88 }} onClick={() => toggle(l)} aria-label={added ? `Remove ${l.name}` : `Add ${l.name}`} aria-pressed={added}>
                  {added ? <IconCheck /> : <IconPlus />}
                </motion.button>
              </div>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div className="idea__more" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3 }}>
                    <p>{l.why}</p>
                    {l.tip && (
                      <p className="idea__tip">
                        <strong>Make it easy:</strong> {l.tip}
                      </p>
                    )}
                    <p className="idea__src">
                      <EvidenceDots level={l.evidence} /> {EVIDENCE_LABEL[l.evidence]} · {l.source}
                    </p>
                    <button className="link idea__custom" onClick={() => onCustomise(l)}>
                      Customise before adding <IconChevron />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
