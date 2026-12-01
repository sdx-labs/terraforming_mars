import test from 'node:test';
import assert from 'node:assert/strict';
import {mapLocation,nextMapSpace} from '../src/client/board-navigation.ts';

const lengths=[5,6,7,8,9,8,7,6,5];
const surface=['A','B','C','D','E','F','G','H','J'].flatMap((row,i)=>Array.from({length:lengths[i]},(_,j)=>({id:`${row}${j+1}`,a9:`${row}${j+1}`})));
const spaces=[...surface,{id:'c01'},{id:'c02'}];
const from=(id,key,options=spaces)=>nextMapSpace(options,spaces.find(s=>s.id===id),key);

test('Tharsis navigation follows public geometry in every direction and stops at edges',()=>{
  assert.equal(from('E5','ArrowLeft'),'E4');assert.equal(from('E5','ArrowRight'),'E6');
  assert.equal(from('E5','ArrowUp'),'D4');assert.equal(from('E5','ArrowDown'),'F4');
  assert.equal(from('A1','ArrowUp'),'A1');assert.equal(from('E1','ArrowLeft'),'E1');
  assert.equal(from('E9','ArrowRight'),'E9');assert.equal(from('c02','ArrowDown'),'c02');
  assert.equal(from('E5','Home',[...spaces].reverse()),'A1');assert.equal(from('A1','End',[...spaces].reverse()),'c02');
  assert.equal(mapLocation({id:'unknown'}),null);assert.equal(mapLocation({id:'bad',a9:'I2'}),null);
  assert.equal(mapLocation({id:'bad',a9:'A6'}),null);assert.equal(mapLocation({id:'bad',a9:'A0'}),null);
  assert.equal(from('E5','Enter'),undefined);assert.equal(from('E5','Home',[]),undefined);
});

test('sparse legal-target navigation stays in the offered set and all public spaces remain reachable',()=>{
  const legal=spaces.filter(s=>['A1','A5','E5','J3','c01'].includes(s.id));
  assert.equal(from('A1','ArrowRight',legal),'A5');assert.equal(from('A1','ArrowDown',legal),'E5');
  assert.equal(from('E5','ArrowDown',legal),'J3');assert.equal(from('J3','ArrowUp',legal),'E5');
  assert.equal(from('E5','ArrowLeft',legal),'E5','no sideways wrap when no target is in that direction');
  assert.equal(from('A3','ArrowRight',legal),'A5','an inspected non-target can navigate back to legal choices');
  const reached=new Set(['A1']),queue=['A1'];
  while(queue.length){const id=queue.shift();for(const key of ['ArrowUp','ArrowRight','ArrowDown','ArrowLeft']){const next=from(id,key);if(!reached.has(next)){reached.add(next);queue.push(next);}}}
  assert.equal(reached.size,63,'all 61 surface spaces and both colonies are keyboard reachable');
  for(const space of legal)for(const key of ['ArrowUp','ArrowRight','ArrowDown','ArrowLeft','Home','End'])assert.ok(legal.some(s=>s.id===from(space.id,key,legal)));
});
