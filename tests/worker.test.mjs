import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {fixture, minimalResponse, findChoice, titleText} from './helpers.mjs';
import {applyInput, projectGame, replayGame} from '../dist/engine.mjs';

const base = 'https://mars.example';
const actors = Array.from({length: 6}, (_, i) => ({id: `account-${i}`, email: `player${i}@example.com`}));
const outsider = {id: 'outsider', email: 'outsider@example.com'};
const uuid = () => crypto.randomUUID();

async function harness(t, persist = false) {
  const dir = await mkdtemp(path.join(tmpdir(), 'mars-store-test-'));
  const options = {modules: true, scriptPath: path.resolve('dist/server/index.js'), compatibilityDate: '2026-01-01', cf: false,
    d1Databases: {DB: 'mars-test'}, ...(persist ? {d1Persist: dir} : {})};
  let worker = new Miniflare(options);
  const db = await worker.getD1Database('DB');
  await db.exec((await readFile('db/schema.sql', 'utf8')).replaceAll('\n', ' '));
  t.after(async () => {await worker.dispose(); await rm(dir, {recursive: true, force: true});});
  return {
    db,
    fetch: (...args) => worker.dispatchFetch(...args),
    async restart() {await worker.dispose(); worker = new Miniflare(options);},
    async request(actor, endpoint, body, extraHeaders = {}) {
      const headers = {...(actor ? {'oai-authenticated-user-id': actor.id, 'oai-authenticated-user-email': actor.email} : {}), ...extraHeaders};
      if (body !== undefined) {headers['content-type'] = 'application/json'; headers.origin ??= base;}
      const response = await worker.dispatchFetch(base + endpoint, {method: body === undefined ? 'GET' : 'POST', headers, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
      return {status: response.status, headers: response.headers, data: response.status === 204 ? null : await response.json()};
    },
  };
}

async function sixPlayerRoom(h, {start = true} = {}) {
  const created = await h.request(actors[0], '/api/rooms', {commandId: uuid(), title: 'Six friends on Mars', name: 'Player 1', settings: {}, invites: actors.slice(1).map((actor, i) => ({name: `Player ${i + 2}`, email: actor.email}))});
  assert.equal(created.status, 200, JSON.stringify(created.data));
  let room = created.data.room;
  for (const actor of actors.slice(1)) {
    const joined = await h.request(actor, `/api/rooms/${room.id}`, {commandId: uuid(), expectedRevision: room.revision, type: 'join'});
    assert.equal(joined.status, 200, JSON.stringify(joined.data));
    room = joined.data.room;
  }
  if (start) {
    const started = await h.request(actors[0], `/api/rooms/${room.id}`, {commandId: uuid(), expectedRevision: room.revision, type: 'start'});
    assert.equal(started.status, 200, JSON.stringify(started.data));
    room = started.data.room;
  }
  return room;
}

function decision(room, response = minimalResponse(room.table.decision)) {
  return {commandId: uuid(), expectedRevision: room.revision, type: 'decision', promptId: room.table.promptId, response};
}

test('Worker + D1: six accounts join, start, and receive only their own offers', async t => {
  const h = await harness(t);
  const room = await sixPlayerRoom(h);
  const views = [];
  for (const actor of actors) {
    const read = await h.request(actor, `/api/rooms/${room.id}`);
    assert.equal(read.status, 200);
    assert.match(read.headers.get('cache-control'), /no-store/);
    assert.equal(read.data.room.table.players.length, 6);
    assert.equal(read.data.room.seats.filter(s => s.yours).length, 1);
    views.push(read.data.room);
  }
  assert.equal(new Set(views.map(v => v.table.seatId)).size, 6);
  assert.equal(new Set(views.flatMap(v => v.table.offers.projects.map(c => c.name))).size, 60);
  for (const [index, view] of views.entries()) {
    const encoded = JSON.stringify(view);
    for (const [otherIndex, other] of views.entries()) {
      if (index !== otherIndex) for (const card of other.table.offers.projects) assert.ok(!encoded.includes(JSON.stringify(card.name)));
    }
    for (const key of ['journal', 'randomState', 'creationHash', 'receipts', 'hostId', 'userId']) assert.ok(!encoded.includes(`"${key}"`));
  }
  assert.equal((await h.request(outsider, `/api/rooms/${room.id}`)).status, 403);
  assert.equal((await h.request(outsider, `/api/rooms/${room.id}?revision=${room.revision}`)).status, 403);
  assert.equal((await h.request(null, `/api/rooms/${room.id}`)).status, 401);
  assert.deepEqual((await h.request(outsider, '/api/rooms')).data.rooms, []);
  assert.equal((await h.request(actors[1], `/api/rooms/${room.id}?revision=${room.revision}`)).status, 204);
});

test('table-list summaries track accepted choices, concurrent saves, restart and host lifecycle controls',async t=>{
  const h=await harness(t,true);
  let room=await sixPlayerRoom(h),path=`/api/rooms/${room.id}`;
  for(const actor of actors) {
    const listed=(await h.request(actor,'/api/rooms')).data.rooms[0];
    assert.equal(listed.progress.generation,1);assert.equal(listed.progress.phase,'research');
    assert.equal(listed.progress.needsAction,true);assert.equal(listed.progress.waitingFor.length,6);
  }
  const first=decision(room),accepted=await h.request(actors[0],path,first);
  assert.equal(accepted.status,200);room=accepted.data.room;
  assert.equal(room.progress.needsAction,false);assert.equal(room.progress.waitingFor.length,5);
  assert.deepEqual((await h.request(actors[0],path,first)).data.room.progress,room.progress);
  const contenders=await Promise.all(actors.slice(1,3).map(async actor=>({actor,room:(await h.request(actor,path)).data.room})));
  const results=await Promise.all(contenders.map(({actor,room})=>h.request(actor,path,decision(room))));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const winning=results.find(result=>result.status===200).data.room;
  const before=await h.db.prepare('SELECT revision, document FROM rooms WHERE id = ?').bind(room.id).first();
  const record=JSON.parse(before.document);
  assert.equal(record.progress.decisionCount,2);assert.equal(record.journal.length,2);
  assert.equal(record.progress.requiredColors.length,4);
  const budget=await h.db.prepare('SELECT * FROM replay_budgets WHERE actor_id = ?').bind(actors[0].id).first();
  const listed=(await h.request(actors[0],'/api/rooms')).data.rooms[0];
  assert.equal(listed.revision,winning.revision);assert.equal(listed.progress.needsAction,false);
  assert.equal(listed.progress.waitingFor.length,4);
  assert.deepEqual(await h.db.prepare('SELECT * FROM replay_budgets WHERE actor_id = ?').bind(actors[0].id).first(),budget,'listing consumes no replay budget');
  const encoded=JSON.stringify(listed);
  for(const key of ['manifest','journal','receipts','randomState','hostId','userId','email','requiredColors','decisionCount'])assert.ok(!encoded.includes(`"${key}"`));
  const third=(await h.request(actors[3],path)).data.room;
  assert.equal((await h.request(actors[3],path,decision(third,{type:'option'}))).status,422);
  assert.deepEqual(await h.db.prepare('SELECT revision, document FROM rooms WHERE id = ?').bind(room.id).first(),before);
  await h.restart();
  assert.deepEqual((await h.request(actors[0],'/api/rooms')).data.rooms[0],listed);
  room=(await h.request(actors[0],path)).data.room;
  const control=async(type,extra={})=>{const result=await h.request(actors[0],path,{commandId:uuid(),expectedRevision:room.revision,type,...extra});assert.equal(result.status,200);room=result.data.room;};
  await control('pause',{paused:true});
  let other=(await h.request(actors[3],'/api/rooms')).data.rooms[0];
  assert.equal(other.status,'paused');assert.equal(other.progress.needsAction,false);
  await control('archive');
  assert.deepEqual((await h.request(actors[3],'/api/rooms')).data.rooms,[]);
  other=(await h.request(actors[3],'/api/rooms?archived=true')).data.rooms[0];
  assert.equal(other.status,'archived');assert.equal(other.progress.needsAction,false);
  await control('restore');await control('pause',{paused:false});
  other=(await h.request(actors[3],'/api/rooms')).data.rooms[0];
  assert.equal(other.progress.needsAction,true);assert.equal(other.progress.waitingFor.length,4);
});

test('older saves and incompatible progress caches remain listable without replay, rewriting or guessed turns',async t=>{
  const h=await harness(t),room=await sixPlayerRoom(h),path=`/api/rooms/${room.id}`;
  const row=await h.db.prepare('SELECT document FROM rooms WHERE id = ?').bind(room.id).first();
  const original=JSON.parse(row.document),legacy=structuredClone(original);delete legacy.progress;
  await h.db.prepare('UPDATE rooms SET document = ? WHERE id = ?').bind(JSON.stringify(legacy),room.id).run();
  assert.equal((await h.request(actors[0],'/api/rooms')).data.rooms[0].progress,null);
  const opened=(await h.request(actors[0],path)).data.room;
  assert.equal(opened.progress.needsAction,true,'an individual open can use its already-required replay');
  assert.deepEqual(JSON.parse((await h.db.prepare('SELECT document FROM rooms WHERE id = ?').bind(room.id).first()).document),legacy,'read does not backfill or change last saved activity');
  const accepted=await h.request(actors[0],path,decision(opened));
  assert.equal(accepted.status,200);
  assert.equal((await h.request(actors[0],'/api/rooms')).data.rooms[0].progress.needsAction,false,'the next accepted input fills the cache');
  const saved=JSON.parse((await h.db.prepare('SELECT document FROM rooms WHERE id = ?').bind(room.id).first()).document);
  for(const patch of [{version:2},{decisionCount:0},{generation:0},{phase:['action']},{requiredColors:['private-card-sentinel']}]) {
    const changed={...saved,progress:{...saved.progress,...patch}};
    await h.db.prepare('UPDATE rooms SET document = ? WHERE id = ?').bind(JSON.stringify(changed),room.id).run();
    const result=await h.request(actors[0],'/api/rooms');
    assert.equal(result.status,200);assert.equal(result.data.rooms[0].progress,null);
    assert.ok(!JSON.stringify(result.data).includes('private-card-sentinel'));
  }
  const incompatible=structuredClone(saved);incompatible.manifest.adapterVersion=999;
  await h.db.prepare('UPDATE rooms SET document = ? WHERE id = ?').bind(JSON.stringify(incompatible),room.id).run();
  assert.equal((await h.request(actors[0],path)).status,503);
  const listed=await h.request(actors[0],'/api/rooms');
  assert.equal(listed.status,200);assert.equal(listed.data.rooms[0].progress,null);
  assert.deepEqual(JSON.parse((await h.db.prepare('SELECT document FROM rooms WHERE id = ?').bind(room.id).first()).document),incompatible);
  assert.deepEqual((await h.request(outsider,'/api/rooms')).data.rooms,[]);
});

test('Worker + D1: duplicate retries commit once; changed payload and stale tab are rejected', async t => {
  const h = await harness(t);
  const room = await sixPlayerRoom(h);
  const command = decision(room);
  const first = await h.request(actors[0], `/api/rooms/${room.id}`, command);
  assert.equal(first.status, 200);
  assert.equal(room.table.decisionSequence, 0);
  assert.equal(first.data.room.table.decisionSequence, 1);
  const other = await h.request(actors[1], `/api/rooms/${room.id}`);
  assert.equal(other.data.room.revision, first.data.room.revision);
  assert.equal(other.data.room.table.decisionSequence, 0, 'Another player’s decision must not reset this player’s draft');
  const again = await h.request(actors[0], `/api/rooms/${room.id}`, command);
  assert.equal(again.status, 200);
  assert.equal(again.data.duplicate, true);
  assert.equal(again.data.acceptedRevision, first.data.acceptedRevision);
  assert.equal(again.data.room.table.decisionSequence, 1, 'Retrying an accepted input is not a new decision');
  const changed = await h.request(actors[0], `/api/rooms/${room.id}`, {...command, response: {type: 'option'}});
  assert.equal(changed.status, 409);
  assert.equal(changed.data.error.code, 'command_id_reused');
  const stale = await h.request(actors[0], `/api/rooms/${room.id}`, {...command, commandId: uuid()});
  assert.equal(stale.status, 409);
  const saved = await h.db.prepare('SELECT revision, document FROM rooms WHERE id = ?').bind(room.id).first();
  assert.equal(saved.revision, room.revision + 1);
  assert.equal(JSON.parse(saved.document).journal.length, 1);
});

test('Worker + D1: concurrent commands cannot overwrite each other', async t => {
  const h = await harness(t);
  const room = await sixPlayerRoom(h);
  const other = (await h.request(actors[1], `/api/rooms/${room.id}`)).data.room;
  const responses = await Promise.all([
    h.request(actors[0], `/api/rooms/${room.id}`, decision(room)),
    h.request(actors[1], `/api/rooms/${room.id}`, decision(other)),
  ]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  const saved = await h.db.prepare('SELECT revision, document FROM rooms WHERE id = ?').bind(room.id).first();
  assert.equal(saved.revision, room.revision + 1);
  assert.equal(JSON.parse(saved.document).journal.length, 1);
  const losingActor = actors[responses.findIndex(r => r.status === 409)];
  const current = (await h.request(losingActor, `/api/rooms/${room.id}`)).data.room;
  assert.equal((await h.request(losingActor, `/api/rooms/${room.id}`, decision(current))).status, 200);
});

test('Worker + D1: simultaneous copies of the same decision return one receipt', async t => {
  const h = await harness(t);
  const room = await sixPlayerRoom(h);
  const command = decision(room);
  const responses = await Promise.all(Array.from({length: 3}, () => h.request(actors[0], `/api/rooms/${room.id}`, command)));
  assert.ok(responses.every(r => r.status === 200));
  assert.equal(responses.filter(r => r.data.duplicate === false).length, 1);
  assert.equal(new Set(responses.map(r => r.data.acceptedRevision)).size, 1);
});

test('Worker + D1: persisted decisions and private seat survive a Worker restart', async t => {
  const h = await harness(t, true);
  const room = await sixPlayerRoom(h);
  const command = decision(room);
  const accepted = await h.request(actors[0], `/api/rooms/${room.id}`, command);
  assert.equal(accepted.status, 200);
  await h.restart();
  const restored = await h.request(actors[0], `/api/rooms/${room.id}`);
  assert.equal(restored.status, 200);
  assert.deepEqual(restored.data.room, accepted.data.room);
  const retry = await h.request(actors[0], `/api/rooms/${room.id}`, command);
  assert.equal(retry.data.duplicate, true);
  assert.equal((await h.request(outsider, `/api/rooms/${room.id}`)).status, 403);
});

test('Worker + D1: a pending effect resumes after restart and exact retry without duplicating confirmed choices', async t => {
  const h=await harness(t,true),manifest=fixture(),journal=[];
  manifest.gameId='g-resolution_fixture_2026';
  let game=await replayGame(manifest,journal);
  const accept=async seatId=>{
    const command={seatId,input:minimalResponse(projectGame(game,seatId,journal.length).decision)};
    game=await applyInput(manifest,journal,command);journal.push(command);
  };
  for(const seat of manifest.seats)await accept(seat.id);
  await accept('p-0');
  assert.equal(projectGame(game,'p-0',journal.length).decision.type,'space');
  const record={version:1,title:'Pending effect fixture',hostId:actors[0].id,createdAt:manifest.createdAt,creationHash:'0'.repeat(64),
    settings:manifest.settings,seats:manifest.seats.map((seat,i)=>({...seat,userId:actors[i].id,email:actors[i].email})),
    manifest,journal,receipts:[],paused:false,archived:false};
  // An engine-validated checkpoint in the disposable local D1 database only.
  await h.db.prepare('INSERT INTO rooms (id, revision, document, audience, updated_at) VALUES (?, ?, ?, ?, ?)')
    .bind(manifest.gameId,journal.length,JSON.stringify(record),JSON.stringify(actors.map(a=>`user:${a.id}`)),manifest.createdAt).run();
  const path=`/api/rooms/${manifest.gameId}`;
  let room=(await h.request(actors[0],path)).data.room;
  assert.equal(room.table.resolutionContext.confirmedChoices,1);
  const command=decision(room);
  const accepted=await h.request(actors[0],path,command);
  assert.equal(accepted.status,200);
  room=accepted.data.room;
  assert.deepEqual(room.table.resolutionContext,{sources:[{kind:'cardPlay',name:'Great Aquifer'}],confirmedChoices:2,lastSpace:command.response.spaceId});
  const saved=await h.db.prepare('SELECT revision, document FROM rooms WHERE id = ?').bind(room.id).first();
  assert.ok(!saved.document.includes('resolutionContext'),'context is reconstructed without changing the stored save');
  const rejected=await h.request(actors[0],path,decision(room,{type:'space',spaceId:'invalid-space'}));
  assert.equal(rejected.status,422);
  assert.deepEqual(await h.db.prepare('SELECT revision, document FROM rooms WHERE id = ?').bind(room.id).first(),saved);
  await h.restart();
  const restored=await h.request(actors[0],path);
  assert.equal(restored.status,200);
  assert.deepEqual(restored.data.room,room);
  const retried=await h.request(actors[0],path,command);
  assert.equal(retried.status,200);
  assert.equal(retried.data.duplicate,true);
  assert.deepEqual(retried.data.room,room);
  for(const actor of actors.slice(1)) {
    const other=await h.request(actor,path);
    assert.equal(other.status,200);
    assert.equal(other.data.room.table.resolutionContext,undefined);
  }
  const finished=await h.request(actors[0],path,decision(room));
  assert.equal(finished.status,200);
  assert.equal(finished.data.room.table.resolutionContext,undefined);
  assert.equal(titleText(finished.data.room.table.decision.title),'Select prelude card to play');
});

test('hosts can archive and restore unfinished lobbies and active games without changing progress', async t => {
  const h = await harness(t);
  let room = await sixPlayerRoom(h, {start: false});
  const path = `/api/rooms/${room.id}`;
  const send = (actor, type) => h.request(actor, path, {commandId: uuid(), expectedRevision: room.revision, type});
  assert.equal((await send(actors[1], 'archive')).status, 403);
  room = (await send(actors[0], 'archive')).data.room;
  assert.equal(room.status, 'archived');
  assert.equal(room.table, null);
  assert.equal((await send(actors[0], 'start')).data.error.code, 'archived');
  assert.deepEqual((await h.request(actors[0], '/api/rooms')).data.rooms, []);
  assert.equal((await h.request(actors[1], '/api/rooms?archived=true')).data.rooms[0].id, room.id);
  assert.equal((await send(actors[1], 'restore')).status, 403);
  room = (await send(actors[0], 'restore')).data.room;
  assert.equal(room.status, 'lobby');
  room = (await send(actors[0], 'start')).data.room;
  room = (await h.request(actors[0], path, decision(room))).data.room;
  const before = JSON.parse((await h.db.prepare('SELECT document FROM rooms WHERE id = ?').bind(room.id).first()).document);
  const beforeOther = (await h.request(actors[1], path)).data.room;
  const archive = {commandId: uuid(), expectedRevision: room.revision, type: 'archive'};
  room = (await h.request(actors[0], path, archive)).data.room;
  assert.equal(room.status, 'archived');
  assert.equal((await h.request(actors[0], path, archive)).data.duplicate, true);
  const blocked = (await h.request(actors[1], path)).data.room;
  assert.equal((await h.request(actors[1], path, decision(blocked))).data.error.code, 'archived');
  room = (await send(actors[0], 'restore')).data.room;
  assert.equal(room.status, 'playing');
  const restored = JSON.parse((await h.db.prepare('SELECT document FROM rooms WHERE id = ?').bind(room.id).first()).document);
  for (const key of ['manifest', 'journal', 'seats', 'settings', 'paused']) assert.deepEqual(restored[key], before[key]);
  const restoredOther = (await h.request(actors[1], path)).data.room;
  for (const key of ['decision', 'offers', 'hand', 'decisionSequence']) assert.deepEqual(restoredOther.table[key], beforeOther.table[key]);
  assert.equal((await h.request(actors[0], '/api/rooms')).data.rooms[0].id, room.id);
  assert.deepEqual((await h.request(actors[0], '/api/rooms?archived=true')).data.rooms, []);
  room=(await h.request(actors[0],path,{commandId:uuid(),expectedRevision:room.revision,type:'pause',paused:true})).data.room;
  room=(await send(actors[0],'archive')).data.room;
  room=(await send(actors[0],'restore')).data.room;
  assert.equal(room.status,'paused','Restoring must retain the prior pause state');
});

test('deletion requires host identity, exact title and current revision; its retry survives restart', async t => {
  const h = await harness(t, true);
  let room = await sixPlayerRoom(h);
  const path = `/api/rooms/${room.id}`;
  const command = {commandId: uuid(), expectedRevision: room.revision, type: 'delete', confirmTitle: room.title};
  assert.equal((await h.request(actors[1], path, command)).status, 403);
  assert.equal((await h.request(outsider, path, command)).status, 403);
  assert.equal((await h.request(actors[0], path, {...command, confirmTitle: ''})).data.error.code, 'delete_confirmation');
  const pause = {commandId: uuid(), expectedRevision: room.revision, type: 'pause', paused: true};
  room = (await h.request(actors[0], path, pause)).data.room;
  assert.equal((await h.request(actors[0], path, command)).data.error.code, 'stale_revision');
  assert.equal((await h.request(actors[0], path, {...command, commandId: pause.commandId, expectedRevision: room.revision})).data.error.code, 'command_id_reused');
  command.expectedRevision = room.revision;
  const results = await Promise.all([h.request(actors[0], path, command), h.request(actors[0], path, command)]);
  assert.ok(results.every(result => result.status === 200 && result.data.deleted));
  assert.equal(results.filter(result => result.data.duplicate === false).length, 1);
  const row = await h.db.prepare('SELECT document, audience, revision FROM rooms WHERE id = ?').bind(room.id).first();
  const record = JSON.parse(row.document);
  assert.equal(record.version, 2, 'Older servers must reject the deletion receipt before reading it as a game');
  assert.deepEqual(Object.keys(record).sort(), ['deleted', 'deletion', 'version']);
  assert.deepEqual(Object.keys(record.deletion), ['hash']);
  assert.match(record.deletion.hash, /^[a-f0-9]{64}$/);
  assert.equal(row.audience, '[]');
  assert.equal(row.revision, room.revision + 1);
  for (const actor of actors) {
    assert.equal((await h.request(actor, path)).status, 404);
    assert.equal((await h.request(actor, `${path}?revision=${row.revision}`)).status, 404);
    assert.deepEqual((await h.request(actor, '/api/rooms')).data.rooms, []);
    assert.deepEqual((await h.request(actor, '/api/rooms?archived=true')).data.rooms, []);
  }
  await h.restart();
  assert.deepEqual((await h.request(actors[0], path, command)).data, {deleted: true, roomId: room.id, duplicate: true, acceptedRevision: row.revision});
  assert.equal((await h.request(actors[1], path, command)).status, 404);
  assert.equal((await h.request(actors[0], path, {...command, confirmTitle: 'Different'})).status, 404);
  assert.equal((await h.request(actors[0], path, {...command, type: 'restore'})).status, 404);
});

test('deletion covers unfinished and archived games and old create requests cannot recreate them', async t => {
  const h = await harness(t);
  for (const state of ['lobby', 'playing', 'archived']) {
    const create = {commandId: uuid(), title: `Unfinished ${state}`, name: 'Explorer', invites: [], settings: {prelude: true, corporateEra: true}};
    let room = (await h.request(actors[0], '/api/rooms', create)).data.room;
    const path = `/api/rooms/${room.id}`;
    if(state!=='lobby')room=(await h.request(actors[0],path,{commandId:uuid(),expectedRevision:room.revision,type:'start'})).data.room;
    if(state==='archived')room=(await h.request(actors[0],path,{commandId:uuid(),expectedRevision:room.revision,type:'archive'})).data.room;
    const deleted=await h.request(actors[0],path,{commandId:uuid(),expectedRevision:room.revision,type:'delete',confirmTitle:room.title});
    assert.equal(deleted.status,200,state);assert.equal(deleted.data.deleted,true);
    assert.equal((await h.request(actors[0],'/api/rooms',create)).status,404);
    assert.equal((await h.request(actors[0],path)).status,404);
  }
});

test('a concurrent decision and deletion cannot both commit or resurrect game data', async t => {
  const h = await harness(t);
  const room = await sixPlayerRoom(h);
  const path = `/api/rooms/${room.id}`;
  const remove = {commandId:uuid(),expectedRevision:room.revision,type:'delete',confirmTitle:room.title};
  const results=await Promise.all([h.request(actors[0],path,decision(room)),h.request(actors[0],path,remove)]);
  assert.equal(results.filter(result=>result.status===200).length,1);
  assert.ok(results.some(result=>[404,409].includes(result.status)));
  const row=await h.db.prepare('SELECT document,revision FROM rooms WHERE id = ?').bind(room.id).first();
  assert.equal(row.revision,room.revision+1);
  const saved=JSON.parse(row.document);
  if(results[1].status===200){assert.equal(saved.deleted,true);assert.equal(saved.journal,undefined);}
  else{assert.equal(saved.journal.length,1);assert.equal(saved.deleted,undefined);}
});

test('Worker + D1: membership, host controls, prompt ownership, and request boundaries are enforced', async t => {
  const h = await harness(t);
  const room = await sixPlayerRoom(h);
  const path = `/api/rooms/${room.id}`;
  const otherAccountSameEmail = {id: 'different-account', email: actors[1].email};
  assert.equal((await h.request(otherAccountSameEmail, path)).status, 403);
  assert.equal((await h.request(outsider, path, {commandId: uuid(), expectedRevision: room.revision, type: 'join'})).status, 403);
  assert.equal((await h.request(actors[1], path, {commandId: uuid(), expectedRevision: room.revision, type: 'pause', paused: true})).status, 403);
  assert.equal((await h.request(actors[1], path, decision(room))).status, 409);
  assert.equal((await h.request(actors[0], path, decision(room), {origin: 'https://attacker.example'})).status, 403);
  assert.equal((await h.request(actors[0], path, {...decision(room), oversized: 'x'.repeat(20_000)})).status, 413);
  assert.equal((await h.request(actors[0], path, decision(room, {type: 'card', cards: ['invented']}))).status, 422);
  assert.equal((await h.request(actors[0], path)).data.room.revision, room.revision);
  const pause = await h.request(actors[0], path, {commandId: uuid(), expectedRevision: room.revision, type: 'pause', paused: true});
  assert.equal(pause.status, 200);
  assert.equal((await h.request(actors[0], path, decision(pause.data.room))).data.error.code, 'paused');
  const resume = await h.request(actors[0], path, {commandId: uuid(), expectedRevision: pause.data.room.revision, type: 'pause', paused: false});
  assert.equal((await h.request(actors[0], path, decision(resume.data.room))).status, 200);
});

test('lobby changes preserve occupied seats and become immutable once the host starts', async t => {
  const h = await harness(t);
  let room = await sixPlayerRoom(h, {start: false});
  const path = `/api/rooms/${room.id}`;
  const send = async (actor, type, fields) => h.request(actor, path, {commandId: uuid(), expectedRevision: room.revision, type, ...fields});
  const renamed = await send(actors[5], 'profile', {name: 'Sixth explorer'});
  assert.equal(renamed.status, 200);
  room = renamed.data.room;
  assert.equal(room.seats[5].name, 'Sixth explorer');
  assert.equal((await send(actors[5], 'profile', {name: 'Sixth explorer', color: room.seats[0].color})).status, 400);
  const settings = await send(actors[0], 'settings', {settings: {prelude: true, corporateEra: true, drafting: true, soloTR: false}});
  assert.equal(settings.status, 200);
  room = settings.data.room;
  assert.equal(room.settings.drafting, true);
  assert.equal((await send(actors[0], 'invites', {invites: actors.slice(1,5).map(p => ({name: p.id, email: p.email}))})).data.error.code, 'occupied_seat');
  const started = await send(actors[0], 'start', {});
  room = started.data.room;
  assert.equal((await send(actors[0], 'settings', {settings: {}})).status, 409);
  assert.equal((await send(actors[5], 'profile', {name: 'New name'})).status, 409);
  assert.equal((await send(actors[0], 'rematch', {})).data.error.code, 'game_in_progress');
});

test('rematch retries survive archiving the old table and preserve the original command identity', async t => {
  const h = await harness(t);
  const created = await h.request(actors[0], '/api/rooms', {commandId: uuid(), title: 'Solo expedition', name: 'Explorer', invites: [], settings: {prelude: false, corporateEra: true, drafting: false, soloTR: false}});
  let room = created.data.room;
  const path = `/api/rooms/${room.id}`;
  room = (await h.request(actors[0], path, {commandId: uuid(), expectedRevision: room.revision, type: 'start'})).data.room;
  for (let n = 0; n < 100 && room.table.game.phase !== 'end'; n++) {
    const prompt = room.table.decision;
    const pass = findChoice(prompt, p => p.type === 'option' && titleText(p.title) === 'Pass for this generation');
    const result = await h.request(actors[0], path, decision(room, pass ?? minimalResponse(prompt)));
    assert.equal(result.status, 200, JSON.stringify(result.data));
    room = result.data.room;
  }
  assert.equal(room.status, 'finished');
  assert.equal(room.table.game.soloWin, false);
  const before = await h.db.prepare('SELECT document, revision FROM rooms WHERE id = ?').bind(room.id).first();
  const command = {commandId: uuid(), expectedRevision: room.revision, type: 'rematch'};
  const fresh = await h.request(actors[0], path, command);
  assert.equal(fresh.status, 200);
  assert.notEqual(fresh.data.room.id, room.id);
  assert.equal(fresh.data.room.status, 'lobby');
  assert.equal(fresh.data.room.table, null);
  const retry = await h.request(actors[0], path, command);
  assert.equal(retry.data.duplicate, true);
  assert.equal(retry.data.room.id, fresh.data.room.id);
  const changedType = await h.request(actors[0], path, {...command, type: 'pause', paused: true});
  assert.equal(changedType.status, 409);
  assert.equal(changedType.data.error.code, 'command_id_reused');
  const after = await h.db.prepare('SELECT document, revision FROM rooms WHERE id = ?').bind(room.id).first();
  assert.deepEqual(after, before);
  room = (await h.request(actors[0], path, {commandId: uuid(), expectedRevision: room.revision, type: 'archive'})).data.room;
  assert.equal(room.status, 'archived');
  // Simulate a lost rematch response followed by an archive from another tab.
  const recovered = await h.request(actors[0], path, command);
  assert.equal(recovered.status, 200);
  assert.equal(recovered.data.duplicate, true);
  assert.equal(recovered.data.room.id, fresh.data.room.id);
  const staleCommand = {...command, commandId: uuid()};
  const staleNew = await h.request(actors[0], path, staleCommand);
  assert.equal(staleNew.status, 409);
  assert.equal(staleNew.data.error.code, 'stale_revision');
  assert.equal(await h.db.prepare('SELECT id FROM rooms WHERE id = ?').bind(`g-${staleCommand.commandId}`).first(), null);
  for (const changed of [{...command, expectedRevision: room.revision}, {...command, extra: 'different payload'}]) {
    const rejected = await h.request(actors[0], path, changed);
    assert.equal(rejected.status, 409);
    assert.equal(rejected.data.error.code, 'command_id_reused');
  }
  assert.equal((await h.request(outsider, path, command)).status, 403);
  const createdRow = await h.db.prepare('SELECT document FROM rooms WHERE id = ?').bind(fresh.data.room.id).first();
  const origin = JSON.parse(createdRow.document).rematchOrigin;
  assert.equal(origin.sourceRoomId, room.id);
  assert.match(origin.commandHash, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(recovered.data.room).includes('rematchOrigin'));
  const reusedDelete=await h.request(actors[0],path,{...command,expectedRevision:room.revision,type:'delete',confirmTitle:room.title});
  assert.equal(reusedDelete.data.error.code,'command_id_reused');
  const removed=await h.request(actors[0],path,{commandId:uuid(),expectedRevision:room.revision,type:'delete',confirmTitle:room.title});
  assert.equal(removed.status,200);assert.equal(removed.data.deleted,true);
  assert.equal((await h.request(actors[0],path)).status,404);
  assert.equal((await h.request(actors[0],`/api/rooms/${fresh.data.room.id}`)).status,200,'Deleting the original must leave its rematch alone');
});

test('the same Worker serves the UI assets and an authenticated immutable card catalog', async t => {
  const h = await harness(t);
  const response = await h.fetch(base + '/');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.ok(html.includes('<div id="root"></div>'));
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.ok(response.headers.get('content-security-policy').includes("script-src 'self'"));
  const scripts = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1]);
  assert.equal(scripts.length, 2);
  for (const path of scripts) {
    const asset = await h.fetch(base + path);
    assert.equal(asset.status, 200);
    assert.ok(asset.headers.get('cache-control').includes('immutable'));
    assert.ok((await asset.text()).length > 100);
  }
  assert.equal((await h.fetch(base + '/missing-file.js')).status, 404);
  assert.equal((await h.request(null, '/api/catalog')).status, 401);
  const catalog = (await h.request(actors[0], '/api/catalog')).data;
  assert.equal(catalog.cards.length, 268);
  assert.equal(new Set(catalog.cards.map(c => c.name)).size, 268);
});

test('beginner seat choices are validated, remain private in play, and cannot be reassigned by the host', async t => {
  const h = await harness(t);
  const input = {commandId: uuid(), title: 'First expedition', name: 'First player', beginner: true,
    settings: {prelude: false, corporateEra: false, drafting: false, soloTR: false},
    invites: actors.slice(1).map((p, i) => ({name: `Player ${i + 2}`, email: p.email, beginner: true}))};
  let room = (await h.request(actors[0], '/api/rooms', input)).data.room;
  assert.ok(room.seats.every(s => s.beginner));
  const path = `/api/rooms/${room.id}`;
  for (const actor of actors.slice(1)) room = (await h.request(actor, path, {commandId: uuid(), expectedRevision: room.revision, type: 'join'})).data.room;
  const changed = await h.request(actors[0], path, {commandId: uuid(), expectedRevision: room.revision, type: 'invites', invites: input.invites.map(p => ({...p, beginner: false}))});
  assert.equal(changed.status, 200);
  room = changed.data.room;
  assert.ok(room.seats.every(s => s.beginner), 'host cannot change a joined player’s corporation preset');
  const incompatible = await h.request(actors[0], path, {commandId: uuid(), expectedRevision: room.revision, type: 'settings', settings: {...input.settings, prelude: true}});
  assert.equal(incompatible.status, 400);
  room = (await h.request(actors[0], path, {commandId: uuid(), expectedRevision: room.revision, type: 'start'})).data.room;
  assert.equal(room.table.hand.length, 10);
  assert.equal(room.table.players.find(p => p.color === room.table.color).resources.megacredits, 42);
  const other = (await h.request(actors[5], path)).data.room;
  for (const card of other.table.hand) assert.ok(!JSON.stringify(room).includes(JSON.stringify(card.name)));
});

test('saved games with a different rules adapter are preserved and never silently replayed', async t => {
  const h = await harness(t);
  const room = await sixPlayerRoom(h);
  const path = `/api/rooms/${room.id}`;
  const stored = await h.db.prepare('SELECT document FROM rooms WHERE id = ?').bind(room.id).first();
  const doc = JSON.parse(stored.document);
  doc.manifest.adapterVersion = 1;
  const prior = JSON.stringify(doc);
  await h.db.prepare('UPDATE rooms SET document = ? WHERE id = ?').bind(prior, room.id).run();
  const read = await h.request(actors[0], path);
  assert.equal(read.status, 503);
  assert.equal(read.data.error.code, 'saved_version_unavailable');
  assert.equal((await h.request(actors[0], `${path}?revision=${room.revision}`)).status, 503);
  assert.equal((await h.request(actors[0], path, decision(room))).status, 503);
  assert.equal((await h.request(outsider, path)).status, 403);
  assert.equal((await h.db.prepare('SELECT document FROM rooms WHERE id = ?').bind(room.id).first()).document, prior);
});
