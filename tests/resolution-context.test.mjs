import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {applyInput, projectGame, replayGame} from '../dist/engine.mjs';
import {fixture, findChoice, minimalResponse, titleText} from './helpers.mjs';
import {catalogueLookup} from '../src/client/state.ts';

await build({entryPoints:['src/client/table-state.ts'],outfile:'dist/test-resolution-tools.mjs',bundle:true,format:'esm',platform:'node',packages:'external'});
const {selectProject,selectCardAction}=await import('../dist/test-resolution-tools.mjs');
const catalog=catalogueLookup(JSON.parse(await readFile('dist/catalog.json','utf8')));

async function journey(options) {
  const manifest=fixture(options),journal=[];
  let game=await replayGame(manifest,journal);
  return {
    manifest,journal,get game(){return game;},
    view(seatId='p-0'){return projectGame(game,seatId,journal.length);},
    async apply(input,seatId='p-0'){
      assert.ok(input,'fixture must use an offered choice');
      const command={seatId,input};game=await applyInput(manifest,journal,command);journal.push(command);
    },
    async replayMatches(){
      const restored=await replayGame(structuredClone(manifest),structuredClone(journal));
      for(const seat of manifest.seats)assert.deepEqual(projectGame(restored,seat.id,journal.length),projectGame(game,seat.id,journal.length));
    },
  };
}

async function setup(j,ownCards) {
  for(const seat of j.manifest.seats) {
    const input=minimalResponse(j.view(seat.id).decision);
    if(seat.id==='p-0')for(const [index,cards] of ownCards.entries())input.responses[index].cards=cards;
    await j.apply(input,seat.id);
  }
}

test('a real blue-card ocean action keeps its origin through replay and clears on completion',async()=>{
  const j=await journey({prelude:false,beginner:true});
  let view=j.view();
  await j.apply(selectProject(view.decision,null,'Aquifer Pumping',view,catalog));
  assert.equal(j.view().resolutionContext,undefined,'a completed card play does not remain the current effect');
  await j.apply(selectCardAction(j.view().decision,'Aquifer Pumping'));
  assert.equal(j.view().decision.type,'space');
  assert.deepEqual(j.view().resolutionContext,{sources:[{kind:'cardAction',name:'Aquifer Pumping'}],confirmedChoices:1});
  await j.replayMatches();
  const before=j.view();
  await assert.rejects(j.apply({type:'space',spaceId:'not-a-space'}));
  assert.deepEqual(j.view(),before,'rejection adds no confirmed choice or progress');
  await j.apply(minimalResponse(j.view().decision));
  assert.equal(j.game.board.getOceanSpaces().length,1);
  assert.equal(j.view().resolutionContext,undefined);
});

test('a standard project retains its own source until its legal placement is confirmed',async()=>{
  const j=await journey({prelude:false,beginner:true}),view=j.view();
  await j.apply(selectProject(view.decision,null,'Aquifer',view,catalog));
  assert.equal(j.view().decision.type,'space');
  assert.deepEqual(j.view().resolutionContext,{sources:[{kind:'standardProject',name:'Aquifer'}],confirmedChoices:1});
  await j.replayMatches();
  await j.apply(minimalResponse(j.view().decision));
  assert.equal(j.view().resolutionContext,undefined);
  assert.ok(j.view().actionContext,'the next normal action has no stale source');
});

test('Eccentric Sponsor preserves both the parent Prelude and nested project across resume',async()=>{
  const j=await journey({seed:11});
  await setup(j,[['Valley Trust'],['Eccentric Sponsor','Biosphere Support'],['Flooding']]);
  await j.apply({type:'card',cards:['Eccentric Sponsor']});
  assert.deepEqual(j.view().resolutionContext,{sources:[{kind:'cardPlay',name:'Eccentric Sponsor'}],confirmedChoices:1});
  let view=j.view();
  await j.apply(selectProject(view.decision,null,'Flooding',view,catalog));
  assert.equal(j.view().decision.type,'space');
  assert.deepEqual(j.view().resolutionContext,{sources:[{kind:'cardPlay',name:'Eccentric Sponsor'},{kind:'cardPlay',name:'Flooding'}],confirmedChoices:2});
  await j.replayMatches();
  for(const seat of j.manifest.seats.slice(1))assert.equal(j.view(seat.id).resolutionContext,undefined);
  await j.apply(minimalResponse(j.view().decision));
  assert.equal(titleText(j.view().decision.title),'Select prelude card to play');
  assert.equal(j.view().resolutionContext,undefined);
});

test('Valley Trust identifies its first action during the private Prelude offer and clears afterward',async()=>{
  const j=await journey({seed:11});
  await setup(j,[['Valley Trust'],['Biosphere Support','Smelting Plant'],[]]);
  let found=false;
  for(let n=0;n<70;n++) {
    const player=j.game.players.find(p=>p.getWaitingFor()),view=j.view(player.id);
    const first=findChoice(view.decision,p=>titleText(p.title)==='Take first action of ${0} corporation');
    await j.apply(first??findChoice(view.decision,p=>titleText(p.title)==='Pass for this generation')??minimalResponse(view.decision),player.id);
    if(first&&player.id==='p-0'){found=true;break;}
  }
  assert.ok(found);
  assert.equal(titleText(j.view().decision.title),'Select prelude card to play');
  assert.deepEqual(j.view().resolutionContext,{sources:[{kind:'corporationAction',name:'Valley Trust'}],confirmedChoices:1});
  await j.replayMatches();
  await j.apply({type:'card',cards:['Supply Drop']});
  assert.equal(j.view().resolutionContext,undefined);
});

test('private purchase offers never become context for other seats or extra breadcrumb sources',async()=>{
  const j=await journey({prelude:false,beginner:true});
  let view=j.view();
  await j.apply(selectProject(view.decision,null,'Business Network',view,catalog));
  await j.apply(selectCardAction(j.view().decision,'Business Network'));
  view=j.view();
  assert.equal(view.decision.type,'card');
  assert.deepEqual(view.resolutionContext,{sources:[{kind:'cardAction',name:'Business Network'}],confirmedChoices:1});
  const offered=view.decision.cards[0].name;
  for(const seat of j.manifest.seats.slice(1)) {
    const other=j.view(seat.id);
    assert.equal(other.resolutionContext,undefined);
    assert.ok(!JSON.stringify(other).includes(JSON.stringify(offered)),`${seat.id} must not see a private draw`);
  }
  await j.replayMatches();
  await j.apply({type:'card',cards:[]});
  assert.equal(j.view().resolutionContext,undefined);
});
