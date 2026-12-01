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
import time
import unittest
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect, Error as PlaywrightError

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

    def session(self,actor,route='/',response_observer=None):
        context=self.browser.new_context(viewport={'width':1366,'height':900},extra_http_headers={'x-mars-test-seat':str(actor)})
        self.contexts.append(context);self.addCleanup(context.close)
        page=context.new_page();page.set_default_timeout(10000)
        page.on('pageerror',lambda error:self.errors.append(str(error)))
        if response_observer is not None:page.on('response',response_observer)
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

    def fill_recorded_choice(self,page,prompt,response,table,path=()):
        """Enter a legal transcript with native controls, including original grouped option indices."""
        group=page.locator('[data-prompt-path="'+('.'.join(map(str,path)) if path else 'root')+'"]')
        kind=prompt['type'];self.assertEqual(response['type'],kind)
        if kind in ['initialCards','and']:
            for index,(child,value) in enumerate(zip(prompt['options'],response['responses'],strict=True)):
                self.fill_recorded_choice(page,child,value,table,path+(index,))
        elif kind=='or':
            index=response['index'];child=prompt['options'][index];title=child.get('title','')
            if not isinstance(title,str):
                data=title.get('data',[])
                def substitution(match):
                    item=data[int(match[1])]
                    return next((p['name'] for p in table['players'] if p['color']==item['value']),str(item['value'])) if item['type']==2 else str(item['value'])
                title=re.sub(r'\$\{(\d+)\}',substitution,title.get('message',''))
            options=group.locator(':scope > .action-options, :scope > .turn-action-groups')
            options.get_by_role('button',name=title or child.get('buttonLabel') or f'Choice {index+1}',exact=True).click()
            self.fill_recorded_choice(page,child,response['response'],table,path+(index,))
        elif kind=='card':
            for index,card in enumerate(prompt['cards']):
                field=group.locator('.prompt-card-grid > .prompt-card').nth(index).locator('input')
                if field.get_attribute('type')=='checkbox' and field.is_checked():field.uncheck()
            # Selection order is part of the accepted response (notably Prelude setup).
            for name in response['cards']:
                index=next(i for i,c in enumerate(prompt['cards']) if c['name']==name)
                group.locator('.prompt-card-grid > .prompt-card').nth(index).locator('input').check()
        elif kind in ['payment','projectCard']:
            if kind=='projectCard':
                index=next(i for i,c in enumerate(prompt['cards']) if c['name']==response['card'])
                group.locator('.project-options > .project-option').nth(index).locator('button').first.click()
            group.get_by_label('Use M€ for the remainder',exact=True).uncheck()
            for field in group.locator('[data-validation-field^="payment."]').all():
                key=field.get_attribute('data-validation-field').split('.')[1]
                field.fill(str(response['payment'][key]))
        elif kind in ['space','player','resource']:
            field={'space':'spaceId','player':'player','resource':'resource'}[kind]
            group.locator(f'[data-validation-field="{field}"]').select_option(response[field])
        elif kind=='amount':group.locator('[data-validation-field="amount"]').fill(str(response['amount']))
        elif kind in ['resources','productionToLose']:
            for key,amount in response['units'].items():group.locator(f'[data-validation-field="units.{key}"]').fill(str(amount))
        elif kind!='option':self.fail('Unsupported recorded UI response: '+kind)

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

    def test_solo_presets_reach_deadline_keep_results_and_start_rematch(self):
        evidence=[]
        for actor,(prelude,solo_tr) in enumerate([(False,False),(False,True),(True,False),(True,True)],start=1):
            label=('Prelude' if prelude else 'Base')+' '+('63 TR' if solo_tr else 'terraform')
            with self.subTest(preset=label):
                page=self.session(actor)
                page.get_by_role('button',name='Create a table',exact=True).click()
                page.get_by_label('Table name',exact=True).fill('Solo integration '+label)
                page.get_by_label('Your name',exact=True).fill('Solo Browser Player')
                page.get_by_role('combobox',name='Players',exact=True).select_option('1')
                page.get_by_label('Prelude',exact=True).set_checked(prelude)
                page.get_by_label('63 TR objective',exact=True).set_checked(solo_tr)
                expect(page.get_by_label('Corporate Era',exact=True)).to_be_checked()
                expect(page.get_by_label('Corporate Era',exact=True)).to_be_disabled()
                deadline=12 if prelude else 14
                expect(page.locator('.create-panel .notice')).to_contain_text(str(deadline)+' generations')
                room=self.post(page,page.get_by_role('button',name='Create private table',exact=True))['room']
                room_id=room['id'];settings=room['settings']
                self.assertEqual(room['playerCount'],1)
                self.assertEqual(settings,{'prelude':prelude,'corporateEra':True,'drafting':False,'soloTR':solo_tr})
                room=self.post(page,page.get_by_role('button',name='Start game',exact=True),'start')['room']
                passed=[];research=[];decisions=0;paused=False
                while room['table']['game']['phase']!='end':
                    table=room['table'];game=table['game'];prompt=table['decision']
                    self.assertLess(decisions,50,'Unexpected solo decision loop')
                    self.assertIsNotNone(prompt)
                    self.assertEqual(game['lastSoloGeneration'],deadline)
                    expect(page.locator('.generation-track')).to_contain_text(f"Generation {game['generation']} / {deadline}")
                    expect(page.locator('.decision-fields')).to_be_enabled()
                    expect(page.locator('[data-prompt-path="root"]')).to_have_class(re.compile(r'\bprompt-'+prompt['type']+r'\b'))
                    passing=prompt['type']=='or' and any(child.get('title')=='Pass for this generation' for child in prompt['options'])
                    if passing:
                        # Choose the named action: the interface groups options without changing their server indices.
                        pass_button=page.locator('.action-options').get_by_role('button',name='Pass for this generation',exact=True)
                        pass_button.click()
                        passed.append(game['generation'])
                        if game['generation']==deadline:
                            expect(page.locator('.generation-track')).to_contain_text('Final generation')
                        if game['generation']==2:
                            saved=self.control('summary',roomId=room_id)
                            page.locator('.table-management summary').click()
                            pause=self.post(page,page.get_by_role('button',name='Pause table',exact=True),'pause')['room']
                            self.assertEqual(pause['status'],'paused')
                            expect(page.locator('.confirm')).to_be_disabled()
                            expect(page.locator('.action-region')).to_contain_text('Table paused by the host')
                            self.assertEqual(self.control('summary',roomId=room_id)['savedGameHash'],saved['savedGameHash'])
                            resume=self.post(page,page.get_by_role('button',name='Resume table',exact=True),'pause')['room']
                            self.assertEqual(resume['status'],'playing')
                            self.assertEqual(resume['table']['decision'],prompt)
                            self.assertEqual(resume['table']['hand'],table['hand'])
                            self.assertEqual(self.control('summary',roomId=room_id)['savedGameHash'],saved['savedGameHash'])
                            expect(pass_button).to_have_attribute('aria-pressed','true')
                            page.locator('.table-management summary').click()
                            paused=True
                    else:
                        if game['phase']=='research' and game['generation']>1:research.append(game['generation'])
                        self.fill_choice(page,prompt)
                    room=self.post(page,page.locator('.confirm'),'decision')['room'];decisions+=1
                self.assertEqual(passed,list(range(1,deadline+1)))
                self.assertEqual(research,list(range(2,deadline+1)))
                self.assertTrue(paused);self.assertEqual(room['status'],'finished')
                self.assertFalse(room['table']['game']['soloWin'])
                self.assertEqual(room['table']['game']['generation'],deadline)
                expect(page.locator('.results h2')).to_have_text('Solo objective not reached')
                expect(page.locator('.results .solo-objective-progress')).to_contain_text('by generation '+str(deadline))
                expect(page.locator('.results [data-goal="tr"]')).to_have_count(1 if solo_tr else 0)
                expect(page.locator('.results [data-goal="oxygen"]')).to_have_count(0 if solo_tr else 1)
                player=room['table']['players'][0];score=player['score']
                score_parts=[score[key] for key in ['terraformRating','victoryPoints','greenery','city','milestones','awards']]
                self.assertEqual(score['total'],sum(score_parts))
                self.assertEqual(page.locator('.results tbody td').all_text_contents(),[str(n) for n in [score['total'],*score_parts,player['resources']['megacredits']]])
                completed=self.control('summary',roomId=room_id)
                self.assertTrue(completed['finished']);self.assertEqual(completed['decisions'],decisions)
                page.screenshot(path=str(OUTPUT/('solo-'+str(actor)+'-results.png')),full_page=True)

                # A fresh browser must reconstruct the finished game; rematch creates a separate lobby.
                page.context.close();page=self.session(actor,'/#/table/'+room_id)
                expect(page.locator('.results h2')).to_have_text('Solo objective not reached')
                self.assertEqual(self.read(actor,room_id)['table'],room['table'])
                rematch=self.post(page,page.get_by_role('button',name='New game with these players',exact=True),'rematch')['room']
                self.assertNotEqual(rematch['id'],room_id);self.assertEqual(rematch['status'],'lobby')
                self.assertEqual(rematch['settings'],settings);self.assertEqual(rematch['playerCount'],1)
                self.assertEqual(rematch['joinedCount'],1);self.assertIsNone(rematch.get('table'))
                self.assertEqual(self.control('summary',roomId=room_id),completed)
                expect(page).to_have_url(self.base+'/#/table/'+rematch['id'])
                new_game=self.post(page,page.get_by_role('button',name='Start game',exact=True),'start')['room']
                self.assertEqual(new_game['table']['game']['generation'],1)
                self.assertEqual(new_game['table']['decision']['type'],'initialCards')
                self.assertEqual(self.control('summary',roomId=rematch['id'])['decisions'],0)
                self.assertEqual(self.control('summary',roomId=room_id),completed)
                expect(page.get_by_role('heading',name='Choose your starting cards',exact=True)).to_be_visible()
                evidence.append({'preset':label,'deadline':deadline,'acceptedDecisions':decisions,'passedGenerations':passed,
                    'researchGenerations':research,'outcome':'loss','pauseRetainedChoice':True,'freshBrowserResult':True,
                    'separateRematchStarted':True,'completedGameUnchanged':True})
                print(label+': complete loss, fresh results and independent rematch verified.',flush=True)
                page.context.close()
        self.assertEqual(len(evidence),4);self.assertEqual(self.errors,[]);self.assertEqual(self.unexpected,[])
        (OUTPUT/'solo-evidence.json').write_text(json.dumps({'browser':self.browser.version,'presets':evidence,'externalRequests':len(self.unexpected)},indent=2))

    def submit_saved_command(self,page,room_id,saved,label,choice=None,button=None,kind='decision'):
        """Honor the real throttle while checking the exact command and unchanged rejected save."""
        def matches(response):
            request=response.request
            return request.method=='POST' and request.url==self.base+'/api/rooms/'+room_id and request.post_data_json.get('type')==kind
        with page.expect_response(matches) as pending:(button if button is not None else page.locator('.confirm')).click()
        response=pending.value;sent=response.request.post_data_json
        self.assertEqual(sent['expectedRevision'],saved['revision'])
        if choice is not None:self.assertEqual(sent['response'],choice)
        throttled=response.status==429
        if throttled:
            self.assertEqual(self.control('summary',roomId=room_id),saved)
            delay=int(response.headers['retry-after'])
            self.assertGreaterEqual(delay,1);self.assertLessEqual(delay,60)
            print(f'{label}: honoring the real {delay}s replay-budget wait before exact UI retry.',flush=True)
            retry=page.get_by_role('button',name='Retry last request',exact=True)
            expect(retry).to_be_enabled(timeout=65000)
            result=self.post(page,retry,kind)
            self.assertEqual(self.commands[-1]['body'],sent)
        else:
            self.assertEqual(response.status,200,response.text());result=response.json()
        self.assertFalse(result['duplicate'])
        return result,throttled

    def play_recorded_winner(self,actor,preset,expected_score,expected_final_placements):
        fixture=json.loads((ROOT/'tests/fixtures/solo-winners'/f'{preset}.json').read_text())
        solo_tr=fixture['manifest']['settings']['soloTR']
        deadline=12 if fixture['manifest']['settings']['prelude'] else 14
        expected_oxygen=3 if solo_tr else 14
        room_id=self.control('seedSoloWinner',preset=preset,actor=actor)['roomId']
        self.assertEqual(self.control('summary',roomId=room_id)['decisions'],0)
        page=self.session(actor,'/#/table/'+room_id)
        expect(page.get_by_role('heading',name='Choose your starting cards',exact=True)).to_be_visible()
        room=self.read(actor,room_id);finals=0;throttles=0;pending_goal=False
        self.assertEqual(room['settings']['soloTR'],solo_tr)
        for index,choice in enumerate(fixture['inputs']):
            table=room['table'];game=table['game']
            self.assertEqual(table['decisionSequence'],index)
            expect(page.locator('.decision-fields')).to_be_enabled()
            self.fill_recorded_choice(page,table['decision'],choice,table)
            saved=self.control('summary',roomId=room_id)
            if not solo_tr and game['phase']=='action' and [game[k] for k in ['oxygen','temperature','oceans']]==[14,8,9]:
                pending_goal=True
                self.assertNotIn('soloWin',game)
                expect(page.locator('.results')).to_have_count(0)
                expect(page.locator('.generation-track')).to_contain_text('Goal currently met')
                before=len(self.commands)
                page.locator('.table-view-nav').get_by_role('button',name='Objectives',exact=True).click()
                progress=page.locator('.solo-objective-progress')
                expect(progress).to_contain_text('Goal currently met. Solo play continues through generation '+str(deadline))
                expect(progress.locator('[data-goal="tr"]')).to_have_count(0)
                for goal,value in [('oxygen','14% / 14%'),('temperature','8°C / +8°C'),('oceans','9 / 9')]:
                    expect(progress.locator(f'[data-goal="{goal}"]')).to_contain_text(value)
                page.locator('.table-view-nav').get_by_role('button',name='Mars',exact=True).click()
                self.assertEqual(len(self.commands),before)
            final=game['phase']=='production'
            if final:
                finals+=1
                self.assertEqual(table['players'][0]['terraformRating'],expected_score[0])
                self.assertEqual(game['oxygen'],expected_oxygen)
                self.assertNotIn('soloWin',game)
                expect(page.locator('.results')).to_have_count(0)
                expect(page.locator('.generation-track')).to_contain_text('Final greenery')
                expect(page.locator('.final-greenery-note')).to_contain_text('does not raise oxygen or TR')
                # Preserve this real final choice through the user's adjustable workspace.
                before=len(self.commands)
                page.locator('[data-panel="action"] .panel-position').select_option('hand')
                divider=page.locator('.divider-bottom');divider.focus();divider.press('ArrowUp')
                page.locator('[data-panel="action"] .panel-position').select_option('action')
                page.get_by_role('button',name='Solo rules',exact=True).click()
                expect(page.locator('.reference-panel')).to_be_visible()
                page.get_by_role('button',name='Close rules reference',exact=True).click()
                expect(page.locator('[data-validation-field="spaceId"]')).to_have_value(choice['response']['spaceId'])
                self.assertEqual(len(self.commands),before)
                page.screenshot(path=str(OUTPUT/f'winning-{preset}-final-greenery.png'),full_page=True)
            result,throttled=self.submit_saved_command(page,room_id,saved,preset,choice)
            throttles+=int(throttled);room=result['room']
            self.assertEqual(room['table']['decisionSequence'],index+1)
            if final:
                self.assertEqual(room['table']['game']['oxygen'],game['oxygen'])
                self.assertEqual(room['table']['players'][0]['terraformRating'],table['players'][0]['terraformRating'])
                self.assertEqual(room['table']['players'][0]['resources']['plants'],table['players'][0]['resources']['plants']-8)
                if not solo_tr:self.assertEqual(room['table']['players'][0]['resources']['steel'],table['players'][0]['resources']['steel']+1)
                self.assertEqual(room['table']['players'][0]['score']['greenery'],table['players'][0]['score']['greenery']+1)
        self.assertEqual(finals,expected_final_placements);self.assertEqual(room['status'],'finished')
        self.assertIs(room['table']['game']['soloWin'],True)
        self.assertEqual(room['table']['game']['generation'],deadline)
        player=room['table']['players'][0];score=player['score']
        self.assertEqual([score[k] for k in ['terraformRating','greenery','victoryPoints','city','milestones','awards','total']],expected_score)
        expect(page.locator('.results h2')).to_have_text('Solo objective achieved')
        if solo_tr:
            expect(page.locator('.results [data-goal="tr"]')).to_contain_text('63 / 63 TR')
            expect(page.locator('.results [data-goal="oxygen"]')).to_have_count(0)
        else:
            self.assertTrue(pending_goal)
            self.assertLess(player['terraformRating'],63,'This fixture must prove the distinct full-terraforming objective')
            self.assertEqual([room['table']['game'][k] for k in ['oxygen','temperature','oceans']],[14,8,9])
            expect(page.locator('.results [data-goal="tr"]')).to_have_count(0)
            for goal,value in [('oxygen','14% / 14%'),('temperature','8°C / +8°C'),('oceans','9 / 9')]:
                expect(page.locator(f'.results [data-goal="{goal}"]')).to_contain_text(value)
        self.assertEqual(page.locator('.results tbody td').all_text_contents(),[str(n) for n in [score['total'],score['terraformRating'],score['victoryPoints'],score['greenery'],score['city'],score['milestones'],score['awards'],player['resources']['megacredits']]])
        page.screenshot(path=str(OUTPUT/f'winning-{preset}-results.png'),full_page=True)
        summary=self.control('summary',roomId=room_id)
        self.assertEqual(summary['decisions'],len(fixture['inputs']));self.assertTrue(summary['finished'])
        page.context.close();page=self.session(actor,'/#/table/'+room_id)
        expect(page.locator('.results h2')).to_have_text('Solo objective achieved')
        self.assertEqual(self.read(actor,room_id)['table'],room['table'])
        self.assertEqual(self.control('summary',roomId=room_id),summary)
        print(f'{preset}: {len(fixture["inputs"])} UI decisions, solo win and {score["total"]} VP verified.',flush=True)
        page.context.close()
        return {'preset':preset,'objective':'63 TR' if solo_tr else 'terraform','acceptedDecisions':len(fixture['inputs']),
            'finalGreeneryPlacements':finals,'finalOxygen':expected_oxygen,'finalTR':score['terraformRating'],'score':score['total'],
            'finalChoiceSurvivedPanelChanges':True if finals else None,'goalMetBeforeCompletionObserved':pending_goal if not solo_tr else None,
            'freshBrowserResult':True,'budgetRetries':throttles}

    def record_winners(self,name,evidence):
        self.assertEqual(len(evidence),2);self.assertEqual(self.errors,[]);self.assertEqual(self.unexpected,[])
        (OUTPUT/name).write_text(json.dumps({'browser':self.browser.version,'presets':evidence,
            'initialDeals':'deterministic synthetic fixtures with empty journals','externalRequests':len(self.unexpected)},indent=2))

    def test_winning_solo_games_play_every_decision_and_final_greenery(self):
        evidence=[]
        for actor,preset in [(0,'base'),(5,'prelude')]:
            with self.subTest(preset=preset):evidence.append(self.play_recorded_winner(actor,preset,[63,4,-2,0,0,0,65],1))
        self.record_winners('winning-solo-evidence.json',evidence)

    def test_winning_terraform_solo_completes_all_tracks_below_63_tr(self):
        evidence=[]
        for actor,preset,score,finals in [(1,'terraform-base',[56,14,0,0,0,0,70],0),(4,'terraform-prelude',[58,15,-1,0,0,0,72],1)]:
            with self.subTest(preset=preset):evidence.append(self.play_recorded_winner(actor,preset,score,finals))
        self.record_winners('terraform-winning-evidence.json',evidence)

    def test_y_six_player_drafting_passes_both_directions_and_resumes_saved_pick(self):
        title='Six-seat research drafting';latest={};room_id=None;counts=[0]*6;throttles=0
        def observer(actor):
            def observed(response):
                if room_id is None or response.request.method!='GET' or response.status!=200 or response.url.split('?')[0]!=self.base+'/api/rooms/'+room_id:return
                try:view=response.json().get('room')
                except (PlaywrightError,ValueError):return
                if view and view['revision']>=latest.get(actor,{}).get('revision',-1):latest[actor]=view
            return observed
        def synchronized(actor,revision):
            page=self.pages[actor];page.bring_to_front();deadline=time.monotonic()+90
            while latest.get(actor,{}).get('revision',-1)<revision and time.monotonic()<deadline:page.wait_for_timeout(100)
            self.assertEqual(latest[actor]['revision'],revision)
            return latest[actor]
        def names(cards):return [c if isinstance(c,str) else c['name'] for c in cards]
        def private_packs(views,packs):
            self.assertEqual(len(set(name for pack in packs for name in pack)),sum(map(len,packs)))
            for actor,view in enumerate(views):
                encoded=json.dumps(view)
                for other,pack in enumerate(packs):
                    if other!=actor:
                        for name in pack:self.assertNotIn(json.dumps(name),encoded)

        host=self.session(0,response_observer=observer(0))
        host.get_by_role('button',name='Create a table',exact=True).click()
        host.get_by_label('Table name',exact=True).fill(title)
        host.get_by_label('Your name',exact=True).fill('Browser Player 1')
        host.get_by_label('Beginner corporations for the crew',exact=True).check()
        expect(host.get_by_label('Prelude',exact=True)).not_to_be_checked()
        expect(host.get_by_label('Prelude',exact=True)).to_be_disabled()
        host.get_by_label('Corporate Era',exact=True).uncheck()
        host.get_by_label('Research drafting',exact=True).check()
        for actor in range(1,6):
            host.get_by_label(f'Player {actor+1} name',exact=True).fill(f'Browser Player {actor+1}')
            host.get_by_label(f'Player {actor+1} email',exact=True).fill(f'browser-player{actor}@example.com')
        room=self.post(host,host.get_by_role('button',name='Create private table',exact=True))['room']
        room_id=room['id'];latest[0]=room;route='/#/table/'+room_id
        self.assertEqual(room['settings'],{'prelude':False,'corporateEra':False,'drafting':True,'soloTR':False})
        self.assertTrue(all(seat['beginner'] for seat in room['seats']))
        for actor in range(1,6):
            page=self.session(actor,route,response_observer=observer(actor))
            room=self.post(page,page.get_by_role('button',name='Join your seat',exact=True),'join')['room'];latest[actor]=room
        expect(host.get_by_role('button',name='Start game',exact=True)).to_be_enabled(timeout=65000)
        room=self.post(host,host.get_by_role('button',name='Start game',exact=True),'start')['room'];latest[0]=room
        colors=[s['color'] for s in room['seats']]
        initial=[synchronized(actor,room['revision']) for actor in range(6)]
        self.assertEqual(room['table']['game']['phase'],'action')
        private_packs(initial,[names(view['table']['hand']) for view in initial])
        for actor,view in enumerate(initial):
            own=next(p for p in view['table']['players'] if p['color']==colors[actor])
            self.assertEqual(len(view['table']['hand']),10);self.assertEqual(own['resources']['megacredits'],42)
            self.assertEqual(set(own['production'].values()),{1})

        def act(actor,choice):
            nonlocal room,throttles
            current=synchronized(actor,room['revision']);page=self.pages[actor]
            expect(page.locator('.decision-fields')).to_be_enabled(timeout=65000)
            self.fill_recorded_choice(page,current['table']['decision'],choice,current['table'])
            saved=self.control('summary',roomId=room_id)
            result,throttled=self.submit_saved_command(page,room_id,saved,'six-player drafting',choice)
            room=result['room'];latest[actor]=room;throttles+=int(throttled);counts[actor]+=1
            self.assertEqual(room['table']['decisionSequence'],counts[actor])
            self.assertEqual(self.commands[-1]['actor'],actor)
            return room

        for generation in [2,3]:
            while room['table']['game']['generation']<generation:
                actor=colors.index(room['progress']['waitingFor'][0]['color'])
                current=synchronized(actor,room['revision']);prompt=current['table']['decision']
                index=next(i for i,p in enumerate(prompt['options']) if p['type']=='option' and p['title']=='Pass for this generation')
                act(actor,{'type':'or','index':index,'response':{'type':'option'}})
            self.assertEqual(room['table']['game']['phase'],'drafting')
            self.assertEqual(room['table']['game']['firstColor'],colors[generation-1])
            drafted=[[] for _ in range(6)];previous=None
            for size in [4,3,2]:
                views=[synchronized(actor,room['revision']) for actor in range(6)]
                packs=[names(view['table']['decision']['cards']) for view in views]
                self.assertEqual([len(pack) for pack in packs],[size]*6);private_packs(views,packs)
                if previous is not None:
                    for actor in range(6):
                        source=(actor+(-1 if generation==2 else 1))%6
                        self.assertEqual(packs[actor],previous[source][1:])
                if generation==3 and size==4:self.pages[5].screenshot(path=str(OUTPUT/'draft-generation-three.png'),full_page=True)
                for actor in range(6):
                    drafted[actor].append(packs[actor][0]);act(actor,{'type':'card','cards':[packs[actor][0]]})
                    if actor<5:
                        self.assertTrue(room['table']['draftPickSaved']);self.assertIsNone(room['table']['decision']);self.assertIsNone(room['table']['promptId'])
                        expect(self.pages[actor].locator('.waiting')).to_contain_text('Draft pick saved')
                        expect(self.pages[actor].locator('.confirm')).to_have_count(0)
                    if generation==2 and size==4 and actor==0:
                        saved=self.control('summary',roomId=room_id)
                        before=[synchronized(i,room['revision'])['table'] for i in range(6)]
                        for other in range(1,6):self.assertNotIn(json.dumps(packs[0][0]),json.dumps(before[other]))
                        for context in self.contexts:context.close()
                        self.contexts=[];self.pages={};latest={}
                        self.control('restart');self.assertEqual(self.control('summary',roomId=room_id),saved)
                        for i in range(6):
                            self.session(i,route,response_observer=observer(i))
                            self.assertEqual(synchronized(i,room['revision'])['table'],before[i])
                        expect(self.pages[0].locator('.waiting')).to_contain_text('Draft pick saved')
                        self.pages[0].screenshot(path=str(OUTPUT/'draft-saved-pick-resume.png'),full_page=True)
                previous=packs
                if size==2:
                    for actor in range(6):drafted[actor].append(packs[(actor+(-1 if generation==2 else 1))%6][1])
            self.assertEqual(room['table']['game']['phase'],'research')
            research=[synchronized(actor,room['revision']) for actor in range(6)]
            offered=[names(view['table']['decision']['cards']) for view in research]
            self.assertEqual(offered,drafted);private_packs(research,offered)
            for actor in range(6):
                current=synchronized(actor,room['revision'])
                before=next(p for p in current['table']['players'] if p['color']==colors[actor])
                act(actor,{'type':'card','cards':[offered[actor][0]]})
                self.assertEqual(names(room['table']['hand']),names(current['table']['hand'])+[offered[actor][0]])
                own=next(p for p in room['table']['players'] if p['color']==colors[actor])
                self.assertEqual(own['resources']['megacredits'],before['resources']['megacredits']-3)
                self.assertEqual(own['resources']['megacredits'],60 if generation==2 else 78)
            self.assertEqual(room['table']['game']['phase'],'action')
            print(f'Six-player generation {generation}: all private packs passed {"forward" if generation==2 else "backward"}; four offers and one purchase per seat verified.',flush=True)
        final=[synchronized(actor,room['revision']) for actor in range(6)]
        private_packs(final,[names(view['table']['hand']) for view in final])
        self.assertEqual([len(view['table']['hand']) for view in final],[12]*6)
        self.assertEqual(counts,[10]*6);self.assertEqual(self.control('summary',roomId=room_id)['decisions'],60)
        self.assertEqual(self.errors,[]);self.assertEqual(self.unexpected,[])
        (OUTPUT/'drafting-evidence.json').write_text(json.dumps({'browser':self.browser.version,'seats':6,
            'acceptedDecisions':60,'decisionsBySeat':counts,'draftGenerations':[2,3],'draftDirections':['next seat','previous seat'],
            'explicitDraftPicks':36,'automaticFinalCards':12,'researchPurchases':12,'finalPrivateHandCards':72,
            'workerRestarts':1,'freshBrowserResumes':6,'savedPickLockedAfterRestart':True,
            'budgetRetries':throttles,'externalRequests':len(self.unexpected)},indent=2))

    def test_z_complete_six_player_game_scores_restart_and_rematch(self):
        fixture=json.loads((ROOT/'tests/fixtures/multiplayer/complete-six.json').read_text())
        room_id=self.control('seedSixPlayerGame')['roomId']
        self.assertEqual(self.control('summary',roomId=room_id)['decisions'],0)
        latest={};initial=[]
        for actor in range(6):
            page=self.session(actor,'/#/table/'+room_id)
            def observed(response,actor=actor):
                if response.request.method!='GET' or response.status!=200 or response.url.split('?')[0]!=self.base+'/api/rooms/'+room_id:return
                try:room=response.json().get('room')
                except (PlaywrightError,ValueError):return # Native focus can cancel an older poll.
                if room and room['revision']>=latest.get(actor,{}).get('revision',-1):latest[actor]=room
            page.on('response',observed)
            expect(page.get_by_role('heading',name='Choose your starting cards',exact=True)).to_be_visible()
            latest[actor]=self.read(actor,room_id);initial.append(latest[actor])
            self.assertEqual(latest[actor]['table']['seatId'],fixture['manifest']['seats'][actor]['id'])
            self.assertTrue(latest[actor]['table']['game']['extendedTable'])
            if actor:expect(page.locator('.table-management')).to_have_count(0)
        self.assertEqual(len({c['name'] for room in initial for c in room['table']['offers']['projects']}),60)
        for actor,room in enumerate(initial):
            encoded=json.dumps(room)
            for other,view in enumerate(initial):
                if other!=actor:
                    for card in view['table']['offers']['projects']:self.assertNotIn(json.dumps(card['name']),encoded)

        def synchronized(actor,revision):
            page=self.pages[actor];page.bring_to_front()
            deadline=time.monotonic()+90
            while latest[actor]['revision']<revision and time.monotonic()<deadline:page.wait_for_timeout(100)
            self.assertEqual(latest[actor]['revision'],revision,f'Seat {actor+1} did not receive the current game through normal polling/focus refresh')
            return latest[actor]

        counts=[0]*6;generations=set();finals=0;throttles=0
        for index,step in enumerate(fixture['steps']):
            actor=step['actor'];page=self.pages[actor];room=synchronized(actor,index);table=room['table']
            seat=fixture['manifest']['seats'][actor]
            self.assertEqual(table['seatId'],seat['id']);self.assertEqual(table['decisionSequence'],counts[actor])
            self.assertIsNotNone(table['decision']);generations.add(table['game']['generation'])
            expect(page.locator('.decision-fields')).to_be_enabled(timeout=65000)
            self.fill_recorded_choice(page,table['decision'],step['input'],table)
            saved=self.control('summary',roomId=room_id)
            self.assertEqual(saved['decisions'],index)
            result,throttled=self.submit_saved_command(page,room_id,saved,'six-player',step['input'])
            self.assertEqual(self.commands[-1]['actor'],actor)
            throttles+=int(throttled);counts[actor]+=1;latest[actor]=result['room']
            self.assertEqual(result['room']['revision'],index+1)
            self.assertEqual(result['room']['table']['decisionSequence'],counts[actor])
            if table['game']['phase']=='production':
                finals+=1
                before=next(p for p in table['players'] if p['color']==seat['color'])
                after=next(p for p in result['room']['table']['players'] if p['color']==seat['color'])
                self.assertEqual(result['room']['table']['game']['oxygen'],table['game']['oxygen'])
                self.assertEqual(after['terraformRating'],before['terraformRating'])
                self.assertEqual(after['score']['greenery'],before['score']['greenery']+1)
            if (index+1)%20==0:print(f'Six-player game: {index+1}/120 UI decisions saved; generation {table["game"]["generation"]}.',flush=True)
        self.assertEqual(counts,[22,18,17,22,20,21]);self.assertEqual(generations,{1,2,3,4});self.assertEqual(finals,2)
        expected_tr=[28,27,25,28,25,29];expected_green=[2,1,1,3,4,3];expected_total=[30,28,26,31,29,32]
        views=[]
        for actor in range(6):
            room=synchronized(actor,len(fixture['steps']));table=room['table'];views.append(table)
            self.assertEqual(room['status'],'finished')
            self.assertEqual([table['game'][k] for k in ['generation','oxygen','temperature','oceans']],[4,14,8,9])
            for index,seat in enumerate(fixture['manifest']['seats']):
                player=next(p for p in table['players'] if p['color']==seat['color']);score=player['score']
                self.assertEqual([score[k] for k in ['terraformRating','greenery','victoryPoints','city','milestones','awards','total']],
                    [expected_tr[index],expected_green[index],0,0,0,0,expected_total[index]])
                self.assertEqual(sum(s.get('tileType')==0 and s.get('color')==seat['color'] for s in table['game']['spaces']),expected_green[index])
            for key in ['journal','randomState','creationHash','receipts','hostId','userId']:self.assertNotIn('"'+key+'"',json.dumps(room))
            page=self.pages[actor]
            expect(page.locator('.results h2')).to_have_text('Player 6 wins')
            rows=page.locator('.results tbody tr');expect(rows).to_have_count(6)
            for row,index in enumerate(sorted(range(6),key=lambda i:-expected_total[i])):
                player=next(p for p in table['players'] if p['color']==fixture['manifest']['seats'][index]['color'])
                expect(rows.nth(row).locator('th')).to_have_text(f'Player {index+1}')
                self.assertEqual(rows.nth(row).locator('td').all_text_contents(),[str(n) for n in
                    [expected_total[index],expected_tr[index],0,expected_green[index],0,0,0,player['resources']['megacredits']]])
            if actor:expect(page.get_by_role('button',name='New game with these players',exact=True)).to_have_count(0)
        private_cards=sum(len(table['hand']) for table in views);self.assertEqual(private_cards,11)
        self.pages[0].screenshot(path=str(OUTPUT/'complete-six-results.png'),full_page=True)
        saved=self.control('summary',roomId=room_id);self.assertTrue(saved['finished']);self.assertEqual(saved['decisions'],120)
        for context in self.contexts:context.close()
        self.contexts=[];self.pages={}
        self.assertGreaterEqual(self.control('restart')['restarts'],1)
        self.assertEqual(self.control('summary',roomId=room_id),saved)
        for actor in range(6):
            page=self.session(actor,'/#/table/'+room_id)
            expect(page.locator('.results h2')).to_have_text('Player 6 wins')
            self.assertEqual(self.read(actor,room_id)['table'],views[actor])
        self.pages[5].screenshot(path=str(OUTPUT/'complete-six-resumed-winner.png'),full_page=True)

        host=self.pages[0]
        result,throttled=self.submit_saved_command(host,room_id,saved,'six-player rematch',
            button=host.get_by_role('button',name='New game with these players',exact=True),kind='rematch')
        throttles+=int(throttled);rematch=result['room'];new_id=rematch['id']
        self.assertNotEqual(new_id,room_id);self.assertEqual(rematch['joinedCount'],1)
        self.assertEqual(rematch['settings'],fixture['manifest']['settings'])
        self.assertEqual(rematch['playerCount'],6);self.assertEqual(rematch['status'],'lobby')
        for actor in range(1,6):
            page=self.pages[actor];page.goto(self.base+'/#/table/'+new_id)
            rematch=self.post(page,page.get_by_role('button',name='Join your seat',exact=True),'join')['room']
            self.assertEqual(rematch['joinedCount'],actor+1)
        expect(host.get_by_role('button',name='Start game',exact=True)).to_be_enabled(timeout=65000)
        started=self.post(host,host.get_by_role('button',name='Start game',exact=True),'start')['room']
        self.assertEqual(started['table']['game']['generation'],1);self.assertEqual(started['joinedCount'],6)
        expect(host.get_by_role('heading',name='Choose your starting cards',exact=True)).to_be_visible()
        self.assertEqual(self.control('summary',roomId=new_id)['decisions'],0)
        self.assertEqual(self.control('summary',roomId=room_id),saved)
        self.assertEqual(self.errors,[]);self.assertEqual(self.unexpected,[])
        (OUTPUT/'complete-six-evidence.json').write_text(json.dumps({'browser':self.browser.version,'seats':6,
            'acceptedDecisions':120,'decisionsBySeat':counts,'generations':4,'finalGreeneryPlacements':finals,
            'scores':expected_total,'winner':'Player 6','privateCardsResumed':private_cards,'workerRestarts':1,
            'freshBrowserResumes':6,'rematchJoinedAndStarted':True,'completedGameUnchanged':True,
            'budgetRetries':throttles,'externalRequests':len(self.unexpected)},indent=2))
        print('All six completed projections survived Worker restart; all six seats joined and started a separate rematch.',flush=True)

if __name__=='__main__':unittest.main(verbosity=2)
