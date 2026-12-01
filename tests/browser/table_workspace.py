"""Rendered Chromium checks of the real built client with synthetic API responses.

No production host, identity, database or game is accessed. Install requirements.txt
and a Playwright Chromium, or set MARS_BROWSER_EXECUTABLE to an installed Chromium.
"""
import copy
import json
import os
from pathlib import Path
import queue
import shutil
import subprocess
import threading
import unittest
import urllib.request
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = Path(os.environ.get("MARS_BROWSER_OUTPUT", ROOT / "outputs/browser-workspace"))


class WorkspaceBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        OUTPUT.mkdir(parents=True, exist_ok=True)
        cls.server_log = (OUTPUT / "server.log").open("w")
        cls.server = subprocess.Popen(["node", "tests/browser/serve.mjs"], cwd=ROOT,
                                      stdout=subprocess.PIPE, stderr=cls.server_log, text=True)
        cls.addClassCleanup(cls.stop_server)
        ready = queue.Queue()
        threading.Thread(target=lambda: ready.put(cls.server.stdout.readline()), daemon=True).start()
        cls.base = json.loads(ready.get(timeout=20))["url"]
        with urllib.request.urlopen(cls.base + "/__fixtures", timeout=10) as response:
            cls.fixtures = json.load(response)
        cls.playwright = sync_playwright().start()
        cls.addClassCleanup(cls.playwright.stop)
        executable = os.environ.get("MARS_BROWSER_EXECUTABLE") or shutil.which("chromium")
        cls.browser = cls.playwright.chromium.launch(headless=True, executable_path=executable)
        cls.addClassCleanup(cls.browser.close)
        print("Rendered browser:", cls.browser.version, flush=True)

    @classmethod
    def stop_server(cls):
        cls.server.terminate()
        try:
            cls.server.wait(timeout=10)
        except subprocess.TimeoutExpired:
            cls.server.kill()
            cls.server.wait(timeout=5)
        cls.server.stdout.close()
        cls.server_log.close()

    def open_fixture(self, name="placement", width=1366, height=768):
        self.current = copy.deepcopy(self.fixtures["rooms"][name])
        self.commands, self.errors, self.unexpected = [], [], []
        self.context = self.browser.new_context(viewport={"width": width, "height": height})
        self.addCleanup(self.context.close)
        self.page = self.context.new_page()
        self.page.set_default_timeout(6000)
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.page.route("**/*", self.route)
        self.page.goto(self.base + "/#/table/" + self.current["id"])
        self.page.locator(".table-surface").wait_for()
        expect(self.page.locator(".sync-state")).to_have_text("Saved and connected")
        return self.page

    def route(self, route):
        request = route.request
        url = urlparse(request.url)
        if url.netloc != urlparse(self.base).netloc:
            self.unexpected.append(request.url)
            route.abort()
            return
        if not url.path.startswith("/api/"):
            route.continue_()
            return
        if url.path == "/api/me":
            data = {"id": "browser-test-owner", "email": "test-owner@example.com"}
        elif url.path == "/api/catalog":
            data = self.fixtures["catalog"]
        elif url.path == "/api/rooms/" + self.current["id"]:
            if request.method == "POST":
                # Capture transport shape only; this is not a rules/acceptance test.
                self.commands.append(request.post_data_json)
                self.current["revision"] += 1
                self.current["table"]["revision"] = self.current["revision"]
                self.current["table"]["decision"] = None
            if url.query == "revision=" + str(self.current["revision"]):
                route.fulfill(status=204)
                return
            data = {"room": self.current}
        else:
            self.unexpected.append(request.url)
            route.abort()
            return
        route.fulfill(status=200, json=data)

    def screenshot(self, name):
        self.page.screenshot(path=str(OUTPUT / (name + ".png")), full_page=True)

    def assert_clean(self):
        self.assertEqual(self.errors, [])
        self.assertEqual(self.unexpected, [])

    def assert_page_fits(self):
        widths = self.page.evaluate("[innerWidth,document.documentElement.scrollWidth]")
        self.assertLessEqual(widths[1], widths[0], "The page must not require horizontal scrolling")

    def assert_reachable(self, locator):
        locator.scroll_into_view_if_needed()
        expect(locator).to_be_visible()
        self.assertTrue(locator.evaluate("""e => {
            const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
            const hit=document.elementFromPoint(x,y);return !!hit&&(e===hit||e.contains(hit));
        }"""), "The control must be inside the viewport and free of clipping/overlays")

    def edit_payment(self):
        self.page.locator('[data-validation-field="payment.steel"]').fill("2")
        self.page.locator('[data-validation-field="spaceId"]').select_option(self.fixtures["spaceId"])

    def assert_payment(self):
        expect(self.page.locator('[data-validation-field="payment.steel"]')).to_have_value("2")
        expect(self.page.locator('[data-validation-field="payment.megacredits"]')).to_have_value("13")
        expect(self.page.locator('[data-validation-field="spaceId"]')).to_have_value(self.fixtures["spaceId"])
        self.assertEqual(self.commands, [])

    def test_phone_economy_and_title_fit(self):
        for width, height in [(320, 720), (390, 844), (760, 1024)]:
            with self.subTest(viewport=(width, height)):
                page = self.open_fixture(width=width, height=height)
                self.screenshot(f"placement-{width}x{height}")
                self.assert_page_fits()
                title = page.locator(".table-heading h1")
                self.assertTrue(title.evaluate("e=>e.scrollWidth<=e.clientWidth"), "The short table name must remain readable beside its controls")
                labels = page.locator(".own-ledger .resource").evaluate_all("""cells => cells.map(cell=>{
                    const parent=cell.getBoundingClientRect();
                    const text=[...cell.children].map(e=>{const r=document.createRange();r.selectNodeContents(e);return [...r.getClientRects()].map(b=>({left:b.left,right:b.right}));}).flat();
                    return {height:parent.height,inside:text.every(r=>r.left>=parent.left-1&&r.right<=parent.right+1)};
                })""")
                self.assertEqual(len(labels), 6)
                self.assertTrue(all(label["inside"] and label["height"] >= 44 for label in labels), labels)
                self.edit_payment()
                self.assert_reachable(page.locator(".confirm"))
                self.assert_payment()
                self.assert_clean()
                self.context.close()

    def test_desktop_fit_and_short_panel_scroll(self):
        for width, height in [(1440, 900), (1366, 768)]:
            with self.subTest(viewport=(width, height)):
                page = self.open_fixture(width=width, height=height)
                self.edit_payment()
                self.assert_page_fits()
                self.assertLessEqual(page.evaluate("document.documentElement.scrollHeight"), height)
                self.assert_reachable(page.locator(".confirm"))
                self.screenshot(f"placement-{width}x{height}")
                page.locator('[data-panel="action"] .panel-position').select_option("hand")
                self.assert_reachable(page.locator(".confirm"))
                self.assert_payment()
                page.locator('[data-panel="action"] .panel-position').select_option("players")
                self.assert_reachable(page.locator(".confirm"))
                self.assert_payment()
                self.assert_clean()
                self.context.close()

    def test_native_resize_drag_and_keyboard_keep_draft(self):
        page = self.open_fixture()
        self.edit_payment()
        left = page.locator('.divider-left')
        start = left.bounding_box()
        before = page.locator('[data-panel="players"]').bounding_box()["width"]
        page.mouse.move(start["x"] + start["width"] / 2, start["y"] + start["height"] / 2)
        page.mouse.down()
        page.mouse.move(start["x"] + start["width"] / 2 + 60, start["y"] + start["height"] / 2, steps=8)
        page.mouse.up()
        after = page.locator('[data-panel="players"]').bounding_box()["width"]
        self.assertAlmostEqual(after - before, 60, delta=1)
        left.focus()
        left.press("ArrowRight")
        self.assertAlmostEqual(page.locator('[data-panel="players"]').bounding_box()["width"] - after, 16, delta=1)
        self.assert_payment()
        page.locator('[data-panel="hand"] .panel-grip').drag_to(page.locator('[data-panel="board"] .panel-layout-header'))
        expect(page.locator('[data-panel="hand"]')).to_have_attribute("data-slot", "board")
        position = page.locator('[data-panel="action"] .panel-position')
        position.select_option("players")
        expect(position).to_be_focused()
        self.assertEqual(page.locator('.workspace-panel').evaluate_all("es=>es.map(e=>e.dataset.panel)"), ["action", "hand", "players", "board"])
        self.assert_payment()
        page.set_viewport_size({"width": 390, "height": 844})
        self.assert_page_fits()
        self.assert_payment()
        page.locator('.mobile-table-nav').get_by_role('button', name='Hand (1)', exact=True).click()
        expect(page.locator('.hand-dock input[type="search"]')).to_be_focused()
        page.locator('.mobile-choice-bar').get_by_role('button', name='Review choice').click()
        expect(page.locator('.decision-title h2')).to_be_focused()
        self.assert_reachable(page.locator('.confirm'))
        self.assert_payment()
        saved = page.evaluate("JSON.parse(localStorage.getItem('mars-table-layout:v1'))")
        self.assertEqual(sorted(saved), ['bottom', 'left', 'order', 'right'])
        page.reload()
        page.locator('.table-surface').wait_for()
        self.assertEqual(page.evaluate("JSON.parse(localStorage.getItem('mars-table-layout:v1'))"), saved)
        expect(page.locator('[data-validation-field="payment.steel"]')).to_have_value('0')
        self.assert_clean()

    def test_phone_panel_rules_and_explicit_confirmation(self):
        page = self.open_fixture(width=320, height=720)
        self.edit_payment()
        page.get_by_role('button', name='Explain selected space', exact=True).click()
        expect(page.locator('.reference-panel')).to_be_visible()
        page.get_by_role('button', name='Close rules reference', exact=True).click()
        expect(page.get_by_role('button', name='Explain selected space', exact=True)).to_be_focused()
        nav = page.locator('.mobile-table-nav')
        for name, panel in [('Players', 'players'), ('Mars', 'board'), ('Hand (1)', 'hand')]:
            nav.get_by_role('button', name=name, exact=True).click()
            expect(page.locator(f'[data-panel="{panel}"]')).to_be_visible()
            self.assert_page_fits()
        page.locator('.mobile-choice-bar').get_by_role('button', name='Review choice').click()
        self.assert_payment()
        page.locator('.confirm').click()
        expect(page.locator('.sync-state')).to_have_text('Saved and connected')
        self.assertEqual(len(self.commands), 1)
        command = self.commands[0]
        self.assertEqual(command['expectedRevision'], 1)
        self.assertEqual(command['type'], 'decision')
        self.assertEqual(command['response']['responses'][0]['payment']['steel'], 2)
        self.assertEqual(command['response']['responses'][0]['payment']['megacredits'], 13)
        self.assertEqual(command['response']['responses'][1], {'type': 'space', 'spaceId': self.fixtures['spaceId']})
        self.assert_clean()

    def test_setup_long_names_solo_and_reflow(self):
        for name, width, height in [('setup', 1366, 768), ('setup', 390, 844), ('late', 320, 720), ('solo', 390, 844), ('placement', 683, 384)]:
            with self.subTest(fixture=name, viewport=(width, height)):
                page = self.open_fixture(name, width, height)
                self.screenshot(f'{name}-{width}x{height}')
                self.assert_page_fits()
                self.assert_reachable(page.locator('.confirm'))
                self.assert_clean()
                self.context.close()


if __name__ == '__main__':
    unittest.main(verbosity=2)
