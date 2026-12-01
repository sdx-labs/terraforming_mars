import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_DISPLAY, parseDisplayPreferences, validDisplayPreferences} from '../src/client/display-preferences.ts';

test('display preferences accept only supported non-private values and tolerate damaged storage',()=>{
  for(const raw of [null,'broken','null','[]','true','42','"compact"','{"density":"tiny","motion":"always"}'])assert.deepEqual(parseDisplayPreferences(raw),DEFAULT_DISPLAY);
  const supplied={density:'compact',motion:'reduce',room:'private-room',hand:['private card'],payment:{megacredits:17},order:['hand','board']};
  const before=structuredClone(supplied),expected={density:'compact',motion:'reduce',turnSound:false};
  assert.deepEqual(validDisplayPreferences(supplied),expected);assert.deepEqual(parseDisplayPreferences(JSON.stringify(supplied)),expected);assert.deepEqual(supplied,before);
  assert.deepEqual(validDisplayPreferences({density:'compact'}),{density:'compact',motion:'system',turnSound:false});
  assert.deepEqual(validDisplayPreferences({motion:'reduce'}),{density:'comfortable',motion:'reduce',turnSound:false});
  assert.deepEqual(validDisplayPreferences({density:['compact'],motion:{value:'reduce'}}),DEFAULT_DISPLAY);
  assert.deepEqual(validDisplayPreferences({turnSound:true}),{...DEFAULT_DISPLAY,turnSound:true});
  for(const turnSound of ['true',1,[],{}])assert.deepEqual(validDisplayPreferences({turnSound}),DEFAULT_DISPLAY);
});
