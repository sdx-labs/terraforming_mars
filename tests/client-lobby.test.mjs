import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {inviteDraft, inviteErrors, invitationPayload, profileDraft, profileErrors, profilePayload, sameInvitations, settingsErrors} from '../src/client/lobby-logic.ts';

await build({entryPoints:['src/client/LobbyEditors.tsx'],outdir:'dist/test-lobby',bundle:true,format:'esm',platform:'node',packages:'external',jsx:'automatic'});
const {default: LobbyEditors, SeatProfileEditor} = await import('../dist/test-lobby/LobbyEditors.js');
const host = {id:'host',email:'host@example.com'};
const friend = {id:'friend-1',email:'friend1@example.com'};

async function lobby(t) {
  const worker = new Miniflare({modules:true,scriptPath:'dist/server/index.js',compatibilityDate:'2026-01-01',cf:false,d1Databases:{DB:'client-lobby-test'}});
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB');
  await db.exec((await readFile('db/schema.sql','utf8')).replaceAll('\n',' '));
  async function request(actor,path,body) {
    const response = await worker.dispatchFetch(`https://mars.example${path}`,{method:body?'POST':'GET',headers:{'oai-authenticated-user-id':actor.id,'oai-authenticated-user-email':actor.email,origin:'https://mars.example','content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    const data = await response.json(); assert.equal(response.status,200,JSON.stringify(data)); return data;
  }
  const created = await request(host,'/api/rooms',{commandId:crypto.randomUUID(),title:'Six-seat lobby',name:'Host',settings:{prelude:true,corporateEra:true,drafting:false,soloTR:false},invites:Array.from({length:5},(_,i)=>({name:`Friend ${i+1}`,email:`friend${i+1}@example.com`}))});
  await request(friend,`/api/rooms/${created.room.id}`,{commandId:crypto.randomUUID(),type:'join',expectedRevision:created.room.revision});
  const room = (await request(host,`/api/rooms/${created.room.id}`)).room;
  return {request,room};
}

test('real host lobby renders deliberate settings/invitation controls with joined seats read-only',async t => {
  const {room,request} = await lobby(t);
  const html = renderToStaticMarkup(React.createElement(LobbyEditors,{room,disabled:false,command(){}}));
  assert.ok(html.includes('Apply settings'));
  assert.ok(html.includes('Apply invitations'));
  assert.ok(html.includes('Friend 1 · Joined'));
  assert.equal((html.match(/readOnly=""/gi)??[]).length,2);
  assert.ok(!html.includes('Remove invitation 1'));
  assert.ok(html.includes('Remove invitation 2'));
  const friendRoom = (await request(friend,`/api/rooms/${room.id}`)).room;
  assert.equal(renderToStaticMarkup(React.createElement(LobbyEditors,{room:friendRoom,disabled:false,command(){}})), '');
});

test('edited invitation payload preserves occupied seat identity while replacing an unjoined invite',async t => {
  const {room,request} = await lobby(t);
  const draft = inviteDraft(room);
  draft[0].name = 'Cannot rename a claimed seat';
  draft[4] = {...draft[4],name:'Replacement',email:'replacement@example.com'};
  const payload = invitationPayload(room,draft,room.revision);
  assert.equal(payload[0].name,'Friend 1');
  const updated = (await request(host,`/api/rooms/${room.id}`,{commandId:crypto.randomUUID(),type:'invites',expectedRevision:room.revision,invites:payload})).room;
  const before = room.seats.find(s=>s.email===friend.email);
  const after = updated.seats.find(s=>s.email===friend.email);
  assert.equal(after.id,before.id);
  assert.equal(after.color,before.color);
  assert.equal(after.joined,true);
  assert.equal(after.name,before.name);
  assert.equal(updated.seats.length,6);
  assert.ok(updated.seats.some(s=>s.email==='replacement@example.com'));
  assert.ok(!updated.seats.some(s=>s.email==='friend5@example.com'));
  assert.equal(sameInvitations(inviteDraft(updated),payload.map((row,index)=>({...row,key:String(index)}))),true);
});

test('a newly joined player invalidates the editing revision and cannot be removed',async t => {
  const {room,request} = await lobby(t);
  const draft = inviteDraft(room).filter(row=>row.email!=='friend2@example.com');
  await request({id:'friend-2',email:'friend2@example.com'},`/api/rooms/${room.id}`,{commandId:crypto.randomUUID(),type:'join',expectedRevision:room.revision});
  const latest = (await request(host,`/api/rooms/${room.id}`)).room;
  const errors = inviteErrors(latest,draft,room.revision);
  assert.ok(errors.some(error=>error.includes('table changed')));
  assert.ok(errors.some(error=>error.includes('Friend 2 has joined')));
  assert.throws(()=>invitationPayload(latest,draft,room.revision));
  assert.equal(inviteErrors(latest,inviteDraft(latest),latest.revision).length,0);
});

test('preset checks explain solo transitions, beginner eligibility, and six-player deal capacity',() => {
  const settings={prelude:false,corporateEra:false,drafting:false,soloTR:false};
  assert.ok(settingsErrors(settings,6,0).some(e=>e.includes('distinct corporations')));
  assert.deepEqual(settingsErrors(settings,6,6),[]);
  assert.ok(settingsErrors({...settings,prelude:true},6,1).some(e=>e.includes('Prelude')));
  assert.ok(settingsErrors({...settings,corporateEra:true},1,1).some(e=>e.includes('multiplayer')));
  assert.ok(settingsErrors({...settings,corporateEra:true,soloTR:true},2,0).some(e=>e.includes('Turn off')));
  assert.ok(settingsErrors({...settings,corporateEra:true,drafting:true},1,0).some(e=>e.includes('drafting')));
});

test('profile editor is hidden before joining and carries the actual joined seat name', async t => {
  const {room,request} = await lobby(t);
  const invitee={id:'friend-2',email:'friend2@example.com'};
  const before=(await request(invitee,`/api/rooms/${room.id}`)).room;
  assert.equal(profileDraft(before),null);
  assert.equal(renderToStaticMarkup(React.createElement(SeatProfileEditor,{room:before,disabled:false,command(){}})), '');
  const joined=(await request(invitee,`/api/rooms/${room.id}`,{commandId:crypto.randomUUID(),type:'join',expectedRevision:room.revision})).room;
  assert.deepEqual(profileDraft(joined),{name:'Friend 2',beginner:false});
  const html=renderToStaticMarkup(React.createElement(SeatProfileEditor,{room:joined,disabled:false,command(){}}));
  assert.ok(html.includes('value="Friend 2"'));
  assert.ok(html.includes('Discard changes'));
  assert.ok(html.includes('disabled="">Save seat'));
  assert.equal(profileDraft({...joined,table:{game:{phase:'research'}}}),null);
});

test('an edited profile keeps its original revision and cannot overwrite a newer device update', async t => {
  const {room,request} = await lobby(t);
  const draft={...profileDraft(room),name:'Local unsaved name'};
  const latest=(await request(host,`/api/rooms/${room.id}`,{commandId:crypto.randomUUID(),type:'profile',expectedRevision:room.revision,name:'Saved on another device',beginner:false})).room;
  assert.ok(profileErrors(latest,draft,room.revision).some(e=>e.includes('table changed')));
  assert.throws(()=>profilePayload(latest,draft,room.revision));
  const reloaded=profileDraft(latest);
  assert.equal(reloaded.name,'Saved on another device');
  const reviewed=profilePayload(latest,{...reloaded,name:'Reviewed new name'},latest.revision);
  assert.equal(reviewed.expectedRevision,latest.revision);
  const saved=(await request(host,`/api/rooms/${room.id}`,{commandId:crypto.randomUUID(),type:'profile',...reviewed})).room;
  assert.equal(profileDraft(saved).name,'Reviewed new name');
});

test('profile validation blocks a pending beginner choice when the latest rules enable Prelude', async t => {
  const {room,request} = await lobby(t);
  const noPrelude=(await request(host,`/api/rooms/${room.id}`,{commandId:crypto.randomUUID(),type:'settings',expectedRevision:room.revision,settings:{...room.settings,prelude:false}})).room;
  const pending={...profileDraft(noPrelude),beginner:true};
  assert.deepEqual(profileErrors(noPrelude,pending,noPrelude.revision),[]);
  const enabled=(await request(host,`/api/rooms/${room.id}`,{commandId:crypto.randomUUID(),type:'settings',expectedRevision:noPrelude.revision,settings:{...noPrelude.settings,prelude:true}})).room;
  assert.ok(profileErrors(enabled,pending,noPrelude.revision).some(e=>e.includes('table changed')));
  assert.ok(profileErrors(enabled,pending,enabled.revision).some(e=>e.includes('Prelude')));
  assert.equal(profileDraft(enabled).beginner,false);
});
