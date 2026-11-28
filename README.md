# Project Phoenix — 3D Personal City OS (PWA)

An interactive, mobile-first **3D City Progressive Web App** built with React, TypeScript, Three.js, and offline Islamic prayer astronomy (`adhan`), designed to unify habits, fitness, nutrition, recipes, restaurant growth, martial arts, saved AI Reels, and Gemini AI in one place.

## The 7 Buildings

1. **Town Hall HQ (Phoenix Spire)** — Daily promises kept/missed, honest end-of-day log, habit streaks, your **10 selected skills** with daily caps, plus a guided **Physiological Sigh / Box Breathing** pacer and **Ultradian Deep Work** timer. The spire flame grows with your daily momentum.
2. **The Masjid** — Offline prayer times (defaulted to Erbil with 1-tap GPS detect & calculation method picker), **custom per-prayer minute offsets** (`-60m` to `+60m` individually for Fajr, Sunrise, Dhuhr, Asr, Maghrib, Isha), next-prayer countdown, and daily prayer check-off.
3. **Iron Loft Gym** — Caliber-style workout logger (sets × reps × weight kg + volume), **Casio GBD-H2000** daily step tracker & workout source tag, body measurements, physique goals, and private on-device **progress photos** (compressed into IndexedDB).
4. **The Kitchen** — Cronometer-style daily calorie/macro & water tracker + **Personal Recipe Vault** fed directly by shared video links.
5. **Ember Smoke & Flavor (Restaurant HQ)** — Focused on **Marketing & Sales** + **Voice Training** with a live sales rep counter, action task board, and Erbil reviewer/influencer outreach tracker.
6. **The Data Center** — Your ironic AI vault for Reels about agent skills, prompts, MCP connectors, and workflows (replacing Telegram/WhatsApp Saved Messages), with 1-tap prompt copy for **Antigravity / AI Studio** and an AI Projects launcher.
7. **The Dojo** — Customizable boxing/martial arts round timer, training session log, and 5-stage **Kick-Up** progression tracker.

## Smart Reel Router & Android PWA Share Sheet

Install Project Phoenix on your phone (`Chrome → Add to Home Screen / Install App`). Because `public/manifest.webmanifest` registers the **Web Share Target API**, you can tap **Share → Project Phoenix** directly from Instagram Reels, YouTube, TikTok, or Telegram to automatically classify and file recipes into **The Kitchen** and AI/tech Reels into **The Data Center**.

## Gemini / AI Studio Integration

Open **Settings** (top-right gear icon) and paste your free [Google AI Studio API key](https://aistudio.google.com/apikey). Your key stays exclusively in browser `localStorage`, is sent via `x-goog-api-key` header directly to Gemini, and is automatically stripped from JSON backups.

## Local Development & Deployment

```bash
npm install
npm run dev       # local dev server
npm run build     # typecheck + production bundle
npm run verify    # core logic self-check (prayer offsets, link router, URL safety)
```

Ready to push to **GitHub** and deploy straight to **Vercel** (`vercel.json` is preconfigured for SPA routing and PWA headers).
