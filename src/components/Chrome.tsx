import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { dayLetter, dayOfWeek, weekDays, weekStart } from '../lib/dates';
import { haptic } from '../lib/haptics';
import { dayProgress } from '../lib/scoring';
import { useStore } from '../lib/store';
import { useUI, type Tab } from '../lib/ui';
import { IconBloom, IconHome, IconLeaves, IconPlus } from './Icons';

export function PaperBackground() {
  return (
    <div className="paper" aria-hidden>
      <div className="paper__wash paper__wash--a" />
      <div className="paper__wash paper__wash--b" />
      <div className="paper__wash paper__wash--c" />
      <div className="paper__grain" />
    </div>
  );
}

const TABS: Array<{ id: Tab; label: string; Icon: typeof IconHome }> = [
  { id: 'today', label: 'Today', Icon: IconHome },
  { id: 'habits', label: 'Habits', Icon: IconLeaves },
  { id: 'reflect', label: 'Reflect', Icon: IconBloom },
];

export function TabBar() {
  const tab = useUI((s) => s.tab);
  const setTab = useUI((s) => s.setTab);
  const open = useUI((s) => s.open);
  return (
    <nav className="tabbar" aria-label="Main">
      <div className="tabbar__row">
        <div className="tabbar__inner">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              className="tabbar__btn"
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => {
                if (tab !== id) haptic('soft');
                setTab(id);
                window.scrollTo({ top: 0, behavior: tab === id ? 'smooth' : 'instant' });
              }}
            >
              {tab === id && <motion.span layoutId="tab-dab" className="tabbar__dab" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              <Icon />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <motion.button
          className="fab"
          aria-label="Add a habit"
          whileTap={{ scale: 0.9 }}
          onClick={() => {
            haptic('light');
            open({ type: 'add' });
          }}
        >
          <IconPlus />
        </motion.button>
      </div>
    </nav>
  );
}

export function ToastHost() {
  const toast = useUI((s) => s.toast);
  const hide = useUI((s) => s.hideToast);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(hide, toast.action ? 5200 : 3400);
    return () => window.clearTimeout(t);
  }, [toast, hide]);
  return (
    <div className="toast-host" aria-live="polite">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            className="toast"
            initial={{ y: 30, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 20, opacity: 0, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          >
            <span>{toast.text}</span>
            {toast.action && (
              <button
                className="toast__action"
                onClick={() => {
                  toast.action?.run();
                  hide();
                }}
              >
                {toast.action.label}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Seven days of the current week; tap one to look back (or tick off something you forgot). */
export function WeekStrip({ today, selected, onSelect }: { today: string; selected: string; onSelect: (d: string) => void }) {
  const weekStartsOn = useStore((s) => s.settings.weekStartsOn);
  const habits = useStore((s) => s.habits);
  const logs = useStore((s) => s.logs);
  const days = weekDays(weekStart(today, weekStartsOn));
  return (
    <div className="week" role="tablist" aria-label="This week">
      {days.map((d) => {
        const { done, total } = dayProgress(habits, d, logs);
        const f = total ? done / total : 0;
        const future = d > today;
        const isSel = d === selected;
        return (
          <button key={d} role="tab" aria-selected={isSel} className={`week__day ${d === today ? 'is-today' : ''} ${future ? 'is-future' : ''}`} disabled={future} onClick={() => onSelect(d)} aria-label={`${d}${total ? `, ${Math.round(f * 100)}% tended` : ''}`}>
            <span className="week__letter">{dayLetter(dayOfWeek(d))}</span>
            <span className="week__dot">
              <svg viewBox="0 0 32 32">
                <circle cx="16" cy="16" r="11" fill="none" stroke="var(--line-2)" strokeWidth="1.2" filter="url(#wc-rough)" />
                {f > 0 && <circle cx="16" cy="16" r={4 + 8.5 * f} fill="url(#dab-rose)" filter="url(#wc-blot)" opacity={0.35 + 0.65 * f} />}
              </svg>
              <span className="week__num">{Number(d.slice(8))}</span>
            </span>
            {isSel && <motion.span layoutId="week-sel" className="week__sel" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
          </button>
        );
      })}
    </div>
  );
}
