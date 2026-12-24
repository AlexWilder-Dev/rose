import { useStore } from './store';

// A soft, synthesised chime: no audio files, respects the ringer switch on iOS
// (via the "ambient" audio session) and never plays when sounds are off.
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (!useStore.getState().settings.sound) return null;
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = 'ambient';
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function bell(ac: AudioContext, freq: number, at: number, gain: number, decay: number) {
  const out = ac.createGain();
  out.gain.setValueAtTime(0, at);
  out.gain.linearRampToValueAtTime(gain, at + 0.008);
  out.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 3800;
  out.connect(filter).connect(ac.destination);
  // gentle inharmonic partials give a small glass-bell colour
  for (const [ratio, g] of [
    [1, 1],
    [2.01, 0.28],
    [3.02, 0.1],
  ] as const) {
    const o = ac.createOscillator();
    const og = ac.createGain();
    o.type = 'sine';
    o.frequency.value = freq * ratio;
    og.gain.value = g;
    o.connect(og).connect(out);
    o.start(at);
    o.stop(at + decay + 0.05);
  }
}

export function chime(kind: 'tick' | 'complete' | 'bloom' = 'complete') {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.01;
  if (kind === 'tick') bell(ac, 1318.5, t, 0.05, 0.35);
  else if (kind === 'complete') {
    bell(ac, 1046.5, t, 0.07, 0.9);
    bell(ac, 1568, t + 0.07, 0.05, 1.1);
  } else {
    [784, 988, 1175, 1568].forEach((f, i) => bell(ac, f, t + i * 0.11, 0.055, 1.6));
  }
}

/** Lily's little yip: two bright, upward chirps. */
export function yip() {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.01;
  for (const [delay, f0, f1] of [
    [0, 880, 1500],
    [0.17, 980, 1650],
  ]) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f0, t + delay);
    o.frequency.exponentialRampToValueAtTime(f1, t + delay + 0.05);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.8, t + delay + 0.13);
    g.gain.setValueAtTime(0, t + delay);
    g.gain.linearRampToValueAtTime(0.055, t + delay + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + delay + 0.15);
    o.connect(g).connect(ac.destination);
    o.start(t + delay);
    o.stop(t + delay + 0.17);
  }
}

/** Two soft crunches. */
export function chomp() {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.01;
  const len = Math.floor(ac.sampleRate * 0.09);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
  for (const delay of [0, 0.14]) {
    const src = ac.createBufferSource();
    src.buffer = buf;
    const f = ac.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1300;
    f.Q.value = 0.9;
    const g = ac.createGain();
    g.gain.value = 0.2;
    src.connect(f).connect(g).connect(ac.destination);
    src.start(t + delay);
  }
}
