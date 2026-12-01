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

async function scenario(names,engine={replayGame,projectGame}) {
  const game=await engine.replayGame(fixture({prelude:false,beginner:true}),[]),player=game.players[0];
  const pool=[...game.projectDeck.drawPile,...game.players.flatMap(p=>p.cardsInHand)];
  const card=name=>{const found=pool.find(c=>c.name===name);assert.ok(found,`Missing fixture card ${name}`);return found;};
  player.cardsInHand=names.map(card);
  const view=()=>{
    const menu=player.getActions();
    // Synthetic fixture only: replace the pending menu after deliberate state edits.
    player.waitingFor=undefined;player.setWaitingFor(menu);
    return engine.projectGame(game,player.id,0);
  };
  return {game,player,card,view};
}

async function actionScenario(names,engine={replayGame,projectGame},settings={}) {
  const game=await engine.replayGame(fixture({prelude:true,...settings}),[]),player=game.players[0];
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
  assert.deepEqual(actionFailure(view,'Electro Catapult'),{code:'alternative-stock',options:[{code:'stock',resource:'plants',required:1,available:0},{code:'stock',resource:'steel',required:1,available:0}]},'both observed alternatives are reported separately');
  assert.equal(actionFailure(view,'Regolith Eaters'),undefined,'the free add-microbe alternative remains available');
  Object.assign(s.player,{energy:6,steel:1,titanium:1,heat:8});view=s.view();
  assert.deepEqual(view.actionContext.unavailableCardActions,[]);
});

test('alternative action explanations require every original branch to fail and preserve either payment route',async()=>{
  const s=await actionScenario(['Electro Catapult','Regolith Eaters']);
  Object.assign(s.player,{megaCredits:100,plants:0,steel:0});
  let view=s.view(),reason=actionFailure(view,'Electro Catapult');
  assert.equal(reason.code,'alternative-stock');assert.deepEqual(reason.options.map(cost=>cost.resource),['plants','steel']);
  assert.match(playedCardActionState(view,view.players[0],'Electro Catapult',catalog).label,/either 1 plant \(0 available\) or 1 steel \(0 available\)/);
  assert.equal(actionFailure(view,'Regolith Eaters'),undefined,'a free alternative prevents an unavailable diagnosis');
  for(const [plants,steel] of [[1,0],[0,1],[1,1]]){
    Object.assign(s.player,{plants,steel});view=s.view();assert.equal(actionFailure(view,'Electro Catapult'),undefined);assert.ok(selectCardAction(view.decision,'Electro Catapult'));
  }
  Object.assign(s.player,{plants:0,steel:0});s.player.actionsThisGeneration.add('Electro Catapult');view=s.view();assert.equal(actionFailure(view,'Electro Catapult'),undefined);assert.equal(playedCardActionState(view,view.players[0],'Electro Catapult',catalog).status,'used');
});

test('mixed, nested, unobserved and oversized alternatives keep a general failure instead of a partial cost claim',async()=>{
  const s=await actionScenario(['Electro Catapult']),card=s.card('Electro Catapult'),properties=card.properties;
  Object.assign(s.player,{megaCredits:100,plants:0,steel:0,heat:0});s.player.production.energy=0;
  const steel={spend:{steel:1}},plant={spend:{plants:1}};
  for(const action of [
    {or:{behaviors:[plant,{production:{energy:-1}}]}},
    {or:{behaviors:[plant,{or:{behaviors:[steel,plant]}}]}},
    {production:{energy:-1},or:{behaviors:[steel,plant]}},
    {or:{behaviors:[plant,{spend:{heat:1}}]}},
    {or:{behaviors:[steel,plant,steel,plant,steel]}},
  ]){
    // Instance-only synthetic behavior; do not mutate the shared card definition.
    card.properties={...properties,action};const view=s.view();assert.deepEqual(actionFailure(view,'Electro Catapult'),{code:'condition'});assert.equal(selectCardAction(view.decision,'Electro Catapult'),null);
  }
  card.properties=properties;assert.equal(actionFailure(s.view(),'Electro Catapult').code,'alternative-stock');
});

test('resource-target explanations preserve Predators protection, own-card and solo rules without extra target queries',async()=>{
  for(const scenario of ['empty','opponent','protected-opponent','own-protected-habitats','own-pets','self','solo']){
    const records=[];
    for(const engine of [{replayGame,projectGame},baseline]){
      const s=await actionScenario(['Predators'],engine,{count:scenario==='solo'?1:6});s.player.megaCredits=100;
      s.game.createdTime=new Date('2026-01-01T00:00:00Z');s.game.name='Target comparison fixture';
      if(['opponent','protected-opponent'].includes(scenario)){
        const other=s.game.players[1],fish=s.card('Fish');fish.resourceCount=1;other.playedCards.push(fish);
        if(scenario==='protected-opponent')other.playedCards.push(s.card('Protected Habitats'));
      }
      if(scenario==='own-protected-habitats'){const fish=s.card('Fish');fish.resourceCount=1;s.player.playedCards.push(fish,s.card('Protected Habitats'));}
      if(scenario==='own-pets'){const pets=s.card('Pets');pets.resourceCount=1;s.player.playedCards.push(pets);}
      if(scenario==='self')s.card('Predators').resourceCount=1;
      const calls={};for(const player of s.game.players){const original=player.getCardsWithResources;player.getCardsWithResources=function(...args){calls[player.id]=(calls[player.id]??0)+1;return original.apply(this,args);};}
      const rng=s.game.rng.serialize(),view=s.view(),reason=actionFailure(view,'Predators');
      const blocked=['empty','protected-opponent','own-pets'].includes(scenario);
      assert.equal(!!selectCardAction(view.decision,'Predators'),!blocked,scenario);
      if(engine!==baseline){
        assert.deepEqual(reason,blocked?{code:'resource-target',resource:'Animal',count:1,source:'all'}:undefined,scenario);
        if(blocked)assert.match(playedCardActionState(view,view.players[0],'Predators',catalog).label,/No eligible card can supply 1 animal.*Protected resources are excluded/);
        assert.doesNotMatch(JSON.stringify(view.actionContext.unavailableCardActions),/Fish|Pets|Protected Habitats|p-[0-9]/,'failure contains no target identity');
      }
      delete view.actionContext.unavailableProjects;delete view.actionContext.unavailableStandardProjects;delete view.actionContext.unavailableCardActions;
      assert.deepEqual(s.game.rng.serialize(),rng);
      const save=s.game.serialize();save.gameLog=save.gameLog.map(({timestamp,...entry})=>entry); // Fixture wall-clock timestamps do not affect rules.
      records.push({view,calls,save});
    }
    assert.deepEqual(records[0],records[1],`${scenario}: original target queries, menu, state and warnings match`);
  }
});

test('target-query errors clean action tracing and other seats never receive the viewer’s detailed failure',async()=>{
  const s=await actionScenario(['Predators','Electro Catapult']),original=s.player.getCardsWithResources,error=new Error('fixture target failure');
  s.player.getCardsWithResources=()=>{throw error;};assert.throws(()=>s.player.getActions(),caught=>caught===error);
  s.player.getCardsWithResources=original;Object.assign(s.player,{plants:0,steel:0});
  const view=s.view(),before=JSON.stringify(s.game.serialize());assert.equal(actionFailure(view,'Predators').code,'resource-target');assert.equal(actionFailure(view,'Electro Catapult').code,'alternative-stock');
  const calls={};for(const player of s.game.players){const original=player.getCardsWithResources;player.getCardsWithResources=function(...args){calls[player.id]=(calls[player.id]??0)+1;return original.apply(this,args);};}
  assert.deepEqual(projectGame(s.game,s.player.id,0),view);assert.ok(Object.values(calls).every(count=>count===1),'only the existing display-model action pass runs');
  assert.equal(JSON.stringify(s.game.serialize()),before);
  for(const player of s.game.players.slice(1)){const other=projectGame(s.game,player.id,0);assert.equal(other.actionContext,undefined);assert.ok(other.players.every(publicPlayer=>publicPlayer.unavailableCardActions===undefined));}
  s.player.waitingFor=undefined;assert.equal(projectGame(s.game,s.player.id,1).actionContext,undefined);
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
      for(const player of s.game.players){const original=player.getCardsWithResources;player.getCardsWithResources=function(...args){const key=`resourceTargets:${player.id}`;calls[key]=(calls[key]??0)+1;return original.apply(this,args);};}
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
  assert.deepEqual(failure(view,'Hackers'),{code:'production',resource:'energy',reduction:1,current:0,minimum:0});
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

test('mandatory production reductions use current production and the money floor, never resource stocks',async()=>{
  const cases=[['Hackers','energy',1,0],['Strip Mine','energy',2,0],['Magnetic Field Generators','energy',4,0],['Tropical Resort','heat',2,0],['Food Factory','plants',1,0],['Investment Loan','megacredits',1,-5],['Nuclear Power','megacredits',2,-5]];
  const s=await scenario(cases.map(([name])=>name));
  Object.assign(s.player,{megaCredits:100,energy:99,heat:99,plants:99,steel:99,titanium:99});
  for(const [name,resource,reduction,minimum] of cases){
    s.player.production.override({[resource]:minimum+reduction-1});
    const view=s.view(),reason=failure(view,name);
    assert.deepEqual(reason,{code:'production',resource,reduction,current:minimum+reduction-1,minimum},name);
    assert.equal(selectProject(view.decision,null,name,view,catalog),null,`${name} is still unavailable`);
    s.player.production[resource]++;
    const eligible=s.view();assert.equal(failure(eligible,name),undefined,name);assert.ok(selectProject(eligible.decision,null,name,eligible,catalog),`${name} can reduce production exactly to its floor`);
  }
});

test('production reasons preserve earlier gates and exclude nested alternatives and bespoke checks',async()=>{
  const s=await scenario(['Electro Catapult','Insulation','Tardigrades']);
  s.player.production.override({});s.player.megaCredits=0;
  assert.equal(failure(s.view(),'Electro Catapult').code,'payment');
  s.player.megaCredits=100;Reflect.set(s.game,'oxygenLevel',10);
  assert.equal(failure(s.view(),'Electro Catapult').code,'requirements');
  Reflect.set(s.game,'oxygenLevel',8);
  assert.deepEqual(failure(s.view(),'Electro Catapult'),{code:'production',resource:'energy',reduction:1,current:0,minimum:0});
  s.player.production.energy=1;
  assert.equal(failure(s.view(),'Electro Catapult'),undefined);
  assert.deepEqual(failure(s.view(),'Insulation'),{code:'condition'},'a bespoke heat condition is not a captured production gate');

  const card=s.card('Tardigrades'),properties=card.properties,bespoke=card.bespokeCanPlay;
  const energy={production:{energy:-1}},heat={production:{heat:-1}};
  s.player.production.override({});
  try{
    for(const behavior of [
      {or:{behaviors:[energy,heat]}},
      {production:{plants:1},or:{behaviors:[energy,heat]}},
      {or:{behaviors:[energy,{or:{behaviors:[energy,heat]}}]}},
    ]){
      card.properties={...properties,behavior};
      assert.deepEqual(failure(s.view(),'Tardigrades'),{code:'condition'},'failed optional production is not the whole card cost');
    }
    card.properties={...properties,behavior:{or:{behaviors:[energy,{}]}}};
    assert.equal(failure(s.view(),'Tardigrades'),undefined,'a free alternative remains eligible');
    card.properties={...properties,behavior:{production:{energy:-1},or:{behaviors:[energy,{}]}}};
    assert.deepEqual(failure(s.view(),'Tardigrades'),{code:'production',resource:'energy',reduction:1,current:0,minimum:0},'mandatory root production still precedes alternatives');
    card.properties={...properties,behavior:{production:{energy:1}}};card.bespokeCanPlay=()=>false;
    assert.deepEqual(failure(s.view(),'Tardigrades'),{code:'condition'},'a later bespoke failure is not blamed on a successful production gate');
  }finally{card.properties=properties;card.bespokeCanPlay=bespoke;}
});

test('production observers preserve thrown errors, read purity and exact viewer/menu scope',async()=>{
  const s=await scenario(['Hackers','Investment Loan']);s.player.megaCredits=100;s.player.production.override({megacredits:-5});
  const canAdjust=s.player.production.canAdjust,error=new Error('fixture production failure');
  s.player.production.canAdjust=()=>{throw error;};
  assert.throws(()=>s.player.getActions(),e=>e===error);
  s.player.production.canAdjust=canAdjust;
  const view=s.view(),waiting=s.player.getWaitingFor(),before=JSON.stringify(s.game.serialize());
  assert.equal(failure(view,'Hackers').code,'production');assert.equal(failure(view,'Investment Loan').code,'production');
  for(const player of s.game.players){
    player.production.canAdjust=()=>{throw new Error('projection reran production eligibility');};
    const next=projectGame(s.game,player.id,0);
    if(player===s.player)assert.deepEqual(next,view);else assert.equal(next.actionContext,undefined);
    assert.ok(next.players.every(p=>p.unavailableProjects===undefined));
  }
  assert.equal(s.player.getWaitingFor(),waiting);assert.equal(JSON.stringify(s.game.serialize()),before);
  s.player.waitingFor=undefined;assert.equal(projectGame(s.game,s.player.id,1).actionContext,undefined);
  const next=await scenario(['Hackers']);next.player.megaCredits=100;next.player.production.energy=1;
  assert.equal(failure(next.view(),'Hackers'),undefined,'failed-menu traces do not survive into another game');
});

test('project placement explanations preserve original land, ocean, city, greenery, isolated and volcanic restrictions',async()=>{
  const names=['Cupola City','Plantation','Restricted Area','Research Outpost','Natural Preserve','Mohole Area','Lava Flows','Protected Valley'];
  for(const state of ['open','land-full','ocean-full','isolated-unavailable','claimed-land']){
    const records=[];
    for(const engine of [{replayGame,projectGame},baseline]){
      const s=await scenario(names,engine),board=s.game.board;s.player.megaCredits=100;s.player.production.energy=2;
      s.player.playedCards.push(s.card('Adaptation Technology'),s.card('Research'));
      const volcanic=new Set(board.getAvailableSpacesForType(s.player,'volcanic').map(space=>space.id));
      const open=board.getAvailableSpacesOnLand(s.player).find(space=>!volcanic.has(space.id));assert.ok(open);
      if(['land-full','isolated-unavailable'].includes(state))for(const space of board.spaces)if(space.spaceType==='land')space.tile={tileType:0};
      if(state==='isolated-unavailable')delete open.tile;
      if(state==='ocean-full')board.spaces.filter(space=>space.spaceType==='ocean').forEach((space,index)=>{space.tile={tileType:index<9?1:0};});
      if(state==='claimed-land')for(const space of board.spaces)if(space.spaceType==='land')space.player=s.game.players[1];
      const calls={};
      for(const method of ['getAvailableSpacesForType','getAvailableSpacesOnLand','getAvailableSpacesForCity','getAvailableSpacesForGreenery','getAvailableSpacesForOcean','getAvailableIsolatedSpaces','getAvailableVolcanicSpaces']){
        const check=board[method];board[method]=function(...args){calls[method]=(calls[method]??0)+1;return check.apply(this,args);};
      }
      const view=s.view();
      for(const name of names){
        const ocean=['Mohole Area','Protected Valley'].includes(name);
        const blocked=state==='ocean-full'?ocean:['land-full','claimed-land'].includes(state)?!ocean:state==='isolated-unavailable'?['Research Outpost','Natural Preserve','Lava Flows'].includes(name):false;
        assert.equal(!!selectProject(view.decision,null,name,view,catalog),!blocked,`${state}: ${name}`);
        if(engine!==baseline)assert.deepEqual(failure(view,name),blocked?{code:'placement'}:undefined,`${state}: ${name}`);
      }
      delete view.actionContext.unavailableProjects;delete view.actionContext.unavailableStandardProjects;delete view.actionContext.unavailableCardActions;
      records.push({view,calls,rng:s.game.rng.serialize(),warnings:names.map(name=>[name,[...s.card(name).warnings]])});
    }
    assert.deepEqual(records[0],records[1],`${state}: same menus, warnings, RNG and placement-query counts`);
  }
});

test('special placement reasons observe the complete original filters without adding checks or changing menus',async()=>{
  const names=['Mining Area','Mining Rights','Industrial Center','Urbanized Area','Artificial Lake'];
  const constraints=['owned-adjacent-metal-bonus','metal-bonus','city-adjacent','two-cities-adjacent','ocean-on-land'];
  const cases={open:[false,true,false,false,true],'owned-greenery':[true,true,false,false,true],'other-city':[false,true,true,false,true],'two-cities':[true,true,true,true,true],'metals-full':[false,false,false,false,true],'land-full':[false,false,false,false,false],'land-claimed':[false,false,false,false,false],'oceans-complete':[false,false,false,false,true]};
  for(const [state,expected] of Object.entries(cases)){
    const records=[];
    for(const engine of [{replayGame,projectGame},baseline]){
      const s=await scenario(names,engine),board=s.game.board;s.player.megaCredits=100;s.player.production.energy=1;Reflect.set(s.game,'temperature',0);
      const space=coordinate=>board.getSpaceOrThrow(s.view().game.spaces.find(space=>space.a9===coordinate).id);
      if(state==='owned-greenery'){const target=space('B3');target.tile={tileType:0};target.player=s.player;}
      if(state==='other-city'){const target=space('B3');target.tile={tileType:2};target.player=s.game.players[1];}
      if(state==='two-cities')for(const [coordinate,owner] of [['B3',s.player],['C2',s.game.players[1]]]){const target=space(coordinate);target.tile={tileType:2};target.player=owner;}
      if(state==='metals-full')for(const target of board.spaces)if(target.spaceType==='land'&&target.bonus.some(b=>b===0||b===1))target.tile={tileType:0};
      if(['land-full','oceans-complete'].includes(state))for(const target of board.spaces)if(target.spaceType==='land')target.tile={tileType:0};
      if(state==='land-claimed')for(const target of board.spaces)if(target.spaceType==='land')target.player=s.game.players[1];
      if(state==='oceans-complete')board.spaces.filter(space=>space.spaceType==='ocean').slice(0,9).forEach(space=>{space.tile={tileType:1};});
      const calls={};
      for(const method of ['getAvailableSpacesForType','getAvailableSpacesOnLand','getAdjacentSpaces']){
        const check=board[method];board[method]=function(...args){calls[method]=(calls[method]??0)+1;return check.apply(this,args);};
      }
      for(const card of s.player.cardsInHand)for(const method of ['canPlay','bespokeCanPlay','getAvailableSpaces'])if(typeof card[method]==='function'){
        const check=card[method];card[method]=function(...args){const key=this.name+':'+method;calls[key]=(calls[key]??0)+1;return check.apply(this,args);};
      }
      const view=s.view();
      for(const [index,name] of names.entries()){
        assert.equal(!!selectProject(view.decision,null,name,view,catalog),expected[index],state+': '+name);
        if(engine!==baseline)assert.deepEqual(failure(view,name),expected[index]?undefined:{code:'placement',constraint:constraints[index]},state+': '+name);
      }
      delete view.actionContext.unavailableProjects;delete view.actionContext.unavailableStandardProjects;delete view.actionContext.unavailableCardActions;
      records.push({view,calls,rng:s.game.rng.serialize(),warnings:names.map(name=>[name,[...s.card(name).warnings]])});
    }
    assert.deepEqual(records[0],records[1],state+': original menus, callbacks, filter calls, warnings and RNG');
  }
});

test('special placement observations preserve earlier payment and requirement gates and do not blame energy failures on space',async()=>{
  const s=await scenario(['Mining Area','Urbanized Area','Artificial Lake']),board=s.game.board;
  s.player.megaCredits=0;assert.equal(failure(s.view(),'Mining Area').code,'payment');
  s.player.megaCredits=100;assert.equal(failure(s.view(),'Artificial Lake').code,'requirements');
  Reflect.set(s.game,'temperature',0);
  const projected=s.view().game.spaces;
  for(const a9 of ['B3','C2']){const space=board.getSpaceOrThrow(projected.find(space=>space.a9===a9).id);space.tile={tileType:2};space.player=s.player;}
  s.player.production.energy=0;assert.deepEqual(failure(s.view(),'Urbanized Area'),{code:'city-energy',required:1,current:0},'the original energy-coverage failure follows the nonempty placement list');
  s.player.production.energy=1;assert.equal(failure(s.view(),'Urbanized Area'),undefined);
  const outside=s.card('Mining Area');outside.getAvailableSpaces(s.player);
  assert.equal(failure(s.view(),'Mining Area'),undefined,'an unrelated call cannot leave a stale placement reason');
});

test('special placement errors unwind tracing and projections never scan a board or expose another seat failure',async()=>{
  const s=await scenario(['Mining Area','Industrial Center','Artificial Lake']),board=s.game.board;s.player.megaCredits=100;Reflect.set(s.game,'temperature',0);
  const original=board.getAvailableSpacesOnLand,error=new Error('fixture custom placement failure');
  board.getAvailableSpacesOnLand=()=>{throw error;};assert.throws(()=>s.player.getActions(),e=>e===error);board.getAvailableSpacesOnLand=original;
  const view=s.view(),waiting=s.player.getWaitingFor(),before=JSON.stringify(s.game.serialize());
  assert.deepEqual(failure(view,'Mining Area'),{code:'placement',constraint:'owned-adjacent-metal-bonus'});
  board.getAvailableSpacesOnLand=()=>{throw new Error('projection repeated the placement check');};
  for(const player of s.game.players){const next=projectGame(s.game,player.id,0);if(player===s.player)assert.deepEqual(next,view);else assert.equal(next.actionContext,undefined);assert.ok(next.players.every(p=>p.unavailableProjects===undefined));}
  assert.equal(s.player.getWaitingFor(),waiting);assert.equal(JSON.stringify(s.game.serialize()),before);
  s.player.waitingFor=undefined;assert.equal(projectGame(s.game,s.player.id,1).actionContext,undefined);
  const next=await scenario(['Mining Rights']);next.player.megaCredits=100;assert.equal(failure(next.view(),'Mining Rights'),undefined);
});

function energyBoardClass(board) {
  let type=board.constructor;
  while(type&&!Object.hasOwn(type,'hasEnergyCoverage'))type=Object.getPrototypeOf(type);
  assert.ok(type,'fixture board inherits the original energy-coverage check');return type;
}

test('city energy explanations preserve original coverage, legal bonuses and reserved-board behavior',async()=>{
  const production={code:'production',resource:'energy',reduction:1,current:0,minimum:0},energy={code:'city-energy',required:1,current:0};
  const noUrban={code:'placement',constraint:'two-cities-adjacent'};
  const cases={
    'no-cities':[production,noUrban], 'two-cities':[production,energy], funded:[undefined,undefined],
    'urban-bonus':[production,undefined], 'unrelated-bonus':[production,energy],
    alternate:[energy,energy], 'alternate-funded':[undefined,undefined], 'alternate-bonus':[undefined,undefined],
    'alternate-full':[{code:'placement'},noUrban], 'reserved-occupied':[undefined,undefined],
  };
  for(const [state,expected] of Object.entries(cases)){
    const records=[];
    for(const engine of [{replayGame,projectGame},baseline]){
      const names=['Noctis City','Urbanized Area'],s=await scenario(names,engine),board=s.game.board;
      s.player.megaCredits=100;s.player.production.energy=['funded','alternate-funded','reserved-occupied'].includes(state)?1:0;
      const spaces=s.view().game.spaces;
      if(state!=='no-cities')for(const coordinate of ['B3','C2']){const space=board.getSpaceOrThrow(spaces.find(s=>s.a9===coordinate).id);space.tile={tileType:2};space.player=s.game.players[1];}
      if(state.startsWith('alternate'))Reflect.set(board,'noctisCitySpaceId',undefined);
      if(['urban-bonus','alternate-bonus','unrelated-bonus'].includes(state)){
        const available=s.card('Urbanized Area').getAvailableSpaces(s.player);assert.ok(available.length);
        const target=state==='unrelated-bonus'?board.spaces.find(space=>space.spaceType==='land'&&!available.includes(space)):available[0];
        target.bonus=[...target.bonus,12]; // Pinned SpaceBonus.ENERGY_PRODUCTION.
        if(state==='alternate-bonus'){const target=board.getAvailableSpacesForCity(s.player)[0];assert.ok(target);target.bonus=[...target.bonus,12];}
      }
      if(state==='alternate-full')for(const space of board.spaces)if(space.spaceType==='land')space.tile={tileType:0};
      if(state==='reserved-occupied')board.getSpaceOrThrow(board.noctisCitySpaceId).tile={tileType:2};
      const calls={};
      for(const method of ['getSpaceOrThrow','getAvailableSpacesForCity','getAvailableSpacesOnLand','getAdjacentSpaces']){
        const check=board[method];board[method]=function(...args){calls[method]=(calls[method]??0)+1;return check.apply(this,args);};
      }
      for(const card of s.player.cardsInHand)for(const method of ['canPlay','bespokeCanPlay','getAvailableSpaces'])if(typeof card[method]==='function'){
        const check=card[method];card[method]=function(...args){const key=this.name+':'+method;calls[key]=(calls[key]??0)+1;return check.apply(this,args);};
      }
      const type=energyBoardClass(board),coverage=type.hasEnergyCoverage;
      type.hasEnergyCoverage=function(...args){calls.hasEnergyCoverage=(calls.hasEnergyCoverage??0)+1;return coverage.apply(this,args);};
      try{
        const view=s.view();
        for(const [i,name] of names.entries()){
          assert.equal(!!selectProject(view.decision,null,name,view,catalog),expected[i]===undefined,state+': '+name);
          if(engine!==baseline){
            assert.deepEqual(failure(view,name),expected[i],state+': '+name);
            if(expected[i]?.code==='city-energy')assert.match(projectUnavailableReason(view,name),/current production is 0, and no legal city space provides the needed energy production/);
          }
        }
        delete view.actionContext.unavailableProjects;delete view.actionContext.unavailableStandardProjects;delete view.actionContext.unavailableCardActions;
        records.push({view,calls,rng:s.game.rng.serialize(),warnings:names.map(name=>[name,[...s.card(name).warnings]])});
      }finally{type.hasEnergyCoverage=coverage;}
    }
    assert.deepEqual(records[0],records[1],state+': unchanged original checks, menus, warnings and RNG');
  }
});

test('fixed city occupancy observes only the existing mandatory root lookup and retains earlier gates',async()=>{
  const names=['Phobos Space Haven','Ganymede Colony'],constraints=['phobos-space-haven','ganymede-colony'];
  for(const occupied of [[],[0],[1],[0,1]]){
    const records=[];
    for(const engine of [{replayGame,projectGame},baseline]){
      const s=await scenario(names,engine),board=s.game.board;s.player.megaCredits=100;
      for(const i of occupied)board.getSpaceOrThrow(s.card(names[i]).behavior.city.space).tile={tileType:2};
      const calls={};for(const method of ['getSpaceOrThrow','getAvailableSpacesForType']){const check=board[method];board[method]=function(...args){calls[method]=(calls[method]??0)+1;return check.apply(this,args);};}
      const view=s.view();
      for(const [i,name] of names.entries()){
        assert.equal(!!selectProject(view.decision,null,name,view,catalog),!occupied.includes(i));
        if(engine!==baseline){
          assert.deepEqual(failure(view,name),occupied.includes(i)?{code:'placement',constraint:constraints[i]}:undefined);
          if(occupied.includes(i))assert.equal(projectUnavailableReason(view,name),`The reserved ${name} space is already occupied.`);
        }
      }
      delete view.actionContext.unavailableProjects;delete view.actionContext.unavailableStandardProjects;delete view.actionContext.unavailableCardActions;
      records.push({view,calls,rng:s.game.rng.serialize(),warnings:names.map(name=>[name,[...s.card(name).warnings]])});
    }
    assert.deepEqual(records[0],records[1],'fixed lookups preserve original board calls and outcomes');
  }
  const s=await scenario([...names,'Noctis City','Urbanized Area','Tardigrades']),board=s.game.board;
  const phobos={city:{space:s.card(names[0]).behavior.city.space}},ganymede={city:{space:s.card(names[1]).behavior.city.space}};
  for(const city of [phobos,ganymede])board.getSpaceOrThrow(city.city.space).tile={tileType:2};
  s.player.megaCredits=0;for(const name of [...names,'Noctis City','Urbanized Area'])assert.equal(failure(s.view(),name).code,'payment');
  s.player.megaCredits=100;
  const card=s.card('Tardigrades'),properties=card.properties,bespoke=card.bespokeCanPlay;
  try{
    card.properties={...properties,behavior:{or:{behaviors:[phobos,ganymede]}}};assert.deepEqual(failure(s.view(),card.name),{code:'condition'});
    card.properties={...properties,behavior:{or:{behaviors:[phobos,{}]}}};assert.equal(failure(s.view(),card.name),undefined);
    card.properties={...properties,behavior:{...phobos,or:{behaviors:[ganymede,{}]}}};assert.deepEqual(failure(s.view(),card.name),{code:'placement',constraint:constraints[0]});
    card.properties={...properties,behavior:{...phobos,production:{energy:-1}}};assert.equal(failure(s.view(),card.name).code,'production');
    card.properties={...properties,behavior:{}};card.bespokeCanPlay=()=>{board.getSpaceOrThrow(phobos.city.space);return false;};assert.deepEqual(failure(s.view(),card.name),{code:'condition'});
  }finally{card.properties=properties;card.bespokeCanPlay=bespoke;}
});

test('city tracing unwinds original errors and never rescans or reveals another seat’s failures',async()=>{
  const s=await scenario(['Noctis City','Urbanized Area','Phobos Space Haven','Ganymede Colony']),board=s.game.board;s.player.megaCredits=100;
  const spaces=s.view().game.spaces;
  for(const a9 of ['B3','C2']){const space=board.getSpaceOrThrow(spaces.find(space=>space.a9===a9).id);space.tile={tileType:2};}
  const type=energyBoardClass(board),coverage=type.hasEnergyCoverage,error=new Error('original city-coverage failure');
  try{type.hasEnergyCoverage=()=>{throw error;};assert.throws(()=>s.player.getActions(),caught=>caught===error);}finally{type.hasEnergyCoverage=coverage;}
  const phobos=s.card('Phobos Space Haven').behavior.city.space,space=board.getSpaceOrThrow(phobos);space.tile={tileType:2};
  board.map.delete(phobos);assert.throws(()=>s.player.getActions(),/Can't find space with id/);board.map.set(phobos,space);
  const view=s.view(),before=JSON.stringify(s.game.serialize()),waiting=s.player.getWaitingFor();
  assert.equal(failure(view,'Noctis City').code,'production');assert.equal(failure(view,'Urbanized Area').code,'city-energy');assert.equal(failure(view,'Phobos Space Haven').constraint,'phobos-space-haven');
  board.getAvailableSpacesForCity=()=>{throw new Error('projection rescanned city spaces');};
  board.getAvailableSpacesOnLand=()=>{throw new Error('projection rescanned land spaces');};
  for(const player of s.game.players){const next=projectGame(s.game,player.id,0);if(player===s.player)assert.deepEqual(next,view);else assert.equal(next.actionContext,undefined);assert.ok(next.players.every(p=>p.unavailableProjects===undefined));}
  assert.equal(JSON.stringify(s.game.serialize()),before);assert.equal(s.player.getWaitingFor(),waiting);
  const fresh=await scenario(['Noctis City','Phobos Space Haven']);fresh.player.megaCredits=100;fresh.player.production.energy=1;
  assert.deepEqual(fresh.view().actionContext.unavailableProjects,[],'failed lookups leave no trace in another game');
});

test('placement reasons retain earlier failures, ignore unsupported checks, and preserve completed-ocean play',async()=>{
  const s=await scenario(['Natural Preserve','Cupola City','Tardigrades','Mining Rights','Artificial Lake','Phobos Space Haven']);
  const board=s.game.board,open=board.getAvailableSpacesOnLand(s.player)[0];
  for(const space of board.spaces)if(space.spaceType==='land')space.tile={tileType:0};
  s.player.megaCredits=0;assert.equal(failure(s.view(),'Natural Preserve').code,'payment');
  s.player.megaCredits=100;Reflect.set(s.game,'oxygenLevel',10);assert.equal(failure(s.view(),'Natural Preserve').code,'requirements');
  Reflect.set(s.game,'oxygenLevel',0);s.player.production.energy=0;assert.equal(failure(s.view(),'Cupola City').code,'production');
  s.player.production.energy=1;assert.deepEqual(failure(s.view(),'Cupola City'),{code:'placement'});
  assert.deepEqual(failure(s.view(),'Mining Rights'),{code:'placement',constraint:'metal-bonus'},'the original final mining-space list is observed');
  Reflect.set(s.game,'temperature',0);board.spaces.filter(space=>space.spaceType==='ocean').forEach((space,index)=>{space.tile={tileType:index<9?1:0};});
  assert.equal(failure(s.view(),'Artificial Lake'),undefined,'a completed ocean track permits this card even without land');
  board.getSpaceOrThrow(s.card('Phobos Space Haven').behavior.city.space).tile={tileType:2};
  assert.deepEqual(failure(s.view(),'Phobos Space Haven'),{code:'placement',constraint:'phobos-space-haven'},'the original mandatory fixed-space lookup supplies occupancy');

  const card=s.card('Tardigrades'),properties=card.properties,bespoke=card.bespokeCanPlay,land={tile:{type:13,on:'land'}},ocean={tile:{type:10,on:'ocean'}};
  try{
    for(const behavior of [{or:{behaviors:[land,ocean]}},{or:{behaviors:[land,{or:{behaviors:[land,ocean]}}]}}]){
      card.properties={...properties,behavior};assert.deepEqual(failure(s.view(),'Tardigrades'),{code:'condition'});
    }
    card.properties={...properties,behavior:{or:{behaviors:[land,{}]}}};assert.equal(failure(s.view(),'Tardigrades'),undefined,'one failed alternative never disables a free route');
    card.properties={...properties,behavior:{...land,or:{behaviors:[land,{}]}}};assert.deepEqual(failure(s.view(),'Tardigrades'),{code:'placement'},'mandatory placement still applies after an available alternative');
    delete open.tile;card.properties={...properties,behavior:land};card.bespokeCanPlay=player=>{player.game.board.getAvailableSpacesForType(player,'ocean');return false;};
    assert.deepEqual(failure(s.view(),'Tardigrades'),{code:'condition'},'an unrelated later scan cannot supply the root play reason');
  }finally{card.properties=properties;card.bespokeCanPlay=bespoke;}
});

test('placement observers propagate original errors and expose only exact-menu own-hand failures without projection scans',async()=>{
  const s=await scenario(['Restricted Area']),board=s.game.board,error=new Error('fixture placement failure');s.player.megaCredits=100;
  const getSpaces=board.getAvailableSpacesForType;board.getAvailableSpacesForType=()=>{throw error;};assert.throws(()=>s.player.getActions(),e=>e===error);board.getAvailableSpacesForType=getSpaces;
  for(const space of board.spaces)if(space.spaceType==='land')space.tile={tileType:0};
  const view=s.view(),waiting=s.player.getWaitingFor(),before=JSON.stringify(s.game.serialize());assert.deepEqual(failure(view,'Restricted Area'),{code:'placement'});
  board.getAvailableSpacesForType=()=>{throw new Error('projection scanned placements');};
  for(const player of s.game.players){const next=projectGame(s.game,player.id,0);if(player===s.player)assert.deepEqual(next,view);else assert.equal(next.actionContext,undefined);assert.ok(next.players.every(p=>p.unavailableProjects===undefined));}
  assert.equal(s.player.getWaitingFor(),waiting);assert.equal(JSON.stringify(s.game.serialize()),before);
  s.player.waitingFor=undefined;assert.equal(projectGame(s.game,s.player.id,1).actionContext,undefined);
  const next=await scenario(['Restricted Area']);next.player.megaCredits=100;assert.equal(failure(next.view(),'Restricted Area'),undefined);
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

test('observed and unobserved menus evaluate the full base/Corporate Era project pool equally at scarce, developed and occupied states',async()=>{
  const manifest=fixture({prelude:false,beginner:true});
  for(const state of ['scarce','developed','occupied']){
    const developed=state!=='scarce';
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
      if(state==='occupied')for(const space of game.board.spaces)if(space.spaceType==='land')space.tile={tileType:0};
      const calls={},afford=player.canAffordInternal;
      let paymentChecks=0,productionChecks=0;
      player.canAffordInternal=function(...args){paymentChecks++;return afford.apply(this,args);};
      const canAdjust=player.production.canAdjust;
      player.production.canAdjust=function(...args){productionChecks++;return canAdjust.apply(this,args);};
      for(const method of ['getAvailableSpacesForType','getAvailableSpacesOnLand','getAvailableSpacesForCity','getAvailableSpacesForGreenery','getAvailableSpacesForOcean','getAvailableIsolatedSpaces','getAvailableVolcanicSpaces']){
        const check=game.board[method];game.board[method]=function(...args){calls[method]=(calls[method]??0)+1;return check.apply(this,args);};
      }
      for(const card of pool){const check=card.canPlay;card.canPlay=function(...args){calls[this.name]=(calls[this.name]??0)+1;return check.apply(this,args);};}
      const menu=player.getActions();player.waitingFor=undefined;player.setWaitingFor(menu);
      const view=engine.projectGame(game,player.id,0);
      if(view.actionContext){delete view.actionContext.unavailableProjects;delete view.actionContext.unavailableStandardProjects;delete view.actionContext.unavailableCardActions;}
      records.push({view,calls,paymentChecks,productionChecks,rng:game.rng.serialize(),cards:pool.map(c=>({name:c.name,warnings:[...c.warnings],additionalProjectCosts:c.additionalProjectCosts}))});
    }
    assert.deepEqual(records[0],records[1],'same callbacks, payment/production/placement checks, warnings, costs, RNG and prompt indices');
  }
});

test('client explanations are informative without guessing a missing reason or enabling a card',()=>{
  assert.equal(projectFailureText({code:'payment',cost:1,reserve:{heat:5}}),'Cannot cover the 1 M€ payment and reserve 5 heat.');
  assert.match(projectFailureText({code:'requirements',requirement:{type:'C',count:-18,max:true,all:false}}),/temperature at most -18°C/);
  assert.match(projectFailureText({code:'requirements'}),/cannot all be met/);
  assert.equal(projectFailureText({code:'production',resource:'megacredits',reduction:1,current:-5,minimum:-5}),'Cannot reduce M€ production by 1: your current production is -5 (minimum -5).');
  assert.equal(handCardPlayState({actionContext:{kind:'turnActions'},hand:[]},'unknown',false).label,'Not available in the current decision.');
  assert.equal(handCardPlayState({},'Insects',false),undefined);
  assert.deepEqual(handCardPlayState({},'Insects',true,'Table paused'),{status:'blocked',label:'Table paused'});
});
