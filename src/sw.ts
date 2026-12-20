/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare let self: ServiceWorkerGlobalScope;

// Offline-first: the whole app is precached, navigations fall back to the shell.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

self.addEventListener('install', () => void self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

interface PushPayload {
  title?: string;
  body?: string;
  tag?: string;
  url?: string;
  data?: Record<string, unknown>;
}

// iOS revokes push permission if a push doesn't show a notification, so always show one.
self.addEventListener('push', (event) => {
  let p: PushPayload = {};
  try {
    p = event.data?.json() ?? {};
  } catch {
    p = { body: event.data?.text() };
  }
  const title = p.title || 'Rose';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: p.body || 'Your rose is waiting for you 🌹',
      tag: p.tag,
      icon: new URL('icons/icon-192.png', self.registration.scope).href,
      badge: new URL('icons/badge-96.png', self.registration.scope).href,
      data: { url: p.url ?? './', ...(p.data ?? {}) },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = (event.notification.data?.url as string | undefined) ?? './';
  const url = new URL(raw, self.registration.scope);
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = wins.find((w) => w.url.startsWith(self.registration.scope));
      if (existing) {
        existing.postMessage({ type: 'notification-open', n: url.searchParams.get('n'), go: url.searchParams.get('go') });
        await existing.focus();
        return;
      }
      await self.clients.openWindow(url.href);
    })(),
  );
});
