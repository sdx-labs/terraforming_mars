import test from 'node:test';
import assert from 'node:assert/strict';
import {initialResponse, responseErrors, responseIssues, emptyPayment, emptyUnits, paymentFields, paymentTotal, messageText, PAYMENT_KEYS} from '../src/client/prompt-logic.ts';

const table = {color: 'purple', players: [{color: 'purple', name: 'Sixth player', resources: {megacredits: 30, steel: 5, titanium: 5, heat: 10}, steelValue: 3, titaniumValue: 4}]};
const catalog = {Building: {tags: ['building']}, Space: {tags: ['space']}, Plant: {tags: ['plant']}, Generic: {tags: []}};
const prompt = {type: 'projectCard', cards: [{name: 'Building', calculatedCost: 9}, {name: 'Space', calculatedCost: 8}, {name: 'Plant', calculatedCost: 6}, {name: 'Generic', calculatedCost: 5}], microbes: 3, paymentOptions: {heat: true}};

test('project payments include the exact complete key set and actual material values', () => {
  const initial = initialResponse(prompt, table, catalog);
  assert.deepEqual(Object.keys(initial.payment).sort(), [...PAYMENT_KEYS].sort());
  const steel = {type: 'projectCard', card: 'Building', payment: {...emptyPayment(), steel: 3}};
  assert.equal(paymentTotal(prompt, steel, table, catalog), 9);
  assert.deepEqual(responseErrors(prompt, steel, table, catalog), []);
  const titanium = {type: 'projectCard', card: 'Space', payment: {...emptyPayment(), titanium: 2}};
  assert.equal(paymentTotal(prompt, titanium, table, catalog), 8);
  assert.deepEqual(responseErrors(prompt, titanium, table, catalog), []);
});

test('project tags, corporation heat, card microbes, and reserves bound payment choices', () => {
  const wrongMetal = {type: 'projectCard', card: 'Generic', payment: {...emptyPayment(), steel: 3}};
  assert.ok(responseErrors(prompt, wrongMetal, table, catalog).some(e => e.includes('cannot pay')));
  const microbe = {type: 'projectCard', card: 'Plant', payment: {...emptyPayment(), microbes: 3}};
  assert.deepEqual(responseErrors(prompt, microbe, table, catalog), []);
  const heat = {type: 'projectCard', card: 'Generic', payment: {...emptyPayment(), heat: 5}};
  assert.deepEqual(responseErrors(prompt, heat, table, catalog), []);
  const reservePrompt = {...prompt, cards: [{name: 'Building', calculatedCost: 9, reserveUnits: {steel: 3}}]};
  assert.equal(paymentFields(reservePrompt, reservePrompt.cards[0], table, catalog).find(f => f.key === 'steel').available, 2);
  assert.ok(responseErrors(reservePrompt, {type: 'projectCard', card: 'Building', payment: {...emptyPayment(), steel: 3}}, table, catalog).length > 0);
});

test('standard projects do not inherit regular-card metal payment tags', () => {
  const standard = {...prompt, cards: [{name: 'Building', calculatedCost: 9, standardProjectCanPayWith: {}}]};
  assert.ok(!paymentFields(standard, standard.cards[0], table, catalog).some(f => f.key === 'steel'));
  const allowed = {...standard.cards[0], standardProjectCanPayWith: {steel: true}};
  assert.ok(paymentFields(standard, allowed, table, catalog).some(f => f.key === 'steel'));
});

test('initial cards and nested options require explicit valid choices and check corporation funds', () => {
  const cards = (names, min, max) => ({type: 'card', min, max, cards: names.map(name => ({name}))});
  const setup = {type: 'initialCards', options: [cards(['Corp'], 1, 1), cards(['A', 'B', 'C'], 2, 2), cards(['Project1', 'Project2'], 0, 2)]};
  const initial = initialResponse(setup);
  assert.ok(responseErrors(setup, initial).length > 0);
  const selected = {type: 'initialCards', responses: [{type: 'card', cards: ['Corp']}, {type: 'card', cards: ['A', 'B']}, {type: 'card', cards: ['Project1', 'Project2']}]};
  assert.ok(responseErrors(setup, selected, table, {Corp: {startingMegaCredits: 5}}).some(e => e.includes('cannot afford')));
  assert.deepEqual(responseErrors(setup, selected, table, {Corp: {startingMegaCredits: 6}}), []);
  const or = {type: 'or', options: [setup, {type: 'option'}]};
  assert.deepEqual(responseErrors(or, {type: 'or', index: 1, response: {type: 'option'}}), []);
});

test('disabled cards and invalid numeric, space, player and resource choices are rejected', () => {
  assert.ok(responseErrors({type: 'card', min: 1, max: 1, cards: [{name: 'A', isDisabled: true}]}, {type: 'card', cards: ['A']}).length);
  assert.ok(responseErrors({type: 'amount', min: 0, max: 3}, {type: 'amount', amount: 1.5}).length);
  assert.ok(responseErrors({type: 'space', spaces: ['04']}, {type: 'space', spaceId: '03'}).length);
  assert.ok(responseErrors({type: 'player', players: ['purple']}, {type: 'player', player: 'red'}).length);
  assert.ok(responseErrors({type: 'resource', include: ['heat']}, {type: 'resource', resource: 'steel'}).length);
});

test('production loss allows negative money production only down to minus five', () => {
  const p = {type: 'productionToLose', payProduction: {cost: 2, units: {megacredits: -3, steel: 0, titanium: 0, plants: 0, energy: 0, heat: 0}}};
  const response = initialResponse(p);
  response.units.megacredits = 2;
  assert.deepEqual(responseErrors(p, response), []);
  assert.ok(responseErrors({...p, payProduction: {...p.payProduction, units: {...p.payProduction.units, megacredits: -4}}}, response).length);
});

test('structured messages substitute player names without rendering markup', () => {
  assert.equal(messageText({message: 'Pass the rest to ${0}', data: [{type: 2, value: 'purple'}]}, table), 'Pass the rest to Sixth player');
  assert.equal(messageText('<script>literal</script>'), '<script>literal</script>');
});

test('validation issues keep original nested paths and route starting-card affordability to its project choices',()=>{
  const cards=(names,min,max)=>({type:'card',min,max,cards:names.map(name=>({name}))});
  const setup={type:'initialCards',options:[cards(['Corp'],1,1),cards(['Prelude A','Prelude B'],2,2),cards(['Project A','Project B'],0,2)]};
  const nested={type:'and',options:[{type:'space',spaces:['04']},{type:'or',options:[{type:'option'},setup]}]};
  const selected={type:'and',responses:[{type:'space',spaceId:''},{type:'or',index:1,response:{type:'initialCards',responses:[{type:'card',cards:['Corp']},{type:'card',cards:['Prelude A','Prelude B']},{type:'card',cards:['Project A','Project B']}]}}]};
  const before=structuredClone({nested,selected});
  assert.deepEqual(responseIssues(nested,selected,table,{Corp:{startingMegaCredits:5}}),[
    {path:[0],field:'spaceId',message:'Select a highlighted space.'},
    {path:[1,1,2],field:'cards',message:'Your corporation cannot afford all of these starting projects.'},
  ]);
  assert.deepEqual({nested,selected},before,'validation cannot reorder or edit a choice');
  const repeated={type:'and',options:[cards(['A'],1,1),cards(['B'],1,1)]};
  assert.deepEqual(responseErrors(repeated,initialResponse(repeated)),['Select 1 card.','Select 1 card.'],'separate choices retain their own error');
});

test('field issues distinguish invalid amounts from aggregate costs and retain the existing advisory validity rules',()=>{
  const payment={type:'payment',amount:5,paymentOptions:{steel:true}};
  const tooMuch={type:'payment',payment:{...emptyPayment(),steel:6,megacredits:0}};
  assert.deepEqual(responseIssues(payment,tooMuch,table).map(i=>i.field),['payment.steel']);
  assert.deepEqual(responseIssues(payment,{type:'payment',payment:emptyPayment()},table).map(i=>i.field),['payment']);
  const fractional={...tooMuch,payment:{...emptyPayment(),steel:1.5,megacredits:5.5}};
  assert.deepEqual(responseIssues(payment,fractional,table).map(i=>i.field),['payment.megacredits','payment.steel']);
  assert.deepEqual(responseErrors(payment,fractional,table),['Payment must use whole, nonnegative amounts.']);
  const production={type:'productionToLose',payProduction:{cost:2,units:{...emptyUnits(),megacredits:-4}}};
  assert.deepEqual(responseIssues(production,{type:'productionToLose',units:{...emptyUnits(),megacredits:2}}).map(i=>i.field),['units.megacredits']);
  assert.deepEqual(responseIssues({type:'resources',count:3},{type:'resources',units:emptyUnits()}).map(i=>i.field),['units']);
  for(const [p,value,field] of [
    [{type:'amount',min:1,max:3},{type:'amount',amount:4},'amount'],
    [{type:'resource',include:['heat']},{type:'resource',resource:''},'resource'],
    [{type:'player',players:['red']},{type:'player',player:''},'player'],
    [{type:'projectCard',cards:[]},{type:'projectCard',card:'',payment:emptyPayment()},'card'],
    [{type:'or',options:[{type:'option'}]},{type:'or',index:5},'option'],
  ])assert.equal(responseIssues(p,value)[0].field,field);
  assert.deepEqual(responseIssues({type:'option'},{type:'option'}),[]);
  assert.equal(responseIssues({type:'and',options:[{type:'option'}]},{type:'and',responses:[]})[0].field,'group');
  assert.equal(responseIssues({type:'unknown'},{type:'unknown'})[0].field,'group');
});
