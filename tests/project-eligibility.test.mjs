import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {engineBuildOptions} from '../scripts/engine-build-options.mjs';
import {replayGame, projectGame} from '../dist/engine.mjs';
import {fixture, findChoice, minimalResponse, titleText} from './helpers.mjs';
import {catalogueLookup} from '../src/client/state.ts';

// The comparison bundle runs the pinned engine and existing rule corrections with
// the presentation observers removed. This verifies original menus and outcomes.
await build({...engineBuildOptions,entryPoints:['src/engine/index.ts'],outfile:'dist/test-eligibility-baseline.mjs',plugins:[
  {name:'without-eligibility-observers',setup(build){build.onLoad({filter:/src\/engine\/project-eligibility\.ts$/},()=>({contents:'export function installEligibilityObservers(){}; export function unavailableProjects(){return undefined;}',loader:'ts'}));}},
  ...engineBuildOptions.plugins,
]});
const baseline=await import('../dist/test-eligibility-baseline.mjs');
await build({entryPoints:['src/client/action-state.ts','src/client/table-state.ts'],outdir:'dist/test-eligibility-client',bundle:true,splitting:true,format:'esm',platform:'node',packages:'external'});
const {projectFailureText,projectUnavailableReason,handCardPlayState}=await import('../dist/test-eligibility-client/action-state.js');
const {selectProject,selectCardAction}=await import('../dist/test-eligibility-client/table-state.js');
const catalog=catalogueLookup(JSON.parse(await readFile('dist/catalog.json','utf8')));
const projectOptions=view=>view.decision?.options?.find(p=>p.type==='projectCard'&&titleText(p.title)==='Play project card');
const failure=(view,name)=>view.actionContext?.unavailableProjects?.find(card=>card.name===name)?.reason;

async function scenario(names) {
  const game=await replayGame(fixture({prelude:false,beginner:true}),[]),player=game.players[0];
  const pool=[...game.projectDeck.drawPile,...game.players.flatMap(p=>p.cardsInHand)];
  const card=name=>{const found=pool.find(c=>c.name===name);assert.ok(found,`Missing fixture card ${name}`);return found;};
  player.cardsInHand=names.map(card);
  const view=()=>{
    const menu=player.getActions();
    // Synthetic fixture only: replace the pending menu after deliberate state edits.
    player.waitingFor=undefined;player.setWaitingFor(menu);
    return projectGame(game,player.id,0);
  };
  return {game,player,card,view};
}

test('ordinary-turn failures are viewer-only, projection-only reads never rerun a gate or change state',async()=>{
  const game=await replayGame(fixture({prelude:false,beginner:true}),[]),player=game.players[0];
  const view=projectGame(game,player.id,0);
  assert.deepEqual(failure(view,'Insects'),{code:'requirements',requirement:{type:'O2',count:6,max:false,all:false}});
  assert.equal(failure(view,'Hackers').code,'condition');
  const waiting=player.getWaitingFor(),before=JSON.stringify(game.serialize()),prompt=structuredClone(view.decision);
  for(const p of game.players){p.getActions=()=>{throw new Error('projection rebuilt actions');};p.canPlay=()=>{throw new Error('projection reevaluated a card');};}
  for(const seat of game.players){
    const projected=projectGame(game,seat.id,0);
    if(seat!==player)assert.equal(projected.actionContext,undefined);
    for(const publicPlayer of projected.players)assert.equal(publicPlayer.unavailableProjects,undefined);
  }
  assert.deepEqual(projectGame(game,player.id,0).decision,prompt);
  assert.equal(player.getWaitingFor(),waiting);assert.equal(JSON.stringify(game.serialize()),before);
  assert.ok(view.actionContext.unavailableProjects.every(c=>view.hand.some(h=>h.name===c.name)));
  game.phase='research';assert.equal(projectGame(game,player.id,0).actionContext,undefined);
});

test('payment observations include effective cost and reserved heat, and respect actual metal and Helion payment',async()=>{
  const s=await scenario(['Tardigrades','Asteroid','Local Heat Trapping']);
  Object.assign(s.player,{megaCredits:0,steel:2,titanium:5,heat:5,canUseHeatAsMegaCredits:false});
  let view=s.view();
  assert.deepEqual(failure(view,'Tardigrades'),{code:'payment',cost:4,reserve:{}});
  assert.equal(failure(view,'Asteroid'),undefined,'space-card titanium can cover its payment');
  assert.deepEqual(failure(view,'Local Heat Trapping'),{code:'payment',cost:1,reserve:{heat:5}});
  s.player.canUseHeatAsMegaCredits=true;
  view=s.view();assert.ok(failure(view,'Local Heat Trapping'),'the same five heat cannot pay both the cost and the reserve');
  s.player.heat=6;view=s.view();assert.equal(failure(view,'Local Heat Trapping'),undefined);
  assert.ok(!projectOptions(view).cards.find(c=>c.name==='Local Heat Trapping').isDisabled);
  s.player.playedCards.push(s.card('Research Outpost'));s.player.canUseHeatAsMegaCredits=false;s.player.heat=5;
  view=s.view();assert.equal(failure(view,'Tardigrades').cost,3,'report the observed discounted cost');
  assert.equal(failure(view,'Local Heat Trapping'),undefined,'zero money cost still reserves five heat');
  s.player.heat=4;view=s.view();assert.deepEqual(failure(view,'Local Heat Trapping'),{code:'payment',cost:0,reserve:{heat:5}});
});

test('minimum, maximum, production, combined-tag and requirement-modifier results come from the existing gate',async()=>{
  const s=await scenario(['Insects','ArchaeBacteria','Advanced Ecosystems','Asteroid Mining Consortium']);
  s.player.megaCredits=100;s.player.production.titanium=0;
  Reflect.set(s.game,'oxygenLevel',3);Reflect.set(s.game,'temperature',-12);
  s.player.playedCards.push(s.card('Adaptation Technology'));
  let view=s.view();
  assert.equal(failure(view,'Insects').requirement.count,6);
  assert.deepEqual(failure(view,'ArchaeBacteria').requirement,{type:'C',count:-18,max:true,all:false});
  assert.deepEqual(failure(view,'Asteroid Mining Consortium').requirement,{type:'production',count:1,max:false,all:false,resource:'titanium'});
  assert.deepEqual(failure(view,'Advanced Ecosystems'),{code:'requirements'},'combined-tag failure does not invent which individual tag failed');
  Reflect.set(s.game,'oxygenLevel',4);Reflect.set(s.game,'temperature',-14);
  view=s.view();
  assert.equal(failure(view,'Insects'),undefined,'two oxygen steps of tolerance are applied');
  assert.equal(failure(view,'ArchaeBacteria'),undefined,'two temperature steps are four degrees for a maximum');
  assert.ok(['Insects','ArchaeBacteria'].every(name=>!projectOptions(view).cards.find(c=>c.name===name).isDisabled));
});

test('all-unplayable hands still explain failures; stale or different menus never reuse explanations',async()=>{
  const s=await scenario(['Insects']);s.player.megaCredits=100;
  const view=s.view();assert.equal(projectOptions(view),undefined);
  assert.equal(failure(view,'Insects').code,'requirements');
  assert.match(projectUnavailableReason(view,'Insects'),/oxygen at least 6%/);
  s.player.waitingFor=undefined;s.player.setWaitingFor({type:'option',title:'Resolve another effect',toModel:()=>({type:'option',title:'Resolve another effect'})});
  assert.equal(projectGame(s.game,s.player.id,1).actionContext,undefined);
  assert.equal(projectUnavailableReason({...view,actionContext:undefined},'Insects'),undefined);
  assert.equal(projectUnavailableReason({...view,hand:[]},'Insects'),undefined);
});

test('observers preserve six-seat decisions, accepted outcomes, replay and generation transitions against the unobserved engine',async()=>{
  const manifest=fixture({prelude:false,beginner:true}),journal=[];
  const game=await replayGame(manifest,[]),plain=await baseline.replayGame(manifest,[]);
  const withoutMetadata=view=>{const copy=structuredClone(view);if(copy.actionContext)delete copy.actionContext.unavailableProjects;return copy;};
  const compare=()=>{
    assert.deepEqual(game.rng.serialize(),plain.rng.serialize());
    for(const seat of manifest.seats)assert.deepEqual(withoutMetadata(projectGame(game,seat.id,journal.length)),withoutMetadata(baseline.projectGame(plain,seat.id,journal.length)));
  };
  for(let step=0;step<24;step++){
    compare();
    const player=game.players.find(p=>p.getWaitingFor()),view=projectGame(game,player.id,journal.length);
    const input=step===0?selectProject(view.decision,null,'Tardigrades',view,catalog):step===1?selectCardAction(view.decision,'Tardigrades'):
      view.game.phase==='research'?{...minimalResponse(view.decision),cards:[]}:
      findChoice(view.decision,p=>p.type==='option'&&titleText(p.title)==='Pass for this generation');
    assert.ok(input);player.process(structuredClone(input));plain.getPlayerById(player.id).process(structuredClone(input));await Promise.resolve();journal.push({seatId:player.id,input});
  }
  compare();assert.ok(game.generation>=2);
  const restored=await replayGame(manifest,journal);
  for(const seat of manifest.seats)assert.deepEqual(projectGame(restored,seat.id,journal.length),projectGame(game,seat.id,journal.length));
});

test('observed and unobserved menus evaluate the full base/Corporate Era project pool equally at scarce and developed states',async()=>{
  const manifest=fixture({prelude:false,beginner:true});
  for(const developed of [false,true]){
    const records=[];
    for(const engine of [{replayGame,projectGame},baseline]){
      const game=await engine.replayGame(manifest,[]),player=game.players[0];
      const pool=[...game.projectDeck.drawPile,...game.players.flatMap(p=>p.cardsInHand)].sort((a,b)=>a.name.localeCompare(b.name));
      assert.equal(new Set(pool.map(c=>c.name)).size,208);
      player.cardsInHand=pool;
      Object.assign(player,{megaCredits:developed?100:0,steel:developed?8:0,titanium:developed?7:0,heat:developed?8:0});
      if(developed){
        for(const name of ['Adaptation Technology','Research Outpost']){
          const card=pool.find(c=>c.name===name);player.playedCards.push(card);player.cardsInHand=player.cardsInHand.filter(c=>c!==card);
        }
        player.production.energy=3;player.production.plants=2;player.production.steel=1;player.production.titanium=1;
        Reflect.set(game,'oxygenLevel',10);Reflect.set(game,'temperature',0);
      }
      const calls={},afford=player.canAffordInternal;
      let paymentChecks=0;
      player.canAffordInternal=function(...args){paymentChecks++;return afford.apply(this,args);};
      for(const card of pool){const check=card.canPlay;card.canPlay=function(...args){calls[this.name]=(calls[this.name]??0)+1;return check.apply(this,args);};}
      const menu=player.getActions();player.waitingFor=undefined;player.setWaitingFor(menu);
      const view=engine.projectGame(game,player.id,0);
      if(view.actionContext)delete view.actionContext.unavailableProjects;
      records.push({view,calls,paymentChecks,rng:game.rng.serialize(),cards:pool.map(c=>({name:c.name,warnings:[...c.warnings],additionalProjectCosts:c.additionalProjectCosts}))});
    }
    assert.deepEqual(records[0],records[1],'same callbacks, payment checks, warnings, costs, RNG and prompt indices');
  }
});

test('client explanations are informative without guessing a missing reason or enabling a card',()=>{
  assert.equal(projectFailureText({code:'payment',cost:1,reserve:{heat:5}}),'Cannot cover the 1 M€ payment and reserve 5 heat.');
  assert.match(projectFailureText({code:'requirements',requirement:{type:'C',count:-18,max:true,all:false}}),/temperature at most -18°C/);
  assert.match(projectFailureText({code:'requirements'}),/cannot all be met/);
  assert.equal(handCardPlayState({actionContext:{kind:'turnActions'},hand:[]},'unknown',false).label,'Not available in the current decision.');
  assert.equal(handCardPlayState({},'Insects',false),undefined);
  assert.deepEqual(handCardPlayState({},'Insects',true,'Table paused'),{status:'blocked',label:'Table paused'});
});
