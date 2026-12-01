import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {minimalResponse} from './helpers.mjs';

await build({entryPoints: ['src/server/store.ts'], outfile: 'dist/store-test.mjs', bundle: true, format: 'esm', platform: 'node'});
const {RoomStore, REPLAY_REQUESTS_PER_MINUTE} = await import('../dist/store-test.mjs');
const actor = {id: 'budget-host', email: 'budget-host@example.com'};
const friend = {id: 'budget-friend', email: 'budget-friend@example.com'};
const base = 'https://mars.example';

async function harness(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'mars-budget-'));
  const options = {modules: true, scriptPath: path.resolve('dist/server/index.js'), compatibilityDate: '2026-01-01', cf: false,
    d1Databases: {DB: 'budget-test'}, d1Persist: directory};
  let worker = new Miniflare(options);
  let db = await worker.getD1Database('DB');
  await db.exec((await readFile('db/schema.sql', 'utf8')).replaceAll('\n', ' '));
  t.after(async () => {await worker.dispose(); await rm(directory, {recursive: true, force: true});});
  return {
    get db() {return db;},
    async restart() {await worker.dispose(); worker = new Miniflare(options); db = await worker.getD1Database('DB');},
    async request(who, endpoint, body) {
      const response = await worker.dispatchFetch(base + endpoint, {method: body === undefined ? 'GET' : 'POST',
        headers: {'oai-authenticated-user-id': who.id, 'oai-authenticated-user-email': who.email,
          ...(body === undefined ? {} : {origin: base, 'content-type': 'application/json'})},
        ...(body === undefined ? {} : {body: JSON.stringify(body)})});
      return {status: response.status, headers: response.headers, data: response.status === 204 ? null : await response.json()};
    },
  };
}

test('D1 replay budgets enforce the last token atomically across concurrent requests', async t => {
  const h = await harness(t);
  const now = 1_800_000_010_000;
  const start = Math.floor(now / 60_000) * 60_000;
  await h.db.prepare('INSERT INTO replay_budgets VALUES (?, ?, ?)').bind(actor.id, start, REPLAY_REQUESTS_PER_MINUTE - 1).run();
  const attempts = await Promise.all(Array.from({length: 10}, () => new RoomStore(h.db).consumeReplayBudget(actor.id, now)));
  assert.equal(attempts.filter(value => value === 0).length, 1);
  assert.ok(attempts.filter(Boolean).every(value => value >= 1 && value <= 60));
  assert.equal((await h.db.prepare('SELECT request_count FROM replay_budgets WHERE actor_id = ?').bind(actor.id).first()).request_count, REPLAY_REQUESTS_PER_MINUTE);
  assert.equal(await new RoomStore(h.db).consumeReplayBudget(friend.id, now), 0);
  await h.restart();
  assert.ok(await new RoomStore(h.db).consumeReplayBudget(actor.id, now));
  assert.equal(await new RoomStore(h.db).consumeReplayBudget(actor.id, start + 60_000), 0);
  assert.equal((await h.db.prepare('SELECT request_count FROM replay_budgets WHERE actor_id = ?').bind(actor.id).first()).request_count, 1);
  // A delayed prior-window request must not move the window backward and let
  // the next current-window request reset the counter again.
  assert.equal(await new RoomStore(h.db).consumeReplayBudget(actor.id, now), 0);
  assert.equal(await new RoomStore(h.db).consumeReplayBudget(actor.id, start + 60_000), 0);
  const later = await h.db.prepare('SELECT window_start, request_count FROM replay_budgets WHERE actor_id = ?').bind(actor.id).first();
  assert.deepEqual(later, {window_start: start + 60_000, request_count: 3});
});

test('the D1 list path returns bounded metadata without bringing recovery payloads into the Worker',async t=>{
  const h=await harness(t),store=new RoomStore(h.db);
  const privateValue='PRIVATE_RECOVERY_SENTINEL_'.repeat(10_000);
  const document=JSON.stringify({version:1,title:'Large saved game',hostId:actor.id,
    seats:[{id:'p-0',name:'Host',userId:actor.id,email:actor.email,color:'red'}],
    manifest:{engineVersion:'test-engine',adapterVersion:2,randomState:privateValue},
    journal:[{input:privateValue},{input:privateValue}],receipts:[{hash:privateValue}],paused:false,archived:false,
    progress:{version:1,decisionCount:2,generation:9,phase:'action',requiredColors:['red']}});
  await store.create('g-large-summary-fixture',document,JSON.stringify([`user:${actor.id}`]),new Date().toISOString());
  const rows=await store.list(actor.id,actor.email);
  assert.equal(rows.length,1);assert.ok(JSON.stringify(rows).length<1500);
  assert.ok(!JSON.stringify(rows).includes('PRIVATE_RECOVERY_SENTINEL'));
  const metadata=JSON.parse(rows[0].metadata);
  assert.equal(metadata.decisionCount,2);assert.equal(metadata.progress.generation,9);assert.equal(metadata.started,1);
  for(const key of ['manifest','journal','receipts','randomState'])assert.ok(!(key in metadata));
  assert.equal((await store.get('g-large-summary-fixture')).document,document);
  assert.deepEqual(await store.list('outsider','outsider@example.com'),[]);
});

test('Worker throttling preserves saved decisions, exact retry identity, and unchanged-revision polling', async t => {
  const h = await harness(t);
  const created = await h.request(actor, '/api/rooms', {commandId: crypto.randomUUID(), title: 'Budget check', name: 'Host',
    settings: {prelude: false}, invites: [{name: 'Friend', email: friend.email}]});
  let room = created.data.room;
  const endpoint = `/api/rooms/${room.id}`;
  room = (await h.request(friend, endpoint, {commandId: crypto.randomUUID(), expectedRevision: room.revision, type: 'join'})).data.room;
  room = (await h.request(actor, endpoint, {commandId: crypto.randomUUID(), expectedRevision: room.revision, type: 'start'})).data.room;
  const command = {commandId: crypto.randomUUID(), expectedRevision: room.revision, type: 'decision', promptId: room.table.promptId,
    response: minimalResponse(room.table.decision)};
  const accepted = await h.request(actor, endpoint, command);
  assert.equal(accepted.status, 200);
  const saved = await h.db.prepare('SELECT * FROM rooms WHERE id = ?').bind(room.id).first();
  // A future window keeps this exhausted fixture stable across a real minute boundary.
  await h.db.prepare('UPDATE replay_budgets SET window_start = ?, request_count = ? WHERE actor_id = ?')
    .bind(Date.now() + 120_000, REPLAY_REQUESTS_PER_MINUTE, actor.id).run();
  await h.restart();
  for (const body of [undefined, command, {...command, commandId: crypto.randomUUID()}]) {
    const limited = await h.request(actor, endpoint, body);
    assert.equal(limited.status, 429);
    assert.equal(limited.data.error.code, 'replay_rate_limited');
    assert.ok(Number(limited.headers.get('retry-after')) >= 1);
    assert.ok(Number(limited.headers.get('retry-after')) <= 60);
    assert.match(limited.headers.get('cache-control'), /no-store/);
    assert.deepEqual(await h.db.prepare('SELECT * FROM rooms WHERE id = ?').bind(room.id).first(), saved);
  }
  assert.equal((await h.request(actor, `${endpoint}?revision=${saved.revision}`)).status, 204);
  assert.equal((await h.request(friend, endpoint)).status, 200);
  const outsider = {id: 'outsider', email: 'outsider@example.com'};
  assert.equal((await h.request(outsider, endpoint)).status, 403);
  assert.equal(await h.db.prepare('SELECT * FROM replay_budgets WHERE actor_id = ?').bind(outsider.id).first(), null);
  await h.db.prepare('UPDATE replay_budgets SET window_start = 0 WHERE actor_id = ?').bind(actor.id).run();
  const recovered = await h.request(actor, endpoint, command);
  assert.equal(recovered.status, 200);
  assert.equal(recovered.data.duplicate, true);
  assert.equal(recovered.data.acceptedRevision, accepted.data.acceptedRevision);
  assert.deepEqual(await h.db.prepare('SELECT * FROM rooms WHERE id = ?').bind(room.id).first(), saved);
});
