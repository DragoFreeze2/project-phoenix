import asyncio
import base64
import hashlib
import hmac
import html as html_lib
import ipaddress
import json
import os
import re
import secrets
import shutil
import socket
import sqlite3
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from telethon import TelegramClient

PORT = int(os.environ.get("PORT", "8789"))
VPS_TOKEN = os.environ.get("VPS_TOKEN", "").strip()
DATA_DIR = os.environ.get("DATA_DIR", "/data")
MEDIA_DIR = os.path.join(DATA_DIR, "media")
CLOCK_SAMPLES_DIR = os.path.join(DATA_DIR, "clock_samples")
DOWNLOAD_CACHE_DIR = os.path.join(tempfile.gettempdir(), "phoenix_downloads")
CONFIG_PATH = os.path.join(DATA_DIR, "telegram_config.json")
SESSION_PATH = os.path.join(DATA_DIR, "phoenix_telegram")
DB_PATH = os.path.join(DATA_DIR, "ig_links.db")
SYNC_INTERVAL_SEC = max(1800, int(os.environ.get("SYNC_INTERVAL_SEC", "21600")))
MAX_MESSAGES_SCAN = int(os.environ.get("MAX_MESSAGES_SCAN", "600"))
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"

MAX_VIDEO_FILESIZE = "25M"
MAX_VIDEO_DURATION_SEC = 300
MAX_SAVED_VIDEO_BYTES = 20 * 1024 * 1024
MAX_AUDIO_BYTES = 4 * 1024 * 1024
MAX_THUMB_BYTES = 2 * 1024 * 1024
MAX_BODY_BYTES = 65536
CLOCK_SAMPLE_MAX_BODY_BYTES = 6 * 1024 * 1024
CLOCK_SAMPLES_MAX_FILES = 500
CLOCK_SAMPLES_MAX_BYTES = 150 * 1024 * 1024
STREAM_CHUNK_BYTES = 65536

DOWNLOAD_TTL_SEC = 1200
DOWNLOAD_MAX_CACHE_BYTES = 300 * 1024 * 1024
DOWNLOAD_MAX_VIDEO_FILESIZE = "150M"
DOWNLOAD_MAX_AUDIO_FILESIZE = "100M"
DOWNLOAD_MAX_VIDEO_DURATION_SEC = 1800
DOWNLOAD_MAX_AUDIO_DURATION_SEC = 3600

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

VALID_PLATFORMS = {"instagram", "youtube", "tiktok", "other"}
VALID_SOURCES = {"telegram", "manual", "shortcut", "share_target"}
SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,80}$")
URL_RE = re.compile(r"https?://[^\s<>\"'\]\)]+", re.IGNORECASE)
IG_PATH_RE = re.compile(
    r"^/(?:share/(?:reel|p|tv)/?|share/|reel/|reels/|p/|tv/)([A-Za-z0-9_-]+)",
    re.IGNORECASE,
)
TT_VIDEO_PATH_RE = re.compile(
    r"^/(?:@[^/]+/(?:video|photo)|v|t)/([A-Za-z0-9_-]+)",
    re.IGNORECASE,
)
MEDIA_ITEM_SUBROUTE_RE = re.compile(r"^/media/items/([^/]+)/(thumb|video|reanalyze|update)$")
MEDIA_ITEM_RE = re.compile(r"^/media/items/([^/]+)$")
MEDIA_DOWNLOAD_FILE_RE = re.compile(r"^/media/downloads/([A-Za-z0-9_-]{8,64})$")

if not VPS_TOKEN:
    raise SystemExit("[phoenix-telegram] FATAL: VPS_TOKEN env var is required.")

os.makedirs(DATA_DIR, exist_ok=True)
os.makedirs(MEDIA_DIR, exist_ok=True)
os.makedirs(CLOCK_SAMPLES_DIR, exist_ok=True)
os.makedirs(DOWNLOAD_CACHE_DIR, exist_ok=True)

sync_lock = threading.Lock()
# Serialize all yt-dlp and ffmpeg executions so the 1 GiB RAM VM never OOMs.
media_sem = threading.Semaphore(1)
download_registry_lock = threading.Lock()
download_registry: dict[str, dict] = {}
sync_state = {
    "syncing": False,
    "lastSyncAt": None,
    "lastNewLinks": 0,
    "lastError": None,
}

ADDITIVE_COLUMNS = [
    ("platform", "TEXT DEFAULT 'instagram'"),
    ("summary", "TEXT DEFAULT ''"),
    ("transcript", "TEXT DEFAULT ''"),
    ("save_reason", "TEXT DEFAULT ''"),
    ("duration_sec", "REAL"),
    ("thumb_path", "TEXT DEFAULT ''"),
    ("video_path", "TEXT DEFAULT ''"),
    ("source", "TEXT DEFAULT 'telegram'"),
    ("analyzed_at", "TEXT"),
]

FTS_COLUMNS = (
    "shortcode",
    "creator",
    "title",
    "caption",
    "summary",
    "transcript",
    "save_reason",
    "user_note",
    "category",
    "tags",
)


def now_utc_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    return conn


def _fts_needs_rebuild(conn: sqlite3.Connection) -> bool:
    tbl = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='ig_links_fts'"
    ).fetchone()
    if not tbl:
        return True
    try:
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(ig_links_fts)").fetchall()}
    except sqlite3.DatabaseError:
        return True
    if not set(FTS_COLUMNS).issubset(cols):
        return True
    triggers = {
        r["name"]: (r["sql"] or "")
        for r in conn.execute(
            "SELECT name, sql FROM sqlite_master WHERE type='trigger' AND name IN ('ig_links_ai', 'ig_links_ad', 'ig_links_au')"
        ).fetchall()
    }
    if not {"ig_links_ai", "ig_links_ad", "ig_links_au"}.issubset(triggers.keys()):
        return True
    for sql in triggers.values():
        if "summary" not in sql or "save_reason" not in sql or "transcript" not in sql:
            return True
    return False


def init_db() -> None:
    conn = get_db()
    with conn:
        conn.execute("PRAGMA journal_mode=WAL")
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
            CREATE TABLE IF NOT EXISTS deleted_items (
                shortcode TEXT PRIMARY KEY,
                url TEXT NOT NULL DEFAULT '',
                deleted_at TEXT NOT NULL DEFAULT ''
            )
            """
        )

        existing_cols = {
            r["name"] for r in conn.execute("PRAGMA table_info(ig_links)").fetchall()
        }
        for col_name, col_def in ADDITIVE_COLUMNS:
            if col_name not in existing_cols:
                conn.execute(f"ALTER TABLE ig_links ADD COLUMN {col_name} {col_def}")

        if _fts_needs_rebuild(conn):
            col_list = ", ".join(FTS_COLUMNS)
            new_vals = ", ".join(f"new.{c}" for c in FTS_COLUMNS)
            old_vals = ", ".join(f"old.{c}" for c in FTS_COLUMNS)
            conn.execute("DROP TRIGGER IF EXISTS ig_links_ai")
            conn.execute("DROP TRIGGER IF EXISTS ig_links_ad")
            conn.execute("DROP TRIGGER IF EXISTS ig_links_au")
            conn.execute("DROP TABLE IF EXISTS ig_links_fts")
            conn.execute(
                f"""
                CREATE VIRTUAL TABLE ig_links_fts USING fts5(
                    {col_list},
                    content='ig_links',
                    content_rowid='rowid',
                    tokenize='porter unicode61'
                )
                """
            )
            conn.execute(
                f"""
                CREATE TRIGGER ig_links_ai AFTER INSERT ON ig_links BEGIN
                    INSERT INTO ig_links_fts(rowid, {col_list})
                    VALUES (new.rowid, {new_vals});
                END
                """
            )
            conn.execute(
                f"""
                CREATE TRIGGER ig_links_ad AFTER DELETE ON ig_links BEGIN
                    INSERT INTO ig_links_fts(ig_links_fts, rowid, {col_list})
                    VALUES ('delete', old.rowid, {old_vals});
                END
                """
            )
            conn.execute(
                f"""
                CREATE TRIGGER ig_links_au AFTER UPDATE ON ig_links BEGIN
                    INSERT INTO ig_links_fts(ig_links_fts, rowid, {col_list})
                    VALUES ('delete', old.rowid, {old_vals});
                    INSERT INTO ig_links_fts(rowid, {col_list})
                    VALUES (new.rowid, {new_vals});
                END
                """
            )
            conn.execute("INSERT INTO ig_links_fts(ig_links_fts) VALUES('rebuild')")
    conn.close()


def load_config() -> dict:
    if not os.path.exists(CONFIG_PATH):
        return {}
    try:
        with open(CONFIG_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def get_gemini_config(cfg: dict | None = None) -> tuple[str, str]:
    c = cfg if cfg is not None else load_config()
    api_key = str(c.get("gemini_api_key") or os.environ.get("GEMINI_API_KEY") or "").strip()
    model = str(c.get("gemini_model") or os.environ.get("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip()
    return api_key, (model or DEFAULT_GEMINI_MODEL)


def is_logged_in() -> bool:
    cfg = load_config()
    return bool(cfg.get("api_id") and cfg.get("api_hash") and os.path.exists(f"{SESSION_PATH}.session"))


def is_valid_id(item_id: str) -> bool:
    return bool(item_id and SAFE_ID_RE.fullmatch(item_id))


def safe_media_path(filename: str) -> str | None:
    if not filename:
        return None
    base = os.path.basename(filename)
    if base != filename or base in (".", ".."):
        return None
    root = os.path.realpath(MEDIA_DIR)
    candidate = os.path.realpath(os.path.join(root, base))
    if not candidate.startswith(root + os.sep):
        return None
    return candidate


def resolve_media_file(item_id: str, stored_name: str, allowed_exts: tuple[str, ...]) -> str | None:
    if not is_valid_id(item_id):
        return None
    if stored_name:
        p = safe_media_path(os.path.basename(stored_name))
        if p and os.path.isfile(p):
            return p
    for ext in allowed_exts:
        p = safe_media_path(f"{item_id}.{ext}")
        if p and os.path.isfile(p):
            return p
    return None


def delete_media_files(item_id: str, thumb_name: str = "", video_name: str = "") -> None:
    candidates: set[str] = set()
    if thumb_name:
        candidates.add(os.path.basename(thumb_name))
    if video_name:
        candidates.add(os.path.basename(video_name))
    if is_valid_id(item_id):
        for ext in ("jpg", "jpeg", "webp", "png", "mp4", "webm"):
            candidates.add(f"{item_id}.{ext}")
    for name in candidates:
        p = safe_media_path(name)
        if p and os.path.isfile(p):
            try:
                os.remove(p)
            except OSError:
                pass


def _make_safe_id(prefix: str, token: str, fallback_seed: str) -> str:
    clean = re.sub(r"[^A-Za-z0-9_-]", "", token or "")
    if clean:
        candidate = f"{prefix}_{clean}"[:80]
        if is_valid_id(candidate):
            return candidate
    digest = hashlib.sha256(fallback_seed.encode("utf-8")).hexdigest()[:16]
    return f"{prefix}_{digest}"


_BLOCKED_HOSTNAMES = frozenset({"localhost", "sandbox", "moodle", "telegram", "caddy"})


def _is_ip_global(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        return ip.ipv4_mapped.is_global
    return ip.is_global


def _is_blocked_host_static(host: str) -> bool:
    h = (host or "").strip().lower().rstrip(".")
    if h.startswith("[") and h.endswith("]"):
        h = h[1:-1]
    if not h:
        return True
    if h in _BLOCKED_HOSTNAMES:
        return True
    if h.endswith((".localhost", ".local", ".internal")):
        return True
    try:
        ip = ipaddress.ip_address(h)
    except ValueError:
        return False
    return not _is_ip_global(ip)


def _is_safe_fetch_url(url: str) -> bool:
    cleaned = (url or "").strip()
    if not cleaned.lower().startswith(("http://", "https://")):
        return False
    try:
        parsed = urllib.parse.urlparse(cleaned)
    except ValueError:
        return False
    if parsed.scheme.lower() not in ("http", "https"):
        return False
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if _is_blocked_host_static(host):
        return False
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass
    try:
        infos = socket.getaddrinfo(host, None)
    except (socket.gaierror, OSError):
        return False
    if not infos:
        return False
    for info in infos:
        sockaddr = info[4]
        if not sockaddr:
            return False
        ip_str = sockaddr[0].split("%", 1)[0]
        try:
            ip = ipaddress.ip_address(ip_str)
        except ValueError:
            return False
        if not _is_ip_global(ip):
            return False
    return True


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        target = urllib.parse.urljoin(req.full_url, newurl)
        if not _is_safe_fetch_url(target):
            raise urllib.error.URLError("Blocked redirect to non-public host")
        return super().redirect_request(req, fp, code, msg, headers, target)


_SAFE_OPENER = urllib.request.build_opener(_SafeRedirectHandler())


def parse_media_url(raw_url: str, allow_other: bool = False) -> dict | None:
    cleaned = (raw_url or "").strip().rstrip(".,!?;:")
    if not cleaned:
        return None
    try:
        parsed = urllib.parse.urlparse(cleaned)
    except ValueError:
        return None
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        return None
    host = (parsed.hostname or "").lower()
    if not host:
        return None
    path = parsed.path or ""

    # Instagram
    if host in (
        "instagram.com",
        "www.instagram.com",
        "m.instagram.com",
        "instagr.am",
        "www.instagr.am",
        "ddinstagram.com",
        "www.ddinstagram.com",
        "kkinstagram.com",
        "www.kkinstagram.com",
    ):
        m = IG_PATH_RE.match(path)
        if not m:
            if not allow_other:
                return None
            norm = f"https://www.instagram.com{path}"
            return {
                "platform": "instagram",
                "id": _make_safe_id("ig", "", norm),
                "legacy_id": None,
                "url": norm,
            }
        shortcode = m.group(1)
        low_path = path.lower()
        if "/share/" in low_path:
            clean_url = cleaned.split("?")[0]
            item_id = _make_safe_id("ig", "", clean_url)
        elif "/reel" in low_path:
            clean_url = f"https://www.instagram.com/reel/{shortcode}/"
            item_id = _make_safe_id("ig", shortcode, clean_url)
        elif "/tv/" in low_path:
            clean_url = f"https://www.instagram.com/tv/{shortcode}/"
            item_id = _make_safe_id("ig", shortcode, clean_url)
        else:
            clean_url = f"https://www.instagram.com/p/{shortcode}/"
            item_id = _make_safe_id("ig", shortcode, clean_url)
        return {
            "platform": "instagram",
            "id": item_id,
            "legacy_id": shortcode,
            "url": clean_url,
        }

    # YouTube
    if host in ("youtu.be", "www.youtu.be", "youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"):
        vid = ""
        is_short = False
        if host in ("youtu.be", "www.youtu.be"):
            parts = [p for p in path.split("/") if p]
            if parts:
                vid = parts[0]
        else:
            parts = [p for p in path.split("/") if p]
            qs = urllib.parse.parse_qs(parsed.query)
            if path.startswith("/watch") and qs.get("v"):
                vid = qs["v"][0]
            elif len(parts) >= 2 and parts[0] in ("shorts", "embed", "live", "v"):
                vid = parts[1]
                is_short = parts[0] == "shorts"
        if vid and re.fullmatch(r"[A-Za-z0-9_-]{6,20}", vid):
            clean_url = f"https://www.youtube.com/shorts/{vid}" if is_short else f"https://www.youtube.com/watch?v={vid}"
            return {
                "platform": "youtube",
                "id": _make_safe_id("yt", vid, clean_url),
                "legacy_id": None,
                "url": clean_url,
            }
        if not allow_other:
            return None
        return {
            "platform": "youtube",
            "id": _make_safe_id("yt", "", cleaned),
            "legacy_id": None,
            "url": cleaned,
        }

    # TikTok
    if host == "tiktok.com" or host.endswith(".tiktok.com"):
        clean_url = f"https://{host}{path}"
        if host in ("vm.tiktok.com", "vt.tiktok.com"):
            return {
                "platform": "tiktok",
                "id": _make_safe_id("tt", "", clean_url),
                "legacy_id": None,
                "url": clean_url,
            }
        m = TT_VIDEO_PATH_RE.match(path)
        if m:
            tid = m.group(1)
            return {
                "platform": "tiktok",
                "id": _make_safe_id("tt", tid, clean_url),
                "legacy_id": None,
                "url": clean_url,
            }
        if not allow_other:
            return None
        return {
            "platform": "tiktok",
            "id": _make_safe_id("tt", "", clean_url),
            "legacy_id": None,
            "url": clean_url,
        }

    if allow_other:
        if _is_blocked_host_static(host):
            return None
        return {
            "platform": "other",
            "id": _make_safe_id("md", "", cleaned),
            "legacy_id": None,
            "url": cleaned,
        }
    return None


def extract_media_urls(text: str, allow_other: bool = False) -> list[dict]:
    found: list[dict] = []
    seen: set[str] = set()
    for m in URL_RE.finditer(text or ""):
        raw = m.group(0)
        info = parse_media_url(raw, allow_other=allow_other)
        if info and info["url"] not in seen:
            seen.add(info["url"])
            found.append({**info, "raw": raw})
    return found


def find_existing_row(conn: sqlite3.Connection, parsed: dict) -> sqlite3.Row | None:
    if parsed.get("legacy_id"):
        row = conn.execute(
            "SELECT * FROM ig_links WHERE shortcode = ? OR shortcode = ? OR url = ? LIMIT 1",
            (parsed["legacy_id"], parsed["id"], parsed["url"]),
        ).fetchone()
        if row:
            return row
    return conn.execute(
        "SELECT * FROM ig_links WHERE shortcode = ? OR url = ? LIMIT 1",
        (parsed["id"], parsed["url"]),
    ).fetchone()


def fetch_media_metadata(url: str) -> dict:
    empty = {"creator": "", "title": "", "caption": "", "duration_sec": None, "thumbnail": ""}
    if not url or not url.strip().lower().startswith(("http://", "https://")) or not _is_safe_fetch_url(url):
        return empty
    try:
        with media_sem:
            proc = subprocess.run(
                ["yt-dlp", "--dump-single-json", "--no-download", "--no-warnings", "--no-playlist", "--", url],
                capture_output=True,
                text=True,
                timeout=20,
                check=False,
            )
        if proc.returncode == 0 and proc.stdout.strip():
            data = json.loads(proc.stdout.strip().splitlines()[-1])
            dur = data.get("duration")
            try:
                dur_val = float(dur) if dur is not None else None
            except (TypeError, ValueError):
                dur_val = None
            return {
                "creator": str(data.get("uploader_id") or data.get("uploader") or data.get("channel") or "").strip(),
                "title": str(data.get("title") or "").strip()[:240],
                "caption": str(data.get("description") or "").strip()[:2000],
                "duration_sec": dur_val,
                "thumbnail": str(data.get("thumbnail") or "").strip(),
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
        with _SAFE_OPENER.open(req, timeout=10) as resp:
            html = resp.read(120_000).decode("utf-8", errors="ignore")
        title_m = re.search(r'<meta[^>]+property="og:title"[^>]+content="([^"]+)"', html, re.I)
        desc_m = re.search(r'<meta[^>]+property="og:description"[^>]+content="([^"]+)"', html, re.I)
        img_m = re.search(r'<meta[^>]+property="og:image"[^>]+content="([^"]+)"', html, re.I)
        return {
            "creator": "",
            "title": html_lib.unescape((title_m.group(1) if title_m else "").strip())[:240],
            "caption": html_lib.unescape((desc_m.group(1) if desc_m else "").strip())[:2000],
            "duration_sec": None,
            "thumbnail": html_lib.unescape((img_m.group(1) if img_m else "").strip()),
        }
    except Exception:
        return empty


def _probe_duration(video_path: str) -> float | None:
    if not shutil.which("ffprobe"):
        return None
    try:
        proc = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                "--",
                video_path,
            ],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            return float(proc.stdout.strip())
    except Exception:
        pass
    return None


def _download_thumb_url(thumb_url: str, dest_path: str) -> bool:
    if (
        not thumb_url
        or not thumb_url.strip().lower().startswith(("http://", "https://"))
        or not _is_safe_fetch_url(thumb_url)
    ):
        return False
    try:
        req = urllib.request.Request(
            thumb_url,
            headers={"User-Agent": "Mozilla/5.0 (compatible; PhoenixBot/1.0)"},
            method="GET",
        )
        with _SAFE_OPENER.open(req, timeout=12) as resp:
            data = resp.read(MAX_THUMB_BYTES + 1)
        if 0 < len(data) <= MAX_THUMB_BYTES:
            with open(dest_path, "wb") as f:
                f.write(data)
            return True
    except Exception:
        pass
    return False


def download_and_extract_media(
    item_id: str,
    url: str,
    thumb_url: str = "",
    known_duration: float | None = None,
) -> dict:
    """Download bounded video/thumb and extract up to 4 keyframes + 90s mono audio under media_sem."""
    result = {
        "frames_b64": [],
        "audio_b64": None,
        "thumb_name": "",
        "video_name": "",
        "duration_sec": known_duration,
        "download_error": None,
    }
    if not is_valid_id(item_id):
        result["download_error"] = "Invalid item id"
        return result
    if not url or not url.strip().lower().startswith(("http://", "https://")) or not _is_safe_fetch_url(url):
        result["download_error"] = "Invalid or blocked URL"
        return result

    ffmpeg_bin = shutil.which("ffmpeg")
    skip_video = known_duration is not None and known_duration > MAX_VIDEO_DURATION_SEC

    with media_sem:
        with tempfile.TemporaryDirectory(prefix="phoenix_media_") as tmpdir:
            video_file: str | None = None
            thumb_file: str | None = None

            if not skip_video:
                out_tpl = os.path.join(tmpdir, "media.%(ext)s")
                cmd = [
                    "yt-dlp",
                    "--no-playlist",
                    "--no-warnings",
                    "--max-filesize",
                    MAX_VIDEO_FILESIZE,
                    "--match-filter",
                    f"duration <= {MAX_VIDEO_DURATION_SEC}",
                    "--write-thumbnail",
                    "-f",
                    "bv*[height<=480][ext=mp4]+ba[ext=m4a]/b[height<=480][ext=mp4]/b[height<=480]/b",
                    "--merge-output-format",
                    "mp4",
                    "-o",
                    out_tpl,
                    "--",
                    url,
                ]
                try:
                    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=50, check=False)
                    if proc.returncode != 0 and proc.stderr.strip():
                        result["download_error"] = proc.stderr.strip().splitlines()[-1][:240]
                except subprocess.TimeoutExpired:
                    result["download_error"] = "yt-dlp timed out"
                except Exception as exc:
                    result["download_error"] = str(exc)[:240]

                for entry in sorted(os.listdir(tmpdir)):
                    full = os.path.join(tmpdir, entry)
                    if not os.path.isfile(full):
                        continue
                    low = entry.lower()
                    if low.endswith((".mp4", ".webm", ".mkv", ".mov")) and not low.endswith(".part"):
                        video_file = full
                    elif low.endswith((".jpg", ".jpeg", ".webp", ".png")):
                        thumb_file = full

            if not thumb_file and thumb_url:
                raw_thumb = os.path.join(tmpdir, "remote_thumb.img")
                if _download_thumb_url(thumb_url, raw_thumb):
                    thumb_file = raw_thumb

            if video_file and ffmpeg_bin:
                probed = _probe_duration(video_file)
                if probed is not None:
                    result["duration_sec"] = probed
                dur = result["duration_sec"] or 0.0

                # Extract up to 4 keyframes (width <= 512, -q:v 6, -threads 1)
                if dur > 2.0:
                    timestamps = [dur * p for p in (0.10, 0.35, 0.65, 0.88)]
                else:
                    timestamps = [0.0]

                frames_b64: list[str] = []
                for idx, ts in enumerate(timestamps):
                    frame_path = os.path.join(tmpdir, f"frame_{idx}.jpg")
                    try:
                        proc = subprocess.run(
                            [
                                ffmpeg_bin,
                                "-y",
                                "-ss",
                                f"{ts:.2f}",
                                "-i",
                                video_file,
                                "-frames:v",
                                "1",
                                "-vf",
                                "scale='min(512,iw)':-2",
                                "-q:v",
                                "6",
                                "-threads",
                                "1",
                                "-loglevel",
                                "error",
                                frame_path,
                            ],
                            capture_output=True,
                            timeout=25,
                            check=False,
                        )
                        if proc.returncode == 0 and os.path.isfile(frame_path) and os.path.getsize(frame_path) > 0:
                            with open(frame_path, "rb") as f:
                                frames_b64.append(base64.b64encode(f.read()).decode("ascii"))
                    except Exception:
                        continue
                result["frames_b64"] = frames_b64

                # Extract mono 16kHz MP3 audio capped to first 90s (only if <= 4 MB)
                audio_path = os.path.join(tmpdir, "audio.mp3")
                try:
                    proc = subprocess.run(
                        [
                            ffmpeg_bin,
                            "-y",
                            "-i",
                            video_file,
                            "-t",
                            "90",
                            "-vn",
                            "-ac",
                            "1",
                            "-ar",
                            "16000",
                            "-b:a",
                            "32k",
                            "-threads",
                            "1",
                            "-loglevel",
                            "error",
                            audio_path,
                        ],
                        capture_output=True,
                        timeout=30,
                        check=False,
                    )
                    if proc.returncode == 0 and os.path.isfile(audio_path):
                        sz = os.path.getsize(audio_path)
                        if 0 < sz <= MAX_AUDIO_BYTES:
                            with open(audio_path, "rb") as f:
                                result["audio_b64"] = base64.b64encode(f.read()).decode("ascii")
                except Exception:
                    pass

                # Generate compact JPEG poster if no thumbnail was fetched
                if not thumb_file:
                    poster_tmp = os.path.join(tmpdir, "poster.jpg")
                    poster_ts = min(dur * 0.15, 3.0) if dur > 1.0 else 0.0
                    try:
                        proc = subprocess.run(
                            [
                                ffmpeg_bin,
                                "-y",
                                "-ss",
                                f"{poster_ts:.2f}",
                                "-i",
                                video_file,
                                "-frames:v",
                                "1",
                                "-vf",
                                "scale='min(640,iw)':-2",
                                "-q:v",
                                "5",
                                "-threads",
                                "1",
                                "-loglevel",
                                "error",
                                poster_tmp,
                            ],
                            capture_output=True,
                            timeout=20,
                            check=False,
                        )
                        if proc.returncode == 0 and os.path.isfile(poster_tmp) and os.path.getsize(poster_tmp) > 0:
                            thumb_file = poster_tmp
                    except Exception:
                        pass

            # Save compact JPEG poster to MEDIA_DIR
            if thumb_file and os.path.isfile(thumb_file):
                dest_thumb_name = f"{item_id}.jpg"
                dest_thumb = safe_media_path(dest_thumb_name)
                if dest_thumb:
                    saved_ok = False
                    if ffmpeg_bin:
                        try:
                            proc = subprocess.run(
                                [
                                    ffmpeg_bin,
                                    "-y",
                                    "-i",
                                    thumb_file,
                                    "-frames:v",
                                    "1",
                                    "-vf",
                                    "scale='min(640,iw)':-2",
                                    "-q:v",
                                    "5",
                                    "-threads",
                                    "1",
                                    "-loglevel",
                                    "error",
                                    dest_thumb,
                                ],
                                capture_output=True,
                                timeout=20,
                                check=False,
                            )
                            saved_ok = proc.returncode == 0 and os.path.isfile(dest_thumb) and os.path.getsize(dest_thumb) > 0
                        except Exception:
                            saved_ok = False
                    if not saved_ok and thumb_file.lower().endswith((".jpg", ".jpeg")):
                        try:
                            shutil.copy2(thumb_file, dest_thumb)
                            saved_ok = True
                        except OSError:
                            saved_ok = False
                    if saved_ok:
                        result["thumb_name"] = dest_thumb_name

            # Keep downloaded video only if <= 20 MB for inline preview
            if video_file and os.path.isfile(video_file):
                try:
                    vsize = os.path.getsize(video_file)
                    if 0 < vsize <= MAX_SAVED_VIDEO_BYTES:
                        ext = os.path.splitext(video_file)[1].lower().lstrip(".")
                        if ext not in ("mp4", "webm"):
                            ext = "mp4"
                        dest_video_name = f"{item_id}.{ext}"
                        dest_video = safe_media_path(dest_video_name)
                        if dest_video:
                            shutil.move(video_file, dest_video)
                            result["video_name"] = dest_video_name
                            result["download_error"] = None
                except OSError:
                    pass

    return result


def _sign_download_id(dl_id: str, exp: int) -> str:
    msg = f"dl:{dl_id}:{exp}".encode("utf-8")
    return hmac.new(VPS_TOKEN.encode("utf-8"), msg, hashlib.sha256).hexdigest()[:32]


def _verify_download_sig(dl_id: str, exp_str: str, sig: str) -> bool:
    if not dl_id or not exp_str or not sig:
        return False
    try:
        exp = int(exp_str)
    except ValueError:
        return False
    if exp < int(time.time()):
        return False
    expected = _sign_download_id(dl_id, exp)
    return hmac.compare_digest(sig.strip(), expected)


def _sanitize_download_filename(title: str, ext: str, fallback: str = "phoenix_media") -> str:
    cleaned = html_lib.unescape(str(title or "")).strip()
    cleaned = re.sub(r"[^\w\s-]", "", cleaned, flags=re.ASCII)
    cleaned = re.sub(r"[\s_-]+", "_", cleaned).strip("_")
    if not cleaned:
        cleaned = fallback
    cleaned = cleaned[:72].rstrip("_") or fallback
    safe_ext = "mp3" if ext == "mp3" else "mp4"
    return f"{cleaned}.{safe_ext}"


def _prune_download_cache() -> None:
    now = time.time()
    os.makedirs(DOWNLOAD_CACHE_DIR, exist_ok=True)
    with download_registry_lock:
        expired_ids = [
            dl_id
            for dl_id, entry in download_registry.items()
            if entry.get("expires_at", 0) <= now or not os.path.isfile(str(entry.get("path") or ""))
        ]
        for dl_id in expired_ids:
            entry = download_registry.pop(dl_id, None)
            if entry and entry.get("path"):
                try:
                    os.remove(entry["path"])
                except OSError:
                    pass

        # Remove untracked orphan files older than TTL
        tracked_paths = {os.path.abspath(str(e.get("path") or "")) for e in download_registry.values()}
        try:
            for name in os.listdir(DOWNLOAD_CACHE_DIR):
                full = os.path.abspath(os.path.join(DOWNLOAD_CACHE_DIR, name))
                if not os.path.isfile(full):
                    continue
                if full not in tracked_paths:
                    try:
                        if now - os.path.getmtime(full) > DOWNLOAD_TTL_SEC:
                            os.remove(full)
                    except OSError:
                        pass
        except OSError:
            pass

        # Enforce total rolling cache cap by evicting oldest entries
        entries = sorted(download_registry.items(), key=lambda kv: kv[1].get("created_at", 0))
        total_bytes = sum(int(e.get("size_bytes", 0)) for _, e in entries)
        while total_bytes > DOWNLOAD_MAX_CACHE_BYTES and len(entries) > 1:
            old_id, old_entry = entries.pop(0)
            download_registry.pop(old_id, None)
            total_bytes -= int(old_entry.get("size_bytes", 0))
            if old_entry.get("path"):
                try:
                    os.remove(old_entry["path"])
                except OSError:
                    pass


def _probe_media_codecs(file_path: str) -> tuple[str, str]:
    ffprobe_bin = shutil.which("ffprobe")
    if not ffprobe_bin:
        return "", ""
    try:
        proc = subprocess.run(
            [
                ffprobe_bin,
                "-v",
                "error",
                "-show_entries",
                "stream=codec_type,codec_name",
                "-of",
                "json",
                file_path,
            ],
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        if proc.returncode != 0 or not proc.stdout.strip():
            return "", ""
        data = json.loads(proc.stdout)
        vcodec = ""
        acodec = ""
        for stream in data.get("streams") or []:
            stype = str(stream.get("codec_type") or "")
            sname = str(stream.get("codec_name") or "").lower()
            if stype == "video" and not vcodec:
                vcodec = sname
            elif stype == "audio" and not acodec:
                acodec = sname
        return vcodec, acodec
    except Exception:
        return "", ""


def _read_ytdlp_info_title(tmpdir: str) -> str:
    try:
        for entry in sorted(os.listdir(tmpdir)):
            if entry.endswith(".info.json"):
                full = os.path.join(tmpdir, entry)
                with open(full, "r", encoding="utf-8", errors="ignore") as f:
                    info = json.load(f)
                if isinstance(info, dict):
                    title = str(info.get("title") or "").strip()
                    uploader = str(info.get("uploader") or info.get("channel") or "").strip()
                    if title and uploader and uploader.lower() not in title.lower():
                        return f"{uploader}_{title}"
                    return title or uploader
    except Exception:
        pass
    return ""


def prepare_media_download(
    fmt: str,
    url: str = "",
    item_id: str = "",
    title_hint: str = "",
) -> tuple[dict | None, str | None]:
    """Download video (iPhone-ready H.264 MP4) or extract audio (192k MP3) via yt-dlp + FFmpeg."""
    norm_fmt = (fmt or "").strip().lower()
    if norm_fmt not in ("mp4", "mp3"):
        return None, "Format must be 'mp4' or 'mp3'."

    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        return None, "FFmpeg is not available on this VPS."

    clean_url = (url or "").strip()
    clean_item_id = (item_id or "").strip()
    clean_title = (title_hint or "").strip()
    cached_video_path: str | None = None

    if clean_item_id:
        if not is_valid_id(clean_item_id):
            return None, "Invalid item id."
        conn = get_db()
        try:
            row = conn.execute(
                "SELECT url, title, creator, video_path FROM ig_links WHERE shortcode = ?",
                (clean_item_id,),
            ).fetchone()
        finally:
            conn.close()
        if not row:
            return None, "Cinema item not found."
        if not clean_url:
            clean_url = str(row["url"] or "").strip()
        if not clean_title:
            row_title = str(row["title"] or "").strip()
            row_creator = str(row["creator"] or "").strip()
            clean_title = row_title or (f"{row_creator}_{clean_item_id}" if row_creator else clean_item_id)
        cached_video_path = resolve_media_file(clean_item_id, str(row["video_path"] or ""), ("mp4", "webm"))

    can_use_local_only = norm_fmt == "mp3" and bool(cached_video_path)
    if not can_use_local_only:
        if not clean_url or not _is_safe_fetch_url(clean_url):
            if cached_video_path and norm_fmt == "mp4":
                pass
            else:
                return None, "Invalid or blocked URL."

    _prune_download_cache()
    used_fallback = False
    dl_error: str | None = None

    with media_sem:
        with tempfile.TemporaryDirectory(prefix="phoenix_export_") as tmpdir:
            final_tmp: str | None = None

            if norm_fmt == "mp3":
                mp3_out = os.path.join(tmpdir, "export.mp3")
                if cached_video_path:
                    # Extract directly from locally cached Cinema preview — fast & resilient
                    cmd = [
                        ffmpeg_bin,
                        "-y",
                        "-i",
                        cached_video_path,
                        "-vn",
                        "-c:a",
                        "libmp3lame",
                        "-b:a",
                        "192k",
                        "-threads",
                        "1",
                        "-loglevel",
                        "error",
                        mp3_out,
                    ]
                    if clean_title:
                        cmd[4:4] = ["-metadata", f"title={clean_title[:120]}"]
                    try:
                        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=90, check=False)
                        if proc.returncode == 0 and os.path.isfile(mp3_out) and os.path.getsize(mp3_out) > 0:
                            final_tmp = mp3_out
                        else:
                            dl_error = (proc.stderr or "").strip().splitlines()[-1][:240] if proc.stderr else None
                    except subprocess.TimeoutExpired:
                        dl_error = "FFmpeg audio extraction timed out."
                    except Exception as exc:
                        dl_error = str(exc)[:240]

                if not final_tmp and clean_url and _is_safe_fetch_url(clean_url):
                    out_tpl = os.path.join(tmpdir, "audio.%(ext)s")
                    cmd = [
                        "yt-dlp",
                        "--no-playlist",
                        "--no-warnings",
                        "--write-info-json",
                        "--max-filesize",
                        DOWNLOAD_MAX_AUDIO_FILESIZE,
                        "--match-filter",
                        f"duration <= {DOWNLOAD_MAX_AUDIO_DURATION_SEC}",
                        "-f",
                        "ba[ext=m4a]/ba/b",
                        "-x",
                        "--audio-format",
                        "mp3",
                        "--audio-quality",
                        "192K",
                        "--embed-metadata",
                        "-o",
                        out_tpl,
                        "--",
                        clean_url,
                    ]
                    try:
                        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=150, check=False)
                        if proc.returncode != 0 and proc.stderr.strip():
                            dl_error = proc.stderr.strip().splitlines()[-1][:240]
                    except subprocess.TimeoutExpired:
                        dl_error = "yt-dlp audio download timed out."
                    except Exception as exc:
                        dl_error = str(exc)[:240]

                    if not clean_title:
                        clean_title = _read_ytdlp_info_title(tmpdir)

                    produced_audio: str | None = None
                    for entry in sorted(os.listdir(tmpdir)):
                        full = os.path.join(tmpdir, entry)
                        low = entry.lower()
                        if not os.path.isfile(full) or low.endswith((".part", ".json", ".ytdl")):
                            continue
                        if low.endswith(".mp3"):
                            produced_audio = full
                            break
                        if low.endswith((".m4a", ".webm", ".opus", ".ogg", ".wav", ".aac", ".mp4", ".mkv")):
                            produced_audio = full

                    if produced_audio and produced_audio.lower().endswith(".mp3") and os.path.getsize(produced_audio) > 0:
                        final_tmp = produced_audio
                    elif produced_audio:
                        try:
                            proc = subprocess.run(
                                [
                                    ffmpeg_bin,
                                    "-y",
                                    "-i",
                                    produced_audio,
                                    "-vn",
                                    "-c:a",
                                    "libmp3lame",
                                    "-b:a",
                                    "192k",
                                    "-threads",
                                    "1",
                                    "-loglevel",
                                    "error",
                                    mp3_out,
                                ],
                                capture_output=True,
                                text=True,
                                timeout=90,
                                check=False,
                            )
                            if proc.returncode == 0 and os.path.isfile(mp3_out) and os.path.getsize(mp3_out) > 0:
                                final_tmp = mp3_out
                        except Exception as exc:
                            dl_error = str(exc)[:240]
            else:
                # MP4 video download (prefer iPhone-native H.264 + AAC up to 1080p)
                raw_video: str | None = None
                if clean_url and _is_safe_fetch_url(clean_url):
                    out_tpl = os.path.join(tmpdir, "video.%(ext)s")
                    cmd = [
                        "yt-dlp",
                        "--no-playlist",
                        "--no-warnings",
                        "--write-info-json",
                        "--max-filesize",
                        DOWNLOAD_MAX_VIDEO_FILESIZE,
                        "--match-filter",
                        f"duration <= {DOWNLOAD_MAX_VIDEO_DURATION_SEC}",
                        "-S",
                        "vcodec:h264,res:1080,acodec:m4a,ext:mp4:m4a",
                        "-f",
                        "bv*[height<=1080][vcodec^=avc1]+ba[acodec^=mp4a]/bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/bv*[height<=1080]+ba/b[height<=1080]/b",
                        "--merge-output-format",
                        "mp4",
                        "-o",
                        out_tpl,
                        "--",
                        clean_url,
                    ]
                    try:
                        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180, check=False)
                        if proc.returncode != 0 and proc.stderr.strip():
                            dl_error = proc.stderr.strip().splitlines()[-1][:240]
                    except subprocess.TimeoutExpired:
                        dl_error = "yt-dlp video download timed out."
                    except Exception as exc:
                        dl_error = str(exc)[:240]

                    if not clean_title:
                        clean_title = _read_ytdlp_info_title(tmpdir)

                    for entry in sorted(os.listdir(tmpdir)):
                        full = os.path.join(tmpdir, entry)
                        low = entry.lower()
                        if not os.path.isfile(full) or low.endswith((".part", ".json", ".ytdl")):
                            continue
                        if low.endswith((".mp4", ".mkv", ".webm", ".mov")) and os.path.getsize(full) > 0:
                            raw_video = full
                            break

                if not raw_video and cached_video_path:
                    raw_video = cached_video_path
                    used_fallback = True
                    dl_error = None

                if raw_video:
                    mp4_out = os.path.join(tmpdir, "export.mp4")
                    vcodec, acodec = _probe_media_codecs(raw_video)
                    if vcodec in ("h264", "hevc") and acodec in ("aac", "mp3", ""):
                        ff_cmd = [
                            ffmpeg_bin,
                            "-y",
                            "-i",
                            raw_video,
                            "-c",
                            "copy",
                            "-movflags",
                            "+faststart",
                            "-loglevel",
                            "error",
                            mp4_out,
                        ]
                        if vcodec == "hevc":
                            ff_cmd[6:6] = ["-tag:v", "hvc1"]
                    elif vcodec in ("h264", "hevc"):
                        ff_cmd = [
                            ffmpeg_bin,
                            "-y",
                            "-i",
                            raw_video,
                            "-c:v",
                            "copy",
                            "-c:a",
                            "aac",
                            "-b:a",
                            "160k",
                            "-movflags",
                            "+faststart",
                            "-threads",
                            "1",
                            "-loglevel",
                            "error",
                            mp4_out,
                        ]
                        if vcodec == "hevc":
                            ff_cmd[6:6] = ["-tag:v", "hvc1"]
                    else:
                        ff_cmd = [
                            ffmpeg_bin,
                            "-y",
                            "-i",
                            raw_video,
                            "-c:v",
                            "libx264",
                            "-preset",
                            "veryfast",
                            "-crf",
                            "23",
                            "-pix_fmt",
                            "yuv420p",
                            "-c:a",
                            "aac",
                            "-b:a",
                            "160k",
                            "-movflags",
                            "+faststart",
                            "-threads",
                            "1",
                            "-loglevel",
                            "error",
                            mp4_out,
                        ]
                    try:
                        proc = subprocess.run(ff_cmd, capture_output=True, text=True, timeout=180, check=False)
                        if proc.returncode == 0 and os.path.isfile(mp4_out) and os.path.getsize(mp4_out) > 0:
                            final_tmp = mp4_out
                        elif raw_video.lower().endswith(".mp4"):
                            final_tmp = raw_video
                        else:
                            dl_error = (proc.stderr or "").strip().splitlines()[-1][:240] if proc.stderr else "FFmpeg MP4 remux failed."
                    except subprocess.TimeoutExpired:
                        if raw_video.lower().endswith(".mp4"):
                            final_tmp = raw_video
                        else:
                            dl_error = "FFmpeg MP4 conversion timed out."
                    except Exception as exc:
                        dl_error = str(exc)[:240]

            if not final_tmp or not os.path.isfile(final_tmp) or os.path.getsize(final_tmp) == 0:
                return None, dl_error or "Could not download media (link may be private, expired, or over the size/duration limit)."

            dl_id = secrets.token_urlsafe(12)
            dest_path = os.path.join(DOWNLOAD_CACHE_DIR, f"{dl_id}.{norm_fmt}")
            os.makedirs(DOWNLOAD_CACHE_DIR, exist_ok=True)
            if os.path.abspath(final_tmp) == os.path.abspath(cached_video_path or ""):
                shutil.copy2(final_tmp, dest_path)
            else:
                shutil.move(final_tmp, dest_path)

            file_size = os.path.getsize(dest_path)
            now = time.time()
            exp = int(now + DOWNLOAD_TTL_SEC)
            safe_filename = _sanitize_download_filename(
                clean_title,
                norm_fmt,
                fallback=f"phoenix_{clean_item_id or dl_id[:8]}",
            )
            mime_type = "audio/mpeg" if norm_fmt == "mp3" else "video/mp4"
            sig = _sign_download_id(dl_id, exp)

            with download_registry_lock:
                download_registry[dl_id] = {
                    "path": dest_path,
                    "filename": safe_filename,
                    "mime_type": mime_type,
                    "size_bytes": file_size,
                    "created_at": now,
                    "expires_at": exp,
                }

    _prune_download_cache()
    return {
        "downloadId": dl_id,
        "format": norm_fmt,
        "filename": safe_filename,
        "mimeType": mime_type,
        "sizeBytes": file_size,
        "expiresAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(exp)),
        "signedPath": f"/media/downloads/{dl_id}?exp={exp}&sig={sig}",
        "usedFallbackCache": used_fallback,
    }, None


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


def _strip_json_fences(raw: str) -> str:
    s = (raw or "").strip()
    if s.startswith("```"):
        s = re.sub(r"^```[a-zA-Z0-9_-]*\s*", "", s)
        s = re.sub(r"\s*```$", "", s)
    return s.strip()


def classify_with_gemini(items: list[dict], api_key: str, model: str = DEFAULT_GEMINI_MODEL) -> dict[str, tuple[str, str]]:
    if not api_key or not items:
        return {}
    prompt_lines = [
        f"Categorize each saved social media link (Instagram, YouTube, TikTok) into EXACTLY ONE of: {', '.join(CATEGORIES)}.",
        'Return ONLY valid JSON array: [{"shortcode": "...", "category": "...", "tags": "tag1, tag2, tag3"}]',
        "",
    ]
    for it in items:
        summary = f"[{it.get('platform', 'instagram')}] {it['creator']} | {it['title']} | {it['caption'][:260]} | note: {it['user_note'][:120]}"
        prompt_lines.append(f"- {it['shortcode']}: {summary}")

    payload = {
        "contents": [{"role": "user", "parts": [{"text": "\n".join(prompt_lines)}]}],
        "generationConfig": {"temperature": 0.1, "responseMimeType": "application/json"},
    }
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{urllib.parse.quote(model, safe='')}:generateContent"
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
        arr = json.loads(_strip_json_fences(text))
        out: dict[str, tuple[str, str]] = {}
        if isinstance(arr, list):
            for entry in arr:
                sc = str(entry.get("shortcode") or "").strip()
                cat = str(entry.get("category") or "Other").strip()
                if cat not in CATEGORIES:
                    cat = "Other"
                raw_tags = entry.get("tags")
                if isinstance(raw_tags, list):
                    tags = ", ".join(str(t).strip() for t in raw_tags if str(t).strip())[:160]
                else:
                    tags = str(raw_tags or "").strip()[:160]
                if sc:
                    out[sc] = (cat, tags)
        return out
    except Exception as exc:
        print(f"[phoenix-telegram] Gemini batch classify fallback: {exc}", flush=True)
        return {}


def analyze_with_gemini_multimodal(
    platform: str,
    creator: str,
    title: str,
    caption: str,
    user_note: str,
    frames_b64: list[str],
    audio_b64: str | None,
    api_key: str,
    model: str = DEFAULT_GEMINI_MODEL,
) -> tuple[dict | None, str | None]:
    if not api_key:
        return None, None

    prompt = (
        "Analyze this saved video/post for a personal knowledge & media vault.\n"
        f"Platform: {platform}\n"
        f"Creator: {creator or 'unknown'}\n"
        f"Original Title: {title or 'none'}\n"
        f"Caption/Description: {caption[:1500] or 'none'}\n"
        f"User Note: {user_note[:400] or 'none'}\n\n"
        f"Pick EXACTLY ONE category from: {', '.join(CATEGORIES)}.\n"
        "Return ONLY valid JSON with these exact keys:\n"
        '{"title": "short clear title", "summary": "2-3 sentence summary of what the video is about", '
        '"transcript": "concise spoken transcript or key quoted lines from the audio (empty string if none/no speech)", '
        '"save_reason": "likely practical reason the user saved this", '
        '"category": "one of the allowed categories", "tags": ["tag1", "tag2", "tag3"]}'
    )
    parts: list[dict] = [{"text": prompt}]
    for b64 in frames_b64[:4]:
        parts.append({"inline_data": {"mime_type": "image/jpeg", "data": b64}})
    if audio_b64:
        parts.append({"inline_data": {"mime_type": "audio/mpeg", "data": audio_b64}})

    payload = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"temperature": 0.2, "responseMimeType": "application/json"},
    }
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{urllib.parse.quote(model, safe='')}:generateContent"
    req = urllib.request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(_strip_json_fences(text))
        if not isinstance(parsed, dict):
            return None, "Gemini returned non-object JSON"
        cat = str(parsed.get("category") or "Other").strip()
        if cat not in CATEGORIES:
            cat = "Other"
        tags_list = parse_tags(parsed.get("tags"))
        return {
            "title": str(parsed.get("title") or "").strip()[:240],
            "summary": str(parsed.get("summary") or "").strip()[:2000],
            "transcript": str(parsed.get("transcript") or "").strip()[:4000],
            "save_reason": str(parsed.get("save_reason") or "").strip()[:600],
            "category": cat,
            "tags": tags_list[:10],
        }, None
    except Exception as exc:
        print(f"[phoenix-telegram] Gemini multimodal analysis failed: {exc}", flush=True)
        return None, str(exc)[:240]


def analyze_and_update_item(item_id: str, preserve_category: bool = False) -> tuple[dict | None, str | None]:
    conn = get_db()
    row = conn.execute("SELECT * FROM ig_links WHERE shortcode = ?", (item_id,)).fetchone()
    conn.close()
    if not row:
        return None, "Item not found"

    d = dict(row)
    url = str(d.get("url") or "")
    platform = str(d.get("platform") or "instagram")
    user_note = str(d.get("user_note") or "")
    creator = str(d.get("creator") or "")
    title = str(d.get("title") or "")
    caption = str(d.get("caption") or "")
    duration_sec = d.get("duration_sec")
    thumb_path = str(d.get("thumb_path") or "")
    video_path = str(d.get("video_path") or "")
    thumb_url = ""

    meta = fetch_media_metadata(url)
    if meta["creator"]:
        creator = meta["creator"]
    if meta["title"] and not title:
        title = meta["title"]
    if meta["caption"]:
        caption = meta["caption"]
    if meta["duration_sec"] is not None:
        duration_sec = meta["duration_sec"]
    thumb_url = meta.get("thumbnail") or ""

    media_res = download_and_extract_media(
        item_id=item_id,
        url=url,
        thumb_url=thumb_url,
        known_duration=float(duration_sec) if duration_sec is not None else None,
    )
    if media_res["thumb_name"]:
        thumb_path = media_res["thumb_name"]
    if media_res["video_name"]:
        video_path = media_res["video_name"]
    if media_res["duration_sec"] is not None:
        duration_sec = media_res["duration_sec"]

    api_key, model = get_gemini_config()
    ai_res, analysis_error = analyze_with_gemini_multimodal(
        platform=platform,
        creator=creator,
        title=title or meta["title"],
        caption=caption,
        user_note=user_note,
        frames_b64=media_res["frames_b64"],
        audio_b64=media_res["audio_b64"],
        api_key=api_key,
        model=model,
    )

    summary = str(d.get("summary") or "")
    transcript = str(d.get("transcript") or "")
    save_reason = str(d.get("save_reason") or "")
    category = str(d.get("category") or "Other")
    tags_str = str(d.get("tags") or "")

    if ai_res:
        if ai_res["title"]:
            title = ai_res["title"]
        summary = ai_res["summary"]
        transcript = ai_res["transcript"]
        save_reason = ai_res["save_reason"]
        if not preserve_category:
            category = ai_res["category"]
        if ai_res["tags"]:
            tags_str = ", ".join(ai_res["tags"])
    else:
        kw_cat, kw_tags = classify_keyword(f"{creator} {title} {caption} {user_note}")
        if not preserve_category and (not category or category == "Other"):
            category = kw_cat
        if not tags_str and kw_tags:
            tags_str = kw_tags
        if not summary and caption:
            summary = caption[:400]
        if not analysis_error and media_res.get("download_error") and not media_res["frames_b64"]:
            analysis_error = media_res["download_error"]

    analyzed_at = now_utc_iso() if ai_res is not None else d.get("analyzed_at")
    conn = get_db()
    with conn:
        conn.execute(
            """
            UPDATE ig_links
            SET creator = ?, title = ?, caption = ?, summary = ?, transcript = ?,
                save_reason = ?, category = ?, tags = ?, duration_sec = ?,
                thumb_path = ?, video_path = ?, analyzed_at = ?
            WHERE shortcode = ?
            """,
            (
                creator,
                title,
                caption,
                summary,
                transcript,
                save_reason,
                category,
                tags_str,
                duration_sec,
                thumb_path,
                video_path,
                analyzed_at,
                item_id,
            ),
        )
        updated = conn.execute("SELECT * FROM ig_links WHERE shortcode = ?", (item_id,)).fetchone()
    conn.close()
    return (row_to_item(updated) if updated else None), analysis_error


async def _scan_saved_messages(cfg: dict) -> dict:
    print(
        "[phoenix-telegram] Searching Telegram Saved Messages for Instagram, YouTube & TikTok links...",
        flush=True,
    )
    client = TelegramClient(SESSION_PATH, int(cfg["api_id"]), str(cfg["api_hash"]))
    await client.connect()
    try:
        if not await client.is_user_authorized():
            raise RuntimeError("Telegram not authorized yet. Run auth.py in Termius first.")

        conn = get_db()
        rows = conn.execute("SELECT shortcode, url FROM ig_links").fetchall()
        conn.close()
        existing_ids = {str(r["shortcode"]) for r in rows}
        existing_urls = {str(r["url"]).strip().rstrip("/") for r in rows if r["url"]}
        # Deleted items (tombstones) must never be re-imported from Saved Messages.
        tconn = get_db()
        try:
            for t in tconn.execute("SELECT shortcode, url FROM deleted_items").fetchall():
                existing_ids.add(str(t["shortcode"]))
                if t["url"]:
                    existing_urls.add(str(t["url"]).strip().rstrip("/"))
        finally:
            tconn.close()

        raw_items: list[dict] = []
        seen_msg_ids: set[int] = set()
        seen_keys: set[str] = set()
        scanned = 0

        for term in ("instagram", "youtu", "tiktok"):
            async for msg in client.iter_messages("me", search=term, limit=MAX_MESSAGES_SCAN):
                msg_id = int(msg.id)
                if msg_id in seen_msg_ids:
                    continue
                seen_msg_ids.add(msg_id)
                scanned += 1
                text = (msg.message or "").strip()
                if not text:
                    continue
                matches = extract_media_urls(text, allow_other=False)
                if not matches:
                    continue
                user_note = URL_RE.sub("", text).strip()[:300]
                saved_at = msg.date.isoformat() if msg.date else ""

                for info in matches:
                    item_id = info["id"]
                    legacy_id = info.get("legacy_id")
                    clean_url = info["url"]
                    norm_url = clean_url.strip().rstrip("/")
                    if (
                        item_id in existing_ids
                        or (legacy_id and legacy_id in existing_ids)
                        or norm_url in existing_urls
                        or item_id in seen_keys
                        or norm_url in seen_keys
                    ):
                        continue
                    seen_keys.add(item_id)
                    seen_keys.add(norm_url)
                    raw_items.append(
                        {
                            "shortcode": item_id,
                            "platform": info["platform"],
                            "url": clean_url,
                            "user_note": user_note,
                            "message_id": msg_id,
                            "saved_at": saved_at,
                        }
                    )
    finally:
        await client.disconnect()

    print(
        f"[phoenix-telegram] Found {scanned} matching messages -> {len(raw_items)} new links to index!",
        flush=True,
    )

    gemini_key, gemini_model = get_gemini_config(cfg)
    total_saved = 0

    for i in range(0, len(raw_items), 15):
        chunk = raw_items[i : i + 15]
        enriched: list[dict] = []
        for item in chunk:
            meta = fetch_media_metadata(item["url"])
            enriched.append(
                {
                    **item,
                    "creator": meta["creator"],
                    "title": meta["title"],
                    "caption": meta["caption"],
                    "duration_sec": meta["duration_sec"],
                }
            )

        ai_map = classify_with_gemini(enriched, gemini_key, model=gemini_model)
        now_iso = now_utc_iso()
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
                    INSERT OR IGNORE INTO ig_links
                    (shortcode, url, creator, title, caption, user_note, category, tags,
                     message_id, saved_at, indexed_at, platform, duration_sec, source)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'telegram')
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
                        item["platform"],
                        item["duration_sec"],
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
        sync_state["lastSyncAt"] = now_utc_iso()
        sync_state["lastNewLinks"] = res.get("newLinks", 0)
        print(f"[phoenix-telegram] Synced +{sync_state['lastNewLinks']} new media links", flush=True)
        return res
    except Exception as exc:
        sync_state["lastError"] = str(exc)
        print(f"[phoenix-telegram] Sync error: {exc}", flush=True)
        return {"ok": False, "error": str(exc)}
    finally:
        sync_state["syncing"] = False
        sync_lock.release()


def parse_tags(raw) -> list[str]:
    if isinstance(raw, list):
        return [str(t).strip() for t in raw if str(t).strip()][:20]
    s = str(raw or "").strip()
    if not s:
        return []
    if s.startswith("["):
        try:
            arr = json.loads(s)
            if isinstance(arr, list):
                return [str(t).strip() for t in arr if str(t).strip()][:20]
        except Exception:
            pass
    return [t.strip() for t in s.split(",") if t.strip()][:20]


def row_to_item(row: sqlite3.Row, include_legacy_aliases: bool = False) -> dict:
    d = dict(row)
    item_id = str(d["shortcode"])
    platform = str(d.get("platform") or "instagram").strip().lower()
    if platform not in VALID_PLATFORMS:
        platform = "instagram"
    thumb_file = resolve_media_file(item_id, str(d.get("thumb_path") or ""), ("jpg", "jpeg", "webp", "png"))
    video_file = resolve_media_file(item_id, str(d.get("video_path") or ""), ("mp4", "webm"))
    msg_id = d.get("message_id")
    source = str(d.get("source") or "telegram").strip().lower()
    if source not in VALID_SOURCES:
        source = "telegram"
    item = {
        "id": item_id,
        "platform": platform,
        "url": str(d.get("url") or ""),
        "creator": str(d.get("creator") or ""),
        "title": str(d.get("title") or ""),
        "caption": str(d.get("caption") or ""),
        "summary": str(d.get("summary") or ""),
        "transcript": str(d.get("transcript") or ""),
        "saveReason": str(d.get("save_reason") or ""),
        "userNote": str(d.get("user_note") or ""),
        "category": str(d.get("category") or "Other"),
        "tags": parse_tags(d.get("tags")),
        "durationSec": float(d["duration_sec"]) if d.get("duration_sec") is not None else None,
        "hasThumb": bool(thumb_file),
        "hasVideo": bool(video_file),
        "source": source,
        "messageId": int(msg_id) if msg_id else None,
        "savedAt": str(d.get("saved_at") or ""),
        "indexedAt": str(d.get("indexed_at") or ""),
        "analyzedAt": str(d["analyzed_at"]) if d.get("analyzed_at") else None,
    }
    if include_legacy_aliases:
        item["shortcode"] = item_id
        item["user_note"] = item["userNote"]
        item["saved_at"] = item["savedAt"]
    return item


def row_to_legacy_link(row: sqlite3.Row) -> dict:
    d = dict(row)
    return {
        "shortcode": str(d["shortcode"]),
        "url": str(d.get("url") or ""),
        "creator": str(d.get("creator") or ""),
        "title": str(d.get("title") or ""),
        "caption": str(d.get("caption") or ""),
        "user_note": str(d.get("user_note") or ""),
        "category": str(d.get("category") or "Other"),
        "tags": ", ".join(parse_tags(d.get("tags"))),
        "saved_at": str(d.get("saved_at") or ""),
        "platform": str(d.get("platform") or "instagram"),
        "summary": str(d.get("summary") or ""),
        "save_reason": str(d.get("save_reason") or ""),
    }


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
        "totalItems": total,
        "totalLinks": total,
        "categories": {r["category"]: r["cnt"] for r in cats},
        "ffmpegAvailable": bool(shutil.which("ffmpeg")),
        "syncing": sync_state["syncing"],
        "lastSyncAt": sync_state["lastSyncAt"],
        "lastNewLinks": sync_state["lastNewLinks"],
        "lastError": sync_state["lastError"],
    }


def query_items(
    query: str = "",
    category: str = "",
    platform: str = "",
    limit: int = 30,
    offset: int = 0,
) -> tuple[list[sqlite3.Row], int]:
    try:
        safe_limit = min(max(int(limit if limit is not None else 30), 1), 100)
    except (TypeError, ValueError):
        safe_limit = 30
    try:
        safe_offset = max(int(offset or 0), 0)
    except (TypeError, ValueError):
        safe_offset = 0

    cat = (category or "").strip()
    plat = (platform or "").strip().lower()
    if plat not in VALID_PLATFORMS:
        plat = ""

    filters: list[str] = []
    params: list = []
    if cat:
        filters.append("LOWER(l.category) LIKE LOWER(?)")
        params.append(f"%{cat}%")
    if plat:
        filters.append("LOWER(COALESCE(l.platform, 'instagram')) = ?")
        params.append(plat)

    q_tokens = re.findall(r"\w+", query or "", flags=re.UNICODE)
    conn = get_db()
    try:
        if q_tokens:
            fts_q = " OR ".join('"' + t.replace('"', '""') + '"' for t in q_tokens[:12])
            where_clauses = ["ig_links_fts MATCH ?"] + filters
            where_sql = " AND ".join(where_clauses)
            q_params = [fts_q] + params
            try:
                total = conn.execute(
                    f"""
                    SELECT COUNT(*) FROM ig_links_fts
                    JOIN ig_links l ON ig_links_fts.rowid = l.rowid
                    WHERE {where_sql}
                    """,
                    q_params,
                ).fetchone()[0]
                rows = conn.execute(
                    f"""
                    SELECT l.* FROM ig_links_fts
                    JOIN ig_links l ON ig_links_fts.rowid = l.rowid
                    WHERE {where_sql}
                    ORDER BY bm25(ig_links_fts), l.saved_at DESC
                    LIMIT ? OFFSET ?
                    """,
                    q_params + [safe_limit, safe_offset],
                ).fetchall()
                return rows, int(total)
            except sqlite3.OperationalError:
                like_pat = f"%{(query or '').strip()}%"
                like_clause = (
                    "(l.title LIKE ? OR l.caption LIKE ? OR l.summary LIKE ? "
                    "OR l.transcript LIKE ? OR l.save_reason LIKE ? OR l.user_note LIKE ? "
                    "OR l.tags LIKE ? OR l.creator LIKE ?)"
                )
                where_clauses = [like_clause] + filters
                where_sql = " AND ".join(where_clauses)
                like_params = [like_pat] * 8 + params
                total = conn.execute(
                    f"SELECT COUNT(*) FROM ig_links l WHERE {where_sql}",
                    like_params,
                ).fetchone()[0]
                rows = conn.execute(
                    f"SELECT l.* FROM ig_links l WHERE {where_sql} ORDER BY l.saved_at DESC, l.rowid DESC LIMIT ? OFFSET ?",
                    like_params + [safe_limit, safe_offset],
                ).fetchall()
                return rows, int(total)
        else:
            where_sql = f"WHERE {' AND '.join(filters)}" if filters else ""
            total = conn.execute(f"SELECT COUNT(*) FROM ig_links l {where_sql}", params).fetchone()[0]
            rows = conn.execute(
                f"SELECT l.* FROM ig_links l {where_sql} ORDER BY l.saved_at DESC, l.rowid DESC LIMIT ? OFFSET ?",
                params + [safe_limit, safe_offset],
            ).fetchall()
            return rows, int(total)
    finally:
        conn.close()


def _content_type_for_path(path: str) -> str:
    low = path.lower()
    if low.endswith((".jpg", ".jpeg")):
        return "image/jpeg"
    if low.endswith(".webp"):
        return "image/webp"
    if low.endswith(".png"):
        return "image/png"
    if low.endswith(".mp4"):
        return "video/mp4"
    if low.endswith(".webm"):
        return "video/webm"
    if low.endswith(".mp3"):
        return "audio/mpeg"
    if low.endswith(".m4a"):
        return "audio/mp4"
    return "application/octet-stream"


def _parse_range_header(range_header: str, file_size: int) -> tuple[int, int] | None:
    """Parse a single HTTP byte range (e.g. bytes=0-1023, bytes=500-, bytes=-500)."""
    if not range_header or not range_header.startswith("bytes="):
        return None
    spec = range_header[6:].strip()
    if "," in spec or "-" not in spec:
        return None
    start_s, end_s = spec.split("-", 1)
    try:
        if start_s == "":
            suffix = int(end_s)
            if suffix <= 0:
                return None
            start = max(file_size - suffix, 0)
            end = file_size - 1
        else:
            start = int(start_s)
            end = int(end_s) if end_s else file_size - 1
            if start < 0 or start >= file_size:
                return None
            end = min(end, file_size - 1)
            if end < start:
                return None
        return start, end
    except ValueError:
        return None


def background_scheduler() -> None:
    time.sleep(10)
    while True:
        if is_logged_in():
            run_telegram_sync()
        time.sleep(SYNC_INTERVAL_SEC)


class _PayloadTooLargeError(ValueError):
    pass


class TelegramHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args) -> None:
        return

    def _cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, Range")
        self.send_header(
            "Access-Control-Expose-Headers",
            "Content-Range, Accept-Ranges, Content-Length, Content-Disposition",
        )
        self.send_header("Access-Control-Max-Age", "86400")

    def _send_json(self, status: int, data: dict) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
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

    def _require_auth(self) -> bool:
        if not self._check_auth():
            self._send_json(401, {"ok": False, "error": "Unauthorized"})
            return False
        return True

    def _read_json(self, max_bytes: int = MAX_BODY_BYTES) -> dict:
        raw_len = self.headers.get("Content-Length", "0") or "0"
        try:
            length = int(raw_len)
        except ValueError:
            raise ValueError("Invalid Content-Length")
        if length < 0:
            raise ValueError("Invalid Content-Length")
        if length == 0:
            return {}
        if length > max_bytes:
            raise _PayloadTooLargeError("Payload too large")
        raw = self.rfile.read(length).decode("utf-8")
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            raise ValueError("JSON body must be an object")
        return parsed

    def _serve_file(
        self,
        file_path: str,
        support_range: bool = False,
        download_filename: str | None = None,
        cache_control: str = "private, max-age=3600",
    ) -> None:
        try:
            file_size = os.path.getsize(file_path)
        except OSError:
            self._send_json(404, {"ok": False, "error": "File not found"})
            return

        ctype = _content_type_for_path(file_path)
        range_hdr = self.headers.get("Range", "").strip() if support_range else ""
        start = 0
        end = file_size - 1
        status = 200

        if support_range and range_hdr:
            if file_size == 0:
                self.send_response(416)
                self._cors()
                self.send_header("Content-Range", "bytes */0")
                self.end_headers()
                return
            parsed_range = _parse_range_header(range_hdr, file_size)
            if not parsed_range:
                self.send_response(416)
                self._cors()
                self.send_header("Content-Range", f"bytes */{file_size}")
                self.end_headers()
                return
            start, end = parsed_range
            status = 206

        length = max(end - start + 1, 0) if file_size > 0 else 0
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", cache_control)
        if download_filename:
            safe_ascii = re.sub(r'[^A-Za-z0-9._-]', "_", download_filename)[:96] or "download"
            self.send_header("Content-Disposition", f'attachment; filename="{safe_ascii}"')
        if support_range:
            self.send_header("Accept-Ranges", "bytes")
            if status == 206:
                self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
        self.end_headers()

        if length == 0:
            return
        try:
            with open(file_path, "rb") as f:
                f.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = f.read(min(STREAM_CHUNK_BYTES, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            return

    def _handle_update_item(self, raw_id: str) -> None:
        item_id = urllib.parse.unquote(raw_id)
        if not is_valid_id(item_id):
            self._send_json(400, {"ok": False, "error": "Invalid item id"})
            return
        try:
            body = self._read_json()
        except _PayloadTooLargeError as exc:
            self._send_json(413, {"ok": False, "error": str(exc)})
            return
        except Exception as exc:
            self._send_json(400, {"ok": False, "error": str(exc)})
            return

        updates: list[str] = []
        params: list = []

        if "userNote" in body or "note" in body or "user_note" in body:
            val = body.get("userNote")
            if val is None:
                val = body.get("note") if "note" in body else body.get("user_note")
            updates.append("user_note = ?")
            params.append(str(val or "").strip()[:1000])

        if "category" in body:
            cat = str(body.get("category") or "Other").strip()[:80] or "Other"
            updates.append("category = ?")
            params.append(cat)

        if "tags" in body:
            tags_list = parse_tags(body.get("tags"))
            updates.append("tags = ?")
            params.append(", ".join(tags_list)[:300])

        if "title" in body:
            updates.append("title = ?")
            params.append(str(body.get("title") or "").strip()[:240])

        if "saveReason" in body or "save_reason" in body:
            val = body.get("saveReason") if "saveReason" in body else body.get("save_reason")
            updates.append("save_reason = ?")
            params.append(str(val or "").strip()[:600])

        conn = get_db()
        try:
            existing = conn.execute("SELECT * FROM ig_links WHERE shortcode = ?", (item_id,)).fetchone()
            if not existing:
                self._send_json(404, {"ok": False, "error": "Item not found"})
                return
            if updates:
                params.append(item_id)
                with conn:
                    conn.execute(f"UPDATE ig_links SET {', '.join(updates)} WHERE shortcode = ?", params)
            updated = conn.execute("SELECT * FROM ig_links WHERE shortcode = ?", (item_id,)).fetchone()
            self._send_json(200, {"ok": True, "item": row_to_item(updated)})
        finally:
            conn.close()

    def _handle_ingest(self) -> None:
        try:
            body = self._read_json()
        except _PayloadTooLargeError as exc:
            self._send_json(413, {"ok": False, "error": str(exc)})
            return
        except Exception as exc:
            self._send_json(400, {"ok": False, "error": str(exc)})
            return

        raw_url = str(body.get("url") or "").strip()
        raw_text = str(body.get("text") or "").strip()
        parsed = parse_media_url(raw_url, allow_other=True) if raw_url else None
        matched_raw = raw_url

        if not parsed and raw_text:
            extracted = extract_media_urls(raw_text, allow_other=True)
            if extracted:
                parsed = extracted[0]
                matched_raw = extracted[0].get("raw", "")

        if not parsed:
            self._send_json(400, {"ok": False, "error": "No valid URL provided"})
            return

        note = str(body.get("userNote") or body.get("note") or body.get("user_note") or "").strip()[:1000]
        if not note and raw_text and matched_raw:
            leftover = raw_text.replace(matched_raw, "").strip()[:300]
            if leftover:
                note = leftover

        source = str(body.get("source") or "manual").strip().lower()
        if source not in VALID_SOURCES:
            source = "manual"

        explicit_cat = str(body.get("category") or "").strip()[:80]
        analyze_flag = body.get("analyze", True)
        if isinstance(analyze_flag, str):
            analyze_flag = analyze_flag.strip().lower() not in ("0", "false", "no")
        else:
            analyze_flag = bool(analyze_flag)

        now_iso = now_utc_iso()
        conn = get_db()
        try:
            existing = find_existing_row(conn, parsed)
            if existing:
                created = False
                item_id = str(existing["shortcode"])
                upd_fields: list[str] = []
                upd_params: list = []
                if note:
                    upd_fields.append("user_note = ?")
                    upd_params.append(note)
                if explicit_cat:
                    upd_fields.append("category = ?")
                    upd_params.append(explicit_cat)
                if upd_fields:
                    upd_params.append(item_id)
                    with conn:
                        conn.execute(f"UPDATE ig_links SET {', '.join(upd_fields)} WHERE shortcode = ?", upd_params)
            else:
                created = True
                item_id = parsed["id"]
                with conn:
                    conn.execute("DELETE FROM deleted_items WHERE shortcode = ?", (item_id,))
                    conn.execute(
                        """
                        INSERT INTO ig_links
                        (shortcode, url, creator, title, caption, user_note, category, tags,
                         message_id, saved_at, indexed_at, platform, source)
                        VALUES (?, ?, '', '', '', ?, ?, '', 0, ?, ?, ?, ?)
                        """,
                        (
                            item_id,
                            parsed["url"],
                            note,
                            explicit_cat or "Other",
                            now_iso,
                            now_iso,
                            parsed["platform"],
                            source,
                        ),
                    )
        finally:
            conn.close()

        analysis_error: str | None = None
        if analyze_flag:
            item, analysis_error = analyze_and_update_item(item_id, preserve_category=bool(explicit_cat))
        else:
            conn = get_db()
            row = conn.execute("SELECT * FROM ig_links WHERE shortcode = ?", (item_id,)).fetchone()
            conn.close()
            item = row_to_item(row) if row else None

        if not item:
            self._send_json(500, {"ok": False, "error": "Failed to save item"})
            return

        resp = {"ok": True, "item": item, "created": created}
        if analysis_error:
            resp["analysisError"] = analysis_error
        self._send_json(200, resp)

    def _handle_download(self) -> None:
        try:
            body = self._read_json()
        except _PayloadTooLargeError as exc:
            self._send_json(413, {"ok": False, "error": str(exc)})
            return
        except Exception as exc:
            self._send_json(400, {"ok": False, "error": str(exc)})
            return

        fmt = str(body.get("format") or "mp4").strip().lower()
        item_id = str(body.get("itemId") or body.get("id") or "").strip()
        raw_url = str(body.get("url") or "").strip()
        title_hint = str(body.get("title") or "").strip()

        if not item_id and not raw_url:
            self._send_json(400, {"ok": False, "error": "Provide an itemId or url to download."})
            return

        info, err = prepare_media_download(
            fmt=fmt,
            url=raw_url,
            item_id=item_id,
            title_hint=title_hint,
        )
        if not info:
            self._send_json(400, {"ok": False, "error": err or "Download failed."})
            return
        self._send_json(200, {"ok": True, **info})

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self) -> None:
        parsed_url = urllib.parse.urlparse(self.path)
        path = parsed_url.path

        if path in ("/telegram/health", "/media/health"):
            self._send_json(200, get_stats())
            return

        dl_m = MEDIA_DOWNLOAD_FILE_RE.match(path)
        if dl_m:
            dl_id = dl_m.group(1)
            qs = urllib.parse.parse_qs(parsed_url.query)
            exp_str = (qs.get("exp", [""])[0] or "").strip()
            sig = (qs.get("sig", [""])[0] or "").strip()
            if not self._check_auth() and not _verify_download_sig(dl_id, exp_str, sig):
                self._send_json(401, {"ok": False, "error": "Unauthorized or expired download link."})
                return
            _prune_download_cache()
            with download_registry_lock:
                entry = download_registry.get(dl_id)
            if not entry or not os.path.isfile(str(entry.get("path") or "")):
                self._send_json(404, {"ok": False, "error": "Download expired or not found. Please prepare again."})
                return
            self._serve_file(
                str(entry["path"]),
                support_range=True,
                download_filename=str(entry.get("filename") or f"{dl_id}.mp4"),
                cache_control="private, no-store",
            )
            return

        if not self._require_auth():
            return

        if path == "/media/clock-samples":
            os.makedirs(CLOCK_SAMPLES_DIR, exist_ok=True)
            items = []
            total_bytes = 0
            for name in sorted(os.listdir(CLOCK_SAMPLES_DIR), reverse=True):
                if not name.endswith(".json"):
                    continue
                meta_path = os.path.join(CLOCK_SAMPLES_DIR, name)
                try:
                    with open(meta_path, "r", encoding="utf-8") as f:
                        meta = json.load(f)
                    img_name = str(meta.get("filename") or "")
                    img_path = os.path.join(CLOCK_SAMPLES_DIR, os.path.basename(img_name))
                    if os.path.isfile(img_path):
                        total_bytes += os.path.getsize(img_path)
                    items.append(meta)
                except Exception:
                    continue
            self._send_json(
                200,
                {
                    "ok": True,
                    "count": len(items),
                    "totalBytes": total_bytes,
                    "samples": items[:200],
                },
            )
            return

        if path == "/media/clock-samples/export":
            os.makedirs(CLOCK_SAMPLES_DIR, exist_ok=True)
            with tempfile.NamedTemporaryFile(prefix="phoenix_clocks_", suffix=".zip", delete=False) as tf:
                zip_path = tf.name
            try:
                with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_STORED) as zf:
                    for name in sorted(os.listdir(CLOCK_SAMPLES_DIR)):
                        full = os.path.join(CLOCK_SAMPLES_DIR, name)
                        if os.path.isfile(full) and name.endswith((".jpg", ".jpeg", ".png", ".webp", ".json")):
                            zf.write(full, arcname=name)
                self._serve_file(
                    zip_path,
                    support_range=False,
                    download_filename="phoenix_clock_samples.zip",
                    cache_control="private, no-store",
                )
            finally:
                try:
                    os.remove(zip_path)
                except OSError:
                    pass
            return

        if path == "/media/items":
            qs = urllib.parse.parse_qs(parsed_url.query)
            q = (qs.get("q", [""])[0] or "").strip()
            category = (qs.get("category", [""])[0] or "").strip()
            platform = (qs.get("platform", [""])[0] or "").strip()
            limit = qs.get("limit", ["30"])[0]
            offset = qs.get("offset", ["0"])[0]
            rows, total = query_items(query=q, category=category, platform=platform, limit=limit, offset=offset)
            stats = get_stats()
            self._send_json(
                200,
                {
                    "ok": True,
                    "items": [row_to_item(r) for r in rows],
                    "total": total,
                    "categories": stats["categories"],
                },
            )
            return

        sub_m = MEDIA_ITEM_SUBROUTE_RE.match(path)
        if sub_m and sub_m.group(2) in ("thumb", "video"):
            item_id = urllib.parse.unquote(sub_m.group(1))
            kind = sub_m.group(2)
            if not is_valid_id(item_id):
                self._send_json(400, {"ok": False, "error": "Invalid item id"})
                return
            conn = get_db()
            row = conn.execute("SELECT thumb_path, video_path FROM ig_links WHERE shortcode = ?", (item_id,)).fetchone()
            conn.close()
            if not row:
                self._send_json(404, {"ok": False, "error": "Item not found"})
                return
            if kind == "thumb":
                fpath = resolve_media_file(item_id, str(row["thumb_path"] or ""), ("jpg", "jpeg", "webp", "png"))
                if not fpath:
                    self._send_json(404, {"ok": False, "error": "Thumbnail not found"})
                    return
                self._serve_file(fpath, support_range=False)
                return
            fpath = resolve_media_file(item_id, str(row["video_path"] or ""), ("mp4", "webm"))
            if not fpath:
                self._send_json(404, {"ok": False, "error": "Video not found"})
                return
            self._serve_file(fpath, support_range=True)
            return

        self._send_json(404, {"ok": False, "error": "Not found"})

    def do_POST(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        if not self._require_auth():
            return

        if path == "/media/clock-samples":
            try:
                body = self._read_json(max_bytes=CLOCK_SAMPLE_MAX_BODY_BYTES)
            except _PayloadTooLargeError as exc:
                self._send_json(413, {"ok": False, "error": str(exc)})
                return
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
                return

            b64 = str(body.get("imageBase64") or "").strip()
            if "," in b64 and b64.startswith("data:"):
                b64 = b64.split(",", 1)[1].strip()
            if not b64:
                self._send_json(400, {"ok": False, "error": "imageBase64 is required"})
                return
            try:
                img_bytes = base64.b64decode(b64, validate=True)
            except Exception:
                self._send_json(400, {"ok": False, "error": "Invalid base64 image"})
                return
            if not img_bytes or len(img_bytes) > 4 * 1024 * 1024:
                self._send_json(400, {"ok": False, "error": "Image must be between 1 byte and 4 MB"})
                return

            os.makedirs(CLOCK_SAMPLES_DIR, exist_ok=True)
            # Prune oldest samples if cap exceeded
            existing_imgs = sorted(
                [
                    (os.path.getmtime(os.path.join(CLOCK_SAMPLES_DIR, n)), n)
                    for n in os.listdir(CLOCK_SAMPLES_DIR)
                    if n.endswith((".jpg", ".jpeg", ".png", ".webp"))
                ]
            )
            total_sz = sum(os.path.getsize(os.path.join(CLOCK_SAMPLES_DIR, n)) for _, n in existing_imgs)
            while (len(existing_imgs) >= CLOCK_SAMPLES_MAX_FILES or total_sz + len(img_bytes) > CLOCK_SAMPLES_MAX_BYTES) and existing_imgs:
                _, old_name = existing_imgs.pop(0)
                old_img = os.path.join(CLOCK_SAMPLES_DIR, old_name)
                old_stem = os.path.splitext(old_name)[0]
                old_json = os.path.join(CLOCK_SAMPLES_DIR, f"{old_stem}.json")
                try:
                    total_sz -= os.path.getsize(old_img)
                    os.remove(old_img)
                except OSError:
                    pass
                try:
                    if os.path.isfile(old_json):
                        os.remove(old_json)
                except OSError:
                    pass

            mime = str(body.get("mimeType") or "image/jpeg").lower()
            ext = "webp" if "webp" in mime else "png" if "png" in mime else "jpg"
            sample_id = f"clk_{time.strftime('%Y%m%d_%H%M%S', time.gmtime())}_{secrets.token_hex(3)}"
            img_name = f"{sample_id}.{ext}"
            img_path = os.path.join(CLOCK_SAMPLES_DIR, img_name)
            meta_path = os.path.join(CLOCK_SAMPLES_DIR, f"{sample_id}.json")

            source = str(body.get("source") or "unknown").strip()[:32]
            times = body.get("times") if isinstance(body.get("times"), dict) else None
            captured_at = str(body.get("capturedAt") or now_utc_iso())[:40]
            note = str(body.get("note") or "").strip()[:240]

            with open(img_path, "wb") as f:
                f.write(img_bytes)
            meta = {
                "id": sample_id,
                "filename": img_name,
                "bytes": len(img_bytes),
                "source": source,
                "times": times,
                "capturedAt": captured_at,
                "savedAt": now_utc_iso(),
            }
            if note:
                meta["note"] = note
            with open(meta_path, "w", encoding="utf-8") as f:
                json.dump(meta, f, ensure_ascii=False, indent=2)

            self._send_json(200, {"ok": True, "sample": meta})
            return

        if path in ("/telegram/sync-now", "/media/sync-now"):
            if not is_logged_in():
                self._send_json(
                    400,
                    {
                        "ok": False,
                        "error": "Telegram not connected yet. Run: sudo docker exec -it phoenix-telegram python3 auth.py",
                    },
                )
                return
            started = False
            if not sync_state["syncing"]:
                started = True
                threading.Thread(target=run_telegram_sync, daemon=True).start()
            self._send_json(200, {"ok": True, "started": started, **get_stats()})
            return

        if path in ("/telegram/search", "/media/search"):
            try:
                body = self._read_json()
            except _PayloadTooLargeError as exc:
                self._send_json(413, {"ok": False, "error": str(exc)})
                return
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
                return
            query = str(body.get("query") or body.get("q") or "").strip()
            category = str(body.get("category") or "").strip()
            platform = str(body.get("platform") or "").strip()
            limit = body.get("limit", 15 if path == "/telegram/search" else 30)
            offset = body.get("offset", 0)
            rows, total = query_items(query=query, category=category, platform=platform, limit=limit, offset=offset)
            stats = get_stats()

            if path == "/telegram/search":
                items = [row_to_item(r, include_legacy_aliases=True) for r in rows]
                links = [row_to_legacy_link(r) for r in rows]
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "loggedIn": stats["loggedIn"],
                        "totalLinks": stats["totalLinks"],
                        "categories": stats["categories"],
                        "count": len(links),
                        "total": total,
                        "links": links,
                        "items": items,
                        "results": items,
                    },
                )
                return

            items = [row_to_item(r) for r in rows]
            self._send_json(
                200,
                {
                    "ok": True,
                    "items": items,
                    "results": items,
                    "total": total,
                    "categories": stats["categories"],
                },
            )
            return

        if path == "/media/ingest":
            self._handle_ingest()
            return

        if path == "/media/download":
            self._handle_download()
            return

        sub_m = MEDIA_ITEM_SUBROUTE_RE.match(path)
        if sub_m:
            raw_id, action = sub_m.group(1), sub_m.group(2)
            if action == "update":
                self._handle_update_item(raw_id)
                return
            if action == "reanalyze":
                item_id = urllib.parse.unquote(raw_id)
                if not is_valid_id(item_id):
                    self._send_json(400, {"ok": False, "error": "Invalid item id"})
                    return
                item, analysis_error = analyze_and_update_item(item_id)
                if not item:
                    self._send_json(404, {"ok": False, "error": "Item not found"})
                    return
                resp = {"ok": True, "item": item}
                if analysis_error:
                    resp["analysisError"] = analysis_error
                self._send_json(200, resp)
                return

        self._send_json(404, {"ok": False, "error": "Not found"})

    def do_PATCH(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        if not self._require_auth():
            return
        m = MEDIA_ITEM_RE.match(path)
        if m:
            self._handle_update_item(m.group(1))
            return
        self._send_json(404, {"ok": False, "error": "Not found"})

    def do_DELETE(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        if not self._require_auth():
            return
        m = MEDIA_ITEM_RE.match(path)
        if not m:
            self._send_json(404, {"ok": False, "error": "Not found"})
            return
        item_id = urllib.parse.unquote(m.group(1))
        if not is_valid_id(item_id):
            self._send_json(400, {"ok": False, "error": "Invalid item id"})
            return
        conn = get_db()
        try:
            row = conn.execute(
                "SELECT thumb_path, video_path, url FROM ig_links WHERE shortcode = ?",
                (item_id,),
            ).fetchone()
            if not row:
                self._send_json(404, {"ok": False, "error": "Item not found"})
                return
            thumb_name = str(row["thumb_path"] or "")
            video_name = str(row["video_path"] or "")
            with conn:
                conn.execute("DELETE FROM ig_links WHERE shortcode = ?", (item_id,))
                conn.execute(
                    "INSERT OR REPLACE INTO deleted_items (shortcode, url, deleted_at) VALUES (?, ?, ?)",
                    (item_id, str(row["url"] or ""), now_utc_iso()),
                )
        finally:
            conn.close()
        delete_media_files(item_id, thumb_name=thumb_name, video_name=video_name)
        self._send_json(200, {"ok": True, "deleted": True, "id": item_id})


if __name__ == "__main__":
    init_db()
    threading.Thread(target=background_scheduler, daemon=True).start()
    print(
        f"[phoenix-telegram] Listening on :{PORT} (loggedIn={is_logged_in()}, ffmpeg={bool(shutil.which('ffmpeg'))})",
        flush=True,
    )
    ThreadingHTTPServer(("0.0.0.0", PORT), TelegramHandler).serve_forever()
