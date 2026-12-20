import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { IconDownload, IconShare } from '../components/Icons';
import { Sheet } from '../components/Sheet';
import { paletteById } from '../art/rose';
import { dayLetter, dayOfWeek, weekDays, weekRangeLabel } from '../lib/dates';
import { haptic } from '../lib/haptics';
import { useClock } from '../lib/hooks';
import { scoreWord, summariseWeek, vitalityFromPace } from '../lib/scoring';
import { useStore } from '../lib/store';
import { colorOf } from '../lib/theme';
import { useUI } from '../lib/ui';
import { CARD_H, CARD_W, DURATION, drawCardFrame, ensureFonts, renderStill, renderVideo, shareOrSave, type CardData, type VideoResult } from '../share/bloomCard';
import { seedForWeek } from '../lib/dates';

export function ShareSheet({ week, onClose }: { week: string | null; onClose: () => void }) {
  return (
    <Sheet open={!!week} onClose={onClose} height="full" title="Your weekly bloom">
      {week && <ShareBody week={week} />}
    </Sheet>
  );
}

function ShareBody({ week }: { week: string }) {
  const clock = useClock();
  const habits = useStore((s) => s.habits);
  const logs = useStore((s) => s.logs);
  const settings = useStore((s) => s.settings);
  const report = useStore((s) => s.reports[week]);
  const showToast = useUI((s) => s.showToast);

  const data: CardData = useMemo(() => {
    const sum = summariseWeek(habits, week, logs, clock);
    const { word, line } = scoreWord(sum.score);
    const finished = clock.today > weekDays(week)[6];
    return {
      eyebrow: settings.name ? `${settings.name}’s week in bloom` : 'My week in bloom',
      weekLabel: weekRangeLabel(week),
      score: sum.score,
      word: finished ? word : `${word}, so far`,
      line,
      bloom: sum.bloom,
      vitality: vitalityFromPace(sum.pace),
      palette: paletteById(report?.palette ?? settings.palette),
      seed: seedForWeek(week),
      habits: sum.habits
        .filter((w) => w.expectedTotal > 0)
        .map((w) => ({ emoji: w.habit.emoji, name: w.habit.name, color: colorOf(w.habit.color), days: w.days })),
      dayLetters: weekDays(week).map((d) => dayLetter(dayOfWeek(d))),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week, habits, logs, settings.name, settings.palette, report?.palette]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [video, setVideo] = useState<VideoResult | null>(null);
  const [busy, setBusy] = useState<null | 'video' | 'image'>(null);
  const [progress, setProgress] = useState(0);
  const abort = useRef<AbortController | null>(null);

  // live, looping preview (lighter rendering, real time)
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(c.clientWidth * dpr);
    const h = Math.round((w * CARD_H) / CARD_W);
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    let raf = 0;
    let stopped = false;
    let t0 = 0;
    void ensureFonts().then(() => {
      if (stopped) return;
      t0 = performance.now();
      const loop = () => {
        if (stopped) return;
        const t = ((performance.now() - t0) / 1000) % (DURATION + 2.5);
        drawCardFrame(g, Math.min(t, DURATION), data, w, h, 'draft');
        raf = requestAnimationFrame(loop);
      };
      loop();
    });
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
    };
  }, [data]);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => setVideo(null), [data]);

  const fileBase = `rose-week-${week}`;
  const shareText = `My week in bloom 🌹 ${data.score}/100`;

  const doVideo = async () => {
    haptic('light');
    try {
      let v = video;
      if (!v) {
        setBusy('video');
        setProgress(0);
        abort.current = new AbortController();
        v = await renderVideo(data, setProgress, abort.current.signal);
        setVideo(v);
      }
      setBusy(null);
      const r = await shareOrSave(v.blob, `${fileBase}.${v.ext}`, 'My week in bloom', shareText);
      if (r === 'saved') showToast('Saved to your downloads');
    } catch (e) {
      setBusy(null);
      if ((e as DOMException).name !== 'AbortError') {
        showToast('Video isn’t available here, so here’s an image instead');
        await doImage();
      }
    }
  };

  const doImage = async () => {
    haptic('light');
    setBusy('image');
    try {
      const blob = await renderStill(data);
      setBusy(null);
      const r = await shareOrSave(blob, `${fileBase}.png`, 'My week in bloom', shareText);
      if (r === 'saved') showToast('Saved to your downloads');
    } catch {
      setBusy(null);
      showToast('Couldn’t create the image. Please try again.');
    }
  };

  return (
    <div className="share">
      <div className="share__frame">
        <canvas ref={canvasRef} className="share__canvas" aria-label={`Animated card: ${data.word}, ${data.score} out of 100`} />
      </div>
      <div className="share__actions">
        <button className="btn btn--primary btn--block" onClick={doVideo} disabled={!!busy}>
          {busy === 'video' ? (
            <span className="share__progress">
              <motion.span className="share__bar" animate={{ width: `${Math.round(progress * 100)}%` }} />
              <span>Painting your bloom… {Math.round(progress * 100)}%</span>
            </span>
          ) : (
            <>
              <IconShare width={20} /> Share the animation
            </>
          )}
        </button>
        <button className="btn btn--soft btn--block" onClick={doImage} disabled={!!busy}>
          <IconDownload width={20} /> {busy === 'image' ? 'Preparing…' : 'Share as an image'}
        </button>
        <p className="hint share__hint">Made on your phone. Nothing leaves it unless you choose to share.</p>
      </div>
    </div>
  );
}
