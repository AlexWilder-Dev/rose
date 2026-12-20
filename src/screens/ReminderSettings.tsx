import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { dateKey, formatClock } from '../lib/dates';
import { haptic } from '../lib/haptics';
import { useStore } from '../lib/store';
import type { ReminderStyle } from '../lib/types';
import { useUI } from '../lib/ui';
import { learnedTime } from '../reminders/engine';
import { disablePush, enablePush, isIOS, pushStatus, sendTest, type PushStatus } from '../reminders/push';

const STYLES: Array<{ id: ReminderStyle; label: string; desc: string }> = [
  { id: 'off', label: 'Off', desc: 'No reminders. Rose will be here when you open it.' },
  { id: 'gentle', label: 'Gentle', desc: 'At most one nudge a day, at the time you usually tend habits.' },
  { id: 'balanced', label: 'Balanced', desc: 'A soft nudge for each part of your day, only when something is still waiting.' },
];

const toMin = (v: string) => {
  const [h, m] = v.split(':').map(Number);
  return h * 60 + m;
};

export function ReminderSettings() {
  const r = useStore((s) => s.settings.reminders);
  const update = useStore((s) => s.updateReminders);
  const habits = useStore((s) => s.habits);
  const logs = useStore((s) => s.logs);
  const plan = useStore((s) => s.reminders.lastPlan);
  const showToast = useUI((s) => s.showToast);
  const open = useUI((s) => s.open);
  const [status, setStatus] = useState<PushStatus>(() => pushStatus());
  const [working, setWorking] = useState(false);
  const today = dateKey();
  const learned = useMemo(() => ({ morning: learnedTime('morning', habits, logs, today), afternoon: learnedTime('afternoon', habits, logs, today), evening: learnedTime('evening', habits, logs, today) }), [habits, logs, today]);
  const next = plan.find((p) => p.at > Date.now());

  useEffect(() => {
    const f = () => setStatus(pushStatus());
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);

  const turnOn = async () => {
    setWorking(true);
    try {
      const s = await enablePush();
      setStatus(s);
      if (s === 'on') {
        haptic('success');
        showToast('Reminders are on. Gentle, and never too many 🌹');
      }
    } catch {
      showToast('Couldn’t turn on reminders just now. Please try again.');
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="reminders">
      <div className="group">
        <div className="row reminders__style">
          <div className="seg">
            {STYLES.map((s) => (
              <button key={s.id} aria-pressed={r.style === s.id} onClick={() => update({ style: s.id })}>
                {r.style === s.id && <motion.span layoutId="rem-style" className="seg__pill" />}
                {s.label}
              </button>
            ))}
          </div>
          <p className="row__sub">{STYLES.find((s) => s.id === r.style)?.desc}</p>
        </div>

        <AnimatePresence initial={false}>
          {r.style !== 'off' && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
              <button className="row" onClick={() => update({ smartTiming: !r.smartTiming })}>
                <span className="row__main">
                  <span className="row__title">Learn my rhythm</span>
                  <span className="row__sub">Nudges move to just before you usually tend each part of your day. Duolingo uses the same idea.</span>
                </span>
                <span className="toggle" role="switch" aria-checked={r.smartTiming} />
              </button>
              {(['morning', 'afternoon', 'evening'] as const).map((slot) => (
                <label key={slot} className="row">
                  <span className="row__main">
                    <span className="row__title">{slot[0].toUpperCase() + slot.slice(1)}</span>
                    <span className="row__sub">{r.smartTiming && learned[slot] !== null ? `Learned: you usually start around ${formatClock(learned[slot]!)}` : r.smartTiming ? 'Used until Rose learns your rhythm' : 'Nudge time'}</span>
                  </span>
                  <input className="input time-input" type="time" value={formatClock(r.times[slot])} onChange={(e) => e.target.value && update({ times: { ...r.times, [slot]: toMin(e.target.value) } })} />
                </label>
              ))}
              <button className="row" onClick={() => update({ weeklyBloom: !r.weeklyBloom })}>
                <span className="row__main">
                  <span className="row__title">Weekly bloom</span>
                  <span className="row__sub">A note on the last evening of the week to gather your rose</span>
                </span>
                <span className="toggle" role="switch" aria-checked={r.weeklyBloom} />
              </button>
              <label className="row">
                <span className="row__main">
                  <span className="row__title">Quiet after</span>
                  <span className="row__sub">No reminders until {formatClock(r.quietEnd)}</span>
                </span>
                <input className="input time-input" type="time" value={formatClock(r.quietStart)} onChange={(e) => e.target.value && update({ quietStart: toMin(e.target.value) })} />
              </label>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {r.style !== 'off' && (
        <div className={`delivery card delivery--${status}`}>
          {status === 'on' && (
            <>
              <p>
                <strong>Reminders are on ✓</strong>
              </p>
              <p className="muted">{next ? `Next: “${next.title}” at ${formatClock(new Date(next.at).getHours() * 60 + new Date(next.at).getMinutes())}${dateKey(new Date(next.at)) !== today ? ' tomorrow or later' : ''}.` : 'Nothing waiting right now — everything’s tended.'}</p>
              <div className="delivery__actions">
                <button className="btn btn--soft" onClick={async () => showToast((await sendTest()) ? 'Sent! It should arrive in a moment.' : 'Couldn’t reach the reminder service.')}>
                  Send a test
                </button>
                <button
                  className="btn btn--ghost"
                  onClick={async () => {
                    await disablePush();
                    setStatus(pushStatus());
                  }}
                >
                  Turn off on this phone
                </button>
              </div>
            </>
          )}
          {status === 'off' && (
            <>
              <p>
                <strong>Allow Rose to send reminders</strong>
              </p>
              <p className="muted">Your phone will ask once. You can change your mind any time.</p>
              <button className="btn btn--primary" onClick={turnOn} disabled={working}>
                {working ? 'One moment…' : 'Turn on reminders'}
              </button>
            </>
          )}
          {status === 'needs-install' && (
            <>
              <p>
                <strong>Add Rose to your Home Screen first</strong>
              </p>
              <p className="muted">On iPhone, reminders only work once Rose is installed as an app.</p>
              <button className="btn btn--soft" onClick={() => open({ type: 'install' })}>
                Show me how
              </button>
            </>
          )}
          {status === 'blocked' && (
            <>
              <p>
                <strong>Notifications are switched off for Rose</strong>
              </p>
              <p className="muted">{isIOS() ? 'Open Settings › Notifications › Rose and allow notifications.' : 'Allow notifications for this site in your browser settings.'}</p>
            </>
          )}
          {status === 'unsupported' && (
            <p className="muted">This browser can’t receive reminders. On iPhone, add Rose to your Home Screen from Safari (iOS 16.4 or later).</p>
          )}
          {status === 'unconfigured' && (
            <>
              <p>
                <strong>Reminder delivery isn’t connected yet</strong>
              </p>
              <p className="muted">Rose plans your reminders on this phone. Delivering them needs a small free reminder service, which only takes a few minutes to set up. Until then, Rose will still nudge you gently while it’s open.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
