import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {drizzle} from 'drizzle-orm/d1';
import {migrate} from 'drizzle-orm/d1/migrator';
import {readMigrationFiles} from 'drizzle-orm/migrator';
import {Miniflare} from 'miniflare';
import {minimalResponse} from './helpers.mjs';

const migrationsFolder = path.resolve('dist/.openai/drizzle');

async function tree(directory) {
  const files = [];
  for (const item of await readdir(directory, {withFileTypes: true})) {
    if (item.isDirectory()) {
      for (const child of await tree(path.join(directory, item.name))) files.push(path.join(item.name, child));
    } else files.push(item.name);
  }
  return files.sort();
}

test('Sites artifact preserves the D1 declaration and complete generated migration history', async () => {
  const hosting = JSON.parse(await readFile('dist/.openai/hosting.json', 'utf8'));
  assert.equal(hosting.project_id, 'appgprj_6b0d9e90cdfc819189d70e26ce2587ce');
  assert.equal(hosting.d1, 'DB');
  assert.equal(hosting.r2, null);
  assert.equal(hosting.static, undefined);
  assert.deepEqual(await readFile('dist/.openai/hosting.json'), await readFile('.openai/hosting.json'));
  const sources = await tree('drizzle');
  assert.deepEqual(await tree(migrationsFolder), sources);
  assert.ok(sources.includes('meta/_journal.json'));
  assert.ok(sources.some(file => /meta\/.+_snapshot\.json$/.test(file)));
  for (const file of sources) {
    assert.deepEqual(await readFile(path.join(migrationsFolder, file)), await readFile(path.join('drizzle', file)), file);
  }
  // Drizzle's own reader validates that each journal entry has its SQL file.
  const migrations = readMigrationFiles({migrationsFolder});
  assert.ok(migrations.length > 0);
  assert.ok(migrations.every(migration => migration.sql.length > 0));
});

test('packaged migrations support six-seat Worker writes, schema compatibility, and restart', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'mars-migrations-'));
  const options = {modules: true, scriptPath: path.resolve('dist/server/index.js'), compatibilityDate: '2026-01-01', cf: false,
    d1Databases: {DB: 'migrated-game', BASELINE: 'legacy-schema'}, d1Persist: directory};
  let worker = new Miniflare(options);
  let db = await worker.getD1Database('DB');
  t.after(async () => {await worker.dispose(); await rm(directory, {recursive: true, force: true});});
  assert.deepEqual((await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('rooms', 'replay_budgets')").all()).results, []);
  await migrate(drizzle(db), {migrationsFolder});

  const baseline = await worker.getD1Database('BASELINE');
  await baseline.exec((await readFile('db/schema.sql', 'utf8')).replaceAll('\n', ' '));
  for (const table of ['rooms', 'replay_budgets']) {
    const info = async connection => (await connection.prepare(`PRAGMA table_info(${table})`).all()).results
      .map(column => ({...column, type: column.type.toUpperCase()}));
    assert.deepEqual(await info(db), await info(baseline), table);
  }

  const actors = Array.from({length: 6}, (_, index) => ({id: `migration-player-${index}`, email: `migration-player-${index}@example.com`}));
  async function request(actor, endpoint, body) {
    const response = await worker.dispatchFetch(`https://mars.example${endpoint}`, {method: body === undefined ? 'GET' : 'POST',
      headers: {'oai-authenticated-user-id': actor.id, 'oai-authenticated-user-email': actor.email,
        ...(body === undefined ? {} : {origin: 'https://mars.example', 'content-type': 'application/json'})},
      ...(body === undefined ? {} : {body: JSON.stringify(body)})});
    const payload = await response.json();
    assert.equal(response.status, 200, JSON.stringify(payload));
    return payload;
  }
  let room = (await request(actors[0], '/api/rooms', {commandId: crypto.randomUUID(), title: 'Migrated six-seat table', name: 'Host',
    settings: {prelude: true, corporateEra: true}, invites: actors.slice(1).map((actor, index) => ({name: `Friend ${index + 1}`, email: actor.email}))})).room;
  const endpoint = `/api/rooms/${room.id}`;
  for (const actor of actors.slice(1)) {
    room = (await request(actor, endpoint, {commandId: crypto.randomUUID(), expectedRevision: room.revision, type: 'join'})).room;
  }
  room = (await request(actors[0], endpoint, {commandId: crypto.randomUUID(), expectedRevision: room.revision, type: 'start'})).room;
  const command = {commandId: crypto.randomUUID(), expectedRevision: room.revision, type: 'decision', promptId: room.table.promptId,
    response: minimalResponse(room.table.decision)};
  const accepted = await request(actors[0], endpoint, command);
  const saved = await db.prepare('SELECT * FROM rooms WHERE id = ?').bind(room.id).first();
  assert.equal(JSON.parse(saved.document).journal.length, 1);
  const budget = await db.prepare('SELECT * FROM replay_budgets WHERE actor_id = ?').bind(actors[0].id).first();
  // Starting and deciding may straddle the budget's UTC minute boundary.
  assert.ok(budget.request_count === 1 || budget.request_count === 2);

  // A migration rerun must recognize its history and leave application data intact.
  await migrate(drizzle(db), {migrationsFolder});
  assert.deepEqual(await db.prepare('SELECT * FROM rooms WHERE id = ?').bind(room.id).first(), saved);
  await worker.dispose();
  worker = new Miniflare(options);
  db = await worker.getD1Database('DB');
  const retry = await request(actors[0], endpoint, command);
  assert.equal(retry.duplicate, true);
  assert.equal(retry.acceptedRevision, accepted.acceptedRevision);
  assert.deepEqual(retry.room.table, accepted.room.table);
  assert.deepEqual(await db.prepare('SELECT * FROM rooms WHERE id = ?').bind(room.id).first(), saved);
  for (const actor of actors.slice(1)) {
    const resumed = (await request(actor, endpoint)).room;
    assert.equal(resumed.playerCount, 6);
    assert.equal(resumed.seats.filter(seat => seat.yours).length, 1);
    assert.equal(resumed.table.players.length, 6);
  }
});
