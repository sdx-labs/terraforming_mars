"""Real client + Worker + migrated persistent D1, with synthetic dispatch identities.

No production credentials or games. Only a deliberately lost response is intercepted;
the corresponding write still executes in the actual Worker before exact retry.
"""
import json
import math
import os
from pathlib import Path
import queue
import re
import shutil
import subprocess
import threading
import unittest
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[2]
OUTPUT=Path(os.environ.get('MARS_INTEGRATION_OUTPUT',ROOT/'outputs/browser-integration'))

class MultiplayerBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        OUTPUT.mkdir(parents=True,exist_ok=True)
        cls.log=(OUTPUT/'server.log').open('w')
        cls.server=subprocess.Popen(['node','tests/browser/game-server.mjs'],cwd=ROOT,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=cls.log,text=True)
        cls.addClassCleanup(cls.stop_server)
        cls.messages=queue.Queue()
        def read():
            for line in cls.server.stdout:
                cls.messages.put(json.loads(line))
        threading.Thread(target=read,daemon=True).start()
        ready=cls.messages.get(timeout=30)
        assert ready['kind']=='ready',ready
        cls.base=ready['url'];cls.control_id=0
        cls.playwright=sync_playwright().start();cls.addClassCleanup(cls.playwright.stop)
        cls.browser=cls.playwright.chromium.launch(headless=True,executable_path=os.environ.get('MARS_BROWSER_EXECUTABLE') or shutil.which('chromium'))
        cls.addClassCleanup(cls.browser.close)
        print('Integrated browser:',cls.browser.version,flush=True)

    @classmethod
    def stop_server(cls):
        cls.server.stdin.close()
        try:cls.server.wait(timeout=15)
        except subprocess.TimeoutExpired:
            cls.server.kill();cls.server.wait(timeout=5)
        cls.server.stdout.close();cls.log.close()

    @classmethod
    def control(cls,action,**arguments):
        cls.control_id+=1
        cls.server.stdin.write(json.dumps({'id':cls.control_id,'action':action,**arguments})+'\n');cls.server.stdin.flush()
        response=cls.messages.get(timeout=30)
        assert response['kind']=='control' and response['id']==cls.control_id and 'error' not in response,response
        return response['data']

    def setUp(self):
        self.contexts=[];self.pages={};self.errors=[];self.unexpected=[];self.commands=[];self.drop_actor=None;self.lost=None

    def session(self,actor,route='/'):
        context=self.browser.new_context(viewport={'width':1366,'height':900},extra_http_headers={'x-mars-test-seat':str(actor)})
        self.contexts.append(context);self.addCleanup(context.close)
        page=context.new_page();page.set_default_timeout(10000)
        page.on('pageerror',lambda error:self.errors.append(str(error)))
        def intercept(request_route):
            request=request_route.request
            if urlparse(request.url).netloc!=urlparse(self.base).netloc:
                self.unexpected.append(request.url);request_route.abort();return
            if request.method=='POST' and '/api/rooms' in request.url:
                command=request.post_data_json;self.commands.append({'actor':actor,'body':command})
                if actor==self.drop_actor and command.get('type')=='decision':
                    self.drop_actor=None
                    response=request_route.fetch()
                    self.assertEqual(response.status,200)
                    self.lost=response.json()
                    request_route.abort('connectionreset');return
            request_route.continue_()
        page.route('**/*',intercept)
        page.goto(self.base+route)
        expect(page.locator('.site-header')).to_be_visible()
        self.pages[actor]=page
        return page

    def post(self,page,button,kind=None):
        def matches(response):
            request=response.request
            return request.method=='POST' and '/api/rooms' in request.url and request.post_data_json.get('type')==kind
        with page.expect_response(matches) as pending:button.click()
        response=pending.value
        self.assertEqual(response.status,200,response.text())
        result=response.json()
        expect(page.locator('.retry')).to_have_count(0)
        return result

    def read(self,actor,room_id):
        response=self.pages[actor].request.get(self.base+'/api/rooms/'+room_id)
        self.assertEqual(response.status,200,response.text())
        return response.json()['room']

    def reload_table(self,actor):
        page=self.pages[actor];page.reload()
        expect(page.locator('.table-surface')).to_be_visible()
        expect(page.locator('.sync-state')).to_have_text('Saved and connected')
        return page

    def fill_choice(self,page,prompt,path=()):
        group=page.locator('[data-prompt-path="'+('.'.join(map(str,path)) if path else 'root')+'"]')
        kind=prompt['type']
        if kind in ['initialCards','and']:
            for index,child in enumerate(prompt['options']):self.fill_choice(page,child,path+(index,))
            if kind=='initialCards':
                # Keep a real private hand to verify persistence after restart.
                projects=group.locator('[data-prompt-path="'+'.'.join(map(str,path+(len(prompt['options'])-1,)))+'"]')
                projects.locator('.prompt-card-grid > .prompt-card input:not(:disabled)').first.check()
        elif kind=='card':
            offered=[i for i,c in enumerate(prompt['cards']) if not c.get('isDisabled')]
            self.assertGreaterEqual(len(offered),prompt['min'])
            for index in offered[:prompt['min']]:group.locator('.prompt-card-grid > .prompt-card').nth(index).locator('input').check()
        elif kind in ['space','player','resource']:
            field,values={'space':('spaceId',prompt.get('spaces')),'player':('player',prompt.get('players')),'resource':('resource',prompt.get('include'))}[kind]
            group.locator(f'[data-validation-field="{field}"]').select_option(values[0])
        elif kind=='amount':group.locator('[data-validation-field="amount"]').fill(str(prompt['min']))
        elif kind=='resources':group.locator('[data-validation-field="units.megacredits"]').fill(str(prompt['count']))
        elif kind=='productionToLose':
            left=prompt['payProduction']['cost']
            for key,stock in prompt['payProduction']['units'].items():
                amount=min(left,max(0,stock+(5 if key=='megacredits' else 0)))
                group.locator(f'[data-validation-field="units.{key}"]').fill(str(amount));left-=amount
            self.assertEqual(left,0)
        elif kind in ['payment','projectCard']:
            if kind=='projectCard':
                offered=[(i,c) for i,c in enumerate(prompt['cards']) if not c.get('isDisabled')]
                index,_=min(offered,key=lambda pair:pair[1].get('calculatedCost',0))
                group.locator('.project-option').nth(index).locator('button').first.click()
            money=group.locator('[data-validation-field="payment.megacredits"]')
            for field in group.locator('[data-validation-field^="payment."]').all():
                shortfall=int(money.input_value())-int(money.get_attribute('max'))
                if shortfall<=0:break
                if field.get_attribute('data-validation-field')=='payment.megacredits':continue
                unit=re.search(r'\((\d+) M€ each\)',field.locator('..').inner_text())
                amount=min(int(field.get_attribute('max')),math.ceil(shortfall/(int(unit[1]) if unit else 1)))
                field.fill(str(amount))
        elif kind=='or':
            choices=prompt['options']
            simple=next((i for i,p in enumerate(choices) if p['type']=='option'),prompt.get('initialIdx',0))
            # Original option order is explicit in this unfiltered fixture.
            group.locator('.action-options > button').nth(simple).click()
            self.fill_choice(page,choices[simple],path+(simple,))
        elif kind!='option':self.fail('Choose a deliberate UI response for '+kind)

    def test_six_seats_save_retry_restart_archive_restore_and_delete(self):
        title='Six-session integration table'
        host=self.session(0)
        host.get_by_role('button',name='Create a table',exact=True).click()
        host.get_by_label('Table name',exact=True).fill(title)
        host.get_by_label('Your name',exact=True).fill('Browser Player 1')
        expect(host.get_by_role('combobox',name='Players',exact=True)).to_have_value('6')
        expect(host.get_by_label('Prelude',exact=True)).to_be_checked()
        for actor in range(1,6):
            host.get_by_label(f'Player {actor+1} name',exact=True).fill(f'Browser Player {actor+1}')
            host.get_by_label(f'Player {actor+1} email',exact=True).fill(f'browser-player{actor}@example.com')
        room=self.post(host,host.get_by_role('button',name='Create private table',exact=True))['room']
        room_id=room['id'];route='/#/table/'+room_id
        for actor in range(1,6):
            page=self.session(actor,route)
            room=self.post(page,page.get_by_role('button',name='Join your seat',exact=True),'join')['room']
            self.assertEqual(room['joinedCount'],actor+1)
            expect(page.locator('.table-management')).to_have_count(0)
        expect(host.get_by_role('button',name='Start game',exact=True)).to_be_enabled(timeout=10000)
        room=self.post(host,host.get_by_role('button',name='Start game',exact=True),'start')['room']
        views=[]
        for actor in range(6):
            self.reload_table(actor);views.append(self.read(actor,room_id))
        self.assertEqual(len({r['table']['seatId'] for r in views}),6)
        self.assertEqual(len({c['name'] for r in views for c in r['table']['offers']['projects']}),60)
        for actor,view in enumerate(views):
            self.assertEqual(sum(bool(s['yours']) for s in view['seats']),1)
            encoded=json.dumps(view)
            for other,private in enumerate(views):
                if other!=actor:
                    for card in private['table']['offers']['projects']:self.assertNotIn(json.dumps(card['name']),encoded)
            for key in ['journal','randomState','creationHash','receipts','hostId','userId']:self.assertNotIn('"'+key+'"',encoded)
        print('Six joined identities and 60 private starting projects verified.',flush=True)
        outsider=self.session('outsider',route)
        expect(outsider.locator('.error-banner')).to_be_visible()
        expect(outsider.locator('.table-surface')).to_have_count(0)
        self.assertEqual(outsider.request.get(self.base+'/api/rooms/'+room_id).status,403)

        # The server saves the choice, but the first browser receives no response.
        host=self.reload_table(0);self.fill_choice(host,views[0]['table']['decision'])
        self.drop_actor=0;host.locator('.confirm').click()
        expect(host.get_by_role('button',name='Retry last request',exact=True)).to_be_enabled()
        saved=self.control('summary',roomId=room_id)
        self.assertEqual(saved['decisions'],1)
        retry=self.post(host,host.get_by_role('button',name='Retry last request',exact=True),'decision')
        self.assertTrue(retry['duplicate'])
        self.assertEqual(retry['acceptedRevision'],self.lost['acceptedRevision'])
        self.assertEqual(self.control('summary',roomId=room_id),saved)
        written=[c['body'] for c in self.commands if c['actor']==0 and c['body'].get('type')=='decision']
        self.assertEqual(written[0],written[1])
        for actor in range(1,6):
            page=self.reload_table(actor);view=self.read(actor,room_id)
            self.fill_choice(page,view['table']['decision'])
            self.post(page,page.locator('.confirm'),'decision')
        self.assertEqual(self.control('summary',roomId=room_id)['decisions'],6)
        for actor in range(6):self.assertGreaterEqual(len(self.read(actor,room_id)['table']['hand']),1)
        for _ in range(2):
            for actor in range(6):
                view=self.read(actor,room_id)
                if view['table']['decision'] is not None:break
            else:self.fail('Expected a live follow-up choice')
            page=self.reload_table(actor)
            self.fill_choice(page,view['table']['decision'])
            self.post(page,page.locator('.confirm'),'decision')
        saved=self.control('summary',roomId=room_id)
        self.assertEqual(saved['decisions'],8);self.assertFalse(saved['finished'])
        print('Eight real decisions accepted; lost-response retry added no duplicate.',flush=True)

        host=self.reload_table(0);host.locator('.table-management summary').click()
        host.get_by_role('button',name='Archive game',exact=True).click()
        self.post(host,host.get_by_role('button',name='Confirm archive',exact=True),'archive')
        archived=self.control('summary',roomId=room_id)
        self.assertTrue(archived['archived']);self.assertEqual(archived['savedGameHash'],saved['savedGameHash'])
        host.locator('.site-header').get_by_role('button',name='All tables',exact=True).click()
        expect(host.locator('.room-card')).to_have_count(0)
        host.get_by_role('button',name='Archived games',exact=True).click()
        host.locator('.room-card').filter(has_text=title).click()
        host.locator('.table-management summary').click()
        self.post(host,host.get_by_role('button',name='Restore game',exact=True),'restore')
        restored=self.control('summary',roomId=room_id)
        self.assertFalse(restored['archived']);self.assertEqual(restored['savedGameHash'],saved['savedGameHash'])

        before=[self.read(actor,room_id)['table'] for actor in range(6)]
        private_cards=sum(len(table['hand']) for table in before)
        self.assertGreaterEqual(private_cards,5)
        for context in self.contexts:context.close()
        self.contexts=[];self.pages={}
        self.assertEqual(self.control('restart')['restarts'],1)
        self.assertEqual(self.control('summary',roomId=room_id),restored)
        for actor in range(6):
            page=self.session(actor)
            page.locator('.room-card').filter(has_text=title).click()
            expect(page.locator('.table-surface')).to_be_visible()
            self.assertEqual(self.read(actor,room_id)['table'],before[actor])
        self.pages[0].screenshot(path=str(OUTPUT/'six-seat-resume.png'),full_page=True)
        print('All six fresh browser sessions resumed identical saved projections after Worker restart.',flush=True)

        host=self.pages[0];host.locator('.table-management summary').click()
        host.get_by_role('button',name='Delete game',exact=True).click()
        deletion=host.get_by_role('button',name='Delete permanently',exact=True)
        expect(deletion).to_be_disabled()
        host.get_by_label('Type the table name to confirm',exact=True).fill(title)
        self.post(host,deletion,'delete')
        tombstone=self.control('summary',roomId=room_id)
        self.assertTrue(tombstone['deleted']);self.assertEqual(tombstone['seats'],0);self.assertEqual(tombstone['decisions'],0)
        for actor in range(6):
            response=self.pages[actor].request.get(self.base+'/api/rooms/'+room_id)
            self.assertEqual(response.status,404)
            self.assertEqual(self.pages[actor].request.get(self.base+'/api/rooms').json()['rooms'],[])
        self.assertEqual(self.errors,[]);self.assertEqual(self.unexpected,[])
        (OUTPUT/'evidence.json').write_text(json.dumps({'browser':self.browser.version,'seats':6,'privateStartingProjects':60,
            'acceptedDecisions':saved['decisions'],'exactRetryDeduplicated':True,'unfinishedArchiveRestore':True,
            'workerRestarts':1,'freshBrowserResumes':6,'privateCardsResumed':private_cards,'unfinishedDeletion':True,'externalRequests':len(self.unexpected)},indent=2))

if __name__=='__main__':unittest.main(verbosity=2)
