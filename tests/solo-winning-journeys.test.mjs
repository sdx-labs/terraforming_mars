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
