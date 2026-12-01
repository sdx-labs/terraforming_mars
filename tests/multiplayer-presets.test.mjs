import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {drizzle} from 'drizzle-orm/d1';
import {migrate} from 'drizzle-orm/d1/migrator';
import {projectGame,replayGame,SEAT_COLORS} from '../dist/engine.mjs';
import {minimalResponse,titleText} from './helpers.mjs';

// Ordinary service creation/shuffling, with a distinct synthetic account per case/seat.
// No save insertion, resource edits, clock changes or replay-budget exemptions.
const origin='https://preset-matrix.example';
let worker,db;
before(async()=>{
  worker=new Miniflare({modules:true,scriptPath:path.resolve('dist/server/index.js'),compatibilityDate:'2026-01-01',cf:false,d1Databases:{DB:'preset-matrix'}});
  db=await worker.getD1Database('DB');
  await migrate(drizzle(db),{migrationsFolder:path.resolve('dist/.openai/drizzle')});
});
after(async()=>{await worker?.dispose();});
async function request(actor,endpoint,body){
  const headers={'oai-authenticated-user-id':actor.id,'oai-authenticated-user-email':actor.email};
  if(body)Object.assign(headers,{'content-type':'application/json',origin});
  const response=await worker.dispatchFetch(origin+endpoint,{headers,method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{})});
  return {status:response.status,data:await response.json()};
}
const names=cards=>cards.map(card=>typeof card==='string'?card:card.name);
function privatePacks(views,packs){
  assert.equal(new Set(packs.flat()).size,packs.flat().length);
  for(const[i,view]of views.entries()){
    const encoded=JSON.stringify(view);
    for(const[j,pack]of packs.entries())if(i!==j)for(const name of pack)assert.ok(!encoded.includes(JSON.stringify(name)),`Seat ${i+1} received seat ${j+1}'s private card`);
    for(const key of ['journal','randomState','creationHash','receipts','hostId','userId'])assert.ok(!encoded.includes(`"${key}"`));
  }
}
function setupResponse(prompt){
  if(prompt.type==='initialCards'||prompt.type==='and')return {type:prompt.type,responses:prompt.options.map(setupResponse)};
  if(prompt.type==='or'){
    let index=prompt.options.findIndex(p=>titleText(p.title).startsWith('Take first action'));
    if(index<0)index=prompt.options.findIndex(p=>titleText(p.title)==='Pass for this generation');
    if(index<0)index=0;
    return {type:'or',index,response:setupResponse(prompt.options[index])};
  }
  if(prompt.type==='card'){
    // Four Prelude offers always leave two alternatives to the two cards that
    // require a project-playing strategy. This matrix checks presets/research;
    // card effects have separate inherited-rule and full-game gates.
    const cards=prompt.cards.filter(c=>!c.isDisabled&&!['Eccentric Sponsor','Ecology Experts'].includes(c.name));
    assert.ok(cards.length>=prompt.min);
    return {type:'card',cards:cards.slice(0,prompt.min).map(c=>c.name)};
  }
  if(prompt.type==='resources')return {type:'resources',units:{megacredits:prompt.count,steel:0,titanium:0,plants:0,energy:0,heat:0}};
  if(prompt.type==='payment')return {type:'payment',payment:{megacredits:prompt.amount,steel:0,titanium:0,plants:0,heat:0,microbes:0,floaters:0,lunaArchivesScience:0,spireScience:0,seeds:0,auroraiData:0,graphene:0,kuiperAsteroids:0}};
  if(prompt.type==='productionToLose'){
    const units={megacredits:0,steel:0,titanium:0,plants:0,energy:0,heat:0};let left=prompt.payProduction.cost;
    for(const key of Object.keys(units)){units[key]=Math.min(left,Math.max(0,prompt.payProduction.units[key]+(key==='megacredits'?5:0)));left-=units[key];}
    assert.equal(left,0);return {type:prompt.type,units};
  }
  return minimalResponse(prompt);
}

let caseNumber=0;
for(const count of [2,3,4,5,6])for(const profile of ['experienced','beginner','mixed'])for(const corporateEra of [false,true])for(const prelude of profile==='experienced'?[false,true]:[false])for(const drafting of [false,true]){
  const id=caseNumber++;
  const invalid=count===6&&profile==='experienced'&&!corporateEra&&!prelude;
  test(`multiplayer preset ${count} seats / ${profile} / CE ${corporateEra} / Prelude ${prelude} / drafting ${drafting}${invalid?' rejects insufficient corporations':''}`,async t=>{
    const actors=Array.from({length:count},(_,i)=>({id:`preset-${id}-seat-${i}`,email:`preset-${id}-seat-${i}@example.com`,color:SEAT_COLORS[i],beginner:profile==='beginner'||profile==='mixed'&&i===count-1}));
    const settings={corporateEra,prelude,drafting,soloTR:false};
    const commandId=crypto.randomUUID();
    const created=await request(actors[0],'/api/rooms',{commandId,title:`Preset ${id}`,name:'Player 1',beginner:actors[0].beginner,settings,
      invites:actors.slice(1).map((actor,i)=>({name:`Player ${i+2}`,email:actor.email,beginner:actor.beginner}))});
    if(invalid){
      assert.equal(created.status,400);assert.equal(created.data.error.code,'invalid_settings');
      assert.match(created.data.error.message,/distinct corporation/);
      assert.equal(await db.prepare('SELECT id FROM rooms WHERE id = ?').bind(`g-${commandId}`).first(),null);
      return;
    }
    assert.equal(created.status,200,JSON.stringify(created.data));
    let room=created.data.room;const endpoint=`/api/rooms/${room.id}`,counts=actors.map(()=>0),journal=[];
    async function get(i){const result=await request(actors[i],endpoint);assert.equal(result.status,200,JSON.stringify(result.data));return result.data.room;}
    async function send(i,type,extra={}){
      const result=await request(actors[i],endpoint,{commandId:crypto.randomUUID(),expectedRevision:room.revision,type,...extra});
      assert.equal(result.status,200,JSON.stringify(result.data));assert.equal(result.data.duplicate,false);
      room=result.data.room;return room;
    }
    async function decide(i,response,view){
      const current=view??await get(i);assert.equal(current.revision,room.revision);assert.ok(current.table.decision);
      const before=room.revision;
      await send(i,'decision',{promptId:current.table.promptId,response});
      assert.equal(room.revision,before+1);counts[i]++;
      assert.equal(room.table.decisionSequence,counts[i]);
      journal.push({seatId:current.table.seatId,input:response});
    }
    async function advanceWhile(predicate){
      let steps=0;
      while(predicate(room.table.game)){
        assert.ok(++steps<80,'setup/pass policy must make bounded progress');
        const color=room.progress.waitingFor[0]?.color;
        const actor=actors.findIndex(p=>p.color===color);assert.ok(actor>=0);
        const current=await get(actor);
        await decide(actor,setupResponse(current.table.decision),current);
      }
    }
    for(let i=1;i<count;i++)await send(i,'join');
    assert.equal(room.joinedCount,count);await send(0,'start');
    assert.deepEqual(room.settings,settings);assert.equal(room.table.game.extendedTable,count===6);
    const initial=await Promise.all(actors.map((_,i)=>get(i)));
    assert.equal(new Set(initial.map(v=>v.table.seatId)).size,count);
    privatePacks(initial,initial.map((v,i)=>names(actors[i].beginner?v.table.hand:v.table.offers.projects)));
    for(const[i,view]of initial.entries()){
      assert.equal((actors[i].beginner?view.table.hand:view.table.offers.projects).length,actors[i].beginner&&profile==='mixed'?0:10);
      assert.equal(view.table.offers.corporations.length,actors[i].beginner?0:2);
      assert.equal(view.table.offers.preludes.length,prelude?4:0);
      if(actors[i].beginner&&profile==='mixed')assert.equal(view.table.decision,null,'beginner seats wait for regular corporation selection');
    }
    await advanceWhile(game=>game.phase!=='action');
    for(let i=0;i<count;i++)if(actors[i].beginner){
      const view=await get(i),own=view.table.players.find(p=>p.color===actors[i].color);
      assert.equal(view.table.hand.length,10);assert.equal(own.resources.megacredits,42);
      assert.ok(Object.values(own.production).every(n=>n===(corporateEra?0:1)));
    }
    for(const generation of [2,3]){
      await advanceWhile(game=>game.generation<generation);
      assert.equal(room.table.game.generation,generation);
      assert.equal(room.table.game.firstColor,actors[(generation-1)%count].color);
      assert.equal(room.table.game.phase,drafting?'drafting':'research');
      const drafted=actors.map(()=>[]);let previous;
      if(drafting)for(const size of [4,3,2]){
        const views=await Promise.all(actors.map((_,i)=>get(i)));
        const packs=views.map(v=>names(v.table.decision.cards));
        assert.ok(packs.every(pack=>pack.length===size));privatePacks(views,packs);
        if(previous)for(let i=0;i<count;i++){
          const source=(i+(generation%2===0?-1:1)+count)%count;
          assert.deepEqual(packs[i],previous[source].slice(1),'remaining cards pass to the next seat in generation 2 and previous seat in generation 3');
        }
        for(let i=0;i<count;i++){
          drafted[i].push(packs[i][0]);await decide(i,{type:'card',cards:[packs[i][0]]});
          if(i<count-1){assert.equal(room.table.draftPickSaved,true);assert.equal(room.table.decision,null);assert.equal(room.table.promptId,null);}
        }
        previous=packs;
        if(size===2)for(let i=0;i<count;i++){
          const source=(i+(generation%2===0?-1:1)+count)%count;drafted[i].push(packs[source][1]);
        }
      }
      assert.equal(room.table.game.phase,'research');
      const research=await Promise.all(actors.map((_,i)=>get(i)));
      const offered=research.map(v=>names(v.table.decision.cards));
      assert.ok(offered.every(cards=>cards.length===4));privatePacks(research,offered);
      if(drafting)assert.deepEqual(offered,drafted,'three explicit picks plus the final passed card form the four purchase offers');
      for(let i=0;i<count;i++){
        await decide(i,{type:'card',cards:[offered[i][0]]});
        if(room.table.decision?.type==='payment')await decide(i,setupResponse(room.table.decision),room);
      }
      // Helion can require an explicit payment after the card choice; the purchase
      // is complete only after that legal follow-up, including deferred payments.
      for(let attempt=0;attempt<count;attempt++){
        const current=await Promise.all(actors.map((_,i)=>get(i)));
        const payer=current.findIndex(v=>v.table.decision?.type==='payment');
        if(payer<0)break;
        await decide(payer,setupResponse(current[payer].table.decision),current[payer]);
      }
      for(let i=0;i<count;i++){
        const current=await get(i),before=research[i].table.players.find(p=>p.color===actors[i].color),after=current.table.players.find(p=>p.color===actors[i].color);
        assert.deepEqual(names(current.table.hand),[...names(research[i].table.hand),offered[i][0]]);
        assert.equal(after.resources.megacredits,before.resources.megacredits-before.cardCost);
      }
      assert.equal(room.table.game.phase,'action');
    }
    const stored=JSON.parse((await db.prepare('SELECT document FROM rooms WHERE id = ?').bind(room.id).first()).document);
    assert.deepEqual(stored.journal,journal);
    const restored=await replayGame(stored.manifest,stored.journal);
    for(let i=0;i<count;i++){
      const current=await get(i);
      assert.deepEqual(current.table,JSON.parse(JSON.stringify({...projectGame(restored,current.table.seatId,room.revision),decisionSequence:counts[i]})));
    }
    t.diagnostic(`${journal.length} accepted decisions; two research phases${drafting?' and both draft directions':''}; all ${count} saved projections match fresh replay.`);
  });
}
assert.equal(caseNumber,80,'78 supported combinations plus two rejected six-seat base-only experienced configurations');
