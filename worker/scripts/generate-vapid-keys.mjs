#!/usr/bin/env node
// Generates a VAPID key pair (P-256) for Web Push using Node's WebCrypto.
//
//   npm run keys
//
// Prints the public key (goes in wrangler.toml and is served to the app) and
// the private key (a secret: store it with `wrangler secret put`).

import { webcrypto } from "node:crypto";

const { subtle } = webcrypto;

const toBase64Url = (bytes) => Buffer.from(bytes).toString("base64url");

const { publicKey, privateKey } = await subtle.generateKey(
  { name: "ECDSA", namedCurve: "P-256" },
  true,
  ["sign", "verify"],
);

// Public key: 65-byte uncompressed point (0x04 || x || y).
const publicRaw = new Uint8Array(await subtle.exportKey("raw", publicKey));
// Private key: the 32-byte scalar `d`, already base64url in the JWK export.
const { d } = await subtle.exportKey("jwk", privateKey);

const VAPID_PUBLIC_KEY = toBase64Url(publicRaw);
const VAPID_PRIVATE_KEY = d;

if (publicRaw.length !== 65 || Buffer.from(d, "base64url").length !== 32) {
  throw new Error("Unexpected key sizes — please re-run");
}

console.log(`
🌹 Fresh VAPID keys for rose-reminders

VAPID_PUBLIC_KEY=${VAPID_PUBLIC_KEY}
VAPID_PRIVATE_KEY=${VAPID_PRIVATE_KEY}

Next steps
──────────
1. In wrangler.toml, under [vars], set:

   VAPID_PUBLIC_KEY = "${VAPID_PUBLIC_KEY}"

2. Store the private key as a secret (paste it when asked):

   npx wrangler secret put VAPID_PRIVATE_KEY

3. For local development (npm run dev), create a file called .dev.vars containing:

   VAPID_PRIVATE_KEY="${VAPID_PRIVATE_KEY}"

Keep the private key secret and don't commit it. If you ever generate new keys,
the app has to subscribe again, because old subscriptions are tied to the old
public key.
`);
