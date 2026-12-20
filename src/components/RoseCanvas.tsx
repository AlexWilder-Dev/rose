import { useEffect, useRef } from 'react';
import { easeInOut } from '../art/noise';
import { drawRose, paletteById } from '../art/rose';
import { useReducedMotion } from '../lib/hooks';

interface Props {
  bloom: number;
  vitality: number;
  palette: string;
  seed: number;
  /** grow from a bud the first time it appears */
  growIn?: boolean;
  /** remembers where it was last time, to grow from there instead */
  memoryKey?: string;
  backdrop?: boolean;
  sway?: boolean;
  className?: string;
  style?: React.CSSProperties;
  label?: string;
  onDrawn?: () => void;
}

const MAX_DPR = 2.5;

export function RoseCanvas({ bloom, vitality, palette, seed, growIn, memoryKey, backdrop, sway = true, className, style, label, onDrawn }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const shown = useRef<{ bloom: number; vitality: number } | null>(null);
  const anim = useRef<number | null>(null);
  const size = useRef({ w: 0, h: 0, dpr: 1 });
  const params = useRef({ palette, seed, backdrop });
  params.current = { palette, seed, backdrop };

  const paint = (b: number, v: number, quality: 'draft' | 'full') => {
    const c = canvasRef.current;
    if (!c || !size.current.w) return;
    const { w, h, dpr } = size.current;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    drawRose(ctx, { x: 0, y: 0, w, h }, { bloom: b, vitality: v, palette: paletteById(params.current.palette), seed: params.current.seed }, { quality, backdrop: params.current.backdrop });
    if (quality === 'full') onDrawn?.();
  };

  // keep the canvas matched to its box
  useEffect(() => {
    const wrap = wrapRef.current;
    const c = canvasRef.current;
    if (!wrap || !c) return;
    const resize = () => {
      const r = wrap.getBoundingClientRect();
      const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
      if (Math.abs(r.width - size.current.w) < 0.5 && Math.abs(r.height - size.current.h) < 0.5) return;
      size.current = { w: r.width, h: r.height, dpr };
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
      const s = shown.current;
      if (s && anim.current === null) paint(s.bloom, s.vitality, 'full');
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // animate toward the target state
  useEffect(() => {
    const target = { bloom, vitality };
    let from = shown.current;
    if (!from) {
      try {
        const remembered = memoryKey ? sessionStorage.getItem(`rose:${memoryKey}`) : null;
        if (remembered) from = JSON.parse(remembered);
      } catch {
        from = null;
      }
      if (!from) from = growIn ? { bloom: Math.max(0, bloom - 0.35), vitality } : target;
    }
    if (anim.current !== null) cancelAnimationFrame(anim.current);
    const dist = Math.abs(target.bloom - from.bloom) + Math.abs(target.vitality - from.vitality) * 0.5;
    if (reduced || dist < 0.002) {
      shown.current = target;
      anim.current = null;
      paint(target.bloom, target.vitality, 'full');
    } else {
      const duration = Math.min(2600, 900 + dist * 2600);
      const t0 = performance.now();
      const start = from;
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / duration);
        const e = easeInOut(k);
        const b = start.bloom + (target.bloom - start.bloom) * e;
        const v = start.vitality + (target.vitality - start.vitality) * e;
        shown.current = { bloom: b, vitality: v };
        if (k < 1) {
          paint(b, v, 'draft');
          anim.current = requestAnimationFrame(step);
        } else {
          anim.current = null;
          paint(b, v, 'full');
        }
      };
      anim.current = requestAnimationFrame(step);
    }
    try {
      if (memoryKey) sessionStorage.setItem(`rose:${memoryKey}`, JSON.stringify(target));
    } catch {
      /* storage may be unavailable (private mode, embedded previews) */
    }
    return () => {
      if (anim.current !== null) cancelAnimationFrame(anim.current);
      anim.current = null;
      const s = shown.current;
      if (s) paint(s.bloom, s.vitality, 'full');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bloom, vitality, reduced]);

  // palette / seed change: repaint in place
  useEffect(() => {
    const s = shown.current;
    if (s && anim.current === null) paint(s.bloom, s.vitality, 'full');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [palette, seed, backdrop]);

  return (
    <div ref={wrapRef} className={`rose-canvas ${sway && !reduced ? 'rose-canvas--sway' : ''} ${className ?? ''}`} style={style} role="img" aria-label={label ?? 'A painted rose'}>
      <canvas ref={canvasRef} />
    </div>
  );
}
