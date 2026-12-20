import { animate, motion, useMotionValue, useTransform } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { IconChevron, IconShare } from '../components/Icons';
import { RoseCanvas } from '../components/RoseCanvas';
import { addDays, dayLetter, dayOfWeek, seedForWeek, weekDays, weekRangeLabel, weekStart } from '../lib/dates';
import { useClock, useWeekSummary } from '../lib/hooks';
import { buildReport, insightsFor, pastWeeks } from '../lib/report';
import { scoreWord, summariseWeek, vitalityFromPace, type HabitWeek, type WeekSummary } from '../lib/scoring';
import { useStore } from '../lib/store';
import { colorOf } from '../lib/theme';
import { useUI } from '../lib/ui';

export function Reflect() {
  const clock = useClock();
  const settings = useStore((s) => s.settings);
  const habits = useStore((s) => s.habits);
  const logs = useStore((s) => s.logs);
  const reports = useStore((s) => s.reports);
  const saveReport = useStore((s) => s.saveReport);
  const open = useUI((s) => s.open);
  const selected = useUI((s) => s.reflectWeek);
  const setSelected = useUI((s) => s.setReflectWeek);
  const currentStart = weekStart(clock.today, settings.weekStartsOn);
  const start = selected && selected <= currentStart ? selected : currentStart;
  const week = useWeekSummary(start);
  const prev = useMemo(() => summariseWeek(habits, addDays(start, -7), logs, clock), [habits, logs, clock, start]);
  const insights = useMemo(() => insightsFor(week, prev.habits.some((w) => w.expectedTotal > 0) ? prev : null), [week, prev]);
  const isCurrent = start === currentStart;
  const lastDay = addDays(start, 6);
  const endingSoon = isCurrent && (clock.today === lastDay ? clock.minutes > 15 * 60 : false);
  const { word, line } = scoreWord(week.score);
  const report = reports[start];
  const [note, setNote] = useState(report?.note ?? '');
  useEffect(() => setNote(reports[start]?.note ?? ''), [start, reports]);
  const garden = useMemo(() => pastWeeks(habits, logs, currentStart, clock), [habits, logs, currentStart, clock]);
  const hasAny = week.habits.some((w) => w.expectedTotal > 0);

  const gather = () => {
    saveReport(buildReport(week, settings, clock, note || undefined));
    open({ type: 'share', week: start });
  };

  const saveNote = () => {
    if ((report?.note ?? '') === note) return;
    saveReport(buildReport(week, settings, clock, note));
  };

  return (
    <div className="screen reflect">
      <header className="screen__head">
        <span className="eyebrow">{isCurrent ? 'This week' : 'Looking back'}</span>
        <div className="weeknav">
          <button className="icon-btn" aria-label="Previous week" onClick={() => setSelected(addDays(start, -7))}>
            <IconChevron dir="left" />
          </button>
          <button className="icon-btn" aria-label="Next week" disabled={isCurrent} style={{ opacity: isCurrent ? 0.3 : 1 }} onClick={() => setSelected(addDays(start, 7) >= currentStart ? null : addDays(start, 7))}>
            <IconChevron dir="right" />
          </button>
        </div>
      </header>
      <h1 className="screen__title display">{weekRangeLabel(start)}</h1>

      <div className="reflect__hero">
        <RoseCanvas className="reflect__rose" bloom={week.bloom} vitality={vitalityFromPace(week.pace)} palette={report?.palette ?? settings.palette} seed={seedForWeek(start)} backdrop growIn label={`This week's rose, ${word.toLowerCase()}`} />
        <div className="score">
          <CountUp value={week.score} className="score__num display" />
          <div className="score__text">
            <p className="score__word display">{isCurrent && !endingSoon ? `${word}, so far` : word}</p>
            <p className="muted">{hasAny ? line : 'Plant a habit to start this week’s rose.'}</p>
          </div>
        </div>
        {isCurrent && hasAny && (
          <PaceBar done={week.doneSoFar} expectedNow={week.expectedSoFar} total={week.habits.reduce((s, w) => s + w.expectedTotal, 0)} />
        )}
      </div>

      {hasAny && (
        <>
          {(endingSoon || !isCurrent) && (
            <motion.button className="gather card" onClick={gather} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <span className="gather__text">
                <strong>{report ? 'Share this week’s bloom' : 'Your week is ready to gather'}</strong>
                <span>Create a little painted animation of your week</span>
              </span>
              <span className="gather__icon">
                <IconShare />
              </span>
            </motion.button>
          )}

          <h2 className="section-title">How each habit grew</h2>
          <div className="group breakdown">
            {week.habits
              .filter((w) => w.expectedTotal > 0)
              .map((w) => (
                <BreakdownRow key={w.habit.id} w={w} letters={weekDays(start).map((d) => dayLetter(dayOfWeek(d)))} />
              ))}
          </div>

          {insights.length > 0 && (
            <>
              <h2 className="section-title">What we noticed</h2>
              <div className="insights">
                {insights.map((i, n) => (
                  <motion.div key={i.title} className="insight card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + n * 0.08 }}>
                    <span className="insight__icon">{i.icon}</span>
                    <div>
                      <p className="insight__title">{i.title}</p>
                      <p className="muted">{i.body}</p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </>
          )}

          <h2 className="section-title">A note for future you</h2>
          <textarea className="input note" value={note} onChange={(e) => setNote(e.target.value.slice(0, 280))} onBlur={saveNote} placeholder="What helped this week? What would make next week a little easier?" rows={3} />

          {!endingSoon && isCurrent && (
            <button className="btn btn--primary btn--block reflect__cta" onClick={gather}>
              Create my weekly bloom
            </button>
          )}
        </>
      )}

      {garden.length > 0 && <Garden weeks={garden} selected={start} onPick={(w) => setSelected(w)} />}
    </div>
  );
}

function CountUp({ value, className }: { value: number; className?: string }) {
  const mv = useMotionValue(0);
  const rounded = useTransform(mv, (v) => Math.round(v));
  useEffect(() => {
    const c = animate(mv, value, { duration: 1.4, ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [value, mv]);
  return <motion.span className={className}>{rounded}</motion.span>;
}

function PaceBar({ done, expectedNow, total }: { done: number; expectedNow: number; total: number }) {
  const t = Math.max(total, 0.001);
  return (
    <div className="pace">
      <div className="pace__track">
        <motion.span className="pace__fill" initial={{ width: 0 }} animate={{ width: `${Math.min(100, (done / t) * 100)}%` }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }} />
        <span className="pace__mark" style={{ left: `${Math.min(100, (expectedNow / t) * 100)}%` }} />
      </div>
      <p className="pace__legend">
        <span>
          <strong>{Math.floor(done + 0.001)}</strong> of {Math.round(total)} tended
        </span>
        <span className="muted">│ about {Math.round(expectedNow)} expected by now</span>
      </p>
    </div>
  );
}

function BreakdownRow({ w, letters }: { w: HabitWeek; letters: string[] }) {
  const c = colorOf(w.habit.color);
  return (
    <div className="breakdown__row">
      <div className="breakdown__top">
        <span className="breakdown__name">
          <span>{w.habit.emoji}</span>
          <span className="breakdown__label">{w.habit.name}</span>
        </span>
        <span className="breakdown__frac">
          {Math.round(w.done * 10) / 10} of {w.expectedTotal}
        </span>
      </div>
      <div className="breakdown__dots">
        {w.days.map((d, i) => (
          <span key={i} className="breakdown__day">
            <span className={`bdot bdot--${d}`} style={{ ['--hc' as string]: c.base, ['--hc-deep' as string]: c.deep }} />
            <span className="breakdown__letter">{letters[i]}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function Garden({ weeks, selected, onPick }: { weeks: WeekSummary[]; selected: string; onPick: (w: string) => void }) {
  const reports = useStore((s) => s.reports);
  const palette = useStore((s) => s.settings.palette);
  return (
    <>
      <h2 className="section-title">Your garden</h2>
      <p className="muted garden__lead">Every week leaves a rose behind.</p>
      <div className="garden">
        {weeks.map((w) => (
          <button key={w.start} className={`garden__item ${w.start === selected ? 'is-on' : ''}`} onClick={() => onPick(w.start)}>
            <RoseCanvas className="garden__rose" bloom={w.bloom} vitality={vitalityFromPace(w.pace)} palette={reports[w.start]?.palette ?? palette} seed={seedForWeek(w.start)} sway={false} />
            <span className="garden__score display">{w.score}</span>
            <span className="garden__date">{weekRangeLabel(w.start)}</span>
          </button>
        ))}
      </div>
    </>
  );
}
