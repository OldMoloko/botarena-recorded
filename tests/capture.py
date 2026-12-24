"""Capture and verify BotArena pages with the locally installed Playwright Chromium."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "screenshots"
MAX_BYTES = 256 * 1024
PAGES = (
    ("arena", "The Arena", ".arena-main", None),
    ("replay", "Replay lab", ".round-row", 30),
    ("league", "Leaderboard", ".fixture", 10),
    ("compare", "Version comparison", ".compare-table tbody tr", 18),
)


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, _format, *_args):
        pass


def verify_page(page, tab, title, selector, expected_count):
    page.locator(f'button[data-tab="{tab}"]').click()
    page.get_by_role("heading", name=title, exact=True).wait_for()
    page.locator(selector).first.wait_for()
    if expected_count is not None:
        actual = page.locator(selector).count()
        if actual != expected_count:
            raise AssertionError(
                f"{tab}: expected {expected_count} {selector} elements, found {actual}"
            )


def save_screenshot(page, name):
    target = OUTPUT / f"{name}.jpg"
    for quality in range(85, 19, -5):
        page.screenshot(
            path=str(target),
            type="jpeg",
            quality=quality,
            animations="disabled",
            timeout=15000,
        )
        size = target.stat().st_size
        if size <= MAX_BYTES:
            print(f"{target.relative_to(ROOT)}: 1280x720, {size:,} bytes, quality {quality}")
            return
    target.unlink(missing_ok=True)
    raise AssertionError(f"{name}: screenshot exceeds {MAX_BYTES:,} bytes at JPEG quality 20")


def main():
    OUTPUT.mkdir(exist_ok=True)
    handler = partial(QuietHandler, directory=str(ROOT))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    server.daemon_threads = True
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        base_url = f"http://127.0.0.1:{server.server_port}"
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True, timeout=20000)
            page = browser.new_page(
                viewport={"width": 1280, "height": 720},
                device_scale_factor=1,
            )
            page.set_default_timeout(10000)
            page_errors = []
            remote_requests = []
            page.on("pageerror", lambda error: page_errors.append(str(error)))
            page.on(
                "request",
                lambda request: remote_requests.append(request.url)
                if urlparse(request.url).netloc != urlparse(base_url).netloc
                else None,
            )
            response = page.goto(
                f"{base_url}/game/",
                wait_until="networkidle",
                timeout=15000,
            )
            if response is None or not response.ok:
                raise AssertionError(f"Game page failed to load: {response}")
            page.locator(".arena-main").wait_for()
            page.wait_for_function(
                "() => document.documentElement.scrollWidth === 1280"
            )
            for index, (tab, title, selector, count) in enumerate(PAGES, start=1):
                verify_page(page, tab, title, selector, count)
                save_screenshot(page, f"{index:02d}-{tab}")
            if page_errors:
                raise AssertionError("Browser JavaScript errors: " + "; ".join(page_errors))
            if remote_requests:
                raise AssertionError("Unexpected non-local requests: " + "; ".join(remote_requests))
            print("All four pages verified; no browser errors or remote requests.")
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=3)


if __name__ == "__main__":
    main()
