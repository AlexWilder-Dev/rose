/**
 * Web Push with nothing but WebCrypto — zero dependencies.
 *
 *   RFC 8291  Message Encryption for Web Push
 *   RFC 8188  Encrypted Content-Encoding for HTTP ("aes128gcm")
 *   RFC 8292  VAPID: Voluntary Application Server Identification
 *
 * Everything in this file is pure (no env, storage or network), so it runs
 * unchanged in the Workers runtime and in Node (vitest).
 */

const subtle = crypto.subtle;
const encoder = new TextEncoder();

/** Record size advertised in the aes128gcm header. */
export const RECORD_SIZE = 4096;
/** aes128gcm header for Web Push: salt(16) + rs(4) + idlen(1) + keyid(65 = as_public). */
const HEADER_BYTES = 86;
/** AES-GCM authentication tag. */
const TAG_BYTES = 16;
/**
 * Largest plaintext we will encrypt. Push services only promise to accept a
 * 4096-byte body, which must hold the header, the plaintext, the 0x02 padding
 * delimiter and the GCM tag: 4096 - 86 - 1 - 16 = 3993 bytes.
 */
export const MAX_PAYLOAD_BYTES = 4096 - HEADER_BYTES - 1 - TAG_BYTES;

export const DEFAULT_TTL_SECONDS = 4 * 60 * 60; // 14400
export const VAPID_JWT_LIFETIME_SECONDS = 12 * 60 * 60;

/**
 * Hosts of the push services that real browsers hand out, so the worker can't
 * be used to POST to arbitrary URLs. Entries starting with "." match any
 * subdomain. Add a host here if a browser you care about uses another service.
 */
export const PUSH_SERVICE_HOSTS: readonly string[] = [
  "fcm.googleapis.com", // Chrome, Android, Samsung Internet, Opera, Brave…
  "android.googleapis.com", // legacy GCM-style Chrome endpoints
  ".push.apple.com", // Safari / iOS & iPadOS Home Screen web apps (web.push.apple.com)
  ".push.services.mozilla.com", // Firefox (updates.push.services.mozilla.com)
  ".notify.windows.com", // Edge on Windows (WNS)
];

export interface PushKeys {
  /** Browser's P-256 public key: base64url, 65-byte uncompressed point. */
  p256dh: string;
  /** Browser's 16-byte auth secret, base64url. */
  auth: string;
}

export interface PushSubscriptionInfo {
  endpoint: string;
  keys: PushKeys;
}

export interface VapidKeys {
  /** base64url, 65-byte uncompressed P-256 point. */
  publicKey: string;
  /** base64url, 32-byte private scalar `d`. */
  privateKey: string;
  /** `mailto:` or `https:` contact URL. */
  subject: string;
}

export type Urgency = "very-low" | "low" | "normal" | "high";

/** Bytes backed by a plain ArrayBuffer, which is what WebCrypto's BufferSource wants. */
type Bytes = Uint8Array<ArrayBuffer>;

// ---------------------------------------------------------------------------
// Bytes & base64url
// ---------------------------------------------------------------------------

export function utf8(text: string): Bytes {
  return encoder.encode(text) as Bytes;
}

export function concatBytes(...parts: ArrayLike<number>[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function base64UrlEncode(input: Uint8Array | ArrayBuffer): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Decodes base64url (or classic base64), with or without `=` padding. */
export function base64UrlDecode(input: string): Bytes {
  const b64 = input.trim().replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  if (!/^[A-Za-z0-9+/]*$/.test(b64) || b64.length % 4 === 1) {
    throw new TypeError("Invalid base64url string");
  }
  const binary = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function decodeP256PublicKey(value: string, label: string): Bytes {
  let bytes: Bytes;
  try {
    bytes = base64UrlDecode(value);
  } catch {
    throw new TypeError(`${label} is not valid base64url`);
  }
  if (bytes.length !== 65 || bytes[0] !== 0x04) {
    throw new TypeError(`${label} must be a 65-byte uncompressed P-256 public key`);
  }
  return bytes;
}

// ---------------------------------------------------------------------------
// Small crypto helpers
// ---------------------------------------------------------------------------

async function hmacSha256(key: Bytes, data: Bytes): Promise<Bytes> {
  const hmacKey = await subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return new Uint8Array(await subtle.sign("HMAC", hmacKey, data));
}

/** HKDF-Extract (RFC 5869 §2.2): PRK = HMAC-SHA-256(salt, IKM). */
function hkdfExtract(salt: Bytes, ikm: Bytes): Promise<Bytes> {
  return hmacSha256(salt, ikm);
}

/**
 * HKDF-Expand (RFC 5869 §2.3) for output lengths ≤ 32 bytes, which only ever
 * needs the first block: T(1) = HMAC-SHA-256(PRK, info || 0x01).
 */
async function hkdfExpand(prk: Bytes, info: Bytes, length: number): Promise<Bytes> {
  if (length > 32) throw new RangeError("hkdfExpand only supports length <= 32");
  const t1 = await hmacSha256(prk, concatBytes(info, [0x01]));
  return t1.slice(0, length);
}

/**
 * ECDH params for deriveBits. The Workers type definitions spell the member
 * `$public`, but at runtime (and in the WebCrypto spec) it is `public`.
 */
function ecdhParams(peerPublicKey: CryptoKey): Parameters<SubtleCrypto["deriveBits"]>[0] {
  return { name: "ECDH", public: peerPublicKey } as unknown as Parameters<
    SubtleCrypto["deriveBits"]
  >[0];
}

// ---------------------------------------------------------------------------
// RFC 8291 message encryption
// ---------------------------------------------------------------------------

export interface EncryptOptions {
  /** Test hook: fixed 16-byte salt (random per message by default). */
  salt?: Uint8Array;
  /** Test hook: fixed application-server ECDH key pair (fresh per message by default). */
  serverKeys?: { publicKey: Uint8Array; privateKey: CryptoKey };
}

/**
 * Encrypts a push message body for one subscription (RFC 8291), producing a
 * single-record aes128gcm body (RFC 8188): header || ciphertext || tag.
 */
export async function encryptPayload(
  payload: string | Uint8Array,
  keys: PushKeys,
  options: EncryptOptions = {},
): Promise<Uint8Array> {
  const plaintext = typeof payload === "string" ? utf8(payload) : payload;
  if (plaintext.length > MAX_PAYLOAD_BYTES) {
    throw new RangeError(
      `Push payload is ${plaintext.length} bytes; the maximum is ${MAX_PAYLOAD_BYTES}`,
    );
  }

  const uaPublic = decodeP256PublicKey(keys.p256dh, "p256dh");
  const authSecret = base64UrlDecode(keys.auth);
  if (authSecret.length !== 16) throw new TypeError("auth must be a 16-byte secret");

  // 1. A fresh ephemeral application-server key pair for every message
  //    (as_private / as_public). Its public half travels in the header as keyid.
  let server = options.serverKeys;
  if (!server) {
    const pair = (await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
      "deriveBits",
    ])) as { publicKey: CryptoKey; privateKey: CryptoKey };
    const publicKey = new Uint8Array(
      (await subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer,
    );
    server = { publicKey, privateKey: pair.privateKey };
  }

  // 2. ecdh_secret = ECDH(as_private, ua_public): the 32-byte x coordinate.
  const uaKey = await subtle.importKey(
    "raw",
    uaPublic,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const ecdhSecret = new Uint8Array(
    await subtle.deriveBits(ecdhParams(uaKey), server.privateKey, 256),
  );

  // 3. Mix in the browser's auth secret and bind both public keys
  //    (RFC 8291 §3.3–3.4):
  //      PRK_key  = HKDF-Extract(salt = auth_secret, IKM = ecdh_secret)
  //      key_info = "WebPush: info" || 0x00 || ua_public || as_public
  //      IKM      = HKDF-Expand(PRK_key, key_info, 32)
  const prkKey = await hkdfExtract(authSecret, ecdhSecret);
  const keyInfo = concatBytes(utf8("WebPush: info\0"), uaPublic, server.publicKey);
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  // 4. Standard aes128gcm key schedule (RFC 8188 §2.2–2.3) with a random salt:
  //      PRK   = HKDF-Extract(salt, IKM)
  //      CEK   = HKDF-Expand(PRK, "Content-Encoding: aes128gcm" || 0x00, 16)
  //      NONCE = HKDF-Expand(PRK, "Content-Encoding: nonce" || 0x00, 12)
  //    With one record the sequence number is 0, so NONCE is used as-is.
  const salt = options.salt
    ? new Uint8Array(options.salt)
    : crypto.getRandomValues(new Uint8Array(16));
  if (salt.length !== 16) throw new TypeError("salt must be 16 bytes");
  const prk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(prk, utf8("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdfExpand(prk, utf8("Content-Encoding: nonce\0"), 12);

  // 5. A single (and therefore last) record: plaintext || 0x02, no extra
  //    padding. 0x02 is the "last record" padding delimiter.
  const record = concatBytes(plaintext, [0x02]);
  const aesKey = await subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const ciphertext = new Uint8Array(
    await subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, record),
  );

  // 6. Header: salt(16) || rs(uint32 BE) || idlen(1) || keyid(as_public, 65).
  const header = new Uint8Array(HEADER_BYTES);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = server.publicKey.length;
  header.set(server.publicKey, 21);

  return concatBytes(header, ciphertext);
}

// ---------------------------------------------------------------------------
// RFC 8292 VAPID
// ---------------------------------------------------------------------------

/** Imports the VAPID signing key from its raw `d` plus the public point (JWK needs x and y). */
export async function importVapidPrivateKey(
  publicKey: string,
  privateKey: string,
): Promise<CryptoKey> {
  const pub = decodeP256PublicKey(publicKey, "VAPID public key");
  let d: Bytes;
  try {
    d = base64UrlDecode(privateKey);
  } catch {
    throw new TypeError("VAPID private key is not valid base64url");
  }
  if (d.length !== 32) throw new TypeError("VAPID private key must be a 32-byte P-256 scalar");
  return subtle.importKey(
    "jwk",
    {
      kty: "EC",
      crv: "P-256",
      x: base64UrlEncode(pub.subarray(1, 33)),
      y: base64UrlEncode(pub.subarray(33, 65)),
      d: base64UrlEncode(d),
    },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
}

export interface VapidJwtOptions {
  /** Origin of the push endpoint, e.g. "https://web.push.apple.com". */
  audience: string;
  subject: string;
  publicKey: string;
  privateKey: string;
  /** Epoch ms; defaults to Date.now(). */
  now?: number;
  /** Seconds; defaults to 12h (RFC 8292 caps it at 24h). */
  expiresIn?: number;
}

/** Signs a VAPID JWT (ES256). */
export async function createVapidJwt(options: VapidJwtOptions): Promise<string> {
  const now = options.now ?? Date.now();
  const header = { typ: "JWT", alg: "ES256" };
  const claims = {
    aud: options.audience,
    exp: Math.floor(now / 1000) + (options.expiresIn ?? VAPID_JWT_LIFETIME_SECONDS),
    sub: options.subject,
  };
  const signingInput = `${base64UrlEncode(utf8(JSON.stringify(header)))}.${base64UrlEncode(
    utf8(JSON.stringify(claims)),
  )}`;
  const key = await importVapidPrivateKey(options.publicKey, options.privateKey);
  // WebCrypto ECDSA signatures are already the raw 64-byte r||s form that JWS
  // ES256 wants — no DER unwrapping needed.
  const signature = await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(signingInput));
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

// ---------------------------------------------------------------------------
// Request building
// ---------------------------------------------------------------------------

/**
 * Turns a notification tag into a valid `Topic` header (≤ 32 chars of the
 * URL-safe base64 alphabet), or undefined if nothing usable is left. A newer
 * message with the same Topic replaces an older one still waiting at the push
 * service (e.g. while the phone is offline).
 */
export function sanitizeTopic(tag: string | undefined): string | undefined {
  if (!tag) return undefined;
  const topic = tag
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return topic || undefined;
}

/** True if `hostname` belongs to a known browser push service (see PUSH_SERVICE_HOSTS). */
export function isPushServiceHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return PUSH_SERVICE_HOSTS.some((entry) =>
    entry.startsWith(".") ? host.endsWith(entry) : host === entry,
  );
}

export interface PushRequestOptions {
  /** Seconds the push service may hold the message. Default 14400 (4h). */
  ttl?: number;
  urgency?: Urgency;
  /** Notification tag; sanitized into the `Topic` header when present. */
  topic?: string;
  /** Epoch ms used for the VAPID `exp`; defaults to Date.now(). */
  now?: number;
  /** Test hooks forwarded to encryptPayload. */
  encryption?: EncryptOptions;
}

export interface PushRequest {
  url: string;
  method: "POST";
  headers: Record<string, string>;
  body: Uint8Array;
}

/** Builds the complete HTTP request to hand to `fetch` for one push message. */
export async function buildPushRequest(
  subscription: PushSubscriptionInfo,
  payload: string | Uint8Array,
  vapid: VapidKeys,
  options: PushRequestOptions = {},
): Promise<PushRequest> {
  const endpoint = new URL(subscription.endpoint);
  const jwt = await createVapidJwt({
    audience: endpoint.origin,
    subject: vapid.subject,
    publicKey: vapid.publicKey,
    privateKey: vapid.privateKey,
    now: options.now,
  });
  const body = await encryptPayload(payload, subscription.keys, options.encryption);

  // `k` is the VAPID public key, re-encoded so it's always canonical base64url.
  const k = base64UrlEncode(decodeP256PublicKey(vapid.publicKey, "VAPID public key"));
  const headers: Record<string, string> = {
    TTL: String(options.ttl ?? DEFAULT_TTL_SECONDS),
    Urgency: options.urgency ?? "normal",
    "Content-Type": "application/octet-stream",
    "Content-Encoding": "aes128gcm",
    Authorization: `vapid t=${jwt}, k=${k}`,
  };
  const topic = sanitizeTopic(options.topic);
  if (topic) headers.Topic = topic;

  return { url: subscription.endpoint, method: "POST", headers, body };
}

/** Throws a TypeError if the VAPID public key is not a valid uncompressed P-256 point. */
export function assertVapidPublicKey(publicKey: string): void {
  decodeP256PublicKey(publicKey, "VAPID public key");
}
