import { motion, useAnimate } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { haptic } from '../lib/haptics';
import { chomp, yip } from '../lib/sound';
import { LilyDog, type LilyMode } from './LilyDog';

export type LilyPhase = 'wilt' | 'eaten' | 'regrow';

export interface SceneGeometry {
  width: number;
  groundY: number;
  head: { x: number; y: number };
}

// Lily's drawing is 130 × 125 px; her mouth sits here within it
const LW = 130;
const LH = 125;
const MOUTH = { x: 87, y: 68 };

interface Bit {
  id: number;
  x: number;
  y: number;
  kind: 'fall' | 'burst';
  i: number;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PETAL_COLOURS = ['#d98a9a', '#e9a8b5', '#c76f84', '#b98a86'];

/**
 * Lily's visit: the rose wilts, Lily trots in, jumps up, eats the flower and
 * runs off with it. The rose then grows back to wherever the week really is.
 */
export function LilyScene({ getGeometry, onPhase, onDone }: { getGeometry: () => SceneGeometry | null; onPhase: (p: LilyPhase) => void; onDone: () => void }) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const [mode, setMode] = useState<LilyMode>('idle');
  const [prize, setPrize] = useState(false);
  const [bits, setBits] = useState<Bit[]>([]);
  const [groundY, setGroundY] = useState(0);
  const cbs = useRef({ getGeometry, onPhase, onDone });
  cbs.current = { getGeometry, onPhase, onDone };

  useEffect(() => {
    let alive = true;
    const run = async () => {
      const { getGeometry: geo, onPhase: phase } = cbs.current;
      const start = geo();
      if (!start || !scope.current) return cbs.current.onDone();
      setGroundY(start.groundY);
      const y0 = start.groundY - LH;
      await animate(scope.current, { x: -LW - 20, y: y0, rotate: 0 }, { duration: 0 });

      // 1. the rose wilts and drops a few petals
      phase('wilt');
      await wait(550);
      const h1 = geo()?.head ?? start.head;
      setBits((b) => [...b, ...Array.from({ length: 5 }, (_, i) => ({ id: Date.now() + i, x: h1.x + (i - 2) * 6, y: h1.y, kind: 'fall' as const, i }))]);
      await wait(950);
      if (!alive) return;

      // 2. Lily trots in and spots it
      const g = geo() ?? start;
      const standX = g.head.x - MOUTH.x - 42;
      setMode('trot');
      await animate(scope.current, { x: standX }, { duration: 1.25, ease: [0.25, 0.6, 0.4, 1] });
      if (!alive) return;
      setMode('idle');
      yip();
      haptic('light');
      await wait(520);
      if (!alive) return;

      // 3. a hop, and chomp
      const tx = g.head.x - MOUTH.x;
      const ty = Math.min(y0 - 16, Math.max(y0 - 240, g.head.y - MOUTH.y));
      setMode('jump');
      await animate(scope.current, { x: tx, y: ty, rotate: -9 }, { duration: 0.4, ease: [0.15, 0.75, 0.35, 1] });
      if (!alive) return;
      setMode('chomp');
      chomp();
      haptic('success');
      phase('eaten');
      setPrize(true);
      setBits((b) => [...b, ...Array.from({ length: 10 }, (_, i) => ({ id: Date.now() + 100 + i, x: g.head.x, y: g.head.y, kind: 'burst' as const, i }))]);
      await wait(380);
      if (!alive) return;
      setMode('jump');
      await animate(scope.current, { x: tx + 22, y: y0, rotate: 0 }, { duration: 0.38, ease: [0.55, 0, 0.85, 0.4] });
      if (!alive) return;

      // 4. and off she goes with it
      setMode('run');
      await animate(scope.current, { x: g.width + 40 }, { duration: 0.95, ease: [0.5, 0, 0.85, 0.55] });
      if (!alive) return;
      phase('regrow');
      await wait(2600);
      if (alive) cbs.current.onDone();
    };
    void run();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="lily-scene" aria-hidden>
      {bits.map((b) =>
        b.kind === 'fall' ? (
          <motion.span
            key={b.id}
            className="lily-scene__bit"
            style={{ background: PETAL_COLOURS[b.i % PETAL_COLOURS.length] }}
            initial={{ x: b.x, y: b.y, rotate: 0, opacity: 0.95 }}
            animate={{ x: [b.x, b.x + 14 * (b.i % 2 ? 1 : -1), b.x - 8 + b.i * 5], y: [b.y, (b.y + groundY) / 2, groundY - 4], rotate: 200 + b.i * 60, opacity: [0.95, 0.9, 0] }}
            transition={{ duration: 1.8 + b.i * 0.15, delay: b.i * 0.14, ease: 'easeIn' }}
          />
        ) : (
          <motion.span
            key={b.id}
            className="lily-scene__bit"
            style={{ background: PETAL_COLOURS[b.i % PETAL_COLOURS.length] }}
            initial={{ x: b.x, y: b.y, scale: 0.6, opacity: 1 }}
            animate={{
              x: b.x + Math.cos((b.i / 10) * Math.PI * 2) * (34 + (b.i % 3) * 10),
              y: [b.y, b.y + Math.sin((b.i / 10) * Math.PI * 2) * 30 - 18, b.y + 70 + (b.i % 4) * 12],
              rotate: (b.i % 2 ? 1 : -1) * 300,
              scale: [0.6, 1.1, 0.9],
              opacity: [1, 1, 0],
            }}
            transition={{ duration: 1.1, ease: [0.2, 0.7, 0.4, 1] }}
          />
        ),
      )}
      <div ref={scope} className="lily-scene__dog">
        <div className={`lily-scene__bob ${mode === 'trot' ? 'lily-scene__bob--trot' : mode === 'run' ? 'lily-scene__bob--run' : ''}`}>
          <LilyDog mode={mode} prize={prize} />
        </div>
      </div>
    </div>
  );
}
