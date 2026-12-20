# Project Phoenix — Infrastructure & MCP Architecture Blueprint

> **Purpose:** Single-file reference for new chats (placed in `docs/graphify/` alongside where the `graphify` skill checks `docs/graphify/GRAPH_REPORT.md`, because `graphify-out/` is gitignored). Read this file first to know the full VPS, Cloudflare Worker, storage, and planned MCP architecture without rescanning the repo.

---

## 1. Core App & Storage Model

- **App:** Mobile-first offline-first 3D Personal City PWA deployed to GitHub Pages (`https://dragofreeze2.github.io/project-phoenix/`).
- **Live State:** Stored locally in browser `localStorage` (`PhoenixState` in `src/types/phoenix.ts`) + IndexedDB (private compressed gym progress photos, binary assets).
- **Cloud Backup (`src/services/cloudBackup.ts`):** Client-side **end-to-end encrypted** (AES-GCM via PBKDF2 passphrase, max 512 KB) pushed to Cloudflare KV (`PHOENIX_KV`) via `POST /backup/push` and pulled via `GET /backup/pull`.
- **Key `PhoenixState` Slices (`src/types/phoenix.ts`):**
  - Town Hall: `promises`, `habits`, `reflections`, `skills`
  - Gym: `workouts`, `gymPlans`, `cardioEntries`, `exerciseNotes`, `dailySteps`, `measurements`, `gymGoals`, `progressPhotos` *(private — never expose to MCP)*
  - Kitchen: `foodEntries`, `customStaples`, `dailyWater`, `nutritionTargets`, `recipes`
  - Restaurant (ESF HQ): `restaurantTasks`, `outreachContacts`, `salesRepsLogged`, `socialChannels`, `reelScripts`
  - Masjid: `prayerSettings`, `prayersCompleted`, `fastingLog`, `quranProgress`, `azkarProgress`, `hadithFavorites`
  - Dojo: `dojoSessions`, `kickUpMilestones`, `dojoCompletedLessons`
  - University / Vault / Data Center: `university`, `vault`, `dataCenterItems`, `aiProjects`

---

## 2. Existing VPS Stack (`vps/`)

Managed via Docker Compose (`vps/sandbox/docker-compose.yml`) behind **Caddy** (`vps/sandbox/Caddyfile`) with automatic HTTPS on `https://{$VPS_DOMAIN}` and shared `VPS_TOKEN` bearer auth.

| Container | Internal Port | Caddy Route (`{$VPS_DOMAIN}`) | Source | Endpoints |
| :--- | :--- | :--- | :--- | :--- |
| `phoenix-caddy` | `80`, `443` | Entrypoint (auto TLS) | `vps/sandbox/Caddyfile` | Reverse-proxies all services below |
| `phoenix-sandbox` | `8787` | `/*` (fallback) | `vps/sandbox/server.mjs` | `GET /health`, `POST /ai/jobs`, `GET /ai/jobs/:id`, `POST /sandbox/run` |
| `phoenix-moodle` | `8788` | `/moodle/*` | `vps/moodle-indexer/indexer.py` | `GET /moodle/health`, `GET /moodle/files`, `POST /moodle/sync-now`, `POST /moodle/search` |
| `phoenix-telegram` | `8789` | `/telegram/*`, `/media/*` | `vps/telegram-sorter/sorter.py` | `GET /media/items`, `POST /telegram/search`, `POST /media/ingest`, `DELETE ...` |
| AdGuard Home | Tailscale | Private DNS | `vps/adguard/install.sh` | Private Tailscale AdGuard Home installer |

---

## 3. Existing Cloudflare Worker (`worker/`)

- **URL:** `https://phoenix-push.muhannedausama-us.workers.dev` (`worker/phoenix-push-worker.js`, `worker/wrangler.toml`)
- **Storage:** KV namespace `PHOENIX_KV` (`d379eccc022045c5991087918b103827`), 1-min cron trigger (`* * * * *`).
- **Existing Routes:**
  - Push & Widget: `GET /`, `GET /widget/summary`, `POST /subscribe`, `POST /test`, `POST /callmebot/test`
  - Health & Backup: `GET|POST /health`, `POST /backup/push`, `GET /backup/pull`
  - Moodle Bridge: `GET /moodle/calendar`, `GET /moodle/sync`, `GET|HEAD /moodle/file`, `GET /moodle/alert`, `GET /moodle/alerts`, `POST /moodle/webhook`, `POST /moodle/test-alert`
  - AI & Dev Bridge: `GET /ai/fetch`, `GET|POST|DELETE /dev/inbox`, `GET /dev/screenshot`

---

## 4. Planned Project Phoenix MCP Server (Agreed Architecture: Option 1)

### Chosen Strategy: **Sync-Queue + Selective Snapshot**
Chosen over live server-backed state because it:
1. Keeps the PWA 100% offline-first (zero sync conflicts in Gym/Masjid/offline).
2. Keeps the E2EE vault, API keys, and private progress photos strictly local.
3. Makes every AI write auditable and undoable (queued JSON commands instead of blind DB overwrites).
4. Keeps the MCP tool schema identical if we ever upgrade to live server-backed state later.

### Hosting & Transport
- **New Container:** `phoenix-mcp` (`vps/mcp/`, internal port `8790`) added to `vps/sandbox/docker-compose.yml` with persistent volume `mcp_data:/data` (SQLite or JSON store).
- **Caddy Route:** Add `handle /mcp* { reverse_proxy mcp:8790 }` to `vps/sandbox/Caddyfile` → automatically served over trusted HTTPS at `https://{$VPS_DOMAIN}/mcp`.
- **Dual Interface (AI-Agnostic):**
  1. **MCP Streamable HTTP** (`/mcp`) with OAuth 2.1 / Bearer token — connects directly to **Gemini Connected Apps** (`Settings → Connected Apps → Add a custom app`), **Tasks in Gemini**, Claude, and Antigravity.
  2. **REST Mirror** (`/mcp/api/*`) — same tools exposed as simple JSON endpoints so a **Gemini Tasks Skill** (like the existing Moodle worker skill) can call them even if consumer custom-MCP is region-gated.

### Data Flow
- **Reads (Selective Snapshot + Live VPS Indexers):**
  - PWA periodically (and on state save, debounced) pushes a **non-sensitive readable snapshot** of selected modules (`university`, `promises`, `habits`, `restaurantTasks`, `foodEntries` today, `workouts` recent, `recipes`, `dataCenterItems`, `vault` metadata) to `POST /mcp/sync/snapshot` (authenticated via `VPS_TOKEN`).
  - `phoenix-mcp` can also query `http://moodle:8788` (`/moodle/files`, `/moodle/search`) and `http://telegram:8789` (`/media/items`, `/telegram/search`) directly over the internal Docker network to summarize course files and saved media.
- **Writes (Auditable Command Queue):**
  - Any mutating MCP tool appends a typed command `{ id, tool, payload, source, createdAt, status: "pending" }` to the VPS queue.
  - When the PWA opens, gains focus, or syncs, it fetches `GET /mcp/sync/commands?status=pending`, applies each mutation deterministically into `PhoenixState`, acks via `POST /mcp/sync/commands/ack`, and shows a toast/activity log with **Undo**.

### Planned V1 MCP Tools
- **Read-only (`readOnlyHint: true`):**
  - `get_daily_summary` — Today's promises, habits, prayers, deadlines, calories/macros, and gym status.
  - `list_deadlines` — Upcoming university/Moodle quizzes, assignments, and custom deadlines.
  - `list_tasks` — Promises, restaurant tasks, and open action items.
  - `search_moodle_files` — Queries `phoenix-moodle` (`/moodle/search`, `/moodle/files`) for summaries/study prep.
  - `search_vault_media` — Queries `phoenix-telegram` (`/media/items`, `/telegram/search`) and Data Center items.
- **Write / Mutate (enqueued for PWA sync, confirmation-friendly):**
  - `add_deadline` / `update_deadline` — Add or edit a quiz/exam/assignment deadline.
  - `add_task` / `complete_task` — Add or complete a daily promise or restaurant task.
  - `log_meal` — Add a food entry (calories/protein/carbs/fat) to Kitchen.
  - `log_workout` — Record a workout or cardio entry in Gym.
  - `save_reel_link` — Route a saved link/note into Kitchen or Data Center.

### V1 Implementation Status (Shipped)
- **VPS MCP Server:** `vps/mcp/server.mjs` + `vps/mcp/Dockerfile` (zero-dependency Node 22 ESM, Streamable HTTP MCP `/mcp`, OAuth 2.1 with DCR + static `MCP_CLIENT_ID`/`MCP_CLIENT_SECRET` + `VPS_TOKEN` approval screen, REST mirror `/mcp/api/*`, PWA sync `/mcp/sync/*`, internal Docker calls to `moodle:8788` & `telegram:8789`).
- **VPS Routing:** Wired into `vps/sandbox/docker-compose.yml` (`phoenix-mcp` on `:8790`, `mcp_data` volume) and `vps/sandbox/Caddyfile` (`/mcp*` and `/.well-known/oauth-*`).
- **PWA Sync:** `src/services/mcpSync.ts` wired into `src/App.tsx` (3s debounced selective snapshot push + mount/focus/visibility command-queue drain with inline **Undo** toast).

### Deploying on VPS (`phoenix-vm` via Termius, from `~`) & Connecting Gemini
1. **Fast targeted MCP + Caddy update** (paste directly in `~` — no `cd` needed):
   ```bash
   git -C ~/phoenix-vps pull --ff-only && sudo docker compose -f ~/phoenix-vps/vps/sandbox/docker-compose.yml up -d --build mcp caddy && sudo docker exec phoenix-caddy caddy reload --config /etc/caddy/Caddyfile
   ```
   *(Or full stack update from `~`: `bash ~/phoenix-vps/vps/sandbox/install.sh` — preserves `.env`, `VPS_TOKEN`, Telegram session, and HTTPS certs.)*
2. **In Gemini (`gemini.google.com` → Settings → Connected Apps → Connect to an MCP server):**
   - **MCP Server URL:** `https://158.158.106.124.sslip.io/mcp` (or `https://<your-VPS_DOMAIN>/mcp`)
   - Leave Client ID / Client secret blank for automatic Dynamic Client Registration (or enter `MCP_CLIENT_ID` / `MCP_CLIENT_SECRET` if you set them in `.env`).
   - Tap **Next** → enter your `VPS_TOKEN` on the approval screen → **Approve & Connect**.
