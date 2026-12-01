import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {applyInput, projectGame, replayGame} from '../dist/engine.mjs';
import {fixture, findChoice, minimalResponse, titleText} from './helpers.mjs';
import {catalogueLookup} from '../src/client/state.ts';

await build({entryPoints:['src/client/action-state.ts','src/client/table-state.ts'],outdir:'dist/test-action-state',bundle:true,splitting:true,format:'esm',platform:'node',packages:'external'});
const {actionGroups,playedCardActionState}=await import('../dist/test-action-state/action-state.js');
const {selectCardAction,selectProject,confirmLabel}=await import('../dist/test-action-state/table-state.js');
const catalog=catalogueLookup(JSON.parse(await readFile('dist/catalog.json','utf8')));

test('real turn grouping covers each original engine option once without changing its decision',async()=>{
  const game=await replayGame(fixture({prelude:false,beginner:true}),[]),player=game.players[0];
  // Exercise resource conversions and claimable milestones as well as normal offers.
  const initial=projectGame(game,player.id,0);
  player.plants=8;player.heat=8;player.setTerraformRating(35);
  player.process(selectProject(initial.decision,null,'Tardigrades',initial,catalog));
  await Promise.resolve();
  const waiting=player.getWaitingFor(),original=waiting.toModel(player);
  const view=projectGame(game,player.id,0);
  assert.deepEqual(view.decision,{...original,warning:waiting.warning,optional:false});
  assert.equal(player.getWaitingFor(),waiting);
  const groups=actionGroups(view,view.decision.options.length);
  assert.ok(groups);
  assert.deepEqual(groups.flatMap(group=>group.indices).sort((a,b)=>a-b),view.decision.options.map((_,i)=>i));
  const titles=id=>groups.find(group=>group.id===id).indices.map(i=>titleText(view.decision.options[i].title));
  assert.ok(titles('cards').includes('Play project card'));
  assert.ok(titles('cards').includes('Sell patents'));
  assert.ok(titles('terraforming').includes('Convert ${0} plants into greenery'));
  assert.ok(titles('terraforming').includes('Convert 8 heat into temperature'));
  assert.ok(titles('terraforming').includes('Standard projects'));
  assert.ok(titles('objectives').includes('Claim a milestone'));
  assert.ok(titles('objectives').includes('Fund an award (${0} M€)'));
  assert.deepEqual(titles('finish'),['End Turn','Pass for this generation']);
  assert.equal(projectGame(game,'p-1',0).actionContext,undefined);
  assert.equal(projectGame(await replayGame(fixture(),[]),'p-0',0).actionContext,undefined,'setup is not an ordinary turn menu');
});

test('real card action becomes used, survives replay, resets in production and is offered next generation',async()=>{
  const manifest=fixture({prelude:false,beginner:true,seed:3}),journal=[];
  let game=await replayGame(manifest,journal);
  const apply=async(seatId,input)=>{
    assert.ok(input,'expected a legal fixture response');
    const command={seatId,input};game=await applyInput(manifest,journal,command);journal.push(command);
  };
  let view=projectGame(game,'p-0',journal.length);
  await apply('p-0',selectProject(view.decision,null,'Tardigrades',view,catalog));
  view=projectGame(game,'p-0',journal.length);
  const own=view.players.find(p=>p.color===view.color);
  assert.equal(playedCardActionState(view,own,'Tardigrades',catalog).status,'offered');
  assert.equal(playedCardActionState(view,own,'Aquifer Pumping',catalog),undefined,'hand cards are not used tableau actions');
  const input=selectCardAction(view.decision,'Tardigrades');
  assert.equal(confirmLabel(view.decision,input),'Use Tardigrades action');
  await apply('p-0',input);
  view=projectGame(game,'p-0',journal.length);
  assert.equal(playedCardActionState(view,view.players.find(p=>p.color===view.color),'Tardigrades',catalog).status,'used');
  assert.equal(selectCardAction(view.decision,'Tardigrades'),null);
  const other=projectGame(game,'p-1',journal.length);
  assert.equal(playedCardActionState(other,other.players.find(p=>p.color===view.color),'Tardigrades',catalog).status,'used');
  assert.equal(other.players.find(p=>p.color===view.color).tableau.find(c=>c.name==='Tardigrades').resources,1);
  const replayed=await replayGame(structuredClone(manifest),structuredClone(journal));
  for(const seat of manifest.seats)assert.deepEqual(projectGame(replayed,seat.id,journal.length),projectGame(game,seat.id,journal.length));
  for(let n=0;n<30&&game.generation===1;n++) {
    const player=game.players.find(p=>p.getWaitingFor());
    await apply(player.id,findChoice(projectGame(game,player.id,journal.length).decision,p=>p.type==='option'&&titleText(p.title)==='Pass for this generation'));
  }
  assert.equal(game.generation,2);
  assert.ok(game.players.every(p=>p.actionsThisGeneration.size===0));
  for(const seat of manifest.seats) {
    const prompt=projectGame(game,seat.id,journal.length).decision;
    if(prompt)await apply(seat.id,{...minimalResponse(prompt),cards:[]});
  }
  for(let n=0;n<10&&!projectGame(game,'p-0',journal.length).decision;n++) {
    const player=game.players.find(p=>p.getWaitingFor());
    await apply(player.id,findChoice(projectGame(game,player.id,journal.length).decision,p=>p.type==='option'&&titleText(p.title)==='Pass for this generation'));
  }
  view=projectGame(game,'p-0',journal.length);
  assert.equal(view.game.passedPlayers.length,5,'last player is not given an invented two-action limit');
  assert.ok(selectCardAction(view.decision,'Tardigrades'));
  assert.equal(playedCardActionState(view,view.players.find(p=>p.color===view.color),'Tardigrades',catalog).status,'offered');
  assert.ok(!view.decision.options.some(p=>titleText(p.title)==='End Turn'));
});

test('card-action selection requires an explicit single enabled action and preserves nested server indices',()=>{
  const action={type:'card',selectBlueCardAction:true,min:1,max:1,cards:[{name:'Tardigrades'},{name:'Space Mirrors',isDisabled:true}]};
  const choice={type:'or',options:[{type:'option'}, {type:'or',options:[{type:'option'},action]}]};
  assert.deepEqual(selectCardAction(choice,'Tardigrades'),{type:'or',index:1,response:{type:'or',index:1,response:{type:'card',cards:['Tardigrades']}}});
  assert.equal(selectCardAction(choice,'Space Mirrors'),null);
  assert.equal(selectCardAction({...action,selectBlueCardAction:false},'Tardigrades'),null,'sell/target/purchase cards are not action controls');
  assert.equal(selectCardAction({...action,min:0},'Tardigrades'),null);
  assert.equal(selectCardAction({type:'and',options:[action]},'Tardigrades'),null,'cannot skip another required choice');
});

test('missing or incompatible action grouping keeps a complete flat menu available',()=>{
  assert.equal(actionGroups({},3),null);
  for(const groups of [[{id:'cards',indices:[0,1]}],[{id:'cards',indices:[0,1,1]}],[{id:'cards',indices:[0,1,3]}],[{id:'unknown',indices:[0,1,2]}],[{id:'cards',indices:[0]},{id:'cards',indices:[1,2]}]]) {
    assert.equal(actionGroups({actionContext:{kind:'turnActions',groups}},3),null);
  }
});
