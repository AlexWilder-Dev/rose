/**
 * The weekly "bloom" card: a short painted animation of the week's rose opening,
 * the score counting up and each habit's week appearing as little dabs of paint.
 * The same frame renderer drives the live preview, the still image and the video,
 * so what she sees is exactly what she shares.
 */
import { clamp, easeInOut, easeOut, lerp, mulberry32, smoothstep } from '../art/noise';
import { drawRose, type RosePalette } from '../art/rose';
import { blobOutline, grainCanvas, wash } from '../art/watercolor';
import type { DayState } from '../lib/types';

export interface CardHabit {
  emoji: string;
  name: string;
  color: { base: string; deep: string };
  days: DayState[];
}

export interface CardData {
  eyebrow: string;
  weekLabel: string;
  score: number;
  word: string;
  line: string;
  bloom: number;
  vitality: number;
  palette: RosePalette;
  seed: number;
  habits: CardHabit[];
  dayLetters: string[];
}

export const CARD_W = 1080;
export const CARD_H = 1920;
export const DURATION = 7;
export const FPS = 30;

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

const DISPLAY = '"Fraunces Variable", "Iowan Old Style", Georgia, serif';
const UI = '"Figtree Variable", -apple-system, "Segoe UI", sans-serif';

function makeCanvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export async function ensureFonts() {
  try {
    await Promise.all([
      document.fonts.load(`380 120px ${DISPLAY}`),
      document.fonts.load(`italic 380 64px ${DISPLAY}`),
      document.fonts.load(`600 30px ${UI}`),
      document.fonts.load(`500 30px ${UI}`),
    ]);
  } catch {
    /* fall back to system fonts */
  }
}

const bgCache = new WeakMap<CardData, AnyCanvas>();
let roseLayer: AnyCanvas | null = null;

/** Paper, soft washes and tooth — painted once per card. */
function background(data: CardData, w: number, h: number): AnyCanvas {
  const hit = bgCache.get(data);
  if (hit && hit.width === w) return hit;
  const c = makeCanvas(w, h);
  const g = c.getContext('2d') as Ctx;
  const s = w / CARD_W;
  g.fillStyle = '#f8f2ea';
  g.fillRect(0, 0, w, h);
  const p = data.palette;
  const blobs: Array<[number, number, number, number, string, number]> = [
    [0.82, 0.08, 0.55, 0.32, `hsla(${p.hue + 12}, 70%, 86%, 0.55)`, 11],
    [0.12, 0.2, 0.5, 0.26, 'hsla(42, 75%, 86%, 0.45)', 12],
    [0.5, 0.36, 0.62, 0.3, `hsla(${p.hue}, 60%, 90%, 0.6)`, 13],
    [0.18, 0.92, 0.6, 0.22, 'hsla(105, 30%, 85%, 0.45)', 14],
    [0.9, 0.82, 0.45, 0.2, 'hsla(270, 35%, 88%, 0.4)', 15],
  ];
  for (const [x, y, rx, ry, col, seed] of blobs) {
    const cx = x * w;
    const cy = y * h;
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, Math.min(rx * w, ry * h) * 1.05);
    grad.addColorStop(0, col);
    grad.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
    wash(g, blobOutline(cx, cy, rx * w, ry * h, seed, 0.25, 40), { fill: grad, seed, amp: 14 * s, layers: 3, bodyAlpha: 0.8, glazeAlpha: 0.2 });
  }
  try {
    const pat = g.createPattern(grainCanvas() as CanvasImageSource, 'repeat');
    if (pat) {
      pat.setTransform?.(new DOMMatrix([1.6 * s, 0, 0, 1.6 * s, 0, 0]));
      g.globalAlpha = 0.28;
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = pat;
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
  } catch {
    /* decoration */
  }
  bgCache.set(data, c);
  return c;
}

function petalPath(g: Ctx, x: number, y: number, size: number, rot: number) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.beginPath();
  g.moveTo(0, -size);
  g.bezierCurveTo(size * 0.7, -size * 0.8, size * 0.75, size * 0.1, 0, size);
  g.bezierCurveTo(-size * 0.75, size * 0.1, -size * 0.7, -size * 0.8, 0, -size);
  g.restore();
}

function fallingPetals(g: Ctx, t: number, data: CardData, w: number, h: number) {
  if (data.score < 35) return;
  const count = data.score >= 75 ? 16 : 9;
  const rnd = mulberry32(data.seed * 17 + 3);
  const s = w / CARD_W;
  for (let i = 0; i < count; i++) {
    const start = 1.8 + rnd() * 4;
    const speed = 160 + rnd() * 120;
    const x0 = (0.12 + rnd() * 0.76) * w;
    const size = (10 + rnd() * 9) * s;
    const phase = rnd() * Math.PI * 2;
    const lt = t - start;
    if (lt < 0) continue;
    const y = 0.22 * h + lt * speed * s;
    if (y > h * 0.98) continue;
    const x = x0 + Math.sin(lt * 1.6 + phase) * 40 * s;
    const a = Math.min(1, lt * 2) * (1 - smoothstep(h * 0.8, h * 0.98, y)) * 0.75;
    g.globalAlpha = a;
    g.fillStyle = `hsl(${data.palette.hue + (i % 3) * 6}, ${data.palette.sat}%, ${data.palette.mid + (i % 2) * 8}%)`;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    petalPath(g, x, y, size, lt * 1.3 + phase);
    g.fill();
    g.restore();
  }
  g.globalAlpha = 1;
}

function text(g: Ctx, str: string, x: number, y: number, font: string, color: string, alpha: number, align: CanvasTextAlign = 'center', spacing = 0) {
  if (alpha <= 0.001) return;
  g.save();
  g.globalAlpha = alpha;
  g.font = font;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  if (spacing && 'letterSpacing' in g) (g as CanvasRenderingContext2D).letterSpacing = `${spacing}px`;
  g.fillText(str, x, y);
  g.restore();
}

function dot(g: Ctx, x: number, y: number, r: number, state: DayState, c: CardHabit['color'], seed: number) {
  if (state === 'done' || state === 'partial') {
    g.globalAlpha = state === 'done' ? 1 : 0.5;
    const grad = g.createRadialGradient(x - r * 0.2, y - r * 0.25, 0, x, y, r * 1.1);
    grad.addColorStop(0, c.base);
    grad.addColorStop(0.75, c.base);
    grad.addColorStop(1, c.deep);
    wash(g, blobOutline(x, y, r, r, seed, 0.12, 16), { fill: grad, seed, amp: r * 0.08, layers: 2, bodyAlpha: 0.9, samples: 32, edge: { color: c.deep, alpha: 0.35, width: 1.4 } });
    g.globalAlpha = 1;
  } else if (state === 'missed' || state === 'open') {
    g.globalAlpha = 0.35;
    g.strokeStyle = '#8a7a7e';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, y, r * 0.8, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 1;
  } else {
    g.globalAlpha = 0.25;
    g.fillStyle = '#8a7a7e';
    g.beginPath();
    g.arc(x, y, r * 0.22, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
  }
}

/** Draw the card at time `t` seconds (t ≥ DURATION gives the final still). */
export function drawCardFrame(g: Ctx, t: number, data: CardData, w = CARD_W, h = CARD_H, quality: 'draft' | 'full' = 'full') {
  const s = w / CARD_W;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(background(data, w, h) as CanvasImageSource, 0, 0);

  const ink = '#3b2f33';
  const ink2 = '#7a6a6e';

  // heading
  const head = smoothstep(0.1, 0.9, t);
  text(g, data.eyebrow.toUpperCase(), w / 2, 176 * s, `650 ${30 * s}px ${UI}`, ink2, head, 'center', 7 * s);
  text(g, data.weekLabel, w / 2, (262 - 10 * (1 - head)) * s, `380 ${74 * s}px ${DISPLAY}`, ink, head);

  // the rose opens
  const grow = easeInOut(clamp((t - 0.35) / 3.1));
  const bloom = lerp(0, data.bloom, grow);
  const vitality = lerp(Math.min(1, data.vitality + 0.2), data.vitality, grow);
  // painted on its own layer so its granulation doesn't touch the paper around it
  const rw = Math.round(840 * s);
  const rh = Math.round(930 * s);
  if (!roseLayer || roseLayer.width !== rw || roseLayer.height !== rh) roseLayer = makeCanvas(rw, rh);
  const rg = roseLayer.getContext('2d') as Ctx;
  rg.setTransform(1, 0, 0, 1, 0, 0);
  rg.clearRect(0, 0, rw, rh);
  drawRose(rg, { x: 0, y: 0, w: rw, h: rh }, { bloom, vitality, palette: data.palette, seed: data.seed, sway: Math.sin(t * 1.1) * 0.035 }, { quality: t > 3.5 || quality === 'full' ? quality : 'draft', backdrop: true, grain: true });
  g.drawImage(roseLayer as CanvasImageSource, Math.round(120 * s), Math.round(236 * s));

  fallingPetals(g, t, data, w, h);

  // score
  const sc = Math.round(data.score * easeOut(clamp((t - 0.9) / 2.5)));
  const scoreAlpha = smoothstep(0.8, 1.3, t);
  text(g, String(sc), w / 2, 1318 * s, `360 ${190 * s}px ${DISPLAY}`, ink, scoreAlpha);
  const wa = smoothstep(3.0, 3.6, t);
  text(g, data.word, w / 2, (1404 + 12 * (1 - wa)) * s, `italic 380 ${60 * s}px ${DISPLAY}`, '#b25a72', wa);
  text(g, data.line, w / 2, 1460 * s, `500 ${30 * s}px ${UI}`, ink2, smoothstep(3.2, 3.8, t));

  // habit dabs
  const rows = data.habits.slice(0, data.habits.length > 5 ? 4 : 5);
  const rowH = 58 * s;
  const r = 16 * s;
  const gap = 54 * s;
  const gridW = 64 * s + gap * 7;
  const x0 = (w - gridW) / 2;
  const y0 = 1556 * s;
  const la = smoothstep(3.3, 3.8, t);
  if (rows.length) {
    data.dayLetters.forEach((l, i) => text(g, l, x0 + 64 * s + gap * i + gap / 2, y0 - 4 * s, `650 ${22 * s}px ${UI}`, ink2, la * 0.85));
  }
  rows.forEach((hb, ri) => {
    const a = smoothstep(3.4 + ri * 0.14, 3.85 + ri * 0.14, t);
    if (a <= 0) return;
    const y = y0 + 30 * s + ri * rowH;
    g.globalAlpha = a;
    text(g, hb.emoji, x0 + 24 * s, y + 12 * s, `${34 * s}px ${UI}`, ink, a);
    hb.days.forEach((d, di) => {
      g.globalAlpha = a;
      dot(g, x0 + 64 * s + gap * di + gap / 2, y, r * (0.6 + 0.4 * a), d, hb.color, data.seed + ri * 13 + di);
    });
    g.globalAlpha = 1;
  });
  if (data.habits.length > rows.length) {
    text(g, `+ ${data.habits.length - rows.length} more`, w / 2, y0 + 30 * s + rows.length * rowH + 10 * s, `500 ${24 * s}px ${UI}`, ink2, smoothstep(4.2, 4.6, t));
  }

  // signature
  text(g, 'Rose · gentle habits, in bloom', w / 2, 1868 * s, `600 ${24 * s}px ${UI}`, ink2, smoothstep(3.9, 4.5, t) * 0.75, 'center', 2 * s);
}

export async function renderStill(data: CardData): Promise<Blob> {
  await ensureFonts();
  const c = makeCanvas(CARD_W, CARD_H);
  const g = c.getContext('2d') as Ctx;
  drawCardFrame(g, DURATION, data, CARD_W, CARD_H, 'full');
  if (c instanceof HTMLCanvasElement) return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), 'image/png'));
  return c.convertToBlob({ type: 'image/png' });
}

export interface VideoResult {
  blob: Blob;
  mime: string;
  ext: string;
}

/** Render every frame offline and encode an MP4 with WebCodecs; fall back to real-time recording. */
export async function renderVideo(data: CardData, onProgress: (p: number) => void, signal?: AbortSignal): Promise<VideoResult> {
  await ensureFonts();
  const mb = await import('mediabunny');
  const fullHd = await mb.canEncodeVideo('avc', { width: CARD_W, height: CARD_H, quality: mb.QUALITY_HIGH }).catch(() => false);
  const scale = fullHd ? 1 : 0.6667;
  const w = Math.round((CARD_W * scale) / 2) * 2;
  const h = Math.round((CARD_H * scale) / 2) * 2;
  const okSmall = fullHd || (await mb.canEncodeVideo('avc', { width: w, height: h, quality: mb.QUALITY_HIGH }).catch(() => false));

  if (okSmall) {
    const canvas = makeCanvas(w, h);
    const g = canvas.getContext('2d') as Ctx;
    const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new mb.BufferTarget() });
    const source = new mb.CanvasSource(canvas, { codec: 'avc', quality: mb.QUALITY_HIGH, keyFrameInterval: 2 });
    output.addVideoTrack(source, { frameRate: FPS });
    await output.start();
    const frames = DURATION * FPS;
    for (let i = 0; i < frames; i++) {
      if (signal?.aborted) {
        await output.cancel();
        throw new DOMException('Aborted', 'AbortError');
      }
      drawCardFrame(g, i / FPS, data, w, h, i > frames - 2 ? 'full' : 'draft');
      await source.add(i / FPS, 1 / FPS);
      if (i % 6 === 0) {
        onProgress(i / frames);
        await new Promise((r) => setTimeout(r, 0)); // let the UI breathe
      }
    }
    await output.finalize();
    onProgress(1);
    const buf = (output.target as InstanceType<typeof mb.BufferTarget>).buffer!;
    return { blob: new Blob([buf], { type: 'video/mp4' }), mime: 'video/mp4', ext: 'mp4' };
  }
  return recordRealtime(data, onProgress, signal);
}

async function recordRealtime(data: CardData, onProgress: (p: number) => void, signal?: AbortSignal): Promise<VideoResult> {
  if (typeof MediaRecorder === 'undefined') throw new Error('Video isn’t supported on this device');
  const w = 720;
  const h = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
  const mime = types.find((t) => MediaRecorder.isTypeSupported(t));
  if (!mime) throw new Error('Video isn’t supported on this device');
  const stream = canvas.captureStream(FPS);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((res) => (rec.onstop = () => res()));
  drawCardFrame(g, 0, data, w, h, 'draft');
  rec.start(250);
  const t0 = performance.now();
  await new Promise<void>((res) => {
    const step = () => {
      const t = (performance.now() - t0) / 1000;
      if (signal?.aborted || t > DURATION) return res();
      drawCardFrame(g, t, data, w, h, 'draft');
      onProgress(t / DURATION);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  rec.stop();
  await done;
  stream.getTracks().forEach((tr) => tr.stop());
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const base = mime.split(';')[0];
  return { blob: new Blob(chunks, { type: base }), mime: base, ext: base.includes('mp4') ? 'mp4' : 'webm' };
}

/** Share through the system sheet if possible, otherwise download. */
export async function shareOrSave(blob: Blob, filename: string, title: string, text: string): Promise<'shared' | 'saved' | 'cancelled'> {
  const file = new File([blob], filename, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title, text });
      return 'shared';
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}
