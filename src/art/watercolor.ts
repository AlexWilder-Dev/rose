import { loopFbm, mulberry32 } from './noise';

export type Pt = [number, number];
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Dense closed Catmull–Rom polyline through `pts`, resampled to `n` evenly spaced points. */
export function resampleClosed(pts: Pt[], n: number, sub = 6): Pt[] {
  const m = pts.length;
  if (m < 3) return pts.slice();
  const dense: Pt[] = [];
  for (let i = 0; i < m; i++) {
    const p0 = pts[(i - 1 + m) % m];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % m];
    const p3 = pts[(i + 2) % m];
    for (let s = 0; s < sub; s++) {
      const t = s / sub;
      const t2 = t * t;
      const t3 = t2 * t;
      dense.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  // arc-length resample
  const d = dense.length;
  const cum = new Float32Array(d + 1);
  for (let i = 0; i < d; i++) {
    const a = dense[i];
    const b = dense[(i + 1) % d];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const total = cum[d] || 1;
  const out: Pt[] = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const target = (k / n) * total;
    while (j < d - 1 && cum[j + 1] < target) j++;
    const seg = cum[j + 1] - cum[j] || 1;
    const f = (target - cum[j]) / seg;
    const a = dense[j];
    const b = dense[(j + 1) % d];
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return out;
}

/** Push each point along its normal by seeded loop noise — a stable, hand-made wobble. */
export function deform(pts: Pt[], amp: number, seed: number, octaves = 3, period = 5): Pt[] {
  const n = pts.length;
  const out: Pt[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n];
    const b = pts[(i + 1) % n];
    let nx = b[1] - a[1];
    let ny = -(b[0] - a[0]);
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    const o = loopFbm(i / n, seed, octaves, period) * amp;
    out[i] = [pts[i][0] + nx * o, pts[i][1] + ny * o];
  }
  return out;
}

export function tracePath(ctx: Ctx, pts: Pt[]) {
  ctx.beginPath();
  const n = pts.length;
  // quadratic smoothing through midpoints keeps edges soft without kinks
  const mid = (i: number): Pt => {
    const a = pts[i % n];
    const b = pts[(i + 1) % n];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };
  const m0 = mid(0);
  ctx.moveTo(m0[0], m0[1]);
  for (let i = 1; i <= n; i++) {
    const p = pts[i % n];
    const m = mid(i);
    ctx.quadraticCurveTo(p[0], p[1], m[0], m[1]);
  }
  ctx.closePath();
}

export interface WashOptions {
  /** Paint for each pass (a colour or gradient). */
  fill: string | CanvasGradient | CanvasPattern;
  /** Optional deeper paint for glaze passes. Defaults to fill. */
  glaze?: string | CanvasGradient | CanvasPattern;
  seed: number;
  /** Opacity of the first, body-forming pass (gives translucency against what's behind). */
  bodyAlpha?: number;
  /** Number of soft glaze passes. */
  layers?: number;
  glazeAlpha?: number;
  /** Edge wobble amplitude in px. */
  amp?: number;
  /** Pigment that pools at the edge of a wash. */
  edge?: { color: string; alpha: number; width: number };
  /** Soft blotches of pigment inside the shape (colour variance of a real wash). */
  mottle?: { colors: string[]; count: number; alpha: number; size: number };
  samples?: number;
}

/**
 * Paint a closed shape the way a watercolour wash behaves:
 * a translucent body, several slightly different glazes whose edges
 * disagree (soft bleeding), and a darker rim where pigment pools.
 */
export function wash(ctx: Ctx, outline: Pt[], o: WashOptions) {
  const samples = o.samples ?? 72;
  const base = resampleClosed(outline, samples);
  const amp = o.amp ?? 1.6;
  const layers = o.layers ?? 4;

  ctx.save();
  // body
  ctx.globalAlpha = o.bodyAlpha ?? 0.9;
  ctx.fillStyle = o.fill;
  tracePath(ctx, deform(base, amp * 0.35, o.seed, 2, 4));
  ctx.fill();

  // glazes
  ctx.fillStyle = o.glaze ?? o.fill;
  ctx.globalAlpha = o.glazeAlpha ?? 0.13;
  for (let l = 0; l < layers; l++) {
    tracePath(ctx, deform(base, amp * (0.7 + 0.5 * ((l * 37) % 7) / 7), o.seed * 13 + l * 97 + 5, 3, 4 + (l % 3)));
    ctx.fill();
  }

  if (o.mottle && o.mottle.count > 0) {
    const body = deform(base, amp * 0.35, o.seed, 2, 4);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of body) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    ctx.save();
    tracePath(ctx, body);
    ctx.clip();
    const rnd = mulberry32(o.seed * 31 + 17);
    for (let i = 0; i < o.mottle.count; i++) {
      const cx = minX + rnd() * (maxX - minX);
      const cy = minY + rnd() * (maxY - minY);
      const r = o.mottle.size * (0.6 + rnd() * 0.8);
      const col = o.mottle.colors[i % o.mottle.colors.length];
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = o.mottle.alpha * (0.5 + rnd() * 0.5);
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  // pooled edge: pigment collects unevenly where the wash dried
  if (o.edge) {
    const rim = deform(base, amp * 0.5, o.seed * 7 + 3, 2, 5);
    ctx.strokeStyle = o.edge.color;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const n = rim.length;
    const chunk = 5;
    for (let i = 0; i < n; i += chunk) {
      const t = i / n;
      const k = 0.5 + 0.5 * loopFbm(t, o.seed * 3 + 11, 2, 7);
      if (k < 0.18) continue; // a dry gap
      ctx.globalAlpha = o.edge.alpha * (0.25 + k * 1.1);
      ctx.lineWidth = o.edge.width * (0.6 + k * 0.9);
      ctx.beginPath();
      ctx.moveTo(rim[i][0], rim[i][1]);
      for (let j = 1; j <= chunk; j++) {
        const p = rim[(i + j) % n];
        ctx.lineTo(p[0], p[1]);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** A soft, irregular wash blob (for backdrops, dabs and blooms). */
export function blobOutline(cx: number, cy: number, rx: number, ry: number, seed: number, irregularity = 0.18, n = 40): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const a = t * Math.PI * 2;
    const r = 1 + loopFbm(t, seed, 3, 4) * irregularity;
    pts.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]);
  }
  return pts;
}

let grainCache: { canvas: HTMLCanvasElement | OffscreenCanvas; key: string } | null = null;

/** Paper-tooth speckle used to granulate pigment. */
export function grainCanvas(size = 192, seed = 7): HTMLCanvasElement | OffscreenCanvas {
  const key = `${size}:${seed}`;
  if (grainCache?.key === key) return grainCache.canvas;
  const c: HTMLCanvasElement | OffscreenCanvas =
    typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size });
  const g = c.getContext('2d') as Ctx;
  const img = g.createImageData(size, size);
  const rnd = mulberry32(seed);
  // two scales of noise: fine tooth + soft mottling
  const coarse: number[] = [];
  const cs = 12;
  for (let i = 0; i < cs * cs; i++) coarse.push(rnd());
  const sampleCoarse = (x: number, y: number) => {
    const fx = (x / size) * cs;
    const fy = (y / size) * cs;
    const x0 = Math.floor(fx) % cs;
    const y0 = Math.floor(fy) % cs;
    const x1 = (x0 + 1) % cs;
    const y1 = (y0 + 1) % cs;
    const tx = fx - Math.floor(fx);
    const ty = fy - Math.floor(fy);
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = coarse[y0 * cs + x0] + (coarse[y0 * cs + x1] - coarse[y0 * cs + x0]) * sx;
    const b = coarse[y1 * cs + x0] + (coarse[y1 * cs + x1] - coarse[y1 * cs + x0]) * sx;
    return a + (b - a) * sy;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const fine = rnd();
      const m = sampleCoarse(x, y);
      const v = fine * 0.65 + m * 0.35;
      // dark speckles where tooth catches pigment, light where it skips
      const dark = v > 0.62;
      const shade = dark ? 40 : 255;
      img.data[i] = shade;
      img.data[i + 1] = shade;
      img.data[i + 2] = shade;
      img.data[i + 3] = dark ? Math.round((v - 0.62) * 150) : Math.round((0.62 - v) * 55);
    }
  }
  g.putImageData(img, 0, 0);
  grainCache = { canvas: c, key };
  return c;
}
