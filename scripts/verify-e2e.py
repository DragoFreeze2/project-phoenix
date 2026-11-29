#!/usr/bin/env python3
"""
Project Phoenix — 4-Tier Opaque-Box Playwright & Functional E2E Verification Suite.

Runs genuine browser + WebGL end-to-end tests against a built `dist/` bundle served on
an ephemeral local port (127.0.0.1:0) using `/usr/bin/google-chrome` with SwiftShader
WebGL flags.

Usage:
    /opt/pyenv/shims/python scripts/verify-e2e.py
    /opt/pyenv/shims/python scripts/verify-e2e.py --tier 1
    /opt/pyenv/shims/python scripts/verify-e2e.py --tier all --screenshots-dir ./e2e-shots
"""

from __future__ import annotations

import argparse
import functools
import http.server
import io
import json
import math
import re
import sys
import threading
import time
import traceback
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Optional

from PIL import Image
from playwright.sync_api import Browser, BrowserContext, Locator, Page, sync_playwright

# ---------------------------------------------------------------------------
# Constants & Authoritative Contracts (ORIGINAL_REQUEST.md + PROJECT.md)
# ---------------------------------------------------------------------------

CHROME_EXECUTABLE = "/usr/bin/google-chrome"
WEBGL_LAUNCH_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--enable-unsafe-swiftshader",
]

MOBILE_VIEWPORT = {"width": 390, "height": 844}
DESKTOP_VIEWPORT = {"width": 1280, "height": 800}

STORAGE_KEY = "project_phoenix_state_v1"

THREE_DEPRECATION_PATTERNS = [
    re.compile(r"PCFSoftShadowMap", re.I),
    re.compile(r"THREE\.Clock", re.I),
    re.compile(r"THREE\.[A-Za-z0-9_]+.*has been (removed|deprecated)", re.I),
]

BUILDING_IDS = [
    "townhall",
    "masjid",
    "gym",
    "kitchen",
    "restaurant",
    "datacenter",
    "dojo",
]

BUILDING_SPECS: dict[str, dict[str, str]] = {
    "townhall": {
        "dock_re": r"^(HQ|Town Hall)$",
        "heading_re": r"Town Hall",
        "control_re": r"Promises|Habits|Skills",
    },
    "masjid": {
        "dock_re": r"^Masjid$",
        "heading_re": r"Masjid",
        "control_re": r"Fajr|Dhuhr|Asr|Maghrib|Isha",
    },
    "gym": {
        "dock_re": r"^Gym$",
        "heading_re": r"Iron Loft|Gym",
        "control_re": r"Casio|Steps|Workouts",
    },
    "kitchen": {
        "dock_re": r"^Kitchen$",
        "heading_re": r"Kitchen",
        "control_re": r"Daily Macros|Nutrition|Calories|Water",
    },
    "restaurant": {
        "dock_re": r"^(ESF|ESF BBQ|Ember|Restaurant)$",
        "heading_re": r"Ember Smoke",
        "control_re": r"Tasks|Outreach|Sales|Voice",
    },
    "datacenter": {
        "dock_re": r"^(Data|Data Ctr|Data Center)$",
        "heading_re": r"Data Center",
        "control_re": r"Vault|Projects|Inbox|Route",
    },
    "dojo": {
        "dock_re": r"^Dojo$",
        "heading_re": r"Dojo",
        "control_re": r"Round|Combat|Kick-Up",
    },
}

REQUIRED_10_SKILLS = [
    "Marketing & Sales",
    "Voice Training",
    "Focus & Composure",
    "Git & GitHub Fundamentals",
    "Social & Speaking",
    "Mental Skills",
    "Conflict De-escalation & Crisis Psych",
    "Physical / Dojo",
    "Conversational Sorani Kurdish",
    "Emergency Trauma Care",
]


# ---------------------------------------------------------------------------
# Ephemeral Local Static Server for `dist/`
# ---------------------------------------------------------------------------


class _QuietDistHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".webmanifest": "application/manifest+json",
        ".json": "application/json",
        ".js": "application/javascript",
        ".mjs": "application/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".ico": "image/x-icon",
        ".woff2": "font/woff2",
    }

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return


class StaticDistServer:
    """Serves a built `dist/` folder on an ephemeral local TCP port and cleanly closes it."""

    def __init__(self, dist_dir: Path) -> None:
        self.dist_dir = dist_dir.resolve()
        self._server: Optional[http.server.ThreadingHTTPServer] = None
        self._thread: Optional[threading.Thread] = None
        self.url: str = ""

    def __enter__(self) -> str:
        if not self.dist_dir.is_dir() or not (self.dist_dir / "index.html").is_file():
            raise FileNotFoundError(
                f"Built dist/ directory not found or missing index.html at: {self.dist_dir}"
            )
        handler = functools.partial(_QuietDistHandler, directory=str(self.dist_dir))
        self._server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self._server.daemon_threads = True
        port = self._server.server_address[1]
        self.url = f"http://127.0.0.1:{port}/"
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()
        return self.url

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        if self._server is not None:
            try:
                self._server.shutdown()
            finally:
                self._server.server_close()
        if self._thread is not None:
            self._thread.join(timeout=3.0)


# ---------------------------------------------------------------------------
# Console & Error Guard
# ---------------------------------------------------------------------------


@dataclass
class ConsoleGuard:
    console_errors: list[str] = field(default_factory=list)
    page_errors: list[str] = field(default_factory=list)
    three_warnings: list[str] = field(default_factory=list)

    def attach(self, page: Page) -> None:
        def _on_console(msg: Any) -> None:
            text = msg.text or ""
            if msg.type == "error":
                self.console_errors.append(text)
            for pat in THREE_DEPRECATION_PATTERNS:
                if pat.search(text):
                    self.three_warnings.append(f"[{msg.type}] {text}")
                    break

        def _on_pageerror(err: Any) -> None:
            self.page_errors.append(str(err))

        page.on("console", _on_console)
        page.on("pageerror", _on_pageerror)

    def assert_clean(self, label: str = "") -> None:
        problems: list[str] = []
        if self.page_errors:
            problems.append(f"pageerrors ({len(self.page_errors)}): {self.page_errors[:4]}")
        if self.console_errors:
            problems.append(f"console.errors ({len(self.console_errors)}): {self.console_errors[:4]}")
        if self.three_warnings:
            problems.append(
                f"Three.js deprecation/removal warnings ({len(self.three_warnings)}): {self.three_warnings[:4]}"
            )
        if problems:
            prefix = f"[{label}] " if label else ""
            raise AssertionError(prefix + " | ".join(problems))


# ---------------------------------------------------------------------------
# Resilient DOM, Visual & Semantic Helpers
# ---------------------------------------------------------------------------


def new_isolated_page(
    browser: Browser,
    base_url: str,
    viewport: dict[str, int],
    timeout_ms: int,
) -> tuple[BrowserContext, Page, ConsoleGuard]:
    context = browser.new_context(
        viewport=viewport,
        device_scale_factor=1,
        accept_downloads=True,
    )
    context.set_default_timeout(timeout_ms)
    page = context.new_page()
    guard = ConsoleGuard()
    guard.attach(page)
    page.goto(base_url, wait_until="domcontentloaded")
    wait_for_app_ready(page)
    return context, page, guard


def wait_for_app_ready(page: Page) -> None:
    page.locator("header.top-hud").wait_for(state="visible")
    page.locator("canvas").first.wait_for(state="visible")
    page.evaluate(
        """() => new Promise(resolve => {
            let frames = 0;
            function step() {
                frames++;
                if (frames >= 3) resolve();
                else requestAnimationFrame(step);
            }
            requestAnimationFrame(step);
        })"""
    )
    page.wait_for_timeout(200)


def maybe_screenshot(page: Page, screenshots_dir: Optional[Path], filename: str) -> None:
    if screenshots_dir is None:
        return
    screenshots_dir.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(screenshots_dir / filename), full_page=False)


def close_isolated_page(ctx: BrowserContext, page: Page) -> None:
    """Release WebGL/SwiftShader resources cleanly before closing the browser context."""
    try:
        page.goto("about:blank", wait_until="commit", timeout=5000)
    except Exception:
        pass
    try:
        page.close()
    except Exception:
        pass
    ctx.close()


def assert_canvas_non_blank(page: Page, label: str) -> dict[str, float]:
    canvas = page.locator("canvas").first
    box = canvas.bounding_box()
    if not box or box["width"] < 300 or box["height"] < 400:
        raise AssertionError(f"{label}: WebGL canvas dimensions too small or missing: {box}")

    png_bytes = canvas.screenshot(type="png", animations="allow")
    img = Image.open(io.BytesIO(png_bytes)).convert("RGB")
    # Downsample to 160x160 grid for fast, deterministic pixel stats
    small = img.resize((160, 160))
    raw = small.tobytes()
    pixels = [(raw[i], raw[i + 1], raw[i + 2]) for i in range(0, len(raw), 3)]
    n = len(pixels)
    lums = [0.2126 * r + 0.7152 * g + 0.0722 * b for (r, g, b) in pixels]
    mean_lum = sum(lums) / n
    var_lum = sum((x - mean_lum) ** 2 for x in lums) / n
    std_lum = math.sqrt(var_lum)

    # Color channel variance across R, G, B
    r_vals = [p[0] for p in pixels]
    g_vals = [p[1] for p in pixels]
    b_vals = [p[2] for p in pixels]
    rgb_std = (
        math.sqrt(sum((x - sum(r_vals) / n) ** 2 for x in r_vals) / n)
        + math.sqrt(sum((x - sum(g_vals) / n) ** 2 for x in g_vals) / n)
        + math.sqrt(sum((x - sum(b_vals) / n) ** 2 for x in b_vals) / n)
    ) / 3.0

    buckets = {(r // 16, g // 16, b // 16) for (r, g, b) in pixels}

    if mean_lum <= 3.0 or rgb_std <= 5.0 or len(buckets) < 12:
        raise AssertionError(
            f"{label}: WebGL canvas appears blank or flat "
            f"(mean_lum={mean_lum:.2f}, std_lum={std_lum:.2f}, rgb_std={rgb_std:.2f}, buckets={len(buckets)})"
        )
    return {
        "mean_lum": round(mean_lum, 2),
        "rgb_std": round(rgb_std, 2),
        "buckets": float(len(buckets)),
    }


def get_dock_button(page: Page, building_id: str) -> Locator:
    by_id = page.locator(f"#dock-{building_id}")
    if by_id.count() > 0:
        return by_id.first
    spec = BUILDING_SPECS[building_id]
    by_data = page.locator(f'.bottom-dock button[data-building="{building_id}"]')
    if by_data.count() > 0:
        return by_data.first
    return (
        page.locator(".bottom-dock button")
        .filter(has_text=re.compile(spec["dock_re"], re.I))
        .first
    )


def get_hud_button(page: Page, kind: str) -> Locator:
    if kind == "route":
        loc = page.locator("#btn-route-reel")
        if loc.count() > 0:
            return loc.first
        return (
            page.locator("header.top-hud button")
            .filter(has_text=re.compile(r"route|reel|share", re.I))
            .first
        )
    if kind == "ai":
        loc = page.locator("#btn-phoenix-ai")
        if loc.count() > 0:
            return loc.first
        return (
            page.locator("header.top-hud button")
            .filter(has_text=re.compile(r"phoenix ai|\bai\b", re.I))
            .first
        )
    if kind == "settings":
        loc = page.locator("#btn-settings")
        if loc.count() > 0:
            return loc.first
        return page.locator('header.top-hud button[aria-label*="Settings" i]').first
    if kind == "sky":
        loc = page.locator("#btn-cycle-sky")
        if loc.count() > 0:
            return loc.first
        return page.locator(
            'button[aria-label*="lighting" i], button[aria-label*="atmosphere" i], '
            'button[aria-label*="sky" i], button[title*="Atmosphere" i]'
        ).first
    raise ValueError(f"Unknown HUD button kind: {kind}")


def open_building(page: Page, building_id: str) -> Locator:
    btn = get_dock_button(page, building_id)
    btn.wait_for(state="visible")
    btn.click()
    sheet = page.locator("aside.building-sheet.open, aside.building-sheet[aria-hidden='false']").first
    sheet.wait_for(state="visible")
    page.wait_for_timeout(280)
    return sheet


def close_building(page: Page) -> None:
    sheet = page.locator("aside.building-sheet.open").first
    if sheet.count() == 0:
        return
    close_btn = sheet.locator('button[aria-label*="Close" i], .sheet-close-btn').first
    if close_btn.count() > 0 and close_btn.is_visible():
        close_btn.click()
    else:
        page.keyboard.press("Escape")
    page.wait_for_timeout(260)


def click_tab(container: Locator, name_pattern: str) -> Locator:
    tab = container.locator('[role="tab"]').filter(has_text=re.compile(name_pattern, re.I))
    if tab.count() == 0:
        tab = container.locator(".tab-btn").filter(has_text=re.compile(name_pattern, re.I))
    if tab.count() == 0:
        tab = container.locator("button").filter(has_text=re.compile(name_pattern, re.I))
    if tab.count() == 0:
        raise AssertionError(f"Tab matching /{name_pattern}/i not found inside container")
    target = tab.first
    target.scroll_into_view_if_needed()
    target.click()
    container.page.wait_for_timeout(150)
    return target


def ensure_form_open(container: Locator, target_input: Locator, toggle_pattern: str) -> Locator:
    """Handles both always-visible forms and M4 progressive-disclosure collapsible forms."""
    if target_input.count() > 0 and target_input.first.is_visible():
        return target_input.first

    # Look for a disclosure bar / collapsed toggle button matching the form purpose
    candidates = [
        container.locator(".disclosure-bar").filter(has_text=re.compile(toggle_pattern, re.I)),
        container.locator('button[aria-expanded="false"]').filter(has_text=re.compile(toggle_pattern, re.I)),
        container.locator("button").filter(has_text=re.compile(toggle_pattern, re.I)),
    ]
    for cand in candidates:
        if cand.count() > 0 and cand.first.is_visible():
            cand.first.scroll_into_view_if_needed()
            cand.first.click()
            container.page.wait_for_timeout(180)
            if target_input.count() > 0 and target_input.first.is_visible():
                return target_input.first

    target_input.first.wait_for(state="visible")
    return target_input.first


def dismiss_modal_by_backdrop(page: Page) -> None:
    overlay = page.locator(".modal-overlay").first
    card = page.locator(".modal-card").first
    overlay.wait_for(state="visible")
    card.wait_for(state="visible")
    obox = overlay.bounding_box()
    cbox = card.bounding_box()
    if not obox or not cbox:
        raise AssertionError("Modal overlay or card missing bounding box")

    # Pick a guaranteed point inside overlay strictly outside modal-card
    click_pt: Optional[tuple[float, float]] = None
    if cbox["y"] - obox["y"] >= 10:
        click_pt = (obox["x"] + obox["width"] / 2.0, obox["y"] + (cbox["y"] - obox["y"]) / 2.0)
    elif cbox["x"] - obox["x"] >= 10:
        click_pt = (obox["x"] + (cbox["x"] - obox["x"]) / 2.0, obox["y"] + obox["height"] / 2.0)
    elif (obox["x"] + obox["width"]) - (cbox["x"] + cbox["width"]) >= 10:
        right_edge = cbox["x"] + cbox["width"]
        click_pt = (right_edge + ((obox["x"] + obox["width"]) - right_edge) / 2.0, obox["y"] + obox["height"] / 2.0)
    elif (obox["y"] + obox["height"]) - (cbox["y"] + cbox["height"]) >= 10:
        bottom_edge = cbox["y"] + cbox["height"]
        click_pt = (obox["x"] + obox["width"] / 2.0, bottom_edge + ((obox["y"] + obox["height"]) - bottom_edge) / 2.0)

    if click_pt is None:
        raise AssertionError(
            f"Modal card fills entire overlay with no clickable backdrop area: overlay={obox}, card={cbox}"
        )

    page.mouse.click(click_pt[0], click_pt[1])
    page.wait_for_timeout(220)


def read_phoenix_state(page: Page) -> dict[str, Any]:
    raw = page.evaluate("(k) => window.localStorage.getItem(k)", STORAGE_KEY)
    if not raw:
        return {}
    return json.loads(raw)


def parse_time_12h_to_minutes(text: str) -> int:
    m = re.search(r"\b(\d{1,2}):(\d{2})\s*([AP]M)\b", text, re.I)
    if not m:
        raise AssertionError(f"Could not parse 12-hour time from: {text!r}")
    hour = int(m.group(1))
    minute = int(m.group(2))
    meridiem = m.group(3).upper()
    if hour == 12:
        hour = 0
    if meridiem == "PM":
        hour += 12
    return hour * 60 + minute


def extract_phoenix_score(page: Page) -> int:
    hud_text = page.locator(".hud-brand").first.inner_text()
    m = re.search(r"(\d+)\s*%", hud_text)
    if not m:
        raise AssertionError(f"Could not read Phoenix score percentage from HUD: {hud_text!r}")
    return int(m.group(1))


def find_prayer_row(sheet: Locator, prayer_name: str) -> Locator:
    # Works with .prayer-row, .hairline-row, or .list-item containing prayer name & 12h time
    row = sheet.locator(".prayer-row, .hairline-row, .list-item").filter(
        has_text=re.compile(rf"\b{re.escape(prayer_name)}\b", re.I)
    )
    if row.count() == 0:
        raise AssertionError(f"Prayer row for {prayer_name!r} not found in Masjid panel")
    return row.first


def boxes_overlap(a: dict[str, float], b: dict[str, float], tol: float = 0.5) -> bool:
    return not (
        a["x"] + a["width"] <= b["x"] + tol
        or b["x"] + b["width"] <= a["x"] + tol
        or a["y"] + a["height"] <= b["y"] + tol
        or b["y"] + b["height"] <= a["y"] + tol
    )


def get_visible_building_markers(page: Page) -> list[dict[str, Any]]:
    return page.evaluate(
        """() => {
            const els = Array.from(document.querySelectorAll('.building-marker'));
            const visible = [];
            for (const el of els) {
                let hidden = false;
                let cur = el;
                while (cur && cur !== document.documentElement) {
                    const cs = window.getComputedStyle(cur);
                    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.05) {
                        hidden = true;
                        break;
                    }
                    cur = cur.parentElement;
                }
                const r = el.getBoundingClientRect();
                if (!hidden && r.width > 1 && r.height > 1) {
                    visible.push({
                        id: el.id || '',
                        text: (el.innerText || '').trim(),
                        left: r.left,
                        right: r.right,
                        top: r.top,
                        bottom: r.bottom,
                        width: r.width,
                        height: r.height,
                    });
                }
            }
            return visible;
        }"""
    )


# ---------------------------------------------------------------------------
# TIER 1 — Core Feature Coverage
# ---------------------------------------------------------------------------


def test_t1_1_webgl_canvas_mobile_and_desktop(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    stats: dict[str, Any] = {}
    for label, vp, shot in [
        ("mobile-390x844", MOBILE_VIEWPORT, "t1_mobile_city_390x844.png"),
        ("desktop-1280x800", DESKTOP_VIEWPORT, "t1_desktop_city_1280x800.png"),
    ]:
        ctx, page, guard = new_isolated_page(browser, base_url, vp, timeout_ms)
        try:
            stats[label] = assert_canvas_non_blank(page, label)
            maybe_screenshot(page, screenshots_dir, shot)
            guard.assert_clean(label)
        finally:
            close_isolated_page(ctx, page)
    return (
        f"Mobile lum={stats['mobile-390x844']['mean_lum']}/buckets={int(stats['mobile-390x844']['buckets'])}, "
        f"Desktop lum={stats['desktop-1280x800']['mean_lum']}/buckets={int(stats['desktop-1280x800']['buckets'])}, "
        f"0 errors/warnings"
    )


def test_t1_2_all_7_buildings_open_and_render(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, DESKTOP_VIEWPORT, timeout_ms)
    try:
        opened: list[str] = []
        for bid in BUILDING_IDS:
            spec = BUILDING_SPECS[bid]
            sheet = open_building(page, bid)
            text = sheet.inner_text()
            if not re.search(spec["heading_re"], text, re.I):
                raise AssertionError(f"Building '{bid}' sheet missing heading /{spec['heading_re']}/i")
            if not re.search(spec["control_re"], text, re.I):
                raise AssertionError(f"Building '{bid}' sheet missing core controls /{spec['control_re']}/i")
            opened.append(bid)
            close_building(page)
        guard.assert_clean("all-7-buildings")
        return f"All 7 buildings opened & verified: {', '.join(opened)}"
    finally:
        close_isolated_page(ctx, page)


def test_t1_3_all_10_user_selected_skills_present(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, DESKTOP_VIEWPORT, timeout_ms)
    try:
        sheet = open_building(page, "townhall")
        click_tab(sheet, r"skills")
        # Ensure "All" filter is active if present
        all_btn = sheet.locator("button").filter(has_text=re.compile(r"^All\b", re.I))
        if all_btn.count() > 0 and all_btn.first.is_visible():
            all_btn.first.click()
            page.wait_for_timeout(120)

        panel_text = sheet.inner_text()
        missing = [sk for sk in REQUIRED_10_SKILLS if sk.lower() not in panel_text.lower()]
        if missing:
            raise AssertionError(f"Missing required user-selected skills in Town Hall: {missing}")
        guard.assert_clean("10-skills")
        return "All 10 exact user-selected skills rendered in Town Hall"
    finally:
        close_isolated_page(ctx, page)


def test_t1_4_all_4_sky_modes_cycle_cleanly(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, DESKTOP_VIEWPORT, timeout_ms)
    try:
        sky_btn = get_hud_button(page, "sky")
        sky_btn.wait_for(state="visible")
        seen_modes: list[str] = []

        def _current_mode() -> str:
            st = read_phoenix_state(page)
            mode = st.get("settings", {}).get("timeOfDay")
            if mode:
                return str(mode)
            attr = (sky_btn.get_attribute("aria-label") or "") + " " + (sky_btn.get_attribute("title") or "")
            for m in ("auto", "day", "dusk", "night"):
                if re.search(rf"\b{m}\b", attr, re.I):
                    return m
            return "unknown"

        seen_modes.append(_current_mode())
        for _ in range(4):
            sky_btn.click()
            page.wait_for_timeout(350)
            m = _current_mode()
            seen_modes.append(m)
            assert_canvas_non_blank(page, f"sky-{m}")
            if m in ("day", "dusk", "night"):
                maybe_screenshot(page, screenshots_dir, f"t1_sky_{m}.png")

        expected = {"auto", "day", "dusk", "night"}
        if not expected.issubset(set(seen_modes)):
            raise AssertionError(f"Expected all 4 sky modes {expected}, observed sequence: {seen_modes}")
        guard.assert_clean("4-sky-modes")
        return f"Cycled cleanly across all 4 modes: {' -> '.join(seen_modes)}"
    finally:
        close_isolated_page(ctx, page)


def test_t1_5_all_3_global_modals_open_and_dismiss(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, DESKTOP_VIEWPORT, timeout_ms)
    try:
        modals = [
            ("route", r"Smart Reel Router|Router"),
            ("ai", r"Phoenix AI"),
            ("settings", r"Settings"),
        ]
        for kind, title_re in modals:
            btn = get_hud_button(page, kind)

            # 1) Open & dismiss via Close button
            btn.click()
            dialog = page.locator('[role="dialog"]').first
            dialog.wait_for(state="visible")
            if not re.search(title_re, dialog.inner_text(), re.I):
                raise AssertionError(f"Modal '{kind}' did not render expected title /{title_re}/i")
            close_btn = dialog.locator('button[aria-label*="Close" i], .sheet-close-btn').first
            close_btn.click()
            page.wait_for_timeout(180)
            if page.locator('[role="dialog"]').count() != 0:
                raise AssertionError(f"Modal '{kind}' failed to dismiss via Close button")

            # 2) Open & dismiss via Escape key
            btn.click()
            page.locator('[role="dialog"]').first.wait_for(state="visible")
            page.keyboard.press("Escape")
            page.wait_for_timeout(180)
            if page.locator('[role="dialog"]').count() != 0:
                raise AssertionError(f"Modal '{kind}' failed to dismiss via Escape key")

            # 3) Open & dismiss via Backdrop click
            btn.click()
            page.locator('[role="dialog"]').first.wait_for(state="visible")
            dismiss_modal_by_backdrop(page)
            if page.locator('[role="dialog"]').count() != 0:
                raise AssertionError(f"Modal '{kind}' failed to dismiss via backdrop click")

        guard.assert_clean("3-global-modals")
        return "Share Router, Phoenix AI & Settings all open and dismiss via Close, Escape, and Backdrop click"
    finally:
        close_isolated_page(ctx, page)


# ---------------------------------------------------------------------------
# TIER 2 — Visual Geometry, Responsive Layout, Accessibility & Boundaries
# ---------------------------------------------------------------------------


def test_t2_1_mobile_dock_zero_overflow_all_7_visible(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, MOBILE_VIEWPORT, timeout_ms)
    try:
        dock_metrics = page.evaluate(
            """() => {
                const dock = document.querySelector('.bottom-dock');
                if (!dock) return null;
                const r = dock.getBoundingClientRect();
                return {
                    scrollWidth: dock.scrollWidth,
                    clientWidth: dock.clientWidth,
                    left: r.left,
                    right: r.right,
                    top: r.top,
                    bottom: r.bottom,
                };
            }"""
        )
        if not dock_metrics:
            raise AssertionError(".bottom-dock element not found")
        if dock_metrics["scrollWidth"] > dock_metrics["clientWidth"]:
            raise AssertionError(
                f"Mobile .bottom-dock overflows horizontally: "
                f"scrollWidth={dock_metrics['scrollWidth']} > clientWidth={dock_metrics['clientWidth']}"
            )

        out_of_bounds: list[str] = []
        for bid in BUILDING_IDS:
            btn = get_dock_button(page, bid)
            if not btn.is_visible():
                out_of_bounds.append(f"{bid}: not visible")
                continue
            box = btn.bounding_box()
            if not box or box["width"] <= 0 or box["height"] <= 0:
                out_of_bounds.append(f"{bid}: zero size ({box})")
                continue
            if (
                box["x"] < -0.5
                or box["x"] + box["width"] > MOBILE_VIEWPORT["width"] + 0.5
                or box["y"] < -0.5
                or box["y"] + box["height"] > MOBILE_VIEWPORT["height"] + 0.5
            ):
                out_of_bounds.append(
                    f"{bid}: outside 390x844 viewport (x={box['x']:.1f}, right={box['x']+box['width']:.1f}, "
                    f"y={box['y']:.1f}, bottom={box['y']+box['height']:.1f})"
                )

        if out_of_bounds:
            raise AssertionError("Mobile dock button visibility/bounds failure: " + "; ".join(out_of_bounds))

        guard.assert_clean("mobile-dock")
        return (
            f"scrollWidth={dock_metrics['scrollWidth']} <= clientWidth={dock_metrics['clientWidth']}; "
            f"all 7 dock buttons 100% inside 390x844"
        )
    finally:
        close_isolated_page(ctx, page)


def test_t2_2_slim_top_hud_and_zero_page_overflow(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    heights: dict[str, float] = {}
    for label, vp in [("mobile", MOBILE_VIEWPORT), ("desktop", DESKTOP_VIEWPORT)]:
        ctx, page, guard = new_isolated_page(browser, base_url, vp, timeout_ms)
        try:
            hud_box = page.locator("header.top-hud").first.bounding_box()
            if not hud_box:
                raise AssertionError(f"{label}: .top-hud bounding box missing")
            heights[label] = round(hud_box["height"], 1)
            if hud_box["height"] > 68.5:
                raise AssertionError(f"{label}: .top-hud height {hud_box['height']:.1f}px exceeds 68px limit")

            overflow = page.evaluate(
                "() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })"
            )
            if overflow["sw"] > overflow["iw"]:
                raise AssertionError(
                    f"{label}: horizontal page overflow (scrollWidth={overflow['sw']} > innerWidth={overflow['iw']})"
                )

            # Also check with a building sheet open
            open_building(page, "townhall")
            overflow_open = page.evaluate(
                "() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })"
            )
            if overflow_open["sw"] > overflow_open["iw"]:
                raise AssertionError(
                    f"{label} (sheet open): horizontal page overflow "
                    f"(scrollWidth={overflow_open['sw']} > innerWidth={overflow_open['iw']})"
                )
            guard.assert_clean(f"hud-overflow-{label}")
        finally:
            close_isolated_page(ctx, page)
    return f".top-hud height mobile={heights['mobile']}px, desktop={heights['desktop']}px (<=68px); 0px page overflow"


def test_t2_3_building_markers_clamped_and_hidden_on_overlay(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    summary_parts: list[str] = []
    for label, vp in [("mobile", MOBILE_VIEWPORT), ("desktop", DESKTOP_VIEWPORT)]:
        ctx, page, guard = new_isolated_page(browser, base_url, vp, timeout_ms)
        try:
            page.wait_for_timeout(450)
            markers = get_visible_building_markers(page)
            if len(markers) == 0:
                raise AssertionError(f"{label}: expected visible .building-marker labels on 3D city overview, found 0")

            clipped: list[str] = []
            for m in markers:
                if (
                    m["left"] < -0.5
                    or m["right"] > vp["width"] + 0.5
                    or m["top"] < -0.5
                    or m["bottom"] > vp["height"] + 0.5
                ):
                    clipped.append(
                        f"{m['id'] or m['text']} ({m['left']:.1f},{m['top']:.1f} -> {m['right']:.1f},{m['bottom']:.1f})"
                    )
            if clipped:
                raise AssertionError(
                    f"{label}: .building-marker clipped outside {vp['width']}x{vp['height']}: {clipped}"
                )

            # Open building sheet -> markers MUST hide
            open_building(page, "masjid")
            page.wait_for_timeout(250)
            visible_during_sheet = get_visible_building_markers(page)
            if visible_during_sheet:
                raise AssertionError(
                    f"{label}: {len(visible_during_sheet)} .building-marker(s) still visible while building sheet is open: "
                    f"{[m['id'] or m['text'] for m in visible_during_sheet]}"
                )
            close_building(page)

            # Open modal -> markers MUST hide
            get_hud_button(page, "settings").click()
            page.locator('[role="dialog"]').first.wait_for(state="visible")
            page.wait_for_timeout(250)
            visible_during_modal = get_visible_building_markers(page)
            if visible_during_modal:
                raise AssertionError(
                    f"{label}: {len(visible_during_modal)} .building-marker(s) still visible while modal is open: "
                    f"{[m['id'] or m['text'] for m in visible_during_modal]}"
                )
            summary_parts.append(f"{label}: {len(markers)} clamped, 0 under sheet/modal")
            guard.assert_clean(f"markers-{label}")
        finally:
            close_isolated_page(ctx, page)
    return "; ".join(summary_parts)


def test_t2_4_desktop_drawer_does_not_occlude_top_hud_actions(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, DESKTOP_VIEWPORT, timeout_ms)
    try:
        sheet = open_building(page, "townhall")
        page.wait_for_timeout(320)
        maybe_screenshot(page, screenshots_dir, "t2_desktop_drawer_hud.png")

        sbox = sheet.bounding_box()
        if not sbox:
            raise AssertionError("Desktop .building-sheet bounding box missing")

        for kind in ("route", "ai", "settings"):
            btn = get_hud_button(page, kind)
            bbox = btn.bounding_box()
            if not bbox:
                raise AssertionError(f"Desktop HUD button '{kind}' bounding box missing")
            if boxes_overlap(sbox, bbox):
                raise AssertionError(
                    f"Desktop .building-sheet ({sbox}) overlaps HUD button '{kind}' ({bbox})"
                )

            # Hit-test center of button via elementFromPoint
            cx = bbox["x"] + bbox["width"] / 2.0
            cy = bbox["y"] + bbox["height"] / 2.0
            hit_ok = btn.evaluate(
                """(el, pt) => {
                    const hit = document.elementFromPoint(pt.x, pt.y);
                    return !!hit && (hit === el || el.contains(hit));
                }""",
                {"x": cx, "y": cy},
            )
            if not hit_ok:
                raise AssertionError(
                    f"Desktop HUD button '{kind}' at ({cx:.1f},{cy:.1f}) is occluded in stacking order"
                )

        # Actually click Settings while drawer is open
        get_hud_button(page, "settings").click()
        page.locator('[role="dialog"]').first.wait_for(state="visible")
        guard.assert_clean("desktop-drawer-hud")
        return "Zero geometric overlap & 3/3 Top-Right HUD actions hit-tested + clickable with drawer open"
    finally:
        close_isolated_page(ctx, page)


def test_t2_5_accessibility_viewport_tablist_and_touch_targets(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, MOBILE_VIEWPORT, timeout_ms)
    try:
        # 1) Viewport meta check (DOM)
        vp_meta = page.evaluate(
            """() => {
                const el = document.querySelector('meta[name="viewport"]');
                return el ? el.getAttribute('content') || '' : '';
            }"""
        )
        if not vp_meta:
            raise AssertionError("Missing <meta name='viewport'> tag")
        if "user-scalable=no" in vp_meta.lower().replace(" ", ""):
            raise AssertionError(f"Viewport meta blocks pinch-zoom with user-scalable=no: {vp_meta!r}")

        # 2) Mobile touch target audit (>=44px primary/checkoff/dock/tab/close; >=40px compact/offset)
        small_targets: list[str] = []

        def _check_box(loc: Locator, label: str, min_w: float, min_h: float) -> None:
            loc.scroll_into_view_if_needed()
            box = loc.bounding_box()
            if not box:
                small_targets.append(f"{label}: no bounding box")
                return
            if box["width"] < min_w - 0.1 or box["height"] < min_h - 0.1:
                small_targets.append(
                    f"{label}: {box['width']:.1f}x{box['height']:.1f}px (min {min_w:.0f}x{min_h:.0f}px)"
                )

        # All 7 dock buttons >= 44x44
        for bid in BUILDING_IDS:
            _check_box(get_dock_button(page, bid), f"dock-{bid}", 44, 44)

        # Top HUD actions >= 44x44
        for kind in ("route", "ai", "settings"):
            _check_box(get_hud_button(page, kind), f"hud-{kind}", 44, 44)

        # Town Hall primary/checkoff/tab/close targets
        sheet = open_building(page, "townhall")
        close_btn = sheet.locator('button[aria-label*="Close" i], .sheet-close-btn').first
        _check_box(close_btn, "townhall-close", 44, 44)

        tabs = sheet.locator('[role="tablist"] [role="tab"], .tab-btn')
        for idx in range(tabs.count()):
            t = tabs.nth(idx)
            if t.is_visible():
                _check_box(t, f"townhall-tab-{idx}", 44, 44)

        check_btns = sheet.locator(".check-hit, button.check-circle")
        if check_btns.count() > 0:
            _check_box(check_btns.first, "townhall-promise-check", 44, 44)

        prim_btns = sheet.locator("button.btn-primary")
        for idx in range(prim_btns.count()):
            b = prim_btns.nth(idx)
            if b.is_visible():
                _check_box(b, f"townhall-primary-{idx}", 44, 44)
                break
        close_building(page)

        # Masjid prayer checkoff (>=44x44) and offset steppers (>=40x40)
        msheet = open_building(page, "masjid")
        prayer_checks = msheet.locator('button[aria-label*="prayed" i]')
        if prayer_checks.count() > 0:
            _check_box(prayer_checks.first, "masjid-prayer-check", 44, 44)
        offset_btns = msheet.locator("button.offset-btn")
        if offset_btns.count() > 0:
            _check_box(offset_btns.first, "masjid-offset-btn", 40, 40)
        sm_btns = msheet.locator("button.btn-sm")
        for idx in range(min(3, sm_btns.count())):
            b = sm_btns.nth(idx)
            if b.is_visible():
                _check_box(b, f"masjid-btn-sm-{idx}", 40, 40)
        close_building(page)

        if small_targets:
            raise AssertionError("Mobile touch targets below minimum threshold: " + "; ".join(small_targets[:8]))

        # 3) WAI-ARIA tablist verification across Share Router + tabbed building panels
        def _audit_tablists(container: Locator, ctx_name: str) -> int:
            lists = container.locator('[role="tablist"]')
            cnt = lists.count()
            if cnt == 0:
                raise AssertionError(f"{ctx_name}: expected [role='tablist'], found 0")
            for i in range(cnt):
                tl = lists.nth(i)
                role_tabs = tl.locator('[role="tab"]')
                if role_tabs.count() < 2:
                    raise AssertionError(
                        f"{ctx_name}: [role='tablist'] #{i} has only {role_tabs.count()} child [role='tab'] elements (expected >=2)"
                    )
                selected_count = 0
                unselected_idx: Optional[int] = None
                for j in range(role_tabs.count()):
                    val = role_tabs.nth(j).get_attribute("aria-selected")
                    if val not in ("true", "false"):
                        raise AssertionError(
                            f"{ctx_name}: [role='tab'] #{j} missing valid aria-selected (got {val!r})"
                        )
                    if val == "true":
                        selected_count += 1
                    elif unselected_idx is None:
                        unselected_idx = j
                if selected_count != 1:
                    raise AssertionError(
                        f"{ctx_name}: [role='tablist'] #{i} has {selected_count} tabs with aria-selected='true' (expected 1)"
                    )
                # Verify clicking an unselected tab flips aria-selected to true
                if unselected_idx is not None:
                    role_tabs.nth(unselected_idx).click()
                    page.wait_for_timeout(120)
                    if role_tabs.nth(unselected_idx).get_attribute("aria-selected") != "true":
                        raise AssertionError(
                            f"{ctx_name}: clicking [role='tab'] #{unselected_idx} did not set aria-selected='true'"
                        )
            return cnt

        audited_tablists = 0
        for bid in ("townhall", "gym", "kitchen", "restaurant", "datacenter", "dojo"):
            s = open_building(page, bid)
            audited_tablists += _audit_tablists(s, f"building:{bid}")
            close_building(page)

        get_hud_button(page, "route").click()
        dlg = page.locator('[role="dialog"]').first
        dlg.wait_for(state="visible")
        audited_tablists += _audit_tablists(dlg, "modal:share-router")
        page.keyboard.press("Escape")

        guard.assert_clean("a11y-touch-tablist")
        return f"Viewport zoom allowed; {audited_tablists} WAI-ARIA tablists verified; mobile touch targets >=44/40px"
    finally:
        close_isolated_page(ctx, page)


def test_t2_6_masjid_erbil_prayer_times_and_offsets_boundary(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, MOBILE_VIEWPORT, timeout_ms)
    try:
        sheet = open_building(page, "masjid")
        maybe_screenshot(page, screenshots_dir, "t2_mobile_masjid.png")

        # 1) Dhuhr in Erbil MUST be midday (11:xx AM .. 1:xx PM), NEVER browser-local 8:xx AM
        dhuhr_row = find_prayer_row(sheet, "Dhuhr")
        dhuhr_text = dhuhr_row.inner_text()
        m_dhuhr = re.search(r"\b(\d{1,2}:\d{2}\s*[AP]M)\b", dhuhr_text, re.I)
        if not m_dhuhr:
            raise AssertionError(f"Could not find formatted time in Dhuhr row: {dhuhr_text!r}")
        dhuhr_time = m_dhuhr.group(1).strip()
        if not re.match(r"^(11:\d{2}\s*AM|12:\d{2}\s*PM|1:\d{2}\s*PM)$", dhuhr_time, re.I):
            raise AssertionError(
                f"Erbil Dhuhr time {dhuhr_time!r} is NOT midday (expected 11:xx AM – 1:xx PM; timezone bug?)"
            )

        # 2) Fajr +1m / -1m offset arithmetic and Reset offsets
        fajr_row = find_prayer_row(sheet, "Fajr")
        fajr_base_min = parse_time_12h_to_minutes(fajr_row.inner_text())

        inc_btn = sheet.locator('button[aria-label*="Increase Fajr" i]')
        if inc_btn.count() == 0:
            inc_btn = fajr_row.locator("button.offset-btn").last
        dec_btn = sheet.locator('button[aria-label*="Decrease Fajr" i]')
        if dec_btn.count() == 0:
            dec_btn = fajr_row.locator("button.offset-btn").first

        inc_btn.first.click()
        inc_btn.first.click()
        page.wait_for_timeout(150)

        fajr_plus2_text = find_prayer_row(sheet, "Fajr").inner_text()
        if "+2m" not in fajr_plus2_text:
            raise AssertionError(f"Expected '+2m' offset on Fajr row after 2 increments, got: {fajr_plus2_text!r}")
        fajr_plus2_min = parse_time_12h_to_minutes(fajr_plus2_text)
        if fajr_plus2_min != (fajr_base_min + 2) % 1440:
            raise AssertionError(
                f"Fajr time did not advance by +2m: base={fajr_base_min}, after +2m={fajr_plus2_min}"
            )

        dec_btn.first.click()
        page.wait_for_timeout(150)
        fajr_plus1_text = find_prayer_row(sheet, "Fajr").inner_text()
        if "+1m" not in fajr_plus1_text:
            raise AssertionError(f"Expected '+1m' offset after decrement, got: {fajr_plus1_text!r}")
        fajr_plus1_min = parse_time_12h_to_minutes(fajr_plus1_text)
        if fajr_plus1_min != (fajr_base_min + 1) % 1440:
            raise AssertionError(
                f"Fajr time did not shift to +1m: base={fajr_base_min}, after -1m={fajr_plus1_min}"
            )

        reset_btn = sheet.get_by_role("button", name=re.compile(r"reset\s+offset", re.I)).first
        reset_btn.click()
        page.wait_for_timeout(150)
        fajr_reset_text = find_prayer_row(sheet, "Fajr").inner_text()
        if "0m" not in fajr_reset_text or parse_time_12h_to_minutes(fajr_reset_text) != fajr_base_min:
            raise AssertionError(
                f"Reset offsets did not restore Fajr base time ({fajr_base_min}): {fajr_reset_text!r}"
            )

        guard.assert_clean("masjid-erbil-boundary")
        return f"Erbil Dhuhr={dhuhr_time} (valid midday); Fajr +2m/-1m/Reset arithmetic exact"
    finally:
        close_isolated_page(ctx, page)


# ---------------------------------------------------------------------------
# TIER 3 — Cross-Feature & Data-Integrity Interactions
# ---------------------------------------------------------------------------


def test_t3_1_kitchen_staple_double_log_and_single_delete(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, DESKTOP_VIEWPORT, timeout_ms)
    try:
        sheet = open_building(page, "kitchen")
        staple_btn = sheet.locator("button").filter(has_text=re.compile(r"4 Whole Eggs", re.I))
        if staple_btn.count() == 0:
            staple_btn = sheet.locator("button").filter(has_text=re.compile(r"^\+\s+.+\(\d+g\s*P\)", re.I))
        if staple_btn.count() == 0:
            raise AssertionError("No quick-add staple button found in Kitchen panel")

        target_staple = staple_btn.first
        target_staple.click()
        page.wait_for_timeout(120)
        target_staple.click()
        page.wait_for_timeout(200)

        st = read_phoenix_state(page)
        entries = st.get("foodEntries", [])
        if len(entries) != 2:
            raise AssertionError(f"Expected 2 food entries after logging staple twice, got {len(entries)}")
        ids = {e.get("id") for e in entries}
        if len(ids) != 2:
            raise AssertionError(
                f"Staple ID collision detected! Two logged entries share the same id: {[e.get('id') for e in entries]}"
            )

        del_btns = sheet.locator('button[aria-label*="Delete food" i]')
        if del_btns.count() != 2:
            raise AssertionError(f"Expected 2 Delete food buttons in Kitchen UI, found {del_btns.count()}")

        # Delete ONE entry and confirm ONLY 1 is deleted
        del_btns.first.click()
        page.wait_for_timeout(200)

        st_after = read_phoenix_state(page)
        remaining = st_after.get("foodEntries", [])
        if len(remaining) != 1:
            raise AssertionError(
                f"Deleting 1 of 2 identical staple logs left {len(remaining)} entries (expected 1 — ID collision bug!)"
            )
        if sheet.locator('button[aria-label*="Delete food" i]').count() != 1:
            raise AssertionError("Expected exactly 1 food entry remaining in Kitchen UI after single delete")

        guard.assert_clean("kitchen-staple-id")
        return f"2 distinct IDs ({list(ids)}); deleting 1 leaves exactly 1 entry"
    finally:
        close_isolated_page(ctx, page)


def test_t3_2_bulk_share_router_mixed_food_and_ai_reels(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, DESKTOP_VIEWPORT, timeout_ms)
    try:
        get_hud_button(page, "route").click()
        dlg = page.locator('[role="dialog"]').first
        dlg.wait_for(state="visible")

        click_tab(dlg, r"Bulk")
        textarea = dlg.locator("textarea").first
        textarea.wait_for(state="visible")
        textarea.fill(
            "\n".join(
                [
                    "https://instagram.com/reel/e2e-thai Thai marinade grilled chicken recipe",
                    "https://instagram.com/reel/e2e-oat Apple oatmeal protein breakfast bowl",
                    "https://youtube.com/shorts/e2e-mcp New Claude MCP prompt connector workflow",
                ]
            )
        )

        import_btn = dlg.locator("button").filter(has_text=re.compile(r"Auto-Sort|Import", re.I)).first
        import_btn.click()
        page.wait_for_timeout(250)

        summary_text = dlg.inner_text()
        if re.search(r"0\s+to\s+Kitchen|0\s+to\s+Data\s+Center", summary_text, re.I):
            raise AssertionError(f"Bulk Share Router reported broken zero counts: {summary_text!r}")
        if not (
            re.search(r"2\s+to\s+Kitchen", summary_text, re.I)
            and re.search(r"1\s+to\s+Data\s+Center", summary_text, re.I)
        ):
            raise AssertionError(
                f"Bulk Share Router summary did not report '2 to Kitchen' and '1 to Data Center': {summary_text!r}"
            )

        page.keyboard.press("Escape")
        page.wait_for_timeout(200)

        # Verify Kitchen Recipe Vault persisted both food items (no substring AI_KEYWORDS false positive!)
        ksheet = open_building(page, "kitchen")
        click_tab(ksheet, r"Recipe")
        ktext = ksheet.inner_text()
        if "thai marinade" not in ktext.lower() or "apple oatmeal" not in ktext.lower():
            raise AssertionError(
                f"Kitchen Recipe Vault missing routed Thai marinade or Apple oatmeal recipe: {ktext[:400]!r}"
            )
        close_building(page)

        # Verify Data Center persisted the AI prompt reel
        dsheet = open_building(page, "datacenter")
        dtext = dsheet.inner_text()
        if "claude mcp" not in dtext.lower() and "mcp prompt" not in dtext.lower():
            raise AssertionError(f"Data Center Vault missing routed Claude MCP reel: {dtext[:400]!r}")

        guard.assert_clean("bulk-share-router")
        return "Bulk router reported '2 to Kitchen, 1 to Data Center' and persisted all 3 items accurately"
    finally:
        close_isolated_page(ctx, page)


def test_t3_3_townhall_promises_habits_score_and_reload(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, DESKTOP_VIEWPORT, timeout_ms)
    try:
        initial_score = extract_phoenix_score(page)
        sheet = open_building(page, "townhall")

        promise_title = "E2E Phoenix comeback promise"
        prom_input = ensure_form_open(
            sheet,
            sheet.locator('input[placeholder*="promise" i], input[placeholder*="voice" i], input[placeholder*="Maghrib" i], form input[type="text"], form input:not([type])'),
            r"add\s+promise|new\s+promise|make\s+a\s+promise",
        )
        prom_input.fill(promise_title)
        add_btn = sheet.locator('form button[type="submit"]').first
        add_btn.click()
        page.wait_for_timeout(200)

        # Mark the new promise kept
        row = sheet.locator(".list-item, .hairline-row").filter(has_text=promise_title).first
        row.wait_for(state="visible")
        row.locator('button[aria-label*="kept" i], .check-hit, button.check-circle').first.click()
        page.wait_for_timeout(150)

        # Also toggle a habit on Habits tab
        click_tab(sheet, r"Habits")
        habit_check = sheet.locator('button[aria-label*="Toggle" i], .check-hit, button.check-circle').first
        habit_check.click()
        page.wait_for_timeout(200)

        after_score = extract_phoenix_score(page)
        if after_score <= initial_score:
            raise AssertionError(
                f"Phoenix score did not increase after keeping promise & toggling habit "
                f"(before={initial_score}%, after={after_score}%)"
            )

        # Reload and confirm full persistence
        page.reload(wait_until="domcontentloaded")
        wait_for_app_ready(page)

        reloaded_score = extract_phoenix_score(page)
        if reloaded_score < after_score:
            raise AssertionError(f"Phoenix score did not persist across reload ({after_score}% -> {reloaded_score}%)")

        sheet2 = open_building(page, "townhall")
        row2 = sheet2.locator(".list-item, .hairline-row").filter(has_text=promise_title).first
        row2.wait_for(state="visible")
        st = read_phoenix_state(page)
        kept_match = [p for p in st.get("promises", []) if p.get("text") == promise_title and p.get("status") == "kept"]
        if not kept_match:
            raise AssertionError("Added promise was not persisted with status='kept' after reload")

        guard.assert_clean("townhall-score-persist")
        return f"Phoenix score {initial_score}% -> {after_score}% (reloaded {reloaded_score}%); promise & habit persisted"
    finally:
        close_isolated_page(ctx, page)


def test_t3_4_settings_export_reimport_preserves_gemini_key(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, DESKTOP_VIEWPORT, timeout_ms)
    try:
        test_key = "AIzaSyPhoenixE2EPreserveKey9876"
        get_hud_button(page, "settings").click()
        dlg = page.locator('[role="dialog"]').first
        dlg.wait_for(state="visible")

        key_input = dlg.locator('input[type="password"], input[placeholder*="AIza" i]').first
        key_input.fill(test_key)
        page.wait_for_timeout(150)

        # Export JSON backup and inspect downloaded payload
        export_btn = dlg.locator("button").filter(has_text=re.compile(r"Export\s+JSON", re.I)).first
        with page.expect_download() as dl_info:
            export_btn.click()
        dl_path = dl_info.value.path()
        if not dl_path:
            raise AssertionError("Settings JSON export did not produce a download file")
        exported_bytes = Path(dl_path).read_bytes()
        exported_json = json.loads(exported_bytes.decode("utf-8"))
        if exported_json.get("settings", {}).get("geminiApiKey", "") != "":
            raise AssertionError("Exported backup leaked geminiApiKey instead of stripping it!")

        # Re-import that exact backup (which omits the API key)
        file_input = dlg.locator('input[type="file"]').first
        file_input.set_input_files(
            {
                "name": "phoenix-backup.json",
                "mimeType": "application/json",
                "buffer": exported_bytes,
            }
        )
        page.wait_for_timeout(300)

        if "restored" not in dlg.inner_text().lower():
            raise AssertionError(f"Expected restore confirmation message in Settings, got: {dlg.inner_text()!r}")

        live_val = key_input.input_value()
        if live_val != test_key:
            raise AssertionError(
                f"Re-importing backup with empty geminiApiKey wiped live key! Expected {test_key!r}, got {live_val!r}"
            )

        # Verify survival across reload
        page.reload(wait_until="domcontentloaded")
        wait_for_app_ready(page)
        get_hud_button(page, "settings").click()
        dlg2 = page.locator('[role="dialog"]').first
        dlg2.wait_for(state="visible")
        reloaded_val = dlg2.locator('input[type="password"], input[placeholder*="AIza" i]').first.input_value()
        if reloaded_val != test_key:
            raise AssertionError(f"Preserved Gemini key did not survive reload: got {reloaded_val!r}")

        guard.assert_clean("settings-backup-key")
        return "Export stripped key; re-import preserved live Gemini API key across reload"
    finally:
        close_isolated_page(ctx, page)


def test_t3_5_gym_steps_and_workout_logging_persists(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, DESKTOP_VIEWPORT, timeout_ms)
    try:
        sheet = open_building(page, "gym")

        # Update Casio steps to 9250
        step_input = sheet.locator('input[aria-label*="steps" i], input[type="number"]').first
        step_input.fill("9250")
        save_steps_btn = sheet.locator("button").filter(has_text=re.compile(r"^Save$", re.I)).first
        save_steps_btn.click()
        page.wait_for_timeout(150)

        if "9,250" not in sheet.inner_text():
            raise AssertionError(f"Updated Casio step count 9,250 not reflected in Gym panel")

        # Log a Push workout (handles collapsed disclosure if present)
        wo_input = ensure_form_open(
            sheet,
            sheet.locator('input[placeholder*="Workout name" i], input[placeholder*="Push Day" i]'),
            r"log\s+workout|new\s+workout|add\s+workout",
        )
        push_tpl = sheet.locator("button").filter(has_text=re.compile(r"^Push$", re.I))
        if push_tpl.count() > 0 and push_tpl.first.is_visible():
            push_tpl.first.click()
            page.wait_for_timeout(120)
        wo_title = "E2E Iron Push Session"
        wo_input.fill(wo_title)
        save_wo_btn = sheet.locator("button").filter(has_text=re.compile(r"Save\s+Workout", re.I)).first
        save_wo_btn.click()
        page.wait_for_timeout(200)

        if wo_title not in sheet.inner_text():
            raise AssertionError(f"Newly logged workout {wo_title!r} not visible in Gym panel")

        # Reload and verify persistence
        page.reload(wait_until="domcontentloaded")
        wait_for_app_ready(page)
        sheet2 = open_building(page, "gym")
        text2 = sheet2.inner_text()
        if "9,250" not in text2 or wo_title not in text2:
            raise AssertionError("Gym steps (9,250) or logged workout did not persist across reload")

        guard.assert_clean("gym-steps-workout")
        return "Casio steps (9,250) & logged workout persisted cleanly across reload"
    finally:
        close_isolated_page(ctx, page)


def test_t3_6_dojo_round_timer_start_pause_reset_cleanly(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, DESKTOP_VIEWPORT, timeout_ms)
    try:
        sheet = open_building(page, "dojo")

        def _read_round_and_secs() -> tuple[int, int]:
            txt = sheet.inner_text()
            rm = re.search(r"Round\s+(\d+)\s*/\s*(\d+)", txt, re.I)
            tm = re.search(r"\b(\d{2}):(\d{2})\b", txt)
            if not rm or not tm:
                raise AssertionError(f"Could not read Dojo round/timer from panel: {txt[:300]!r}")
            return int(rm.group(1)), int(tm.group(1)) * 60 + int(tm.group(2))

        r0, s0 = _read_round_and_secs()
        if r0 != 1 or s0 < 60:
            raise AssertionError(f"Unexpected initial Dojo state: Round {r0}, {s0}s")

        # Start timer
        start_btn = sheet.locator("button").filter(has_text=re.compile(r"Ring\s+Bell|Start", re.I)).first
        start_btn.click()
        page.wait_for_timeout(2250)

        r1, s1 = _read_round_and_secs()
        if r1 != 1:
            raise AssertionError(f"Dojo timer skipped round prematurely: expected Round 1, got Round {r1}")
        elapsed = s0 - s1
        if elapsed < 1 or elapsed > 4:
            raise AssertionError(f"Dojo timer elapsed {elapsed}s over 2.25s (expected 1..4s; s0={s0}, s1={s1})")

        # Pause timer
        pause_btn = sheet.locator("button").filter(has_text=re.compile(r"Pause", re.I)).first
        pause_btn.click()
        page.wait_for_timeout(150)
        _, s_paused = _read_round_and_secs()
        page.wait_for_timeout(1400)
        r_after_pause, s_after_pause = _read_round_and_secs()
        if s_after_pause != s_paused or r_after_pause != 1:
            raise AssertionError(
                f"Dojo timer kept ticking while paused: {s_paused}s -> {s_after_pause}s (Round {r_after_pause})"
            )

        # Reset timer
        reset_btn = sheet.locator('button[aria-label*="Reset" i]').first
        reset_btn.click()
        page.wait_for_timeout(150)
        r_reset, s_reset = _read_round_and_secs()
        if r_reset != 1 or s_reset != s0:
            raise AssertionError(
                f"Dojo timer reset did not restore Round 1 / {s0}s: got Round {r_reset} / {s_reset}s"
            )

        guard.assert_clean("dojo-round-timer")
        return f"Timer ticked cleanly ({s0}s -> {s1}s on Round 1), paused at {s_paused}s, reset to {s_reset}s"
    finally:
        close_isolated_page(ctx, page)


def test_t3_7_restaurant_outreach_human_readable_stage_cycle(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, DESKTOP_VIEWPORT, timeout_ms)
    try:
        sheet = open_building(page, "restaurant")
        click_tab(sheet, r"Outreach")

        outreach_text = sheet.inner_text()
        if re.search(r"\bto-contact\b", outreach_text, re.I):
            raise AssertionError("Raw slug 'to-contact' leaked into visible Restaurant Outreach UI!")

        stage_btn = sheet.locator(
            'button[title*="stage" i], button[aria-label*="stage" i], button[title*="advance" i]'
        )
        if stage_btn.count() == 0:
            stage_btn = sheet.locator("button").filter(
                has_text=re.compile(r"^(To Contact|Pitched|Booked|Posted)$", re.I)
            )
        if stage_btn.count() == 0:
            raise AssertionError("Could not locate outreach stage cycle button in Restaurant panel")

        btn = stage_btn.first
        labels: list[str] = [btn.inner_text().strip()]
        for _ in range(4):
            btn.click()
            page.wait_for_timeout(120)
            labels.append(btn.inner_text().strip())

        for lbl in labels:
            if "-" in lbl:
                raise AssertionError(f"Outreach stage label contains raw hyphenated slug: {lbl!r}")

        unique_cycle = {lbl.lower() for lbl in labels[:4]}
        if len(unique_cycle) != 4:
            raise AssertionError(f"Expected 4 distinct outreach stages in cycle, got: {labels}")
        if labels[4].lower() != labels[0].lower():
            raise AssertionError(f"Outreach stage cycle did not wrap cleanly back to {labels[0]!r}: {labels}")

        guard.assert_clean("restaurant-outreach")
        return f"Clean human-readable cycle: {' -> '.join(labels)}"
    finally:
        close_isolated_page(ctx, page)


# ---------------------------------------------------------------------------
# TIER 4 — Real-World End-User Journey Scenarios
# ---------------------------------------------------------------------------


def test_t4_1_mobile_daily_comeback_routine(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, MOBILE_VIEWPORT, timeout_ms)
    try:
        # 1. Verify 3D city & zero-overflow mobile dock
        assert_canvas_non_blank(page, "journey-mobile-city")
        dock_ok = page.evaluate(
            "() => { const d = document.querySelector('.bottom-dock'); return !!d && d.scrollWidth <= d.clientWidth; }"
        )
        if not dock_ok:
            raise AssertionError("Mobile journey: .bottom-dock has horizontal overflow")

        # 2. Masjid: verify midday Dhuhr, mark Fajr prayed, adjust Fajr +2m
        msheet = open_building(page, "masjid")
        dhuhr_text = find_prayer_row(msheet, "Dhuhr").inner_text()
        if not re.search(r"\b(11:\d{2}\s*AM|12:\d{2}\s*PM|1:\d{2}\s*PM)\b", dhuhr_text, re.I):
            raise AssertionError(f"Mobile journey: Erbil Dhuhr not midday: {dhuhr_text!r}")
        msheet.locator('button[aria-label*="Mark Fajr prayed" i], button[aria-label*="Fajr" i]').first.click()
        inc_fajr = msheet.locator('button[aria-label*="Increase Fajr" i]').first
        inc_fajr.click()
        inc_fajr.click()
        page.wait_for_timeout(120)
        close_building(page)

        # 3. Town Hall: add promise & mark kept
        tsheet = open_building(page, "townhall")
        journey_promise = "Mobile comeback Erbil brisket reel"
        p_in = ensure_form_open(
            tsheet,
            tsheet.locator('input[placeholder*="promise" i], input[placeholder*="voice" i], input[placeholder*="Maghrib" i], form input[type="text"], form input:not([type])'),
            r"add\s+promise|new\s+promise|make\s+a\s+promise",
        )
        p_in.fill(journey_promise)
        tsheet.locator('form button[type="submit"]').first.click()
        page.wait_for_timeout(150)
        prow = tsheet.locator(".list-item, .hairline-row").filter(has_text=journey_promise).first
        prow.locator('button[aria-label*="kept" i], .check-hit, button.check-circle').first.click()
        close_building(page)

        # 4. Iron Loft Gym: Casio steps -> 8500
        gsheet = open_building(page, "gym")
        gsheet.locator('input[aria-label*="steps" i], input[type="number"]').first.fill("8500")
        gsheet.locator("button").filter(has_text=re.compile(r"^Save$", re.I)).first.click()
        page.wait_for_timeout(120)
        close_building(page)

        # 5. The Kitchen: quick-add meal & +250ml water
        ksheet = open_building(page, "kitchen")
        staple = ksheet.locator("button").filter(has_text=re.compile(r"4 Whole Eggs", re.I)).first
        staple.click()
        water_btn = ksheet.locator("button").filter(has_text=re.compile(r"\+250\s*ml", re.I)).first
        water_btn.click()
        page.wait_for_timeout(120)
        close_building(page)

        # 6. Route a shared AI video link via Share Router
        get_hud_button(page, "route").click()
        dlg = page.locator('[role="dialog"]').first
        dlg.wait_for(state="visible")
        dlg.locator("input").first.fill("https://youtube.com/shorts/phoenix-mobile-mcp")
        dlg.locator("textarea").first.fill("New Antigravity MCP agent workflow skill")
        dlg.locator("button").filter(has_text=re.compile(r"Auto-Classify|Analyze", re.I)).first.click()
        save_route_btn = dlg.locator("button").filter(has_text=re.compile(r"Save\s+to", re.I)).first
        save_route_btn.wait_for(state="visible")
        save_route_btn.click()
        page.wait_for_timeout(250)

        # 7. Review Data Center vault (auto-opened or open via dock)
        if page.locator("aside.building-sheet.open").count() == 0:
            open_building(page, "datacenter")
        dc_sheet = page.locator("aside.building-sheet.open").first
        if "antigravity mcp" not in dc_sheet.inner_text().lower():
            close_building(page)
            dc_sheet = open_building(page, "datacenter")
            if "antigravity mcp" not in dc_sheet.inner_text().lower():
                raise AssertionError("Mobile journey: routed AI link not visible in Data Center vault")
        close_building(page)

        # 8. The Dojo: start round timer, pause, reset, log session
        dojo_sheet = open_building(page, "dojo")
        dojo_sheet.locator("button").filter(has_text=re.compile(r"Ring\s+Bell|Start", re.I)).first.click()
        page.wait_for_timeout(1500)
        dojo_sheet.locator("button").filter(has_text=re.compile(r"Pause", re.I)).first.click()
        dojo_sheet.locator('button[aria-label*="Reset" i]').first.click()
        style_in = ensure_form_open(
            dojo_sheet,
            dojo_sheet.locator('input[placeholder*="Boxing" i], input[placeholder*="Style" i]'),
            r"log\s+(training|dojo|session)|new\s+session",
        )
        style_in.fill("Mobile Shadowboxing")
        dojo_sheet.locator("button").filter(has_text=re.compile(r"Log\s+Dojo\s+Session|Save\s+Session", re.I)).first.click()
        page.wait_for_timeout(150)
        maybe_screenshot(page, screenshots_dir, "t4_mobile_journey_end.png")
        close_building(page)

        # 9. Full page reload & verify complete cross-building persistence
        page.reload(wait_until="domcontentloaded")
        wait_for_app_ready(page)

        st = read_phoenix_state(page)
        if st.get("prayerSettings", {}).get("offsets", {}).get("fajr") != 2:
            raise AssertionError("Mobile journey reload: Masjid Fajr +2m offset did not persist")
        if not any(p.get("text") == journey_promise and p.get("status") == "kept" for p in st.get("promises", [])):
            raise AssertionError("Mobile journey reload: Town Hall kept promise did not persist")
        if 8500 not in st.get("dailySteps", {}).values():
            raise AssertionError("Mobile journey reload: Gym 8,500 steps did not persist")
        if len(st.get("foodEntries", [])) < 1:
            raise AssertionError("Mobile journey reload: Kitchen meal entry did not persist")
        if not any("antigravity mcp" in (i.get("title", "") + " " + i.get("summary", "")).lower() for i in st.get("dataCenterItems", [])):
            raise AssertionError("Mobile journey reload: Data Center routed link did not persist")
        if not any(s.get("style") == "Mobile Shadowboxing" for s in st.get("dojoSessions", [])):
            raise AssertionError("Mobile journey reload: Dojo logged session did not persist")

        guard.assert_clean("t4-mobile-journey")
        return "Full 7-building mobile Daily Comeback Routine persisted cleanly across reload with 0 errors"
    finally:
        close_isolated_page(ctx, page)


def test_t4_2_desktop_owner_command_center_session(
    browser: Browser, base_url: str, timeout_ms: int, screenshots_dir: Optional[Path]
) -> str:
    ctx, page, guard = new_isolated_page(browser, base_url, DESKTOP_VIEWPORT, timeout_ms)
    try:
        # 1. Cycle skies
        sky_btn = get_hud_button(page, "sky")
        for _ in range(4):
            sky_btn.click()
            page.wait_for_timeout(280)
            assert_canvas_non_blank(page, "desktop-journey-sky")

        # 2. Open Ember Smoke & Flavor HQ -> add task & outreach contact
        rsheet = open_building(page, "restaurant")
        task_title = "Smoke 12h brisket batch & shoot Erbil hook"
        task_in = ensure_form_open(
            rsheet,
            rsheet.locator('input[placeholder*="brisket" i], input[placeholder*="task" i], form input[type="text"], form input:not([type])'),
            r"add\s+task|new\s+task|restaurant\s+task",
        )
        task_in.fill(task_title)
        rsheet.locator('form button[type="submit"]').first.click()
        page.wait_for_timeout(150)
        if task_title not in rsheet.inner_text():
            raise AssertionError("Desktop journey: newly added ESF task not rendered")

        click_tab(rsheet, r"Outreach")
        contact_in = ensure_form_open(
            rsheet,
            rsheet.locator('input[placeholder*="Erbil Foodies" i], input[placeholder*="Name" i]'),
            r"add.*contact|new\s+contact",
        )
        contact_in.fill("Erbil Smoke Critics")
        handle_in = rsheet.locator('input[placeholder*="handle" i]').first
        handle_in.fill("@erbilsmokecritics")
        rsheet.locator('form button[type="submit"]').first.click()
        page.wait_for_timeout(150)

        outreach_txt = rsheet.inner_text()
        if "Erbil Smoke Critics" not in outreach_txt:
            raise AssertionError("Desktop journey: newly added ESF outreach contact not rendered")
        if re.search(r"\bto-contact\b", outreach_txt, re.I):
            raise AssertionError("Desktop journey: raw slug 'to-contact' leaked in ESF Outreach")

        maybe_screenshot(page, screenshots_dir, "t4_desktop_esf_drawer.png")

        # 3. With ESF drawer STILL OPEN, verify HUD actions remain unoccluded and click Phoenix AI
        sbox = rsheet.bounding_box()
        for kind in ("route", "ai", "settings"):
            bbox = get_hud_button(page, kind).bounding_box()
            if not sbox or not bbox or boxes_overlap(sbox, bbox):
                raise AssertionError(f"Desktop journey: ESF drawer occluded HUD button '{kind}'")

        get_hud_button(page, "ai").click()
        ai_dlg = page.locator('[role="dialog"]').first
        ai_dlg.wait_for(state="visible")
        if "Phoenix AI" not in ai_dlg.inner_text():
            raise AssertionError("Desktop journey: Phoenix AI modal did not open cleanly")
        maybe_screenshot(page, screenshots_dir, "t4_desktop_ai_modal.png")
        page.keyboard.press("Escape")
        page.wait_for_timeout(180)

        # 4. Click Settings directly from HUD and dismiss via backdrop click
        get_hud_button(page, "settings").click()
        set_dlg = page.locator('[role="dialog"]').first
        set_dlg.wait_for(state="visible")
        dismiss_modal_by_backdrop(page)
        if page.locator('[role="dialog"]').count() != 0:
            raise AssertionError("Desktop journey: Settings modal did not dismiss on backdrop click")

        # 5. Reload & verify ESF persistence
        page.reload(wait_until="domcontentloaded")
        wait_for_app_ready(page)
        rsheet2 = open_building(page, "restaurant")
        if task_title not in rsheet2.inner_text():
            raise AssertionError("Desktop journey reload: ESF task did not persist")
        click_tab(rsheet2, r"Outreach")
        if "Erbil Smoke Critics" not in rsheet2.inner_text():
            raise AssertionError("Desktop journey reload: ESF outreach contact did not persist")

        guard.assert_clean("t4-desktop-journey")
        return "Sky cycle, ESF HQ task + outreach, unoccluded HUD -> Phoenix AI & Settings, and reload persistence all clean"
    finally:
        close_isolated_page(ctx, page)


# ---------------------------------------------------------------------------
# Test Registry, Runner & Structured Tier 1-4 Report Table
# ---------------------------------------------------------------------------

TestFn = Callable[[Browser, str, int, Optional[Path]], str]


@dataclass
class TestCaseSpec:
    tier: int
    test_id: str
    description: str
    fn: TestFn


@dataclass
class TestResult:
    tier: int
    test_id: str
    description: str
    passed: bool
    duration_ms: int
    detail: str


ALL_TESTS: list[TestCaseSpec] = [
    # Tier 1
    TestCaseSpec(1, "T1.1", "WebGL 3D canvas non-blank (390x844 & 1280x800), 0 errors/Three.js warnings", test_t1_1_webgl_canvas_mobile_and_desktop),
    TestCaseSpec(1, "T1.2", "All 7 buildings open and render core controls", test_t1_2_all_7_buildings_open_and_render),
    TestCaseSpec(1, "T1.3", "All 10 exact user-selected skills present in Town Hall", test_t1_3_all_10_user_selected_skills_present),
    TestCaseSpec(1, "T1.4", "All 4 sky atmosphere modes (auto/day/dusk/night) cycle cleanly", test_t1_4_all_4_sky_modes_cycle_cleanly),
    TestCaseSpec(1, "T1.5", "All 3 global modals open & dismiss (Close, Escape, Backdrop)", test_t1_5_all_3_global_modals_open_and_dismiss),
    # Tier 2
    TestCaseSpec(2, "T2.1", "Mobile 390x844 .bottom-dock 0px overflow & all 7 buttons inside viewport", test_t2_1_mobile_dock_zero_overflow_all_7_visible),
    TestCaseSpec(2, "T2.2", "Slim .top-hud (<=68px) & 0px page overflow on mobile & desktop", test_t2_2_slim_top_hud_and_zero_page_overflow),
    TestCaseSpec(2, "T2.3", "Visible .building-marker clamped inside viewport & hidden under sheet/modal", test_t2_3_building_markers_clamped_and_hidden_on_overlay),
    TestCaseSpec(2, "T2.4", "Desktop 1280x800 drawer never occludes Top-Right HUD buttons", test_t2_4_desktop_drawer_does_not_occlude_top_hud_actions),
    TestCaseSpec(2, "T2.5", "A11y: viewport zoom, WAI-ARIA tablist/tab/aria-selected, mobile touch targets", test_t2_5_accessibility_viewport_tablist_and_touch_targets),
    TestCaseSpec(2, "T2.6", "Masjid Erbil midday Dhuhr & live +1m/-1m/Reset offset boundary checks", test_t2_6_masjid_erbil_prayer_times_and_offsets_boundary),
    # Tier 3
    TestCaseSpec(3, "T3.1", "Kitchen double staple log creates 2 distinct IDs; single delete removes 1", test_t3_1_kitchen_staple_double_log_and_single_delete),
    TestCaseSpec(3, "T3.2", "Bulk Share Router mixed food + AI reels counts & persistence", test_t3_2_bulk_share_router_mixed_food_and_ai_reels),
    TestCaseSpec(3, "T3.3", "Town Hall promises + habits increase Phoenix score & persist on reload", test_t3_3_townhall_promises_habits_score_and_reload),
    TestCaseSpec(3, "T3.4", "Settings JSON export/re-import preserves live Gemini API key", test_t3_4_settings_export_reimport_preserves_gemini_key),
    TestCaseSpec(3, "T3.5", "Gym Casio steps + workout logging persists across reload", test_t3_5_gym_steps_and_workout_logging_persists),
    TestCaseSpec(3, "T3.6", "Dojo round timer starts, pauses & resets cleanly without skipping rounds", test_t3_6_dojo_round_timer_start_pause_reset_cleanly),
    TestCaseSpec(3, "T3.7", "Restaurant outreach stage cycles cleanly with human-readable labels", test_t3_7_restaurant_outreach_human_readable_stage_cycle),
    # Tier 4
    TestCaseSpec(4, "T4.1", "Mobile 390x844 Daily Comeback Routine end-to-end journey & reload", test_t4_1_mobile_daily_comeback_routine),
    TestCaseSpec(4, "T4.2", "Desktop 1280x800 Owner Command Center session & reload", test_t4_2_desktop_owner_command_center_session),
]


def print_summary_table(results: list[TestResult]) -> None:
    print("\n" + "=" * 106, flush=True)
    print("PROJECT PHOENIX — 4-TIER E2E VERIFICATION SUMMARY", flush=True)
    print("=" * 106, flush=True)
    print(f"{'TIER':<6} {'ID':<6} {'STATUS':<8} {'TIME':>7}  {'TEST & RESULT'}", flush=True)
    print("-" * 106, flush=True)
    for r in results:
        status = "PASS" if r.passed else "FAIL"
        line = f"T{r.tier:<5} {r.test_id:<6} {status:<8} {r.duration_ms:>5}ms  {r.description}"
        print(line, flush=True)
        if not r.passed:
            print(f"       {'':<6} {'':<8} {'':>7}  -> ERROR: {r.detail}", flush=True)
    print("-" * 106, flush=True)

    # Per-tier rollup
    tiers_present = sorted({r.tier for r in results})
    for t in tiers_present:
        t_res = [r for r in results if r.tier == t]
        t_pass = sum(1 for r in t_res if r.passed)
        print(f"  Tier {t}: {t_pass}/{len(t_res)} passed", flush=True)

    total_pass = sum(1 for r in results if r.passed)
    total = len(results)
    print("-" * 106, flush=True)
    print(f"  OVERALL: {total_pass}/{total} passed | {total - total_pass} failed", flush=True)
    print("=" * 106 + "\n", flush=True)


def parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Project Phoenix — 4-Tier Opaque-Box Playwright + Chromium WebGL E2E Test Suite"
    )
    parser.add_argument(
        "--tier",
        choices=["1", "2", "3", "4", "all"],
        default="all",
        help="Run a specific tier (1, 2, 3, 4) or all tiers (default: all).",
    )
    parser.add_argument(
        "--screenshots-dir",
        type=Path,
        default=None,
        help="Optional directory to save PNG screenshots of key mobile & desktop states.",
    )
    parser.add_argument(
        "--dist-dir",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "dist",
        help="Path to the built dist/ folder (default: <repo>/dist).",
    )
    parser.add_argument(
        "--timeout-ms",
        type=int,
        default=25000,
        help="Default Playwright locator/action timeout in milliseconds (default: 25000).",
    )
    return parser.parse_args(argv)


def main(argv: Optional[list[str]] = None) -> int:
    args = parse_args(argv)
    selected_tests = (
        ALL_TESTS if args.tier == "all" else [t for t in ALL_TESTS if str(t.tier) == args.tier]
    )

    print(
        f"[verify-e2e] Serving {args.dist_dir} | tier={args.tier} ({len(selected_tests)} tests) "
        f"| screenshots={args.screenshots_dir or 'disabled'}",
        flush=True,
    )

    results: list[TestResult] = []
    try:
        with StaticDistServer(args.dist_dir) as base_url:
            print(f"[verify-e2e] Ephemeral server listening at {base_url}", flush=True)
            with sync_playwright() as pw:
                tiers_to_run = sorted({t.tier for t in selected_tests})
                for tier_num in tiers_to_run:
                    tier_specs = [t for t in selected_tests if t.tier == tier_num]
                    for spec in tier_specs:
                        browser = pw.chromium.launch(
                            executable_path=CHROME_EXECUTABLE,
                            headless=True,
                            args=WEBGL_LAUNCH_ARGS,
                        )
                        t0 = time.monotonic()
                        try:
                            detail = spec.fn(browser, base_url, args.timeout_ms, args.screenshots_dir)
                            dur_ms = int((time.monotonic() - t0) * 1000)
                            results.append(
                                TestResult(spec.tier, spec.test_id, spec.description, True, dur_ms, detail)
                            )
                            print(f"  [PASS] {spec.test_id} ({dur_ms}ms) — {detail}", flush=True)
                        except Exception as exc:
                            dur_ms = int((time.monotonic() - t0) * 1000)
                            msg = str(exc).strip() or exc.__class__.__name__
                            if not isinstance(exc, AssertionError):
                                tb_tail = traceback.format_exc().strip().splitlines()[-1]
                                msg = f"{exc.__class__.__name__}: {msg} ({tb_tail})"
                            results.append(
                                TestResult(spec.tier, spec.test_id, spec.description, False, dur_ms, msg)
                            )
                            print(f"  [FAIL] {spec.test_id} ({dur_ms}ms) — {msg}", flush=True)
                        finally:
                            browser.close()
    except FileNotFoundError as exc:
        print(f"[verify-e2e] FATAL: {exc}", file=sys.stderr, flush=True)
        return 1

    print_summary_table(results)
    failed = sum(1 for r in results if not r.passed)
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
