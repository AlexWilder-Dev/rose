/**
 * rose-reminders — delivers Rose's planned reminders via Web Push.
 *
 * The app decides *what* to send and *when* (its Duolingo-style plan) and
 * uploads the next ~8 days of notifications. This worker stores that plan in
 * one SQLite-backed Durable Object per subscriber and uses a DO alarm, set to
 * the earliest pending notification, to deliver each one on time.
 */

import { DurableObject } from "cloudflare:workers";
import {
  DUE_WINDOW_MS,
  selectDue,
  toPushPayload,
  validateSchedule,
  validateSubscribeRequest,
  validateTestMessage,
  type PushPayload,
  type Result,
  type ScheduledNotification,
  type TestMessage,
} from "./schedule";
import {
  assertVapidPublicKey,
  base64UrlEncode,
  buildPushRequest,
  utf8,
  type PushSubscriptionInfo,
  type VapidKeys,
} from "./webpush";

export interface Env {
  SUBSCRIBER: DurableObjectNamespace<Subscriber>;
  /** base64url, 65-byte uncompressed P-256 point (public; also given to the app). */
  VAPID_PUBLIC_KEY: string;
  /** base64url 32-byte private scalar — set with `wrangler secret put VAPID_PRIVATE_KEY`. */
  VAPID_PRIVATE_KEY: string;
  /** Contact for push services, e.g. "mailto:you@example.com". */
  VAPID_SUBJECT: string;
  /** Comma-separated origins allowed to call the API, or "*". */
  ALLOWED_ORIGINS: string;
}

/** How long the push service may hold a reminder for an offline phone. */
const PUSH_TTL_SECONDS = 4 * 60 * 60;
/** Remember delivered ids this long, so a re-uploaded plan doesn't resend them. */
const SENT_MEMORY_MS = 24 * 60 * 60 * 1000;
/** Upper bound on request bodies (64 notifications × ~4 KB, with headroom). */
const MAX_REQUEST_BYTES = 320 * 1024;
/** Subscriber ids are 128 random bits in base64url. */
const ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const BEARER_PATTERN = /^Bearer\s+([A-Za-z0-9_-]{16,128})$/;

// ---------------------------------------------------------------------------
// HTTP plumbing
// ---------------------------------------------------------------------------

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/**
 * CORS headers for this request, or null if the browser origin is not allowed.
 * Requests without an Origin header (curl, server-to-server) aren't subject to
 * CORS; the bearer token is what protects each subscriber.
 */
function corsHeaders(request: Request, env: Env): Record<string, string> | null {
  const origin = request.headers.get("Origin");
  if (origin === null) return {};
  const allowed = (env.ALLOWED_ORIGINS || "*")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, "").toLowerCase())
    .filter(Boolean);
  if (!allowed.includes("*") && !allowed.includes(origin.toLowerCase())) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

async function readJson(request: Request, optional = false): Promise<unknown> {
  const declared = Number(request.headers.get("Content-Length") ?? 0);
  if (declared > MAX_REQUEST_BYTES) throw new HttpError(413, "Request body too large");
  const text = await request.text();
  if (text.length > MAX_REQUEST_BYTES) throw new HttpError(413, "Request body too large");
  if (text.trim() === "") {
    if (optional) return undefined;
    throw new HttpError(400, "Expected a JSON body");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Body is not valid JSON");
  }
}

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new HttpError(400, result.error);
  return result.value;
}

function randomBase64Url(bytes: number): string {
  return base64UrlEncode(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function hashToken(token: string): Promise<string> {
  return base64UrlEncode(await crypto.subtle.digest("SHA-256", utf8(token)));
}

/** Constant-time string comparison (both inputs are fixed-length hashes). */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function subscriberId(raw: string): string {
  if (!ID_PATTERN.test(raw)) throw new HttpError(404, "Unknown subscriber");
  return raw;
}

async function bearerTokenHash(request: Request): Promise<string> {
  const match = BEARER_PATTERN.exec(request.headers.get("Authorization") ?? "");
  if (!match) throw new HttpError(401, "Missing or invalid Authorization header");
  return hashToken(match[1]);
}

function stub(env: Env, id: string): DurableObjectStub<Subscriber> {
  return env.SUBSCRIBER.get(env.SUBSCRIBER.idFromName(id));
}

/** Maps a Durable Object auth outcome to an HTTP error. */
function denied(status: DeniedStatus): never {
  throw status === "not_found"
    ? new HttpError(404, "Unknown subscriber")
    : new HttpError(401, "Invalid token");
}

function vapidKeys(env: Env): VapidKeys {
  try {
    assertVapidPublicKey(env.VAPID_PUBLIC_KEY ?? "");
  } catch {
    throw new HttpError(500, "VAPID_PUBLIC_KEY is missing or invalid — see the worker README");
  }
  if (!env.VAPID_PRIVATE_KEY) {
    throw new HttpError(
      500,
      "VAPID_PRIVATE_KEY is not set — run `npx wrangler secret put VAPID_PRIVATE_KEY`",
    );
  }
  return {
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
    subject: env.VAPID_SUBJECT || "mailto:hello@example.com",
  };
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

function methodNotAllowed(allow: string): Response {
  const response = json({ error: "Method not allowed" }, 405);
  response.headers.set("Allow", allow);
  return response;
}

async function route(request: Request, env: Env): Promise<Response> {
  const segments = new URL(request.url).pathname.split("/").filter(Boolean);
  if (segments[0] !== "api" || segments.length > 3) throw new HttpError(404, "Not found");
  const [, resource, param] = segments;
  const method = request.method;

  // GET /api/vapid → { publicKey }
  if (resource === "vapid" && param === undefined) {
    if (method !== "GET") return methodNotAllowed("GET");
    return json({ publicKey: vapidKeys(env).publicKey });
  }

  // POST /api/subscribe → { id, token }
  if (resource === "subscribe" && param === undefined) {
    if (method !== "POST") return methodNotAllowed("POST");
    const body = unwrap(validateSubscribeRequest(await readJson(request)));

    // Known subscriber? Update its subscription in place (iOS rotates endpoints).
    if (body.id && body.token && ID_PATTERN.test(body.id)) {
      const outcome = await stub(env, body.id).updateSubscription(
        await hashToken(body.token),
        body.subscription,
        body.tz,
      );
      if (outcome === "ok") return json({ id: body.id, token: body.token });
      // Unknown or mismatched credentials (e.g. the subscriber was removed after
      // its endpoint expired): fall through and enrol as a new subscriber.
    }

    const id = randomBase64Url(16); // 128 bits
    const token = randomBase64Url(32); // 256 bits; only its SHA-256 is stored
    await stub(env, id).create(id, await hashToken(token), body.subscription, body.tz);
    return json({ id, token });
  }

  if (param === undefined) throw new HttpError(404, "Not found");

  // PUT /api/schedule/:id → { ok, count, nextAt }
  if (resource === "schedule") {
    if (method !== "PUT") return methodNotAllowed("PUT");
    const id = subscriberId(param);
    const tokenHash = await bearerTokenHash(request);
    const notifications = unwrap(validateSchedule(await readJson(request), Date.now()));
    const outcome = await stub(env, id).replaceSchedule(tokenHash, notifications);
    if (outcome.status !== "ok") denied(outcome.status);
    return json({ ok: true, count: outcome.count, nextAt: outcome.nextAt });
  }

  // POST /api/test/:id → { ok, status } (push service status)
  if (resource === "test") {
    if (method !== "POST") return methodNotAllowed("POST");
    const id = subscriberId(param);
    const tokenHash = await bearerTokenHash(request);
    const message = unwrap(validateTestMessage(await readJson(request, true)));
    vapidKeys(env); // surface a misconfigured server as a clear 500 rather than a failed send
    const outcome = await stub(env, id).sendTest(tokenHash, message);
    if (outcome.status !== "ok") denied(outcome.status);
    const { ok, pushStatus, expired } = outcome;
    return json({ ok, status: pushStatus, ...(expired ? { expired } : {}) }, ok ? 200 : 502);
  }

  // DELETE /api/subscription/:id → { ok }
  if (resource === "subscription") {
    if (method !== "DELETE") return methodNotAllowed("DELETE");
    const id = subscriberId(param);
    const tokenHash = await bearerTokenHash(request);
    const outcome = await stub(env, id).destroy(tokenHash);
    if (outcome.status !== "ok") denied(outcome.status);
    return json({ ok: true });
  }

  throw new HttpError(404, "Not found");
}

export default {
  async fetch(request, env): Promise<Response> {
    const cors = corsHeaders(request, env);
    if (cors === null) return json({ error: "Origin not allowed" }, 403);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    let response: Response;
    try {
      response = await route(request, env);
    } catch (err) {
      if (err instanceof HttpError) {
        response = json({ error: err.message }, err.status);
      } else {
        console.error("Unhandled error", err);
        response = json({ error: "Internal error" }, 500);
      }
    }
    for (const [name, value] of Object.entries(cors)) response.headers.set(name, value);
    return response;
  },
} satisfies ExportedHandler<Env>;

// ---------------------------------------------------------------------------
// Durable Object: one per subscriber
// ---------------------------------------------------------------------------

type DeniedStatus = "not_found" | "unauthorized";
type Denied = { status: DeniedStatus };

type SubscriberRow = {
  id: string;
  token_hash: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  tz: string | null;
};

interface DeliveryResult {
  ok: boolean;
  /** HTTP status from the push service (0 if the request itself failed). */
  status: number;
  /** The push service said the subscription is gone (404/410); storage was wiped. */
  expired: boolean;
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS subscriber (
    singleton  INTEGER PRIMARY KEY CHECK (singleton = 1),
    id         TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    endpoint   TEXT NOT NULL,
    p256dh     TEXT NOT NULL,
    auth       TEXT NOT NULL,
    tz         TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS notification (
    id   TEXT PRIMARY KEY,
    at   INTEGER NOT NULL,
    json TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS notification_at ON notification (at);
  CREATE TABLE IF NOT EXISTS sent (
    id      TEXT PRIMARY KEY,
    sent_at INTEGER NOT NULL
  );
`;

export class Subscriber extends DurableObject<Env> {
  private schemaReady = false;

  // -- storage helpers -------------------------------------------------------

  private get sql(): SqlStorage {
    if (!this.schemaReady) {
      this.ctx.storage.sql.exec(SCHEMA);
      this.schemaReady = true;
    }
    return this.ctx.storage.sql;
  }

  /** The subscriber record, or null. Never creates tables just to find out. */
  private loadSubscriber(): SubscriberRow | null {
    if (!this.schemaReady) {
      const tables = this.ctx.storage.sql
        .exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'subscriber'")
        .toArray();
      if (tables.length === 0) return null;
    }
    const rows = this.sql
      .exec<SubscriberRow>("SELECT id, token_hash, endpoint, p256dh, auth, tz FROM subscriber")
      .toArray();
    return rows[0] ?? null;
  }

  /** The subscriber record if `tokenHash` matches, otherwise why not. */
  private authorize(tokenHash: string): SubscriberRow | DeniedStatus {
    const row = this.loadSubscriber();
    if (!row) return "not_found";
    if (!timingSafeEqual(row.token_hash, tokenHash)) return "unauthorized";
    return row;
  }

  private loadSchedule(): ScheduledNotification[] {
    return this.sql
      .exec<{ json: string }>("SELECT json FROM notification ORDER BY at")
      .toArray()
      .map((row) => JSON.parse(row.json) as ScheduledNotification);
  }

  /** Points the alarm at the earliest pending notification (or clears it). */
  private async reschedule(): Promise<number | null> {
    const { next } = this.sql
      .exec<{ next: number | null }>("SELECT MIN(at) AS next FROM notification")
      .one();
    if (next === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(next);
    return next;
  }

  private async wipe(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.schemaReady = false;
  }

  private async deliver(sub: SubscriberRow, payload: PushPayload): Promise<DeliveryResult> {
    let status = 0;
    try {
      const request = await buildPushRequest(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        vapidKeys(this.env),
        { ttl: PUSH_TTL_SECONDS, urgency: "normal", topic: payload.tag },
      );
      const response = await fetch(request.url, {
        method: request.method,
        headers: request.headers,
        body: request.body,
      });
      status = response.status;
      if (response.ok) {
        await response.body?.cancel();
        return { ok: true, status, expired: false };
      }
      const detail = (await response.text()).slice(0, 300);
      if (status === 404 || status === 410) {
        console.log(`[${sub.id}] push subscription is gone (${status}); deleting subscriber`);
        await this.wipe();
        return { ok: false, status, expired: true };
      }
      console.warn(`[${sub.id}] push service responded ${status}: ${detail}`);
    } catch (err) {
      console.error(`[${sub.id}] push send failed`, err);
    }
    return { ok: false, status, expired: false };
  }

  // -- RPC methods (called by the router) --------------------------------------

  async create(
    id: string,
    tokenHash: string,
    subscription: PushSubscriptionInfo,
    tz: string | undefined,
  ): Promise<void> {
    if (this.loadSubscriber()) throw new Error("Subscriber already exists");
    const now = Date.now();
    this.sql.exec(
      `INSERT INTO subscriber
         (singleton, id, token_hash, endpoint, p256dh, auth, tz, created_at, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      tokenHash,
      subscription.endpoint,
      subscription.keys.p256dh,
      subscription.keys.auth,
      tz ?? null,
      now,
      now,
    );
  }

  async updateSubscription(
    tokenHash: string,
    subscription: PushSubscriptionInfo,
    tz: string | undefined,
  ): Promise<"ok" | DeniedStatus> {
    const auth = this.authorize(tokenHash);
    if (typeof auth === "string") return auth;
    this.sql.exec(
      `UPDATE subscriber SET endpoint = ?, p256dh = ?, auth = ?, tz = COALESCE(?, tz), updated_at = ?`,
      subscription.endpoint,
      subscription.keys.p256dh,
      subscription.keys.auth,
      tz ?? null,
      Date.now(),
    );
    return "ok";
  }

  async replaceSchedule(
    tokenHash: string,
    notifications: ScheduledNotification[],
  ): Promise<{ status: "ok"; count: number; nextAt: number | null } | Denied> {
    const auth = this.authorize(tokenHash);
    if (typeof auth === "string") return { status: auth };

    // A re-uploaded plan may still contain a reminder we delivered moments
    // ago (it's within the 2-minute grace window). Don't send it twice.
    const now = Date.now();
    const recentlySent = new Set(
      this.sql
        .exec<{ id: string }>("SELECT id FROM sent WHERE sent_at >= ?", now - SENT_MEMORY_MS)
        .toArray()
        .map((row) => row.id),
    );
    const pending = notifications.filter(
      (n) => !(recentlySent.has(n.id) && n.at <= now + DUE_WINDOW_MS),
    );

    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM notification");
      for (const n of pending) {
        this.sql.exec(
          "INSERT INTO notification (id, at, json) VALUES (?, ?, ?)",
          n.id,
          n.at,
          JSON.stringify(n),
        );
      }
    });
    const nextAt = await this.reschedule();
    return { status: "ok", count: pending.length, nextAt };
  }

  async sendTest(
    tokenHash: string,
    message: TestMessage,
  ): Promise<{ status: "ok"; ok: boolean; pushStatus: number; expired: boolean } | Denied> {
    const auth = this.authorize(tokenHash);
    if (typeof auth === "string") return { status: auth };
    const result = await this.deliver(auth, {
      title: message.title,
      body: message.body,
      tag: "rose-test",
    });
    return { status: "ok", ok: result.ok, pushStatus: result.status, expired: result.expired };
  }

  async destroy(tokenHash: string): Promise<{ status: "ok" } | Denied> {
    const auth = this.authorize(tokenHash);
    if (typeof auth === "string") return { status: auth };
    await this.wipe();
    return { status: "ok" };
  }

  // -- Alarm: deliver what's due, then aim at the next one ---------------------

  async alarm(): Promise<void> {
    if (!this.loadSubscriber()) {
      await this.wipe(); // orphaned alarm
      return;
    }

    const now = Date.now();
    const { due, dropped } = selectDue(this.loadSchedule(), now);

    // Remove what we're about to handle *before* sending. If we crash midway
    // the runtime retries the alarm, and a missed reminder is kinder than a
    // duplicate one. Failed sends are logged, not retried.
    this.ctx.storage.transactionSync(() => {
      for (const n of [...due, ...dropped]) {
        this.sql.exec("DELETE FROM notification WHERE id = ?", n.id);
      }
      for (const n of due) {
        this.sql.exec("INSERT OR REPLACE INTO sent (id, sent_at) VALUES (?, ?)", n.id, now);
      }
      this.sql.exec("DELETE FROM sent WHERE sent_at < ?", now - SENT_MEMORY_MS);
    });
    if (dropped.length > 0) {
      console.log(
        `Dropped ${dropped.length} stale/superseded reminder(s): ${dropped.map((n) => n.id).join(", ")}`,
      );
    }

    for (const n of due) {
      // Re-check each time: the subscriber may have been deleted while we awaited.
      const sub = this.loadSubscriber();
      if (!sub) return;
      const result = await this.deliver(sub, toPushPayload(n));
      if (result.expired) return;
    }

    if (this.loadSubscriber()) await this.reschedule();
  }
}
