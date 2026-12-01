import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {projectGame,replayGame} from '../dist/engine.mjs';
import {fixture} from './helpers.mjs';

await build({entryPoints:['src/client/board-space.ts'],outfile:'dist/test-board-space.mjs',bundle:true,format:'esm',platform:'node'});
const {adjacentPublicSpaces,describeSpace,spaceBonuses,spaceName,spaceTopic}=await import('../dist/test-board-space.mjs');

test('public board descriptions retain repeated bonuses, ownership, named spaces and occupied-tile facts',()=>{
  const space={id:'sample',a9:'E5',spaceType:'land',bonus:[2,2,0],color:'purple'};
  const before=structuredClone(space),players=[{color:'purple',name:'Sixth player'}];
  assert.deepEqual(spaceBonuses(space),[{name:'Plant',mark:'Pl',count:2},{name:'Titanium',mark:'Ti',count:1}]);
  assert.equal(describeSpace(space,players,true),'E5 · land space · owned by Sixth player · 2 Plant, 1 Titanium · legal placement');
  assert.doesNotMatch(describeSpace(space,players),/legal placement/);
  assert.equal(describeSpace({...space,tileType:0},players),'E5 · Greenery · owned by Sixth player');
  assert.doesNotMatch(describeSpace({...space,tileType:1}),/Plant|Titanium/,'covered bonuses are not presented as available');
  const topics=['greenery','oceans','cities','cities',...Array(10).fill('special-tiles')];
  topics.forEach((topic,tileType)=>assert.equal(spaceTopic({...space,tileType}),topic));
  assert.match(describeSpace({...space,highlight:'noctis'}),/reserved for Noctis City/);
  assert.match(describeSpace({...space,highlight:'volcanic'}),/volcanic area/);
  assert.equal(spaceName({id:'c01'}),'Ganymede colony');assert.equal(spaceName({id:'c02'}),'Phobos Space Haven');
  assert.equal(spaceName({id:'future-space'}),'future-space');assert.match(describeSpace({...space,tileType:99}),/Special tile/);
  assert.deepEqual(space,before,'descriptions never change public board data');
});

test('public Tharsis adjacency agrees with the engine for every surface and colony space without predicting payment',async()=>{
  const game=await replayGame(fixture({prelude:false,beginner:true}),[]);
  game.board.spaces.filter(s=>s.spaceType==='ocean').slice(0,9).forEach(s=>{s.tile={tileType:1};});
  const spaces=projectGame(game,game.players[0].id,0).game.spaces,before=JSON.stringify(spaces);
  assert.equal(spaces.length,63);
  for(const space of spaces){
    const actual=adjacentPublicSpaces(space,spaces);
    const expected=game.board.getAdjacentSpaces(game.board.getSpaceOrThrow(space.id));
    assert.deepEqual(actual.map(s=>s.id).sort(),expected.map(s=>s.id).sort(),space.a9??space.id);
    assert.deepEqual(actual.filter(s=>s.tileType===1).map(s=>s.id).sort(),expected.filter(s=>s.tile?.tileType===1).map(s=>s.id).sort());
  }
  assert.deepEqual(adjacentPublicSpaces(spaces.find(s=>s.id==='c01'),spaces),[]);
  assert.deepEqual(adjacentPublicSpaces(spaces.find(s=>s.id==='c02'),spaces),[]);
  assert.equal(adjacentPublicSpaces({id:'unknown',spaceType:'land',bonus:[]},spaces),null);
  assert.equal(adjacentPublicSpaces({id:'invalid',a9:'I2',spaceType:'land',bonus:[]},spaces),null);
  assert.equal(JSON.stringify(spaces),before);
});
