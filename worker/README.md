# 🌹 rose-reminders

A tiny Cloudflare Worker that sends Rose's gentle reminders as **Web Push**
notifications, including to an iPhone with Rose installed on the Home Screen.

The app does the thinking. It works out *which* nudges to send and *when*, then
uploads the next week or so of reminders. This worker only stores that plan and
delivers each reminder on time. Each person gets their own small
[Durable Object](https://developers.cloudflare.com/durable-objects/), which
wakes up (with an alarm) exactly when the next reminder is due. It runs on
Cloudflare's **free plan**.

---

## Deploy it (about 10 minutes)

You need a free [Cloudflare account](https://dash.cloudflare.com/sign-up) and
[Node.js](https://nodejs.org) 20 or newer.

### 1. Install

```bash
cd worker
npm install
```

### 2. Generate your keys

```bash
npm run keys
```

This prints two keys:

- **`VAPID_PUBLIC_KEY`** is safe to share. It goes in `wrangler.toml`, and the
  app fetches it from the worker.
- **`VAPID_PRIVATE_KEY`** is a **secret**. Never commit it or paste it anywhere
  public.

Keep the terminal open; you'll need both in a moment.

### 3. Sign in to Cloudflare

```bash
npx wrangler login
```

A browser window opens. Approve it, then come back.

### 4. Store the private key as a secret

```bash
npx wrangler secret put VAPID_PRIVATE_KEY
```

Paste the private key when asked. If Wrangler says the worker doesn't exist yet
and offers to create it, answer **yes**.

### 5. Set the public settings

Open `wrangler.toml` and fill in the `[vars]` section:

```toml
[vars]
VAPID_PUBLIC_KEY = "B…the public key from step 2…"
VAPID_SUBJECT = "mailto:you@your-domain.com"   # how push services can contact you
ALLOWED_ORIGINS = "https://your-rose-app.example"  # where the app is hosted; "*" allows any origin
```

`ALLOWED_ORIGINS` can list several origins separated by commas, for example
`"https://rose.example,http://localhost:5173"`.

### 6. Deploy

```bash
npx wrangler deploy
```

Wrangler prints your worker's address, something like
`https://rose-reminders.<your-account>.workers.dev`.

**Quick check:** open `https://rose-reminders.<your-account>.workers.dev/api/vapid`
in a browser. You should see `{"publicKey":"B…"}`.

### 7. Connect the app

In the Rose app's environment file (for example `.env.production` next to the
app's `package.json`), add:

```bash
VITE_PUSH_SERVER=https://rose-reminders.<your-account>.workers.dev
```

Then rebuild and redeploy the app.

---

## iPhone and iPad notes

- You need **iOS / iPadOS 16.4 or newer**.
- Rose must be **installed to the Home Screen**: in Safari, tap Share → *Add to
  Home Screen*, then open Rose from that icon. Notifications don't work in a
  normal Safari tab.
- iOS asks for permission only after a tap, so turn reminders on from a button
  inside the app.
- You can manage notifications later in **Settings → Notifications → Rose**.
  Focus modes can hold reminders back.

---

## Local development

Create a file called `.dev.vars` in this folder containing
`VAPID_PRIVATE_KEY="…your private key…"`, then:

```bash
npm run dev        # http://localhost:8787
npm test           # unit tests (encryption, VAPID, scheduling)
npm run typecheck
```

`.dev.vars` is git-ignored. Push services need a public HTTPS worker to reach
real devices, so test real notifications against the deployed worker.

---

## API

Every route returns JSON, lives under `/api`, and supports CORS for the origins
in `ALLOWED_ORIGINS`. Routes marked 🔒 need `Authorization: Bearer <token>`.

| Method & path                  | Body                                                                 | Response                         |
| ------------------------------ | -------------------------------------------------------------------- | -------------------------------- |
| `GET /api/vapid`               | none                                                                 | `{ publicKey }`                  |
| `POST /api/subscribe`          | `{ subscription, tz?, id?, token? }`                                 | `{ id, token }`                  |
| 🔒 `PUT /api/schedule/:id`     | `{ notifications: [{ id, at, title, body, tag?, url?, data? }] }`    | `{ ok: true, count, nextAt }`    |
| 🔒 `POST /api/test/:id`        | optional `{ title?, body? }`                                         | `{ ok, status }` (push service's status) |
| 🔒 `DELETE /api/subscription/:id` | none                                                              | `{ ok: true }`                   |

- **subscribe:** send `pushSubscription.toJSON()` as `subscription`. If you also
  send a saved `id` and `token`, that subscriber's subscription is updated in
  place and the same `id`/`token` come back.
- **schedule:** each upload replaces the whole pending plan. The limits are:
  64 items, title ≤ 120 characters, body ≤ 300, `at` (epoch ms) no more than
  15 days ahead, and `url` must be relative (`/…`, `./…` or `?…`). Items more
  than 2 minutes in the past are quietly skipped.
- **Errors** come back as `{ error }` with status 400 (bad input), 401 (bad or
  missing token), 404 (unknown id), 403 (origin not allowed) or 502 (the push
  service rejected a test).

The service worker receives this JSON in its `push` event:
`{ title, body, tag?, url?, data? }`.

---

## Troubleshooting

- **Test notification returns `status: 403`**: the public and private keys
  don't match. Generate a new pair, update both, redeploy, and subscribe again
  in the app.
- **`Origin not allowed`**: add the app's exact origin (scheme + host + port)
  to `ALLOWED_ORIGINS`.
- **`not a recognised push service`**: the browser uses a push service this
  worker doesn't know yet. Add its host to `PUSH_SERVICE_HOSTS` in
  `src/webpush.ts`.
- **Watching what happens**: run `npx wrangler tail`, or open Workers &
  Pages → rose-reminders → Logs in the Cloudflare dashboard.

If a phone uninstalls the app or turns notifications off, the push service
answers "gone" and the worker deletes that subscriber's data automatically.
