import { AnimatePresence, motion, useAnimationControls } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HabitRow } from '../components/HabitRow';
import { IconChevron, IconGear, SLOT_ICON } from '../components/Icons';
import { WeekStrip } from '../components/Chrome';
import { LilyScene, type LilyPhase, type SceneGeometry } from '../components/LilyScene';
import { RoseCanvas } from '../components/RoseCanvas';
import { Timeline } from '../components/Timeline';
import { haptic } from '../lib/haptics';
import { useReducedMotion } from '../lib/hooks';
import { dayLong, dayOfWeek, longDate, partOfDay, seedForWeek, shortDate } from '../lib/dates';
import { useClock, useWeekSummary } from '../lib/hooks';
import { SLOT_LABEL } from '../lib/library';
import { dayProgress, paceLine, todayItems, vitalityFromPace, type TodayItem } from '../lib/scoring';
import { useStore } from '../lib/store';
import { SLOTS, type Slot } from '../lib/types';
import { useUI } from '../lib/ui';

export function bloomStage(b: number): string {
  if (b < 0.08) return 'A new bud';
  if (b < 0.25) return 'The bud is swelling';
  if (b < 0.45) return 'Petals loosening';
  if (b < 0.7) return 'Opening';
  if (b < 0.9) return 'Nearly in full bloom';
  return 'In full bloom';
}

function greeting(minutes: number, name: string) {
  const n = name ? `, ${name}` : '';
  const pod = partOfDay(minutes);
  if (pod === 'morning') return `Good morning${n}`;
  if (pod === 'afternoon') return `Good afternoon${n}`;
  if (pod === 'evening') return `Good evening${n}`;
  return minutes < 4 * 60 ? `Still up${n}?` : `Good night${n}`;
}

function currentSlot(minutes: number): Slot {
  if (minutes < 12 * 60) return 'morning';
  if (minutes < 17 * 60 + 30) return 'afternoon';
  return 'evening';
}

export function Today() {
  const clock = useClock();
  const settings = useStore((s) => s.settings);
  const habits = useStore((s) => s.habits);
  const logs = useStore((s) => s.logs);
  const viewDayRaw = useUI((s) => s.viewDay);
  const setViewDay = useUI((s) => s.setViewDay);
  const open = useUI((s) => s.open);
  const celebrate = useUI((s) => s.celebrate);
  const lily = useLilyVisit();
  const view = settings.todayView ?? 'list';
  const week = useWeekSummary();
  const viewDay = viewDayRaw && viewDayRaw <= clock.today && viewDayRaw >= week.start ? viewDayRaw : clock.today;
  const isToday = viewDay === clock.today;

  const items = useMemo(() => todayItems(habits, viewDay, logs, settings.weekStartsOn), [habits, viewDay, logs, settings.weekStartsOn]);
  const progress = dayProgress(habits, viewDay, logs);
  const bloom = week.bloom;
  const vitality = vitalityFromPace(week.pace);
  const seed = seedForWeek(week.start);
  const nowSlot = currentSlot(clock.minutes);

  const groups = SLOTS.map((slot) => ({ slot, items: items.filter((i) => i.habit.slot === slot) })).filter((g) => g.items.length);

  // compact header once the rose scrolls away
  const heroRef = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const el = heroRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setCompact(!e.isIntersecting), { rootMargin: '-90px 0px 0px 0px', threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const hasHabits = habits.some((h) => !h.archivedAt);

  return (
    <div className="screen today">
      <AnimatePresence>
        {compact && (
          <motion.div className="mini-head" initial={{ y: -70, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -70, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 34 }}>
            <RoseCanvas className="mini-head__rose" bloom={bloom} vitality={vitality} palette={settings.palette} seed={seed} sway={false} />
            <div className="mini-head__text">
              <span className="display">{isToday ? 'Today' : dayLong(dayOfWeek(viewDay))}</span>
              <span className="muted">
                {Math.floor(progress.done + 0.001)} of {progress.total} tended
              </span>
            </div>
            <MiniRing value={progress.total ? progress.done / progress.total : 0} />
          </motion.div>
        )}
      </AnimatePresence>

      <header className="screen__head">
        <span className="eyebrow">{longDate(clock.today)}</span>
        <button className="icon-btn" aria-label="Settings" onClick={() => open({ type: 'settings' })}>
          <IconGear />
        </button>
      </header>
      <h1 className="screen__title display today__greet">{greeting(clock.minutes, settings.name)}</h1>

      <div className="hero" ref={(el) => { heroRef.current = el; lily.heroRef.current = el; }}>
        <div className="hero__glow" aria-hidden />
        <motion.div ref={lily.tapRef} className="hero__tap" animate={lily.boop} onClick={lily.onTap}>
          <RoseCanvas
            key={lily.regrowKey}
            className="hero__rose"
            bloom={bloom}
            vitality={vitality}
            palette={settings.palette}
            seed={seed}
            wilt={lily.phase === 'wilt' || lily.phase === 'eaten' ? 1 : 0}
            headless={lily.phase === 'eaten'}
            duration={lily.phase === 'wilt' ? 1300 : undefined}
            growIn
            growFrom={lily.regrowKey > 0 ? 0.02 : undefined}
            memoryKey="today"
            onHead={lily.onHead}
            label={`Your rose: ${bloomStage(bloom).toLowerCase()}`}
          />
        </motion.div>
        {lily.phase && <LilyScene getGeometry={lily.geometry} onPhase={lily.setPhase} onDone={lily.done} />}
        <Sparkles trigger={celebrate} />
        <div className="hero__caption">
          <p className="hero__stage display">{bloomStage(bloom)}</p>
          <p className="hero__line">
            {hasHabits ? (
              <>
                <strong>{Math.round(bloom * 100)}%</strong> of your week tended · {paceLine(week.pace, week.expectedSoFar)}
              </>
            ) : (
              'Plant a habit and watch your rose grow through the week'
            )}
          </p>
        </div>
      </div>

      {hasHabits && <WeekStrip today={clock.today} selected={viewDay} onSelect={(d) => setViewDay(d === clock.today ? null : d)} />}

      <AnimatePresence>
        {!isToday && (
          <motion.div className="lookback" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            <div className="lookback__inner">
              <span>
                Looking back at <strong>{dayLong(dayOfWeek(viewDay))} {shortDate(viewDay)}</strong> — fill in anything you forgot.
              </span>
              <button className="link" onClick={() => setViewDay(null)}>
                Today
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!hasHabits ? (
        <EmptyGarden />
      ) : groups.length === 0 ? (
        <div className="rest-day card">
          <p className="display">A rest day 🌿</p>
          <p className="muted">Nothing is scheduled {isToday ? 'today' : 'for this day'}. Your rose is resting too.</p>
        </div>
      ) : (
        <>
          <div className="viewswitch">
            <div className="seg seg--compact" role="tablist" aria-label="View">
              {(['list', 'timeline'] as const).map((v) => (
                <button key={v} role="tab" aria-pressed={view === v} aria-selected={view === v} onClick={() => useStore.getState().updateSettings({ todayView: v })}>
                  {view === v && <motion.span layoutId="view-pill" className="seg__pill" />}
                  {v === 'list' ? 'List' : 'Timeline'}
                </button>
              ))}
            </div>
          </div>
          {view === 'timeline' ? (
            <Timeline items={items} day={viewDay} isToday={isToday} minutes={clock.minutes} />
          ) : (
            <div className="slots">
              {groups.map((g) => (
                <SlotGroup key={g.slot} slot={g.slot} items={g.items} day={viewDay} current={isToday && g.slot === nowSlot} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * A secret: tap the rose five times quickly and Lily — a very good girl — pays a visit.
 * The rose wilts, she eats it and runs off; it grows back. Habits are untouched.
 */
function useLilyVisit() {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<LilyPhase | null>(null);
  const [regrowKey, setRegrowKey] = useState(0);
  const taps = useRef<number[]>([]);
  const head = useRef({ x: 0, y: 0 });
  const tapRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement | null>(null);
  const boop = useAnimationControls();

  const onTap = () => {
    if (phase) return;
    void boop.start({ scale: [1, 0.975, 1.01, 1], transition: { duration: 0.32 } });
    const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < 2200), now];
    if (taps.current.length < 5) {
      haptic('soft');
      return;
    }
    taps.current = [];
    if (reduced) {
      useUI.getState().showToast('Lily says hi 🐾');
      return;
    }
    setPhase('wilt');
  };

  const geometry = (): SceneGeometry | null => {
    const hero = heroRef.current?.getBoundingClientRect();
    const box = tapRef.current?.getBoundingClientRect();
    if (!hero || !box) return null;
    return {
      width: hero.width,
      groundY: box.bottom - hero.top - 6,
      head: { x: box.left - hero.left + head.current.x, y: box.top - hero.top + head.current.y },
    };
  };

  const onPhase = (p: LilyPhase) => {
    if (p === 'regrow') setRegrowKey((k) => k + 1);
    setPhase(p);
  };

  const done = () => {
    setPhase(null);
    useUI.getState().showToast('Lily was here 🐾 Your rose grew back.');
  };

  return { phase, setPhase: onPhase, regrowKey, onTap, boop, tapRef, heroRef, geometry, done, onHead: (p: { x: number; y: number }) => (head.current = p) };
}

function SlotGroup({ slot, items, day, current }: { slot: Slot; items: TodayItem[]; day: string; current: boolean }) {
  const counted = items.filter((i) => !i.entry?.skip && !i.quotaMet);
  const done = counted.filter((i) => i.fraction >= 1).length;
  const allDone = counted.length > 0 && done === counted.length;
  const [expanded, setExpanded] = useState(!allDone);
  const prevAllDone = useRef(allDone);
  useEffect(() => {
    // gently fold a finished part of the day away, after the celebration
    if (allDone && !prevAllDone.current) {
      const t = window.setTimeout(() => setExpanded(false), 1600);
      prevAllDone.current = allDone;
      return () => window.clearTimeout(t);
    }
    if (!allDone) setExpanded(true);
    prevAllDone.current = allDone;
  }, [allDone]);
  const Icon = SLOT_ICON[slot];
  return (
    <section className={`slot ${current ? 'is-now' : ''}`} aria-label={SLOT_LABEL[slot]}>
      <button className="slot__head" onClick={() => setExpanded((e) => !e)} aria-expanded={expanded}>
        <Icon className="slot__icon" />
        <span className="slot__title">{SLOT_LABEL[slot]}</span>
        {current && <span className="slot__now">now</span>}
        <span className="slot__count">{allDone ? 'all tended 🌸' : `${done} of ${counted.length}`}</span>
        <IconChevron dir={expanded ? 'up' : 'down'} className="slot__chev" />
      </button>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            className="slot__items"
            initial={{ height: 0, opacity: 0, overflow: 'hidden' }}
            animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
            exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          >
            {items.map((it) => (
              <HabitRow key={it.habit.id} item={it} day={day} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function EmptyGarden() {
  const open = useUI((s) => s.open);
  return (
    <div className="empty card">
      <p className="display empty__title">Plant your first habit</p>
      <p className="muted">Start with one or two small things. You can always add more as they take root.</p>
      <div className="empty__actions">
        <button className="btn btn--primary" onClick={() => open({ type: 'add', mode: 'create' })}>
          Create my own
        </button>
        <button className="btn btn--soft" onClick={() => open({ type: 'add', mode: 'ideas' })}>
          Browse ideas
        </button>
      </div>
    </div>
  );
}

function MiniRing({ value }: { value: number }) {
  const r = 14;
  const c = 2 * Math.PI * r;
  return (
    <svg className="mini-ring" viewBox="0 0 36 36" aria-hidden>
      <circle cx="18" cy="18" r={r} fill="none" stroke="var(--line-2)" strokeWidth="3" />
      <motion.circle cx="18" cy="18" r={r} fill="none" stroke="var(--rose)" strokeWidth="3" strokeLinecap="round" transform="rotate(-90 18 18)" initial={false} animate={{ strokeDasharray: `${c * value} ${c}` }} filter="url(#wc-rough)" />
    </svg>
  );
}

/** A few drifting motes of light around the rose when something is completed. */
function Sparkles({ trigger }: { trigger: number }) {
  const [sets, setSets] = useState<number[]>([]);
  const first = useRef(trigger);
  useEffect(() => {
    if (trigger === first.current) return;
    setSets((s) => [...s.slice(-2), trigger]);
    const t = window.setTimeout(() => setSets((s) => s.filter((x) => x !== trigger)), 2600);
    return () => window.clearTimeout(t);
  }, [trigger]);
  return (
    <div className="sparkles" aria-hidden>
      {sets.map((id) =>
        Array.from({ length: 9 }, (_, i) => {
          const x = 30 + ((i * 53 + id * 7) % 40);
          const delay = (i % 5) * 0.12;
          const size = 4 + ((i * 7) % 5);
          return (
            <motion.span
              key={`${id}-${i}`}
              className="sparkle"
              style={{ left: `${x}%`, width: size, height: size }}
              initial={{ y: 0, opacity: 0, scale: 0.4 }}
              animate={{ y: [-10, -90 - (i % 4) * 18], opacity: [0, 0.9, 0], scale: [0.4, 1, 0.6], x: [(i % 2 ? 1 : -1) * 4, (i % 2 ? -1 : 1) * 14] }}
              transition={{ duration: 2.1, delay, ease: 'easeOut' }}
            />
          );
        }),
      )}
    </div>
  );
}
