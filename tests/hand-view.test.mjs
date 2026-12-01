import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundled=await build({entryPoints:['src/client/hand-view.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const {browseHand,DEFAULT_HAND_VIEW,handFilterLabels}=await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`);

const catalog={
 Z:{name:'Z',type:'active',tags:['science','science'],hasAction:true,cost:15,description:'Draw a card with this action.'},
 A:{name:'A',type:'automated',tags:['building'],hasAction:false,cost:30,description:'Gain money.'},
 B:{name:'B',type:'event',tags:['space'],hasAction:false,cost:10,description:'Raise temperature.'},
 C:{name:'C',type:'active',tags:['science'],hasAction:false,cost:15,description:'Ongoing discount.'},
};
const entries=[{card:{name:'Z'},offered:true,response:{index:5}},{card:{name:'A',calculatedCost:0},offered:false},{card:{name:'B',calculatedCost:15},offered:true},{card:{name:'C'},offered:true},{card:{name:'Unknown'},offered:false}];
const names=items=>items.map(item=>item.card.name);

test('hand sorting uses displayed costs, stable ties and unknown-last without mutating source entries or responses',()=>{
 const before=structuredClone(entries);
 assert.deepEqual(names(browseHand(entries,catalog,{...DEFAULT_HAND_VIEW,sort:'cost-up'})),['A','Z','B','C','Unknown']);
 assert.deepEqual(names(browseHand(entries,catalog,{...DEFAULT_HAND_VIEW,sort:'cost-down'})),['Z','B','C','A','Unknown']);
 assert.deepEqual(names(browseHand(entries,catalog,{...DEFAULT_HAND_VIEW,sort:'name'})),['A','B','C','Unknown','Z']);
 assert.deepEqual(entries,before);
 const result=browseHand(entries,catalog,{...DEFAULT_HAND_VIEW,sort:'name'});
 assert.equal(result.at(-1),entries[0]);assert.equal(result.at(-1).response,entries[0].response);
 assert.deepEqual(names(browseHand(entries,catalog,DEFAULT_HAND_VIEW)),names(entries));
});

test('hand filters combine exact type/tag/action facts with actual offers rather than inferring affordability',()=>{
 const view={...DEFAULT_HAND_VIEW,tag:'science',type:'active',hasAction:true,offeredOnly:true};
 assert.deepEqual(names(browseHand(entries,catalog,view)),['Z']);
 assert.deepEqual(names(browseHand(entries.map(e=>({...e,offered:false})),catalog,view)),[]);
 assert.deepEqual(names(browseHand(entries,catalog,{...DEFAULT_HAND_VIEW,offeredOnly:true})),['Z','B','C'],'zero cost does not make an unoffered card legal');
 assert.deepEqual(names(browseHand(entries,catalog,{...DEFAULT_HAND_VIEW,hasAction:true})),['Z'],'an active card with only an effect is not a reusable action');
 assert.deepEqual(names(browseHand(entries,catalog,{...DEFAULT_HAND_VIEW,query:'credits'})),['A']);
 assert.deepEqual(names(browseHand(entries,catalog,{...DEFAULT_HAND_VIEW,query:'draw science'})),['Z']);
 assert.deepEqual(handFilterLabels(view),['science tag','active cards','Offered to play','Has a reusable action']);
});
