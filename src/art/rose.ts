/**
 * A procedurally painted rose.
 *
 * The flower is modelled as real petals in 3D — each one a cupped strip that wraps
 * around the flower's axis, tilts outward as the rose opens and curls back at the tip —
 * then projected, depth-sorted and painted with layered watercolour washes.
 * One number (`bloom`) takes it from a tight green bud to a full open rose; a second
 * (`vitality`) lets it lift its head and deepen its colour when the week is going well,
 * or rest a little when it isn't. It never wilts or dies.
 */
import { clamp, easeOut, lerp, mulberry32, smoothstep } from './noise';
import { type Pt, blobOutline, grainCanvas, wash } from './watercolor';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type V3 = [number, number, number];

export interface RosePalette {
  id: string;
  name: string;
  hue: number;
  sat: number;
  deep: number; // lightness of shadowed petal bases
  mid: number;
  light: number; // lightness of sunlit petal edges
  /** hue drift toward the petal edge, for life (e.g. pink edges going warmer) */
  edgeHueShift?: number;
}

export const ROSE_PALETTES: RosePalette[] = [
  { id: 'blush', name: 'Blush', hue: 349, sat: 58, deep: 47, mid: 73, light: 93, edgeHueShift: 10 },
  { id: 'crimson', name: 'Crimson', hue: 350, sat: 66, deep: 28, mid: 46, light: 76, edgeHueShift: 4 },
  { id: 'coral', name: 'Coral', hue: 10, sat: 72, deep: 50, mid: 72, light: 91, edgeHueShift: 18 },
  { id: 'apricot', name: 'Apricot', hue: 30, sat: 76, deep: 56, mid: 76, light: 92, edgeHueShift: 14 },
  { id: 'butter', name: 'Butter', hue: 46, sat: 80, deep: 58, mid: 78, light: 93, edgeHueShift: -6 },
  { id: 'ivory', name: 'Ivory', hue: 36, sat: 40, deep: 72, mid: 87, light: 97, edgeHueShift: 0 },
  { id: 'lilac', name: 'Lilac', hue: 288, sat: 30, deep: 50, mid: 73, light: 92, edgeHueShift: -12 },
];

export function paletteById(id: string | undefined): RosePalette {
  return ROSE_PALETTES.find((p) => p.id === id) ?? ROSE_PALETTES[0];
}

export interface RoseState {
  /** 0 = tight bud, 1 = full bloom */
  bloom: number;
  /** 0 = resting (head lowered, softer colour), 1 = thriving */
  vitality: number;
  palette: RosePalette;
  seed?: number;
  /** horizontal sway of the head in radians-ish (for animation) */
  sway?: number;
  /** 0..1 — a dramatic, temporary wilt (only for Lily's visit) */
  wilt?: number;
}

export interface RoseRenderOptions {
  quality?: 'draft' | 'full';
  grain?: boolean;
  /** soft coloured glow wash behind the flower */
  backdrop?: boolean;
  /** fade the stem into the paper at the bottom */
  fadeStem?: boolean;
  /** paint the stem and leaves only — someone has eaten the flower */
  headless?: boolean;
}

export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ---------------------------------------------------------------------------
// Colour helpers

function hsl(h: number, s: number, l: number, a = 1) {
  return `hsla(${((h % 360) + 360) % 360},${clamp(s, 0, 100).toFixed(1)}%,${clamp(l, 0, 100).toFixed(1)}%,${a})`;
}

interface Tone {
  h: number;
  s: number;
  l: number;
}

function petalTones(p: RosePalette, vitality: number) {
  const satK = lerp(0.62, 1, vitality);
  const lightLift = lerp(6, 0, vitality);
  return {
    deep: { h: p.hue - 4, s: p.sat * satK * 1.05, l: p.deep + lightLift } as Tone,
    mid: { h: p.hue, s: p.sat * satK, l: p.mid + lightLift * 0.6 } as Tone,
    light: { h: p.hue + (p.edgeHueShift ?? 0), s: p.sat * satK * 0.8, l: p.light } as Tone,
  };
}

const toneCss = (t: Tone, dl = 0, ds = 0, a = 1) => hsl(t.h, t.s + ds, t.l + dl, a);

function greenTones(vitality: number) {
  const satK = lerp(0.55, 1, vitality);
  return {
    deep: { h: 128, s: 26 * satK, l: 26 } as Tone,
    mid: { h: 108, s: 26 * satK, l: 42 } as Tone,
    light: { h: 88, s: 34 * satK, l: 66 } as Tone,
  };
}

// ---------------------------------------------------------------------------
// Flower model

interface PetalSpec {
  k: number; // 0 = innermost, 1 = outermost
  az: number;
  len: number;
  baseR: number;
  baseY: number;
  widthK: number;
  maxHalf: number;
  tiltJit: number;
  curlJit: number;
  seed: number;
}

interface SepalSpec {
  az: number;
  len: number;
  seed: number;
  jit: number;
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const specCache = new Map<number, { petals: PetalSpec[]; sepals: SepalSpec[] }>();

function specsFor(seed: number) {
  const hit = specCache.get(seed);
  if (hit) return hit;
  const rnd = mulberry32(seed * 9301 + 49297);
  const n = 25;
  const petals: PetalSpec[] = [];
  const azOffset = rnd() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1);
    petals.push({
      k,
      az: azOffset + i * GOLDEN + (rnd() - 0.5) * 0.25,
      len: lerp(0.4, 1.0, Math.pow(k, 0.75)) * (0.93 + rnd() * 0.14),
      baseR: lerp(0.02, 0.15, k),
      baseY: lerp(0.08, -0.02, k),
      widthK: lerp(0.5, 0.66, k) * (0.92 + rnd() * 0.16),
      maxHalf: lerp(1.75, 0.95, k),
      tiltJit: (rnd() - 0.5) * 0.16,
      curlJit: (rnd() - 0.5) * 0.3,
      seed: Math.floor(rnd() * 100000),
    });
  }
  const sepals: SepalSpec[] = [];
  const sOff = rnd() * Math.PI * 2;
  for (let i = 0; i < 5; i++) {
    sepals.push({ az: sOff + (i * Math.PI * 2) / 5 + (rnd() - 0.5) * 0.3, len: 0.95 + rnd() * 0.2, seed: Math.floor(rnd() * 100000), jit: rnd() - 0.5 });
  }
  const out = { petals, sepals };
  specCache.set(seed, out);
  return out;
}

/** width profile along a petal: narrow claw, broad shoulders, rounded crown */
function petalShape(u: number) {
  const rise = Math.pow(Math.sin((Math.PI / 2) * Math.min(u / 0.72, 1)), 0.75);
  const cap = u > 0.72 ? Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.72) / 0.28, 2))) : 1;
  return rise * cap;
}

function sepalShape(u: number) {
  return Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 0.9) * (1 - Math.pow(u, 3));
}

interface Camera {
  roll: number;
  nod: number;
  elev: number;
  turn: number;
  S: number; // px per world unit
  ox: number; // screen origin of head-local (0,0,0)
  oy: number;
}

function project(c: Camera, p: V3): { x: number; y: number; d: number; z: number } {
  let [x, y, z] = p;
  // turn about the flower axis
  const ct = Math.cos(c.turn);
  const st = Math.sin(c.turn);
  [x, z] = [x * ct + z * st, -x * st + z * ct];
  // roll in the picture plane (head leaning to a side)
  const cr = Math.cos(c.roll);
  const sr = Math.sin(c.roll);
  [x, y] = [x * cr - y * sr, x * sr + y * cr];
  // nod toward (+) or away from (−) the viewer
  const cn = Math.cos(c.nod);
  const sn = Math.sin(c.nod);
  [y, z] = [y * cn - z * sn, y * sn + z * cn];
  // camera elevation: we look slightly down onto the flower
  const ce = Math.cos(c.elev);
  const se = Math.sin(c.elev);
  const up = y * ce - z * se;
  const d = z * ce + y * se;
  return { x: c.ox + x * c.S, y: c.oy - up * c.S, d, z };
}

/** Same rotation chain applied to a direction (for normals). */
function rotateDir(c: Camera, v: V3): V3 {
  let [x, y, z] = v;
  const ct = Math.cos(c.turn);
  const st = Math.sin(c.turn);
  [x, z] = [x * ct + z * st, -x * st + z * ct];
  const cr = Math.cos(c.roll);
  const sr = Math.sin(c.roll);
  [x, y] = [x * cr - y * sr, x * sr + y * cr];
  const cn = Math.cos(c.nod);
  const sn = Math.sin(c.nod);
  [y, z] = [y * cn - z * sn, y * sn + z * cn];
  const ce = Math.cos(c.elev);
  const se = Math.sin(c.elev);
  return [x, y * ce - z * se, z * ce + y * se]; // [screenX, screenUp, depth]
}

interface Strip {
  /** tilt angle from the axis along the strip */
  theta: (u: number) => number;
  len: number;
  baseR: number;
  baseY: number;
  az: number;
  halfWidth: (u: number) => number; // world units
  maxHalf: number;
  roll: (u: number, v: number) => number; // extra radial offset (margin curl)
}

const M = 18;

function buildStrip(s: Strip) {
  // integrate the centre-line profile in the (radius, height) plane
  const rho = new Float32Array(M + 1);
  const yy = new Float32Array(M + 1);
  rho[0] = s.baseR;
  yy[0] = s.baseY;
  const du = 1 / M;
  for (let i = 1; i <= M; i++) {
    const th = s.theta((i - 0.5) * du);
    rho[i] = Math.max(0.004, rho[i - 1] + Math.sin(th) * s.len * du);
    yy[i] = yy[i - 1] + Math.cos(th) * s.len * du;
  }
  const point = (i: number, v: number): V3 => {
    const u = i / M;
    const r0 = rho[i];
    const half = Math.min(s.halfWidth(u) / Math.max(r0, 0.02), s.maxHalf);
    const a = s.az + v * half;
    const extra = s.roll(u, v);
    const r = r0 + extra;
    return [r * Math.sin(a), yy[i] - extra * 0.45, r * Math.cos(a)];
  };
  return { point, rho, yy };
}

interface Drawable {
  depth: number;
  draw: (ctx: Ctx) => void;
}

// ---------------------------------------------------------------------------

function wither(t: Tone, k: number, hue = 28): Tone {
  if (k <= 0) return t;
  const dh = ((hue - t.h + 540) % 360) - 180;
  return { h: t.h + dh * k * 0.55, s: t.s * (1 - k * 0.45), l: t.l - k * 7 };
}

/** Paints the rose and returns where its head is, for anything that wants to interact with it. */
export function drawRose(ctx: Ctx, area: Area, state: RoseState, opts: RoseRenderOptions = {}): { head: { x: number; y: number } } {
  const quality = opts.quality ?? 'full';
  const layers = quality === 'full' ? 4 : 2;
  const samples = quality === 'full' ? 80 : 52;
  const seed = state.seed ?? 3;
  const bloom = clamp(state.bloom);
  const vit = clamp(state.vitality);
  const wilt = clamp(state.wilt ?? 0);
  const pal = state.palette;
  const fresh = petalTones(pal, vit * (1 - wilt * 0.6));
  const tones = { deep: wither(fresh.deep, wilt), mid: wither(fresh.mid, wilt), light: wither(fresh.light, wilt) };
  const freshGreens = greenTones(vit * (1 - wilt * 0.5));
  const greens = { deep: wither(freshGreens.deep, wilt * 0.7, 55), mid: wither(freshGreens.mid, wilt * 0.7, 55), light: wither(freshGreens.light, wilt * 0.7, 55) };
  const { petals, sepals } = specsFor(seed);
  const { x: ax, y: ay, w, h } = area;

  const unit = Math.min(w, h * 0.78);
  const headScale = lerp(0.6, 1, smoothstep(0, 0.85, bloom));
  const S = unit * 0.235 * headScale;
  const px = unit / 400; // a "pixel" at a 400px reference size, for wobble amplitudes

  // posture: a thriving rose lifts its face to you; a resting one leans away a little
  const rest = Math.max(1 - vit, wilt);
  const side = seed % 2 === 0 ? 1 : -1;
  const sway = state.sway ?? 0;
  const roll = side * (0.06 + rest * 0.42 + wilt * 0.75) + sway * 0.6;
  const nod = lerp(0.14, -0.12, rest) * smoothstep(0.1, 0.7, bloom) + lerp(0.0, 0.05, 1 - bloom) - wilt * 0.35;

  const baseX = ax + w * 0.5;
  const baseY = ay + h * 0.995;
  const headX = ax + w * 0.5 + side * rest * unit * 0.06 + side * wilt * unit * 0.1 + sway * unit * 0.12;
  const headY = ay + h * lerp(0.4, 0.36, bloom) + rest * unit * 0.07 + wilt * unit * 0.16;

  const elev = lerp(0.24, 0.56, smoothstep(0.25, 1, bloom));
  const cam: Camera = { roll, nod, elev, turn: seed * 0.37, S, ox: headX, oy: headY };

  if (opts.backdrop) paintBackdrop(ctx, cam, unit, pal, bloom, vit, seed);

  // --- stem ---------------------------------------------------------------
  const neck = project(cam, [0, -0.2, 0]);
  const stemTop: Pt = [neck.x, neck.y];
  const stemBot: Pt = [baseX, baseY];
  const stemLen = stemBot[1] - stemTop[1];
  const c1: Pt = [stemBot[0] - side * unit * 0.035, stemBot[1] - stemLen * 0.38];
  const c2: Pt = [stemTop[0] - side * unit * (0.02 + rest * 0.08) - Math.sin(roll) * stemLen * 0.25, stemTop[1] + stemLen * 0.32];
  const bez = (t: number): Pt => {
    const mt = 1 - t;
    return [
      mt * mt * mt * stemBot[0] + 3 * mt * mt * t * c1[0] + 3 * mt * t * t * c2[0] + t * t * t * stemTop[0],
      mt * mt * mt * stemBot[1] + 3 * mt * mt * t * c1[1] + 3 * mt * t * t * c2[1] + t * t * t * stemTop[1],
    ];
  };
  const bezTan = (t: number): Pt => {
    const a = bez(Math.max(0, t - 0.005));
    const b = bez(Math.min(1, t + 0.005));
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };

  // leaves sit behind/beside the stem; draw the far one first
  const leafScale = lerp(0.62, 1, smoothstep(0, 0.6, bloom)) * unit;
  const leafDroop = Math.max(rest * 0.55, wilt * 0.95);
  paintLeafCluster(ctx, bez, bezTan, 0.34, -side, leafScale * 0.95, leafDroop, greens, seed + 11, px, layers, samples);
  paintStem(ctx, bez, bezTan, S, unit, greens, seed, px, layers, opts.fadeStem ?? true, stemBot[1]);
  paintLeafCluster(ctx, bez, bezTan, 0.56, side, leafScale * 0.82, leafDroop, greens, seed + 23, px, layers, samples);

  const headAt = project(cam, [0, 0.22, 0]);
  const head = { x: headAt.x, y: headAt.y };
  if (opts.headless) {
    if (opts.grain !== false) applyGrain(ctx, area, unit);
    return { head };
  }

  // --- flower head ----------------------------------------------------------
  const items: Drawable[] = [];
  const lightDir: V3 = normalize([-0.45, 0.75, 0.45]);
  const centreP = project(cam, [0, lerp(0.18, 0.3, bloom), 0]);
  const centre: Pt = [centreP.x, centreP.y];

  // receptacle (hip) — hidden beneath the petals once the flower is open
  if (bloom < 0.7) {
    const c = project(cam, [0, -0.09, 0]);
    const rx = S * 0.15;
    const ry = S * 0.14;
    const grad = ctx.createLinearGradient(c.x - rx, c.y - ry, c.x + rx, c.y + ry);
    grad.addColorStop(0, toneCss(greens.light, -6));
    grad.addColorStop(1, toneCss(greens.deep, 4));
    wash(ctx, blobOutline(c.x, c.y, rx, ry, seed + 5, 0.08, 24), { fill: grad, seed: seed + 5, amp: 1.2 * px, layers, samples: 40, edge: { color: toneCss(greens.deep, -6), alpha: 0.35, width: 0.9 * px } });
  }

  // sepals
  const sepalOpen = smoothstep(0.04, 0.42, bloom);
  for (const sp of sepals) {
    const strip = buildStrip({
      theta: (u) => {
        const closed = lerp(0.34, -0.42, u);
        const open = lerp(1.5, 2.55 + sp.jit * 0.3, Math.pow(u, 0.8));
        return lerp(closed, open, sepalOpen);
      },
      len: lerp(0.62, 0.5, sepalOpen) * sp.len,
      baseR: 0.16,
      baseY: -0.06,
      az: sp.az,
      halfWidth: (u) => 0.24 * sepalShape(u) * lerp(1.0, 0.62, sepalOpen),
      maxHalf: 0.8,
      roll: () => 0,
    });
    const sepal = makeSurface(cam, strip.point, sp.seed, lightDir, centre, (facingIn, light) => {
      const base = facingIn ? greens.deep : greens.mid;
      return {
        stops: [
          [0, toneCss(base, -2 + light * 6)],
          [1, toneCss(greens.light, -10 + light * 8)],
        ],
        edge: toneCss(greens.deep, -8),
      };
    }, px, layers, 48, 0.95, null);
    sepal.depth -= sepalOpen * 0.8; // once reflexed, sepals sit beneath the flower
    items.push(sepal);
  }

  // petals
  for (const pt of petals) {
    const k = pt.k;
    const p = smoothstep(0, 1, (bloom - (1 - k) * 0.38) / 0.62);
    const L = pt.len * lerp(0.86, 1, p);
    const strip = buildStrip({
      theta: (u) => {
        const closed = lerp(0.3 + 0.12 * k, -0.5 + 0.08 * k, u) + pt.tiltJit * 0.4;
        const o0 = lerp(0.08, 0.9, Math.pow(k, 1.45)) + pt.tiltJit;
        const o1 = lerp(-0.34, 1.9, Math.pow(k, 2.2)) + pt.curlJit * k;
        const open = o0 + (o1 - o0) * Math.pow(u, 1.6);
        return lerp(closed, open, p);
      },
      len: L,
      baseR: pt.baseR,
      baseY: pt.baseY,
      az: pt.az,
      halfWidth: (u) => pt.widthK * L * petalShape(u),
      maxHalf: pt.maxHalf,
      roll: (u, v) => p * Math.pow(k, 1.3) * 0.32 * L * v * v * smoothstep(0.35, 1, u),
    });
    const innerShade = 1 - k; // the heart of a rose sits in its own shadow
    items.push(makeSurface(cam, strip.point, pt.seed, lightDir, centre, (facingIn, light) => {
      const dl = light * 9 - innerShade * 8 - (facingIn ? 3 : 0);
      const ds = facingIn ? 4 : -8;
      return {
        stops: [
          [0, toneCss(tones.deep, dl - 3 - innerShade * 5, ds - 2)],
          [0.38, toneCss(tones.mid, dl - 2, ds)],
          [0.8, toneCss(tones.light, dl * 0.4 - 2, ds * 0.5)],
          [1, toneCss(tones.light, 3, -6)],
        ],
        edge: toneCss(tones.deep, -10 - innerShade * 6, 4),
        mottle: [toneCss(tones.deep, -2, 6), toneCss(tones.light, 4)],
      };
    }, px, layers, samples, lerp(0.86, 0.95, k), S));
  }

  items.sort((a, b) => a.depth - b.depth);
  for (const it of items) it.draw(ctx);

  if (opts.grain !== false) applyGrain(ctx, area, unit);
  return { head };
}

function normalize(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

type ToneFn = (facingIn: boolean, light: number) => { stops: [number, string][]; edge: string; mottle?: string[] };

/** Turn a parametric strip into a depth-sorted painted shape. */
function makeSurface(
  cam: Camera,
  point: (i: number, v: number) => V3,
  seed: number,
  lightDir: V3,
  centre: Pt,
  toneFn: ToneFn,
  px: number,
  layers: number,
  samples: number,
  bodyAlpha: number,
  headS: number | null,
): Drawable {
  const outline: Pt[] = [];
  let depthSum = 0;
  let count = 0;
  for (let i = 1; i <= M; i++) {
    const q = project(cam, point(i, -1));
    outline.push([q.x, q.y]);
    depthSum += q.z;
    count++;
  }
  for (let i = M; i >= 1; i--) {
    const q = project(cam, point(i, 1));
    outline.push([q.x, q.y]);
    depthSum += q.z;
    count++;
  }
  // close at the claw
  const claw = project(cam, point(0, 0));
  outline.push([claw.x, claw.y]);

  // facing: compare the outward normal at the petal's middle with the view direction
  const mi = Math.round(M * 0.55);
  const P = point(mi, 0);
  const Pu = point(mi + 1, 0);
  const Pv = point(mi, 0.2);
  const du: V3 = [Pu[0] - P[0], Pu[1] - P[1], Pu[2] - P[2]];
  const dv: V3 = [Pv[0] - P[0], Pv[1] - P[1], Pv[2] - P[2]];
  let n = normalize([du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]]);
  const radial: V3 = normalize([P[0], 0, P[2]]);
  if (n[0] * radial[0] + n[2] * radial[2] < 0) n = [-n[0], -n[1], -n[2]];
  const nv = rotateDir(cam, n);
  const facingIn = nv[2] < 0; // outward normal points away → we see the inner face
  const visible: V3 = facingIn ? [-nv[0], -nv[1], -nv[2]] : nv;
  const light = clamp(visible[0] * lightDir[0] + visible[1] * lightDir[1] + visible[2] * lightDir[2], -1, 1);

  const depth = depthSum / count;
  const { stops, edge, mottle } = toneFn(facingIn, light);

  // Shade outward from the heart of the flower: deep in the centre, light at each rim.
  let reach = 0;
  for (const [x, y] of outline) reach = Math.max(reach, Math.hypot(x - centre[0], y - centre[1]));
  reach = Math.max(reach, 4);
  let gradFn: (g: Ctx) => CanvasGradient;
  if (headS === null) {
    const baseP = project(cam, point(1, 0));
    const tipP = project(cam, point(M, 0));
    gradFn = (g) => g.createLinearGradient(baseP.x, baseP.y, tipP.x, tipP.y);
  } else {
    gradFn = (g) => g.createRadialGradient(centre[0], centre[1], reach * 0.04, centre[0], centre[1], reach * 1.02);
  }

  return {
    depth,
    draw: (g) => {
      const grad = gradFn(g);
      for (const [o, c] of stops) grad.addColorStop(o, c);
      wash(g, outline, {
        fill: grad,
        seed,
        amp: 1.7 * px,
        layers,
        samples,
        bodyAlpha,
        glazeAlpha: 0.12,
        edge: { color: edge, alpha: 0.3, width: 1.0 * px },
        mottle: mottle && layers > 2 ? { colors: mottle, count: 3, alpha: 0.22, size: (headS ?? 40) * 0.28 } : undefined,
      });
    },
  };
}

// ---------------------------------------------------------------------------

function paintStem(ctx: Ctx, bez: (t: number) => Pt, tan: (t: number) => Pt, S: number, unit: number, greens: ReturnType<typeof greenTones>, seed: number, px: number, layers: number, fade: boolean, bottomY: number) {
  const wBase = unit * 0.017;
  const wTop = Math.max(unit * 0.012, S * 0.05);
  const left: Pt[] = [];
  const right: Pt[] = [];
  const N = 26;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = bez(t);
    const d = tan(t);
    const nx = -d[1];
    const ny = d[0];
    const hw = lerp(wBase, wTop, t) * 0.5;
    left.push([p[0] + nx * hw, p[1] + ny * hw]);
    right.push([p[0] - nx * hw, p[1] - ny * hw]);
  }
  const outline = [...left, ...right.reverse()];
  const top = bez(1);
  ctx.save();
  const grad = ctx.createLinearGradient(0, bottomY, 0, top[1]);
  if (fade) {
    grad.addColorStop(0, toneCss(greens.mid, 6, 0, 0));
    grad.addColorStop(0.2, toneCss(greens.mid, 2, 0, 0.9));
  } else grad.addColorStop(0, toneCss(greens.mid, 2));
  grad.addColorStop(0.7, toneCss(greens.mid, -2));
  grad.addColorStop(1, toneCss(greens.deep, 6));
  wash(ctx, outline, { fill: grad, seed: seed + 77, amp: 0.8 * px, layers, samples: 90, bodyAlpha: 0.92, edge: { color: toneCss(greens.deep, -4, 0, fade ? 0.8 : 1), alpha: 0.3, width: 0.8 * px } });

  // shaded side of the stem
  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = toneCss(greens.deep, -6);
  ctx.lineWidth = wBase * 0.35;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 4; i <= N; i++) {
    const t = i / N;
    const p = bez(t);
    const d = tan(t);
    const hw = lerp(wBase, wTop, t) * 0.28;
    const q: Pt = [p[0] + d[1] * hw, p[1] - d[0] * hw];
    if (i === 4) ctx.moveTo(q[0], q[1]);
    else ctx.lineTo(q[0], q[1]);
  }
  ctx.stroke();
  ctx.restore();

  // thorns: small hooked triangles, alternating sides
  const rnd = mulberry32(seed + 404);
  const ts = [0.26, 0.43, 0.6, 0.76];
  ts.forEach((t0, i) => {
    const t = t0 + (rnd() - 0.5) * 0.05;
    const p = bez(t);
    const d = tan(t);
    const s = i % 2 === 0 ? 1 : -1;
    const hw = lerp(wBase, wTop, t) * 0.5;
    const nx = -d[1] * s;
    const ny = d[0] * s;
    const len = unit * (0.022 + rnd() * 0.008);
    const bw = unit * 0.014;
    const b1: Pt = [p[0] + nx * hw * 0.8 - d[0] * bw * 0.6, p[1] + ny * hw * 0.8 - d[1] * bw * 0.6];
    const b2: Pt = [p[0] + nx * hw * 0.8 + d[0] * bw * 0.5, p[1] + ny * hw * 0.8 + d[1] * bw * 0.5];
    const tip: Pt = [p[0] + nx * (hw + len) + d[0] * len * 0.55, p[1] + ny * (hw + len) + d[1] * len * 0.55];
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = hsl(18, 28, 38);
    ctx.beginPath();
    ctx.moveTo(b1[0], b1[1]);
    ctx.quadraticCurveTo(p[0] + nx * (hw + len * 0.55), p[1] + ny * (hw + len * 0.55), tip[0], tip[1]);
    ctx.quadraticCurveTo(p[0] + nx * (hw + len * 0.3) + d[0] * len * 0.5, p[1] + ny * (hw + len * 0.3) + d[1] * len * 0.5, b2[0], b2[1]);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });
}

function leafletOutline(len: number, width: number, seed: number): Pt[] {
  // ovate leaflet with fine serration, midrib along +x
  const pts: Pt[] = [];
  const n = 26;
  const teeth = 9;
  const rnd = mulberry32(seed);
  const tilt = (rnd() - 0.5) * 0.1;
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i <= n; i++) {
      const t = side === 0 ? i / n : 1 - i / n;
      const hw = width * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.85)), 0.85);
      const saw = ((t * teeth) % 1) * 0.11 * width * Math.sin(Math.PI * t);
      const y = (hw + saw) * (side === 0 ? -1 : 1) + tilt * t * len;
      pts.push([t * len, y]);
    }
  }
  return pts;
}

function paintLeafCluster(ctx: Ctx, bez: (t: number) => Pt, tan: (t: number) => Pt, t: number, side: number, scale: number, droop: number, greens: ReturnType<typeof greenTones>, seed: number, px: number, layers: number, samples: number) {
  const p = bez(t);
  const d = tan(t);
  const rnd = mulberry32(seed);
  // stalk leaves the stem upward-outward
  const stemAngle = Math.atan2(d[1], d[0]); // pointing up the stem (negative y)
  const out = stemAngle + side * (1.0 + droop * 0.6 + (rnd() - 0.5) * 0.2);
  const stalkLen = scale * 0.2;
  const sx = p[0] + Math.cos(out) * stalkLen;
  const sy = p[1] + Math.sin(out) * stalkLen + droop * scale * 0.05;

  ctx.save();
  ctx.strokeStyle = toneCss(greens.mid, -6);
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = Math.max(1, scale * 0.008);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  ctx.quadraticCurveTo(p[0] + Math.cos(out - side * 0.2) * stalkLen * 0.6, p[1] + Math.sin(out - side * 0.2) * stalkLen * 0.6, sx, sy);
  ctx.stroke();
  ctx.restore();

  const leaflets: Array<{ ang: number; at: Pt; len: number; wid: number; s: number }> = [];
  // two lateral leaflets near the end of the stalk, one terminal
  const mid: Pt = [p[0] + Math.cos(out) * stalkLen * 0.62, p[1] + Math.sin(out) * stalkLen * 0.62];
  leaflets.push({ ang: out - side * 0.95 + droop * 0.4 * side, at: mid, len: scale * 0.16, wid: scale * 0.055, s: seed + 1 });
  leaflets.push({ ang: out + side * 0.85 + droop * 0.5 * side, at: mid, len: scale * 0.15, wid: scale * 0.05, s: seed + 2 });
  leaflets.push({ ang: out + droop * 0.35 * side, at: [sx, sy], len: scale * 0.2, wid: scale * 0.07, s: seed + 3 });

  for (const lf of leaflets) {
    const local = leafletOutline(lf.len, lf.wid, lf.s);
    const ca = Math.cos(lf.ang);
    const sa = Math.sin(lf.ang);
    const outline: Pt[] = local.map(([x, y]) => [lf.at[0] + x * ca - y * sa, lf.at[1] + x * sa + y * ca]);
    const tip: Pt = [lf.at[0] + lf.len * ca, lf.at[1] + lf.len * sa];
    const grad = ctx.createLinearGradient(lf.at[0], lf.at[1], tip[0], tip[1]);
    grad.addColorStop(0, toneCss(greens.mid, -4));
    grad.addColorStop(0.6, toneCss(greens.mid, 6));
    grad.addColorStop(1, toneCss(greens.light, -8));
    wash(ctx, outline, { fill: grad, seed: lf.s, amp: 1.3 * px, layers, samples: Math.round(samples * 0.8), bodyAlpha: 0.86, edge: { color: toneCss(greens.deep, -2), alpha: 0.32, width: 0.9 * px } });
    // midrib and a few veins
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = toneCss(greens.light, 4);
    ctx.lineWidth = Math.max(0.6, lf.len * 0.025);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(lf.at[0] + ca * lf.len * 0.05, lf.at[1] + sa * lf.len * 0.05);
    ctx.lineTo(lf.at[0] + ca * lf.len * 0.9, lf.at[1] + sa * lf.len * 0.9);
    ctx.stroke();
    ctx.globalAlpha = 0.18;
    ctx.lineWidth = Math.max(0.4, lf.len * 0.012);
    for (let v = 1; v <= 4; v++) {
      const f = v / 5;
      const bx = lf.at[0] + ca * lf.len * f;
      const by = lf.at[1] + sa * lf.len * f;
      for (const s of [-1, 1]) {
        const ex = bx + ca * lf.len * 0.12 - sa * s * lf.wid * 0.7;
        const ey = by + sa * lf.len * 0.12 + ca * s * lf.wid * 0.7;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function paintBackdrop(ctx: Ctx, cam: Camera, unit: number, pal: RosePalette, bloom: number, vit: number, seed: number) {
  const r = unit * lerp(0.3, 0.44, easeOut(bloom));
  const cx = cam.ox;
  const cy = cam.oy - unit * 0.02;
  ctx.save();
  const g1 = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.2);
  g1.addColorStop(0, hsl(pal.hue + 10, pal.sat * 0.7, 90, 0.55 * lerp(0.6, 1, vit)));
  g1.addColorStop(1, hsl(pal.hue + 10, pal.sat * 0.5, 94, 0));
  wash(ctx, blobOutline(cx, cy, r * 1.15, r, seed + 900, 0.2, 36), { fill: g1, seed: seed + 900, amp: unit * 0.008, layers: 3, bodyAlpha: 0.7, glazeAlpha: 0.18 });
  const g2 = ctx.createRadialGradient(cx - r * 0.4, cy + r * 0.6, 0, cx - r * 0.4, cy + r * 0.6, r);
  g2.addColorStop(0, hsl(100, 22, 86, 0.4));
  g2.addColorStop(1, hsl(100, 22, 90, 0));
  wash(ctx, blobOutline(cx - r * 0.4, cy + r * 0.6, r * 0.9, r * 0.7, seed + 901, 0.22, 30), { fill: g2, seed: seed + 901, amp: unit * 0.006, layers: 2, bodyAlpha: 0.6, glazeAlpha: 0.15 });
  ctx.restore();
}

function applyGrain(ctx: Ctx, area: Area, unit: number) {
  try {
    const grain = grainCanvas();
    const pat = ctx.createPattern(grain as CanvasImageSource, 'repeat');
    if (!pat) return;
    const s = Math.max(0.75, unit / 300);
    pat.setTransform?.(new DOMMatrix([s, 0, 0, s, 0, 0]));
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = 0.38;
    ctx.fillStyle = pat;
    ctx.fillRect(area.x, area.y, area.w, area.h);
    ctx.restore();
  } catch {
    /* grain is decoration only */
  }
}
