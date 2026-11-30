import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import React, {act} from 'react';
import {replayGame, projectGame} from '../dist/engine.mjs';
import {fixture} from './helpers.mjs';
import {catalogueLookup} from '../src/client/state.ts';

const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://mars.example/',pretendToBeVisual:true});
for(const key of ['window','document','HTMLElement','HTMLInputElement','HTMLSelectElement','Element','Node','Event','MouseEvent','KeyboardEvent','navigator','sessionStorage','location','history']) Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key],writable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createRoot}=await import('react-dom/client');
await build({entryPoints:['src/client/GameTable.tsx','src/client/Reference.tsx','src/client/App.tsx'],outdir:'dist/test-interaction',bundle:true,splitting:true,format:'esm',platform:'node',packages:'external',jsx:'automatic',loader:{'.css':'empty'}});
const {default:GameTable}=await import('../dist/test-interaction/GameTable.js');
const {default:Reference}=await import('../dist/test-interaction/Reference.js');
const {default:App}=await import('../dist/test-interaction/App.js');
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
function button(container,text){return [...container.querySelectorAll('button')].find(b=>b.textContent.trim()===text);}
function gameElement(current,command=()=>{},extra={}){return React.createElement(Reference,{catalog,notes:rawCatalog.rulesNotes},React.createElement(GameTable,{room:current,catalog,command,disabled:false,acceptedCount:0,...extra}));}
const spaces=original.game.spaces.filter(s=>s.spaceType==='ocean').slice(0,3).map(s=>s.id);
after(()=>dom.window.close());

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

test('keyboard map navigation moves the single tab stop among legal targets',async t=>{
 const {container}=await mounted(t,gameElement(room({type:'space',title:'Place an ocean',spaces})));
 const target=container.querySelector('[data-legal="true"][tabindex="0"]');
 await act(async()=>{target.focus();target.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));});
 assert.equal(document.activeElement.dataset.spaceId,spaces[1]);
 await act(async()=>document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true})));
 assert.equal(container.querySelector('select').value,spaces[1]);
 assert.equal(container.querySelectorAll('[data-space-id][tabindex="0"]').length,1);
});

test('catalog retry restores the actual App and access loss clears contextual private details',async t=>{
 const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old;history.replaceState(null,'','/');sessionStorage.clear();});
 const current=room({type:'card',title:'Choose a project',min:1,max:1,cards:[{name:'Mining Area'}]});
 history.replaceState(null,'',`/#/table/${current.id}`);
 let catalogs=0,denied=false;
 globalThis.fetch=async url=>{
  if(url==='/api/me')return Response.json({id:'owner',email:'owner@example.com'});
  if(url==='/api/catalog'){catalogs++;return catalogs===1?new Response('unavailable',{status:503}):Response.json(rawCatalog);}
  if(String(url).startsWith(`/api/rooms/${current.id}`))return denied?Response.json({error:{code:'access_denied',message:'Access ended'}},{status:403}):Response.json({room:current});
  if(url==='/api/rooms')return Response.json({rooms:[]});
  throw new Error('Unexpected request');
 };
 const {container}=await mounted(t,React.createElement(App));
 await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20));});
 assert.ok(button(container,'Retry card reference'));
 await click(button(container,'Retry card reference'));
 const radio=container.querySelector('.prompt-card input');await click(radio);
 await click(container.querySelector('.prompt-card .card-explain'));assert.ok(container.querySelector('[role="dialog"]'));
 denied=true;await act(async()=>{window.dispatchEvent(new Event('focus'));await new Promise(resolve=>setTimeout(resolve,20));});
 assert.equal(container.querySelector('[role="dialog"]'),null);assert.equal(container.querySelector('.prompt-card'),null);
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
