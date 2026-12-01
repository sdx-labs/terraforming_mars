"""Rendered Chromium checks of the real built client with synthetic API responses.

No production host, identity, database or game is accessed. Install requirements.txt
and a Playwright Chromium, or set MARS_BROWSER_EXECUTABLE to an installed Chromium.
"""
import copy
import json
import os
from pathlib import Path
import queue
import re
import shutil
import subprocess
import threading
import unittest
import urllib.request
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright, expect
from contrast import BOARD_COLORS, contrast_ratio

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

    def open_fixture(self, name="placement", width=1366, height=768, init_script=None):
        self.current = copy.deepcopy(self.fixtures["rooms"][name])
        self.commands, self.errors, self.unexpected = [], [], []
        self.context = self.browser.new_context(viewport={"width": width, "height": height})
        self.addCleanup(self.context.close)
        if init_script:self.context.add_init_script(path=str(init_script))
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

    def native_sound(self, number):
        self.page.wait_for_function('(n)=>window.__marsAudioProbe.voices.length===n&&window.__marsAudioProbe.voices[n-1].ended',arg=number)
        report=self.page.evaluate('window.__marsAudioProbe.report()')
        voice=report['voices'][number-1];context=report['contexts'][voice['context']]
        self.assertTrue(voice['native'] and voice['gain']['native'] and context['native'])
        self.assertTrue(context['createdWithUserActivation'],'The native context must be created during a real user gesture')
        self.assertTrue(voice['gain']['destination'])
        self.assertEqual(len(voice['starts']),1)
        self.assertAlmostEqual(voice['stops'][0]-voice['starts'][0],0.3,places=5)
        self.assertGreaterEqual(voice['disconnects'],1);self.assertGreaterEqual(voice['gain']['disconnects'],1)
        samples=[sample for sample in voice['gain']['samples'] if sample['rms']>0.002]
        self.assertTrue(samples,'The real audio graph must produce nonzero PCM samples')
        self.assertGreater(max(sample['peak'] for sample in samples),0.02)
        self.assertLessEqual(max(sample['peak'] for sample in samples),0.061)
        for frequency in [523.25,659.25]:
            self.assertTrue(any(abs(sample['frequency']-frequency)<=context['sampleRate']/2048*1.5 for sample in samples),(frequency,samples))
        return report

    def apply_audio_room(self, update):
        next_room=copy.deepcopy(self.current);next_room['revision']+=1;next_room['table']['revision']=next_room['revision'];update(next_room)
        with self.page.expect_response(lambda response:response.url.startswith(self.base+'/api/rooms/'+next_room['id']) and response.status==200):
            self.current=next_room
        # Allow React effects and a complete real 300ms cue; never advance a fake clock.
        self.page.wait_for_timeout(400)

    def test_turn_sound_uses_native_audio_and_preserves_edited_moves(self):
        reports=[]
        for width,height in [(1366,768),(390,844)]:
            with self.subTest(viewport=(width,height)):
                page=self.open_fixture(width=width,height=height,init_script=ROOT/'tests/browser/native_audio.js')
                self.edit_payment();layout=page.evaluate("localStorage.getItem('mars-table-layout:v1')")
                page.locator('.display-controls summary').click();toggle=page.locator('.turn-sound input')
                expect(toggle).not_to_be_checked();self.assertEqual(page.evaluate('window.__marsAudioProbe.contexts.length'),0)
                toggle.check();expect(page.locator('.turn-sound-status')).to_contain_text('Sound is ready in this tab.')
                self.native_sound(1)
                page.get_by_role('button',name='Test sound',exact=True).click();self.native_sound(2)
                self.assert_payment();self.screenshot(f'native-sound-{width}x{height}')
                toggle.uncheck();page.wait_for_function("window.__marsAudioProbe.contexts[0].node.state==='closed'")
                self.assert_payment();toggle.check()
                expect(page.locator('.turn-sound-status')).to_contain_text('Sound is ready in this tab.')
                page.get_by_role('button',name='Reset display',exact=True).click()
                page.wait_for_function("window.__marsAudioProbe.contexts.every(c=>c.node.state==='closed')")
                expect(toggle).not_to_be_checked();self.assert_payment()
                self.assertIsNone(page.evaluate("localStorage.getItem('mars-table-display:v1')"))
                self.assertEqual(page.evaluate("localStorage.getItem('mars-table-layout:v1')"),layout)
                self.assertEqual(page.evaluate('window.__marsAudioProbe.voices.length'),3)
                reports.append({'viewport':[width,height],**page.evaluate('window.__marsAudioProbe.report()')})
                self.assert_clean();self.context.close()
        (OUTPUT/'native-audio-preferences.json').write_text(json.dumps(reports,indent=2))

    def test_turn_sound_announces_only_new_own_choices_with_native_audio(self):
        page=self.open_fixture('waiting',init_script=ROOT/'tests/browser/native_audio.js')
        page.locator('.display-controls summary').click();page.locator('.turn-sound input').check();self.native_sound(1)
        page.get_by_role('button',name='Done',exact=True).click()
        ready=copy.deepcopy(self.fixtures['rooms']['placement']['table']['decision'])
        self.apply_audio_room(lambda room:room['table'].update(decision=ready))
        self.native_sound(2)
        self.apply_audio_room(lambda room:room['table']['players'][1].update(hasRequiredDecision=True))
        self.assertEqual(page.evaluate('window.__marsAudioProbe.voices.length'),2,'A public update is silent')
        self.apply_audio_room(lambda room:room['table'].update(decisionSequence=1,decision={'type':'amount','title':'Choose a follow-up amount','min':0,'max':3}))
        self.assertEqual(page.evaluate('window.__marsAudioProbe.voices.length'),2,'An immediate follow-up is silent')
        self.apply_audio_room(lambda room:(room.update(status='paused'),room['table'].update(decision=None)))
        self.apply_audio_room(lambda room:(room.update(status='playing'),room['table'].update(decision=ready)))
        self.assertEqual(page.evaluate('window.__marsAudioProbe.voices.length'),2,'Restoring a paused table is silent')
        self.apply_audio_room(lambda room:room['table'].update(decision=None))
        page.evaluate('window.__marsAudioProbe.contexts[0].node.suspend()')
        resumes=page.evaluate('window.__marsAudioProbe.contexts[0].resumes')
        self.apply_audio_room(lambda room:room['table'].update(decision=ready))
        self.assertEqual(page.evaluate('window.__marsAudioProbe.voices.length'),2)
        self.assertEqual(page.evaluate('window.__marsAudioProbe.contexts[0].resumes'),resumes,'A cue must not resume suspended audio')
        page.locator('.display-controls summary').click()
        expect(page.locator('.turn-sound-status')).to_contain_text('Test sound to enable it in this tab.')
        page.get_by_role('button',name='Test sound',exact=True).click();before_reload=self.native_sound(3)
        self.assertEqual(before_reload['contexts'][0]['resumes'],resumes+1)
        page.get_by_role('button',name='Done',exact=True).click()
        self.current=copy.deepcopy(self.current);self.current['id']='g-browser-sound-other'
        page.goto(self.base+'/#/table/'+self.current['id'])
        expect(page.locator('.sync-state')).to_have_text('Saved and connected')
        page.wait_for_function("window.__marsAudioProbe.contexts[0].node.state==='closed'")
        self.assertEqual(page.evaluate('window.__marsAudioProbe.voices.length'),3,'Changing tables is silent and releases audio')
        before_reload=page.evaluate('window.__marsAudioProbe.report()')
        page.reload();expect(page.locator('.sync-state')).to_have_text('Saved and connected')
        self.assertEqual(page.evaluate('window.__marsAudioProbe.contexts.length'),0)
        self.apply_audio_room(lambda room:room['table'].update(decision=None))
        self.apply_audio_room(lambda room:room['table'].update(decision=ready))
        self.assertEqual(page.evaluate('window.__marsAudioProbe.contexts.length'),0,'Remembered preferences do not create audio')
        page.locator('.display-controls summary').click()
        page.get_by_role('button',name='Test sound',exact=True).click();after_reload=self.native_sound(1)
        self.assertEqual(len(after_reload['voices']),1,'No old notification is queued for activation')
        self.assertEqual(page.evaluate("JSON.parse(localStorage.getItem('mars-table-display:v1'))"),{'density':'comfortable','motion':'system','turnSound':True})
        self.assertEqual(self.commands,[]);self.assert_clean()
        (OUTPUT/'native-audio-transitions.json').write_text(json.dumps({'beforeReload':before_reload,'afterReload':after_reload,'externalRequests':len(self.unexpected)},indent=2))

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

    def keyboard_to(self, locator, backwards=False):
        # Only real Tab presses move focus; never force focus or scroll to a field.
        for _ in range(160):
            if locator.count() == 1 and locator.evaluate('e=>e===document.activeElement'):
                self.assertTrue(locator.evaluate("""e=>{
                    const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
                    return !!hit&&(hit===e||e.contains(hit));
                }"""), 'Keyboard focus must be visible and unobscured')
                return
            self.page.keyboard.press('Shift+Tab' if backwards else 'Tab')
        self.fail('The requested control was not reachable through the tab order')

    def keyboard_decision(self):
        self.keyboard_to(self.page.locator('.skip-link'))
        self.page.keyboard.press('Enter')
        layout = self.page.locator('.workspace-controls summary')
        mobile = self.page.locator('.mobile-table-nav').get_by_role('button', name='Decision', exact=True)
        if mobile.is_visible():
            self.keyboard_to(mobile)
            self.page.keyboard.press('Enter')
        elif layout.is_visible():
            self.keyboard_to(layout)
            self.page.keyboard.press('Space')
            self.keyboard_to(self.page.locator('.panel-shortcuts').get_by_role('button', name='Decision', exact=True))
            self.page.keyboard.press('Enter')

    def keyboard_number(self, field, value):
        self.keyboard_to(self.page.locator(f'.decision-form [data-validation-field="{field}"]'))
        self.page.keyboard.press('ControlOrMeta+A')
        self.page.keyboard.type(str(value))

    def keyboard_select(self, field, first=False):
        self.keyboard_to(self.page.locator(f'.decision-form [data-validation-field="{field}"]'))
        self.page.keyboard.press('Enter')
        self.page.keyboard.press('Home' if first else 'End')
        if first:
            self.page.keyboard.press('ArrowDown')  # Skip the empty placeholder.
        self.page.keyboard.press('Enter')

    def test_map_text_and_symbols_have_contrast_in_each_state(self):
        reports = []
        def check(state):
            colors = page.evaluate(BOARD_COLORS)
            self.assertGreater(len(colors), 100)
            failures = []
            for item in colors:
                item['ratio'] = contrast_ratio(item['foreground'], item['background'])
                if item['ratio'] < (4.5 if item['kind'] == 'text' else 3):
                    failures.append(item)
            reports.append({'state': state, 'colors': colors})
            self.assertEqual(failures, [], f'Map text must meet 4.5:1 and symbols 3:1 in {state}')
        try:
            for state in ['ordinary', 'hover-land', 'focus-land', 'selected-land', 'hover-ocean', 'focus-ocean', 'selected-ocean']:
                with self.subTest(state=state):
                    page = self.open_fixture('contrast')
                    if state != 'ordinary':
                        coordinate = 'A2' if state.endswith('ocean') else 'A1'
                        space = next(s['id'] for s in self.current['table']['game']['spaces'] if s.get('a9') == coordinate)
                        target = page.locator(f'.board-space[data-space-id="{space}"]')
                        if state.startswith('hover'):
                            target.hover()
                        elif state.startswith('focus'):
                            page.keyboard.press('Tab')
                            target.focus()
                            self.assertTrue(target.evaluate("e=>e.matches(':focus-visible')"))
                        else:
                            target.click()
                            expect(page.locator('[data-validation-field="spaceId"]')).to_have_value(space)
                            page.mouse.move(0, 0)
                            expect(target).to_have_attribute('aria-pressed', 'true')
                        page.locator('.board-svg').evaluate('''async e=>{
                            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
                            await Promise.all(e.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{})));
                        }''')
                    check(state)
                    if state in ['focus-land', 'selected-ocean']:
                        self.screenshot('map-contrast-' + state)
                    self.assertEqual(self.commands, [])
                    self.assert_clean()
                    self.context.close()
        finally:
            (OUTPUT/'map-contrast.json').write_text(json.dumps(reports, indent=2))

    def test_focus_rings_remain_inside_clipped_panels(self):
        reports = []
        try:
            for width, height in [(1366, 768), (390, 844)]:
                page = self.open_fixture('late', width=width, height=height)
                targets = ([page.locator('.panel-position').nth(i) for i in range(4)] +
                           [page.locator('.table-view-nav button').nth(i) for i in range(4)] +
                           [page.locator('.board-pan'), page.locator('.player-summary').first, page.locator('.player-summary').last,
                            page.locator('.hand-cards .card-explain').first, page.locator('.hand-cards .card-explain').last] if width > 760 else
                           [page.locator('.mobile-table-nav button').nth(i) for i in range(4)])
                targets += [page.locator('.decision-form [data-validation-field="payment.steel"]'), page.locator('.confirm')]
                for index, target in enumerate(targets):
                    with self.subTest(viewport=width, target=index):
                        self.keyboard_to(target)
                        result = target.evaluate('''e=>{
                          const s=getComputedStyle(e),r=e.getBoundingClientRect(),reach=parseFloat(s.outlineOffset)+parseFloat(s.outlineWidth),clipped=[];
                          for(let p=e.parentElement;p;p=p.parentElement){
                            const st=getComputedStyle(p),b=p.getBoundingClientRect();
                            if(/auto|scroll|hidden|clip/.test(st.overflowY)&&(r.top-reach<b.top+p.clientTop-.75||r.bottom+reach>b.top+p.clientTop+p.clientHeight+.75))clipped.push(p.className);
                            if(/auto|scroll|hidden|clip/.test(st.overflowX)&&(r.left-reach<b.left+p.clientLeft-.75||r.right+reach>b.left+p.clientLeft+p.clientWidth+.75))clipped.push(p.className);
                          }
                          let background='';
                          for(let p=parseFloat(s.outlineOffset)>=0?e.parentElement:e;p;p=p.parentElement){const c=getComputedStyle(p).backgroundColor;if(c!=='rgba(0, 0, 0, 0)'){background=c;break;}}
                          return {label:e.getAttribute('aria-label')||e.textContent.slice(0,70),width:parseFloat(s.outlineWidth),style:s.outlineStyle,color:s.outlineColor,background,visible:e.matches(':focus-visible'),clipped};
                        }''')
                        reports.append({'viewport': width, **result})
                        self.assertTrue(result['visible'])
                        self.assertNotEqual(result['style'], 'none')
                        self.assertGreaterEqual(result['width'], 2)
                        self.assertGreaterEqual(contrast_ratio(result['color'], result['background']), 3)
                        self.assertEqual(result['clipped'], [], 'The entire focus ring must survive panel clipping')
                self.screenshot(f'focus-confirm-{width}x{height}')
                self.assertEqual(self.commands, [])
                self.assert_clean()
                self.context.close()
        finally:
            (OUTPUT/'focus-contrast.json').write_text(json.dumps(reports, indent=2))

    def test_text_contrast_across_table_states(self):
        reports = []
        def audit(state):
            if not self.page.evaluate("typeof axe !== 'undefined'"):
                # Same-origin test asset keeps the real production CSP intact.
                self.page.add_script_tag(url=self.base + '/__axe.js')
            result = self.page.evaluate('''async()=>{
              const r=await axe.run(document,{runOnly:{type:'rule',values:['color-contrast']}});
              return {version:r.testEngine.version,violations:r.violations,incomplete:r.incomplete,passes:r.passes.map(p=>({id:p.id,count:p.nodes.length}))};
            }''')
            reports.append({'state': state, **result})
            self.assertEqual(result['violations'], [], state)
            self.assertGreater(sum(item['count'] for item in result['passes']), 20)
        try:
            for name in ['placement','keyboard-initialCards','keyboard-card','keyboard-resources','keyboard-productionToLose','late','solo']:
                page = self.open_fixture(name)
                with self.subTest(state=name):
                    audit(name)
                if name == 'placement':
                    self.edit_payment()
                    page.locator('[data-validation-field="payment.megacredits"]').fill('14')
                    with self.subTest(state='overpayment'):
                        expect(page.locator('.prompt-warning')).to_contain_text('more than required')
                        audit('overpayment')
                    page.get_by_role('button', name='Rules & cards', exact=True).click()
                    with self.subTest(state='rules'):
                        audit('rules')
                    page.get_by_role('button', name='Close rules reference', exact=True).click()
                    for label in ['Public tableaux','Objectives','Activity']:
                        page.locator('.table-view-nav').get_by_role('button', name=label, exact=True).click()
                        with self.subTest(state=label):
                            audit(label)
                    for menu in ['display-controls','workspace-controls','table-management']:
                        page.locator('.' + menu + ' summary').click()
                        with self.subTest(state=menu):
                            audit(menu)
                        page.locator('.' + menu + ' summary').click()
                elif name == 'keyboard-card':
                    page.locator('.prompt-card-grid > .prompt-card:nth-child(2) input').check()
                    with self.subTest(state='selected-card'):
                        audit('selected-card')
                        self.screenshot('unavailable-card-rules')
                self.assertEqual(self.commands, [])
                self.assert_clean()
                self.context.close()
            page = self.open_fixture(width=390, height=844)
            for label in ['Decision','Mars','Hand (1)','Players']:
                page.locator('.mobile-table-nav').get_by_role('button', name=label, exact=True).click()
                with self.subTest(state='phone-' + label):
                    audit('phone-' + label)
            self.assertEqual(self.commands, [])
            self.assert_clean()
        finally:
            (OUTPUT/'text-contrast.json').write_text(json.dumps(reports, indent=2))

    def test_semantic_accessibility_across_decisions_and_table_views(self):
        reports=[]
        def audit(state):
            if not self.page.evaluate("typeof axe !== 'undefined'"):
                self.page.add_script_tag(url=self.base+'/__axe.js')
            result=self.page.evaluate('''async()=>{
                const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice']},rules:{'color-contrast':{enabled:false}}});
                return {version:r.testEngine.version,violations:r.violations,incomplete:r.incomplete,passes:r.passes.map(p=>({id:p.id,count:p.nodes.length}))};
            }''')
            reports.append({'state':state,**result})
            with self.subTest(state=state):
                self.assertEqual([{'id':v['id'],'impact':v['impact'],'count':len(v['nodes']),'targets':[n['target'] for n in v['nodes'][:3]]} for v in result['violations']],[])
                self.assertGreater(len(result['passes']),20)
                expect(self.page.get_by_role('main')).to_have_count(1)
                expect(self.page.get_by_role('main')).to_have_attribute('id','main-content')
                expect(self.page.get_by_role('banner')).to_have_count(1)
        try:
            names=[name for name in self.fixtures['rooms'] if name.startswith('keyboard-')]+['waiting','late','solo','drafting','placement-unavailable','city-unavailable']
            for width,height in [(1366,768),(390,844)]:
                for name in names:
                    page=self.open_fixture(name,width=width,height=height)
                    audit(f'{name}-{width}')
                    if name=='keyboard-initialCards' and width==390:
                        page.locator('.setup-review-toggle').click();audit('phone-expanded-setup-review')
                    self.assertEqual(self.commands,[]);self.assert_clean();self.context.close()
            page=self.open_fixture()
            self.edit_payment();audit('edited-placement')
            expect(page.locator('.own-ledger .resource-steel')).to_have_accessible_name('Steel 10 Production +0')
            expect(page.locator('.own-ledger .resource-steel')).to_have_accessible_description('Explain Steel')
            expect(page.locator('[data-space-id="09"]')).to_have_accessible_name('B2 · land space · 1 Steel · volcanic area')
            expect(page.locator('[data-space-id="33"]')).to_have_accessible_name('E5 · land space · owned by Player 1 · 2 Plant · legal placement')
            expect(page.locator('[data-space-id="c01"]')).to_have_accessible_name(re.compile('^Ganymede colony'))
            cdp=self.context.new_cdp_session(page)
            nodes=cdp.send('Accessibility.getFullAXTree')['nodes'];cdp.detach()
            accessible=[{'role':n.get('role',{}).get('value'),'name':n.get('name',{}).get('value')} for n in nodes if not n.get('ignored')]
            self.assertEqual(sum(n['role']=='main' for n in accessible),1)
            self.assertEqual(sum(n['role']=='banner' for n in accessible),1)
            for name in ['Steel 10 Production +0','B2 · land space · 1 Steel · volcanic area','E5 · land space · owned by Player 1 · 2 Plant · legal placement']:
                self.assertIn({'role':'button','name':name},accessible)
            (OUTPUT/'semantic-accessibility-tree.json').write_text(json.dumps(accessible,indent=2))
            page.locator('.own-ledger .resource-steel').click();audit('resource-rules')
            expect(page.get_by_role('dialog',name='Rules & reference')).to_be_visible()
            page.keyboard.press('Escape');expect(page.locator('.own-ledger .resource-steel')).to_be_focused()
            expect(page.locator('[data-validation-field="payment.steel"]')).to_have_value('2')
            expect(page.locator('[data-validation-field="payment.megacredits"]')).to_have_value('13')
            page.locator('[data-validation-field="payment.megacredits"]').fill('14');audit('overpayment')
            page.get_by_role('button',name='Rules & cards',exact=True).click();audit('rules-reference')
            page.get_by_role('button',name='Close rules reference',exact=True).click()
            for label in ['Public tableaux','Objectives','Activity']:
                page.locator('.table-view-nav').get_by_role('button',name=label,exact=True).click();audit(label)
            for menu in ['display-controls','workspace-controls','table-management','account-menu']:
                page.locator('.'+menu+' summary').click();audit(menu)
                page.locator('.'+menu+' summary').click()
            self.assertEqual(self.commands,[]);self.assert_clean();self.context.close()
            page=self.open_fixture('action')
            page.locator('.hand-cards .card-select').click()
            expect(page.locator('.hand-cards .card-select')).to_have_text('Selected')
            audit('selected-hand-card')
            self.assertEqual(self.commands,[]);self.assert_clean();self.context.close()
            followup=copy.deepcopy(self.fixtures['rooms']['placement'])
            followup['table']['resolutionContext']={'sources':[{'kind':'cardAction','name':'Space Mirrors'},{'kind':'corporationAction','name':'Inventrix'}],'confirmedChoices':1}
            followup['table']['players'][0]['tags']={'science':2}
            followup['table']['players'][0]['tableau']=[{'name':'Research'}]
            self.fixtures['rooms']['semantic-followup']=followup
            page=self.open_fixture('semantic-followup');audit('action-source-labels')
            page.locator('.table-view-nav').get_by_role('button',name='Public tableaux',exact=True).click();audit('repeated-public-tags')
            page.get_by_role('button',name='Details & rules: Research',exact=True).click();audit('repeated-card-tags')
            self.assertEqual(self.commands,[]);self.assert_clean();self.context.close()
            page=self.open_fixture(width=390,height=844)
            for label in ['Decision','Mars','Hand (1)','Players']:
                page.locator('.mobile-table-nav').get_by_role('button',name=label,exact=True).click();audit('phone-'+label)
            self.assertEqual(self.commands,[]);self.assert_clean()
        finally:
            (OUTPUT/'semantic-accessibility.json').write_text(json.dumps(reports,indent=2))

    def test_special_placement_reasons_keep_edits_and_follow_updated_legality(self):
        phrases={
            'Mining Area':'steel or titanium bonus next to one of your non-ocean tiles',
            'Mining Rights':'steel or titanium bonus',
            'Industrial Center':'space next to a city',
            'Urbanized Area':'space next to at least two cities',
            'Artificial Lake':'unreserved land space for this ocean',
        }
        self.verify_project_condition_update('placement-unavailable','placement-restored',phrases,'special-placement')

    def test_city_energy_and_reserved_spaces_keep_edits_and_follow_updated_legality(self):
        phrases={
            'Noctis City':'Cannot reduce energy production by 1: your current production is 0',
            'Urbanized Area':'current production is 0, and no legal city space provides the needed energy production',
            'Phobos Space Haven':'The reserved Phobos Space Haven space is already occupied.',
            'Ganymede Colony':'The reserved Ganymede Colony space is already occupied.',
        }
        self.verify_project_condition_update('city-unavailable','city-restored',phrases,'city-conditions')

    def verify_project_condition_update(self,unavailable,restored,phrases,screenshot_prefix):
        for width,height in [(1366,768),(390,844)]:
            with self.subTest(viewport=(width,height)):
                page=self.open_fixture(unavailable,width=width,height=height)
                hand_tab=f'Hand ({len(self.current["table"]["hand"])})'
                hand=lambda name:page.locator('.hand-cards .game-card').filter(has=page.get_by_role('heading',name=name,exact=True))
                index=next(i for i,p in enumerate(self.current['table']['decision']['options']) if p['type']=='projectCard' and any(c['name']=='Tardigrades' for c in p['cards']))
                if width==390:page.locator('.mobile-table-nav').get_by_role('button',name=hand_tab,exact=True).click()
                for name,phrase in phrases.items():
                    card=hand(name);expect(card.locator('.card-action-state')).to_contain_text(phrase)
                    expect(card.locator('.card-select')).to_have_count(0)
                    expect(card.locator('.card-explain')).to_have_accessible_description(card.locator('.card-action-state').inner_text())
                hand('Tardigrades').locator('.card-select').click()
                money=page.locator('[data-validation-field="payment.megacredits"]');money.fill('5')
                for name,phrase in phrases.items():
                    row=page.locator('.project-option').filter(has=page.get_by_text(name,exact=True))
                    expect(row.locator(':scope > button[aria-pressed]')).to_be_disabled()
                    expect(row.locator('.project-unavailable')).to_contain_text(phrase)
                first_card=next(iter(phrases));row=page.locator('.project-option').filter(has=page.get_by_text(first_card,exact=True))
                rules=row.get_by_role('button',name=f'Details & rules: {first_card}',exact=True)
                rules.click();expect(page.get_by_role('dialog',name='Rules & reference')).to_be_visible()
                page.keyboard.press('Escape');expect(rules).to_be_focused()
                if width==1366:
                    page.locator('[data-panel="action"] .panel-position').select_option('board')
                    page.locator('.divider-bottom').focus();page.keyboard.press('ArrowUp')
                else:
                    page.locator('.mobile-table-nav').get_by_role('button',name='Players',exact=True).click()
                    page.locator('.mobile-table-nav').get_by_role('button',name='Decision',exact=True).click()
                expect(money).to_have_value('5');self.assertEqual(self.commands,[])
                self.screenshot(f'{screenshot_prefix}-{width}x{height}')
                self.current=copy.deepcopy(self.fixtures['rooms'][restored])
                if width==390:page.locator('.mobile-table-nav').get_by_role('button',name=hand_tab,exact=True).click()
                for name in phrases:expect(hand(name).locator('.card-action-state')).to_have_text('Available to play')
                if width==390:page.locator('.mobile-table-nav').get_by_role('button',name='Decision',exact=True).click()
                for name in phrases:
                    row=page.locator('.project-option').filter(has=page.get_by_text(name,exact=True))
                    expect(row.locator(':scope > button[aria-pressed]')).to_be_enabled()
                    expect(row.locator('.project-unavailable')).to_have_count(0)
                expect(money).to_have_value('5');self.assertEqual(self.commands,[])
                expect(page.locator('.decision-announcement')).to_have_text('The table changed. Your selections were kept; review them before confirming.')
                page.locator('.confirm').click();self.assertEqual(len(self.commands),1)
                response=self.commands[0]['response']
                self.assertEqual(set(response),{'type','index','response'});self.assertEqual(response['type'],'or');self.assertEqual(response['index'],index)
                choice=response['response'];self.assertEqual(set(choice),{'type','card','payment'})
                self.assertEqual(choice['type'],'projectCard');self.assertEqual(choice['card'],'Tardigrades')
                self.assertEqual(choice['payment']['megacredits'],5)
                self.assertTrue(all(value==0 for key,value in choice['payment'].items() if key!='megacredits'))
                self.assert_clean();self.context.close()

    def test_all_decision_types_with_only_the_keyboard(self):
        units = {key: 0 for key in ['megacredits', 'steel', 'titanium', 'plants', 'energy', 'heat']}
        payment = {key: 0 for key in ['auroraiData', 'floaters', 'heat', 'lunaArchivesScience', 'spireScience', 'megacredits', 'microbes', 'seeds', 'steel', 'titanium', 'graphene', 'kuiperAsteroids', 'plants']}
        expected = {
            'option': {'type': 'option'},
            'amount': {'type': 'amount', 'amount': 3},
            'player': {'type': 'player', 'player': 'purple'},
            'resource': {'type': 'resource', 'resource': 'heat'},
            'space': {'type': 'space', 'spaceId': self.fixtures['spaceId']},
            'card': {'type': 'card', 'cards': ['Birds']},
            'projectCard': {'type': 'projectCard', 'card': 'Mining Area', 'payment': {**payment, 'steel': 2, 'megacredits': 13}},
            'payment': {'type': 'payment', 'payment': {**payment, 'steel': 2, 'megacredits': 7}},
            'resources': {'type': 'resources', 'units': {**units, 'plants': 2, 'heat': 1}},
            'productionToLose': {'type': 'productionToLose', 'units': {**units, 'megacredits': 1, 'energy': 1}},
            'and': {'type': 'and', 'responses': [{'type': 'amount', 'amount': 3}, {'type': 'player', 'player': 'purple'}]},
            'or': {'type': 'or', 'index': 1, 'response': {'type': 'amount', 'amount': 3}},
            'initialCards': {'type': 'initialCards', 'responses': [{'type': 'card', 'cards': ['Mining Guild']}, {'type': 'card', 'cards': ['Donation', 'Business Empire']}, {'type': 'card', 'cards': ['Tardigrades']}]},
        }
        for width, height in [(1366, 768), (390, 844)]:
            for kind, response in expected.items():
                with self.subTest(viewport=(width, height), decision=kind):
                    page = self.open_fixture('keyboard-' + kind, width=width, height=height)
                    self.keyboard_decision()
                    if kind in ['amount', 'and', 'or']:
                        if kind == 'or':
                            self.keyboard_to(page.locator('.action-options').get_by_role('button', name='Take resources', exact=True))
                            page.keyboard.press('Enter')
                        self.keyboard_number('amount', 3)
                        page.keyboard.press('Enter')
                    if kind in ['player', 'and']:
                        self.keyboard_select('player')
                    elif kind == 'resource':
                        self.keyboard_select('resource')
                    elif kind == 'space':
                        self.keyboard_select('spaceId', first=True)
                    elif kind == 'card':
                        expect(page.locator('.prompt-card-grid > .prompt-card:first-child input')).to_be_disabled()
                        self.keyboard_to(page.locator('.prompt-card-grid > .prompt-card:nth-child(2) input'))
                        page.keyboard.press('Space')
                        page.keyboard.press('ArrowRight')
                        expect(page.locator('.prompt-card-grid > .prompt-card:nth-child(3) input')).to_be_checked()
                        page.keyboard.press('Enter')
                    elif kind in ['projectCard', 'payment']:
                        if kind == 'projectCard':
                            expect(page.locator('.project-option > button').first).to_be_disabled()
                            self.keyboard_to(page.locator('.project-option > button').nth(2))
                            page.keyboard.press('Enter')
                        self.keyboard_number('payment.steel', 2)
                        page.keyboard.press('Enter')
                    elif kind in ['resources', 'productionToLose']:
                        for key, count in response['units'].items():
                            if count:
                                self.keyboard_number('units.' + key, count)
                        page.keyboard.press('Enter')
                    elif kind == 'initialCards':
                        for path, index in [('0', 1), ('1', 1), ('1', 2), ('2', 1)]:
                            self.keyboard_to(page.locator(f'[data-prompt-path="{path}"] .prompt-card-grid > .prompt-card:nth-child({index}) input'))
                            page.keyboard.press('Space')
                            page.keyboard.press('Enter')
                    self.keyboard_to(page.locator('.confirm'))
                    self.assertEqual(self.commands, [], 'Only the explicit Confirm button may submit')
                    self.screenshot(f'keyboard-{kind}-{width}x{height}')
                    page.keyboard.press('Enter')
                    expect(page.locator('.decision-form')).to_have_count(0)
                    self.assertEqual(len(self.commands), 1)
                    command = self.commands[0]
                    self.assertTrue(command.pop('commandId'))
                    self.assertEqual(command, {'expectedRevision': 1, 'type': 'decision', 'response': response, 'promptId': '1:p-0'})
                    self.assert_page_fits()
                    self.assert_clean()
                    self.context.close()

    def test_enter_in_fields_does_not_submit_a_choice(self):
        for kind in ['amount', 'card']:
            with self.subTest(field=kind):
                page = self.open_fixture('keyboard-' + kind)
                self.keyboard_decision()
                if kind == 'amount':
                    self.keyboard_number('amount', 3)
                else:
                    self.keyboard_to(page.locator('.prompt-card-grid > .prompt-card:nth-child(2) input'))
                    page.keyboard.press('Space')
                    self.keyboard_to(page.locator('.choice-filter-toggle'), backwards=True)
                    page.keyboard.press('Enter')
                    self.keyboard_to(page.get_by_role('searchbox', name='Search these choices'))
                    page.keyboard.type('Tardigrades')
                page.keyboard.press('Enter')
                # Let the next UI state paint; any unexpected POST fails this assertion.
                expect(page.locator('.decision-form')).to_be_visible()
                self.assertEqual(self.commands, [], 'Editing a field must not implicitly confirm a game decision')
                self.keyboard_to(page.locator('.confirm'))
                page.keyboard.press('Enter')
                expect(page.locator('.decision-form')).to_have_count(0)
                self.assertEqual(len(self.commands), 1)
                self.assert_clean()
                self.context.close()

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

    def test_setup_review_stays_available_during_card_comparison(self):
        measurements=[]
        for width,height in [(1366,768),(1440,1000),(390,844),(320,720)]:
            with self.subTest(viewport=(width,height)):
                page=self.open_fixture('setup',width=width,height=height)
                groups=[page.locator(f'[data-prompt-path="{i}"]') for i in range(3)]
                corporation=lambda name:groups[0].locator('.prompt-card-grid > .prompt-card').filter(has_text=name).locator('input')
                corporation('PhoboLog').check()
                for index in [0,1]:groups[1].locator('.prompt-card-grid > .prompt-card input').nth(index).check()
                for choice in groups[2].locator('.prompt-card-grid > .prompt-card input').all():choice.check()
                review=page.locator('.choice-review');budget=review.locator('.setup-budget')
                expect(budget).to_contain_text('Selected: 30 M€')
                expect(budget).to_contain_text('-7 M€ left')
                expect(page.locator('.confirm')).to_be_disabled()
                project=groups[2].locator('.prompt-card-grid > .prompt-card').first
                project.scroll_into_view_if_needed()
                compact=page.locator('.setup-review-toggle')
                measured=(compact if compact.is_visible() else review).evaluate("""(e,card)=>{
                    const r=e.getBoundingClientRect(),p=e.closest('.action-region').getBoundingClientRect();
                    const x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);
                    const summary=e.closest('.setup-review')?.getBoundingClientRect();
                    let top=0,bottom=innerHeight;
                    for(let parent=card.parentElement;parent;parent=parent.parentElement){
                        if(/hidden|auto|scroll|clip/.test(getComputedStyle(parent).overflowY)){
                            const box=parent.getBoundingClientRect();top=Math.max(top,box.top+parent.clientTop);bottom=Math.min(bottom,box.top+parent.clientTop+parent.clientHeight);
                        }
                    }
                    return {height:r.height,panelHeight:p.height,readingHeight:Math.max(0,bottom-Math.max(top,summary?.bottom??top)),top:r.top-p.top,fullyVisible:r.top>=p.top-1&&r.bottom<=p.bottom+1&&!!hit&&e.contains(hit)};
                }""",project.element_handle())
                measurements.append({'viewport':[width,height],**measured})
                (OUTPUT/'setup-review-geometry.json').write_text(json.dumps(measurements,indent=2))
                self.screenshot(f'setup-comparison-{width}x{height}')
                self.assertTrue(measured['fullyVisible'],measured)
                self.assertGreaterEqual(measured['readingHeight'],180,measured)
                if compact.is_visible():
                    compact.click();expect(compact).to_have_attribute('aria-expanded','true')
                    page.keyboard.press('Escape');expect(compact).to_be_focused();expect(compact).to_have_attribute('aria-expanded','false')
                    compact.click()
                review.get_by_role('button').filter(has_text='Corporation').click()
                expect(corporation('Inventrix')).to_be_focused()
                self.keyboard_to(corporation('Inventrix'))
                page.keyboard.press('ArrowRight');expect(corporation('PhoboLog')).to_be_focused()
                page.keyboard.press('ArrowLeft');expect(corporation('Inventrix')).to_be_checked()
                expect(budget).to_contain_text('15 M€ left')
                expect(page.locator('.confirm')).to_be_enabled()
                rules=groups[0].get_by_role('button',name='Details & rules: Inventrix',exact=True)
                rules.click();expect(page.locator('.reference-panel')).to_be_visible();page.keyboard.press('Escape')
                expect(rules).to_be_focused();self.keyboard_to(rules)
                if compact.is_visible():compact.click()
                review.get_by_role('button').filter(has_text='Projects').click()
                groups[2].get_by_role('button',name='Filter & sort choices',exact=True).click()
                groups[2].get_by_label('Search these choices').fill('No matching cards')
                expect(groups[2].locator('.choice-hidden-selected')).to_contain_text('10 selected cards are hidden')
                expect(budget).to_contain_text('Selected: 30 M€')
                if compact.is_visible():
                    page.locator('.mobile-table-nav').get_by_role('button',name='Players',exact=True).click()
                    page.locator('.mobile-table-nav').get_by_role('button',name='Decision',exact=True).click()
                    expect(groups[2].get_by_label('Search these choices')).to_have_value('No matching cards')
                    expect(compact).to_contain_text('15 M€ left');compact.click()
                page.get_by_role('button',name='Review confirmation',exact=True).click()
                confirmation=page.get_by_role('heading',name='Review starting cards',exact=True)
                expect(confirmation).to_be_focused();self.keyboard_to(confirmation)
                self.assert_reachable(page.locator('.confirm'));self.assert_page_fits()
                self.screenshot(f'setup-confirmation-{width}x{height}')
                self.assertEqual(self.commands,[])
                page.locator('.confirm').click();expect(page.locator('.waiting')).to_be_visible()
                prompt=self.fixtures['rooms']['setup']['table']['decision']
                self.assertEqual(len(self.commands),1)
                self.assertEqual(self.commands[0]['response'],{'type':'initialCards','responses':[
                    {'type':'card','cards':['Inventrix']},
                    {'type':'card','cards':[c['name'] for c in prompt['options'][1]['cards'][:2]]},
                    {'type':'card','cards':[c['name'] for c in prompt['options'][2]['cards']]},
                ]})
                self.assert_clean();self.context.close()

    def test_draft_cards_have_readable_space_and_preserve_choice(self):
        measurements=[]
        for width,height in [(1366,900),(1440,1050),(1366,1100),(1366,1110),(1440,1200)]:
            with self.subTest(viewport=(width,height)):
                page=self.open_fixture('drafting-waiting',width=width,height=height)
                self.current=copy.deepcopy(self.fixtures['rooms']['drafting'])
                self.current['revision']=2;self.current['table']['revision']=2;self.current['table']['decisionSequence']=1
                expect(page.locator('.decision-title h2')).to_have_text('Select a card to keep and pass the rest to Browser Player 5')
                expect(page.locator('.decision-scroll > .notice')).to_have_text('Your next decision is ready.')
                card=page.locator('.prompt-card-grid > .prompt-card').first
                card.scroll_into_view_if_needed()
                measured=card.evaluate("""card=>{
                    const r=card.getBoundingClientRect(),panel=card.closest('.action-region'),scroll=card.closest('.decision-scroll');
                    let top=0,bottom=innerHeight;
                    for(let p=card.parentElement;p;p=p.parentElement){
                        if(/hidden|auto|scroll|clip/.test(getComputedStyle(p).overflowY)){
                            const box=p.getBoundingClientRect();top=Math.max(top,box.top+p.clientTop);bottom=Math.min(bottom,box.top+p.clientTop+p.clientHeight);
                        }
                    }
                    return {panelHeight:panel.clientHeight,choiceBoxHeight:scroll.clientHeight,readingViewport:Math.max(0,bottom-top),scrollMode:getComputedStyle(scroll).overflowY==='visible'?'panel':'fields',cardHeight:r.height,visibleHeight:Math.max(0,Math.min(bottom,r.bottom)-Math.max(top,r.top)),wholeCard:r.top>=top-1&&r.bottom<=bottom+1};
                }""")
                measurements.append({'viewport':[width,height],**measured})
                self.assert_page_fits()
                self.assertLessEqual(page.evaluate('document.documentElement.scrollHeight'),height)
                self.screenshot(f'draft-card-{width}x{height}')
                choice=card.locator('input')
                choice.check();expect(choice).to_be_checked()
                # Cross the short/tall layout boundary through the real divider.
                divider=page.locator('.divider-bottom');divider.focus();divider.press('ArrowUp')
                expect(choice).to_be_checked();divider.press('ArrowDown');expect(choice).to_be_checked()
                if height==900:
                    page.locator('[data-panel="action"] .panel-position').select_option('hand')
                    expect(choice).to_be_checked();self.assert_reachable(page.locator('.confirm'))
                    page.locator('[data-panel="action"] .panel-grip').drag_to(page.locator('[data-panel="board"] .panel-layout-header'))
                    expect(choice).to_be_checked();self.assert_reachable(choice)
                    rules=card.get_by_role('button',name='Details & rules: Nitrogen-Rich Asteroid',exact=True)
                    rules.click();expect(page.locator('.reference-panel')).to_be_visible();page.keyboard.press('Escape')
                    expect(rules).to_be_focused();expect(choice).to_be_checked()
                    page.set_viewport_size({'width':390,'height':844})
                    self.assert_page_fits();expect(choice).to_be_checked();self.assert_reachable(page.locator('.confirm'))
                    page.set_viewport_size({'width':width,'height':height})
                    expect(choice).to_be_checked();self.screenshot('draft-choice-moved-and-resized')
                self.assertEqual(self.commands,[])
                self.assert_reachable(page.locator('.confirm'));page.locator('.confirm').click()
                expect(page.locator('.waiting')).to_be_visible()
                self.assertEqual(len(self.commands),1)
                self.assertEqual(self.commands[0]['response'],{'type':'card','cards':['Nitrogen-Rich Asteroid']})
                self.assert_clean();self.context.close()
        (OUTPUT/'draft-panel-geometry.json').write_text(json.dumps(measurements,indent=2))
        self.assertTrue(all(m['wholeCard'] for m in measurements),measurements)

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

    def assert_tile_visible(self, tile):
        self.assertTrue(tile.evaluate("""e=>{
            const r=e.getBoundingClientRect(),pan=e.closest('.board-pan'),p=pan.getBoundingClientRect();
            const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
            return r.left>=p.left-1&&r.top>=p.top-1&&r.right<=p.left+pan.clientWidth+1&&r.bottom<=p.top+pan.clientHeight+1&&
                !!hit&&e.closest('[data-space-id]').contains(hit);
        }"""), 'The whole tile must be inside the map viewport and its center unobscured')

    def assert_map_fits(self):
        # Fit depends on ResizeObserver after the panel's layout has settled.
        self.page.wait_for_function("""()=>{
            const e=document.querySelector('.board-svg');if(!e)return false;
            const r=e.getBoundingClientRect();
            if(r.left< -1||r.top< -1||r.right>innerWidth+1||r.bottom>innerHeight+1)return false;
            for(let parent=e.parentElement;parent;parent=parent.parentElement){
                const s=getComputedStyle(parent),p=parent.getBoundingClientRect();
                if(/auto|scroll|hidden|clip/.test(s.overflowX)&&(r.left<p.left+parent.clientLeft-1||r.right>p.left+parent.clientLeft+parent.clientWidth+1))return false;
                if(/auto|scroll|hidden|clip/.test(s.overflowY)&&(r.top<p.top+parent.clientTop-1||r.bottom>p.top+parent.clientTop+parent.clientHeight+1))return false;
            }
            return true;
        }""")

    def test_map_zoom_keeps_targets_readable_and_choice(self):
        page = self.open_fixture()
        self.edit_payment()
        tile = page.locator(f'[data-space-id="{self.fixtures["spaceId"]}"] .board-hex')
        self.screenshot('map-default-1366x768')
        default_width = tile.evaluate('e=>e.getBoundingClientRect().width')
        self.assertGreaterEqual(default_width, 44)
        self.assertEqual(page.locator('.board-svg').count(), 1)
        page.get_by_role('button', name='Show selected space', exact=True).click()
        self.assert_tile_visible(tile)
        page.get_by_role('button', name='Zoom in map', exact=True).click()
        expect(page.get_by_role('button', name='Zoom in map', exact=True)).to_be_focused()
        self.assertGreaterEqual(tile.evaluate('e=>e.getBoundingClientRect().width'), 69)
        self.assert_tile_visible(tile)
        page.get_by_role('button', name='Zoom out map', exact=True).click()
        page.get_by_role('button', name='Zoom out map', exact=True).click()
        self.assertGreaterEqual(tile.evaluate('e=>e.getBoundingClientRect().width'), 44)
        print(f"Map hex width: {default_width:.2f}px default; {tile.evaluate('e=>e.getBoundingClientRect().width'):.2f}px minimum detail zoom", flush=True)
        expect(page.get_by_role('button', name='Zoom out map', exact=True)).to_be_disabled()
        self.assert_payment()
        page.get_by_role('button', name='Fit map', exact=True).click()
        expect(page.get_by_role('button', name='Fit map', exact=True)).to_have_attribute('aria-pressed', 'true')
        expect(page.get_by_role('button', name='Fit map', exact=True)).to_be_focused()
        self.assert_map_fits()
        self.screenshot('map-fit-1366x768')
        page.get_by_role('button', name='Zoom in map', exact=True).click()
        self.assertGreaterEqual(tile.evaluate('e=>e.getBoundingClientRect().width'), 44)
        self.assert_payment()
        tile.click()
        self.assert_payment()
        self.assert_page_fits()
        self.assert_clean()

    def test_fresh_waiting_map_starts_on_mars_and_retains_inspection(self):
        page = self.open_fixture('waiting')
        center = page.locator(f'[data-space-id="{self.fixtures["spaceId"]}"]')
        expect(center).to_have_attribute('tabindex', '0')
        self.assert_tile_visible(center.locator('.board-hex'))
        self.keyboard_to(center)
        page.keyboard.press('End')
        colony = page.locator('[data-space-id="c02"]')
        expect(colony).to_be_focused()
        self.assert_tile_visible(colony.locator('.board-hex'))
        page.get_by_role('button', name='Zoom in map', exact=True).click()
        expect(colony).to_have_attribute('tabindex', '0')
        self.assert_tile_visible(colony.locator('.board-hex'))
        self.assertEqual(self.commands, [])
        self.assert_clean()

    def test_map_keyboard_pans_to_off_mars_and_retains_choices(self):
        page = self.open_fixture()
        self.edit_payment()
        page.locator('.board-tools summary').click()
        rules = page.get_by_role('button', name='Placement rules', exact=True)
        rules.click()
        page.get_by_role('button', name='Close rules reference', exact=True).click()
        expect(rules).to_be_focused()
        self.assert_payment()
        page.locator('.board-navigation').get_by_role('combobox', name='Navigate map').select_option('all')
        page.locator('.board-tools summary').click()
        page.get_by_role('button', name='Show selected space', exact=True).click()
        node = page.locator(f'[data-space-id="{self.fixtures["spaceId"]}"]')
        expect(node).to_be_focused()
        page.keyboard.press('End')
        colony = page.locator('[data-space-id="c02"]')
        expect(colony).to_be_focused()
        self.assert_tile_visible(colony.locator('.board-hex'))
        self.assertGreater(page.locator('.board-pan').evaluate('e=>e.scrollTop'), 0)
        page.keyboard.press('Enter')
        self.assert_payment()
        page.keyboard.press('Home')
        first_id = next(space['id'] for space in self.current['table']['game']['spaces'] if space.get('a9') == 'A1')
        first = page.locator(f'[data-space-id="{first_id}"]')
        expect(first).to_be_focused()
        self.assert_tile_visible(first.locator('.board-hex'))
        page.keyboard.press('Enter')
        expect(page.locator('[data-validation-field="spaceId"]')).to_have_value(first.get_attribute('data-space-id'))
        self.assertEqual(self.commands, [])
        page.keyboard.press('Tab')
        self.assertFalse(page.evaluate("!!document.activeElement.closest('svg')"), 'Tab must leave the roving map without visiting all spaces')
        self.assertEqual(page.locator('[data-space-id][tabindex="0"]').count(), 1)
        self.assert_clean()

    def test_phone_and_moved_map_can_reveal_selection(self):
        page = self.open_fixture()
        self.edit_payment()
        tile = page.locator(f'[data-space-id="{self.fixtures["spaceId"]}"] .board-hex')
        page.locator('[data-panel="board"] .panel-position').select_option('hand')
        page.get_by_role('button', name='Show selected space', exact=True).click()
        self.assert_tile_visible(tile)
        self.assertGreaterEqual(tile.evaluate('e=>e.getBoundingClientRect().width'), 44)
        self.assert_payment()
        page.get_by_role('button', name='Fit map', exact=True).click()
        self.assert_map_fits()
        page.get_by_role('button', name='Zoom in map', exact=True).click()
        page.locator('[data-panel="board"] .panel-position').select_option('players')
        page.get_by_role('button', name='Show selected space', exact=True).click()
        self.assert_tile_visible(tile)
        self.assert_payment()
        for width, height in [(320, 720), (390, 844)]:
            page.set_viewport_size({'width': width, 'height': height})
            page.locator('.mobile-table-nav').get_by_role('button', name='Mars', exact=True).click()
            page.get_by_role('button', name='Show selected space', exact=True).click()
            self.assert_tile_visible(tile)
            self.assertGreaterEqual(tile.evaluate('e=>e.getBoundingClientRect().width'), 44)
            self.assert_page_fits()
            self.screenshot(f'map-readable-{width}x{height}')
            page.get_by_role('button', name='Fit map', exact=True).click()
            self.assert_map_fits()
            page.get_by_role('button', name='Zoom in map', exact=True).click()
            self.assert_payment()
        self.assertEqual(sorted(page.evaluate("JSON.parse(localStorage.getItem('mars-table-layout:v1'))")), ['bottom', 'left', 'order', 'right'])
        self.assert_clean()


if __name__ == '__main__':
    unittest.main(verbosity=2)
