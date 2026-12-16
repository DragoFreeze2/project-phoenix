import asyncio
import hmac
import json
import os
import re
import sqlite3
import subprocess
import threading
import time
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from telethon import TelegramClient

PORT = int(os.environ.get("PORT", "8789"))
VPS_TOKEN = os.environ.get("VPS_TOKEN", "").strip()
DATA_DIR = os.environ.get("DATA_DIR", "/data")
CONFIG_PATH = os.path.join(DATA_DIR, "telegram_config.json")
SESSION_PATH = os.path.join(DATA_DIR, "phoenix_telegram")
DB_PATH = os.path.join(DATA_DIR, "ig_links.db")
SYNC_INTERVAL_SEC = max(1800, int(os.environ.get("SYNC_INTERVAL_SEC", "21600")))
MAX_MESSAGES_SCAN = int(os.environ.get("MAX_MESSAGES_SCAN", "600"))

CATEGORIES = [
    "Gym & Fitness",
    "Coding & AI",
    "Food & Cooking",
    "Deen & Motivation",
    "Business & Marketing",
    "University & Study",
    "Tech & Gear",
    "Style & Lifestyle",
    "Funny & Memes",
    "Other",
]

IG_URL_RE = re.compile(
    r"https?://(?:www\.|m\.)?(?:instagram\.com|instagr\.am|ddinstagram\.com|kkinstagram\.com)/(?:(?:share/(?:reel|p|tv)/?)|share/|reel/|reels/|p/|tv/)([A-Za-z0-9_-]+)[^\s]*",
    re.IGNORECASE,
)

if not VPS_TOKEN:
    raise SystemExit("[phoenix-telegram] FATAL: VPS_TOKEN env var is required.")

os.makedirs(DATA_DIR, exist_ok=True)

sync_lock = threading.Lock()
sync_state = {
    "syncing": False,
    "lastSyncAt": None,
    "lastNewLinks": 0,
    "lastError": None,
}


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = get_db()
    with conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS ig_links (
                shortcode TEXT PRIMARY KEY,
                url TEXT NOT NULL,
                creator TEXT NOT NULL DEFAULT '',
                title TEXT NOT NULL DEFAULT '',
                caption TEXT NOT NULL DEFAULT '',
                user_note TEXT NOT NULL DEFAULT '',
                category TEXT NOT NULL DEFAULT 'Other',
                tags TEXT NOT NULL DEFAULT '',
                message_id INTEGER NOT NULL DEFAULT 0,
                saved_at TEXT NOT NULL DEFAULT '',
                indexed_at TEXT NOT NULL DEFAULT ''
            )
            """
        )
        conn.execute(
            """
            CREATE VIRTUAL TABLE IF NOT EXISTS ig_links_fts USING fts5(
                shortcode,
                creator,
                title,
                caption,
                user_note,
                category,
                tags,
                content='ig_links',
                content_rowid='rowid',
                tokenize='porter unicode61'
            )
            """
        )
        conn.execute(
            """
            CREATE TRIGGER IF NOT EXISTS ig_links_ai AFTER INSERT ON ig_links BEGIN
                INSERT INTO ig_links_fts(rowid, shortcode, creator, title, caption, user_note, category, tags)
                VALUES (new.rowid, new.shortcode, new.creator, new.title, new.caption, new.user_note, new.category, new.tags);
            END
            """
        )
        conn.execute(
            """
            CREATE TRIGGER IF NOT EXISTS ig_links_ad AFTER DELETE ON ig_links BEGIN
                INSERT INTO ig_links_fts(ig_links_fts, rowid, shortcode, creator, title, caption, user_note, category, tags)
                VALUES ('delete', old.rowid, old.shortcode, old.creator, old.title, old.caption, old.user_note, old.category, old.tags);
            END
            """
        )
    conn.close()


def load_config() -> dict:
    if not os.path.exists(CONFIG_PATH):
        return {}
    try:
        with open(CONFIG_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def is_logged_in() -> bool:
    cfg = load_config()
    return bool(cfg.get("api_id") and cfg.get("api_hash") and os.path.exists(f"{SESSION_PATH}.session"))


def fetch_ig_metadata(url: str) -> dict:
    try:
        proc = subprocess.run(
            ["yt-dlp", "--dump-single-json", "--no-download", "--no-warnings", url],
            capture_output=True,
            text=True,
            timeout=18,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            data = json.loads(proc.stdout.strip().splitlines()[-1])
            return {
                "creator": str(data.get("uploader_id") or data.get("uploader") or data.get("channel") or "").strip(),
                "title": str(data.get("title") or "").strip()[:240],
                "caption": str(data.get("description") or "").strip()[:1200],
            }
    except Exception:
        pass

    # Lightweight HTML meta fallback
    try:
        req = urllib.request.Request(
            url,
            headers={"User-Agent": "Mozilla/5.0 (compatible; PhoenixBot/1.0)"},
            method="GET",
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            html = resp.read(120_000).decode("utf-8", errors="ignore")
        title_m = re.search(r'<meta[^>]+property="og:title"[^>]+content="([^"]+)"', html, re.I)
        desc_m = re.search(r'<meta[^>]+property="og:description"[^>]+content="([^"]+)"', html, re.I)
        return {
            "creator": "",
            "title": (title_m.group(1) if title_m else "").strip()[:240],
            "caption": (desc_m.group(1) if desc_m else "").strip()[:1200],
        }
    except Exception:
        return {"creator": "", "title": "", "caption": ""}


def classify_keyword(text: str) -> tuple[str, str]:
    low = text.lower()
    rules = [
        ("Gym & Fitness", ["gym", "workout", "bench", "squat", "deadlift", "protein", "hypertrophy", "calisthenics", "boxing", "muay thai", "mma", "cardio", "muscle", "bicep", "tricep", "abs", "bulk", "cut"]),
        ("Coding & AI", ["python", "java", "javascript", "react", "github", "docker", "linux", "ai", "llm", "gemini", "claude", "coding", "programming", "developer", "algorithm", "machine learning", "vps"]),
        ("Food & Cooking", ["recipe", "cook", "chicken", "steak", "pasta", "smoke", "bbq", "burger", "sauce", "meal prep", "calories", "bake", "grill", "restaurant"]),
        ("Deen & Motivation", ["quran", "allah", "islam", "sunnah", "fajr", "dua", "hadith", "masjid", "prayer", "discipline", "mindset", "stoic", "habit"]),
        ("Business & Marketing", ["marketing", "sales", "business", "startup", "brand", "reel", "hook", "viral", "content", "agency", "client", "money", "ecommerce"]),
        ("University & Study", ["exam", "study", "lecture", "calculus", "linear algebra", "matrix", "university", "math", "notes", "flashcard"]),
        ("Tech & Gear", ["iphone", "macbook", "laptop", "rtx", "gpu", "setup", "desk", "app", "gadget", "camera", "pc"]),
        ("Style & Lifestyle", ["outfit", "fashion", "watch", "haircut", "grooming", "fragrance", "perfume", "style", "travel"]),
        ("Funny & Memes", ["meme", "funny", "lmao", "bro", "comedy", "skit", "joke"]),
    ]
    best_cat = "Other"
    best_hits: list[str] = []
    for cat, words in rules:
        hits = [w for w in words if w in low]
        if len(hits) > len(best_hits):
            best_hits = hits
            best_cat = cat
    return best_cat, ", ".join(best_hits[:5])


def classify_with_gemini(items: list[dict], api_key: str) -> dict[str, tuple[str, str]]:
    if not api_key or not items:
        return {}
    prompt_lines = [
        f"Categorize each Instagram saved link into EXACTLY ONE of: {', '.join(CATEGORIES)}.",
        'Return ONLY valid JSON array: [{"shortcode": "...", "category": "...", "tags": "tag1, tag2, tag3"}]',
        "",
    ]
    for it in items:
        summary = f"{it['creator']} | {it['title']} | {it['caption'][:260]} | note: {it['user_note'][:120]}"
        prompt_lines.append(f"- {it['shortcode']}: {summary}")

    payload = {
        "contents": [{"role": "user", "parts": [{"text": "\n".join(prompt_lines)}]}],
        "generationConfig": {"temperature": 0.1, "responseMimeType": "application/json"},
    }
    endpoint = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent"
    req = urllib.request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        arr = json.loads(text)
        out: dict[str, tuple[str, str]] = {}
        if isinstance(arr, list):
            for entry in arr:
                sc = str(entry.get("shortcode") or "").strip()
                cat = str(entry.get("category") or "Other").strip()
                if cat not in CATEGORIES:
                    cat = "Other"
                tags = str(entry.get("tags") or "").strip()[:160]
                if sc:
                    out[sc] = (cat, tags)
        return out
    except Exception as exc:
        print(f"[phoenix-telegram] Gemini batch classify fallback: {exc}")
        return {}


async def _scan_saved_messages(cfg: dict) -> dict:
    print("[phoenix-telegram] Searching entire Telegram Saved Messages for Instagram links...", flush=True)
    client = TelegramClient(SESSION_PATH, int(cfg["api_id"]), str(cfg["api_hash"]))
    await client.connect()
    if not await client.is_user_authorized():
        await client.disconnect()
        raise RuntimeError("Telegram not authorized yet. Run auth.py in Termius first.")

    conn = get_db()
    existing = {row["shortcode"] for row in conn.execute("SELECT shortcode FROM ig_links").fetchall()}
    conn.close()

    raw_items: list[dict] = []
    seen_batch: set[str] = set()
    scanned = 0

    async for msg in client.iter_messages("me", search="instagram", limit=MAX_MESSAGES_SCAN):
        scanned += 1
        text = (msg.message or "").strip()
        if not text:
            continue
        matches = list(IG_URL_RE.finditer(text))
        if not matches:
            continue
        user_note = IG_URL_RE.sub("", text).strip()[:300]
        saved_at = msg.date.isoformat() if msg.date else ""

        for m in matches:
            shortcode = m.group(1)
            if shortcode in existing or shortcode in seen_batch:
                continue
            seen_batch.add(shortcode)
            matched_url = m.group(0).split("?")[0]
            low_u = matched_url.lower()
            if "/share/" in low_u:
                clean_url = matched_url
            elif "/reel" in low_u:
                clean_url = f"https://www.instagram.com/reel/{shortcode}/"
            else:
                clean_url = f"https://www.instagram.com/p/{shortcode}/"
            raw_items.append(
                {
                    "shortcode": shortcode,
                    "url": clean_url,
                    "user_note": user_note,
                    "message_id": int(msg.id),
                    "saved_at": saved_at,
                }
            )

    await client.disconnect()
    print(
        f"[phoenix-telegram] Found {scanned} Instagram messages -> {len(raw_items)} new links to index!",
        flush=True,
    )

    gemini_key = str(cfg.get("gemini_api_key") or os.environ.get("GEMINI_API_KEY") or "").strip()
    total_saved = 0

    for i in range(0, len(raw_items), 15):
        chunk = raw_items[i : i + 15]
        enriched: list[dict] = []
        for item in chunk:
            meta = fetch_ig_metadata(item["url"])
            enriched.append(
                {
                    **item,
                    "creator": meta["creator"],
                    "title": meta["title"],
                    "caption": meta["caption"],
                }
            )

        ai_map = classify_with_gemini(enriched, gemini_key)
        now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        conn = get_db()
        with conn:
            for item in enriched:
                sc = item["shortcode"]
                if sc in ai_map:
                    cat, tags = ai_map[sc]
                else:
                    cat, tags = classify_keyword(
                        f"{item['creator']} {item['title']} {item['caption']} {item['user_note']}"
                    )
                conn.execute(
                    """
                    INSERT OR REPLACE INTO ig_links
                    (shortcode, url, creator, title, caption, user_note, category, tags, message_id, saved_at, indexed_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        sc,
                        item["url"],
                        item["creator"],
                        item["title"],
                        item["caption"],
                        item["user_note"],
                        cat,
                        tags,
                        item["message_id"],
                        item["saved_at"],
                        now_iso,
                    ),
                )
        conn.close()
        total_saved += len(enriched)
        print(f"[phoenix-telegram] Sorted & saved {total_saved}/{len(raw_items)} links", flush=True)

    return {"ok": True, "newLinks": total_saved}


def run_telegram_sync() -> dict:
    if not is_logged_in():
        return {"ok": False, "error": "Telegram not logged in yet. Run auth.py in Termius."}
    if not sync_lock.acquire(blocking=False):
        return {"ok": True, "alreadyRunning": True}

    sync_state["syncing"] = True
    sync_state["lastError"] = None
    try:
        cfg = load_config()
        res = asyncio.run(_scan_saved_messages(cfg))
        sync_state["lastSyncAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        sync_state["lastNewLinks"] = res.get("newLinks", 0)
        print(f"[phoenix-telegram] Synced +{sync_state['lastNewLinks']} new Instagram links")
        return res
    except Exception as exc:
        sync_state["lastError"] = str(exc)
        print(f"[phoenix-telegram] Sync error: {exc}")
        return {"ok": False, "error": str(exc)}
    finally:
        sync_state["syncing"] = False
        sync_lock.release()


def get_stats() -> dict:
    conn = get_db()
    total = conn.execute("SELECT COUNT(*) FROM ig_links").fetchone()[0]
    cats = conn.execute(
        "SELECT category, COUNT(*) AS cnt FROM ig_links GROUP BY category ORDER BY cnt DESC"
    ).fetchall()
    conn.close()
    return {
        "ok": True,
        "service": "phoenix-telegram-sorter",
        "loggedIn": is_logged_in(),
        "totalLinks": total,
        "categories": {r["category"]: r["cnt"] for r in cats},
        "syncing": sync_state["syncing"],
        "lastSyncAt": sync_state["lastSyncAt"],
        "lastNewLinks": sync_state["lastNewLinks"],
        "lastError": sync_state["lastError"],
    }


def search_links(query: str = "", category: str = "", limit: int = 15) -> list[dict]:
    safe_limit = min(max(int(limit or 15), 1), 40)
    conn = get_db()
    q_tokens = re.findall(r"[A-Za-z0-9_]+", query)

    if q_tokens:
        fts_q = " OR ".join(f'"{t}"' for t in q_tokens[:10])
        if category.strip():
            rows = conn.execute(
                """
                SELECT l.* FROM ig_links_fts
                JOIN ig_links l ON ig_links_fts.rowid = l.rowid
                WHERE ig_links_fts MATCH ? AND LOWER(l.category) LIKE LOWER(?)
                ORDER BY bm25(ig_links_fts)
                LIMIT ?
                """,
                (fts_q, f"%{category.strip()}%", safe_limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT l.* FROM ig_links_fts
                JOIN ig_links l ON ig_links_fts.rowid = l.rowid
                WHERE ig_links_fts MATCH ?
                ORDER BY bm25(ig_links_fts)
                LIMIT ?
                """,
                (fts_q, safe_limit),
            ).fetchall()
    elif category.strip():
        rows = conn.execute(
            """
            SELECT * FROM ig_links
            WHERE LOWER(category) LIKE LOWER(?)
            ORDER BY saved_at DESC
            LIMIT ?
            """,
            (f"%{category.strip()}%", safe_limit),
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM ig_links ORDER BY saved_at DESC LIMIT ?",
            (safe_limit,),
        ).fetchall()

    conn.close()
    return [dict(r) for r in rows]


def background_scheduler() -> None:
    time.sleep(10)
    while True:
        if is_logged_in():
            run_telegram_sync()
        time.sleep(SYNC_INTERVAL_SEC)


class TelegramHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args) -> None:
        return

    def _cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Max-Age", "86400")

    def _send_json(self, status: int, data: dict) -> None:
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _check_auth(self) -> bool:
        auth = self.headers.get("Authorization", "")
        token = auth[7:].strip() if auth.startswith("Bearer ") else ""
        return bool(token) and hmac.compare_digest(token, VPS_TOKEN)

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        if length > 65536:
            raise ValueError("Payload too large")
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        if path == "/telegram/health":
            self._send_json(200, get_stats())
            return
        self._send_json(404, {"ok": False, "error": "Not found"})

    def do_POST(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        if not self._check_auth():
            self._send_json(401, {"ok": False, "error": "Unauthorized"})
            return

        if path == "/telegram/sync-now":
            if not is_logged_in():
                self._send_json(
                    400,
                    {
                        "ok": False,
                        "error": "Telegram not connected yet. Run: sudo docker exec -it phoenix-telegram python3 auth.py",
                    },
                )
                return
            if not sync_state["syncing"]:
                threading.Thread(target=run_telegram_sync, daemon=True).start()
            self._send_json(200, {"ok": True, "started": True, **get_stats()})
            return

        if path == "/telegram/search":
            try:
                body = self._read_json()
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
                return
            query = str(body.get("query") or "").strip()
            category = str(body.get("category") or "").strip()
            limit = int(body.get("limit") or 15)
            links = search_links(query=query, category=category, limit=limit)
            stats = get_stats()
            self._send_json(
                200,
                {
                    "ok": True,
                    "loggedIn": stats["loggedIn"],
                    "totalLinks": stats["totalLinks"],
                    "categories": stats["categories"],
                    "count": len(links),
                    "links": links,
                },
            )
            return

        self._send_json(404, {"ok": False, "error": "Not found"})


if __name__ == "__main__":
    init_db()
    threading.Thread(target=background_scheduler, daemon=True).start()
    print(f"[phoenix-telegram] Listening on :{PORT} (loggedIn={is_logged_in()})")
    ThreadingHTTPServer(("0.0.0.0", PORT), TelegramHandler).serve_forever()
