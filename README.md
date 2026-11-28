# Project Phoenix — 3D Personal City OS (PWA)

Live App: **https://dragofreeze2.github.io/project-phoenix/**

An interactive, mobile-first **3D Architectural City Progressive Web App** built with React, TypeScript, Three.js (`UnrealBloomPass` + PBR reflections + GLSL atmospheric sky dome), and offline Islamic prayer astronomy (`adhan`).

## The 7 Handcrafted 3D Buildings

1. **Town Hall HQ (Phoenix Citadel)** — Sculpted Golden Phoenix Wings & orbiting brass astrolabe rings around a live ember beacon that scales with your daily momentum. Includes Daily Promises (kept/missed), honest end-of-day log, 7-day habit consistency strips, your **10 selected skills** with live stopwatch timers, plus a guided **Physiological Sigh / Box Breathing** pacer and **Ultradian Deep Work** timer.
2. **The Masjid** — Sculpted pointed golden dome (`LatheGeometry`) and twin minarets. Offline prayer calculation (Erbil default + 1-tap GPS detect), **custom per-prayer minute offsets** (`−60m` to `+60m` individually per prayer), live **SVG Qibla Compass**, countdown, and daily check-off.
3. **Iron Loft Gym** — Industrial brick & sawtooth skylight loft with rooftop Olympic barbell monument. **Casio GBD-H2000** step tracker & workout tag, Caliber-style Push/Pull/Legs templates + sets/reps/weight volume logger, built-in rest timer with chime, body-weight trend chart, and private compressed progress photos stored locally in IndexedDB.
4. **The Kitchen** — Stone culinary cottage with glass herb conservatory. Cronometer-style calories, protein, carbs, fat, water log, custom editable meal staples, and Personal Recipe Vault with 1-tap macro logging.
5. **Ember Smoke & Flavor HQ (Restaurant)** — Brick & cedar BBQ smokehouse with glowing offset barrel smoker, rising smoke plume, and warm Edison string lights. Live sales rep counter, action tasks, Erbil reviewer/influencer outreach CRM, guided **30-min Daily Voice Training Routine**, and **Chris Voss / ESF Sales Rehearsal Deck**.
6. **The Data Center** — Brutalist obsidian server monolith with glowing server-rack LED matrices, spinning rooftop chillers, and sweeping dish. Vault for saved AI Reels (skills, prompts, MCP connectors, workflows) with search, category filters, 1-tap **Copy Full Inbox Digest for Antigravity / AI Studio**, and AI project links.
7. **The Dojo** — Curved-eave two-tier pagoda with vermilion Torii gate, glowing shoji screens, and blooming sakura tree with drifting petals. Synthesized **Web Audio boxing gym bell**, 10-second warning clapper, live boxing combo caller, session log, and 5-stage **Kick-Up** progression.

## Smart Reel Router & Android PWA Share Sheet

Open **https://dragofreeze2.github.io/project-phoenix/** on your phone in Chrome and tap **Install App / Add to Home Screen**. Because `manifest.webmanifest` registers the **Web Share Target API**, you can tap **Share → Project Phoenix** straight from Instagram Reels, TikTok, YouTube, or Telegram to auto-route recipes into **The Kitchen** and AI/tech Reels into **The Data Center**.

## Gemini / AI Studio Integration

Open **Settings** (gear icon) and paste your free [Google AI Studio API key](https://aistudio.google.com/apikey). Your key stays strictly in browser `localStorage`, is sent via `x-goog-api-key` header directly to Google Gemini, and is stripped from JSON backups.

## Local Development

```bash
npm install
npm run dev       # local dev server
npm run verify    # core logic self-check (prayer offsets, link router, URL safety)
npm run build     # typecheck + production bundle
```
