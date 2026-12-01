import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

await build({stdin:{contents:"export * from './src/engine/history';export * from './src/client/activity-logic';",resolveDir:process.cwd()},outfile:'dist/test-activity.mjs',bundle:true,format:'esm',platform:'node'});
const {projectHistory,activityParts,activityEntries,matchesActivity,EMPTY_ACTIVITY_FILTERS}=await import('../dist/test-activity.mjs');
const context={players:[{color:'red',name:'Ada'},{color:'green',name:'Bo'}],spaces:[{id:'42',a9:'F4'}]};
const generation=value=>({message:'Generation ${0}',data:[{type:1,value:String(value)}],type:1,timestamp:12345});

test('activity metadata numbers only authorized events and never reveals private event gaps or replay times',()=>{
  const logs=[generation(1),{message:'Hidden ${0}',data:[{type:3,value:'Secret card'}],playerId:'other',timestamp:98765},
    {message:'${0} drew ${1}',data:[{type:2,value:'red'},{type:14,value:['Fish','Mining Area']}],playerId:'viewer'},
    {...generation(99),playerId:'other'},generation(2),{message:'Public event',data:[]}];
  const before=structuredClone(logs),history=projectHistory(logs,'viewer');
  assert.deepEqual(history.map(e=>e.sequence),[1,2,3,4]);
  assert.deepEqual(history.map(e=>e.generation),[1,1,2,2]);
  assert.deepEqual(history.map(e=>e.visibility),['public','private','public','public']);
  assert.deepEqual(history,projectHistory(logs.filter(l=>l.playerId!=='other'),'viewer'));
  for(const entry of history)assert.deepEqual(Object.keys(entry).sort(),['data','generation','message','sequence','type','visibility']);
  assert.doesNotMatch(JSON.stringify(history),/Secret card|timestamp|playerId/);assert.deepEqual(logs,before);
  const withoutOwn=projectHistory(logs,'third');assert.ok(withoutOwn.every(e=>e.visibility==='public'));
  assert.doesNotMatch(JSON.stringify(withoutOwn),/Fish|Mining Area/);
});

test('unknown generation markers remain unassigned and private markers do not change public chronology',()=>{
  const history=projectHistory([{message:'Before the marker',data:[]},generation(1),{...generation(8),playerId:'viewer'},
    {message:'Unknown generation',type:1,data:[]},{message:'Later event',data:[]}],'viewer');
  assert.deepEqual(history.map(e=>e.generation),[null,1,1,null,null]);
  const entries=activityEntries(history,context);
  assert.equal(entries.length,4,'only the explicit public generation heading becomes a group label');
  assert.ok(entries.some(e=>e.visibility==='private'&&e.message==='Generation ${0}'));
});

test('typed activity links, text and filters never infer player roles or card identity from raw strings',()=>{
  const entry={message:'${0} paid 2:r:mc: to ${1}; revealed ${2} at ${3}. ${4}',data:[
    {type:1,value:'red'},{type:2,value:'green'},{type:14,value:['Fish','Mining Area']},{type:13,value:'42'}],
    sequence:7,generation:2,visibility:'private'};
  const parts=activityParts(entry,context);
  assert.equal(parts.map(p=>p.text).join(''),'red paid 2 M€ to Bo; revealed Fish, Mining Area at F4. [unavailable detail]');
  assert.deepEqual(parts.filter(p=>p.player).map(p=>p.player),['green']);
  assert.deepEqual(parts.filter(p=>p.card).map(p=>p.card),['Fish','Mining Area']);
  const enriched={...entry,parts};
  assert.equal(matchesActivity(enriched,{...EMPTY_ACTIVITY_FILTERS,player:'red'}),false);
  assert.equal(matchesActivity(enriched,{...EMPTY_ACTIVITY_FILTERS,player:'green',scope:'private',generation:'2',query:'MINING AREA'}),true);
  assert.equal(matchesActivity(enriched,{...EMPTY_ACTIVITY_FILTERS,scope:'public'}),false);
  const old=activityEntries([{message:'Legacy recorded event',data:[]}],context)[0];
  assert.equal(old.generation,undefined);assert.equal(old.visibility,undefined);assert.equal(old.sequence,1);
  assert.ok(matchesActivity(old,EMPTY_ACTIVITY_FILTERS));assert.equal(matchesActivity(old,{...EMPTY_ACTIVITY_FILTERS,scope:'public'}),false);
});
