// Small deterministic helpers for generative painting.
// Everything that wobbles must wobble the same way every frame, so all
// randomness is seeded and keyed on stable inputs (petal index, layer, position).

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer hash → [0, 1). */
export function hash1(n: number): number {
  let x = (n | 0) * 374761393;
  x = (x ^ (x >>> 13)) * 1274126177;
  x = x ^ (x >>> 16);
  return ((x >>> 0) % 100000) / 100000;
}

/**
 * Periodic 1D value noise over a loop of `period` lattice cells.
 * t in [0, 1) maps once around the loop, so closed outlines join seamlessly.
 */
export function loopNoise(t: number, period: number, seed: number): number {
  const x = (((t % 1) + 1) % 1) * period;
  const i = Math.floor(x);
  const f = x - i;
  const a = hash1(seed * 7919 + (i % period));
  const b = hash1(seed * 7919 + ((i + 1) % period));
  const s = f * f * (3 - 2 * f);
  return a + (b - a) * s; // [0, 1)
}

/** Fractal loop noise centred on 0, roughly in [-1, 1]. */
export function loopFbm(t: number, seed: number, octaves = 3, basePeriod = 6): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += (loopNoise(t, period, seed + o * 101) * 2 - 1) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
