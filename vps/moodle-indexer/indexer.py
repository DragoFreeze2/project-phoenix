import hashlib
import hmac
import io
import json
import os
import re
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from docx import Document as DocxDocument
from pptx import Presentation
from pypdf import PdfReader

PORT = int(os.environ.get("PORT", "8788"))
VPS_TOKEN = os.environ.get("VPS_TOKEN", "").strip()
WORKER_URL = os.environ.get(
    "WORKER_URL", "https://phoenix-push.muhannedausama-us.workers.dev"
).strip().rstrip("/")
DATA_DIR = os.environ.get("DATA_DIR", "/data")
DB_PATH = os.path.join(DATA_DIR, "moodle_index.db")
SYNC_INTERVAL_SEC = max(600, int(os.environ.get("SYNC_INTERVAL_SEC", "7200")))
MAX_FILE_BYTES = 25 * 1024 * 1024
CHUNK_SIZE = 1000
CHUNK_OVERLAP = 150

SUPPORTED_EXTS = {
    ".pdf",
    ".pptx",
    ".docx",
    ".txt",
    ".md",
    ".java",
    ".py",
    ".c",
    ".cpp",
    ".h",
    ".js",
    ".ts",
    ".json",
    ".csv",
}

if not VPS_TOKEN:
    raise SystemExit("[phoenix-moodle] FATAL: VPS_TOKEN env var is required.")

os.makedirs(DATA_DIR, exist_ok=True)

sync_lock = threading.Lock()
sync_state = {
    "syncing": False,
    "lastSyncAt": None,
    "lastDurationSec": 0.0,
    "lastError": None,
    "lastNewFiles": 0,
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
            CREATE TABLE IF NOT EXISTS files (
                file_url TEXT PRIMARY KEY,
                course_code TEXT NOT NULL,
                course_name TEXT NOT NULL,
                section TEXT NOT NULL,
                title TEXT NOT NULL,
                file_name TEXT NOT NULL,
                ext TEXT NOT NULL,
                page_count INTEGER NOT NULL DEFAULT 0,
                chunk_count INTEGER NOT NULL DEFAULT 0,
                content_hash TEXT NOT NULL DEFAULT '',
                indexed_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS chunks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                file_url TEXT NOT NULL,
                course_code TEXT NOT NULL,
                course_name TEXT NOT NULL,
                title TEXT NOT NULL,
                section TEXT NOT NULL,
                location TEXT NOT NULL,
                text TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
                course_code,
                course_name,
                title,
                section,
                location,
                text,
                content='chunks',
                content_rowid='id',
                tokenize='porter unicode61'
            )
            """
        )
        conn.execute(
            """
            CREATE TRIGGER IF NOT EXISTS chunks_ai AFTER INSERT ON chunks BEGIN
                INSERT INTO chunks_fts(rowid, course_code, course_name, title, section, location, text)
                VALUES (new.id, new.course_code, new.course_name, new.title, new.section, new.location, new.text);
            END
            """
        )
        conn.execute(
            """
            CREATE TRIGGER IF NOT EXISTS chunks_ad AFTER DELETE ON chunks BEGIN
                INSERT INTO chunks_fts(chunks_fts, rowid, course_code, course_name, title, section, location, text)
                VALUES('delete', old.id, old.course_code, old.course_name, old.title, old.section, old.location, old.text);
            END
            """
        )
    conn.close()


def infer_ext(file_name: str, file_url: str, mime_type: str) -> str:
    for candidate in (file_name, urllib.parse.urlparse(file_url).path):
        low = candidate.lower().strip()
        for ext in SUPPORTED_EXTS:
            if low.endswith(ext):
                return ext
    mt = (mime_type or "").lower()
    if "pdf" in mt:
        return ".pdf"
    if "presentationml" in mt:
        return ".pptx"
    if "wordprocessingml" in mt:
        return ".docx"
    if mt.startswith("text/"):
        return ".txt"
    return ""


def clean_whitespace(text: str) -> str:
    text = text.replace("\x00", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def extract_segments(raw_bytes: bytes, ext: str) -> list[tuple[str, str]]:
    segments: list[tuple[str, str]] = []
    if ext == ".pdf":
        reader = PdfReader(io.BytesIO(raw_bytes))
        for idx, page in enumerate(reader.pages, start=1):
            try:
                txt = clean_whitespace(page.extract_text() or "")
            except Exception:
                txt = ""
            if txt:
                segments.append((f"Page {idx}", txt))
    elif ext == ".pptx":
        prs = Presentation(io.BytesIO(raw_bytes))
        for idx, slide in enumerate(prs.slides, start=1):
            parts = []
            for shape in slide.shapes:
                if getattr(shape, "has_text_frame", False) and shape.text_frame:
                    parts.append(shape.text_frame.text)
                elif getattr(shape, "has_table", False) and shape.table:
                    for row in shape.table.rows:
                        parts.append(" | ".join(cell.text.strip() for cell in row.cells))
            txt = clean_whitespace("\n".join(parts))
            if txt:
                segments.append((f"Slide {idx}", txt))
    elif ext == ".docx":
        doc = DocxDocument(io.BytesIO(raw_bytes))
        parts = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                row_txt = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                if row_txt:
                    parts.append(row_txt)
        txt = clean_whitespace("\n".join(parts))
        if txt:
            segments.append(("Document", txt))
    else:
        txt = clean_whitespace(raw_bytes.decode("utf-8", errors="replace"))
        if txt:
            segments.append(("Text", txt))
    return segments


def chunk_segments(segments: list[tuple[str, str]]) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    for location, text in segments:
        if len(text) <= CHUNK_SIZE:
            out.append((location, text))
            continue
        start = 0
        part = 1
        while start < len(text):
            end = min(len(text), start + CHUNK_SIZE)
            snippet = text[start:end].strip()
            if snippet:
                loc = location if part == 1 and end == len(text) else f"{location} (part {part})"
                out.append((loc, snippet))
            if end >= len(text):
                break
            start = max(end - CHUNK_OVERLAP, start + 1)
            part += 1
    return out


def http_get_bytes(url: str, timeout: int = 35) -> bytes:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Phoenix-Moodle-Indexer/1.0"},
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = resp.read(MAX_FILE_BYTES + 1)
        if len(data) > MAX_FILE_BYTES:
            raise ValueError("File exceeds 25 MB limit")
        return data


def extract_course_code(course: dict) -> str:
    short = str(course.get("shortname") or "").strip()
    full = str(course.get("fullname") or "").strip()
    for candidate in (short, full):
        m = re.search(r"\b([A-Z]{2,5}\s*\d{3}[a-zA-Z]?)\b", candidate)
        if m:
            return m.group(1).replace(" ", "")
    return short or full or f"Course-{course.get('id', 'unknown')}"


def run_moodle_sync() -> dict:
    if not sync_lock.acquire(blocking=False):
        return {"ok": True, "alreadyRunning": True}

    sync_state["syncing"] = True
    sync_state["lastError"] = None
    started = time.time()
    new_files = 0
    errors = 0

    try:
        raw_sync = http_get_bytes(f"{WORKER_URL}/moodle/sync", timeout=45)
        payload = json.loads(raw_sync.decode("utf-8"))
        if not payload.get("ok"):
            raise RuntimeError(payload.get("error") or "Worker /moodle/sync returned ok=false")

        courses = payload.get("courses") or []
        conn = get_db()
        existing_hashes = {
            row["file_url"]: row["content_hash"]
            for row in conn.execute("SELECT file_url, content_hash FROM files").fetchall()
        }
        conn.close()

        for course in courses:
            if not isinstance(course, dict):
                continue
            course_code = extract_course_code(course)
            course_name = str(course.get("fullname") or course_code).strip()
            course_id = course.get("id", course_code)
            materials = course.get("materials") or []
            notices = course.get("notices") or []

            # Index course page notices / section summaries / Text & Media quiz cards (re-indexed when edited)
            for notice in notices:
                if not isinstance(notice, dict):
                    continue
                notice_text = str(notice.get("text") or "").strip()
                if not notice_text:
                    continue
                notice_id = str(notice.get("id") or hashlib.sha256(notice_text.encode("utf-8")).hexdigest()[:10]).strip()
                notice_url = f"moodle://notice/{course_id}/{notice_id}"
                title = str(notice.get("title") or "Course Notice").strip()
                section = str(notice.get("section") or "Course Overview").strip()
                full_text = f"{title}\n{notice_text}"
                content_hash = hashlib.sha256(full_text.encode("utf-8")).hexdigest()[:16]
                if existing_hashes.get(notice_url) == content_hash:
                    continue

                chunks = chunk_segments([("Course Page Notice", full_text)])
                if not chunks:
                    continue
                now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
                conn = get_db()
                with conn:
                    conn.execute("DELETE FROM chunks WHERE file_url = ?", (notice_url,))
                    for loc, txt in chunks:
                        conn.execute(
                            """
                            INSERT INTO chunks (file_url, course_code, course_name, title, section, location, text)
                            VALUES (?, ?, ?, ?, ?, ?, ?)
                            """,
                            (notice_url, course_code, course_name, title, section, loc, txt),
                        )
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO files
                        (file_url, course_code, course_name, section, title, file_name, ext, page_count, chunk_count, content_hash, indexed_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            notice_url,
                            course_code,
                            course_name,
                            section,
                            title,
                            f"{notice_id}.txt",
                            "notice",
                            1,
                            len(chunks),
                            content_hash,
                            now_iso,
                        ),
                    )
                conn.close()
                existing_hashes[notice_url] = content_hash
                new_files += 1
                print(f"[phoenix-moodle] Indexed notice {course_code} | {title} ({len(chunks)} chunks)")

            for mat in materials:
                if not isinstance(mat, dict):
                    continue
                file_url = str(mat.get("fileUrl") or "").strip()
                if not file_url or file_url in existing_hashes:
                    continue
                if not mat.get("isPluginFile"):
                    continue

                file_name = str(mat.get("fileName") or "").strip()
                mime_type = str(mat.get("mimeType") or "").strip()
                ext = infer_ext(file_name, file_url, mime_type)
                if not ext:
                    continue

                title = str(mat.get("title") or file_name or "Slide").strip()
                section = str(mat.get("section") or "").strip()
                proxy_url = f"{WORKER_URL}/moodle/file?url={urllib.parse.quote(file_url, safe='')}"

                try:
                    file_bytes = http_get_bytes(proxy_url, timeout=45)
                    segments = extract_segments(file_bytes, ext)
                    chunks = chunk_segments(segments)
                    content_hash = hashlib.sha256(file_bytes).hexdigest()[:16]
                    now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

                    conn = get_db()
                    with conn:
                        conn.execute("DELETE FROM chunks WHERE file_url = ?", (file_url,))
                        for loc, txt in chunks:
                            conn.execute(
                                """
                                INSERT INTO chunks (file_url, course_code, course_name, title, section, location, text)
                                VALUES (?, ?, ?, ?, ?, ?, ?)
                                """,
                                (file_url, course_code, course_name, title, section, loc, txt),
                            )
                        conn.execute(
                            """
                            INSERT OR REPLACE INTO files
                            (file_url, course_code, course_name, section, title, file_name, ext, page_count, chunk_count, content_hash, indexed_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                file_url,
                                course_code,
                                course_name,
                                section,
                                title,
                                file_name,
                                ext,
                                len(segments),
                                len(chunks),
                                content_hash,
                                now_iso,
                            ),
                        )
                    conn.close()
                    existing_hashes[file_url] = content_hash
                    new_files += 1
                    print(
                        f"[phoenix-moodle] Indexed {course_code} | {title} ({len(segments)} pages, {len(chunks)} chunks)"
                    )
                except Exception as exc:
                    errors += 1
                    print(f"[phoenix-moodle] Skip {course_code} | {title}: {exc}")

        sync_state["lastSyncAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        sync_state["lastDurationSec"] = round(time.time() - started, 2)
        sync_state["lastNewFiles"] = new_files
        print(
            f"[phoenix-moodle] Sync complete: +{new_files} new/updated items, {errors} skipped ({sync_state['lastDurationSec']}s)"
        )
        return {"ok": True, "newFiles": new_files, "errors": errors}
    except Exception as exc:
        sync_state["lastError"] = str(exc)
        print(f"[phoenix-moodle] Sync error: {exc}")
        return {"ok": False, "error": str(exc)}
    finally:
        sync_state["syncing"] = False
        sync_lock.release()


def get_index_stats() -> dict:
    conn = get_db()
    files_count = conn.execute("SELECT COUNT(*) FROM files").fetchone()[0]
    chunks_count = conn.execute("SELECT COUNT(*) FROM chunks").fetchone()[0]
    courses_rows = conn.execute(
        "SELECT course_code, COUNT(*) AS cnt FROM files GROUP BY course_code ORDER BY course_code"
    ).fetchall()
    conn.close()
    return {
        "ok": True,
        "service": "phoenix-moodle-indexer",
        "filesIndexed": files_count,
        "totalChunks": chunks_count,
        "courses": {row["course_code"]: row["cnt"] for row in courses_rows},
        "syncing": sync_state["syncing"],
        "lastSyncAt": sync_state["lastSyncAt"],
        "lastNewFiles": sync_state["lastNewFiles"],
        "lastError": sync_state["lastError"],
    }


def sanitize_fts_query(raw: str) -> str:
    tokens = re.findall(r"[A-Za-z0-9_]+", raw)
    if not tokens:
        return ""
    return " OR ".join(f'"{t}"' for t in tokens[:12])


def search_chunks(query: str, course: str = "", limit: int = 8) -> list[dict]:
    fts_q = sanitize_fts_query(query)
    if not fts_q:
        return []
    safe_limit = min(max(int(limit or 8), 1), 15)
    conn = get_db()
    if course.strip():
        course_like = f"%{course.strip()}%"
        rows = conn.execute(
            """
            SELECT c.course_code, c.course_name, c.title, c.section, c.location, c.text, c.file_url,
                   bm25(chunks_fts) AS rank
            FROM chunks_fts
            JOIN chunks c ON chunks_fts.rowid = c.id
            WHERE chunks_fts MATCH ?
              AND (c.course_code LIKE ? OR c.course_name LIKE ?)
            ORDER BY rank
            LIMIT ?
            """,
            (fts_q, course_like, course_like, safe_limit),
        ).fetchall()
    else:
        rows = conn.execute(
            """
            SELECT c.course_code, c.course_name, c.title, c.section, c.location, c.text, c.file_url,
                   bm25(chunks_fts) AS rank
            FROM chunks_fts
            JOIN chunks c ON chunks_fts.rowid = c.id
            WHERE chunks_fts MATCH ?
            ORDER BY rank
            LIMIT ?
            """,
            (fts_q, safe_limit),
        ).fetchall()
    conn.close()
    return [
        {
            "courseCode": r["course_code"],
            "courseName": r["course_name"],
            "title": r["title"],
            "section": r["section"],
            "location": r["location"],
            "excerpt": r["text"][:1000],
            "fileUrl": r["file_url"],
        }
        for r in rows
    ]


def background_scheduler() -> None:
    time.sleep(3)
    while True:
        run_moodle_sync()
        time.sleep(SYNC_INTERVAL_SEC)


class MoodleHandler(BaseHTTPRequestHandler):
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
        if path == "/moodle/health":
            self._send_json(200, get_index_stats())
            return

        if path == "/moodle/files":
            if not self._check_auth():
                self._send_json(401, {"ok": False, "error": "Unauthorized"})
                return
            conn = get_db()
            rows = conn.execute(
                """
                SELECT course_code, title, section, file_name, ext, page_count, chunk_count, indexed_at
                FROM files
                ORDER BY course_code, title
                """
            ).fetchall()
            conn.close()
            self._send_json(200, {"ok": True, "files": [dict(r) for r in rows]})
            return

        self._send_json(404, {"ok": False, "error": "Not found"})

    def do_POST(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        if not self._check_auth():
            self._send_json(401, {"ok": False, "error": "Unauthorized"})
            return

        if path == "/moodle/sync-now":
            if not sync_state["syncing"]:
                threading.Thread(target=run_moodle_sync, daemon=True).start()
            self._send_json(200, {"ok": True, "started": True, **get_index_stats()})
            return

        if path == "/moodle/search":
            try:
                body = self._read_json()
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
                return
            query = str(body.get("query") or "").strip()
            course = str(body.get("course") or "").strip()
            limit = int(body.get("limit") or 8)
            if not query:
                self._send_json(400, {"ok": False, "error": "Missing query"})
                return
            hits = search_chunks(query, course=course, limit=limit)
            stats = get_index_stats()
            self._send_json(
                200,
                {
                    "ok": True,
                    "query": query,
                    "course": course or None,
                    "count": len(hits),
                    "filesIndexed": stats["filesIndexed"],
                    "hits": hits,
                },
            )
            return

        self._send_json(404, {"ok": False, "error": "Not found"})


if __name__ == "__main__":
    init_db()
    threading.Thread(target=background_scheduler, daemon=True).start()
    print(f"[phoenix-moodle] Listening on :{PORT} (worker={WORKER_URL}, interval={SYNC_INTERVAL_SEC}s)")
    ThreadingHTTPServer(("0.0.0.0", PORT), MoodleHandler).serve_forever()
