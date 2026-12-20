import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { IconCheck, IconChevron, SLOT_ICON } from '../components/Icons';
import { RoseCanvas } from '../components/RoseCanvas';
import { haptic } from '../lib/haptics';
import { LIBRARY, SLOT_LABEL } from '../lib/library';
import { useStore } from '../lib/store';
import { useUI } from '../lib/ui';
import { enablePush, isIOS, isStandalone, PUSH_SERVER, pushSupported } from '../reminders/push';

const STEPS = ['welcome', 'name', 'pick', 'how', 'remind'] as const;
type Step = (typeof STEPS)[number];

export function Onboarding() {
  const [step, setStep] = useState<Step>('welcome');
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const update = useStore((s) => s.updateSettings);
  const addFromLibrary = useStore((s) => s.addFromLibrary);
  const palette = useStore((s) => s.settings.palette);
  const idx = STEPS.indexOf(step);

  const next = () => {
    haptic('light');
    setStep(STEPS[Math.min(STEPS.length - 1, idx + 1)]);
  };

  const finish = (thenCreate = false) => {
    for (const id of picked) {
      const l = LIBRARY.find((x) => x.id === id);
      if (l) addFromLibrary(l);
    }
    update({ name: name.trim(), onboarded: true });
    haptic('success');
    if (thenCreate || picked.length === 0) setTimeout(() => useUI.getState().open({ type: 'add', mode: 'create' }), 500);
  };

  return (
    <div className="onb">
      {step !== 'welcome' && (
        <div className="onb__progress" aria-hidden>
          {STEPS.slice(1).map((s, i) => (
            <span key={s} className={i < idx ? 'on' : ''} />
          ))}
        </div>
      )}
      <AnimatePresence mode="wait">
        <motion.div key={step} className="onb__step" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}>
          {step === 'welcome' && <Welcome palette={palette} onNext={next} />}
          {step === 'name' && (
            <div className="onb__body">
              <h1 className="display onb__title">What should I call you?</h1>
              <p className="muted onb__lead">Just a first name is perfect. You can skip this.</p>
              <input className="input onb__input display" value={name} onChange={(e) => setName(e.target.value.slice(0, 24))} placeholder="Your name" autoComplete="given-name" enterKeyHint="next" onKeyDown={(e) => e.key === 'Enter' && next()} />
              <div className="onb__foot">
                <button className="btn btn--primary btn--block" onClick={next}>
                  {name.trim() ? `Lovely to meet you, ${name.trim()}` : 'Continue'}
                </button>
              </div>
            </div>
          )}
          {step === 'pick' && <Pick picked={picked} setPicked={setPicked} onNext={next} />}
          {step === 'how' && <How onNext={next} />}
          {step === 'remind' && <Remind onDone={() => finish(false)} onCreate={() => finish(true)} picked={picked.length} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function Welcome({ palette, onNext }: { palette: string; onNext: () => void }) {
  const [bloom, setBloom] = useState(0);
  useEffect(() => {
    const t = window.setTimeout(() => setBloom(0.92), 500);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <div className="onb__welcome">
      <div className="onb__glow" aria-hidden />
      <RoseCanvas className="onb__rose" bloom={bloom} vitality={1} palette={palette} seed={7} backdrop />
      <motion.div className="onb__brand" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6, duration: 0.8 }}>
        <h1 className="display onb__logo">Rose</h1>
        <p className="onb__tag display">Gentle habits, in bloom.</p>
        <p className="muted onb__lead">Grow a few good habits at your own pace. Your rose opens a little more each time you take care of yourself.</p>
      </motion.div>
      <motion.div className="onb__foot" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2 }}>
        <button className="btn btn--primary btn--block" onClick={onNext}>
          Begin
        </button>
      </motion.div>
    </div>
  );
}

function Pick({ picked, setPicked, onNext }: { picked: string[]; setPicked: (p: string[]) => void; onNext: () => void }) {
  const featured = LIBRARY.filter((l) => l.featured);
  const rest = LIBRARY.filter((l) => !l.featured);
  const [showAll, setShowAll] = useState(false);
  const toggle = (id: string) => {
    haptic('light');
    setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  };
  const Card = ({ id }: { id: string }) => {
    const l = LIBRARY.find((x) => x.id === id)!;
    const on = picked.includes(id);
    const Icon = SLOT_ICON[l.slot];
    return (
      <motion.button layout="position" className={`pick ${on ? 'is-on' : ''}`} onClick={() => toggle(id)} aria-pressed={on} whileTap={{ scale: 0.98 }}>
        <span className="pick__emoji">{l.emoji}</span>
        <span className="pick__text">
          <strong>{l.name}</strong>
          <span>
            <Icon width={13} /> {SLOT_LABEL[l.slot]} · {l.short}
          </span>
        </span>
        <span className="pick__check">{on && <IconCheck />}</span>
      </motion.button>
    );
  };
  return (
    <div className="onb__body onb__body--scroll">
      <h1 className="display onb__title">Choose a few to start</h1>
      <p className="muted onb__lead">Each one has research behind it. Three to five is plenty. Small habits are the ones that last, and you can add your own next.</p>
      <div className="pick-list">
        {featured.map((l) => (
          <Card key={l.id} id={l.id} />
        ))}
        {showAll ? (
          rest.map((l) => <Card key={l.id} id={l.id} />)
        ) : (
          <button className="link pick-more" onClick={() => setShowAll(true)}>
            See {rest.length} more ideas <IconChevron dir="down" width={14} />
          </button>
        )}
      </div>
      <div className="onb__foot onb__foot--sticky">
        <button className="btn btn--primary btn--block" onClick={onNext}>
          {picked.length ? `Plant ${picked.length} ${picked.length === 1 ? 'habit' : 'habits'}` : 'I’ll create my own'}
        </button>
        {picked.length > 6 && <p className="hint onb__warn">That’s a lot to start with. Fewer habits usually stick better 🌱</p>}
      </div>
    </div>
  );
}

function How({ onNext }: { onNext: () => void }) {
  const points = [
    { icon: '🌹', title: 'Your rose grows through the week', body: 'Each habit you tend opens it a little more. A fresh bud arrives each week.' },
    { icon: '🌿', title: 'Missed a day? That’s okay', body: 'Research shows a single missed day doesn’t undo a habit. Rose tracks habit strength, not fragile streaks.' },
    { icon: '✨', title: 'Gather your week', body: 'At the end of each week, see your score and share a little painted animation of your bloom.' },
  ];
  return (
    <div className="onb__body">
      <h1 className="display onb__title">How Rose works</h1>
      <div className="how">
        {points.map((p, i) => (
          <motion.div key={p.title} className="how__item" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.12 }}>
            <span className="how__icon">{p.icon}</span>
            <div>
              <p className="how__title">{p.title}</p>
              <p className="muted">{p.body}</p>
            </div>
          </motion.div>
        ))}
      </div>
      <div className="onb__foot">
        <button className="btn btn--primary btn--block" onClick={onNext}>
          Let’s grow
        </button>
      </div>
    </div>
  );
}

function Remind({ onDone, onCreate, picked }: { onDone: () => void; onCreate: () => void; picked: number }) {
  const needsInstall = isIOS() && !isStandalone();
  const canPush = !!PUSH_SERVER && pushSupported() && !needsInstall;
  const [busy, setBusy] = useState(false);
  return (
    <div className="onb__body">
      <h1 className="display onb__title">{needsInstall ? 'Make Rose an app' : 'Gentle reminders?'}</h1>
      {needsInstall ? (
        <>
          <p className="muted onb__lead">For the full experience, including reminders, add Rose to your Home Screen.</p>
          <ol className="install__steps">
            <li>
              <span className="install__n">1</span>
              <span>
                Tap <strong>Share</strong> in Safari’s toolbar
              </span>
            </li>
            <li>
              <span className="install__n">2</span>
              <span>
                Choose <strong>Add to Home Screen</strong>
              </span>
            </li>
            <li>
              <span className="install__n">3</span>
              <span>Open Rose from your Home Screen</span>
            </li>
          </ol>
        </>
      ) : (
        <p className="muted onb__lead">Rose learns when you usually do things and nudges you just before. Never for things you’ve already done, never during quiet hours. If you’re away for a while, it backs off.</p>
      )}
      <div className="onb__foot">
        {canPush && (
          <button
            className="btn btn--primary btn--block"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await enablePush().catch(() => undefined);
              onDone();
            }}
          >
            {busy ? 'One moment…' : 'Yes, remind me gently'}
          </button>
        )}
        <button className={`btn ${canPush ? 'btn--ghost' : 'btn--primary'} btn--block`} onClick={picked ? onDone : onCreate}>
          {canPush ? 'Not now' : picked ? 'Start growing' : 'Create my first habit'}
        </button>
      </div>
    </div>
  );
}
