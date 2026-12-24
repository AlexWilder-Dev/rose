import { useEffect, useRef } from 'react';
import { easeInOut } from '../art/noise';
import { drawRose, paletteById } from '../art/rose';
import { useReducedMotion } from '../lib/hooks';

interface Props {
  bloom: number;
  vitality: number;
  palette: string;
  seed: number;
  /** 0..1 dramatic wilt (Lily's visit) — tweened like bloom */
  wilt?: number;
  /** only the stem and leaves are left */
  headless?: boolean;
  /** fixed tween length in ms (otherwise it scales with the change) */
  duration?: number;
  /** grow from a bud the first time it appears */
  growIn?: boolean;
  /** start from this bloom when mounted (overrides memory and growIn) */
  growFrom?: number;
  /** remembers where it was last time, to grow from there instead */
  memoryKey?: string;
  backdrop?: boolean;
  sway?: boolean;
  className?: string;
  style?: React.CSSProperties;
  label?: string;
  onDrawn?: () => void;
  /** where the flower's head is, in CSS px within the canvas, after each paint */
  onHead?: (p: { x: number; y: number }) => void;
}

interface Shown {
  bloom: number;
  vitality: number;
  wilt: number;
}

const MAX_DPR = 2.5;

export function RoseCanvas({ bloom, vitality, palette, seed, wilt = 0, headless = false, duration: fixedDuration, growIn, growFrom, memoryKey, backdrop, sway = true, className, style, label, onDrawn, onHead }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const shown = useRef<Shown | null>(null);
  const anim = useRef<number | null>(null);
  const size = useRef({ w: 0, h: 0, dpr: 1 });
  const params = useRef({ palette, seed, backdrop, headless, onHead, onDrawn });
  params.current = { palette, seed, backdrop, headless, onHead, onDrawn };

  const paint = (s: Shown, quality: 'draft' | 'full') => {
    const c = canvasRef.current;
    if (!c || !size.current.w) return;
    const { w, h, dpr } = size.current;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const p = params.current;
    const { head } = drawRose(ctx, { x: 0, y: 0, w, h }, { bloom: s.bloom, vitality: s.vitality, wilt: s.wilt, palette: paletteById(p.palette), seed: p.seed }, { quality, backdrop: p.backdrop, headless: p.headless });
    p.onHead?.(head);
    if (quality === 'full') p.onDrawn?.();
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
      if (s && anim.current === null) paint(s, 'full');
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // animate toward the target state
  useEffect(() => {
    const target: Shown = { bloom, vitality, wilt };
    let from = shown.current;
    if (!from) {
      if (growFrom !== undefined) from = { bloom: growFrom, vitality, wilt };
      else {
        try {
          const remembered = memoryKey ? sessionStorage.getItem(`rose:${memoryKey}`) : null;
          if (remembered) from = { wilt: 0, ...JSON.parse(remembered) };
        } catch {
          from = null;
        }
        if (!from) from = growIn ? { bloom: Math.max(0, bloom - 0.35), vitality, wilt } : target;
      }
    }
    if (anim.current !== null) cancelAnimationFrame(anim.current);
    const dist = Math.abs(target.bloom - from.bloom) + Math.abs(target.vitality - from.vitality) * 0.5 + Math.abs(target.wilt - from.wilt);
    if (reduced || dist < 0.002) {
      shown.current = target;
      anim.current = null;
      paint(target, 'full');
    } else {
      const duration = fixedDuration ?? Math.min(2600, 900 + dist * 2600);
      const t0 = performance.now();
      const start = from;
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / duration);
        const e = easeInOut(k);
        const s: Shown = {
          bloom: start.bloom + (target.bloom - start.bloom) * e,
          vitality: start.vitality + (target.vitality - start.vitality) * e,
          wilt: start.wilt + (target.wilt - start.wilt) * e,
        };
        shown.current = s;
        if (k < 1) {
          paint(s, 'draft');
          anim.current = requestAnimationFrame(step);
        } else {
          anim.current = null;
          paint(s, 'full');
        }
      };
      anim.current = requestAnimationFrame(step);
    }
    try {
      if (memoryKey && wilt === 0) sessionStorage.setItem(`rose:${memoryKey}`, JSON.stringify({ bloom, vitality }));
    } catch {
      /* storage may be unavailable (private mode, embedded previews) */
    }
    return () => {
      if (anim.current !== null) cancelAnimationFrame(anim.current);
      anim.current = null;
      const s = shown.current;
      if (s) paint(s, 'full');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bloom, vitality, wilt, reduced]);

  // palette / seed / eaten change: repaint in place
  useEffect(() => {
    const s = shown.current;
    if (s && anim.current === null) paint(s, 'full');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [palette, seed, backdrop, headless]);

  return (
    <div ref={wrapRef} className={`rose-canvas ${sway && !reduced ? 'rose-canvas--sway' : ''} ${className ?? ''}`} style={style} role="img" aria-label={label ?? 'A painted rose'}>
      <canvas ref={canvasRef} />
    </div>
  );
}
