import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { HABIT_COLORS, colorOf } from '../lib/theme';

/** Shared SVG filters and gradients for painted UI elements. Rendered once. */
export function SvgDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
      <defs>
        <filter id="wc-rough" x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="3" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="wc-blot" x="-25%" y="-25%" width="150%" height="150%">
          <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="3" seed="8" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="5" xChannelSelector="R" yChannelSelector="G" result="d" />
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="2" result="g" />
          <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.9 1.15" result="ga" />
          <feComposite in="d" in2="ga" operator="in" />
        </filter>
        {Object.values(HABIT_COLORS).map((c) => (
          <radialGradient key={c.id} id={`dab-${c.id}`} cx="45%" cy="40%" r="62%">
            <stop offset="0%" stopColor={c.base} stopOpacity="0.72" />
            <stop offset="70%" stopColor={c.base} stopOpacity="0.92" />
            <stop offset="100%" stopColor={c.deep} stopOpacity="0.95" />
          </radialGradient>
        ))}
      </defs>
    </svg>
  );
}

const PETAL = 'M0 -7 C 4 -6 5 -1 0 6 C -5 -1 -4 -6 0 -7 Z';

/** A small flurry of petals — the reward for finishing a habit. */
export function PetalBurst({ color, trigger }: { color: string; trigger: number }) {
  const c = colorOf(color);
  const [bursts, setBursts] = useState<number[]>([]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!trigger) return;
    setBursts((b) => [...b, trigger]);
    const t = window.setTimeout(() => setBursts((b) => b.filter((x) => x !== trigger)), 1400);
    return () => window.clearTimeout(t);
  }, [trigger]);
  return (
    <div className="burst" aria-hidden>
      <AnimatePresence>
        {bursts.map((id) => (
          <div key={id} className="burst__set">
            {Array.from({ length: 8 }, (_, i) => {
              const a = (i / 8) * Math.PI * 2 + (id % 7) * 0.3;
              const dist = 30 + ((i * 37 + id) % 18);
              const fill = i % 3 === 0 ? c.deep : i % 3 === 1 ? c.base : '#f4b8c3';
              return (
                <motion.svg
                  key={i}
                  className="burst__petal"
                  viewBox="-8 -8 16 16"
                  initial={{ x: 0, y: 0, scale: 0.3, rotate: 0, opacity: 0.95 }}
                  animate={{
                    x: Math.cos(a) * dist,
                    y: [0, Math.sin(a) * dist - 8, Math.sin(a) * dist + 22],
                    scale: [0.3, 1, 0.8],
                    rotate: (i % 2 ? 1 : -1) * (120 + i * 20),
                    opacity: [0.95, 0.95, 0],
                  }}
                  transition={{ duration: 1.15, ease: [0.2, 0.7, 0.3, 1] }}
                >
                  <path d={PETAL} fill={fill} opacity={0.85} />
                </motion.svg>
              );
            })}
          </div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/** Painted check circle: an outline when open, a watercolour blot when done. */
export function CheckDab({
  done,
  progress,
  color,
  emoji,
  skipped,
  size = 46,
}: {
  done: boolean;
  progress: number;
  color: string;
  emoji: string;
  skipped?: boolean;
  size?: number;
}) {
  const c = colorOf(color);
  const r = 19;
  const circ = 2 * Math.PI * r;
  return (
    <span className="dab" style={{ width: size, height: size }}>
      <svg viewBox="0 0 48 48" width={size} height={size}>
        <circle cx="24" cy="24" r={r} fill={skipped ? 'rgba(59,47,51,0.04)' : 'rgba(255,252,248,0.65)'} stroke={c.deep} strokeOpacity={skipped ? 0.18 : 0.32} strokeWidth="1.3" strokeDasharray={skipped ? '2.5 3.5' : undefined} filter="url(#wc-rough)" />
        {!done && progress > 0 && (
          <motion.circle
            cx="24"
            cy="24"
            r={r}
            fill="none"
            stroke={c.base}
            strokeWidth="4"
            strokeLinecap="round"
            transform="rotate(-90 24 24)"
            initial={false}
            animate={{ strokeDasharray: `${circ * progress} ${circ}` }}
            transition={{ type: 'spring', stiffness: 120, damping: 20 }}
            filter="url(#wc-rough)"
          />
        )}
        <AnimatePresence>
          {done && (
            <motion.g
              key="blot"
              initial={{ scale: 0.2, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 16 }}
              style={{ originX: '24px', originY: '24px' }}
            >
              <circle cx="24" cy="24" r="20.5" fill={`url(#dab-${c.id})`} filter="url(#wc-blot)" />
              <motion.path
                d="M15.5 24.8 21.4 30.4 33 17.8"
                fill="none"
                stroke="#fffaf6"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ delay: 0.12, duration: 0.38, ease: 'easeOut' }}
              />
            </motion.g>
          )}
        </AnimatePresence>
      </svg>
      {!done && (
        <span className="dab__emoji" style={{ opacity: skipped ? 0.4 : 1 }}>
          {emoji}
        </span>
      )}
    </span>
  );
}

/** Small painted swatch for colour pickers. */
export function Swatch({ fill, deep, selected, size = 40 }: { fill: string; deep: string; selected?: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden>
      <circle cx="24" cy="24" r="17" fill={fill} filter="url(#wc-blot)" opacity="0.95" />
      <circle cx="24" cy="24" r="17" fill="none" stroke={deep} strokeOpacity="0.4" strokeWidth="1.2" filter="url(#wc-rough)" />
      {selected && <circle cx="24" cy="24" r="22" fill="none" stroke="var(--ink)" strokeWidth="1.6" filter="url(#wc-rough)" />}
    </svg>
  );
}
