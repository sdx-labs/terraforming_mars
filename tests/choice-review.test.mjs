import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundled=await build({entryPoints:['src/client/choice-review.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const {cardChoiceReviews}=await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`);

const cards=(title,min,max)=>({type:'card',title,min,max});
const table={color:'purple',players:[{color:'red',cardCost:9},{color:'purple',cardCost:4,resources:{megacredits:1,heat:20}}]};

test('card review follows only the selected original branch and never turns a draft or blue action into a purchase',()=>{
 const prompt={type:'and',options:[{type:'or',options:[cards('Buy expensive cards',0,10),cards({message:'Select up to ${0} card(s) to buy',data:[{type:1,value:2}]},0,2)]},cards('Choose a project to draft',1,1),{...cards('Use action',1,1),selectBlueCardAction:true}]};
 const value={type:'and',responses:[{type:'or',index:1,response:{type:'card',cards:['B','A']}},{type:'card',cards:['Draft']},{type:'card',cards:['Tardigrades']}]};
 const before=structuredClone({prompt,value,table});const result=cardChoiceReviews(prompt,value,table,{});
 assert.deepEqual(result.map(group=>({path:group.path,count:group.count,min:group.min,max:group.max,price:group.unitCost})),[{path:[0,1],count:2,min:0,max:2,price:4},{path:[1],count:1,min:1,max:1,price:undefined}]);
 assert.equal(result[0].title,'Select up to 2 card(s) to buy');assert.equal(result[0].setup,undefined,'research does not derive an M€-only balance from public stock');
 assert.deepEqual({prompt,value,table},before);assert.deepEqual(cardChoiceReviews(null,null,table,{}),[]);
 assert.deepEqual(cardChoiceReviews(prompt,{type:'card',cards:['stale']},table,{}),[]);
});

test('starting review uses the chosen corporation including zero card price and never spends later Prelude benefits',()=>{
 const prompt={type:'initialCards',options:[cards('Select corporation',1,1),cards('Select 2 Prelude cards',2,2),cards('Select initial cards to buy',0,10)]};
 const value={type:'initialCards',responses:[{type:'card',cards:['Corp']},{type:'card',cards:['Donation','Business Empire']},{type:'card',cards:['A','B','C','D','E','F','G','H']}]};
 const catalog={Corp:{name:'Corp',startingMegaCredits:23},Free:{name:'Free',startingMegaCredits:0,cardCost:0},Donation:{startingMegaCredits:21}};
 let reviews=cardChoiceReviews(prompt,value,table,catalog);
 assert.deepEqual(reviews.map(group=>[group.label,group.count]),[['Corporation',1],['Preludes',2],['Projects',8]]);
 assert.equal(reviews[2].unitCost,3);assert.equal(reviews[2].setup.funds,23);assert.equal(reviews[2].setup.funds-reviews[2].unitCost*reviews[2].count,-1);
 value.responses[0].cards=['Free'];reviews=cardChoiceReviews(prompt,value,table,catalog);assert.equal(reviews[2].unitCost,0);assert.equal(reviews[2].setup.funds,0);
 value.responses[0].cards=[];reviews=cardChoiceReviews(prompt,value,table,catalog);assert.equal(reviews[0].count,0);assert.equal(reviews[2].setup.funds,undefined);
 const noPrelude={type:'initialCards',options:[prompt.options[0],prompt.options[2]]};const baseValue={type:'initialCards',responses:[{type:'card',cards:['Corp']},value.responses[2]]};
 assert.equal(cardChoiceReviews(noPrelude,baseValue,table,catalog)[1].setup.prelude,false);
});
