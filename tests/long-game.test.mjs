import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {applyInput, projectGame, replayGame} from '../dist/engine.mjs';
import {fixture, titleText} from './helpers.mjs';

const zeroUnits = {megacredits: 0, steel: 0, titanium: 0, plants: 0, energy: 0, heat: 0};
const zeroPayment = {megacredits: 0, steel: 0, titanium: 0, plants: 0, heat: 0, microbes: 0, floaters: 0, lunaArchivesScience: 0, spireScience: 0, seeds: 0, auroraiData: 0, graphene: 0, kuiperAsteroids: 0};

function payment(amount, prompt, player) {
  const credits = Math.min(player.megaCredits, amount);
  const result = {...zeroPayment, megacredits: credits};
  let remaining = amount - credits;
  for (const [key, value] of [['heat', 1], ['steel', player.getSteelValue()], ['titanium', player.getTitaniumValue()]]) {
    if (!prompt.paymentOptions?.[key] || remaining <= 0) continue;
    result[key] = Math.min(player[key] - (prompt.reserveUnits?.[key] ?? 0), Math.ceil(remaining / value));
    remaining -= result[key] * value;
  }
  assert.ok(remaining <= 0, `fixture cannot pay ${amount} M€ for ${titleText(prompt.title)}`);
  return result;
}

function pickProject(prompt, player, game, finish) {
  const cards = prompt.cards.filter(c => !c.isDisabled && c.calculatedCost <= player.megaCredits);
  if (titleText(prompt.title) !== 'Standard projects') return cards[0];
  if (!finish) return undefined;
  const targets = [
    ...(game.board.getOceanSpaces().length < 9 ? ['Aquifer'] : []),
    ...(game.getOxygenLevel() < 14 ? ['Greenery'] : []),
    ...(game.getTemperature() < 8 ? ['Asteroid:SP'] : []),
  ];
  return cards.find(c => targets.includes(c.name));
}

function respond(prompt, player, game, finish) {
  const title = titleText(prompt.title);
  switch (prompt.type) {
    case 'initialCards': return {type: 'initialCards', responses: prompt.options.map(option => option.type === 'card' && option.min === 0
      ? {type: 'card', cards: option.cards.slice(0, 6).map(c => c.name)} : respond(option, player, game, finish))};
    case 'and': return {type: 'and', responses: prompt.options.map(option => respond(option, player, game, finish))};
    case 'or': {
      const options = prompt.options;
      let index = options.findIndex(o => titleText(o.title).startsWith('Take first action'));
      if (index < 0 && game.phase === 'action') index = options.findIndex(o => o.type === 'projectCard' && pickProject(o, player, game, finish));
      if (index < 0 && game.phase === 'action') index = options.findIndex(o => o.type === 'card' && o.selectBlueCardAction && o.cards.some(c => !c.isDisabled));
      if (index < 0 && game.phase === 'action' && finish) index = options.findIndex(o => /Convert .* (plants|heat)/i.test(titleText(o.title)));
      if (index < 0 && game.phase === 'action') index = options.findIndex(o => titleText(o.title) === 'Pass for this generation');
      if (index < 0) index = 0;
      return {type: 'or', index, response: respond(options[index], player, game, finish)};
    }
    case 'option': return {type: 'option'};
    case 'card': {
      const available = prompt.cards.filter(c => !c.isDisabled);
      const count = game.phase === 'research' && prompt.min === 0
        ? Math.min(2, prompt.max, Math.floor(player.megaCredits / player.cardCost)) : prompt.min;
      return {type: 'card', cards: available.slice(0, count).map(c => c.name)};
    }
    case 'projectCard': {
      const card = pickProject(prompt, player, game, finish);
      assert.ok(card, `fixture has no affordable project for ${title}`);
      return {type: 'projectCard', card: card.name, payment: payment(card.calculatedCost, prompt, player)};
    }
    case 'payment': return {type: 'payment', payment: payment(prompt.amount, prompt, player)};
    case 'space': return {type: 'space', spaceId: prompt.spaces[0]};
    case 'player': return {type: 'player', player: prompt.players.find(color => color !== player.color) ?? prompt.players[0]};
    case 'amount': return {type: 'amount', amount: prompt.min};
    case 'resource': return {type: 'resource', resource: prompt.include[0]};
    case 'resources': return {type: 'resources', units: {...zeroUnits, megacredits: prompt.count}};
    case 'productionToLose': {
      const units = {...zeroUnits};
      let remaining = prompt.payProduction.cost;
      for (const key of Object.keys(units)) {
        const available = prompt.payProduction.units[key] + (key === 'megacredits' ? 5 : 0);
        units[key] = Math.min(Math.max(0, available), remaining);
        remaining -= units[key];
      }
      assert.equal(remaining, 0);
      return {type: 'productionToLose', units};
    }
    default: throw new Error(`Unsupported long-game fixture prompt ${prompt.type}: ${title}`);
  }
}

let gamePromise;
function longGame() {
  return gamePromise ??= (async () => {
    const manifest = fixture({drafting: true});
    manifest.gameId = 'g-long_game_fixture_2026';
    const game = await replayGame(manifest, []);
    const journal = [];
    const promptTypes = new Set();
    while (game.phase !== 'end' && journal.length < 1600) {
      const player = game.players.find(p => p.getWaitingFor() && !p.getWaitingFor().optional);
      assert.ok(player, `missing required decision in ${game.phase}`);
      const prompt = player.getWaitingFor().toModel(player);
      promptTypes.add(prompt.type);
      const input = respond(prompt, player, game, journal.length >= 650);
      try {player.process(structuredClone(input));} catch (error) {
        throw new Error(`Long-game fixture failed at input ${journal.length}, generation ${game.generation}, ${player.color}, ${prompt.type} ${titleText(prompt.title)}; ${JSON.stringify(input)}`, {cause: error});
      }
      await Promise.resolve();
      journal.push({seatId: player.id, input});
    }
    assert.equal(game.phase, 'end', `fixture exceeded ${journal.length} accepted inputs`);
    assert.ok(journal.length > 500, 'long game must actually exceed 500 accepted decisions');
    return {manifest, game, journal, promptTypes};
  })();
}

test('six-player card-playing long game exceeds 500 decisions and replays to identical final views', async t => {
  const {manifest, game, journal, promptTypes} = await longGame();
  const start = performance.now();
  const restored = await replayGame(manifest, journal);
  const elapsed = performance.now() - start;
  for (const player of game.players) assert.deepEqual(projectGame(restored, player.id, journal.length), projectGame(game, player.id, journal.length));
  const projectCount = game.players.reduce((sum, p) => sum + p.playedCards.filter(c => c.type !== 'corporation' && c.type !== 'prelude').length, 0);
  assert.ok(projectCount > 30, `expected substantial project play, saw ${projectCount}`);
  assert.ok(game.generation >= 6);
  assert.ok(promptTypes.has('space'));
  t.diagnostic(JSON.stringify({decisions: journal.length, generations: game.generation, projectCount, promptTypes: [...promptTypes], journalBytes: Buffer.byteLength(JSON.stringify(journal)), nodeReplayMs: +elapsed.toFixed(1)}));
});

test('600-decision history: Worker private reads, failed input, accepted input, and retry preserve the recovery record', async t => {
  const {manifest, journal} = await longGame();
  const prefix = journal.slice(0, 600);
  const game = await replayGame(manifest, prefix);
  const actors = manifest.seats.map((seat, i) => ({id: `long-game-account-${i}`, email: `long-game-${i}@example.com`, seatId: seat.id}));
  const room = {
    version: 1, title: 'Long game fixture', hostId: actors[0].id, createdAt: manifest.createdAt,
    creationHash: '0'.repeat(64), settings: manifest.settings,
    seats: manifest.seats.map((seat, i) => ({...seat, userId: actors[i].id, email: actors[i].email})),
    manifest, journal: prefix,
    receipts: prefix.map((command, i) => ({actor: actors.find(a => a.seatId === command.seatId).id, id: `historic_${String(i).padStart(16, '0')}`, hash: '0'.repeat(64), revision: i + 1})),
    paused: false, archived: false,
  };
  const worker = new Miniflare({modules: true, scriptPath: path.resolve('dist/server/index.js'), compatibilityDate: '2026-01-01', cf: false, d1Databases: {DB: 'long-game-fixture'}});
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB');
  await db.exec((await readFile('db/schema.sql', 'utf8')).replaceAll('\n', ' '));
  // Seed a test database with an engine-validated history, equivalent to restoring
  // an existing saved table. This does not add a production test endpoint.
  await db.prepare('INSERT INTO rooms (id, revision, document, audience, updated_at) VALUES (?, ?, ?, ?, ?)')
    .bind(manifest.gameId, 600, JSON.stringify(room), JSON.stringify(actors.map(a => `user:${a.id}`)), manifest.createdAt).run();
  const url = `https://long-game.example/api/rooms/${manifest.gameId}`;
  const request = async (actor, body, suffix = '') => {
    const headers = {'oai-authenticated-user-id': actor.id, 'oai-authenticated-user-email': actor.email};
    if (body) Object.assign(headers, {'content-type': 'application/json', origin: 'https://long-game.example'});
    const start = performance.now();
    const response = await worker.dispatchFetch(url + suffix, {headers, method: body ? 'POST' : 'GET', ...(body ? {body: JSON.stringify(body)} : {})});
    const data = response.status === 204 ? null : await response.json();
    return {status: response.status, data, elapsed: performance.now() - start};
  };
  const readTimes = [];
  for (const actor of actors) {
    const result = await request(actor);
    readTimes.push(result.elapsed);
    assert.equal(result.status, 200);
    assert.deepEqual(result.data.room.table, {...JSON.parse(JSON.stringify(projectGame(game, actor.seatId, 600))), decisionSequence: prefix.filter(input => input.seatId === actor.seatId).length});
    assert.equal(result.data.room.table.players.filter(p => p.score !== undefined).length, 1, 'unrevealed opponents have no VP breakdown');
    const encoded = JSON.stringify(result.data.room);
    for (const key of ['randomState', 'journal', 'receipts', 'drawPile', 'creationHash', 'userId']) assert.ok(!encoded.includes(`"${key}"`));
    // The current private card state must not appear as another seat's hand or offer.
    assert.deepEqual(result.data.room.table.hand.map(c => c.name), game.getPlayerById(actor.seatId).cardsInHand.map(c => c.name));
    assert.ok(result.data.room.table.players.every(p => typeof p.cardsInHand === 'number'));
  }
  const unchanged = await request(actors[0], undefined, '?revision=600');
  assert.equal(unchanged.status, 204);
  assert.equal((await request({id: 'not-a-member', email: 'outsider@example.com'}, undefined, '?revision=600')).status, 403);
  const bursts = [];
  for (let i = 0; i < 3; i++) {
    const start = performance.now();
    const responses = await Promise.all(actors.map(actor => request(actor)));
    assert.ok(responses.every(r => r.status === 200 && r.data.room.revision === 600));
    for (const [index, result] of responses.entries()) {
      assert.equal(result.data.room.table.seatId, actors[index].seatId);
      assert.deepEqual(result.data.room.table.hand.map(c => c.name), game.getPlayerById(actors[index].seatId).cardsInHand.map(c => c.name));
    }
    bursts.push(performance.now() - start);
  }

  const next = journal[600];
  const actor = actors.find(a => a.seatId === next.seatId);
  const bad = {commandId: crypto.randomUUID(), expectedRevision: 600, type: 'decision', promptId: `600:${next.seatId}`, response: {type: 'card', cards: ['Invalid long-game choice']}};
  const before = await db.prepare('SELECT revision, document FROM rooms WHERE id = ?').bind(manifest.gameId).first();
  const rejected = await request(actor, bad);
  assert.equal(rejected.status, 422);
  assert.deepEqual(await db.prepare('SELECT revision, document FROM rooms WHERE id = ?').bind(manifest.gameId).first(), before);
  const command = {...bad, commandId: crypto.randomUUID(), response: next.input};
  const accepted = await request(actor, command);
  assert.equal(accepted.status, 200);
  assert.equal(accepted.data.acceptedRevision, 601);
  const expected = await applyInput(manifest, prefix, next);
  assert.deepEqual(accepted.data.room.table, {...JSON.parse(JSON.stringify(projectGame(expected, actor.seatId, 601))), decisionSequence: prefix.filter(input => input.seatId === actor.seatId).length + 1});
  const retry = await request(actor, command);
  assert.equal(retry.status, 200);
  assert.equal(retry.data.duplicate, true);
  assert.equal(retry.data.acceptedRevision, 601);
  const saved = await db.prepare('SELECT revision, document FROM rooms WHERE id = ?').bind(manifest.gameId).first();
  assert.equal(saved.revision, 601);
  assert.equal(JSON.parse(saved.document).journal.length, 601);
  assert.equal(JSON.parse(saved.document).receipts.length, 601);
  assert.equal((await request(actor, {...command, commandId: crypto.randomUUID()})).status, 409);
  t.diagnostic(JSON.stringify({prefixDecisions: 600, storedBytes: Buffer.byteLength(before.document), workerReadWallMs: readTimes.map(v => +v.toFixed(1)), sixReadBurstWallMs: bursts.map(v => +v.toFixed(1)), unchangedPollWallMs: +unchanged.elapsed.toFixed(1), failedInputWallMs: +rejected.elapsed.toFixed(1), acceptedInputWallMs: +accepted.elapsed.toFixed(1), duplicateRetryWallMs: +retry.elapsed.toFixed(1)}));
});

test('submitted draft picks reject repeated commands without save growth, then unlock next round', async t => {
  const {manifest, journal} = await longGame();
  let prefixLength;
  let game;
  // Find a real draft checkpoint, not a manually installed input.
  for (let n = 1; n < journal.length; n++) {
    if (journal[n].input.type !== 'card') continue;
    const candidate = await replayGame(manifest, journal.slice(0, n));
    if (candidate.phase === 'drafting' && candidate.players.some(p => p.getWaitingFor()?.optional)) {
      prefixLength = n;
      game = candidate;
      break;
    }
  }
  assert.ok(game);
  const prefix = journal.slice(0, prefixLength);
  const player = game.players.find(p => p.getWaitingFor()?.optional);
  const required = game.players.filter(p => p.getWaitingFor() && !p.getWaitingFor().optional);
  const round = game.draftRound;
  assert.equal(required.length, 5);
  const actors = manifest.seats.map((seat, i) => ({id: `repick-account-${i}`, email: `repick-${i}@example.com`, seatId: seat.id}));
  const room = {version: 1, title: 'Draft lock fixture', hostId: actors[0].id, createdAt: manifest.createdAt,
    creationHash: '0'.repeat(64), settings: manifest.settings,
    seats: manifest.seats.map((seat, i) => ({...seat, userId: actors[i].id, email: actors[i].email})),
    manifest, journal: prefix, receipts: [], paused: false, archived: false};
  const worker = new Miniflare({modules: true, scriptPath: path.resolve('dist/server/index.js'), compatibilityDate: '2026-01-01', cf: false, d1Databases: {DB: 'repick-fixture'}});
  t.after(() => worker.dispose());
  const db = await worker.getD1Database('DB');
  await db.exec((await readFile('db/schema.sql', 'utf8')).replaceAll('\n', ' '));
  await db.prepare('INSERT INTO rooms (id, revision, document, audience, updated_at) VALUES (?, ?, ?, ?, ?)')
    .bind(manifest.gameId, prefixLength, JSON.stringify(room), JSON.stringify(actors.map(a => `user:${a.id}`)), manifest.createdAt).run();
  const request = async (seatId, body) => {
    const actor = actors.find(a => a.seatId === seatId);
    const headers = {'oai-authenticated-user-id': actor.id, 'oai-authenticated-user-email': actor.email};
    if (body) Object.assign(headers, {'content-type': 'application/json', origin: 'https://long-game.example'});
    const response = await worker.dispatchFetch(`https://long-game.example/api/rooms/${manifest.gameId}`, {headers, method: body ? 'POST' : 'GET', ...(body ? {body: JSON.stringify(body)} : {})});
    return {status: response.status, data: await response.json()};
  };
  const initial = await request(player.id);
  assert.equal(initial.status, 200);
  assert.equal(initial.data.room.table.draftPickSaved, true);
  assert.equal(initial.data.room.table.decision, null);
  assert.equal(initial.data.room.table.promptId, null);
  const before = await db.prepare('SELECT revision, document FROM rooms WHERE id = ?').bind(manifest.gameId).first();
  const available = player.getWaitingFor().toModel(player).cards.find(c => !c.isDisabled).name;
  for (let i = 0; i < 32; i++) {
    const result = await request(player.id, {commandId: crypto.randomUUID(), expectedRevision: prefixLength, type: 'decision', promptId: `${prefixLength}:${player.id}`, response: {type: 'card', cards: [available]}});
    assert.equal(result.status, 422, 'fresh command IDs cannot bypass the locked draft pick');
  }
  assert.deepEqual(await db.prepare('SELECT revision, document FROM rooms WHERE id = ?').bind(manifest.gameId).first(), before);
  for (const other of required) {
    const current = (await request(other.id)).data.room;
    const selected = current.table.decision.cards.find(c => !c.isDisabled).name;
    const result = await request(other.id, {commandId: crypto.randomUUID(), expectedRevision: current.revision, type: 'decision', promptId: current.table.promptId, response: {type: 'card', cards: [selected]}});
    assert.equal(result.status, 200);
  }
  const unlocked = (await request(player.id)).data.room;
  assert.equal(unlocked.revision, prefixLength + 5);
  assert.equal(unlocked.table.draftPickSaved, false);
  assert.equal(unlocked.table.decision.type, 'card');
  const afterOthers = await db.prepare('SELECT document FROM rooms WHERE id = ?').bind(manifest.gameId).first();
  const recovered = await replayGame(manifest, JSON.parse(afterOthers.document).journal);
  assert.equal(recovered.draftRound, round + 1);
  const result = await request(player.id, {commandId: crypto.randomUUID(), expectedRevision: unlocked.revision, type: 'decision', promptId: unlocked.table.promptId, response: {type: 'card', cards: [unlocked.table.decision.cards.find(c => !c.isDisabled).name]}});
  assert.equal(result.status, 200);
  const saved = await db.prepare('SELECT revision, document FROM rooms WHERE id = ?').bind(manifest.gameId).first();
  assert.equal(saved.revision, prefixLength + 6);
  assert.equal(JSON.parse(saved.document).journal.length, prefixLength + 6);
  assert.equal(JSON.parse(saved.document).receipts.length, 6);
  t.diagnostic('32 fresh repick commands rejected with byte-for-byte unchanged save; five required picks advance the round and the locked seat can pick again.');
});
