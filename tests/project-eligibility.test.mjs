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
  {name:'without-eligibility-observers',setup(build){
    build.onLoad({filter:/src\/engine\/project-eligibility\.ts$/},()=>({contents:'export function installEligibilityObservers(){}; export function unavailableProjects(){return undefined;}; export function unavailableStandardProjects(){return undefined;}',loader:'ts'}));
    build.onLoad({filter:/src\/engine\/card-action-eligibility\.ts$/},()=>({contents:'export function installCardActionObservers(){}; export function unavailableCardActions(){return undefined;}',loader:'ts'}));
  }},
  ...engineBuildOptions.plugins,
]});
const baseline=await import('../dist/test-eligibility-baseline.mjs');
await build({entryPoints:['src/client/action-state.ts','src/client/table-state.ts'],outdir:'dist/test-eligibility-client',bundle:true,splitting:true,format:'esm',platform:'node',packages:'external'});
const {projectFailureText,projectUnavailableReason,handCardPlayState,standardProjectUnavailableReason,playedCardActionState}=await import('../dist/test-eligibility-client/action-state.js');
const {selectProject,selectCardAction}=await import('../dist/test-eligibility-client/table-state.js');
const catalog=catalogueLookup(JSON.parse(await readFile('dist/catalog.json','utf8')));
const projectOptions=view=>view.decision?.options?.find(p=>p.type==='projectCard'&&titleText(p.title)==='Play project card');
const failure=(view,name)=>view.actionContext?.unavailableProjects?.find(card=>card.name===name)?.reason;
const standardFailure=(view,name)=>view.actionContext?.unavailableStandardProjects?.find(card=>card.name===name)?.reason;
const standardOptions=view=>view.decision?.options?.find(p=>p.type==='projectCard'&&titleText(p.title)==='Standard projects');
const actionFailure=(view,name)=>view.actionContext?.unavailableCardActions?.find(card=>card.name===name)?.reason;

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

async function actionScenario(names,engine={replayGame,projectGame}) {
  const game=await engine.replayGame(fixture({prelude:true}),[]),player=game.players[0];
  const pool=[...game.projectDeck.drawPile,...game.corporationDeck.drawPile,...game.players.flatMap(p=>[...p.dealtProjectCards,...p.dealtCorporationCards])];
  const card=name=>{const found=pool.find(c=>c.name===name);assert.ok(found,`Missing action fixture ${name}`);return found;};
  // Isolated eligibility fixture. Accepted setup/action/replay journeys run separately.
  game.phase='action';for(const name of names)player.playedCards.push(card(name));
  const view=()=>{const menu=player.getActions();player.waitingFor=undefined;player.setWaitingFor(menu);return engine.projectGame(game,player.id,0);};
  return {game,player,card,view};
}

test('reusable action payment explanations honor explicit metal/heat permissions and ignore project-card discounts',async()=>{
  const s=await actionScenario(['Aquifer Pumping','Space Mirrors','Water Import From Europa']);
  Object.assign(s.player,{megaCredits:0,steel:3,titanium:4,heat:0});
  let view=s.view();
  assert.equal(actionFailure(view,'Aquifer Pumping').cost,8);assert.equal(actionFailure(view,'Space Mirrors').cost,7);
  assert.equal(actionFailure(view,'Water Import From Europa'),undefined,'explicit titanium payment is eligible');
  s.player.steel=4;view=s.view();assert.equal(actionFailure(view,'Aquifer Pumping'),undefined);
  assert.equal(actionFailure(view,'Space Mirrors').cost,7,'a space tag does not allow titanium for a reusable action');
  s.player.playedCards.push(s.card('Research Outpost'));s.player.megaCredits=6;
  view=s.view();assert.equal(actionFailure(view,'Space Mirrors').cost,7,'project discounts do not reduce an action cost');
  s.player.canUseHeatAsMegaCredits=true;s.player.heat=1;
  view=s.view();assert.equal(actionFailure(view,'Space Mirrors'),undefined);
  assert.ok(selectCardAction(view.decision,'Space Mirrors'));
});

test('failed literal action costs report own energy, steel, titanium and observed heat without confusing alternatives',async()=>{
  const s=await actionScenario(['Ironworks','Physics Complex','Space Elevator','Security Fleet','Caretaker Contract','Power Infrastructure','Electro Catapult','Regolith Eaters']);
  Object.assign(s.player,{megaCredits:100,energy:0,steel:0,titanium:0,heat:7,plants:0});
  let view=s.view();
  for(const [name,resource,required,available] of [['Ironworks','energy',4,0],['Physics Complex','energy',6,0],['Space Elevator','steel',1,0],['Security Fleet','titanium',1,0],['Caretaker Contract','heat',8,7],['Power Infrastructure','energy',1,0]]){
    assert.deepEqual(actionFailure(view,name),{code:'stock',resource,required,available});
  }
  assert.deepEqual(actionFailure(view,'Electro Catapult'),{code:'condition'},'neither alternative is a mandatory individual cost');
  assert.equal(actionFailure(view,'Regolith Eaters'),undefined,'the free add-microbe alternative remains available');
  Object.assign(s.player,{energy:6,steel:1,titanium:1,heat:8});view=s.view();
  assert.deepEqual(view.actionContext.unavailableCardActions,[]);
});

test('action draw failures observe both piles without exposing cards, drawing or advancing random state',async()=>{
  const s=await actionScenario(['AI Central','Development Center','Search For Life']);
  s.player.megaCredits=10;s.player.energy=0;s.game.projectDeck.drawPile=[];s.game.projectDeck.discardPile=[];
  const rng=s.game.rng.serialize();let view=s.view();
  assert.deepEqual(actionFailure(view,'AI Central'),{code:'draw',count:2});
  assert.deepEqual(actionFailure(view,'Development Center'),{code:'draw',count:1},'the observed draw failure precedes the literal energy shortfall');
  assert.deepEqual(actionFailure(view,'Search For Life'),{code:'draw',count:1});
  s.game.projectDeck.discardPile=[s.card('Mining Area')];s.player.energy=1;view=s.view();
  assert.equal(actionFailure(view,'Development Center'),undefined);assert.equal(actionFailure(view,'Search For Life'),undefined);
  assert.deepEqual(actionFailure(view,'AI Central'),{code:'draw',count:2});
  assert.equal(s.game.projectDeck.drawPile.length,0);assert.equal(s.game.projectDeck.discardPile.length,1);
  assert.deepEqual(s.game.rng.serialize(),rng);
  assert.ok(!JSON.stringify(view.actionContext.unavailableCardActions).includes('Mining Area'));
});

test('corporation prerequisites, used actions and other seats stay distinct from own current eligibility',async()=>{
  const s=await actionScenario(['United Nations Mars Initiative','Robinson Industries','Space Mirrors']);
  s.player.megaCredits=0;let view=s.view();
  assert.deepEqual(actionFailure(view,'United Nations Mars Initiative'),{code:'terraform-rating'});
  assert.equal(actionFailure(view,'Robinson Industries').cost,4);
  s.player.hasIncreasedTerraformRatingThisGeneration=true;view=s.view();assert.equal(actionFailure(view,'United Nations Mars Initiative').cost,3);
  s.player.actionsThisGeneration.add('Space Mirrors');view=s.view();assert.equal(actionFailure(view,'Space Mirrors'),undefined);
  assert.equal(playedCardActionState(view,view.players[0],'Space Mirrors',catalog).status,'used');
  for(const player of s.game.players.slice(1)){
    const other=projectGame(s.game,player.id,0);assert.equal(other.actionContext,undefined);
    const owner=other.players.find(p=>p.color===s.player.color);
    assert.equal(playedCardActionState(other,owner,'Space Mirrors',catalog).status,'used');
    assert.equal(playedCardActionState(other,owner,'Robinson Industries',catalog).status,'unused');
  }
  s.player.megaCredits=4;view=s.view();assert.equal(actionFailure(view,'Robinson Industries'),undefined);
  s.game.phase='production';assert.equal(projectGame(s.game,s.player.id,1).actionContext,undefined);
});

test('all 38 supported reusable actions match the unobserved engine across scarce, funded and empty-deck states',async()=>{
  const names=Object.values(catalog).filter(c=>c.hasAction).map(c=>c.name);assert.equal(names.length,38);
  for(const state of ['scarce','funded','empty-deck']){
    const records=[];
    for(const engine of [{replayGame,projectGame},baseline]){
      const s=await actionScenario(names,engine),calls={};
      Object.assign(s.player,{megaCredits:state==='scarce'?0:100,energy:state==='scarce'?0:8,steel:state==='scarce'?0:8,titanium:state==='scarce'?0:8,heat:state==='scarce'?0:8,plants:state==='scarce'?0:8,hasIncreasedTerraformRatingThisGeneration:state!=='scarce'});
      s.player.production.energy=2;
      if(state==='empty-deck'){s.game.projectDeck.drawPile=[];s.game.projectDeck.discardPile=[];}
      for(const name of names){const card=s.card(name),original=card.canAct;card.canAct=function(...args){calls[name]=(calls[name]??0)+1;return original.apply(this,args);};}
      for(const method of ['canAfford','canAffordInternal','availableHeat']){const original=s.player[method];s.player[method]=function(...args){calls[method]=(calls[method]??0)+1;return original.apply(this,args);};}
      const draw=s.game.projectDeck.canDraw;s.game.projectDeck.canDraw=function(...args){calls.canDraw=(calls.canDraw??0)+1;return draw.apply(this,args);};
      const view=s.view();delete view.actionContext.unavailableProjects;delete view.actionContext.unavailableStandardProjects;delete view.actionContext.unavailableCardActions;
      records.push({view,calls,rng:s.game.rng.serialize()});
    }
    assert.deepEqual(records[0],records[1],'original gate calls, warnings, prompt order and public/private projections are unchanged');
    for(const name of names)assert.equal(records[0].calls[name],2,'one menu check plus the existing upstream display-model check');
  }
});

test('card-action observers preserve read purity, original errors and clean tracing after a failed menu build',async()=>{
  const s=await actionScenario(['Space Mirrors','Development Center']),error=new Error('fixture draw-check failure');
  const draw=s.game.projectDeck.canDraw;s.game.projectDeck.canDraw=()=>{throw error;};
  assert.throws(()=>s.player.getActions(),e=>e===error);
  s.game.projectDeck.canDraw=draw;s.player.megaCredits=0;s.player.energy=0;
  const view=s.view(),menu=s.player.getWaitingFor(),before=JSON.stringify(s.game.serialize());
  const calls={};
  for(const name of ['Space Mirrors','Development Center']){const original=s.card(name).canAct;s.card(name).canAct=function(...args){calls[name]=(calls[name]??0)+1;return original.apply(this,args);};}
  s.player.getActions=()=>{throw new Error('projection rebuilt the action menu');};
  assert.deepEqual(projectGame(s.game,s.player.id,0),view);
  assert.deepEqual(calls,{'Space Mirrors':1,'Development Center':1},'only the existing upstream display-model pass runs');
  assert.equal(s.player.getWaitingFor(),menu);assert.equal(JSON.stringify(s.game.serialize()),before);
  s.player.waitingFor=undefined;assert.equal(projectGame(s.game,s.player.id,1).actionContext,undefined);
});

test('ordinary-turn failures are viewer-only, projection-only reads never rerun a gate or change state',async()=>{
  const game=await replayGame(fixture({prelude:false,beginner:true}),[]),player=game.players[0];
  const view=projectGame(game,player.id,0);
  assert.deepEqual(failure(view,'Insects'),{code:'requirements',requirement:{type:'O2',count:6,max:false,all:false}});
  assert.equal(failure(view,'Hackers').code,'condition');
  const waiting=player.getWaitingFor(),before=JSON.stringify(game.serialize()),prompt=structuredClone(view.decision);
  for(const p of game.players){p.getActions=()=>{throw new Error('projection rebuilt actions');};p.canPlay=()=>{throw new Error('projection reevaluated a card');};}
  for(const card of game.standardProjects)card.canAct=()=>{throw new Error('projection reevaluated a standard project');};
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

test('standard projects use actual adjusted costs, exclude ordinary metals, and do not spend a future rebate',async()=>{
  const s=await scenario([]);
  Object.assign(s.player,{megaCredits:0,steel:99,titanium:99,heat:25,canUseHeatAsMegaCredits:false});
  let view=s.view();
  for(const [name,cost] of [['Power Plant:SP',11],['Asteroid:SP',14],['Aquifer',18],['Greenery',23],['City',25]]){
    assert.deepEqual(standardFailure(view,name),{code:'payment',cost,reserve:{}});
    assert.match(standardProjectUnavailableReason(view,name),new RegExp(`Cannot pay ${cost} M€.*standard project`));
  }
  assert.equal(standardFailure(view,'Sell Patents'),undefined,'only the actual standard-project menu is diagnosed');
  s.player.canUseHeatAsMegaCredits=true;view=s.view();assert.deepEqual(view.actionContext.unavailableStandardProjects,[]);
  s.player.canUseHeatAsMegaCredits=false;s.player.heat=0;s.player.megaCredits=21;
  s.player.playedCards.push(s.card('Standard Technology'));
  s.player.playedCards.push(s.game.corporationDeck.drawPile.find(c=>c.name==='CrediCor'));
  view=s.view();assert.equal(standardFailure(view,'City').cost,25,'CrediCor and Standard Technology refunds are received after paying');
  s.player.playedCards.push(s.game.corporationDeck.drawPile.find(c=>c.name==='ThorGate'));s.player.megaCredits=7;
  view=s.view();assert.equal(standardFailure(view,'Power Plant:SP').cost,8,'ThorGate actually discounts the project');
  s.player.megaCredits=8;view=s.view();assert.equal(standardFailure(view,'Power Plant:SP'),undefined);
  assert.equal(standardOptions(view).cards.find(c=>c.name==='Power Plant:SP').calculatedCost,8);
});

test('city and greenery failures name the observed placement constraint without adding a scan or exposing another seat',async()=>{
  const s=await scenario([]);s.player.megaCredits=100;
  for(const space of s.game.board.spaces)if(space.spaceType==='land')space.tile={tileType:0};
  const view=s.view(),waiting=s.player.getWaitingFor(),before=JSON.stringify(s.game.serialize());
  for(const [name,tile] of [['City','city'],['Greenery','greenery']]){
    assert.deepEqual(standardFailure(view,name),{code:'placement',tile});
    assert.match(standardProjectUnavailableReason(view,name),new RegExp(`No legal ${tile} placement`));
  }
  s.game.board.getAvailableSpacesForCity=()=>{throw new Error('projection scanned city spaces');};
  s.game.board.getAvailableSpacesForGreenery=()=>{throw new Error('projection scanned greenery spaces');};
  for(const player of s.game.players){
    const next=projectGame(s.game,player.id,0);
    if(player===s.player)assert.deepEqual(next.actionContext.unavailableStandardProjects,view.actionContext.unavailableStandardProjects);
    else assert.equal(next.actionContext,undefined);
    assert.ok(next.players.every(p=>p.unavailableStandardProjects===undefined));
  }
  assert.equal(s.player.getWaitingFor(),waiting);assert.equal(JSON.stringify(s.game.serialize()),before);
});

test('completed terraforming tracks keep legal standard projects and their original warnings',async()=>{
  const s=await scenario([]);s.player.megaCredits=100;
  Reflect.set(s.game,'temperature',8);Reflect.set(s.game,'oxygenLevel',14);
  s.game.board.spaces.filter(space=>space.spaceType==='ocean').slice(0,9).forEach(space=>{space.tile={tileType:1};});
  const view=s.view();
  for(const [name,warning] of [['Asteroid:SP','maxtemp'],['Aquifer','maxoceans']]){
    const card=standardOptions(view).cards.find(c=>c.name===name);
    assert.ok(!card.isDisabled);assert.ok(card.warnings.includes(warning));
    assert.equal(standardFailure(view,name),undefined);assert.equal(standardProjectUnavailableReason(view,name),undefined);
    assert.ok(selectProject(view.decision,null,name,view,catalog),'a warning never becomes an invented ban');
  }
  assert.ok(!standardOptions(view).cards.find(c=>c.name==='Greenery').isDisabled,'greenery can still score after oxygen completes');
});

test('Buffer Gas diagnostics follow the actual solo preset and disappear when affordable or the menu changes',async()=>{
  for(const prelude of [false,true])for(const soloTR of [false,true]){
    const game=await replayGame(fixture({count:1,prelude,soloTR}),[]),player=game.players[0];
    // Isolated projection fixture; complete setup/Prelude journeys remain in the main suite.
    game.phase='action';player.megaCredits=15;
    const view=()=>{const menu=player.getActions();player.waitingFor=undefined;player.setWaitingFor(menu);return projectGame(game,player.id,0);};
    let table=view();
    if(soloTR)assert.deepEqual(standardFailure(table,'Buffer Gas'),{code:'payment',cost:16,reserve:{}});
    else {assert.equal(standardFailure(table,'Buffer Gas'),undefined);assert.ok(!standardOptions(table).cards.some(c=>c.name==='Buffer Gas'));}
    player.megaCredits=16;table=view();assert.equal(standardFailure(table,'Buffer Gas'),undefined);
    assert.equal(standardProjectUnavailableReason({...table,actionContext:undefined},'Buffer Gas'),undefined);
    player.waitingFor=undefined;player.setWaitingFor(player.getStandardProjectOption());
    assert.equal(projectGame(game,player.id,1).actionContext,undefined,'special standalone prompts never borrow normal-turn reasons');
  }
});

test('standard-project observers match original gate calls and outcomes for scarce, occupied and complete-track tables',async()=>{
  const manifest=fixture({prelude:false,beginner:true});
  for(const state of ['scarce','occupied','complete']){
    const records=[];
    for(const engine of [{replayGame,projectGame},baseline]){
      const game=await engine.replayGame(manifest,[]),player=game.players[0];player.megaCredits=state==='scarce'?0:100;
      if(state==='occupied')for(const space of game.board.spaces)if(space.spaceType==='land')space.tile={tileType:0};
      if(state==='complete'){
        Reflect.set(game,'temperature',8);Reflect.set(game,'oxygenLevel',14);
        game.board.spaces.filter(space=>space.spaceType==='ocean').slice(0,9).forEach(space=>{space.tile={tileType:1};});
      }
      const calls={};
      for(const method of ['canAfford','canAffordInternal']){const original=player[method];player[method]=function(...args){calls[method]=(calls[method]??0)+1;return original.apply(this,args);};}
      for(const method of ['getAvailableSpacesForCity','getAvailableSpacesForGreenery']){const original=game.board[method];game.board[method]=function(...args){calls[method]=(calls[method]??0)+1;return original.apply(this,args);};}
      for(const card of game.standardProjects){const original=card.canAct;card.canAct=function(...args){calls[this.name]=(calls[this.name]??0)+1;return original.apply(this,args);};}
      const menu=player.getActions();player.waitingFor=undefined;player.setWaitingFor(menu);
      const view=engine.projectGame(game,player.id,0);delete view.actionContext.unavailableProjects;delete view.actionContext.unavailableStandardProjects;delete view.actionContext.unavailableCardActions;
      records.push({view,calls,rng:game.rng.serialize()});
    }
    assert.deepEqual(records[0],records[1]);
  }
});

test('a failed standard-project gate propagates its original error and leaves no trace on a later menu',async()=>{
  const s=await scenario([]),card=s.game.standardProjects.find(c=>c.name==='Power Plant:SP'),original=card.canPayWith;
  const error=new Error('fixture gate failure');card.canPayWith=()=>{throw error;};
  assert.throws(()=>s.player.getActions(),e=>e===error);
  card.canPayWith=original;s.player.megaCredits=100;
  assert.deepEqual(s.view().actionContext.unavailableStandardProjects,[]);
});

test('observers preserve six-seat decisions, accepted outcomes, replay and generation transitions against the unobserved engine',async()=>{
  const manifest=fixture({prelude:false,beginner:true}),journal=[];
  const game=await replayGame(manifest,[]),plain=await baseline.replayGame(manifest,[]);
  const withoutMetadata=view=>{const copy=structuredClone(view);if(copy.actionContext){delete copy.actionContext.unavailableProjects;delete copy.actionContext.unavailableStandardProjects;delete copy.actionContext.unavailableCardActions;}return copy;};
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
      if(view.actionContext){delete view.actionContext.unavailableProjects;delete view.actionContext.unavailableStandardProjects;delete view.actionContext.unavailableCardActions;}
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
