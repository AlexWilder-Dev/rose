import { useEffect } from 'react';
import { useStore } from '../lib/store';
import { useUI } from '../lib/ui';
import { deliveredSince, planReminders } from './engine';
import { refreshPush, uploadPlan } from './push';

function replan() {
  const s = useStore.getState();
  const now = Date.now();
  // credit what was (almost certainly) delivered since the last plan
  for (const d of deliveredSince(s.reminders.lastPlan, now)) s.markArmSent(d.template, d.at);
  const fresh = useStore.getState();
  const plan = planReminders({
    habits: fresh.habits,
    logs: fresh.logs,
    settings: fresh.settings.reminders,
    name: fresh.settings.name,
    weekStartsOn: fresh.settings.weekStartsOn,
    arms: fresh.reminders.arms,
    lastOpen: fresh.reminders.lastOpen ?? now,
    now: new Date(now),
    gathered: new Set(Object.keys(fresh.reports)),
  });
  const prev = JSON.stringify(fresh.reminders.lastPlan.filter((p) => p.at > now));
  if (prev === JSON.stringify(plan)) return;
  fresh.setPlan(plan);
  if (fresh.reminders.push) void uploadPlan(plan);
}

/** Keep the uploaded reminder plan in step with what she's done. */
export function useReminders() {
  useEffect(() => {
    let timer: number | undefined;
    const schedule = (delay = 2500) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(replan, delay);
    };
    void refreshPush().then(() => schedule(300));

    const unsub = useStore.subscribe((state, prev) => {
      if (state.logs !== prev.logs || state.habits !== prev.habits || state.settings !== prev.settings || state.reports !== prev.reports || state.reminders.push !== prev.reminders.push) schedule();
    });
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        useStore.getState().recordOpen();
        schedule(800);
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    // a notification tapped while the app is already open
    const onMessage = (e: MessageEvent) => {
      const msg = e.data as { type?: string; n?: string; go?: string } | null;
      if (msg?.type !== 'notification-open') return;
      useStore.getState().recordOpen(msg.n);
      if (msg.go === 'reflect') useUI.getState().setTab('reflect');
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);

    // while the app is open and push isn't connected, surface due nudges in-app
    let lastCheck = Date.now();
    const inApp = window.setInterval(() => {
      const now = Date.now();
      const s = useStore.getState();
      if (document.visibilityState === 'visible' && !s.reminders.push) {
        const due = s.reminders.lastPlan.find((p) => p.at > lastCheck && p.at <= now);
        if (due) useUI.getState().showToast(`${due.title} · ${due.body}`);
      }
      lastCheck = now;
    }, 30_000);

    return () => {
      window.clearInterval(inApp);
      window.clearTimeout(timer);
      unsub();
      document.removeEventListener('visibilitychange', onVisible);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, []);
}
