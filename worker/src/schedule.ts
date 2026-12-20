/**
 * Pure input validation and scheduling logic (no env, storage or network).
 */

import {
  MAX_PAYLOAD_BYTES,
  base64UrlDecode,
  base64UrlEncode,
  isPushServiceHost,
  utf8,
  type PushSubscriptionInfo,
} from "./webpush";

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------

export const MAX_NOTIFICATIONS = 64;
export const MAX_TITLE_CHARS = 120;
export const MAX_BODY_CHARS = 300;
export const MAX_ID_CHARS = 64;
export const MAX_TAG_CHARS = 64;
export const MAX_URL_CHARS = 512;
export const MAX_DATA_BYTES = 1024;
export const MAX_ENDPOINT_CHARS = 2048;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Notifications may be scheduled at most this far ahead. */
export const MAX_AHEAD_MS = 15 * DAY;
/** Items further in the past than this are silently dropped on upload. */
export const PAST_GRACE_MS = 2 * MINUTE;
/** The alarm sends everything due within this window, so near-simultaneous items go together. */
export const DUE_WINDOW_MS = 30_000;
/** A reminder more than this late is stale and dropped instead of sent. */
export const STALE_AFTER_MS = 3 * HOUR;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export interface ScheduledNotification {
  /** Client-chosen id, unique within a schedule (e.g. "evening-2026-12-21"). */
  id: string;
  /** Delivery time, epoch ms. */
  at: number;
  title: string;
  body: string;
  tag?: string;
  /** Relative URL to open on tap: "/…", "./…" or "?…". */
  url?: string;
  data?: Record<string, unknown>;
}

/** Exactly what the service worker receives (JSON) in its `push` event. */
export interface PushPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  data?: Record<string, unknown>;
}

export interface SubscribeRequest {
  subscription: PushSubscriptionInfo;
  tz?: string;
  id?: string;
  token?: string;
}

export interface TestMessage {
  title: string;
  body: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Length in code points, so an emoji counts as one character. */
function charCount(text: string): number {
  let n = 0;
  for (const _ of text) n++;
  return n;
}

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

/**
 * Same-origin relative URLs only: "/path", "./path" or "?query". Rejects
 * protocol-relative "//host", absolute URLs (https:, javascript:, …),
 * backslashes (browsers treat "\" like "/") and control characters.
 */
export function isRelativeUrl(url: string): boolean {
  if (/[\u0000-\u001f\u007f\\]/.test(url)) return false;
  if (url.startsWith("//")) return false;
  return url.startsWith("/") || url.startsWith("./") || url.startsWith("?");
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function toPushPayload(n: PushPayload): PushPayload {
  const payload: PushPayload = { title: n.title, body: n.body };
  if (n.tag !== undefined) payload.tag = n.tag;
  if (n.url !== undefined) payload.url = n.url;
  if (n.data !== undefined) payload.data = n.data;
  return payload;
}

/** Returns the valid string, or a failed Result describing what's wrong with it. */
function validateText(
  value: unknown,
  field: string,
  max: number,
  required: boolean,
): string | Result<never> {
  if (typeof value !== "string") return fail(`${field} must be a string`);
  if (required && value.trim() === "") return fail(`${field} must not be empty`);
  if (charCount(value) > max) return fail(`${field} must be at most ${max} characters`);
  return value;
}

// ---------------------------------------------------------------------------
// POST /api/subscribe
// ---------------------------------------------------------------------------

export function validateSubscription(input: unknown): Result<PushSubscriptionInfo> {
  if (!isRecord(input)) return fail("subscription must be an object");
  const { endpoint, keys } = input;
  if (typeof endpoint !== "string" || endpoint.length > MAX_ENDPOINT_CHARS) {
    return fail("subscription.endpoint must be a URL string");
  }
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return fail("subscription.endpoint must be a valid URL");
  }
  if (url.protocol !== "https:") return fail("subscription.endpoint must use https");
  if (!isPushServiceHost(url.hostname)) {
    return fail(`subscription.endpoint is not a recognised push service (${url.hostname})`);
  }
  if (!isRecord(keys) || typeof keys.p256dh !== "string" || typeof keys.auth !== "string") {
    return fail("subscription.keys must contain p256dh and auth strings");
  }
  let p256dh: Uint8Array;
  let auth: Uint8Array;
  try {
    p256dh = base64UrlDecode(keys.p256dh);
    auth = base64UrlDecode(keys.auth);
  } catch {
    return fail("subscription.keys must be base64url encoded");
  }
  if (p256dh.length !== 65 || p256dh[0] !== 0x04) {
    return fail("subscription.keys.p256dh must be a 65-byte uncompressed P-256 key");
  }
  if (auth.length !== 16) return fail("subscription.keys.auth must be 16 bytes");
  // Store canonical base64url so later decoding never trips on padding/alphabet.
  return ok({ endpoint, keys: { p256dh: base64UrlEncode(p256dh), auth: base64UrlEncode(auth) } });
}

export function validateSubscribeRequest(input: unknown): Result<SubscribeRequest> {
  if (!isRecord(input)) return fail("Body must be a JSON object");
  const subscription = validateSubscription(input.subscription);
  if (!subscription.ok) return subscription;
  const request: SubscribeRequest = { subscription: subscription.value };

  if (input.tz !== undefined && input.tz !== null) {
    if (typeof input.tz !== "string" || input.tz.length > 64 || !isValidTimeZone(input.tz)) {
      return fail("tz must be an IANA time zone such as Europe/London");
    }
    request.tz = input.tz;
  }
  if (typeof input.id === "string") request.id = input.id;
  if (typeof input.token === "string") request.token = input.token;
  return ok(request);
}

// ---------------------------------------------------------------------------
// PUT /api/schedule/:id
// ---------------------------------------------------------------------------

function validateNotification(item: unknown, field: string): Result<ScheduledNotification> {
  if (!isRecord(item)) return fail(`${field} must be an object`);

  const id = validateText(item.id, `${field}.id`, MAX_ID_CHARS, true);
  if (typeof id !== "string") return id;
  if (typeof item.at !== "number" || !Number.isFinite(item.at)) {
    return fail(`${field}.at must be a timestamp in epoch milliseconds`);
  }
  const title = validateText(item.title, `${field}.title`, MAX_TITLE_CHARS, true);
  if (typeof title !== "string") return title;
  const body = validateText(item.body, `${field}.body`, MAX_BODY_CHARS, false);
  if (typeof body !== "string") return body;

  const n: ScheduledNotification = { id, at: Math.round(item.at), title, body };

  if (item.tag !== undefined && item.tag !== null && item.tag !== "") {
    const tag = validateText(item.tag, `${field}.tag`, MAX_TAG_CHARS, true);
    if (typeof tag !== "string") return tag;
    n.tag = tag;
  }
  if (item.url !== undefined && item.url !== null && item.url !== "") {
    const url = validateText(item.url, `${field}.url`, MAX_URL_CHARS, true);
    if (typeof url !== "string") return url;
    if (!isRelativeUrl(url)) {
      return fail(`${field}.url must be a relative path starting with "/", "./" or "?"`);
    }
    n.url = url;
  }
  if (item.data !== undefined && item.data !== null) {
    if (!isRecord(item.data)) return fail(`${field}.data must be an object`);
    let json: string;
    try {
      json = JSON.stringify(item.data);
    } catch {
      return fail(`${field}.data must be JSON-serialisable`);
    }
    if (utf8(json).length > MAX_DATA_BYTES) {
      return fail(`${field}.data must be at most ${MAX_DATA_BYTES} bytes as JSON`);
    }
    n.data = JSON.parse(json) as Record<string, unknown>;
  }

  const payloadBytes = utf8(JSON.stringify(toPushPayload(n))).length;
  if (payloadBytes > MAX_PAYLOAD_BYTES) {
    return fail(`${field} is too large to send (${payloadBytes} > ${MAX_PAYLOAD_BYTES} bytes)`);
  }
  return ok(n);
}

/**
 * Validates a schedule upload. Items more than 2 minutes in the past are
 * silently dropped; anything malformed rejects the whole upload. Returns the
 * kept notifications sorted by `at`.
 */
export function validateSchedule(input: unknown, now: number): Result<ScheduledNotification[]> {
  if (!isRecord(input) || !Array.isArray(input.notifications)) {
    return fail("Body must be { notifications: [...] }");
  }
  const items = input.notifications;
  if (items.length > MAX_NOTIFICATIONS) {
    return fail(`At most ${MAX_NOTIFICATIONS} notifications per schedule`);
  }

  const seen = new Set<string>();
  const kept: ScheduledNotification[] = [];
  for (let i = 0; i < items.length; i++) {
    const result = validateNotification(items[i], `notifications[${i}]`);
    if (!result.ok) return result;
    const n = result.value;
    if (seen.has(n.id)) return fail(`notifications[${i}].id "${n.id}" is duplicated`);
    seen.add(n.id);
    if (n.at > now + MAX_AHEAD_MS) {
      return fail(`notifications[${i}].at is more than 15 days in the future`);
    }
    if (n.at < now - PAST_GRACE_MS) continue; // already in the past: drop quietly
    kept.push(n);
  }
  kept.sort((a, b) => a.at - b.at);
  return ok(kept);
}

// ---------------------------------------------------------------------------
// POST /api/test/:id
// ---------------------------------------------------------------------------

export const DEFAULT_TEST_MESSAGE: TestMessage = {
  title: "Rose 🌹",
  body: "Reminders are on. I'll nudge you gently when it's time.",
};

export function validateTestMessage(input: unknown): Result<TestMessage> {
  if (input === undefined || input === null) return ok({ ...DEFAULT_TEST_MESSAGE });
  if (!isRecord(input)) return fail("Body must be a JSON object");
  const message = { ...DEFAULT_TEST_MESSAGE };
  if (input.title !== undefined) {
    const title = validateText(input.title, "title", MAX_TITLE_CHARS, true);
    if (typeof title !== "string") return title;
    message.title = title;
  }
  if (input.body !== undefined) {
    const body = validateText(input.body, "body", MAX_BODY_CHARS, false);
    if (typeof body !== "string") return body;
    message.body = body;
  }
  return ok(message);
}

// ---------------------------------------------------------------------------
// Delivery selection
// ---------------------------------------------------------------------------

export interface DueSelection {
  /** Send these now, oldest first. */
  due: ScheduledNotification[];
  /** Still in the future; keep them. Sorted by `at`. */
  remaining: ScheduledNotification[];
  /** Discard without sending: stale (> 3h late) or superseded by a newer due item with the same tag. */
  dropped: ScheduledNotification[];
  /** When the next alarm should fire (earliest remaining `at`), or null if nothing is left. */
  nextAt: number | null;
}

/**
 * Splits a schedule at `now`. Anything at or before `now + 30s` is due,
 * except reminders more than 3 hours late, which are dropped as stale. If
 * several due items share a tag, only the newest is sent — on the phone it
 * would replace the others anyway.
 */
export function selectDue(schedule: readonly ScheduledNotification[], now: number): DueSelection {
  const sorted = [...schedule].sort((a, b) => a.at - b.at);
  const due: ScheduledNotification[] = [];
  const remaining: ScheduledNotification[] = [];
  const dropped: ScheduledNotification[] = [];

  for (const n of sorted) {
    if (n.at > now + DUE_WINDOW_MS) remaining.push(n);
    else if (n.at < now - STALE_AFTER_MS) dropped.push(n);
    else due.push(n);
  }

  const newestByTag = new Map<string, ScheduledNotification>();
  for (const n of due) if (n.tag !== undefined) newestByTag.set(n.tag, n);
  const deduped = due.filter((n) => {
    const keep = n.tag === undefined || newestByTag.get(n.tag) === n;
    if (!keep) dropped.push(n);
    return keep;
  });

  return { due: deduped, remaining, dropped, nextAt: remaining[0]?.at ?? null };
}
