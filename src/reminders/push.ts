import { useStore } from '../lib/store';
import type { PlannedNotification, PushRegistration } from '../lib/types';

/** URL of the deployed reminder worker (see /worker/README.md). Empty = not set up. */
export const PUSH_SERVER: string = (import.meta.env.VITE_PUSH_SERVER ?? '').replace(/\/+$/, '');

export function isIOS(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  return matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export type PushStatus = 'unconfigured' | 'needs-install' | 'unsupported' | 'blocked' | 'off' | 'on';

export function pushStatus(): PushStatus {
  if (!PUSH_SERVER) return 'unconfigured';
  if (isIOS() && !isStandalone()) return 'needs-install';
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission === 'granted' && useStore.getState().reminders.push) return 'on';
  return 'off';
}

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function api<T>(path: string, init: RequestInit = {}, token?: string): Promise<{ status: number; body: T }> {
  const res = await fetch(`${PUSH_SERVER}/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
  });
  let body: T;
  try {
    body = (await res.json()) as T;
  } catch {
    body = {} as T;
  }
  return { status: res.status, body };
}

async function subscribeWith(reg: ServiceWorkerRegistration, existing?: PushRegistration): Promise<PushRegistration> {
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { body } = await api<{ publicKey: string }>('/vapid');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(body.publicKey) });
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { status, body } = await api<{ id: string; token: string }>('/subscribe', {
    method: 'POST',
    body: JSON.stringify({ subscription: sub.toJSON(), tz, id: existing?.id, token: existing?.token }),
  });
  if (status !== 200 || !body.id) throw new Error('Could not register for reminders');
  const r: PushRegistration = { server: PUSH_SERVER, id: body.id, token: body.token, endpoint: sub.endpoint };
  useStore.getState().setPush(r);
  return r;
}

/** Must be called from a tap (iOS only allows the permission prompt then). */
export async function enablePush(): Promise<PushStatus> {
  if (!PUSH_SERVER || !pushSupported()) return pushStatus();
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return pushStatus();
  const reg = await navigator.serviceWorker.ready;
  await subscribeWith(reg, useStore.getState().reminders.push);
  return 'on';
}

/** On each launch: iOS can rotate endpoints, so keep the server's copy fresh. */
export async function refreshPush(): Promise<void> {
  if (!PUSH_SERVER || !pushSupported() || Notification.permission !== 'granted') return;
  const existing = useStore.getState().reminders.push;
  if (!existing) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    await subscribeWith(reg, existing);
  } catch {
    /* try again next launch */
  }
}

export async function uploadPlan(plan: PlannedNotification[]): Promise<boolean> {
  const reg = useStore.getState().reminders.push;
  if (!PUSH_SERVER || !reg) return false;
  const send = (r: PushRegistration) => api(`/schedule/${r.id}`, { method: 'PUT', body: JSON.stringify({ notifications: plan }) }, r.token);
  try {
    let res = await send(reg);
    if (res.status === 404 || res.status === 401) {
      const sw = await navigator.serviceWorker.ready;
      const fresh = await subscribeWith(sw);
      res = await send(fresh);
    }
    return res.status === 200;
  } catch {
    return false;
  }
}

export async function sendTest(): Promise<boolean> {
  const reg = useStore.getState().reminders.push;
  if (!PUSH_SERVER || !reg) return false;
  const name = useStore.getState().settings.name;
  const res = await api(`/test/${reg.id}`, { method: 'POST', body: JSON.stringify({ title: `Hello${name ? `, ${name}` : ''} 🌹`, body: 'This is how Rose’s reminders will look. Gentle, and never too many.' }) }, reg.token).catch(() => ({ status: 0 }));
  return res.status === 200;
}

export async function disablePush(): Promise<void> {
  const reg = useStore.getState().reminders.push;
  if (reg && PUSH_SERVER) await api(`/subscription/${reg.id}`, { method: 'DELETE' }, reg.token).catch(() => undefined);
  try {
    const sw = await navigator.serviceWorker.ready;
    const sub = await sw.pushManager.getSubscription();
    await sub?.unsubscribe();
  } catch {
    /* ignore */
  }
  useStore.getState().setPush(undefined);
}
