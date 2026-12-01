import test from 'node:test';
import assert from 'node:assert/strict';
import {projectGame,replayGame} from '../dist/engine.mjs';
import {fixture} from './helpers.mjs';

test('award comparison labels the existing production estimate identically for all six seats without exposing scores',async()=>{
  const game=await replayGame(fixture({prelude:false,beginner:true}),[]),red=game.players[0];
  red.heat=3;red.energy=4;red.production.heat=2;
  red.steel=1;red.titanium=2;red.production.steel=4;red.production.titanium=3;
  game.players[1].heat=8;
  const waiting=game.players.map(p=>p.getWaitingFor()),before=JSON.stringify(game.serialize());
  const views=game.players.map(p=>projectGame(game,p.id,0));
  for(const view of views){
    assert.deepEqual(view.game.awards,views[0].game.awards);
    assert.deepEqual(view.game.milestones,views[0].game.milestones);
    assert.equal(view.players.filter(p=>p.score!==undefined).length,1);
    for(const award of view.game.awards){
      assert.equal(award.scoreBasis,['Thermalist','Miner'].includes(award.name)?'after-production':'current');
      assert.deepEqual(Object.keys(award).sort(),['color','name','playerName','scoreBasis','scores']);
      assert.ok(award.scores.every(s=>Object.keys(s).sort().join(',')==='color,score'));
    }
  }
  const score=name=>views[0].game.awards.find(a=>a.name===name).scores.find(s=>s.color==='red').score;
  assert.equal(score('Thermalist'),9,'3 heat + 4 energy + 2 heat production');
  assert.equal(score('Miner'),10,'1 steel + 2 titanium + 4 steel production + 3 titanium production');
  assert.equal(JSON.stringify(game.serialize()),before);
  game.players.forEach((p,i)=>assert.equal(p.getWaitingFor(),waiting[i]));
});

test('final-production and finished award labels follow actual engine counts without adding production twice',async()=>{
  const game=await replayGame(fixture({prelude:false,beginner:true}),[]),red=game.players[0];
  red.heat=3;red.energy=4;red.production.heat=2;
  red.steel=1;red.titanium=2;red.production.steel=4;red.production.titanium=3;
  Reflect.set(game,'oxygenLevel',14);Reflect.set(game,'temperature',8);
  game.board.spaces.filter(s=>s.spaceType==='ocean').slice(0,9).forEach(space=>{space.tile={tileType:1};});
  game.phase='production';
  const production=projectGame(game,red.id,0);
  for(const name of ['Thermalist','Miner']){
    const award=production.game.awards.find(a=>a.name===name);
    assert.equal(award.scoreBasis,'current');assert.equal(award.scores.find(s=>s.color==='red').score,3);
  }
  game.phase='end';const final=projectGame(game,red.id,0);
  assert.ok(final.game.awards.every(a=>a.scoreBasis==='final'));
  assert.ok(final.players.every(p=>p.score!==undefined));
  assert.deepEqual(final.game.awards.map(a=>a.scores),production.game.awards.map(a=>a.scores));
});

test('milestone condition flags are distinct from affordability and closed comparisons stay empty',async()=>{
  const game=await replayGame(fixture({prelude:false,beginner:true}),[]),red=game.players[0];
  red.setTerraformRating(35);red.megaCredits=0;
  let view=projectGame(game,red.id,0);
  assert.deepEqual(view.game.milestones.find(m=>m.name==='Terraformer').scores[0],{color:'red',score:35,claimable:true});
  assert.deepEqual(red.claimableMilestones(),[],'a met condition does not imply that the player can pay to claim');
  for(const milestone of game.milestones.slice(0,3))game.claimedMilestones.push({player:red,milestone});
  for(const award of game.awards.slice(0,3))game.fundedAwards.push({player:game.players[5],award});
  view=projectGame(game,red.id,0);
  assert.ok(view.game.milestones.every(m=>m.scores.length===0));
  assert.equal(view.game.milestones.filter(m=>m.color==='red').length,3);
  assert.ok(view.game.awards.filter(a=>a.color===undefined).every(a=>a.scores.length===0));
  assert.ok(view.game.awards.filter(a=>a.color==='purple').every(a=>a.scores.length===6));
});
