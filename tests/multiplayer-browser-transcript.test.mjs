import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {projectGame,replayGame} from '../dist/engine.mjs';

test('complete six-seat browser transcript preserves seat identity, tile-based scores and every final projection',async()=>{
  const {manifest,steps}=JSON.parse(await readFile(new URL('./fixtures/multiplayer/complete-six.json',import.meta.url),'utf8'));
  const game=await replayGame(manifest,[]),journal=[],counts=manifest.seats.map(()=>0),generations=new Set();
  let finalGreenery=0;
  for(const step of steps){
    // First-player rotation changes game.players order; identity always follows the original seat ID.
    const seat=manifest.seats[step.actor],player=game.getPlayerById(seat.id);
    assert.ok(player.getWaitingFor());assert.notEqual(player.getWaitingFor().optional,true);
    generations.add(game.generation);counts[step.actor]++;
    const before=game.phase==='production'?{oxygen:game.getOxygenLevel(),tr:player.terraformRating,greenery:player.getVictoryPoints().greenery}:null;
    player.process(structuredClone(step.input));await Promise.resolve();
    journal.push({seatId:seat.id,input:step.input});
    if(before){
      finalGreenery++;
      assert.equal(game.getOxygenLevel(),before.oxygen);assert.equal(player.terraformRating,before.tr);
      assert.equal(player.getVictoryPoints().greenery,before.greenery+1);
    }
  }
  assert.equal(steps.length,120);assert.deepEqual(counts,[22,18,17,22,20,21]);
  assert.deepEqual([...generations],[1,2,3,4]);assert.equal(finalGreenery,2);assert.equal(game.phase,'end');
  assert.deepEqual([game.getOxygenLevel(),game.getTemperature(),game.board.getOceanSpaces().length],[14,8,9]);
  const expectedTR=[28,27,25,28,25,29],expectedGreenery=[2,1,1,3,4,3],expectedTotals=[30,28,26,31,29,32];
  assert.equal(expectedTR.reduce((sum,n)=>sum+n,0),6*20+14+19+9);
  const restored=await replayGame(structuredClone(manifest),structuredClone(journal));
  for(const[index,seat]of manifest.seats.entries()){
    const table=projectGame(game,seat.id,steps.length),own=table.players.find(p=>p.color===seat.color);
    const greenery=table.game.spaces.filter(space=>space.tileType===0&&space.color===seat.color).length;
    assert.equal(greenery,expectedGreenery[index]);
    assert.deepEqual([own.score.terraformRating,own.score.greenery,own.score.victoryPoints,own.score.city,own.score.milestones,own.score.awards,own.score.total],
      [expectedTR[index],greenery,0,0,0,0,expectedTotals[index]]);
    assert.deepEqual(projectGame(restored,seat.id,steps.length),table);
  }
  // No cards/cities/milestones/awards score in this fixture: TR + owned greeneries determines the winner.
  assert.equal(Math.max(...expectedTotals),32);assert.equal(expectedTotals.indexOf(32),5);
});
