import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {projectGame,replayGame} from '../dist/engine.mjs';

for(const preset of ['base','prelude'])test(`solo ${preset}: full legal 63 TR win includes final greenery and identical fresh replay`,async()=>{
  const {manifest,inputs}=JSON.parse(await readFile(new URL(`./fixtures/solo-winners/${preset}.json`,import.meta.url),'utf8'));
  const game=await replayGame(manifest,[]),player=game.players[0],journal=[];
  assert.equal(game.generation,1);assert.equal(game.phase,'research');
  const generations=new Set();let finalPlacements=0;
  for(const input of inputs){
    generations.add(game.generation);
    const final=game.phase==='production';
    const before={oxygen:game.getOxygenLevel(),tr:player.terraformRating,plants:player.plants,greenery:player.getVictoryPoints().greenery};
    if(final){
      finalPlacements++;
      assert.equal(game.generation,preset==='base'?14:12);
      assert.equal(before.tr,63);assert.equal(before.oxygen,3);
      assert.equal(input.response.type,'space');
      assert.equal(game.board.getSpaceOrThrow(input.response.spaceId).bonus.length,0);
    }
    player.process(structuredClone(input));await Promise.resolve();
    journal.push({seatId:player.id,input});
    if(final){
      assert.equal(game.getOxygenLevel(),before.oxygen);
      assert.equal(player.terraformRating,before.tr);
      assert.equal(player.plants,before.plants-8);
      assert.equal(player.getVictoryPoints().greenery,before.greenery+1);
    }
  }
  assert.deepEqual([...generations],Array.from({length:preset==='base'?14:12},(_,i)=>i+1));
  assert.equal(finalPlacements,1);assert.equal(game.phase,'end');assert.equal(game.isSoloModeWin(),true);
  const score=player.getVictoryPoints();
  // The recorded games have 63 TR, four owned greeneries, Bribed Committee's -2 VP,
  // and no city, milestone or award points: 63 + 4 - 2 = 65.
  assert.deepEqual([score.terraformRating,score.greenery,score.victoryPoints,score.city,score.milestones,score.awards,score.total],[63,4,-2,0,0,0,65]);
  const restored=await replayGame(structuredClone(manifest),structuredClone(journal));
  assert.deepEqual(projectGame(restored,player.id,inputs.length),projectGame(game,player.id,inputs.length));
});

for(const preset of ['base','prelude'])test(`solo ${preset}: full terraforming win below 63 TR stays pending until the deadline resolves`,async()=>{
  const {manifest,inputs}=JSON.parse(await readFile(new URL(`./fixtures/solo-winners/terraform-${preset}.json`,import.meta.url),'utf8'));
  assert.equal(manifest.settings.soloTR,false);
  const game=await replayGame(manifest,[]),player=game.players[0],journal=[];
  const generations=new Set();let finalPlacements=0,pendingGoal=false;
  const expected=preset==='base'?[56,14,0,0,0,0,70]:[58,15,-1,0,0,0,72];
  for(const input of inputs){
    generations.add(game.generation);
    if(game.getOxygenLevel()===14&&game.getTemperature()===8&&game.board.getOceanSpaces().length===9&&game.phase==='action'){
      pendingGoal=true;
      assert.equal(game.generation,preset==='base'?14:12);
      assert.equal(projectGame(game,player.id,journal.length).game.soloWin,undefined);
    }
    const final=game.phase==='production';
    const before={tr:player.terraformRating,plants:player.plants,steel:player.steel,greenery:player.getVictoryPoints().greenery};
    if(final){
      finalPlacements++;
      assert.equal(input.response.type,'space');
      assert.deepEqual(game.board.getSpaceOrThrow(input.response.spaceId).bonus,[1]); // One printed steel bonus.
    }
    player.process(structuredClone(input));await Promise.resolve();
    journal.push({seatId:player.id,input});
    if(final){
      assert.equal(game.getOxygenLevel(),14);assert.equal(player.terraformRating,before.tr);
      assert.equal(player.plants,before.plants-player.plantsNeededForGreenery);
      assert.equal(player.steel,before.steel+1,'normal printed bonuses still apply in final greenery');
      assert.equal(player.getVictoryPoints().greenery,before.greenery+1);
    }
  }
  assert.deepEqual([...generations],Array.from({length:preset==='base'?14:12},(_,i)=>i+1));
  assert.equal(pendingGoal,true);assert.equal(finalPlacements,preset==='base'?0:1);
  assert.equal(player.plantsNeededForGreenery,preset==='base'?7:8);
  assert.equal(player.plants,preset==='base'?6:0);
  assert.equal(game.phase,'end');assert.equal(game.isSoloModeWin(),true);assert.ok(player.terraformRating<63);
  assert.deepEqual([game.getOxygenLevel(),game.getTemperature(),game.board.getOceanSpaces().length],[14,8,9]);
  const score=player.getVictoryPoints();
  // Base: 14 starting TR + 42 parameter steps + 14 greeneries = 70.
  // Prelude adds Bribed Committee's 2 TR and a fifteenth greenery;
  // Flooding (-1), Bribed Committee (-2), Lake Marineris (+2) give -1 card VP: 72 total.
  assert.deepEqual([score.terraformRating,score.greenery,score.victoryPoints,score.city,score.milestones,score.awards,score.total],expected);
  const restored=await replayGame(structuredClone(manifest),structuredClone(journal));
  assert.deepEqual(projectGame(restored,player.id,inputs.length),projectGame(game,player.id,inputs.length));
});
