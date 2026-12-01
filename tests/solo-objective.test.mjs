import test from 'node:test';
import assert from 'node:assert/strict';
import {soloObjective} from '../src/client/solo-objective.ts';

const table=()=>({players:[{terraformRating:14}],game:{phase:'action',generation:1,lastSoloGeneration:14,oxygen:0,temperature:-30,oceans:0}});

test('solo progress separates terraform steps from TR and never treats victory points as the goal',()=>{
  const view=table(),before=structuredClone(view);
  view.players[0].score={total:200};
  let progress=soloObjective(view,false);
  assert.deepEqual(progress.rows.map(r=>[r.id,r.remaining]),[['oxygen',14],['temperature',19],['oceans',9]]);
  assert.equal(progress.laterGenerations,13);assert.equal(progress.summary,'Terraform · 3 tracks left');
  progress=soloObjective(view,true);
  assert.equal(progress.rows.length,1);assert.equal(progress.rows[0].value,'14 / 63 TR');
  assert.equal(progress.rows[0].remaining,49);assert.equal(progress.met,false);
  delete view.players[0].score;assert.deepEqual(view,before,'deriving progress does not change the projected table');
  Object.assign(view.game,{oxygen:13,temperature:6,oceans:9,generation:13});
  progress=soloObjective(view,false);
  assert.deepEqual(progress.rows.map(r=>r.remaining),[1,1,0]);assert.equal(progress.laterGenerations,1);
  Object.assign(view.game,{oxygen:14,temperature:8});
  progress=soloObjective(view,false);assert.equal(progress.met,true);assert.equal(progress.result,null);
  assert.match(progress.summary,/Goal currently met/);assert.doesNotMatch(progress.summary,/achieved|wins/);
  view.players[0].terraformRating=70;
  assert.equal(soloObjective(view,true).rows[0].remaining,0,'TR above 63 never becomes a negative shortfall');
});

test('solo deadline stages distinguish the last action phase, final production and the reported result',()=>{
  for(const deadline of [12,14]){
    const view=table();Object.assign(view.game,{lastSoloGeneration:deadline,generation:deadline});
    view.players[0].terraformRating=62;
    let progress=soloObjective(view,true);
    assert.equal(progress.stage,'playing');assert.equal(progress.summary,'Final generation · 1 TR left');
    view.game.phase='production';progress=soloObjective(view,true);
    assert.equal(progress.stage,'final-greenery');assert.equal(progress.result,null);
    view.game.generation=deadline-1;assert.equal(soloObjective(view,true).stage,'playing');
    view.game.phase='end';view.game.soloWin=false;view.players[0].terraformRating=70;
    assert.equal(soloObjective(view,true).result,'Solo objective not reached','threshold arithmetic never overrides a reported outcome');
    view.game.soloWin=true;view.players[0].terraformRating=62;
    assert.equal(soloObjective(view,true).result,'Solo objective achieved');
    delete view.game.soloWin;assert.equal(soloObjective(view,true).result,'Solo result pending');
  }
});

test('multiplayer and absent-seat views do not receive a solo goal or result',()=>{
  const view=table();view.players=[];assert.equal(soloObjective(view,false),null);
  view.players=Array.from({length:6},()=>({terraformRating:70}));
  view.game.phase='end';view.game.soloWin=true;
  assert.equal(soloObjective(view,true),null);
});
