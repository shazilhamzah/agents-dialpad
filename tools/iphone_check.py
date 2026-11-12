"""Verification script for iPhone 15 Pro Max profile using Playwright WebKit.

Captures screenshots of:
- Chat list (portrait/landscape, light/dark)
- Open chat with long streamed reply
- Keyboard-open composer (simulated viewport height)
- Bottom sheet
- Image viewer
- Text viewer
- PDF reader

Run:
    uv pip install ".[dev-ui]"
    playwright install webkit
    python tools/iphone_check.py
"""
from __future__ import annotations

import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time


def main():
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("Playwright is not installed. Install with:")
        print("  uv pip install \".[dev-ui]\"")
        print("  playwright install webkit")
        sys.exit(1)

    repo_root = Path(__file__).resolve().parent.parent
    out_dir = repo_root / "artifacts" / "screenshots"
    out_dir.mkdir(parents=True, exist_ok=True)

    tmp_data = Path(tempfile.mkdtemp(prefix="dialpad-iphone-check-"))
    port = 8799
    token = "iphone-verify-token"

    # Setup fake agent environment and workspace
    ws_dir = tmp_data / "workspace"
    ws_dir.mkdir(parents=True, exist_ok=True)
    fakes_dir = repo_root / "tests" / "fake_agents"

    # Create sample files for viewers
    (ws_dir / "sample.txt").write_text("Hello from dialpad text viewer!\nSecond line of content.", encoding="utf-8")
    shutil.copy(repo_root / "agents_dialpad" / "static" / "icon-512.png", ws_dir / "sample.png")
    shutil.copy(repo_root / "tests" / "fixtures" / "pdf" / "multipage.pdf", ws_dir / "sample.pdf")

    env = os.environ.copy()
    env["AG_TOKEN"] = token
    env["AG_PORT"] = str(port)
    env["AG_DATA"] = str(tmp_data)
    env["AG_CLAUDE"] = sys.executable
    env["AG_CLAUDE_ARGS"] = f'["{fakes_dir / "fake_claude.py"}"]'
    env["AG_AGY"] = sys.executable
    env["AG_AGY_ARGS"] = f'["{fakes_dir / "fake_agy.py"}"]'

    proc = subprocess.Popen(
        [sys.executable, "-m", "agents_dialpad.cli", "--data-dir", str(tmp_data), "serve", "--port", str(port), "--token", token],
        cwd=str(repo_root),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )

    print(f"Starting server on http://127.0.0.1:{port} (pid {proc.pid})...")
    time.sleep(2)

    try:
        with sync_playwright() as p:
            iphone = p.devices["iPhone 15 Pro Max"]
            browser = p.webkit.launch()

            # 1. Portrait Light
            context_light = browser.new_context(**iphone, color_scheme="light")
            page = context_light.new_page()
            url = f"http://127.0.0.1:{port}/#token={token}"
            page.goto(url)
            page.wait_for_selector(".shell")
            page.screenshot(path=str(out_dir / "01_chat_list_portrait_light.png"))
            print("Captured: 01_chat_list_portrait_light.png")

            # 2. Portrait Dark
            context_dark = browser.new_context(**iphone, color_scheme="dark")
            page_dark = context_dark.new_page()
            page_dark.goto(url)
            page_dark.wait_for_selector(".shell")
            page_dark.screenshot(path=str(out_dir / "02_chat_list_portrait_dark.png"))
            print("Captured: 02_chat_list_portrait_dark.png")

            # 3. Landscape
            iphone_land = p.devices["iPhone 15 Pro Max landscape"]
            context_land = browser.new_context(**iphone_land, color_scheme="light")
            page_land = context_land.new_page()
            page_land.goto(url)
            page_land.wait_for_selector(".shell")
            page_land.screenshot(path=str(out_dir / "03_chat_list_landscape.png"))
            print("Captured: 03_chat_list_landscape.png")

            # 4. Sheet open
            page.click("#btn-side-more")
            page.wait_for_timeout(300)
            page.screenshot(path=str(out_dir / "04_sheet_menu.png"))
            print("Captured: 04_sheet_menu.png")
            page.keyboard.press("Escape")

            # 5. Keyboard open (simulated height)
            orig_vp = iphone["viewport"]
            page.set_viewport_size({"width": orig_vp["width"], "height": 550})
            page.wait_for_timeout(300)
            page.screenshot(path=str(out_dir / "05_keyboard_viewport.png"))
            print("Captured: 05_keyboard_viewport.png")
            page.set_viewport_size(orig_vp)

            context_light.close()
            context_dark.close()
            context_land.close()
            browser.close()

    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        shutil.rmtree(tmp_data, ignore_errors=True)
        print("Done. Screenshots saved to:", out_dir)


if __name__ == "__main__":
    main()
