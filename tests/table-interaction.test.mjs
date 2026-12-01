import test, {after, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import React, {act} from 'react';
import {replayGame, projectGame} from '../dist/engine.mjs';
import {fixture, findChoice, minimalResponse, titleText} from './helpers.mjs';
import {catalogueLookup} from '../src/client/state.ts';
import {LAYOUT_KEY, PANEL_IDS} from '../src/client/table-layout.ts';
import {DISPLAY_KEY} from '../src/client/display-preferences.ts';
import {audioFixture} from './audio-fixture.mjs';

const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://mars.example/',pretendToBeVisual:true});
for(const key of ['window','document','HTMLElement','HTMLInputElement','HTMLSelectElement','Element','Node','Event','MouseEvent','KeyboardEvent','navigator','sessionStorage','localStorage','location','history']) Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key],writable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=await import('react-dom/client');
await build({entryPoints:['src/client/GameTable.tsx','src/client/Reference.tsx','src/client/App.tsx','src/client/TableList.tsx','src/client/CopyTableLink.tsx'],outdir:'dist/test-interaction',bundle:true,splitting:true,format:'esm',platform:'node',packages:'external',jsx:'automatic',loader:{'.css':'empty'}});
const {default:GameTable}=await import('../dist/test-interaction/GameTable.js');
const {default:Reference}=await import('../dist/test-interaction/Reference.js');
const {default:App}=await import('../dist/test-interaction/App.js');
const {default:TableList}=await import('../dist/test-interaction/TableList.js');
const {default:CopyTableLink}=await import('../dist/test-interaction/CopyTableLink.js');
const rawCatalog=JSON.parse(await readFile('dist/catalog.json','utf8'));
const catalog=catalogueLookup(rawCatalog);
const original=projectGame(await replayGame(fixture(),[]),'p-0',0);
function room(prompt,options={}) {
 const table=structuredClone(original);
 table.decision=prompt;table.decisionSequence=0;table.promptId='1:p-0';table.revision=1;table.game.phase='action';
 table.players[0].resources={megacredits:50,steel:10,titanium:5,plants:8,energy:3,heat:8};
 table.hand=[{name:'Mining Area',calculatedCost:17}];
 return {id:'g-interaction-table-1234',title:'Six friends',revision:1,status:'playing',isHost:true,settings:{prelude:true,corporateEra:true,soloTR:false},table,...options};
}
async function mounted(t,element) {
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container);
 const render=async node=>{await act(async()=>root.render(node));};
 await render(element);
 t.after(async()=>{await act(async()=>root.unmount());container.remove();});
 return {container,render};
}
async function click(element){assert.ok(element,'Expected an interactive element');await act(async()=>element.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true,cancelable:true})));}
async function input(element,value){assert.ok(element);await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(element,String(value));element.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});}
async function select(element,value){assert.ok(element);await act(async()=>{element.value=value;element.dispatchEvent(new dom.window.Event('change',{bubbles:true}));});}
function button(container,text){return [...container.querySelectorAll('button')].find(b=>b.textContent.trim()===text);}
function gameElement(current,command=()=>{},extra={}){return React.createElement(Reference,{catalog,notes:rawCatalog.rulesNotes},React.createElement(GameTable,{room:current,catalog,command,disabled:false,acceptedCount:0,...extra}));}
const spaces=original.game.spaces.filter(s=>s.spaceType==='ocean').slice(0,3).map(s=>s.id);
after(()=>dom.window.close());
beforeEach(()=>localStorage.clear());

test('saved tables prioritize your action and invitations while showing honest progress, dates and paused states',async t=>{
 const base={playerCount:6,joinedCount:6,joined:true,isHost:false,status:'playing',updatedAt:'2026-12-01T00:01:00Z'};
 const progress={generation:4,phase:'action',needsAction:false,waitingFor:[{name:'Ada',color:'red'},{name:'Bo <script>',color:'green'}]};
 let rooms=[
  {...base,id:'finished',title:'Complete',status:'finished',updatedAt:'2026-12-01T00:10:00Z',progress:{...progress,phase:'end',waitingFor:[]}},
  {...base,id:'paused',title:'Paused',status:'paused',progress:{...progress,needsAction:true}},
  {...base,id:'waiting',title:'Waiting',progress},
  {...base,id:'action',title:'Choose next',updatedAt:'2026-11-01T00:01:00Z',progress:{...progress,needsAction:true}},
  {...base,id:'invite',title:'Invitation',joined:false,joinedCount:3,status:'lobby'},
  {...base,id:'older',title:'Older save',updatedAt:'2026-12-01T00:02:00Z',progress:null},
 ];
 const opened=[];
 const element=()=>React.createElement(TableList,{rooms,loaded:true,archived:false,busy:false,open:id=>opened.push(id)});
 const {container,render}=await mounted(t,element());
 assert.deepEqual([...container.querySelectorAll('h2')].map(h=>h.textContent),['Choose next','Invitation','Older save','Waiting','Paused','Complete']);
 assert.equal(container.querySelectorAll('[data-needs-action=true]').length,1);
 assert.match(container.querySelector('[data-needs-action=true]').textContent,/Your action.*Generation 4/);
 const card=title=>[...container.querySelectorAll('.room-card')].find(b=>b.querySelector('h2').textContent===title);
 assert.match(card('Older save').textContent,/Open to view the current turn/);
 assert.match(card('Waiting').textContent,/Choosing: Ada, Bo <script>/);assert.equal(container.querySelector('script'),null);
 assert.match(card('Paused').textContent,/Paused by host/);assert.ok(!card('Paused').textContent.includes('Your action'));
 assert.equal(card('Complete').querySelector('time').dateTime,'2026-12-01T00:10:00Z');
 const focused=card('Choose next');focused.focus();
 rooms=rooms.map(r=>r.id==='action'?{...r,progress:{...progress,generation:1,phase:'research'}}:r);
 await render(element());
 assert.equal(document.activeElement,focused,'a keyed card keeps focus when a poll changes its priority');
 assert.match(focused.textContent,/Generation 1 · Starting cards/);
 await click(focused);assert.deepEqual(opened,['action']);
});

for(const failure of ['denied','unavailable'])test(`the actual lobby provides a selected manual link when clipboard access is ${failure}`,async t=>{
 const oldFetch=globalThis.fetch,descriptor=Object.getOwnPropertyDescriptor(navigator,'clipboard');
 t.after(()=>{globalThis.fetch=oldFetch;if(descriptor)Object.defineProperty(navigator,'clipboard',descriptor);else delete navigator.clipboard;history.replaceState(null,'','/');});
 const current=room(null,{table:null,status:'lobby',playerCount:6,joinedCount:1,joined:true,
  seats:original.players.map((p,i)=>({id:`p-${i}`,name:p.name,color:p.color,yours:i===0,joined:i===0,beginner:false,email:`player${i}@example.com`})),
  settings:{prelude:true,corporateEra:true,drafting:false,soloTR:false}});
 history.replaceState(null,'',`/?temporary=ignored#/table/${current.id}`);
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:failure==='unavailable'?undefined:{writeText:async()=>{throw new Error('Clipboard denied');}}});
 const writes=[];
 globalThis.fetch=async(url,options)=>{
  if(options?.method==='POST')writes.push(url);
  if(url==='/api/me')return Response.json({id:'owner',email:'owner@example.com'});
  if(url==='/api/catalog')return Response.json(rawCatalog);
  if(String(url).startsWith(`/api/rooms/${current.id}`))return Response.json({room:current});
  throw new Error('Unexpected request');
 };
 const {container}=await mounted(t,React.createElement(App));
 await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20));});
 await click(button(container,'Copy table link'));
 const field=container.querySelector('.copy-table-link input');
 const expected=`https://mars.example/#/table/${current.id}`;
 assert.equal(field.value,expected);assert.equal(field.readOnly,true);assert.equal(document.activeElement,field);
 assert.equal(field.selectionStart,0);assert.equal(field.selectionEnd,expected.length);
 assert.match(container.querySelector('.copy-table-link [role=status]').textContent,/Automatic copy did not work/);
 const copied=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>copied.push(text)}});
 await click(button(container,'Try copying again'));
 assert.deepEqual(copied,[expected]);assert.equal(container.querySelector('.copy-table-link input'),null);
 assert.equal(container.querySelector('.copy-table-link [role=status]').textContent,'Link copied.');
 assert.deepEqual(writes,[]);assert.match(container.textContent,/does not change Site access/);
});

test('a late clipboard result cannot confirm a link after the displayed table changes',async t=>{
 const descriptor=Object.getOwnPropertyDescriptor(navigator,'clipboard');
 t.after(()=>{if(descriptor)Object.defineProperty(navigator,'clipboard',descriptor);else delete navigator.clipboard;});
 let finish;const copied=[];
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:text=>{copied.push(text);return new Promise(resolve=>{finish=resolve;});}}});
 const {container,render}=await mounted(t,React.createElement(CopyTableLink,{roomId:'g-first-table-123456'}));
 await click(button(container,'Copy table link'));assert.equal(button(container,'Copying link…').disabled,true);
 await render(React.createElement(CopyTableLink,{roomId:'g-second-table-12345'}));
 await act(async()=>finish());
 assert.equal(container.querySelector('[role=status]').textContent,'');
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>copied.push(text)}});
 await click(button(container,'Copy table link'));
 assert.deepEqual(copied,['https://mars.example/#/table/g-first-table-123456','https://mars.example/#/table/g-second-table-12345']);
 assert.equal(container.querySelector('[role=status]').textContent,'Link copied.');
});

test('one main map supplies both nested placement choices without submitting until confirmation',async t=>{
 const prompt={type:'and',title:'Place two oceans',options:[{type:'space',title:'First ocean',spaces},{type:'space',title:'Second ocean',spaces}]};
 const saved=[];const {container}=await mounted(t,gameElement(room(prompt),(...args)=>saved.push(args)));
 assert.equal(container.querySelectorAll('svg.board-svg').length,1);
 await click(container.querySelector(`[data-space-id="${spaces[0]}"]`));
 const choose=[...container.querySelectorAll('button')].filter(b=>b.textContent==='Choose on the main map');
 await click(choose[1]);await click(container.querySelector(`[data-space-id="${spaces[1]}"]`));
 assert.equal(saved.length,0);
 await click(container.querySelector('.confirm'));
 assert.equal(saved.length,1);
 assert.deepEqual(saved[0][1].response.responses.map(r=>r.spaceId),[spaces[0],spaces[1]]);
});

test('error review focuses the exact nested choice, preserves placements and submits only after correction',async t=>{
 const prompt={type:'and',title:'Resolve the effect',options:[{type:'space',title:'First ocean',spaces:[spaces[0]]},{type:'space',title:'Second ocean',spaces:spaces.slice(1)},{type:'player',title:'Choose a target',players:['green','purple']}]};
 const saved=[];const {container}=await mounted(t,gameElement(room(prompt),(...args)=>saved.push(args)));
 const group=path=>container.querySelector(`[data-prompt-path="${path}"]`);
 const field=path=>group(path).querySelector('select');
 await click(button(container,'Review first issue'));
 assert.equal(document.activeElement,field('0'));assert.equal(field('0').getAttribute('aria-invalid'),'true');
 const described=field('0').getAttribute('aria-describedby');assert.equal(document.getElementById(described).textContent,'Select a highlighted space.');
 await select(field('0'),spaces[0]);assert.equal(field('0').hasAttribute('aria-invalid'),false);
 await click(button(container,'Review first issue'));assert.equal(document.activeElement,field('1'));
 assert.equal(field('0').value,spaces[0]);
 await click(container.querySelector(`[data-space-id="${spaces[1]}"]`));
 assert.equal(field('1').value,spaces[1],'error navigation aligns the shared board with the second choice');
 await act(async()=>container.querySelector('.decision-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
 assert.equal(saved.length,0);assert.equal(document.activeElement,field('2'));
 await select(field('2'),'purple');assert.equal(container.querySelector('.decision-validation'),null);
 assert.equal(container.querySelectorAll('[aria-invalid=true]').length,0);
 await click(container.querySelector('.confirm'));
 assert.deepEqual(saved[0][1].response.responses,[{type:'space',spaceId:spaces[0]},{type:'space',spaceId:spaces[1]},{type:'player',player:'purple'}]);
});

test('payment errors describe the exact input and reset only the payment after an explicit request',async t=>{
 const prompt={type:'projectCard',title:'Play project',cards:[{name:'Mining Area',calculatedCost:17}]};
 const saved=[];const {container}=await mounted(t,gameElement(room(prompt),(...args)=>saved.push(args)));
 const field=key=>container.querySelector(`[data-validation-field="payment.${key}"]`);
 await input(field('steel'),11);await click(button(container,'Review first issue'));
 assert.equal(document.activeElement,field('steel'));assert.equal(field('steel').getAttribute('aria-invalid'),'true');
 assert.match(document.getElementById(field('steel').getAttribute('aria-describedby')).textContent,/enough Steel/);
 await input(field('steel'),2);await input(field('megacredits'),12);
 await click(button(container,'Review first issue'));assert.equal(document.activeElement,field('megacredits'));
 assert.match(document.getElementById(field('megacredits').getAttribute('aria-describedby')).textContent,/does not cover the cost/);
 assert.equal(field('megacredits').hasAttribute('aria-invalid'),false,'a total-cost issue belongs to the payment group, not every valid number');
 await input(field('megacredits'),13);assert.equal(container.querySelector('.decision-validation'),null);
 await input(field('steel'),1.5);assert.equal(field('steel').getAttribute('aria-invalid'),'true');
 await click(button(container,'Reset payment'));
 assert.equal(field('megacredits').value,'17');assert.equal(field('steel').value,'0');assert.equal(saved.length,0);
 assert.match(container.querySelector('.confirm').textContent,/Mining Area/);
 assert.equal(container.querySelector('.decision-validation'),null);
 await click(container.querySelector('.confirm'));
 assert.equal(saved[0][1].response.card,'Mining Area');assert.equal(saved[0][1].response.payment.megacredits,17);
});

test('setup affordability is associated with the starting projects and review keeps every selected card',async t=>{
 const card=(title,names,min,max)=>({type:'card',title,cards:names.map(name=>({name})),min,max,showSelectAll:true});
 const prompt={type:'initialCards',title:'Starting cards',options:[card('Select corporation',['PhoboLog'],1,1),card('Select Preludes',['Great Aquifer','Mohole'],2,2),card('Select projects',['Fish','Birds','Mining Area','Media Group','Tardigrades','Aquifer Pumping','Space Mirrors','Ironworks'],0,8)]};
 const saved=[];const {container}=await mounted(t,gameElement(room(prompt),(...args)=>saved.push(args)));
 const group=path=>container.querySelector(`[data-prompt-path="${path}"]`);
 await click(group('0').querySelector('input'));
 await click(button(group('1'),'Select all'));await click(button(group('2'),'Select all'));
 assert.match(group('2').querySelector('.field-errors').textContent,/cannot afford/);
 assert.equal(group('0').querySelector('.field-errors'),null);assert.equal(group('1').querySelector('.field-errors'),null);
 const selected=[...group('2').querySelectorAll('input')];assert.ok(selected.every(input=>input.checked));
 await click(button(container,'Review first issue'));assert.equal(document.activeElement,selected[0]);
 assert.ok(selected.every(input=>input.checked));assert.equal(saved.length,0);
 await click(selected[0]);assert.equal(container.querySelector('.decision-validation'),null);
 assert.match(container.querySelector('.setup-budget').textContent,/2 M€ left/);
 await click(container.querySelector('.confirm'));assert.equal(saved[0][1].response.responses[2].cards.length,7);
});

function choiceControl(group,label){return [...group.querySelectorAll('.choice-filter-controls label')].find(l=>l.textContent.startsWith(label))?.querySelector('select,input');}
function choiceNames(group){return [...group.querySelectorAll('.prompt-card-grid > .prompt-card .card-name')].map(c=>c.textContent);}
function cardInput(group,name){return [...group.querySelectorAll('.prompt-card-grid > .prompt-card')].find(card=>card.querySelector('.card-name').textContent===name)?.querySelector('input');}

test('starting-card review stays above choices and updates funds and focus without changing hidden choices',async t=>{
 const card=(title,names,min,max)=>({type:'card',title,cards:names.map(name=>({name})),min,max,showSelectAll:true});
 const names=['Fish','Birds','Mining Area','Media Group','Tardigrades','Aquifer Pumping','Space Mirrors','Ironworks'];
 const prompt={type:'initialCards',title:'Starting cards',options:[card('Select corporation',['PhoboLog','ThorGate'],1,1),card('Select 2 Prelude cards',['Business Empire','Donation'],2,2),card('Select initial cards to buy',names,0,8)]};
 const saved=[];const {container}=await mounted(t,gameElement(room(prompt),(...args)=>saved.push(args)));
 const group=path=>container.querySelector(`[data-prompt-path="${path}"]`),review=container.querySelector('.choice-review');
 assert.ok(review.closest('.setup-review'));assert.ok(review.closest('.decision-scroll'));assert.match(review.textContent,/Choose a corporation to see starting funds/);
 assert.ok(container.querySelector('.confirm').getAttribute('aria-describedby').split(' ').includes(review.id));
 await click(cardInput(group('0'),'PhoboLog'));await click(button(group('1'),'Select all'));await click(button(group('2'),'Select all'));
 assert.match(review.textContent,/Corporation1 selected · 1 required.*Preludes2 selected · 2 required.*Projects8 selected · 0–8 allowed/);
 assert.match(review.querySelector('.setup-budget').textContent,/Selected: 24 M€.*-1 M€ left.*Prelude effects resolve after setup/);assert.equal(container.querySelector('.confirm').disabled,true);
 await click(group('2').querySelector('.choice-filter-toggle'));await input(choiceControl(group('2'),'Search'),'No matching cards');
 const reviewProjects=[...review.querySelectorAll('button')].find(button=>button.textContent.startsWith('Projects'));await click(reviewProjects);
 assert.ok(document.activeElement===group('2').querySelector('.choice-empty button'),'review focuses the empty choice grid reset control');assert.match(group('2').querySelector('.choice-hidden-selected').textContent,/8 selected cards are hidden/);
 await click([...review.querySelectorAll('button')].find(button=>button.textContent.startsWith('Corporation')));assert.ok(document.activeElement===cardInput(group('0'),'PhoboLog'));
 await click(cardInput(group('0'),'ThorGate'));assert.match(review.querySelector('.setup-budget').textContent,/Selected: 24 M€.*24 M€ left/);assert.equal(container.querySelector('.confirm').disabled,false);
 const rules=[...group('0').querySelectorAll('.card-explain')].find(control=>control.getAttribute('aria-label')==='Details & rules: ThorGate');rules.focus();await click(rules);await click(button(container,'Close'));assert.ok(document.activeElement===rules);
 assert.equal(choiceControl(group('2'),'Search').value,'No matching cards');assert.equal(saved.length,0);
 await click(button(container,'Review confirmation'));assert.ok(document.activeElement===container.querySelector('.setup-confirmation-heading'));assert.equal(saved.length,0);
 await click(container.querySelector('.confirm'));assert.deepEqual(saved[0][1].response.responses.map(response=>response.cards),[['ThorGate'],['Business Empire','Donation'],names]);
});

test('research footer reviews hidden purchases without guessing a cash-only balance and clears for payment follow-up',async t=>{
 let current=room({type:'card',title:'Select card(s) to buy',buttonLabel:'Buy',min:0,max:2,cards:[{name:'Mining Area',calculatedCost:17},{name:'Space Mirrors',calculatedCost:3}]});
 current.table.game.phase='research';current.table.players[0].cardCost=3;current.table.players[0].resources.megacredits=1;current.table.players[0].resources.heat=10;current.table.players[0].tableau=[{name:'Helion'}];
 const saved=[];const {container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 await click(cardInput(container,'Mining Area'));await click(cardInput(container,'Space Mirrors'));await click(container.querySelector('.choice-filter-toggle'));await input(choiceControl(container,'Search'),'Mining');
 const review=container.querySelector('.choice-review');assert.match(review.querySelector('.purchase-review').textContent,/Purchase: 6 M€.*2 cards × 3 M€/);assert.doesNotMatch(review.textContent,/left|cannot afford|over budget/);assert.equal(container.querySelector('.confirm').disabled,false);
 await select(container.querySelector('[data-panel="action"] .panel-position'),'hand');await eventOn(container.querySelector('.divider-bottom'),'keydown',{key:'ArrowUp'});assert.ok(container.querySelector('.choice-review')===review);
 await click(review.querySelector('button'));assert.ok(document.activeElement===cardInput(container,'Mining Area'));assert.equal(choiceControl(container,'Search').value,'Mining');assert.equal(saved.length,0);
 current={...current,status:'archived'};await render(gameElement(current,(...args)=>saved.push(args)));assert.equal(review.querySelector('button').disabled,true);assert.match(review.textContent,/Purchase: 6 M€/);
 current={...current,status:'playing'};await render(gameElement(current,(...args)=>saved.push(args)));await click(container.querySelector('.confirm'));assert.deepEqual(saved[0][1].response.cards,['Mining Area','Space Mirrors']);
 current=structuredClone(current);current.table.decisionSequence++;current.table.decision={type:'payment',title:'Pay for the selected cards',amount:6,paymentOptions:{heat:true}};await render(gameElement(current,(...args)=>saved.push(args)));
 assert.equal(container.querySelector('.choice-review'),null);assert.ok(container.querySelector('.payment-editor'));assert.doesNotMatch(localStorage.getItem(LAYOUT_KEY),/Mining Area|purchase|Helion/);
});

test('draft review counts hidden picks without purchase claims and disappears when the choice is saved',async t=>{
 let current=room({type:'card',title:'Choose a project to draft',min:1,max:1,cards:[{name:'Research'},{name:'Fish'}]});current.table.game.phase='drafting';
 const saved=[];const {container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 await click(cardInput(container,'Research'));await click(container.querySelector('.choice-filter-toggle'));await input(choiceControl(container,'Search'),'Fish');
 const review=container.querySelector('.choice-review');assert.match(review.textContent,/1 selected · 1 required/);assert.equal(review.querySelector('.purchase-review'),null);assert.equal(review.querySelector('.setup-budget'),null);
 await click(review.querySelector('button'));assert.ok(document.activeElement===cardInput(container,'Fish'));assert.equal(cardInput(container,'Fish').checked,false);assert.equal(saved.length,0);
 await click(container.querySelector('.confirm'));assert.deepEqual(saved[0][1].response.cards,['Research']);
 current=structuredClone(current);current.table.decision=null;current.table.draftPickSaved=true;await render(gameElement(current,(...args)=>saved.push(args)));assert.equal(container.querySelector('.choice-review'),null);assert.match(container.querySelector('.waiting').textContent,/Draft pick saved/);
 current=structuredClone(current);current.table.decisionSequence++;current.table.draftPickSaved=false;current.table.decision={type:'card',title:'Choose a project to draft',min:1,max:1,cards:[{name:'Birds'},{name:'Asteroid'}]};await render(gameElement(current,(...args)=>saved.push(args)));
 assert.match(container.querySelector('.choice-review').textContent,/0 selected · 1 required/);assert.equal(container.querySelector('.confirm').disabled,true);
});

test('filtered starting offers retain hidden selections, the PhoboLog budget and original bulk-selection order',async t=>{
 const card=(title,names,min,max)=>({type:'card',title,cards:names.map(name=>({name})),min,max,showSelectAll:true});
 const names=['Fish','Birds','Mining Area','Media Group','Tardigrades','Aquifer Pumping','Space Mirrors','Ironworks'];
 const prompt={type:'initialCards',title:'Starting cards',options:[card('Select corporation',['PhoboLog'],1,1),card('Select 2 Prelude cards',['Business Empire','Donation'],2,2),card('Select initial cards to buy',names,0,8)]};
 const current=room(prompt);current.table.players[0].cardCost=9;
 const saved=[];const {container}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const group=path=>container.querySelector(`[data-prompt-path="${path}"]`);
 await click(cardInput(group('0'),'PhoboLog'));await click(button(group('1'),'Select all'));await click(button(group('2'),'Select all'));
 assert.match(group('2').querySelector('.choice-purchase').textContent,/3 M€ per project.*24 M€ for 8 cards/,'setup pricing uses the chosen corporation rather than the current uninitialized player');
 await click(group('2').querySelector('.choice-filter-toggle'));await input(choiceControl(group('2'),'Search'),'Fish');
 assert.deepEqual(choiceNames(group('2')),['Fish']);assert.match(group('2').querySelector('.choice-hidden-selected').textContent,/7 selected cards are hidden/);
 assert.match(group('2').querySelector('.field-errors').textContent,/cannot afford/);assert.match(container.querySelector('.setup-budget').textContent,/Selected: 24 M€/);
 await click(button(group('2'),'Select none'));assert.equal(group('2').querySelectorAll('.choice-hidden-selected').length,0);
 await click(button(group('2'),'Select all offered cards'));assert.match(group('2').querySelector('.choice-purchase').textContent,/24 M€ for 8 cards/);
 await click(button(container,'Review first issue'));assert.equal(document.activeElement,cardInput(group('2'),'Fish'));
 await click(cardInput(group('2'),'Fish'));assert.match(container.querySelector('.setup-budget').textContent,/2 M€ left/);assert.match(group('2').querySelector('.choice-purchase').textContent,/21 M€ for 7 cards/);
 await click(button(group('2'),'Show all offered cards'));const birds=cardInput(group('2'),'Birds');
 await select(choiceControl(group('2'),'Sort choices'),'name');assert.equal(cardInput(group('2'),'Birds'),birds);assert.equal(birds.checked,true);
 assert.equal(saved.length,0);await click(container.querySelector('.confirm'));
 assert.deepEqual(saved[0][1].response.responses[2].cards,names.slice(1),'sorting never reorders the selected input or substitutes visible-only Select all');
 assert.deepEqual(saved[0][1].response.responses[1].cards,['Business Empire','Donation']);
});

test('research selection totals include hidden cards and stay separate from sorted play costs',async t=>{
 const cards=[{name:'Mining Area',calculatedCost:17},{name:'Space Mirrors',calculatedCost:3},{name:'Asteroid',calculatedCost:14,isDisabled:true}];
 const current=room({type:'card',title:'Select card(s) to buy',buttonLabel:'Buy',min:0,max:2,showSelectAll:true,cards});current.table.game.phase='research';current.table.players[0].cardCost=4;
 const saved=[];const {container}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));const group=container.querySelector('.prompt-card-grid > .prompt-card');
 await click(cardInput(container,'Mining Area'));await click(container.querySelector('.choice-filter-toggle'));await select(choiceControl(container,'Sort choices'),'cost-up');
 assert.deepEqual(choiceNames(container),['Space Mirrors','Asteroid','Mining Area']);assert.ok([...container.querySelectorAll('.prompt-card-grid > .prompt-card')].find(c=>c.querySelector('.card-name').textContent==='Mining Area')===group,'sorting retains the original card row');
 await select(choiceControl(container,'Choice tag'),'space');assert.deepEqual(choiceNames(container),['Space Mirrors','Asteroid']);assert.match(container.querySelector('.choice-hidden-selected').textContent,/Mining Area/);
 assert.equal(cardInput(container,'Asteroid').disabled,true);await click(cardInput(container,'Space Mirrors'));
 assert.match(container.querySelector('.choice-purchase').textContent,/4 M€ per project.*8 M€ for 2 cards/);
 const rules=[...container.querySelectorAll('.prompt-card-grid > .prompt-card')].find(c=>c.querySelector('.card-name').textContent==='Space Mirrors').querySelector('.card-explain');rules.focus();await click(rules);await click(button(container,'Close'));assert.equal(document.activeElement,rules);
 await select(container.querySelector('[data-panel="action"] .panel-position'),'board');await eventOn(container.querySelector('.divider-left'),'keydown',{key:'ArrowRight'});
 assert.match(container.querySelector('.choice-purchase').textContent,/8 M€ for 2 cards/);assert.equal(saved.length,0);
 await click(container.querySelector('.confirm'));assert.deepEqual(saved[0][1].response.cards,['Mining Area','Space Mirrors']);
 assert.ok(!localStorage.getItem(LAYOUT_KEY).includes('Mining Area'));
});

test('draft filtering keeps the single pick until confirmation and clears it from the waiting workspace',async t=>{
 let current=room({type:'card',title:'Choose a project to draft',min:1,max:1,cards:[{name:'Research'},{name:'Mining Area'},{name:'Fish'}]});current.table.game.phase='drafting';
 const saved=[];const {container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 await click(cardInput(container,'Research'));await click(container.querySelector('.choice-filter-toggle'));await select(choiceControl(container,'Choice type'),'automated');await input(choiceControl(container,'Search'),'Mining');
 assert.match(container.querySelector('.choice-hidden-selected').textContent,/Research.*remain selected/);assert.equal(container.querySelectorAll('.choice-purchase').length,0,'drafting is not buying');
 assert.equal(saved.length,0);await click(container.querySelector('.confirm'));assert.deepEqual(saved[0][1].response.cards,['Research']);
 current=structuredClone(current);current.table.decision=null;current.table.draftPickSaved=true;await render(gameElement(current,(...args)=>saved.push(args)));
 assert.match(container.querySelector('.waiting').textContent,/Draft pick saved/);assert.equal(container.querySelectorAll('.card-choices').length,0);
 current=structuredClone(current);current.table.draftPickSaved=false;current.table.decisionSequence++;current.table.decision={type:'card',title:'Choose a project to draft',min:1,max:1,cards:[{name:'Birds'},{name:'Tardigrades'}]};await render(gameElement(current,(...args)=>saved.push(args)));
 assert.deepEqual(choiceNames(container),['Birds','Tardigrades']);assert.equal(container.querySelector('.choice-filter-toggle').getAttribute('aria-expanded'),'false');assert.equal(container.querySelectorAll('.choice-hidden-selected').length,0);assert.equal(saved.length,1);
});

test('empty filtered choices retain error review and updates preserve filters only within the current decision',async t=>{
 let current=room({type:'card',title:'Choose a card',min:1,max:1,cards:[{name:'Fish'},{name:'Birds'}]});const {container,render}=await mounted(t,gameElement(current));
 await click(container.querySelector('.choice-filter-toggle'));await input(choiceControl(container,'Search'),'Fish');await click(cardInput(container,'Fish'));
 current=structuredClone(current);current.revision++;current.table.decision.warning='Public update';await render(gameElement(current));assert.equal(choiceControl(container,'Search').value,'Fish');assert.equal(cardInput(container,'Fish').checked,true);
 cardInput(container,'Fish').focus();current=structuredClone(current);current.revision++;current.table.decision.cards=[{name:'Birds'}];await render(gameElement(current));
 assert.equal(document.activeElement,choiceControl(container,'Search'));assert.match(container.querySelector('.choice-empty').textContent,/No offered cards match/);
 await click(button(container,'Review first issue'));const reset=container.querySelector('.choice-empty button');assert.equal(document.activeElement,reset);assert.ok(reset.getAttribute('aria-describedby'));
 await click(reset);assert.deepEqual(choiceNames(container),['Birds']);assert.equal(document.activeElement,choiceControl(container,'Search'));
 await input(choiceControl(container,'Search'),'Hidden query');current=structuredClone(current);current.table.decisionSequence++;await render(gameElement(current));assert.deepEqual(choiceNames(container),['Birds']);assert.equal(container.querySelectorAll('.choice-filter-controls').length,0);
 assert.equal(localStorage.length,1);assert.ok(!localStorage.getItem(LAYOUT_KEY).includes('Hidden query'));
});

test('same-title action branches keep their saved selection but reset the other branch card filters',async t=>{
 const child=name=>({type:'card',title:'Choose a card',min:1,max:1,cards:[{name}]});
 const {container}=await mounted(t,gameElement(room({type:'or',title:'Choose an action',options:[child('Fish'),child('Birds')]})));
 await click(cardInput(container,'Fish'));await click(container.querySelector('.choice-filter-toggle'));await input(choiceControl(container,'Search'),'Fish');
 await click(container.querySelectorAll('.action-options>button')[1]);
 assert.deepEqual(choiceNames(container),['Birds']);assert.equal(container.querySelectorAll('.choice-filter-controls').length,0);
 await click(cardInput(container,'Birds'));await click(container.querySelectorAll('.action-options>button')[0]);
 assert.deepEqual(choiceNames(container),['Fish']);assert.equal(cardInput(container,'Fish').checked,true);assert.equal(container.querySelectorAll('.choice-filter-controls').length,0);
});

test('allocation totals and production limits stay attached to the correct counters, including paused review',async t=>{
 const units={megacredits:-3,steel:0,titanium:0,plants:0,energy:0,heat:0};
 const current=room({type:'and',title:'Allocate resources',options:[{type:'resources',title:'Gain resources',count:3},{type:'productionToLose',title:'Reduce production',payProduction:{cost:2,units}},{type:'amount',title:'Choose amount',min:1,max:3}]});
 const saved=[];const {container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const group=path=>container.querySelector(`[data-prompt-path="${path}"]`);
 const field=(path,key)=>group(path).querySelector(`[data-validation-field="units.${key}"]`);
 await click(button(container,'Review first issue'));assert.equal(document.activeElement,field('0','megacredits'));
 assert.match(document.getElementById(field('0','megacredits').getAttribute('aria-describedby')).textContent,/exactly 3 resources/);
 await input(field('0','plants'),3);await input(field('1','steel'),2);
 await click(button(container,'Review first issue'));assert.equal(document.activeElement,field('1','steel'));
 assert.equal(field('1','steel').getAttribute('aria-invalid'),'true');assert.match(group('1').querySelector('.field-errors').textContent,/cannot be reduced/);
 await render(gameElement({...current,status:'paused'},(...args)=>saved.push(args)));
 assert.equal(button(container,'Review first issue').disabled,true);assert.equal(field('0','plants').value,'3');
 await render(gameElement(current,(...args)=>saved.push(args)));
 await input(field('1','steel'),0);await input(field('1','megacredits'),2);
 const amount=group('2').querySelector('input');await input(amount,4);await click(button(container,'Review first issue'));
 assert.equal(document.activeElement,amount);assert.equal(amount.getAttribute('aria-invalid'),'true');
 await input(amount,3);assert.equal(container.querySelector('.decision-validation'),null);assert.equal(saved.length,0);
 await click(container.querySelector('.confirm'));assert.equal(saved[0][1].response.responses[0].units.plants,3);
 assert.equal(saved[0][1].response.responses[1].units.megacredits,2);
});

test('choosing steel balances only M€ and submits the exact payment; manual overpayment is explicit',async t=>{
 const prompt={type:'projectCard',title:'Play a project',cards:[{name:'Mining Area',calculatedCost:17}]};
 const saved=[];const {container}=await mounted(t,gameElement(room(prompt),(...args)=>saved.push(args)));
 const field=name=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith(name))?.querySelector('input');
 await input(field('Steel'),2);
 assert.equal(field('M€').value,'13');
 assert.match(container.querySelector('.payment-summary').textContent,/Payment value 17 M€/);
 await input(field('M€'),14);
 assert.match(container.querySelector('.payment-editor').textContent,/spends 1 M€ more than required/);
 await click(container.querySelector('.confirm'));
 assert.equal(saved[0][1].response.payment.steel,2);assert.equal(saved[0][1].response.payment.megacredits,14);
});

test('follow-up context survives panel browsing and rule help without changing a pending placement',async t=>{
 const current=room({type:'space',title:'Select space for second ocean',spaces});
 current.table.resolutionContext={sources:[{kind:'cardPlay',name:'Great Aquifer'}],confirmedChoices:2,lastSpace:spaces[0]};
 const saved=[];const {container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const context=()=>container.querySelector('[aria-label="Current effect and saved choices"]');
 assert.match(context().textContent,/2 confirmed choices saved/);
 assert.ok(context().textContent.includes(`Last confirmed space: ${current.table.game.spaces.find(s=>s.id===spaces[0]).a9}`));
 assert.match(container.querySelector('.placement-context').textContent,/Great Aquifer/);
 assert.equal(container.querySelectorAll('svg.board-svg').length,1);
 await click(container.querySelector(`[data-space-id="${spaces[1]}"]`));
 const help=context().querySelector('button');help.focus();await click(help);
 assert.match(container.querySelector('[role="dialog"]').textContent,/Great Aquifer/);
 await click(container.querySelector('[aria-label="Close rules reference"]'));
 assert.equal(document.activeElement,help);
 await click(button(container,'Public tableaux'));await click(button(container,'Mars'));
 assert.match(container.querySelector('.mobile-choice-bar').textContent,/Great Aquifer · space selected/);
 assert.match(context().textContent,/2 confirmed choices saved/,'unsubmitted selection does not increase the saved count');
 assert.equal(saved.length,0);
 await click(container.querySelector('.confirm'));
 assert.equal(saved[0][1].response.spaceId,spaces[1]);
 const next=structuredClone(current);next.table.resolutionContext=undefined;next.table.decisionSequence=1;
 next.table.decision={type:'card',title:'Select prelude card to play',min:1,max:1,cards:[{name:'Mohole'}]};
 await render(gameElement(next));
 assert.equal(context(),null);assert.equal(container.querySelector('.placement-context'),null);
});

test('a freshly mounted resumed decision shows the source chain and counts only saved choices',async t=>{
 const current=room({type:'space',title:'Select space for ocean tile',spaces});
 current.table.resolutionContext={sources:[{kind:'cardPlay',name:'Eccentric Sponsor'},{kind:'cardPlay',name:'Flooding'}],confirmedChoices:2};
 const {container}=await mounted(t,gameElement(JSON.parse(JSON.stringify(current))));
 assert.deepEqual([...container.querySelectorAll('.resolution-context li')].map(li=>li.textContent),['Eccentric Sponsor','Flooding']);
 assert.equal(container.querySelector('.resolution-context p').textContent,'2 confirmed choices saved. Review and confirm the next choice below.');
 assert.match(container.querySelector('.placement-context').textContent,/Eccentric Sponsor → Flooding/);
 assert.match(container.querySelector('.mobile-choice-bar').textContent,/Eccentric Sponsor → Flooding · follow-up choice/);
 assert.ok(!container.querySelector('.resolution-context').textContent.includes('remaining'),'no invented total or remaining step count');
});

test('opening card rules leaves a selection intact and closing returns focus',async t=>{
 const prompt={type:'card',title:'Choose a project',min:1,max:1,cards:[{name:'Mining Area'}]};
 const {container}=await mounted(t,gameElement(room(prompt)));
 const radio=container.querySelector('.prompt-card input');await click(radio);
 const explain=container.querySelector('.prompt-card .card-explain');explain.focus();await click(explain);
 assert.ok(container.querySelector('[role="dialog"]'));assert.equal(radio.checked,true);
 assert.match(container.querySelector('[role="dialog"]').textContent,/Mining Area/);
 await click(container.querySelector('[aria-label="Close rules reference"]'));
 assert.equal(document.activeElement,explain);assert.equal(radio.checked,true);
});

test('card choices and reference keep play effects separate from reusable actions and scoring',async t=>{
 const prompt={type:'card',title:'Choose a project',min:1,max:1,cards:[{name:'Fish',resources:0},{name:'Helion'}]};
 const saved=[];const {container}=await mounted(t,gameElement(room(prompt),(...args)=>saved.push(args)));
 const choices=container.querySelectorAll('.prompt-card-grid>.prompt-card');
 const fish=choices[0];
 assert.deepEqual([...fish.querySelectorAll('dt')].map(d=>d.textContent),['Requirements','When played','Action','Scoring']);
 assert.match(fish.querySelector('.section-effect dd').textContent,/Reduce one player's plant production/);
 assert.equal(fish.querySelector('.section-action dd').textContent,'place 1 animal here.');
 assert.match(fish.querySelector('.section-scoring dd').textContent,/1 VP per animal/);
 assert.match(fish.querySelector('.card-resources').textContent,/0 stored Animal/);
 assert.match(fish.querySelector('.card-action-note').textContent,/once per generation/);
 assert.equal(fish.querySelectorAll('.card-requirement').length,0,'full detail avoids duplicate requirement facts');
 assert.deepEqual([...choices[1].querySelectorAll('dt')].map(d=>d.textContent),['Starting setup','Ongoing effect']);
 assert.equal((choices[1].textContent.match(/42 M€/g)??[]).length,1,'starting money appears once');
 await click(fish.querySelector('input'));
 const explain=fish.querySelector('.card-explain');explain.focus();await click(explain);
 const detail=container.querySelector('.reference-card');
 assert.equal(detail.querySelector('.card-sections').textContent,fish.querySelector('.card-sections').textContent);
 assert.equal(detail.querySelectorAll('.card-select,input').length,0,'reference cannot select or use the action');
 await click(container.querySelector('[aria-label="Close rules reference"]'));
 assert.equal(document.activeElement,explain);assert.equal(fish.querySelector('input').checked,true);
 assert.equal(saved.length,0,'inspection never sends a game command');
});

test('public updates preserve compatible choices, removed offers clear visibly, and an accepted own decision resets the draft',async t=>{
 const prompt={type:'card',title:'Choose a card',min:1,max:1,cards:[{name:'Fish'},{name:'Birds'}]};
 let current=room(prompt);const {container,render}=await mounted(t,gameElement(current));
 await click(container.querySelector('.prompt-card input'));
 current=structuredClone(current);current.revision=2;current.table.decision={...prompt,warning:'Public table updated'};
 await render(gameElement(current));assert.equal(container.querySelector('.prompt-card input').checked,true);
 current=structuredClone(current);current.revision=3;current.table.decision.cards=[{name:'Birds'}];
 await render(gameElement(current));assert.equal(container.querySelector('.prompt-card input').checked,false);assert.match(container.textContent,/unavailable choices have been cleared/);
 await click(container.querySelector('.prompt-card input'));
 current=structuredClone(current);current.table.decisionSequence=1;current.revision=4;
 await render(gameElement(current));assert.equal(container.querySelector('.prompt-card input').checked,false);assert.match(container.textContent,/next decision is ready/);
});

test('browsing action branches restores unsubmitted selections and keeps protocol indices',async t=>{
 const prompt={type:'or',title:'Take an action',options:[{type:'card',title:'Select a card',min:1,max:1,cards:[{name:'Fish'}]},{type:'option',title:'Pass for this generation',warnings:['pass']}]};
 const saved=[];const {container}=await mounted(t,gameElement(room(prompt),(...args)=>saved.push(args)));
 await click(container.querySelector('.prompt-card input'));await click(button(container,'Pass for this generation'));
 assert.equal(container.querySelector('.confirm').textContent,'Pass for this generation');
 await click(button(container,'Select a card'));assert.equal(container.querySelector('.prompt-card input').checked,true);
 await click(container.querySelector('.confirm'));assert.equal(saved[0][1].response.index,0);assert.deepEqual(saved[0][1].response.response.cards,['Fish']);
});

test('main hand selection enters the original project action without making a move',async t=>{
 const prompt={type:'or',title:'Take an action',options:[{type:'option',title:'Pass for this generation'},{type:'projectCard',title:'Play a card',cards:[{name:'Mining Area',calculatedCost:17}]}]};
 const saved=[];const {container}=await mounted(t,gameElement(room(prompt),(...args)=>saved.push(args)));
 await click(button(container,'Choose to play'));assert.equal(saved.length,0);
 assert.match(container.querySelector('.confirm').textContent,/Play Mining Area/);
 await click(container.querySelector('.confirm'));assert.equal(saved[0][1].response.index,1);assert.equal(saved[0][1].response.response.card,'Mining Area');
});

function handRoom(){
 const cards=[{name:'Mining Area',calculatedCost:17},{name:'Space Mirrors',calculatedCost:3},{name:'Research',calculatedCost:11,isDisabled:true},{name:'Asteroid',calculatedCost:14}];
 const current=room({type:'or',title:'Take an action',initialIdx:2,options:[{type:'option',title:'Pass'},{type:'option',title:'End turn'},{type:'projectCard',title:'Play a project',cards}]});
 current.table.hand=cards.map(({isDisabled,...card})=>card);return current;
}
function handControl(container,label){return [...container.querySelectorAll('.hand-filter-controls label')].find(l=>l.textContent.startsWith(label))?.querySelector('select,input');}
function handNames(container){return [...container.querySelectorAll('.hand-cards .card-name')].map(c=>c.textContent);}

test('hand filtering explains a hidden selection and preserves its payment through rules, resizing and reset',async t=>{
 const saved=[];const {container}=await mounted(t,gameElement(handRoom(),(...args)=>saved.push(args)));
 const money=()=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith('M€')).querySelector('input');await input(money(),19);
 await click(container.querySelector('.hand-filter-toggle'));await select(handControl(container,'Card type'),'event');await select(handControl(container,'Sort hand'),'cost-down');
 assert.deepEqual(handNames(container),['Asteroid']);assert.match(container.querySelector('.hand-hidden-choice').textContent,/Mining Area.*pending choice is unchanged/);
 await click(button(container.querySelector('.hand-filter-controls'),'Done'));
 assert.equal(document.activeElement,container.querySelector('.hand-filter-toggle'));
 assert.match(container.querySelector('.hand-view-status').textContent,/1 of 4 cards.*event cards.*high to low/);
 const rules=container.querySelector('.hand-cards .card-explain');rules.focus();await click(rules);await click(button(container,'Close'));assert.equal(document.activeElement,rules);
 await select(container.querySelector('[data-panel="hand"] .panel-position'),'players');await eventOn(container.querySelector('.divider-bottom'),'keydown',{key:'ArrowUp'});
 assert.deepEqual(handNames(container),['Asteroid']);assert.equal(money().value,'19');assert.equal(saved.length,0);
 await click(button(container,'Show all cards'));
 assert.equal(document.activeElement,container.querySelector('.hand-dock input[type=search]'));assert.equal(container.querySelectorAll('.hand-hidden-choice').length,0);
 assert.deepEqual(handNames(container),['Mining Area','Space Mirrors','Research','Asteroid']);assert.equal(money().value,'19');
 assert.ok(!localStorage.getItem(LAYOUT_KEY).includes('Mining Area'),'hand view and private selection are not persisted preferences');
 await click(container.querySelector('.confirm'));assert.equal(saved[0][1].response.index,2);assert.equal(saved[0][1].response.response.card,'Mining Area');assert.equal(saved[0][1].response.response.payment.megacredits,19);
});

test('sorted and filtered hand cards keep their original offered response and distinguish pause from waiting',async t=>{
 let current=handRoom();const saved=[];const {container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 await click(container.querySelector('.hand-filter-toggle'));await select(handControl(container,'Sort hand'),'cost-up');
 assert.deepEqual(handNames(container),['Space Mirrors','Research','Asteroid','Mining Area']);
 await click(handControl(container,'Offered to play'));assert.deepEqual(handNames(container),['Space Mirrors','Asteroid','Mining Area']);
 await click(handControl(container,'Has a reusable'));assert.deepEqual(handNames(container),['Space Mirrors']);
 const choose=container.querySelector('.hand-cards .card-select');await click(choose);assert.equal(saved.length,0);
 await click(container.querySelector('.confirm'));assert.equal(saved[0][1].response.index,2);assert.equal(saved[0][1].response.response.card,'Space Mirrors');assert.equal(saved[0][1].response.response.payment.megacredits,3);
 current={...current,status:'archived'};await render(gameElement(current,(...args)=>saved.push(args)));
 assert.deepEqual(handNames(container),['Space Mirrors']);assert.equal(container.querySelector('.hand-cards .card-select').disabled,true);assert.match(container.querySelector('.hand-view-note').textContent,/Game archived; selection is disabled/);
 current=structuredClone(current);current.status='playing';current.table.decision=null;current.table.actionContext=undefined;await render(gameElement(current,(...args)=>saved.push(args)));
 assert.deepEqual(handNames(container),[]);assert.match(container.querySelector('.hand-view-note').textContent,/Waiting or another choice may offer no projects/);assert.match(container.querySelector('.hand-cards').textContent,/No cards match this view/);
 assert.equal(saved.length,1);
});

test('hand view recovers removed-card focus, leaves other controls focused and resets for another table or seat',async t=>{
 let current=handRoom();const {container,render}=await mounted(t,gameElement(current));
 await click(container.querySelector('.hand-filter-toggle'));await click(handControl(container,'Offered to play'));
 const mining=[...container.querySelectorAll('.hand-cards .game-card')].find(c=>c.querySelector('.card-name').textContent==='Mining Area');mining.querySelector('.card-explain').focus();
 current=structuredClone(current);current.table.decision.options[2].cards[0].isDisabled=true;current.revision++;
 await render(gameElement(current));assert.equal(document.activeElement,container.querySelector('.hand-dock input[type=search]'));assert.equal(handControl(container,'Offered to play').checked,true);
 const heading=container.querySelector('.decision-title h2');heading.focus();
 current=structuredClone(current);current.table.decision.options[2].cards[1].isDisabled=true;current.revision++;await render(gameElement(current));assert.equal(document.activeElement,heading);
 await input(container.querySelector('.hand-dock input[type=search]'),'Private query');await select(handControl(container,'Sort hand'),'name');
 current={...current,id:'g-another-table'};await render(gameElement(current));
 assert.equal(container.querySelector('.hand-dock input[type=search]').value,'');assert.equal(handControl(container,'Offered to play').checked,false);assert.equal(handControl(container,'Sort hand').value,'hand');
 await input(container.querySelector('.hand-dock input[type=search]'),'Research');current=structuredClone(current);current.table.seatId='p-1';current.table.color=current.table.players[1].color;await render(gameElement(current));
 assert.equal(container.querySelector('.hand-dock input[type=search]').value,'');assert.equal(container.querySelectorAll('.hand-view-status').length,0);
 assert.equal(localStorage.length,1);assert.ok(!localStorage.getItem(LAYOUT_KEY).includes('Private query'));
});

function actionRoom() {
 const prompt={type:'or',title:'Take your next action',initialIdx:1,options:[
   {type:'option',title:'Pass for this generation',warnings:['pass']},
   {type:'projectCard',title:'Play project card',cards:[{name:'Mining Area',calculatedCost:17}]},
   {type:'card',title:'Perform an action from a played card',selectBlueCardAction:true,min:1,max:1,cards:[{name:'Tardigrades'},{name:'Space Mirrors',isDisabled:true}]},
   {type:'option',title:'End Turn'},
   {type:'space',title:'Convert plants',spaces},
 ]};
 const current=room(prompt);
 current.table.actionContext={kind:'turnActions',groups:[{id:'cards',indices:[2,1]},{id:'terraforming',indices:[4]},{id:'finish',indices:[3,0]}]};
 const own=current.table.players.find(p=>p.color===current.table.color);
 own.tableau=[{name:'Tardigrades',resources:0},{name:'Space Mirrors'},{name:'Ironworks'},{name:'Media Group'}];
 own.actionsThisGeneration=['Ironworks'];
 return current;
}

function tableauControl(container,label) {return [...container.querySelectorAll('.tableau-filter-controls label')].find(row=>row.textContent.startsWith(label))?.querySelector('select');}
function tableauNames(container) {return [...container.querySelectorAll('.public-tableau .game-card .card-name')].map(card=>card.textContent);}
function tableauCard(container,name) {return [...container.querySelectorAll('.public-tableau .game-card')].find(card=>card.querySelector('.card-name').textContent===name);}

test('played-card browsing keeps stable cards, hidden action choices, payment drafts and original submission through panel moves',async t=>{
 const current=actionRoom(),saved=[];const {container}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const money=()=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith('M€')).querySelector('input');
 await input(money(),20);await click(container.querySelector('.players-strip .player-summary:first-child'));
 const tardigrades=tableauCard(container,'Tardigrades');assert.match(tardigrades.textContent,/0 stored Microbe/);
 await click(container.querySelector('.tableau-filter-toggle'));await select(tableauControl(container,'Sort played cards'),'name');
 assert.deepEqual(tableauNames(container),['Ironworks','Media Group','Space Mirrors','Tardigrades']);assert.ok(tableauCard(container,'Tardigrades')===tardigrades,'sorting preserves the card DOM');
 await select(tableauControl(container,'Card action'),'offered');assert.deepEqual(tableauNames(container),['Tardigrades']);
 await click(tableauCard(container,'Tardigrades').querySelector('.card-select'));assert.equal(saved.length,0);
 assert.equal(container.querySelector('.confirm').textContent,'Use Tardigrades action');
 await input(container.querySelector('.public-tableau input[type=search]'),'Space');assert.deepEqual(tableauNames(container),[]);
 assert.match(container.querySelector('.tableau-hidden-choice').textContent,/selected action, Tardigrades.*pending choice is unchanged/);
 await click(button(container,'Mars'));assert.equal(container.querySelector('.public-player-detail').hidden,true);
 await click(button(container,'Public tableaux'));assert.equal(container.querySelector('.public-tableau input[type=search]').value,'Space');
 await select(container.querySelector('[data-panel="board"] .panel-position'),'hand');await eventOn(container.querySelector('.divider-bottom'),'keydown',{key:'ArrowUp'});
 assert.match(container.querySelector('.tableau-hidden-choice').textContent,/Tardigrades/);assert.equal(container.querySelector('.confirm').textContent,'Use Tardigrades action');
 await click(container.querySelector('.tableau-hidden-choice button'));assert.equal(document.activeElement,container.querySelector('.public-tableau input[type=search]'));
 const rules=tableauCard(container,'Tardigrades').querySelector('.card-explain');rules.focus();await click(rules);await click(button(container,'Close'));assert.ok(document.activeElement===rules);
 await click(button(container,'Play project card'));assert.equal(money().value,'20');
 await click(tableauCard(container,'Tardigrades').querySelector('.card-select'));await click(container.querySelector('.confirm'));
 assert.deepEqual(saved[0][1].response,{type:'or',index:2,response:{type:'card',cards:['Tardigrades']}});
 assert.equal(localStorage.length,1);assert.deepEqual(Object.keys(JSON.parse(localStorage.getItem(LAYOUT_KEY))).sort(),['bottom','left','order','right']);
 assert.doesNotMatch(localStorage.getItem(LAYOUT_KEY),/Tardigrades|Space|offered/);
});

test('opponent tableau filters distinguish public used history from legality and printed event tags from tag totals',async t=>{
 let current=actionRoom();const other=current.table.players[1];
 other.tableau=[{name:'Fish',resources:2},{name:'Tardigrades',resources:0},{name:'Space Mirrors'},{name:'Media Group'},{name:'Asteroid'},{name:'PhoboLog'},{name:'Business Empire'},{name:'Research'}];other.actionsThisGeneration=['Fish'];other.tags={science:2,event:1};
 const {container,render}=await mounted(t,gameElement(current));await click(container.querySelector('.players-strip .player-summary:nth-child(2)'));await click(container.querySelector('.tableau-filter-toggle'));
 assert.ok(![...tableauControl(container,'Card action').options].some(option=>option.value==='offered'));
 await select(tableauControl(container,'Card action'),'unused');assert.deepEqual(tableauNames(container),['Tardigrades','Space Mirrors']);
 assert.equal(container.querySelectorAll('.public-tableau .card-select').length,0);assert.match(container.querySelector('.tableau-view-note').textContent,/Not used does not mean available/);
 assert.ok([...container.querySelectorAll('.public-tableau .card-action-state')].every(state=>state.dataset.state==='unused'));
 await select(tableauControl(container,'Card action'),'used');assert.deepEqual(tableauNames(container),['Fish']);assert.match(container.querySelector('.public-tableau').textContent,/2 stored Animal/);
 await select(tableauControl(container,'Card action'),'');await select(tableauControl(container,'Card type'),'event');await select(tableauControl(container,'Printed tag'),'space');assert.deepEqual(tableauNames(container),['Asteroid']);
 assert.match(container.querySelector('.tableau-view-note').textContent,/printed tags, including tags on events/);
 assert.equal(container.querySelector('.public-player-detail [aria-label="Explain science ×2 tag"]').textContent,'science ×2');
 await click(button(container,'Reset played-card view'));await select(tableauControl(container,'Card type'),'corporation');assert.deepEqual(tableauNames(container),['PhoboLog']);
 await select(tableauControl(container,'Card type'),'prelude');assert.deepEqual(tableauNames(container),['Business Empire']);
 await click(button(container,'Reset played-card view'));await select(tableauControl(container,'Card action'),'unused');
 current=structuredClone(current);delete current.table.players[1].actionsThisGeneration;await render(gameElement(current));
 assert.deepEqual(tableauNames(container),[]);assert.match(container.querySelector('.tableau-view-note').textContent,/history is unavailable.*no used or unused state is assumed/);
 await select(tableauControl(container,'Card action'),'used');assert.deepEqual(tableauNames(container),[]);
 await select(tableauControl(container,'Card action'),'action');assert.deepEqual(tableauNames(container),['Fish','Tardigrades','Space Mirrors']);assert.equal(container.querySelectorAll('.public-tableau .card-action-state').length,0);
 assert.equal(container.querySelectorAll('.public-tableau .card-select').length,0);
});

test('tableau view follows actual offers through archive and waiting while updates recover only removed-card focus',async t=>{
 let current=actionRoom();const {container,render}=await mounted(t,gameElement(current));
 await click(container.querySelector('.players-strip .player-summary:first-child'));await click(container.querySelector('.tableau-filter-toggle'));await select(tableauControl(container,'Card action'),'offered');
 current={...current,status:'archived'};await render(gameElement(current));assert.deepEqual(tableauNames(container),['Tardigrades']);assert.equal(container.querySelector('.public-tableau .card-select').disabled,true);
 assert.match(container.querySelector('.tableau-view-note').textContent,/Game archived; selection is disabled/);
 current={...current,status:'playing'};await render(gameElement(current));container.querySelector('.public-tableau .card-explain').focus();
 current=structuredClone(current);current.revision++;current.table.players[0].actionsThisGeneration.push('Tardigrades');current.table.decision.options[2].cards=[];await render(gameElement(current));
 assert.deepEqual(tableauNames(container),[]);assert.equal(document.activeElement,container.querySelector('.public-tableau input[type=search]'));
 await select(tableauControl(container,'Card action'),'used');assert.deepEqual(tableauNames(container),['Tardigrades','Ironworks']);
 current=structuredClone(current);current.table.game.generation++;current.table.players[0].actionsThisGeneration=[];
 const decisionHeading=container.querySelector('.decision-title h2');decisionHeading.focus();await render(gameElement(current));assert.ok(document.activeElement===decisionHeading,'an update does not steal decision focus');assert.deepEqual(tableauNames(container),[]);
 await select(tableauControl(container,'Card action'),'offered');current=structuredClone(current);current.table.decision=null;current.table.actionContext=undefined;await render(gameElement(current));
 assert.deepEqual(tableauNames(container),[]);assert.match(container.querySelector('.tableau-view-note').textContent,/Waiting or another choice may offer no card actions/);
 await eventOn(tableauControl(container,'Card action'),'keydown',{key:'Escape'});assert.equal(container.querySelector('.tableau-filter-toggle').getAttribute('aria-expanded'),'false');assert.equal(document.activeElement,container.querySelector('.tableau-filter-toggle'));
});

test('played-card filters reset across inspected owners, tables and seats without saving searches',async t=>{
 let current=actionRoom();current.table.players[1].tableau=[{name:'Fish'}];current.table.players[1].actionsThisGeneration=[];
 const {container,render}=await mounted(t,gameElement(current));await click(container.querySelector('.players-strip .player-summary:first-child'));
 await input(container.querySelector('.public-tableau input[type=search]'),'Tardigrades');await click(container.querySelector('.tableau-filter-toggle'));await select(tableauControl(container,'Card action'),'offered');
 await select(container.querySelector('.public-player-detail>label select'),current.table.players[1].color);assert.deepEqual(tableauNames(container),['Fish']);assert.equal(container.querySelector('.public-tableau input[type=search]').value,'');assert.equal(container.querySelector('.tableau-filter-toggle').getAttribute('aria-expanded'),'false');
 await select(container.querySelector('.public-player-detail>label select'),current.table.color);assert.equal(tableauNames(container).length,4);assert.equal(container.querySelectorAll('.tableau-view-status').length,0);
 await input(container.querySelector('.public-tableau input[type=search]'),'Private search');current={...current,id:'g-another-table'};await render(gameElement(current));assert.equal(container.querySelector('.public-tableau input[type=search]').value,'');
 await input(container.querySelector('.public-tableau input[type=search]'),'Another search');current=structuredClone(current);current.table.seatId='p-1';current.table.color=current.table.players[1].color;await render(gameElement(current));assert.equal(container.querySelector('.public-tableau input[type=search]').value,'');
 assert.equal(localStorage.length,1);assert.doesNotMatch(localStorage.getItem(LAYOUT_KEY),/search|Tardigrades|Fish|offered/);
});

test('grouped turn choices keep protocol indices and choosing a tableau action preserves an edited payment',async t=>{
 const current=actionRoom(),saved=[];
 const {container}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 assert.deepEqual([...container.querySelectorAll('.turn-action-group h3')].map(e=>e.textContent),['Cards','Standard projects & resources','End turn or pass']);
 assert.deepEqual([...container.querySelectorAll('.turn-action-group button')].map(e=>e.textContent),['Perform an action from a played card','Play project card','Convert plants','End Turn','Pass for this generation']);
 const money=()=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith('M€')).querySelector('input');
 await input(money(),20);
 await click(container.querySelector('.players-strip .player-summary:first-child'));
 const card=name=>[...container.querySelectorAll('.table-detail .game-card')].find(c=>c.querySelector('h3').textContent===name);
 assert.equal(card('Tardigrades').querySelector('.card-action-state').textContent,'Action available');
 assert.equal(card('Ironworks').querySelector('.card-action-state').textContent,'Used this generation');
 assert.equal(card('Space Mirrors').querySelector('.card-action-state').textContent,'Action unavailable now');
 assert.equal(card('Media Group').querySelector('.card-action-state'),null);
 assert.equal(card('Ironworks').querySelector('.card-select'),null);
 assert.equal(card('Space Mirrors').querySelector('.card-select'),null);
 await click(card('Tardigrades').querySelector('.card-select'));
 assert.equal(saved.length,0);
 assert.equal(document.activeElement,container.querySelector('.decision-title h2'));
 assert.equal(container.querySelector('.confirm').textContent,'Use Tardigrades action');
 await click(button(container,'Play project card'));
 assert.equal(money().value,'20','tableau navigation retains the previous branch payment');
 await click(card('Tardigrades').querySelector('.card-select'));
 await click(container.querySelector('.confirm'));
 assert.deepEqual(saved[0][1].response,{type:'or',index:2,response:{type:'card',cards:['Tardigrades']}});
});

test('tableau action controls track pause, used-state updates and ownership without guessing another player’s availability',async t=>{
 let current=actionRoom();
 const other=current.table.players[1];other.tableau=[{name:'Fish',resources:0}];other.actionsThisGeneration=[];
 const {container,render}=await mounted(t,gameElement(current));
 await click(container.querySelector('.players-strip .player-summary:first-child'));
 const card=()=>[...container.querySelectorAll('.table-detail .game-card')].find(c=>c.querySelector('h3').textContent==='Tardigrades');
 current={...current,status:'paused'};await render(gameElement(current));
 assert.equal(card().querySelector('.card-action-state').textContent,'Table paused');
 assert.equal(card().querySelector('.card-select').disabled,true);
 current=structuredClone(current);current.status='playing';current.revision++;
 current.table.players[0].actionsThisGeneration.push('Tardigrades');
 current.table.decision.options[2].cards=[];
 await render(gameElement(current));
 assert.equal(card().querySelector('.card-action-state').textContent,'Used this generation');
 assert.equal(card().querySelector('.card-select'),null);
 current=structuredClone(current);current.revision++;current.table.game.generation++;
 current.table.players[0].actionsThisGeneration=[];
 current.table.decision.options[2].cards=[{name:'Tardigrades'}];
 await render(gameElement(current));
 assert.equal(card().querySelector('.card-action-state').textContent,'Action available');
 await click(container.querySelector('.players-strip .player-summary:nth-child(2)'));
 assert.equal(container.querySelector('.table-detail .card-action-state').textContent,'Not used this generation');
 assert.equal(container.querySelector('.table-detail .card-select'),null);
 assert.ok(!container.querySelector('.table-detail').textContent.includes('Action unavailable now'));
});

test('real unavailable-card reasons remain readable beside choices and preserve payment through rules and panel moves',async t=>{
 const table=projectGame(await replayGame(fixture({prelude:false,beginner:true}),[]),'p-0',0);
 table.decisionSequence=0;
 const current=room(table.decision,{table}),saved=[];
 const {container}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const handCard=name=>[...container.querySelectorAll('.hand-cards .game-card')].find(c=>c.querySelector('.card-name').textContent===name);
 assert.match(handCard('Insects').textContent,/Requirement not met: oxygen at least 6%/);
 assert.equal(handCard('Insects').querySelector('.card-select'),null);
 await click(button(container,'Play project card'));
 const row=[...container.querySelectorAll('.project-option')].find(r=>r.querySelector('strong').textContent==='Insects');
 assert.equal(row.querySelector('button').disabled,true);
 const explanation=row.querySelector('.project-unavailable'),rules=row.querySelector('.card-explain');
 assert.equal(rules.getAttribute('aria-describedby'),explanation.id);
 assert.equal(explanation.textContent,handCard('Insects').querySelector('.card-action-state').textContent);
 await click(handCard('Tardigrades').querySelector('.card-select'));
 const money=()=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith('M€')).querySelector('input');
 await input(money(),3);
 rules.focus();await click(rules);assert.ok(container.querySelector('.reference-card').textContent.includes('Insects'));
 await click(button(container,'Close'));assert.equal(document.activeElement,rules);
 await select(container.querySelector('[data-panel="hand"] .panel-position'),'players');
 await eventOn(container.querySelector('.divider-right'),'keydown',{key:'ArrowLeft'});
 assert.equal(money().value,'3');assert.equal(saved.length,0);
 assert.match(handCard('Insects').textContent,/Requirement not met/);
 assert.ok(!localStorage.getItem(LAYOUT_KEY).includes('Insects'),'private explanations are not layout preferences');
});

test('production explanations describe disabled hand and project choices while panel navigation preserves a payment',async t=>{
 const game=await replayGame(fixture({prelude:false,beginner:true}),[]),player=game.players[0];
 const pool=[...game.projectDeck.drawPile,...game.players.flatMap(p=>p.cardsInHand)];
 player.cardsInHand=['Hackers','Investment Loan','Tardigrades'].map(name=>pool.find(c=>c.name===name));
 player.megaCredits=100;player.energy=99;player.production.override({megacredits:-5});
 const view=()=>{const menu=player.getActions();player.waitingFor=undefined;player.setWaitingFor(menu);const table=projectGame(game,player.id,0);table.decisionSequence=0;return table;};
 let current=room(null,{table:view()});const saved=[];
 const {container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const handCard=name=>[...container.querySelectorAll('.hand-cards .game-card')].find(c=>c.querySelector('.card-name').textContent===name);
 assert.match(handCard('Hackers').textContent,/Cannot reduce energy production by 1: your current production is 0 \(minimum 0\)/);
 assert.match(handCard('Investment Loan').textContent,/Cannot reduce M€ production by 1: your current production is -5 \(minimum -5\)/);
 assert.equal(handCard('Hackers').querySelector('.card-select'),null);
 await click(button(container,'Play project card'));
 const row=name=>[...container.querySelectorAll('.project-option')].find(r=>r.querySelector('strong').textContent===name);
 for(const name of ['Hackers','Investment Loan']){
   const option=row(name),reason=option.querySelector('.project-unavailable');
   assert.equal(option.querySelector('button').disabled,true);
   assert.equal(reason.textContent,handCard(name).querySelector('.card-action-state').textContent);
   assert.equal(option.querySelector('.card-explain').getAttribute('aria-describedby'),reason.id);
 }
 await click(handCard('Tardigrades').querySelector('.card-select'));
 const money=()=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith('M€')).querySelector('input');
 await input(money(),3);const edited=money(),rules=row('Hackers').querySelector('.card-explain');
 rules.focus();await click(rules);assert.match(container.querySelector('.reference-card').textContent,/Lower your energy production by 1/);
 await click(button(container,'Close'));assert.ok(document.activeElement===rules);
 await select(container.querySelector('[data-panel="hand"] .panel-position'),'players');
 await eventOn(container.querySelector('.divider-right'),'keydown',{key:'ArrowLeft'});
 assert.ok(money()===edited);assert.equal(money().value,'3');assert.equal(saved.length,0);
 assert.ok(!localStorage.getItem(LAYOUT_KEY).includes('Hackers'));
 player.production.energy=1;player.production.megacredits=-4;
 current={...current,revision:2,table:view()};await render(gameElement(current,(...args)=>saved.push(args)));
 for(const name of ['Hackers','Investment Loan']){
   assert.equal(handCard(name).querySelector('.card-action-state').textContent,'Available to play');
   assert.equal(row(name).querySelector('.project-unavailable'),null);assert.equal(row(name).querySelector('button').disabled,false);
 }
 assert.equal(money().value,'3');assert.equal(saved.length,0);
 current=structuredClone(current);current.table.actionContext=undefined;current.table.decision=null;
 await render(gameElement(current));assert.equal(container.querySelector('.hand-cards .card-action-state'),null);
});

test('placement explanations distinguish an isolated-space restriction and preserve payment through panel and rules navigation',async t=>{
 const game=await replayGame(fixture({prelude:false,beginner:true}),[]),player=game.players[0],board=game.board;
 const pool=[...game.projectDeck.drawPile,...game.players.flatMap(p=>p.cardsInHand)];
 player.cardsInHand=['Research Outpost','Restricted Area','Tardigrades'].map(name=>pool.find(card=>card.name===name));player.megaCredits=100;
 const open=board.getAvailableSpacesOnLand(player)[0];for(const space of board.spaces)if(space.spaceType==='land')space.tile={tileType:0};delete open.tile;
 const view=()=>{const menu=player.getActions();player.waitingFor=undefined;player.setWaitingFor(menu);const table=projectGame(game,player.id,0);table.decisionSequence=0;return table;};
 let current=room(null,{table:view()});const saved=[],{container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const handCard=name=>[...container.querySelectorAll('.hand-cards .game-card')].find(card=>card.querySelector('.card-name').textContent===name);
 assert.match(handCard('Research Outpost').textContent,/No legal placement.*current resources.*placement rules/);
 assert.equal(handCard('Restricted Area').querySelector('.card-action-state').textContent,'Available to play','an ordinary land placement remains possible');
 assert.equal(handCard('Research Outpost').querySelector('.card-select'),null);
 await click(button(container,'Play project card'));
 const row=()=>[...container.querySelectorAll('.project-option')].find(option=>option.querySelector('strong').textContent==='Research Outpost');
 const reason=row().querySelector('.project-unavailable'),rules=row().querySelector('.card-explain');
 assert.equal(row().querySelector('button').disabled,true);assert.equal(rules.getAttribute('aria-describedby'),reason.id);assert.equal(reason.textContent,handCard('Research Outpost').querySelector('.card-action-state').textContent);
 await click(handCard('Tardigrades').querySelector('.card-select'));
 const money=()=>[...container.querySelectorAll('.prompt-counter')].find(label=>label.textContent.startsWith('M€')).querySelector('input');
 await input(money(),3);const edited=money();rules.focus();await click(rules);assert.match(container.querySelector('.reference-card').textContent,/Research Outpost/);
 await click(button(container,'Close'));assert.ok(document.activeElement===rules);
 await select(container.querySelector('[data-panel="action"] .panel-position'),'board');await eventOn(container.querySelector('.divider-bottom'),'keydown',{key:'ArrowUp'});
 assert.ok(money()===edited);assert.equal(money().value,'3');assert.equal(saved.length,0);assert.doesNotMatch(localStorage.getItem(LAYOUT_KEY),/Research Outpost|placement/);
 for(const space of board.spaces)if(space.spaceType==='land')delete space.tile;
 current={...current,revision:2,table:view()};await render(gameElement(current,(...args)=>saved.push(args)));
 assert.equal(handCard('Research Outpost').querySelector('.card-action-state').textContent,'Available to play');assert.equal(row().querySelector('.project-unavailable'),null);assert.equal(row().querySelector('button').disabled,false);assert.equal(money().value,'3');assert.equal(saved.length,0);
});

test('hand availability follows the actual decision and clears explanations after a turn or phase change',async t=>{
 let current=room({type:'or',title:'Take your first action',options:[{type:'option',title:'Pass for this generation'}]});
 current.table.hand=[{name:'Insects',calculatedCost:9}];
 current.table.actionContext={kind:'turnActions',groups:[{id:'finish',indices:[0]}],unavailableProjects:[{name:'Insects',reason:{code:'payment',cost:9,reserve:{}}}]};
 const {container,render}=await mounted(t,gameElement(current));
 assert.match(container.querySelector('.hand-cards').textContent,/Cannot pay 9 M€/);
 assert.equal(container.querySelector('.hand-cards .card-select'),null);
 current=structuredClone(current);current.table.actionContext=undefined;current.table.decision=null;
 await render(gameElement(current));
 assert.equal(container.querySelector('.hand-cards .card-action-state'),null);
 current=structuredClone(current);current.table.decision={type:'projectCard',title:'Play project card',cards:[{name:'Insects',calculatedCost:9}]};
 current.table.decisionSequence++;
 await render(gameElement(current));
 assert.equal(container.querySelector('.hand-cards .card-action-state').textContent,'Available to play');
 current={...current,status:'archived'};await render(gameElement(current));
 assert.equal(container.querySelector('.hand-cards .card-action-state').textContent,'Game archived');
 assert.equal(container.querySelector('.hand-cards .card-select').disabled,true);
});

test('standard-project payment explanations link to rules and update without losing an edited payment',async t=>{
 const game=await replayGame(fixture({prelude:false,beginner:true}),[]),player=game.players[0];
 player.cardsInHand=[];player.megaCredits=12;
 const view=()=>{const menu=player.getActions();player.waitingFor=undefined;player.setWaitingFor(menu);const table=projectGame(game,player.id,0);table.decisionSequence=0;return table;};
 let current=room(null,{table:view()}),saved=[];
 const {container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 await click(button(container,'Standard projects'));
 const row=name=>[...container.querySelectorAll('.project-option')].find(r=>r.querySelector('strong').textContent===name);
 const city=row('City'),reason=city.querySelector('.project-unavailable'),rules=city.querySelector('.card-explain');
 assert.match(reason.textContent,/Cannot pay 25 M€.*standard project/);
 assert.equal(city.querySelector('button').disabled,true);assert.equal(rules.disabled,false);
 assert.equal(rules.getAttribute('aria-describedby'),reason.id);
 const money=()=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith('M€')).querySelector('input');
 await input(money(),10);rules.focus();await click(rules);assert.match(container.querySelector('.reference-card').textContent,/City/);
 await click(button(container,'Close'));assert.equal(document.activeElement,rules);
 await select(container.querySelector('[data-panel="action"] .panel-position'),'players');
 await eventOn(container.querySelector('.divider-left'),'keydown',{key:'ArrowRight'});
 assert.equal(money().value,'10');assert.equal(saved.length,0);
 player.megaCredits=25;current={...current,revision:2,table:view()};await render(gameElement(current,(...args)=>saved.push(args)));
 assert.equal(row('City').querySelector('.project-unavailable'),null);
 assert.equal(row('City').querySelector('button').disabled,false);assert.equal(money().value,'10');
 assert.ok(!localStorage.getItem(LAYOUT_KEY).includes('Cannot pay'));
});

test('completed-track warnings remain readable on legal projects before selection and never submit automatically',async t=>{
 const game=await replayGame(fixture({prelude:false,beginner:true}),[]),player=game.players[0];
 player.megaCredits=100;Reflect.set(game,'temperature',8);
 game.board.spaces.filter(space=>space.spaceType==='ocean').slice(0,9).forEach(space=>{space.tile={tileType:1};});
 const menu=player.getActions();player.waitingFor=undefined;player.setWaitingFor(menu);
 const table=projectGame(game,player.id,0);table.decisionSequence=0;
 const current=room(null,{table}),saved=[];
 const {container}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 await click(button(container,'Standard projects'));
 const row=name=>[...container.querySelectorAll('.project-option')].find(r=>r.querySelector('strong').textContent===name);
 for(const [name,pattern] of [['Asteroid',/Temperature is already complete/],['Aquifer',/All nine oceans are already placed/]]){
   const option=row(name),control=option.querySelector('button'),warnings=option.querySelector('.project-consequences');
   assert.equal(control.disabled,false);assert.equal(option.querySelector('.project-unavailable'),null);
   assert.match(warnings.textContent,pattern);assert.equal(control.getAttribute('aria-describedby'),warnings.id);
   assert.equal(option.querySelector('.card-explain').getAttribute('aria-describedby'),warnings.id);
 }
 await click(row('Asteroid').querySelector('button'));
 assert.equal(container.querySelector('.prompt-card-facts .prompt-warning'),null,'the selected detail does not duplicate the row warning');
 const money=()=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith('M€')).querySelector('input');
 await input(money(),15);
 const rules=row('Aquifer').querySelector('.card-explain');rules.focus();await click(rules);await click(button(container,'Close'));assert.equal(document.activeElement,rules);
 assert.equal(money().value,'15');assert.equal(saved.length,0);
 await click(container.querySelector('.confirm'));
 assert.equal(saved.length,1);assert.equal(saved[0][1].response.response.card,'Asteroid:SP');
 assert.equal(saved[0][1].response.response.payment.megacredits,15);
});

test('own card-action shortfalls describe rules controls and survive panel moves without leaking into another tableau',async t=>{
 const current=actionRoom(),saved=[];
 current.table.players[0].tableau.push({name:'Physics Complex',resources:0});
 current.table.actionContext.unavailableCardActions=[
   {name:'Space Mirrors',reason:{code:'payment',cost:7,reserve:{}}},
   {name:'Physics Complex',reason:{code:'stock',resource:'energy',required:6,available:2}},
 ];
 current.table.players[1].tableau=[{name:'Space Mirrors'}];current.table.players[1].actionsThisGeneration=[];
 const {container}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const money=()=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith('M€')).querySelector('input');
 await input(money(),20);await click(container.querySelector('.players-strip .player-summary:first-child'));
 const card=name=>[...container.querySelectorAll('.table-detail .game-card')].find(c=>c.querySelector('.card-name').textContent===name);
 assert.match(card('Space Mirrors').textContent,/Cannot pay 7 M€.*card action/);
 assert.match(card('Physics Complex').textContent,/Action needs 6 energy; you have 2 available/);
 assert.equal(card('Physics Complex').querySelectorAll('.card-select').length,0);
 const rules=card('Physics Complex').querySelector('.card-explain'),state=card('Physics Complex').querySelector('.card-action-state');
 assert.equal(rules.getAttribute('aria-describedby'),state.id);
 rules.focus();await click(rules);await click(button(container,'Close'));assert.equal(document.activeElement,rules);
 await select(container.querySelector('[data-panel="board"] .panel-position'),'hand');
 await eventOn(container.querySelector('.divider-bottom'),'keydown',{key:'ArrowUp'});
 assert.equal(money().value,'20');assert.equal(saved.length,0);
 await click(container.querySelector('.players-strip .player-summary:nth-child(2)'));
 assert.equal(card('Space Mirrors').querySelector('.card-action-state').textContent,'Not used this generation');
 assert.doesNotMatch(container.querySelector('.table-detail').textContent,/Cannot pay 7 M€/);
 assert.ok(!localStorage.getItem(LAYOUT_KEY).includes('Physics Complex'));
});

test('alternative payment and protected-target explanations preserve drafts and remain confined to the current player',async t=>{
 let current=actionRoom();current.table.players[0].tableau.push({name:'Electro Catapult'},{name:'Predators',resources:0});
 current.table.players[1].tableau=[{name:'Electro Catapult'},{name:'Predators',resources:0}];current.table.players[1].actionsThisGeneration=[];
 current.table.actionContext.unavailableCardActions=[
  {name:'Electro Catapult',reason:{code:'alternative-stock',options:[{code:'stock',resource:'plants',required:1,available:0},{code:'stock',resource:'steel',required:1,available:0}]}},
  {name:'Predators',reason:{code:'resource-target',resource:'Animal',count:1,source:'all'}},
 ];
 const saved=[];const {container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const money=()=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith('M€')).querySelector('input');
 await input(money(),20);await click(container.querySelector('.players-strip .player-summary:first-child'));
 assert.match(tableauCard(container,'Electro Catapult').textContent,/either 1 plant \(0 available\) or 1 steel \(0 available\)/);
 const predator=tableauCard(container,'Predators');assert.match(predator.textContent,/No eligible card can supply 1 animal.*Protected resources are excluded/);assert.equal(predator.querySelector('.card-select'),null);
 const rules=predator.querySelector('.card-explain');assert.equal(rules.getAttribute('aria-describedby'),predator.querySelector('.card-action-state').id);rules.focus();await click(rules);await click(button(container,'Close'));assert.ok(document.activeElement===rules);
 await select(container.querySelector('[data-panel="board"] .panel-position'),'hand');await eventOn(container.querySelector('.divider-bottom'),'keydown',{key:'ArrowUp'});assert.equal(money().value,'20');assert.equal(saved.length,0);
 await click(container.querySelector('.players-strip .player-summary:nth-child(2)'));assert.equal(container.querySelectorAll('.public-tableau .card-select').length,0);assert.doesNotMatch(container.querySelector('.public-tableau').textContent,/No option can be paid|No eligible card/);
 assert.ok([...container.querySelectorAll('.public-tableau .card-action-state')].every(status=>status.textContent==='Not used this generation'));
 await click(container.querySelector('.players-strip .player-summary:first-child'));
 current=structuredClone(current);current.table.decision.options[2].cards.push({name:'Electro Catapult'});current.revision++;await render(gameElement(current,(...args)=>saved.push(args)));
 assert.equal(tableauCard(container,'Electro Catapult').querySelector('.card-action-state').textContent,'Action available');
 await click(tableauCard(container,'Electro Catapult').querySelector('.card-select'));assert.equal(saved.length,0);await click(container.querySelector('.confirm'));
 assert.deepEqual(saved[0][1].response,{type:'or',index:2,response:{type:'card',cards:['Electro Catapult']}});assert.doesNotMatch(localStorage.getItem(LAYOUT_KEY),/Predators|Catapult|eligible/);
});

test('actual offered/used card-action states take precedence over old failure metadata and phase changes clear it',async t=>{
 let current=actionRoom();
 current.table.actionContext.unavailableCardActions=[{name:'Space Mirrors',reason:{code:'payment',cost:7,reserve:{}}}];
 const saved=[],{container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 await click(container.querySelector('.players-strip .player-summary:first-child'));
 const card=()=>[...container.querySelectorAll('.table-detail .game-card')].find(c=>c.querySelector('.card-name').textContent==='Space Mirrors');
 assert.match(card().querySelector('.card-action-state').textContent,/Cannot pay/);
 current=structuredClone(current);current.table.decision.options[2].cards.push({name:'Space Mirrors'});current.revision++;
 await render(gameElement(current,(...args)=>saved.push(args)));
 assert.equal(card().querySelector('.card-action-state').textContent,'Action available');
 assert.equal(card().querySelector('.card-select').getAttribute('aria-describedby'),card().querySelector('.card-action-state').id);
 await click(card().querySelector('.card-select'));assert.equal(saved.length,0);
 assert.equal(container.querySelector('.confirm').textContent,'Use Space Mirrors action');
 current=structuredClone(current);current.table.players[0].actionsThisGeneration.push('Space Mirrors');current.table.decision.options[2].cards=current.table.decision.options[2].cards.filter(c=>c.name!=='Space Mirrors');
 await render(gameElement(current));assert.equal(card().querySelector('.card-action-state').textContent,'Used this generation');
 assert.equal(card().querySelectorAll('.card-select').length,0);
 current=structuredClone(current);current.table.players[0].actionsThisGeneration=[];current.table.actionContext=undefined;current.table.decision=null;current.table.game.phase='research';
 await render(gameElement(current));assert.equal(card().querySelector('.card-action-state').textContent,'Not used this generation');
 assert.equal(card().querySelectorAll('.card-select').length,0);
});

test('paused waiting state and unavailable reference are distinct from saving',async t=>{
 const current=room(null,{status:'paused'});const {container,render}=await mounted(t,gameElement(current));
 assert.match(container.textContent,/Table paused by the host/);assert.doesNotMatch(container.textContent,/Your turn is saved/);
 await render(gameElement(room({type:'option',title:'Choose'}),()=>{},{disabled:true,blocked:'Card reference unavailable'}));
 assert.equal(container.querySelector('.confirm').textContent,'Card reference unavailable');assert.doesNotMatch(container.textContent,/Saving…/);
});

test('rules search preserves the supplied common notes and repeated tags remain visible',async t=>{
 const prompt={type:'card',title:'Choose',min:1,max:1,cards:[{name:'Research'}]};
 const {container}=await mounted(t,gameElement(room(prompt)));
 assert.match(container.querySelector('.prompt-card .tags').textContent,/science ×2/i);
 await click(button(container,'Rules & cards'));
 await input(container.querySelector('.reference-search input'),'red-bordered');
 assert.ok([...container.querySelectorAll('.reference-results button')].some(b=>/Rules note/.test(b.textContent)));
});

test('tag and related-rule navigation preserve card choices and restore the original rules control',async t=>{
 const saved=[];
 const {container}=await mounted(t,gameElement(room({type:'card',title:'Choose',min:1,max:1,cards:[{name:'Research'},{name:'Mining Area'}]}),(...args)=>saved.push(args)));
 const choice=container.querySelector('.prompt-card input');await click(choice);
 assert.equal(container.querySelectorAll('.card-choice-label button').length,0,'help controls are outside selectable card labels');
 const origin=container.querySelector('.prompt-card .card-explain');origin.focus();await click(origin);
 const panel=()=>container.querySelector('.reference-panel');
 const science=panel().querySelector('[aria-label="Explain science ×2 tag"]');
 assert.equal(science.textContent,'science ×2');await click(science);
 assert.equal(panel().querySelector('article h3').textContent,'Science tag');
 assert.equal(document.activeElement,panel().querySelector('article'),'the new detail receives focus when its navigation control disappears');
 await click(button(panel(),'Requirements and timing'));
 assert.equal(document.activeElement,panel().querySelector('article'));
 await click(button(panel(),'Tags'));await click(button(panel(),'Wild tags'));
 assert.match(panel().querySelector('article').textContent,/does not count during final scoring/);
 await click(button(panel(),'All reference topics'));
 assert.equal(document.activeElement,panel().querySelector('input[type=search]'));
 assert.equal(panel().querySelector('input').value,'');
 await input(panel().querySelector('input'),'nothing-matches-this-search');assert.match(panel().textContent,/No matching cards or rules/);
 await input(panel().querySelector('input'),'money income');
 await click([...panel().querySelectorAll('.reference-results button')].find(b=>b.querySelector('strong').textContent==='M€ · Money'));
 assert.equal(document.activeElement,panel().querySelector('article'));
 await click(button(panel(),'Close'));
 assert.equal(document.activeElement,origin);assert.equal(choice.checked,true);assert.equal(saved.length,0);
});

test('card type, payment and board reference links preserve an edited payment through panel moves',async t=>{
 const saved=[];const {container}=await mounted(t,gameElement(room({type:'projectCard',title:'Play a card',cards:[{name:'Mining Area',calculatedCost:17}]}),(...args)=>saved.push(args)));
 const money=()=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith('M€')).querySelector('input');
 await input(money(),19);
 const origin=container.querySelector('.project-option .card-explain');origin.focus();await click(origin);
 const panel=()=>container.querySelector('.reference-panel');
 await click(panel().querySelector('[aria-label="Explain automated cards"]'));
 assert.equal(panel().querySelector('article h3').textContent,'Card types and actions');
 await click(button(panel(),'Close'));assert.equal(document.activeElement,origin);
 await click(origin);await click(button(panel(),'How payment works'));
 await click(button(panel(),'Standard projects'));await click(button(panel(),'Plants and greenery'));await click(button(panel(),'Greenery placement'));
 assert.match(panel().querySelector('article').textContent,/next to a tile you own/);
 await select(container.querySelector('[data-panel="action"] .panel-position'),'board');
 await eventOn(container.querySelector('.divider-right'),'keydown',{key:'ArrowLeft'});
 await eventOn(panel(),'keydown',{key:'Escape'});
 assert.equal(document.activeElement,origin);assert.equal(money().value,'19');assert.equal(saved.length,0);
 assert.equal(localStorage.length,1);assert.ok(!localStorage.getItem(LAYOUT_KEY).includes('Mining Area'));
 await click(container.querySelector('.confirm'));assert.equal(saved[0][1].response.payment.megacredits,19,'help never silently changes the payment');
});

test('public tag counts explain events and repeated tags without changing the inspected player or draft',async t=>{
 const current=room({type:'card',title:'Choose',min:1,max:1,cards:[{name:'Fish'}]});
 current.table.players[1].tags={science:2,event:3,wild:1};
 const saved=[];const {container}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 await click(container.querySelector('.prompt-card input'));
 await click(container.querySelector('.players-strip .player-summary:nth-child(2)'));
 const control=container.querySelector('.table-detail [aria-label="Explain event ×3 tag"]');control.focus();await click(control);
 assert.match(container.querySelector('.reference-body article').textContent,/public event total counts played events/);
 await click(button(container.querySelector('.reference-panel'),'Close'));
 assert.equal(document.activeElement,control);
 assert.equal(container.querySelector('.table-detail select').value,current.table.players[1].color);
 assert.equal(container.querySelector('.prompt-card input').checked,true);
 assert.equal(container.querySelector('.table-detail [aria-label="Explain science ×2 tag"]').textContent,'science ×2');
 assert.equal(saved.length,0);
});

test('board help follows the inspected public space while preserving the actual pending placement',async t=>{
 const current=room({type:'space',title:'Place an ocean',spaces});
 const land=current.table.game.spaces.find(s=>s.spaceType==='land'&&!s.highlight);land.tileType=0;land.color=current.table.color;
 const saved=[];const {container}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 await click(container.querySelector(`[data-space-id="${spaces[0]}"]`));
 await select(container.querySelector('.board-navigation select'),'all');
 await click(container.querySelector(`[data-space-id="${land.id}"]`));
 const inspected=container.querySelector('.space-inspector button');inspected.focus();await click(inspected);
 assert.equal(container.querySelector('.reference-body article h3').textContent,'Greenery placement');
 await click(button(container.querySelector('.reference-panel'),'Close'));assert.equal(document.activeElement,inspected);
 assert.equal(container.querySelector('[data-validation-field=spaceId]').value,spaces[0],'inspecting an occupied greenery is not selecting an ocean target');
 const general=button(container,'Placement rules');general.focus();await click(general);
 assert.equal(container.querySelector('.reference-body article h3').textContent,'Tharsis and placement');
 await click(button(container.querySelector('.reference-panel'),'Oceans and adjacency income'));
 await click(button(container.querySelector('.reference-panel'),'Close'));assert.equal(document.activeElement,general);
 assert.equal(saved.length,0);await click(container.querySelector('.confirm'));assert.equal(saved[0][1].response.spaceId,spaces[0]);
});

test('text placement review exposes public bonuses and adjacent oceans while rules, polls and panel changes preserve payment',async t=>{
 const id=a9=>original.game.spaces.find(s=>s.a9===a9).id,target=id('E5');
 let current=room({type:'and',title:'Review project and space',options:[{type:'projectCard',title:'Pay for the project',cards:[{name:'Mining Area',calculatedCost:17}]},{type:'space',title:'Choose land',spaces:[target,id('A1')]}]});
 const selected=current.table.game.spaces.find(s=>s.id===target);Object.assign(selected,{bonus:[2,2],color:'red',spaceType:'land',highlight:undefined});
 for(const a9 of ['D4','E4'])current.table.game.spaces.find(s=>s.a9===a9).tileType=1;
 const saved=[],element=()=>gameElement(current,(...args)=>saved.push(args));const {container,render}=await mounted(t,element());
 const group=()=>container.querySelector('[data-prompt-path="1"]'),field=()=>group().querySelector('select');
 const steel=container.querySelector('[data-validation-field="payment.steel"]');await input(steel,2);field().focus();await select(field(),target);
 const review=()=>group().querySelector('.placement-review');assert.match(review().textContent,/Selected E5.*owned by Player 1.*2 Plant.*Adjacent oceans: 2 \(D4, E4\)/s);
 assert.match(review().textContent,/current action determines which bonuses apply/);assert.doesNotMatch(review().textContent,/gain|receive|4 M€/i);
 assert.ok(document.getElementById(field().getAttribute('aria-describedby'))===review().querySelector('p'));
 assert.equal(review().querySelector('[role="status"],[aria-live]'),null);assert.equal(container.querySelectorAll('.board-svg').length,1);
 const rules=button(review(),'Explain selected space');rules.focus();await click(rules);assert.equal(container.querySelector('.reference-body article h3').textContent,'Tharsis and placement');
 await click(button(container,'Close'));assert.ok(document.activeElement===rules);
 await select(container.querySelector('[data-panel="action"] .panel-position'),'board');await eventOn(container.querySelector('.divider-bottom'),'keydown',{key:'ArrowUp'});
 field().focus();current=structuredClone(current);current.revision++;current.table.game.spaces.find(s=>s.a9==='D4').tileType=2;await render(element());
 assert.ok(document.activeElement===field());assert.equal(field().value,target);assert.match(review().textContent,/Adjacent oceans: 1 \(E4\)/);
 assert.equal(steel.value,'2');assert.equal(container.querySelector('[data-validation-field="payment.megacredits"]').value,'13');assert.equal(saved.length,0);
 await click(container.querySelector('.confirm'));assert.equal(saved.length,1);
 assert.equal(saved[0][1].response.responses[0].payment.steel,2);assert.equal(saved[0][1].response.responses[0].payment.megacredits,13);
 assert.deepEqual(saved[0][1].response.responses[1],{type:'space',spaceId:target});
 assert.deepEqual(Object.keys(JSON.parse(localStorage.getItem(LAYOUT_KEY))).sort(),['bottom','left','order','right']);
});

test('text placement reviews follow their own original paths through map inspection, colony selection and stale targets',async t=>{
 const id=a9=>original.game.spaces.find(s=>s.a9===a9).id;
 let current=room({type:'and',title:'Choose both spaces',options:[{type:'space',title:'Surface choice',spaces:[id('E5'),id('A1')]},{type:'space',title:'Off-Mars choice',spaces:['c01','c02']}]});
 const saved=[],element=()=>gameElement(current,(...args)=>saved.push(args));const {container,render}=await mounted(t,element());
 const group=path=>container.querySelector(`[data-prompt-path="${path}"]`),field=path=>group(path).querySelector('select'),review=path=>group(path).querySelector('.placement-review');
 await select(field('0'),id('E5'));await select(field('1'),'c01');
 assert.match(review('0').textContent,/Selected E5/);assert.match(review('1').textContent,/Selected Ganymede colony.*Adjacent oceans: 0/s);
 assert.equal(field('1').options[1].textContent,'Ganymede colony · colony');assert.equal(field('1').options[2].textContent,'Phobos Space Haven · colony');
 assert.notEqual(review('0').querySelector('p').id,review('1').querySelector('p').id);
 await click(button(group('1'),'Choose on the main map'));await click(container.querySelector('[data-space-id="c02"]'));
 assert.equal(field('0').value,id('E5'));assert.equal(field('1').value,'c02');assert.match(review('1').textContent,/Phobos Space Haven/);
 await select(container.querySelector('.board-navigation select'),'all');await click(container.querySelector(`[data-space-id="${id('F5')}"]`));
 assert.match(container.querySelector('.space-inspector').textContent,/F5/);assert.match(review('0').textContent,/Selected E5/);assert.match(review('1').textContent,/Phobos Space Haven/);
 current=structuredClone(current);current.revision++;current.table.decision.options[0].spaces=[id('A1')];await render(element());
 assert.equal(field('0').value,'');assert.equal(review('0'),null);assert.equal(field('0').getAttribute('aria-invalid'),'true');
 assert.equal(document.getElementById(field('0').getAttribute('aria-describedby')).textContent,'Select a highlighted space.');assert.equal(field('1').value,'c02');
 await click(button(container,'Review first issue'));assert.ok(document.activeElement===field('0'));
 await select(field('0'),id('A1'));assert.equal(saved.length,0);await click(container.querySelector('.confirm'));
 assert.deepEqual(saved[0][1].response.responses,[{type:'space',spaceId:id('A1')},{type:'space',spaceId:'c02'}]);
});

test('text placement review keeps missing board data explicit and retains the original offered identifier',async t=>{
 let current=room({type:'space',title:'Choose the offered space',spaces:['future-space','c01']});const saved=[];
 const element=()=>gameElement(current,(...args)=>saved.push(args));const {container,render}=await mounted(t,element());
 const field=()=>container.querySelector('[data-validation-field="spaceId"]');await select(field(),'future-space');
 const review=container.querySelector('.placement-review');assert.match(review.textContent,/Selected future-space.*Board details are unavailable/s);
 assert.doesNotMatch(review.textContent,/Phobos|Adjacent oceans: 0|No printed bonus/);
 assert.equal(button(container,'Show selected space'),undefined,'unmapped choices do not promise a map destination');
 current={...current,status:'paused'};await render(element());assert.equal(container.querySelector('.confirm').disabled,true);assert.equal(field().value,'future-space');
 current={...current,status:'playing'};await render(element());assert.equal(saved.length,0);await click(container.querySelector('.confirm'));
 assert.deepEqual(saved[0][1].response,{type:'space',spaceId:'future-space'});
});

test('keyboard map navigation moves the single tab stop among legal targets',async t=>{
 const {container}=await mounted(t,gameElement(room({type:'space',title:'Place an ocean',spaces})));
 const target=container.querySelector('[data-legal="true"][tabindex="0"]');
 await act(async()=>{target.focus();target.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));});
 assert.equal(document.activeElement.dataset.spaceId,spaces[1]);
 await act(async()=>document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true})));
 assert.equal(container.querySelector('.prompt-space select').value,spaces[1]);
 assert.equal(container.querySelectorAll('[data-space-id][tabindex="0"]').length,1);
});

test('spatial map browsing can inspect every space without changing the legal placement or submitting',async t=>{
 const id=a9=>original.game.spaces.find(s=>s.a9===a9).id;
 const offered=['A1','A5','E5','J3'].map(id),saved=[];
 const {container}=await mounted(t,gameElement(room({type:'space',title:'Choose a space',spaces:offered}),(...args)=>saved.push(args)));
 const key=async value=>eventOn(document.activeElement,'keydown',{key:value});
 await click(button(container,'Choose on the main map'));
 assert.equal(document.activeElement.dataset.spaceId,id('A1'));
 await key('ArrowDown');assert.equal(document.activeElement.dataset.spaceId,id('E5'));
 await eventOn(document.activeElement,'keydown',{key:'ArrowLeft',altKey:true});assert.equal(document.activeElement.dataset.spaceId,id('E5'),'browser shortcuts are not handled as map movement');
 assert.equal(container.querySelector('.prompt-space select').value,'','focus alone never selects a space');
 await key('Enter');assert.equal(container.querySelector('.prompt-space select').value,id('E5'));
 const navigation=container.querySelector('.board-navigation select');await select(navigation,'all');
 await key('ArrowUp');assert.equal(document.activeElement.dataset.spaceId,id('D4'));
 await key('Enter');assert.equal(container.querySelector('.prompt-space select').value,id('E5'),'a non-target is inspectable but cannot be selected');
 assert.match(container.querySelector('.space-inspector').textContent,/D4/);
 assert.equal(container.querySelector('.space-inspector').hasAttribute('aria-live'),false,'focus labels supply the description without a second live announcement');
 await key('Home');assert.equal(document.activeElement.dataset.spaceId,id('A1'));await key(' ');
 await key('End');assert.equal(document.activeElement.dataset.spaceId,'c02');await key(' ');
 assert.equal(container.querySelector('.prompt-space select').value,id('A1'));
 await select(navigation,'legal');assert.equal(document.activeElement.dataset.spaceId,id('A1'));
 assert.equal(container.querySelectorAll('[data-space-id][tabindex="0"]').length,1);
 assert.equal(saved.length,0);await click(container.querySelector('.confirm'));
 assert.equal(saved[0][1].response.spaceId,id('A1'));
});

test('changing map targets repairs only map focus and pausing prevents keyboard selection',async t=>{
 const prompt={type:'space',title:'Place an ocean',spaces},saved=[];let current=room(prompt);
 const {container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 await click(button(container,'Choose on the main map'));assert.equal(document.activeElement.dataset.spaceId,spaces[0]);
 current=room({...prompt,spaces:spaces.slice(1)});await render(gameElement(current,(...args)=>saved.push(args)));
 assert.equal(document.activeElement.dataset.spaceId,spaces[1]);
 assert.equal(container.querySelectorAll('[data-space-id][tabindex="0"]').length,1);
 const filter=container.querySelector('.hand-dock input');filter.focus();await input(filter,'Mining');
 current=room({...prompt,spaces:[spaces[2]]});await render(gameElement(current,(...args)=>saved.push(args)));
 assert.equal(document.activeElement,filter,'polling must not steal focus from another panel');
 assert.equal(filter.value,'Mining');
 await render(gameElement({...current,status:'paused'},(...args)=>saved.push(args)));
 assert.equal(container.querySelector('[data-legal=true]'),null);
 await click(button(container.querySelector('.panel-shortcuts'),'Mars'));
 await eventOn(document.activeElement,'keydown',{key:'Enter'});
 assert.equal(container.querySelector('.prompt-space select').value,'');assert.equal(saved.length,0);
});

test('panel shortcuts follow moved panels and preserve payment through keyboard focus and mobile view changes',async t=>{
 const current=room({type:'projectCard',title:'Play a project',cards:[{name:'Mining Area',calculatedCost:17}]}),saved=[];
 const {container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const field=name=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith(name))?.querySelector('input');
 await input(field('Steel'),2);await input(field('M€'),14);
 await select(container.querySelector('[data-panel="hand"] .panel-position'),'players');
 assert.deepEqual([...container.querySelectorAll('.panel-shortcuts button')].map(b=>b.textContent),['Hand','Mars','Decision','Players']);
 const menu=container.querySelector('.workspace-controls'),summary=menu.querySelector('summary');
 menu.open=true;await click(button(menu,'Hand'));assert.equal(menu.open,false);
 const filter=container.querySelector('.hand-dock input');assert.equal(document.activeElement,filter);await input(filter,'Mining');
 await click(button(menu,'Players'));assert.equal(document.activeElement,container.querySelector('.player-summary'));
 await click(document.activeElement);assert.equal(document.activeElement,container.querySelector('.table-detail select'));
 await click(button(menu,'Mars'));assert.equal(document.activeElement,container.querySelector('[data-space-id][tabindex="0"]'));
 await click(button(menu,'Decision'));assert.equal(document.activeElement,container.querySelector('.decision-title h2'));
 const mobile=container.querySelector('.mobile-table-nav');await click(button(mobile,'Hand (1)'));
 assert.equal(document.activeElement,filter);assert.ok(container.querySelector('.table-surface').classList.contains('mobile-hand'));
 await click(button(mobile,'Players'));assert.equal(document.activeElement,container.querySelector('.player-summary'));
 await click(button(container,'Review choice'));assert.equal(document.activeElement,container.querySelector('.decision-title h2'));
 assert.ok(container.querySelector('.table-surface').classList.contains('mobile-action'));
 menu.open=true;await eventOn(button(menu,'Hand'),'keydown',{key:'Escape'});assert.equal(menu.open,false);assert.equal(document.activeElement,summary);
 await render(gameElement({...current,revision:2},(...args)=>saved.push(args)));
 assert.equal(document.activeElement,summary);assert.equal(filter.value,'Mining');
 assert.equal(field('Steel').value,'2');assert.equal(field('M€').value,'14');assert.equal(saved.length,0);
 assert.deepEqual(Object.keys(JSON.parse(localStorage.getItem(LAYOUT_KEY))).sort(),['bottom','left','order','right']);
 await click(container.querySelector('.confirm'));assert.equal(saved[0][1].response.card,'Mining Area');
 assert.deepEqual(Object.fromEntries(Object.entries(saved[0][1].response.payment).filter(([,amount])=>amount!==0)),{megacredits:14,steel:2});
});

test('a waiting decision remains a reachable named panel without stealing focus on updates',async t=>{
 const current=room(null),{container,render}=await mounted(t,gameElement(current));
 await click(button(container.querySelector('.panel-shortcuts'),'Decision'));
 const panel=container.querySelector('[data-panel="action"]');assert.equal(document.activeElement,panel);
 assert.equal(panel.getAttribute('aria-label'),'Decision panel');assert.equal(panel.getAttribute('tabindex'),'-1');
 await render(gameElement({...current,revision:2}));assert.equal(document.activeElement,panel);
});

test('decision arrival keeps another panel focused and exposes the new choice only when reviewed',async t=>{
 let current=room({type:'amount',title:'Choose an amount',min:0,max:4});const saved=[];
 const element=()=>gameElement(current,(...args)=>saved.push(args));const {container,render}=await mounted(t,element());
 await select(container.querySelector('[data-panel="action"] .panel-position'),'hand');
 await click(button(container.querySelector('.mobile-table-nav'),'Hand (1)'));
 const search=container.querySelector('.hand-dock input');await input(search,'Mining');
 assert.ok(document.activeElement===search);
 current=structuredClone(current);current.revision++;current.table.decisionSequence++;current.table.decision={type:'amount',title:'Choose a new amount',min:0,max:8};
 await render(element());assert.ok(document.activeElement===search,'a new choice must not interrupt hand browsing');
 assert.ok(container.querySelector('.table-surface').classList.contains('mobile-hand'));assert.equal(search.value,'Mining');
 const announcement=container.querySelector('.decision-announcement');assert.match(announcement.textContent,/Your next decision is ready/);
 assert.equal(announcement.closest('[data-panel]'),null,'arrival is announced outside panels hidden by the mobile view');
 current={...current,revision:current.revision+1};await render(element());
 assert.ok(document.activeElement===search);assert.ok(container.querySelector('.decision-announcement')===announcement);
 await click(button(container,'Review choice'));assert.ok(container.querySelector('.table-surface').classList.contains('mobile-action'));
 assert.ok(document.activeElement===container.querySelector('.decision-title h2'));assert.equal(saved.length,0);
 const position=container.querySelector('[data-panel="action"] .panel-position');await select(position,'board');assert.ok(document.activeElement===position);
 current=structuredClone(current);current.table.decisionSequence++;await render(element());
 assert.ok(document.activeElement===position,'position controls are layout work, even inside the decision panel');
});

test('decision arrival from waiting focuses its visible heading even without a new own-decision sequence',async t=>{
 let current=room(null);const {container,render}=await mounted(t,gameElement(current));
 await click(button(container.querySelector('.panel-shortcuts'),'Decision'));
 assert.ok(document.activeElement===container.querySelector('[data-panel="action"]'));
 current=structuredClone(current);current.revision++;current.table.decision={type:'amount',title:'Your new choice',min:0,max:3};
 await render(gameElement(current));
 assert.ok(document.activeElement===container.querySelector('.decision-title h2'),'waiting-to-ready focuses the heading without relying on an accepted own command');
 assert.ok(container.querySelector('.table-surface').classList.contains('mobile-action'));
 const control=container.querySelector('.prompt-counter input');control.focus();await input(control,2);
 current={...current,revision:current.revision+1};await render(gameElement(current));
 assert.ok(document.activeElement===control);assert.equal(control.value,'2','a poll preserves the edited choice and focus');
});

test('decision arrival preserves rules focus and closing a removed origin returns to the visible decision',async t=>{
 let current=room({type:'card',title:'Choose a card',min:1,max:1,cards:[{name:'Fish'}]});const saved=[];
 const element=()=>gameElement(current,(...args)=>saved.push(args));const {container,render}=await mounted(t,element());
 const origin=container.querySelector('.prompt-card .card-explain');origin.focus();await click(origin);
 const panel=container.querySelector('.reference-panel'),search=panel.querySelector('input');search.focus();await input(search,'production');
 current=structuredClone(current);current.table.decisionSequence++;current.table.decision={type:'amount',title:'Next amount',min:0,max:5};
 await render(element());assert.ok(document.activeElement===search,'an incoming decision must not take focus out of reference');
 assert.equal(search.value,'production');assert.equal(origin.isConnected,false);
 await eventOn(search,'keydown',{key:'Escape'});
 assert.equal(container.querySelector('.reference-panel'),null);assert.ok(document.activeElement===container.querySelector('.decision-title h2'));
 assert.ok(container.querySelector('.table-surface').classList.contains('mobile-action'));assert.equal(saved.length,0);
});

test('decision arrival reveals its panel before focusing and accepted follow-ups keep exact explicit submission',async t=>{
 let current=room(null);const saved=[],element=()=>gameElement(current,(...args)=>saved.push(args));
 const {container,render}=await mounted(t,element());
 await click(button(container.querySelector('.mobile-table-nav'),'Hand (1)'));document.activeElement.blur();
 assert.ok(document.activeElement===document.body);
 // Observe the class at the actual focus call, rather than only its eventual value.
 const oldFocus=dom.window.HTMLHeadingElement.prototype.focus,views=[];
 dom.window.HTMLHeadingElement.prototype.focus=function(...args){if(this.closest('.decision-title'))views.push(container.querySelector('.table-surface').classList.contains('mobile-action'));return oldFocus.apply(this,args);};
 t.after(()=>{dom.window.HTMLHeadingElement.prototype.focus=oldFocus;});
 current=structuredClone(current);current.table.decision={type:'amount',title:'Choose an amount',min:0,max:4};await render(element());
 assert.deepEqual(views,[true]);assert.ok(document.activeElement===container.querySelector('.decision-title h2'));
 await input(container.querySelector('.prompt-counter input'),3);container.querySelector('.confirm').focus();await click(container.querySelector('.confirm'));
 assert.equal(saved.length,1);assert.deepEqual(saved[0][1].response,{type:'amount',amount:3});
 current=structuredClone(current);current.table.decisionSequence++;current.table.decision={type:'space',title:'Choose an ocean',spaces};await render(element());
 assert.deepEqual(views,[true,true]);assert.ok(document.activeElement===container.querySelector('.decision-title h2'));
 assert.equal(container.querySelector('.prompt-space select').value,'');assert.equal(saved.length,1);
 assert.equal(container.querySelectorAll('.decision-scroll [role="status"]').length,0,'the decision notice has one live region outside the panel');
});

test('closing rules retains a surviving origin and never applies a delayed decision-focus request',async t=>{
 let current=room(null);const saved=[],element=()=>gameElement(current,(...args)=>saved.push(args));
 const {container,render}=await mounted(t,element());
 await click(button(container.querySelector('.mobile-table-nav'),'Hand (1)'));
 const origin=container.querySelector('.hand-cards .card-explain');origin.focus();await click(origin);
 const close=button(container.querySelector('.reference-panel'),'Close');assert.ok(document.activeElement===close);
 current=structuredClone(current);current.table.decisionSequence++;current.table.decision={type:'projectCard',title:'Play a project',cards:[{name:'Mining Area',calculatedCost:17}]};
 await render(element());assert.ok(document.activeElement===close);assert.ok(origin.isConnected);
 await click(close);assert.ok(document.activeElement===origin);assert.ok(container.querySelector('.table-surface').classList.contains('mobile-hand'));
 current={...current,revision:current.revision+1};await render(element());assert.ok(document.activeElement===origin);
 await click(button(container,'Review choice'));const steel=[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith('Steel')).querySelector('input');
 await input(steel,2);steel.focus();current={...current,revision:current.revision+1};await render(element());
 assert.ok(document.activeElement===steel);assert.equal(steel.value,'2');assert.equal(saved.length,0);
});

test('rules fallback reaches waiting or results when the old decision disappears',async t=>{
 let current;const saved=[],element=()=>gameElement(current,(...args)=>saved.push(args));
 const {container,render}=await mounted(t,null);
 for(const finished of [false,true]){
   current=room({type:'card',title:'Choose a card',min:1,max:1,cards:[{name:'Fish'}]});await render(element());
   const origin=container.querySelector('.prompt-card .card-explain');origin.focus();await click(origin);
   const close=button(container.querySelector('.reference-panel'),'Close');
   current=structuredClone(current);current.table.decisionSequence++;current.table.decision=null;
   if(finished){current.status='finished';current.table.game.phase='end';current.table.players.forEach((p,i)=>{p.score={...current.table.players[0].score,total:50+i};});}
   await render(element());assert.equal(origin.isConnected,false);assert.ok(document.activeElement===close);
   assert.equal(container.querySelector('.decision-announcement').textContent,'','waiting/results never announce a ready decision');
   await click(close);
   assert.ok(document.activeElement===container.querySelector(finished?'.results h2':'[data-panel="action"]'));
   assert.ok(container.querySelector('.table-surface').classList.contains(finished?'mobile-board':'mobile-action'));
   await render(null);
 }
 assert.equal(saved.length,0);
});

test('decision arrival leaves management and uncertain-request recovery in control of focus',async t=>{
 let current=room(null);const saved=[],element=(extra={})=>gameElement(current,(...args)=>saved.push(args),extra);
 const {container,render}=await mounted(t,element());
 const menu=container.querySelector('.table-management details');menu.open=true;const origin=button(menu,'Delete game');origin.focus();await click(origin);
 const review=container.querySelector('.table-management-review'),name=review.querySelector('input');name.focus();await input(name,'Six friends');
 current=structuredClone(current);current.revision++;current.table.decisionSequence++;current.table.decision={type:'amount',title:'New choice',min:0,max:4};
 await render(element());assert.ok(document.activeElement!==container.querySelector('.decision-title h2'));
 assert.equal(name.value,'Six friends');assert.equal(button(review,'Delete permanently').disabled,true);
 assert.match(review.textContent,/table changed while you were reviewing/);
 await click(button(review,'Cancel'));assert.ok(document.activeElement===origin);
 await click(button(container,'Review choice'));const heading=container.querySelector('.decision-title h2');
 current=structuredClone(current);current.table.decisionSequence++;current.table.decision={type:'amount',title:'Recovered choice',min:0,max:6};
 const counter=container.querySelector('.prompt-counter input');counter.focus();
 await render(element({disabled:true,blocked:'Check your last request'}));
 assert.ok(document.activeElement!==heading,'recovery does not move focus to the new decision');assert.equal(container.querySelector('.confirm').disabled,true);
 await render(element());assert.ok(document.activeElement!==heading,'clearing recovery does not apply a delayed automatic focus');
 await click(button(container,'Review choice'));assert.ok(document.activeElement===heading);
 assert.equal(saved.length,0);
});

test('six-player objective comparison and linked player/rule inspection preserve the pending payment',async t=>{
 const current=room({type:'projectCard',title:'Play a project',cards:[{name:'Mining Area',calculatedCost:17}]}),saved=[];
 const terraformer=current.table.game.milestones.find(m=>m.name==='Terraformer');
 terraformer.scores[0]={color:'red',score:35,claimable:true};current.table.players[0].resources.megacredits=0;
 const {container}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const field=name=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith(name))?.querySelector('input');
 await input(field('Steel'),9);await click(button(container,'Compare objectives'));
 assert.equal(document.activeElement,container.querySelector('.objectives-heading'));
 const comparison=container.querySelector('.objective-comparison');assert.match(comparison.textContent,/Meeting a condition does not claim it/);
 assert.equal(comparison.querySelectorAll('.objective-card').length,10);
 const milestone=container.querySelector('[data-objective="Terraformer"]');assert.equal(milestone.querySelectorAll('tbody tr').length,6);
 assert.match(milestone.querySelector('tr[data-own=true]').textContent,/35 \/ 35Met/);
 assert.match(milestone.querySelector('caption').textContent,/Terraformer progress/);
 assert.equal(milestone.querySelectorAll('th[scope=row]').length,6);
 await click([...milestone.querySelectorAll('tbody button')].at(-1));
 assert.equal(container.querySelector('.table-detail select').value,'purple');assert.equal(document.activeElement,container.querySelector('.table-detail select'));
 await click(button(container,'Objectives'));const rules=button(container,'Milestone rules');rules.focus();await click(rules);
 assert.ok(container.querySelector('.reference-panel'));await click(button(container,'Close'));assert.equal(document.activeElement,rules);
 assert.equal(field('Steel').value,'9');assert.equal(field('M€').value,'0');assert.equal(saved.length,0);
 await click(container.querySelector('.confirm'));assert.equal(saved[0][1].response.payment.steel,9);assert.equal(saved[0][1].response.payment.megacredits,0);
});

test('award comparisons distinguish production estimates, tied ranks, funding order and two-player rules',async t=>{
 let current=room(null);const color=current.table.players.map(p=>p.color);
 for(const [name,values] of [['Thermalist',[10,10,9,3,2,1]],['Miner',[10,9,9,2,1,0]],['Banker',[-5,-2,0,0,1,2]]])current.table.game.awards.find(a=>a.name===name).scores=values.map((score,i)=>({color:color[i],score}));
 const {container,render}=await mounted(t,gameElement(current));await click(button(container,'Objectives'));
 const award=name=>container.querySelector(`[data-objective="${name}"]`);
 const ranks=name=>[...award(name).querySelectorAll('tbody tr')].map(row=>row.lastElementChild.textContent);
 assert.deepEqual(ranks('Thermalist'),['1st (tied)','1st (tied)','3rd','4th','5th','6th']);
 assert.deepEqual(ranks('Miner'),['1st','2nd (tied)','2nd (tied)','4th','5th','6th']);
 assert.match(award('Thermalist').textContent,/Estimate after production.*energy converted to heat/s);
 assert.match(award('Miner').textContent,/Includes steel and titanium stocks plus their production/);
 assert.match(award('Banker').textContent,/Current comparison/);assert.match(award('Banker').querySelector('tbody tr').textContent,/Player 6/);
 assert.match(container.querySelector('.objective-comparison').textContent,/Next regular funding costs 8 M€.*Vitor's first action can fund an award for free/s);
 assert.doesNotMatch(award('Thermalist').textContent,/wins|winner/);
 for(const [count,cost] of [[1,14],[2,20]]){
   current=structuredClone(current);current.table.game.awards[count-1].color='purple';current.table.game.awards[count-1].playerName='Player 6';
   await render(gameElement(current));assert.match(container.querySelector('.objective-comparison').textContent,new RegExp(`Next regular funding costs ${cost} M€`));
 }
 current=structuredClone(current);current.table.players=current.table.players.slice(0,2);
 for(const award of current.table.game.awards)award.scores=award.scores.slice(0,2);
 await render(gameElement(current));assert.match(container.querySelector('.objective-comparison').textContent,/Two-player scoring: first place receives 5 VP; no second-place points/);
 delete current.table.game.awards.find(a=>a.name==='Thermalist').scoreBasis;await render(gameElement(structuredClone(current)));
 assert.match(award('Thermalist').textContent,/Reported comparison/);assert.doesNotMatch(award('Thermalist').textContent,/Estimate after production/);
});

test('claimed criteria and closed funding remain clear, and completed games can browse objectives and return to results',async t=>{
 let current=room(null);current.table.game.milestones.forEach((m,i)=>{m.scores=[];if(i<3){m.color='red';m.playerName='Player 1';}});
 current.table.game.awards.forEach((a,i)=>{if(i<3){a.color='purple';a.playerName='Player 6';}else a.scores=[];});
 const {container,render}=await mounted(t,gameElement(current));await click(button(container,'Objectives'));
 assert.match(container.querySelector('[data-objective="Terraformer"]').textContent,/35 TR.*Claimed by Player 1 · 5 VP secured/);
 assert.match(container.querySelector('[data-objective="Builder"]').textContent,/8 building tags.*all three slots filled/);
 assert.equal(container.querySelector('[data-objective="Builder"] table'),null);
 assert.match(container.querySelector('.objective-comparison').textContent,/All funding slots are filled/);
 assert.match(container.querySelector('[data-objective="Thermalist"]').textContent,/Not funded · all three slots filled/);
 current=structuredClone(current);current.status='finished';current.table.game.phase='end';
 current.table.players.forEach((p,i)=>{p.hasRequiredDecision=false;p.score={...current.table.players[0].score,total:50+i};});
 current.table.game.awards.forEach(a=>a.scoreBasis='final');
 await render(gameElement(current));assert.ok(container.querySelector('.results'),'completion opens the result even when comparison was previously open');
 assert.match(container.querySelector('.results h2').textContent,/Player 6 wins/);
 await click(button(container,'Objectives'));assert.match(container.querySelector('[data-objective="Landlord"]').textContent,/Funded by Player 6.*Final comparison/s);
 assert.match(container.querySelector('[data-objective="Builder"]').textContent,/Not claimed · no VP/);
 assert.match(container.querySelector('[data-objective="Thermalist"]').textContent,/Not funded · no VP/);
 assert.doesNotMatch(container.querySelector('.objective-comparison').textContent,/Next regular funding/);
 await render(gameElement({...current,revision:2}));assert.ok(container.querySelector('.objective-comparison'),'a poll does not force the results view again');
 await click(button(container,'Results'));assert.ok(container.querySelector('.results'));
});

test('solo objective comparison replaces multiplayer slots and retains the chosen goal and deadline',async t=>{
 let current=room(null);current.table.players=current.table.players.slice(0,1);current.table.game.lastSoloGeneration=14;current.settings.prelude=false;
 const {container,render}=await mounted(t,gameElement(current));
 assert.doesNotMatch(container.querySelector('.rail-objectives').textContent,/\/ 3/);
 await click(button(container.querySelector('.rail-objectives'),'Solo objective'));
 assert.match(container.querySelector('.objective-comparison').textContent,/Milestones and awards are not used in solo play.*Complete oxygen, temperature and all nine oceans by generation 14/s);
 current=structuredClone(current);current.settings.prelude=true;current.settings.soloTR=true;current.table.game.lastSoloGeneration=12;
 await render(gameElement(current));assert.match(container.querySelector('.objective-comparison').textContent,/Reach 63 TR by generation 12/);
 assert.equal(container.querySelector('.objective-card'),null);
});

test('solo goal progress and last-generation reminders preserve payments through help, panels and polls',async t=>{
 let current=room({type:'projectCard',title:'Play a project',cards:[{name:'Mining Area',calculatedCost:17}]});
 current.table.players=current.table.players.slice(0,1);current.settings.prelude=false;
 Object.assign(current.table.game,{generation:13,lastSoloGeneration:14,oxygen:13,temperature:6,oceans:8});
 const saved=[],element=()=>gameElement(current,(...args)=>saved.push(args));
 const {container,render}=await mounted(t,element());
 const field=name=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith(name))?.querySelector('input');
 await input(field('Steel'),2);const edited=field('Steel');
 assert.match(container.querySelector('.generation-track').textContent,/Generation 13 \/ 14Terraform · 3 tracks left/);
 await click(button(container,'Objectives'));const progress=()=>container.querySelector('.solo-objective-progress');
 assert.match(progress().querySelector('[data-goal="temperature"]').textContent,/6°C \/ \+8°C1 step remaining/);
 assert.match(progress().querySelector('[data-goal="oxygen"]').textContent,/13% \/ 14%1 step remaining/);
 assert.match(progress().querySelector('[data-goal="oceans"]').textContent,/8 \/ 91 ocean remaining/);
 assert.match(progress().textContent,/1 more generation after this one/);
 assert.equal(progress().getAttribute('aria-label'),'Solo goal progress');
 assert.equal(progress().querySelector('[role="status"],[aria-live]'),null,'polls do not add a repeating goal announcement');
 const rules=button(container.querySelector('.objective-comparison'),'Solo rules');rules.focus();await click(rules);await click(button(container,'Close'));assert.ok(document.activeElement===rules);
 await select(container.querySelector('[data-panel="action"] .panel-position'),'board');await eventOn(container.querySelector('.divider-bottom'),'keydown',{key:'ArrowUp'});
 current=structuredClone(current);current.revision++;current.table.game.generation=14;current.table.game.oxygen=14;
 await render(element());assert.match(container.querySelector('.generation-track').textContent,/Final generation · 2 tracks left/);
 assert.match(progress().textContent,/Final generation: meet the objective before finishing your action phase/);
 assert.match(progress().querySelector('[data-goal="oxygen"]').textContent,/Target reached/);
 assert.ok(field('Steel')===edited);assert.equal(field('Steel').value,'2');assert.equal(field('M€').value,'13');
 current=structuredClone(current);current.status='archived';await render(element());assert.equal(container.querySelector('.confirm').disabled,true);
 assert.match(progress().textContent,/by generation 14/);assert.equal(saved.length,0);
 current={...current,status:'playing'};await render(element());await click(container.querySelector('.confirm'));
 assert.equal(saved.length,1);assert.equal(saved[0][1].response.payment.steel,2);assert.equal(saved[0][1].response.payment.megacredits,13);
 assert.deepEqual(Object.keys(JSON.parse(localStorage.getItem(LAYOUT_KEY))).sort(),['bottom','left','order','right']);
 assert.equal(localStorage.length,1,'goal state is not stored as a device preference');
});

for(const prelude of [false,true])test(`solo ${prelude?'Prelude':'base'} final greenery keeps the real choice through rules and panel changes, then shows the reported result`,async t=>{
 const game=await replayGame(fixture({count:1,prelude,soloTR:true}),[]),player=game.players[0];
 for(let step=0;game.phase!=='action'&&step<30;step++){
   player.process(minimalResponse(player.getWaitingFor().toModel(player)));await Promise.resolve();
 }
 assert.equal(game.phase,'action');game.generation=prelude?12:14;player.terraformRating=63;
 Reflect.set(game,'oxygenLevel',13);Reflect.set(game,'temperature',8);
 game.board.spaces.filter(s=>s.spaceType==='ocean').slice(0,9).forEach(s=>{s.tile={tileType:1};s.player=undefined;});
 player.production.override({plants:1});player.plants=player.plantsNeededForGreenery-1;
 player.process(findChoice(player.getWaitingFor().toModel(player),p=>p.type==='option'&&titleText(p.title)==='Pass for this generation'));await Promise.resolve();
 assert.equal(game.phase,'production');
 let current=room(null,{title:'Solo deadline',settings:{prelude,corporateEra:true,soloTR:true},table:projectGame(game,player.id,1)});
 const saved=[],element=()=>gameElement(current,(...args)=>saved.push(args));
 const {container,render}=await mounted(t,element());
 assert.match(container.querySelector('.generation-track').textContent,/Final greenery · scoring/);
 const note=container.querySelector('.final-greenery-note');assert.match(note.textContent,/does not raise oxygen or TR.*Normal placement bonuses still apply/s);
 assert.doesNotMatch(container.querySelector('.generation-track').textContent,/objective achieved/);
 const spacePrompt=current.table.decision.options.find(p=>p.type==='space');
 const spaceId=spacePrompt.spaces.find(id=>game.board.getSpaceOrThrow(id).bonus.length===0);assert.ok(spaceId);
 await click(button(container,'Select space for greenery tile'));await click(container.querySelector(`[data-space-id="${spaceId}"]`));
 const rules=button(note,'Solo rules');rules.focus();await click(rules);await click(button(container,'Close'));assert.ok(document.activeElement===rules);
 await select(container.querySelector('[data-panel="action"] .panel-position'),'board');await eventOn(container.querySelector('.divider-right'),'keydown',{key:'ArrowLeft'});
 current={...current,revision:2};await render(element());
 assert.equal(container.querySelector(`[data-space-id="${spaceId}"]`).getAttribute('aria-pressed'),'true');assert.equal(saved.length,0);
 await click(container.querySelector('.confirm'));assert.equal(saved.length,1);
 const expected=findChoice(current.table.decision,p=>p.type==='space');expected.response.spaceId=spaceId;
 assert.deepEqual(saved[0][1].response,expected);player.process(saved[0][1].response);await Promise.resolve();
 assert.equal(game.phase,'end');assert.equal(game.getOxygenLevel(),13);assert.equal(player.terraformRating,63);
 current={...current,status:'finished',revision:3,table:projectGame(game,player.id,3)};await render(element());
 assert.equal(container.querySelector('.final-greenery-note'),null);
 assert.equal(container.querySelector('.results h2').textContent,'Solo objective achieved');
 assert.match(container.querySelector('.results [data-goal="tr"]').textContent,/63 \/ 63 TRTarget reached/);
 assert.match(container.querySelector('.results').textContent,new RegExp(`by generation ${prelude?12:14}`));
 await click(button(container,'Objectives'));assert.equal(container.querySelectorAll('[data-goal]').length,1);
 await click(button(container,'Results'));assert.equal(saved.length,1,'navigation never submits a second placement or starts a rematch');
});

test('solo results show the shortfall for both objectives without allowing score or current targets to override the result',async t=>{
 let current=room(null),saved=[];
 current.table.players=current.table.players.slice(0,1);current.table.players[0].score.total=200;current.table.players[0].terraformRating=62;
 Object.assign(current.table.game,{phase:'end',soloWin:false,oxygen:13,temperature:8,oceans:9});current.status='finished';
 const element=()=>gameElement(current,(...args)=>saved.push(args));const {container,render}=await mounted(t,element());
 for(const prelude of [false,true])for(const soloTR of [false,true]){
   current=structuredClone(current);current.settings={...current.settings,prelude,soloTR};current.table.game.generation=current.table.game.lastSoloGeneration=prelude?12:14;
   await render(element());assert.equal(container.querySelector('.results h2').textContent,'Solo objective not reached');
   const rows=container.querySelectorAll('.results [data-goal]');assert.equal(rows.length,soloTR?1:3);
   assert.match(container.querySelector(`.results [data-goal="${soloTR?'tr':'oxygen'}"]`).textContent,soloTR?/1 TR remaining/:/1 step remaining/);
   assert.doesNotMatch(container.querySelector('.results').textContent,/more generations|Final generation: meet/);
 }
 current=structuredClone(current);current.table.players[0].terraformRating=70;current.table.game.oxygen=14;await render(element());
 assert.equal(container.querySelector('.results h2').textContent,'Solo objective not reached');
 assert.equal(saved.length,0);assert.equal(container.querySelector('.final-greenery-note'),null);
});

test('activity visibility, typed mentions, generation search and reference links preserve the pending payment',async t=>{
 const current=room({type:'projectCard',title:'Play a project',cards:[{name:'Mining Area',calculatedCost:17}]}),saved=[];
 current.table.history=[
   {sequence:1,visibility:'public',generation:1,type:1,message:'Generation ${0}',data:[{type:1,value:'1'}]},
   {sequence:2,visibility:'public',generation:1,message:'${0} played ${1}',data:[{type:2,value:'red'},{type:3,value:'Mining Area'}]},
   {sequence:3,visibility:'private',generation:1,message:'${0} drew ${1}',data:[{type:2,value:'red'},{type:14,value:['Fish','Tardigrades']}]},
   {sequence:4,visibility:'public',generation:1,message:'${0} removed 1:r:plants: from ${1}',data:[{type:2,value:'green'},{type:2,value:'red'}]},
   {sequence:5,visibility:'public',generation:1,message:'Raw ${0} ${1}',data:[{type:1,value:'red'},{type:1,value:'<img src=x onerror=alert(1)>'}]},
   {sequence:6,message:'Legacy event',data:[]},
 ];
 const {container}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const field=name=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith(name))?.querySelector('input');
 await input(field('Steel'),2);assert.doesNotMatch(container.querySelector('.recent-activity').textContent,/Fish|Tardigrades/);
 assert.match(container.querySelector('.recent-activity').textContent,/Raw red/);assert.equal(container.querySelector('img'),null);
 await click(button(container,'View activity'));assert.equal(document.activeElement,container.querySelector('.activity-heading'));
 const activity=container.querySelector('.activity-panel'),filter=label=>[...activity.querySelectorAll('label')].find(l=>l.textContent.startsWith(label)).querySelector('input,select');
 assert.equal(activity.querySelectorAll('li').length,5);assert.ok(activity.querySelector('[aria-label="Generation 1 events"]'));
 await select(filter('Visibility'),'private');assert.equal(activity.querySelectorAll('li').length,1);assert.match(activity.querySelector('li').textContent,/Only you.*Fish, Tardigrades/);
 const card=activity.querySelector('[aria-label="Explain Fish from activity"]');card.focus();await click(card);assert.ok(container.querySelector('.reference-panel'));
 await click(button(container,'Close'));assert.equal(document.activeElement,card);
 await select(filter('Visibility'),'all');await select(filter('Player mentioned'),'red');assert.equal(activity.querySelectorAll('li').length,3,'mentions include the target, not an inferred actor or a raw color word');
 await input(filter('Search activity'),'FISH');assert.equal(activity.querySelectorAll('li').length,1);
 await click(activity.querySelector('[aria-label="Inspect Player 1 from activity"]'));
 assert.equal(activity.hidden,true);assert.equal(document.activeElement,container.querySelector('.table-detail select'));
 await click(button(container,'Activity'));assert.equal(filter('Search activity').value,'FISH');assert.equal(activity.querySelectorAll('li').length,1);
 await click(button(activity,'Clear filters'));await select(filter('Generation'),'unmarked');assert.match(activity.querySelector('li').textContent,/RecordedLegacy event/);
 assert.equal(activity.querySelector('time'),null);assert.equal(saved.length,0);assert.equal(field('Steel').value,'2');assert.equal(field('M€').value,'13');
 await click(container.querySelector('.confirm'));assert.equal(saved[0][1].response.payment.steel,2);assert.equal(saved[0][1].response.payment.megacredits,13);
});

test('new activity waits for review, retains focused entries and pages older events without invented times',async t=>{
 let current=room(null);const entry=sequence=>({sequence,visibility:'public',generation:2,message:'${0} played ${1}, event ${2}',data:[{type:2,value:'green'},{type:3,value:'Fish'},{type:1,value:String(sequence)}]});
 current.table.history=Array.from({length:105},(_,i)=>entry(i+1));
 const {container,render}=await mounted(t,gameElement(current));await click(button(container,'Activity'));
 const activity=container.querySelector('.activity-panel');assert.equal(activity.querySelectorAll('li').length,50);
 assert.equal(activity.querySelector('li').dataset.eventSequence,'105');
 const focused=activity.querySelector('[data-event-sequence="80"] [aria-label="Explain Fish from activity"]');focused.focus();
 current=structuredClone(current);current.revision++;current.table.history.push(entry(106),entry(107),entry(108));await render(gameElement(current));
 assert.equal(document.activeElement,focused);assert.equal(activity.querySelector('[data-event-sequence="108"]'),null);
 assert.match(activity.querySelector('[role=status]').textContent,/3 new recorded events available/);
 assert.equal(activity.querySelector('.history').hasAttribute('aria-live'),false);
 await click(button(activity,'Show new events'));assert.equal(document.activeElement,activity.querySelector('h2'));
 assert.equal(activity.querySelector('li').dataset.eventSequence,'108');assert.equal(activity.querySelectorAll('li').length,50);
 await click(button(activity,'Show older events'));assert.equal(activity.querySelectorAll('li').length,100);
 await click(button(activity,'Show older events'));assert.equal(activity.querySelectorAll('li').length,108);assert.equal(button(activity,'All matching events shown').disabled,true);
 await render(gameElement({...current,revision:current.revision+1}));assert.equal(activity.querySelectorAll('li').length,108);assert.equal(activity.querySelector('[role=status]'),null);
 assert.equal(activity.querySelector('time'),null);
});

test('activity preferences survive panel moves but clear when the table or seat changes',async t=>{
 let current=room(null);current.table.history=[{sequence:1,visibility:'private',generation:1,message:'Private old-seat note',data:[]}];
 const {container,render}=await mounted(t,gameElement(current));await click(button(container,'Activity'));
 let activity=container.querySelector('.activity-panel'),query=activity.querySelector('input');await input(query,'old-seat');
 await select(container.querySelector('[data-panel="board"] .panel-position'),'players');
 assert.equal(container.querySelector('.activity-panel'),activity);assert.equal(query.value,'old-seat');
 assert.ok(!localStorage.getItem(LAYOUT_KEY).includes('old-seat'));assert.equal(sessionStorage.length,0);
 current=structuredClone(current);current.table.seatId='p-1';current.table.color='green';current.table.history=[{sequence:1,visibility:'private',generation:1,message:'Private new-seat note',data:[]}];
 await render(gameElement(current));activity=container.querySelector('.activity-panel');assert.equal(activity.querySelector('input').value,'');
 assert.match(activity.textContent,/new-seat/);assert.doesNotMatch(activity.textContent,/old-seat/);
 await input(activity.querySelector('input'),'new-seat');
 current=structuredClone(current);current.id='g-another-table-12345678';current.table.history=[];
 await render(gameElement(current));activity=container.querySelector('.activity-panel');assert.equal(activity.querySelector('input').value,'');assert.doesNotMatch(activity.textContent,/new-seat/);
 assert.match(activity.textContent,/Activity will appear after the first recorded events/);
});

for(const deniedStatus of [403,404])test(`catalog retry restores the actual App and HTTP ${deniedStatus} clears contextual private details`,async t=>{
 const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;history.replaceState(null,'','/');sessionStorage.clear();});
 const current=room({type:'card',title:'Choose a project',min:1,max:1,cards:[{name:'Mining Area'}]});
 current.table.history=[{sequence:1,visibility:'private',generation:1,message:'Private activity token ${0}',data:[{type:3,value:'Fish'}]}];
 history.replaceState(null,'',`/#/table/${current.id}`);
 let catalogs=0,denied=false;
 globalThis.fetch=async url=>{
  if(url==='/api/me')return Response.json({id:'owner',email:'owner@example.com'});
  if(url==='/api/catalog'){catalogs++;return catalogs===1?new Response('unavailable',{status:503}):Response.json(rawCatalog);}
  if(String(url).startsWith(`/api/rooms/${current.id}`))return denied?Response.json({error:{code:'access_denied',message:'Access ended'}},{status:deniedStatus}):Response.json({room:current});
  if(url==='/api/rooms')return Response.json({rooms:[]});
  throw new Error('Unexpected request');
 };
 const {container}=await mounted(t,React.createElement(App));
 await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20));});
 assert.ok(button(container,'Retry card reference'));
 await click(button(container,'Retry card reference'));
 const radio=container.querySelector('.prompt-card input');await click(radio);
 await click(button(container,'Activity'));await click(container.querySelector('[aria-label="Explain Fish from activity"]'));assert.ok(container.querySelector('[role="dialog"]'));
 denied=true;await act(async()=>{window.dispatchEvent(new Event('focus'));await new Promise(resolve=>setTimeout(resolve,20));});
 assert.equal(container.querySelector('[role="dialog"]'),null);assert.equal(container.querySelector('.prompt-card'),null);
 assert.equal(container.querySelector('.activity-panel'),null);assert.doesNotMatch(container.textContent,/Private activity token/);
 assert.ok(button(container,'All tables'));
});

test('an uncertain request stays bound to its original table while another table can be read',async t=>{
 const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;history.replaceState(null,'','/');sessionStorage.clear();});
 const a=room({type:'option',title:'Choose'}),b=room({type:'option',title:'Choose'},{id:'g-second-table-12345678',title:'Second table'});
 const pending={endpoint:`/api/rooms/${a.id}`,tableTitle:a.title,body:{commandId:'kept-command-12345678',expectedRevision:1,type:'decision',promptId:a.table.promptId,response:{type:'option'}}};
 sessionStorage.setItem('mars-pending:owner',JSON.stringify(pending));
 history.replaceState(null,'',`/#/table/${b.id}`);
 const writes=[],reads=[];
 globalThis.fetch=async (url,options)=>{
  if(url==='/api/me')return Response.json({id:'owner',email:'owner@example.com'});
  if(url==='/api/catalog')return Response.json(rawCatalog);
  if(options.method==='POST'){writes.push({endpoint:url,body:JSON.parse(options.body)});return Response.json({room:{...a,revision:2},duplicate:true});}
  reads.push(url);if(String(url).startsWith(`/api/rooms/${b.id}`))return Response.json({room:b});
  throw new Error('Unexpected read');
 };
 const {container}=await mounted(t,React.createElement(App));
 await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20));});
 assert.ok(reads.includes(`/api/rooms/${b.id}`));
 assert.equal(container.querySelector('.table-heading h1').textContent,b.title);
 assert.match(container.querySelector('.retry').textContent,/for Six friends/);
 assert.equal(container.querySelector('.confirm').disabled,true);
 await click(button(container,'Retry last request'));
 assert.deepEqual(writes,[{endpoint:pending.endpoint,body:pending.body}]);
 assert.equal(container.querySelector('.table-heading h1').textContent,b.title);
 assert.equal(container.querySelector('.retry'),null);
 assert.equal(sessionStorage.getItem('mars-pending:owner'),null);
});

test('an unfinished game can be archived and restored from the host controls',async t=>{
 const saved=[],current=room({type:'option',title:'Choose an action'});
 const {container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 await click(container.querySelector('.table-management summary'));
 await click(button(container,'Archive game'));
 assert.equal(saved.length,0);assert.match(container.querySelector('[role="dialog"]').textContent,/even if it has not finished/);
 await click(button(container,'Cancel'));assert.equal(saved.length,0);
 await click(button(container,'Archive game'));await click(button(container,'Confirm archive'));
 assert.deepEqual(saved,[['archive',{expectedRevision:1}]]);
 await render(gameElement({...current,status:'archived',revision:2},(...args)=>saved.push(args)));
 assert.equal(container.querySelector('.confirm').disabled,true);
 assert.equal(container.querySelector('.confirm').textContent,'Game archived');
 assert.match(container.textContent,/progress is saved/);
 await click(button(container,'Restore game'));assert.deepEqual(saved[1],['restore']);
});

test('delete requires the exact name, stops on a newer revision, and is absent for guests',async t=>{
 const saved=[],current=room({type:'option',title:'Choose'});
 const {container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 await click(container.querySelector('.table-management summary'));await click(button(container,'Delete game'));
 assert.equal(button(container,'Delete permanently').disabled,true);
 await input(container.querySelector('.table-management-review input'),'wrong');
 assert.equal(button(container,'Delete permanently').disabled,true);
 await input(container.querySelector('.table-management-review input'),current.title);
 assert.equal(button(container,'Delete permanently').disabled,false);
 await render(gameElement({...current,revision:2},(...args)=>saved.push(args)));
 assert.equal(button(container,'Delete permanently').disabled,true);assert.match(container.textContent,/table changed while you were reviewing/);
 await click(button(container,'Cancel'));await click(button(container,'Delete game'));
 await input(container.querySelector('.table-management-review input'),current.title);
 await click(button(container,'Delete permanently'));
 assert.deepEqual(saved,[['delete',{expectedRevision:2,confirmTitle:current.title}]]);
 await render(gameElement({...current,isHost:false}));
 assert.equal(container.querySelector('.table-management'),null);
});

test('the actual App separates archived games and retries a lost delete response before returning to the list',async t=>{
 const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;history.replaceState(null,'','/');sessionStorage.clear();});
 history.replaceState(null,'','/');
 const active=room({type:'option',title:'Choose'}),archived=room({type:'option',title:'Choose'},{id:'g-archived-table-12345',title:'Old test game',status:'archived'});
 const writes=[];let removed=false;
 globalThis.fetch=async(url,options)=>{
  if(url==='/api/me')return Response.json({id:'owner',email:'owner@example.com'});
  if(url==='/api/catalog')return Response.json(rawCatalog);
  if(url==='/api/rooms')return Response.json({rooms:[active]});
  if(url==='/api/rooms?archived=true')return Response.json({rooms:removed?[]:[archived]});
  if(String(url).startsWith(`/api/rooms/${archived.id}`)){
    if(options.method==='POST'){writes.push(JSON.parse(options.body));removed=true;if(writes.length===1)throw new Error('Response lost after deletion');return Response.json({deleted:true,roomId:archived.id,duplicate:true});}
    return Response.json({room:archived});
  }
  throw new Error('Unexpected request');
 };
 const {container}=await mounted(t,React.createElement(App));
 await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20));});
 assert.equal(container.querySelector('.room-card h2').textContent,active.title);
 await click(button(container,'Archived games'));
 assert.equal(container.querySelectorAll('.room-card').length,1);
 assert.equal(container.querySelector('.room-card h2').textContent,archived.title);
 await act(async()=>{history.replaceState(null,'',`/#/table/${archived.id}`);window.dispatchEvent(new Event('hashchange'));await new Promise(resolve=>setTimeout(resolve,20));});
 await click(container.querySelector('.table-management summary'));await click(button(container,'Delete game'));
 await input(container.querySelector('.table-management-review input'),archived.title);await click(button(container,'Delete permanently'));
 assert.equal(writes.length,1);assert.equal(writes[0].type,'delete');assert.equal(writes[0].confirmTitle,archived.title);
 assert.ok(sessionStorage.getItem('mars-pending:owner'));
 await click(button(container,'Retry last request'));
 assert.equal(writes.length,2);assert.deepEqual(writes[1],writes[0]);
 assert.equal(location.hash,'');assert.equal(container.querySelector('.table-surface'),null);assert.equal(container.querySelector('[role="dialog"]'),null);
 assert.equal(container.querySelector('.room-card'),null);assert.match(container.textContent,/No archived games/);
 assert.equal(sessionStorage.getItem('mars-pending:owner'),null);
});

async function eventOn(element,type,values={}){
 assert.ok(element);
 await act(async()=>{const event=new dom.window.Event(type,{bubbles:true,cancelable:true});for(const [key,value] of Object.entries(values))Object.defineProperty(event,key,{value});element.dispatchEvent(event);});
}

test('pointer and keyboard dividers resize panels while preserving an edited payment',async t=>{
 const saved=[],current=room({type:'projectCard',title:'Play a project',cards:[{name:'Mining Area',calculatedCost:17}]});
 const {container}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const field=name=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith(name))?.querySelector('input');
 await input(field('Steel'),2);
 const left=container.querySelector('.divider-left'),right=container.querySelector('.divider-right'),bottom=container.querySelector('.divider-bottom');
 const before=Number(left.getAttribute('aria-valuenow'));
 await eventOn(left,'keydown',{key:'ArrowRight'});
 assert.equal(Number(left.getAttribute('aria-valuenow')),before+16);
 await eventOn(left,'pointerdown',{button:0,pointerId:1,clientX:300,clientY:300});
 await eventOn(left,'pointermove',{pointerId:1,clientX:340,clientY:300});await eventOn(left,'pointerup',{pointerId:1});
 assert.equal(Number(left.getAttribute('aria-valuenow')),before+56);
 const rightBefore=Number(right.getAttribute('aria-valuenow'));
 await eventOn(right,'pointerdown',{button:0,pointerId:2,clientX:600,clientY:300});
 await eventOn(right,'pointermove',{pointerId:2,clientX:550,clientY:300});await eventOn(right,'pointerup',{pointerId:2});
 assert.equal(Number(right.getAttribute('aria-valuenow')),rightBefore+50);
 const bottomBefore=Number(bottom.getAttribute('aria-valuenow'));
 await eventOn(bottom,'pointerdown',{button:0,pointerId:3,clientX:300,clientY:600});
 await eventOn(bottom,'pointermove',{pointerId:3,clientX:300,clientY:550});await eventOn(bottom,'pointerup',{pointerId:3});
 assert.equal(Number(bottom.getAttribute('aria-valuenow')),bottomBefore+50);
 assert.equal(field('Steel').value,'2');assert.equal(field('M€').value,'13');assert.equal(saved.length,0);
 assert.deepEqual(Object.keys(JSON.parse(localStorage.getItem(LAYOUT_KEY))).sort(),['bottom','left','order','right']);
 assert.ok(!localStorage.getItem(LAYOUT_KEY).includes('Mining Area'));
 await click(container.querySelector('.confirm'));assert.equal(saved[0][1].response.payment.steel,2);
});

const displayControl=(container,label)=>[...container.querySelectorAll('.display-controls label')].find(element=>element.textContent.startsWith(label))?.querySelector('select');

test('table display changes preserve card content, filters, panel layout and an edited payment until explicit confirmation',async t=>{
 const saved=[],current=room({type:'projectCard',title:'Play a project',cards:[{name:'Mining Area',calculatedCost:17}]});
 const {container}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const field=name=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith(name))?.querySelector('input');
 await input(field('Steel'),2);const edited=field('Steel');
 await select(container.querySelector('[data-panel="hand"] .panel-position'),'players');
 await eventOn(container.querySelector('.divider-left'),'keydown',{key:'ArrowRight'});
 await input(container.querySelector('.hand-dock input'),'Mining');
 const layout=localStorage.getItem(LAYOUT_KEY),card=container.querySelector('.hand-cards .game-card'),content=card.textContent;
 const menu=container.querySelector('.display-controls'),surface=container.querySelector('.table-surface');
 await click(menu.querySelector('summary'));await select(displayControl(container,'Table spacing'),'compact');await select(displayControl(container,'Table motion'),'reduce');
 assert.equal(surface.dataset.density,'compact');assert.equal(surface.dataset.motion,'reduce');
 assert.ok(field('Steel')===edited);assert.ok(container.querySelector('.hand-cards .game-card')===card);assert.equal(card.textContent,content);
 assert.equal(field('Steel').value,'2');assert.equal(field('M€').value,'13');assert.equal(container.querySelector('.hand-dock input').value,'Mining');assert.equal(localStorage.getItem(LAYOUT_KEY),layout);
 assert.deepEqual(JSON.parse(localStorage.getItem(DISPLAY_KEY)),{density:'compact',motion:'reduce',turnSound:false});assert.equal(saved.length,0);
 const rules=card.querySelector('.card-explain');rules.focus();await click(rules);assert.match(container.querySelector('.reference-card').textContent,/Mining Area/);await click(button(container,'Close'));assert.ok(document.activeElement===rules);
 displayControl(container,'Table motion').focus();await eventOn(displayControl(container,'Table motion'),'keydown',{key:'Escape'});assert.equal(menu.open,false);assert.ok(document.activeElement===menu.querySelector('summary'));
 await click(menu.querySelector('summary'));await click(button(menu,'Reset display'));
 assert.equal(surface.dataset.density,'comfortable');assert.equal(surface.dataset.motion,'system');assert.equal(localStorage.getItem(DISPLAY_KEY),null);assert.equal(localStorage.getItem(LAYOUT_KEY),layout);
 assert.equal(field('Steel').value,'2');assert.equal(saved.length,0);
 await click(button(menu,'Done'));assert.equal(menu.open,false);assert.ok(document.activeElement===menu.querySelector('summary'));
 await click(container.querySelector('.confirm'));assert.equal(saved.length,1);assert.equal(saved[0][1].response.payment.steel,2);assert.equal(saved[0][1].response.payment.megacredits,13);
});

test('remembered table display survives reopening and stays available through setup, waiting and archive views',async t=>{
 localStorage.setItem(DISPLAY_KEY,JSON.stringify({density:'compact',motion:'reduce'}));
 let current=room(original.decision);current.table.game.phase='research';
 const saved=[],{container,render}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 assert.ok(container.querySelector('.table-surface.is-setup'));assert.equal(container.querySelector('.workspace-controls'),null);
 assert.equal(displayControl(container,'Table spacing').value,'compact');assert.equal(displayControl(container,'Table motion').value,'reduce');
 const inputs=[...container.querySelectorAll('.prompt-card input')].map(input=>({element:input,checked:input.checked}));
 await select(displayControl(container,'Table spacing'),'comfortable');for(const input of inputs)assert.equal(input.element.checked,input.checked);
 await render(null);await render(gameElement(current,(...args)=>saved.push(args)));
 assert.equal(container.querySelector('.table-surface').dataset.density,'comfortable');assert.equal(container.querySelector('.table-surface').dataset.motion,'reduce');
 current=structuredClone(current);current.table.game.phase='action';current.table.decision=null;await render(gameElement(current));
 assert.ok(container.querySelector('.waiting'));assert.ok(container.querySelector('.display-controls'));assert.equal(container.querySelector('.table-surface').dataset.motion,'reduce');
 current={...current,status:'archived'};await render(gameElement(current));await select(displayControl(container,'Table spacing'),'compact');
 assert.equal(container.querySelector('.table-surface').dataset.density,'compact');assert.match(container.querySelector('.action-region').textContent,/archived/);assert.equal(saved.length,0);
 assert.deepEqual(JSON.parse(localStorage.getItem(DISPLAY_KEY)),{density:'compact',motion:'reduce',turnSound:false});
});

test('unavailable preference storage never blocks display controls or game drafts and recovers on a successful write',async t=>{
 const storage=localStorage;let failRead=true,failWrite=true,failRemove=false;
 globalThis.localStorage={getItem(key){if(key===DISPLAY_KEY&&failRead)throw new Error('storage read denied');return storage.getItem(key);},setItem(key,value){if(key===DISPLAY_KEY&&failWrite)throw new Error('storage write denied');storage.setItem(key,value);},removeItem(key){if(key===DISPLAY_KEY&&failRemove)throw new Error('storage removal denied');storage.removeItem(key);}};
 t.after(()=>{globalThis.localStorage=storage;});
 const saved=[],{container}=await mounted(t,gameElement(room({type:'card',title:'Choose a card',min:1,max:1,cards:[{name:'Fish'}]}),(...args)=>saved.push(args)));
 const choice=container.querySelector('.prompt-card input');await click(choice);
 const menu=container.querySelector('.display-controls'),surface=container.querySelector('.table-surface');
 assert.match(menu.textContent,/apply for this visit/);await select(displayControl(container,'Table spacing'),'compact');assert.equal(surface.dataset.density,'compact');assert.equal(storage.getItem(DISPLAY_KEY),null);assert.equal(choice.checked,true);
 failRead=false;failWrite=false;await select(displayControl(container,'Table motion'),'reduce');assert.doesNotMatch(menu.textContent,/could not remember/);assert.deepEqual(JSON.parse(storage.getItem(DISPLAY_KEY)),{density:'compact',motion:'reduce',turnSound:false});
 failRemove=true;await click(button(menu,'Reset display'));assert.equal(surface.dataset.density,'comfortable');assert.equal(surface.dataset.motion,'system');assert.match(menu.textContent,/apply for this visit/);assert.ok(storage.getItem(DISPLAY_KEY));assert.equal(choice.checked,true);
 failRemove=false;await click(button(menu,'Reset display'));assert.equal(storage.getItem(DISPLAY_KEY),null);assert.match(menu.textContent,/Default table display restored/);assert.equal(saved.length,0);
});

function mockTurnAudio(t,options={}){
 const fixture=audioFixture(options),previous=Object.getOwnPropertyDescriptor(window,'AudioContext');
 Object.defineProperty(window,'AudioContext',{configurable:true,value:fixture.AudioContext});
 t.after(()=>{if(previous)Object.defineProperty(window,'AudioContext',previous);else delete window.AudioContext;});
 return fixture;
}

test('turn sound is off by default and explicit previews, disabling and reset preserve an edited payment',async t=>{
 const audio=mockTurnAudio(t),saved=[],current=room({type:'projectCard',title:'Play a project',cards:[{name:'Mining Area',calculatedCost:17}]});
 const {container}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const field=name=>[...container.querySelectorAll('.prompt-counter')].find(l=>l.textContent.startsWith(name))?.querySelector('input');
 await input(field('Steel'),2);const edited=field('Steel'),toggle=container.querySelector('.turn-sound input');
 assert.equal(toggle.checked,false);assert.equal(audio.contexts.length,0);assert.equal(button(container,'Test sound'),undefined);
 await click(toggle);assert.equal(audio.voices.length,1);assert.equal(toggle.checked,true);assert.match(container.querySelector('.turn-sound-status').textContent,/Sound is ready/);
 assert.deepEqual(JSON.parse(localStorage.getItem(DISPLAY_KEY)),{density:'comfortable',motion:'system',turnSound:true});
 await select(container.querySelector('[data-panel="hand"] .panel-position'),'players');await eventOn(container.querySelector('.divider-right'),'keydown',{key:'ArrowLeft'});
 await select(displayControl(container,'Table spacing'),'compact');await select(displayControl(container,'Table motion'),'reduce');
 const layout=localStorage.getItem(LAYOUT_KEY),rules=container.querySelector('.hand-cards .card-explain');rules.focus();await click(rules);await click(button(container,'Close'));
 assert.ok(field('Steel')===edited);assert.equal(field('Steel').value,'2');assert.equal(field('M€').value,'13');assert.equal(saved.length,0);assert.equal(audio.voices.length,1);
 await click(toggle);assert.equal(audio.contexts[0].state,'closed');assert.equal(audio.voices[0].disconnected,true);
 await click(toggle);assert.equal(audio.voices.length,2);await click(button(container.querySelector('.display-controls'),'Reset display'));
 assert.equal(toggle.checked,false);assert.equal(audio.contexts[1].state,'closed');assert.equal(localStorage.getItem(DISPLAY_KEY),null);assert.equal(localStorage.getItem(LAYOUT_KEY),layout);assert.equal(field('Steel').value,'2');assert.equal(saved.length,0);
 await click(container.querySelector('.confirm'));assert.equal(saved.length,1);assert.equal(saved[0][1].response.payment.steel,2);assert.equal(saved[0][1].response.payment.megacredits,13);
});

test('turn sound plays once after own waiting and stays silent on polls, follow-ups, retries, restore and identity changes',async t=>{
 const audio=mockTurnAudio(t),saved=[];localStorage.setItem(DISPLAY_KEY,JSON.stringify({turnSound:true}));
 let current=room(null);const element=(extra={})=>gameElement(current,(...args)=>saved.push(args),extra);
 const {container,render}=await mounted(t,element());
 assert.equal(audio.contexts.length,0);assert.match(container.querySelector('.turn-sound-status').textContent,/Test sound to enable/);
 await click(button(container,'Test sound'));assert.equal(audio.voices.length,1);
 current=structuredClone(current);current.revision++;current.table.players[1].hasRequiredDecision=true;await render(element());assert.equal(audio.voices.length,1,'another seat being ready is silent');
 current=structuredClone(current);current.revision++;current.table.decision={type:'projectCard',title:'Play a project',cards:[{name:'Mining Area',calculatedCost:17}]};await render(element());assert.equal(audio.voices.length,2);
 current=structuredClone(current);current.revision++;current.table.promptId='new-public-revision';await render(element());assert.equal(audio.voices.length,2);
 current=structuredClone(current);current.table.decisionSequence++;current.table.decision={type:'amount',title:'Choose a follow-up amount',min:0,max:3};await render(element());assert.equal(audio.voices.length,2);
 await render(element({disabled:true,blocked:'Check your last request'}));await render(element());assert.equal(audio.voices.length,2,'retry controls do not announce a new turn');
 current=structuredClone(current);current.status='paused';current.table.decision=null;await render(element());
 current=structuredClone(current);current.status='playing';current.table.decision={type:'option',title:'Continue'};await render(element());assert.equal(audio.voices.length,2,'restoring a paused table is silent');
 current=structuredClone(current);current.table.game.phase='drafting';current.table.decision=null;current.table.draftPickSaved=true;await render(element());
 current=structuredClone(current);current.table.decisionSequence++;current.table.draftPickSaved=false;current.table.decision={type:'card',title:'Choose a card',min:1,max:1,cards:[{name:'Fish'}]};await render(element());assert.equal(audio.voices.length,3);
 current={...current,id:'another-table'};await render(element());assert.equal(audio.contexts[0].state,'closed');assert.equal(audio.voices.length,3);assert.match(container.querySelector('.turn-sound-status').textContent,/Test sound to enable/);
 await render(null);await render(element());assert.equal(audio.contexts.length,1,'reopening saved-on preferences does not create audio');
 await click(button(container,'Test sound'));assert.equal(audio.voices.length,4);
 current=structuredClone(current);current.table.seatId='another-seat';current.table.color=current.table.players[1].color;await render(element());assert.equal(audio.contexts[1].state,'closed');assert.equal(audio.voices.length,4);assert.equal(saved.length,0);
 assert.deepEqual(JSON.parse(localStorage.getItem(DISPLAY_KEY)),{turnSound:true},'no observed table/seat/readiness data is persisted');
});

test('pending turn-sound samples cancel on reset and unmount, and blocked audio remains recoverable without losing a choice',async t=>{
 const audio=mockTurnAudio(t,{deferResume:true}),saved=[],current=room({type:'card',title:'Choose a card',min:1,max:1,cards:[{name:'Fish'}]});
 const element=()=>gameElement(current,(...args)=>saved.push(args)),{container,render}=await mounted(t,element());
 let choice=container.querySelector('.prompt-card input');await click(choice);await click(container.querySelector('.turn-sound input'));
 assert.equal(button(container,'Test sound').disabled,true);assert.equal(audio.pending.length,1);
 await click(button(container.querySelector('.display-controls'),'Reset display'));await act(async()=>audio.pending[0].resolve());assert.equal(audio.voices.length,0);assert.equal(choice.checked,true);assert.equal(audio.contexts[0].state,'closed');
 await click(container.querySelector('.turn-sound input'));assert.equal(audio.pending.length,2);await render(null);await act(async()=>audio.pending[1].resolve());assert.equal(audio.voices.length,0);assert.equal(audio.contexts[1].state,'closed');
 await render(element());choice=container.querySelector('.prompt-card input');await click(choice);await click(button(container,'Test sound'));assert.equal(audio.pending.length,3);
 await act(async()=>audio.pending[2].reject(new Error('blocked by browser')));assert.match(container.querySelector('.turn-sound-status').textContent,/could not play sound/);assert.equal(choice.checked,true);assert.equal(audio.voices.length,0);
 audio.options.deferResume=false;await click(button(container,'Test sound'));assert.equal(audio.voices.length,1);assert.match(container.querySelector('.turn-sound-status').textContent,/Sound is ready/);assert.equal(choice.checked,true);assert.equal(saved.length,0);
 await click(container.querySelector('.turn-sound input'));assert.equal(audio.voices[0].disconnected,true);assert.equal(choice.checked,true);
});

test('dragging and position menus reorder actual panels, preserve choices, and reset without submitting',async t=>{
 const saved=[],current=room({type:'card',title:'Choose a card',min:1,max:1,cards:[{name:'Fish'}]});
 const {container}=await mounted(t,gameElement(current,(...args)=>saved.push(args)));
 const radio=container.querySelector('.prompt-card input'),map=container.querySelector('svg.board-svg');
 await click(radio);
 await input(container.querySelector('.hand-dock input'),'Mining');
 const transfer={effectAllowed:'',dropEffect:'',setData(){}};
 await eventOn(container.querySelector('[data-panel="hand"] .panel-grip'),'dragstart',{dataTransfer:transfer});
 await eventOn(container.querySelector('[data-panel="board"]'),'dragover',{dataTransfer:transfer});
 await eventOn(container.querySelector('[data-panel="board"]'),'drop',{dataTransfer:transfer});
 assert.equal(container.querySelector('[data-panel="hand"]').dataset.slot,'board');
 assert.deepEqual([...container.querySelectorAll('.workspace-panel')].map(p=>p.dataset.panel),['players','hand','action','board']);
 assert.equal(container.querySelector('svg.board-svg'),map);assert.equal(radio.checked,true);assert.equal(container.querySelector('.hand-dock input').value,'Mining');
 assert.ok(container.querySelector('.hand-dock .card-description'));
 const position=container.querySelector('[data-panel="action"] .panel-position');
 position.value='players';await eventOn(position,'change');
 assert.equal(container.querySelector('[data-panel="action"]').dataset.slot,'players');assert.equal(document.activeElement,position);
 assert.equal(radio.checked,true);assert.equal(saved.length,0);
 const restored=await mounted(t,gameElement(current));
 assert.deepEqual([...restored.container.querySelectorAll('.workspace-panel')].map(p=>p.dataset.panel),['action','hand','players','board']);
 await click(container.querySelector('.workspace-controls summary'));await click(button(container,'Reset layout'));
 assert.deepEqual([...container.querySelectorAll('.workspace-panel')].map(p=>p.dataset.panel),[...PANEL_IDS]);
 assert.equal(radio.checked,true);assert.equal(saved.length,0);
});
