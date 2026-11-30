import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_LAYOUT, fitLayout, movePanel, PANEL_IDS, resizeLayout, validLayout} from '../src/client/table-layout.ts';

test('corrupted layout preferences fall back without admitting unknown or duplicate panels',()=>{
  assert.deepEqual(validLayout(null),DEFAULT_LAYOUT);
  const layout=validLayout({left:'120',right:Infinity,bottom:null,order:['hand','hand','board','action'],privateChoice:'do not keep'});
  assert.deepEqual(layout,DEFAULT_LAYOUT);
  assert.equal('privateChoice' in layout,false);
});

test('resizing keeps every desktop region usable and fits reduced viewport dimensions',()=>{
  for(const bounds of [{width:760,height:640},{width:1000,height:696},{width:1440,height:828},{width:1920,height:1008}]){
    let layout=fitLayout({...DEFAULT_LAYOUT,left:9999,right:9999,bottom:9999},bounds);
    for(const edge of ['left','right','bottom']){
      layout=resizeLayout(layout,edge,9999,bounds);
      assert.ok(layout.left>=130&&layout.right>=250&&layout.bottom>=120);
      assert.ok(layout.left+layout.right+260+16<=bounds.width);
      assert.ok(layout.bottom+456<=bounds.height);
      layout=resizeLayout(layout,edge,-9999,bounds);
    }
  }
});

test('moving a panel swaps its slot and preserves all four identities and dimensions',()=>{
  const moved=movePanel(DEFAULT_LAYOUT,'hand','board');
  assert.deepEqual(moved.order,['players','hand','action','board']);
  assert.equal(moved.left,DEFAULT_LAYOUT.left);assert.equal(moved.bottom,DEFAULT_LAYOUT.bottom);
  assert.deepEqual([...moved.order].sort(),[...PANEL_IDS].sort());
  assert.deepEqual(movePanel(moved,'hand','hand'),DEFAULT_LAYOUT);
  assert.deepEqual(DEFAULT_LAYOUT.order,[...PANEL_IDS]);
});
