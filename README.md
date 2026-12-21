# 🌹 Rose — gentle habits, in bloom

A phone-first habit app (PWA) with a soft, painted look. A hand-painted
watercolour rose sits on the home screen. It starts each week as a bud and
opens a little more every time you tend a habit. When the week is going
slowly it **rests**, lowering its head and softening its colour. It never
wilts or dies.

It's built for people who want encouragement without pressure, including ADHD
brains. One tap ticks a habit off, and a missed day never resets anything to
zero. Everything works offline, and your data never leaves the phone unless
you share it.

## What's inside

| | |
|---|---|
| **Today** | The rose, a seven-day strip (tap a day to fill in anything you forgot), and today's habits grouped into Morning / Afternoon / Evening / Any time. A part of the day folds away once everything in it is done. Tap the painted circle to complete a habit, use **+** to add an amount (a glass of water, 1,000 steps), or tap the name for details. |
| **Create your own** | Type a habit the way you'd say it. *"Drink 2 litres of water"*, *"walk 8k steps on weekdays"* or *"gym 3 times a week"* fills in the goal, unit, schedule and icon automatically. You can add an optional **"After I…"** cue, since anchoring a habit to an existing routine is one of the best-evidenced ways to make it stick. |
| **Science-backed ideas** | 30 habits grouped into Morning, Afternoon, Evening and Any time. Each one says why it works, gives a tip to make it easier, cites a source, and is marked strong, good or emerging evidence. Examples: morning daylight, waiting 90 minutes for coffee (marked as mixed evidence), 8,000 steps (Paluch 2022), 2 litres of water (EFSA), 5 a day, a protein breakfast, reading 10 pages, journalling, and a consistent bedtime (Windred 2024). |
| **Gentle progress** | Partial credit (1.25 of 2 L counts as 62%) and "rest today" days that don't count against you. *Expected by now* only counts the parts of the day that have already passed. Each habit shows **habit strength**, a forgiving moving average, instead of a streak, plus "Day 23 of roughly 66" (Lally et al., 2010). |
| **Reflect** | The week's score (0–100) with a kind word (*Budding*, *Blossoming*, *Flourishing*…), a per-habit, per-day breakdown, two or three specific insights (always including one gentle suggestion), a note to your future self, and a **garden** of past weeks' roses. |
| **Weekly bloom** | A 7-second painted animation (1080×1920 MP4, made on the phone with WebCodecs) of the week's rose opening, the score counting up and each habit's week appearing as dabs of paint. It can be shared straight to Instagram Stories or WhatsApp, or shared as an image. |
| **Reminders** | Duolingo-style: timed just before she *usually* does things, with varied messages chosen by a recovering bandit. Reminders never cover things already done, respect quiet hours, and back off and then pause if she's away. See below. |
| **Feel** | Haptics (including the iOS 18 switch trick), soft synthesised chimes (silent when the phone is on silent), petal bursts and spring animations. Reduced-motion is respected. |

## Run it

```bash
npm install
npm run dev        # http://localhost:5173 (also on your LAN, to try on a phone)
npm test           # scoring, parsing and reminder-engine tests
npm run build      # production PWA in dist/
```

## Put it online (so she can install it)

**GitHub Pages:** the workflow in `.github/workflows/pages.yml` builds and
publishes the app on every push to `main`. Turn it on under the repo's
Settings › Pages › Build and deployment › Source: **GitHub Actions**. (Pages on
a private repo needs a paid GitHub plan.) The app appears at
`https://<your-username>.github.io/rose/`.

**Cloudflare Pages** is free and sits next to the reminder worker:

```bash
npm run build
npx wrangler pages deploy dist --project-name rose
```

Netlify and Vercel also work. The build uses relative paths, so it can live at
a sub-path like `/rose/`.

### Installing on her iPhone

1. Open the site in **Safari**.
2. Tap **Share**, then **Add to Home Screen**, then **Add**.
3. Open Rose from the Home Screen. It runs full screen with a painted splash
   screen and works offline.

Rose also shows these steps in onboarding and in Settings.

## Reminders, Duolingo-style

Push notifications on iPhone only work for installed web apps (iOS 16.4+), and
they need a small server to send them. Rose splits the job in two:

- **The phone does the thinking** (`src/reminders/engine.ts`). Whenever she
  ticks something off, Rose re-plans the next eight days of nudges:
  - **Timing** comes from her own check-off times: a recency-weighted median
    of when she starts each part of the day, minus 15 minutes. Duolingo found
    "when you practised yesterday" to be a strong signal.
  - **Messages** are 23 hand-written lines, chosen by a *sleeping,
    recovering softmax bandit* (Yancey & Settles, KDD 2020). Messages she
    opens get favoured, and anything sent recently is penalised and slowly
    recovers, so they stay fresh.
  - **Restraint:** no nudge for anything already done, none in quiet hours,
    and weekly habits never nag. If she hasn't opened the app for a couple of
    days, she gets one warm note a day. On day 7 she gets a single *"We'll
    pause reminders for now"*, and then nothing until she comes back.
  - **Style:** *Gentle* (at most one a day), *Balanced* (one per part of the
    day, only if something's still waiting) or *Off*.
- **A tiny Cloudflare Worker delivers them** (`worker/`). It stores the
  uploaded plan and uses a Durable Object alarm to send each notification on
  time. It runs on the free plan, has no dependencies, and its encryption is
  tested against the RFC test vectors.

To switch reminders on:

1. Deploy the worker by following **[worker/README.md](worker/README.md)**
   (about 10 minutes).
2. Build the app with the worker's address:
   ```bash
   VITE_PUSH_SERVER=https://rose-reminders.<your-account>.workers.dev npm run build
   ```
3. Set `ALLOWED_ORIGINS` in `worker/wrangler.toml` to the app's address.
4. In the installed app, go to Settings › Reminders › **Turn on reminders**.

Without the worker, Rose still plans reminders and shows due ones gently
inside the app while it's open.

## Her data

Everything is stored on the device (`localStorage`, with persistent storage
requested). In Settings › *Back up my garden* she can export a JSON file, and
she can restore it on any device. Nothing is sent anywhere, apart from the
reminder text if she turns reminders on.

## Project map

```
src/
  art/          the painted rose: 3-D petal model → projected → watercolour washes
  components/   rose canvas, painted check dabs, petal bursts, sheets, tab bar
  screens/      Today, Habits, Reflect, Add, habit detail, Settings, Onboarding, Share
  lib/          store, dates, scoring, habit library, natural-language parsing
  reminders/    planner, message templates, push client
  share/        weekly bloom card: one renderer for preview, image and MP4
  sw.ts         offline cache + push/notification handlers
worker/         Cloudflare Worker that delivers the reminders
lab/            dev pages for tuning the rose, the share card and the icons
scripts/        icon & iOS splash generator (renders the real rose)
```

To regenerate the icons and splash screens after changing the rose, run
`npm run dev` and then `npm run assets` (needs Playwright with Chromium).
