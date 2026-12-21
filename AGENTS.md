# Project Phoenix — Agent Operating Guide

> Read this at the start of every new chat before touching code or proposing commands.

## 1. User & Working Style
- **User:** Muhannad AlHadidy (`DragoFreeze2`), UKH Erbil (CS & AI, UG1 G2), Iraq.
- **Device:** iPhone-only (iPhone 17 Pro Max). Runs all VPS commands in **Termius**.
- **Communication:** Keep responses concise, direct, and copy-paste friendly.
- **Quota-conscious:**
  - Prefer small, targeted edits over broad rewrites.
  - Do **not** spawn `/teamwork` or parallel subagents unless explicitly asked.
  - Keep command outputs short (no giant log dumps).
  - Never ask the user to paste secrets/tokens/keys in chat (they live in app Settings or VPS `.env`).

## 2. Hard Rules (Never Break)
- **Never modify Phoenix Gym's Caliber UI:** do not touch `src/components/gym/`, `GymPanel.tsx`, or `.cal-*` styles.
- **Mobile-first:** design for `390×844` and `844×390`, touch targets ≥ `44px`, zero horizontal overflow.
- **Infrastructure:** strictly **$0/month**.
- **UI design:** Apple continuous-squircle corners + real `glisse` Liquid Glass components.
  - Exception: the prayer-clock camera cutout intentionally uses **sharp 90° corners**.
- **Links:** always give the live PWA URL `https://dragofreeze2.github.io/project-phoenix/` — never `localhost`.

## 3. Repo, Build & Deploy Workflow
- **Repo:** `DragoFreeze2/project-phoenix` (`main` branch). Pushing to `main` auto-deploys the PWA to GitHub Pages.
- **Stack:** React + TypeScript + Vite PWA + Cloudflare Worker (`worker/phoenix-push-worker.js`) + Azure VPS (`vps/`).
- **Before pushing frontend changes:**
  1. Bump `CACHE_NAME` in `public/sw.js` (e.g., `project-phoenix-v108` → `v109`).
  2. Run `npm run lint && npm run verify && npm run build`.
     - `verify` must pass `10/10`.
     - One pre-existing lint warning in `PhoenixAIModal.tsx` (`prefillPrompt` set-state-in-effect) is known and non-blocking.
  3. Commit and push to `main`.
- **Docs-only or VPS-only commits:** skip `sw.js` bump and frontend build; validate Python with `python3 -m py_compile` or Node with `node --check`.
- **Dev Inbox:** When the user says "check dev" or "check inbox", fetch:
  ```bash
  curl -s -m 15 https://phoenix-push.muhannedausama-us.workers.dev/dev/inbox
  ```

## 4. VPS (`phoenix-vm`) & Termius Command Structure
- **Host:** Azure for Students Ubuntu 24.04 (`Standard_B2ats_v2`, 1 GiB RAM, Spain Central).
- **IP / Domain:** `158.158.106.124` / `https://158.158.106.124.sslip.io` | User: `azureuser`.
- **Repo path on VPS:** `~/phoenix-vps`.
- **No devbox SSH:** This environment cannot SSH into `phoenix-vm` or run `az`. Always give the user exact Termius commands.

### Mandatory Termius Command Rules
1. **Single-line only** — never use `\` line continuations (Termius flattens them and breaks syntax).
2. **Run from `~` (no `cd` needed)** — always use `git -C ~/phoenix-vps` and `docker compose -f ~/phoenix-vps/vps/sandbox/docker-compose.yml`.
3. **Always reload/restart Caddy** after any `Caddyfile` or route change (Docker Compose does not reload mounted Caddyfiles).

### Standard Termius One-Liners
- **Rebuild specific container(s) (e.g., `telegram`, `sandbox`, `mcp`, `moodle`):**
  ```bash
  git -C ~/phoenix-vps pull --ff-only && sudo docker compose -f ~/phoenix-vps/vps/sandbox/docker-compose.yml up -d --build <service> && sudo docker restart phoenix-caddy
  ```
- **MCP + Caddy fast update:**
  ```bash
  git -C ~/phoenix-vps pull --ff-only && sudo docker compose -f ~/phoenix-vps/vps/sandbox/docker-compose.yml up -d --build mcp caddy && sudo docker exec phoenix-caddy caddy reload --config /etc/caddy/Caddyfile
  ```
- **Full stack update (preserves `.env`, `VPS_TOKEN`, Telegram session, certs):**
  ```bash
  git -C ~/phoenix-vps pull --ff-only && bash ~/phoenix-vps/vps/sandbox/install.sh
  ```

## 5. Services & Architecture Map
| Service | Path | Port | Purpose |
|---|---|---|---|
| `sandbox` | `vps/sandbox/` | 8787 | Docker code runner (Python/Java/Node/Bash) + async AI job relay (`/ai/jobs`) |
| `moodle` | `vps/moodle-indexer/` | 8788 | SQLite FTS5 slide indexer (PDF/PPTX/DOCX), synced via Worker |
| `telegram` | `vps/telegram-sorter/` | 8789 | Telegram Saved Messages sync + The Cinema (`/media/*`, FFmpeg, yt-dlp, Gemini multimodal, delete tombstones) |
| `mcp` | `vps/mcp/` | 8790 | Project Phoenix MCP server with OAuth 2.1 (`https://158.158.106.124.sslip.io/mcp`) |
| `phoenix-caddy` | `vps/sandbox/Caddyfile` | 80/443 | HTTPS reverse proxy for `/moodle/*`, `/telegram/*`, `/media/*`, `/mcp*`, `/.well-known/*`, default → `sandbox` |
| Cloudflare Worker | `worker/phoenix-push-worker.js` | — | `https://phoenix-push.muhannedausama-us.workers.dev` (Push, Moodle proxy, Health sync, Dev Inbox) |

- **Tailscale:** VPS IP is `100.97.104.43` (exit node approved & active; AdGuard Home DNS running at `100.97.104.43:8080` with Tailscale Override DNS ON; 2 GB swap active). iPhone keeps Tailscale ON with exit node = None for daily use; enable `phoenix-vm` exit node only for public Wi-Fi or Spain IP.
- **Deeper docs in repo:** `PROJECT.md` (Cinema/Vault architecture), `docs/graphify/PHOENIX_MCP_AND_INFRA.md` (MCP & infra blueprint).

## 6. Tooling Split
- **Video editing / reel creation:** Handled in **Gemini app Task Mode** (uses Google's persistent remote Linux computer with `~/tools/make_reel.sh`, `~/reels/{raw,inspo,out}`, FFmpeg + `faster-whisper` + ASS captions — zero Antigravity quota, won't overload the 1 GiB VPS).
- **Project Phoenix (The Cinema):** Organizes, searches, and plays saved reels.

## 7. Parked / Future Projects (Backlog)
- **Black Shark 5 Pro → home server (waiting on mouse + USB-C-to-HDMI hub):** Factory reset, USB-C hub (HDMI + OTG mouse/keyboard), bypass charging, Tailscale, Termux + `openssh`, RustDesk (`adb shell appops set com.carriez.flutter_hbb PROJECT_MEDIA allow`). Handle Android first-unlock on reboot via no lock or USB keyboard.
- **Offline ML prayer-clock reader (waiting on more real masjid photos):** **User wants to write the code and build this project himself — AI should guide and explain simply, NOT write the ML code for him unless he asks.** (User's ML background: NumPy XOR in Pydroid.) Plan: 30–50 real masjid photos + scraped datasets → label 4 corners in Roboflow *before* augmentation/splits → Colab `YOLOv11n-pose` + tiny digit CNN → ONNX in `public/models/` via `onnxruntime-web` behind `src/services/offlineClockReader.ts`.
- **Optional VPS add-ons (not needed unless requested):** Dozzle, Uptime Kuma, Telegram weekly digest.
