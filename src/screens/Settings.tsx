import { useRef, useState } from 'react';
import { Swatch } from '../components/Paint';
import { Sheet } from '../components/Sheet';
import { ROSE_PALETTES } from '../art/rose';
import { haptic } from '../lib/haptics';
import { exportData, useStore, type RoseData } from '../lib/store';
import { useUI } from '../lib/ui';
import { badgeSupported } from '../lib/hooks';
import { ReminderSettings } from './ReminderSettings';

function hsl(h: number, s: number, l: number) {
  return `hsl(${h}, ${s}%, ${l}%)`;
}

export function SettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} height="full" title="Settings">
      {open && <SettingsBody />}
    </Sheet>
  );
}

function SettingsBody() {
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.updateSettings);
  const importData = useStore((s) => s.importData);
  const resetAll = useStore((s) => s.resetAll);
  const showToast = useUI((s) => s.showToast);
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const doExport = async () => {
    const blob = new Blob([JSON.stringify({ app: 'rose', version: 1, exportedAt: new Date().toISOString(), data: exportData() }, null, 2)], { type: 'application/json' });
    const name = `rose-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([blob], name, { type: 'application/json' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: 'Rose backup' });
        return;
      } catch {
        /* fall through to download */
      }
    }
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const doImport = async (f: File) => {
    try {
      const parsed = JSON.parse(await f.text());
      const data: RoseData = parsed?.data ?? parsed;
      if (!Array.isArray(data?.habits)) throw new Error('not a backup');
      importData({ ...data, settings: { ...data.settings, onboarded: true } });
      haptic('success');
      showToast('Your garden has been restored 🌹');
    } catch {
      showToast('That file doesn’t look like a Rose backup');
    }
  };

  return (
    <div className="settings">
      <h3 className="section-title">You</h3>
      <div className="group">
        <label className="row">
          <span className="row__main">
            <span className="row__title">Your name</span>
          </span>
          <input className="input settings__name" value={settings.name} placeholder="Optional" maxLength={24} onChange={(e) => update({ name: e.target.value })} />
        </label>
      </div>

      <h3 className="section-title">Rose colour</h3>
      <div className="palettes">
        {ROSE_PALETTES.map((p) => (
          <button key={p.id} className="palettes__item" aria-pressed={settings.palette === p.id} onClick={() => (haptic('light'), update({ palette: p.id }))}>
            <Swatch fill={hsl(p.hue, p.sat, (p.mid + p.deep) / 2 + 4)} deep={hsl(p.hue, p.sat, p.deep)} selected={settings.palette === p.id} size={46} />
            <span>{p.name}</span>
          </button>
        ))}
      </div>

      <h3 className="section-title">Week</h3>
      <div className="group">
        <div className="row">
          <span className="row__main">
            <span className="row__title">Week starts on</span>
          </span>
          <div className="seg seg--compact">
            {([1, 0] as const).map((d) => (
              <button key={d} aria-pressed={settings.weekStartsOn === d} onClick={() => update({ weekStartsOn: d })}>
                {settings.weekStartsOn === d && <span className="seg__pill" />}
                {d === 1 ? 'Monday' : 'Sunday'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <h3 className="section-title">Reminders</h3>
      <ReminderSettings />

      <h3 className="section-title">Feel</h3>
      <div className="group">
        <button className="row" onClick={() => update({ sound: !settings.sound })}>
          <span className="row__main">
            <span className="row__title">Gentle sounds</span>
            <span className="row__sub">A soft chime when you tend a habit</span>
          </span>
          <span className="toggle" role="switch" aria-checked={settings.sound} />
        </button>
        {badgeSupported() && (
          <BadgeRow on={settings.iconBadge !== false} onToggle={() => update({ iconBadge: settings.iconBadge === false })} />
        )}
        <button className="row" onClick={() => update({ haptics: !settings.haptics })}>
          <span className="row__main">
            <span className="row__title">Haptics</span>
            <span className="row__sub">A little tap you can feel</span>
          </span>
          <span className="toggle" role="switch" aria-checked={settings.haptics} />
        </button>
      </div>

      <h3 className="section-title">Your data</h3>
      <div className="group">
        <button className="row" onClick={doExport}>
          <span className="row__main">
            <span className="row__title">Back up my garden</span>
            <span className="row__sub">Everything stays on this phone. Keep a copy somewhere safe.</span>
          </span>
        </button>
        <button className="row" onClick={() => fileRef.current?.click()}>
          <span className="row__main">
            <span className="row__title">Restore from a backup</span>
          </span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void doImport(f);
            e.target.value = '';
          }}
        />
        {!confirmReset ? (
          <button className="row" onClick={() => setConfirmReset(true)}>
            <span className="row__main">
              <span className="row__title settings__danger">Start fresh</span>
            </span>
          </button>
        ) : (
          <div className="row confirm">
            <span className="row__main">
              <span className="row__title">Erase everything on this phone?</span>
              <span className="row__sub">Habits, history and your garden. This can’t be undone.</span>
            </span>
            <button className="btn btn--ghost" onClick={() => setConfirmReset(false)}>
              Cancel
            </button>
            <button
              className="btn btn--danger"
              onClick={() => {
                resetAll();
                useUI.getState().close();
              }}
            >
              Erase
            </button>
          </div>
        )}
      </div>

      <h3 className="section-title">About</h3>
      <div className="about card">
        <p>
          <strong>Rose</strong> is built on a few well-researched ideas. Habits form through <em>repetition in a consistent context</em>, so small habits and clear cues matter more than willpower. Missing a day doesn’t undo your progress, so Rose shows <em>habit strength</em> instead of fragile streaks. Reminders arrive when you usually do things, and they back off if they aren’t helping.
        </p>
        <p className="muted about__refs">Lally et al. (2010) · Gollwitzer &amp; Sheeran (2006) · Fogg, Tiny Habits (2019) · Yancey &amp; Settles, KDD (2020)</p>
        <p className="muted about__refs">Version 0.1</p>
      </div>
    </div>
  );
}

/** The little number on Rose's icon. iPhone only shows it once notifications are allowed. */
function BadgeRow({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const [perm, setPerm] = useState(() => (typeof Notification !== 'undefined' ? Notification.permission : 'denied'));
  return (
    <div className="row">
      <span className="row__main">
        <span className="row__title">Habits left on the app icon</span>
        <span className="row__sub">{perm === 'granted' ? 'A small number on Rose’s icon, like a gentle to-do count' : perm === 'denied' ? 'Allow notifications for Rose in your phone’s Settings to see it' : 'Your phone will ask once, because icon badges count as notifications'}</span>
      </span>
      {perm === 'default' ? (
        <button
          className="btn btn--soft settings__allow"
          onClick={async () => {
            try {
              setPerm(await Notification.requestPermission());
            } catch {
              /* not available here */
            }
          }}
        >
          Allow
        </button>
      ) : (
        <button className="toggle" role="switch" aria-checked={on && perm === 'granted'} aria-label="Habits left on the app icon" onClick={onToggle} disabled={perm !== 'granted'} />
      )}
    </div>
  );
}
