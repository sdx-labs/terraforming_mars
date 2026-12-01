import test from 'node:test';
import assert from 'node:assert/strict';
import {applyInput, createManifest, projectGame, replayGame} from '../dist/engine.mjs';
import {fixture, findChoice, minimalResponse, titleText} from './helpers.mjs';

test('six seats receive distinct base + Corporate Era + Prelude offers', async () => {
  const manifest = fixture();
  const game = await replayGame(manifest, []);
  assert.equal(game.players.length, 6);
  const views = manifest.seats.map(s => projectGame(game, s.id, 0));
  for (const view of views) {
    assert.equal(view.players.length, 6);
    assert.equal(view.game.extendedTable, true);
    assert.equal(view.offers.projects.length, 10);
    assert.equal(view.offers.corporations.length, 2);
    assert.equal(view.offers.preludes.length, 4);
    assert.equal(view.decision.type, 'initialCards');
  }
  for (const [kind, count] of [['projects', 60], ['corporations', 12], ['preludes', 24]]) {
    assert.equal(new Set(views.flatMap(v => v.offers[kind].map(c => c.name))).size, count);
  }
  assert.equal(game.projectDeck.drawPile.length + 60, 215);
  assert.equal(game.corporationDeck.drawPile.length + 12, 17);
  assert.equal(game.preludeDeck.drawPile.length + 24, 35);
});

test('each projection excludes every other seat’s private offers and the recovery state', async () => {
  const manifest = fixture();
  const game = await replayGame(manifest, []);
  for (const seat of manifest.seats) {
    const view = projectGame(game, seat.id, 0);
    const encoded = JSON.stringify(view);
    for (const other of game.players.filter(p => p.id !== seat.id)) {
      for (const card of [...other.dealtProjectCards, ...other.dealtPreludeCards, ...other.dealtCorporationCards]) {
        assert.ok(!encoded.includes(JSON.stringify(card.name)), `${seat.id} can see ${other.id}'s ${card.name}`);
      }
    }
    for (const secret of ['randomState', 'spectatorId', 'requestId', 'drawPile', 'journal', 'pickedCorporationCard']) {
      assert.ok(!encoded.includes(`"${secret}"`));
    }
  }
});

test('six-player turn order and production advance without skipping the sixth seat', async () => {
  const manifest = fixture({prelude: false, beginner: true});
  const journal = [];
  let game = await replayGame(manifest, journal);
  const passed = [];
  for (let n = 0; n < 30 && game.generation === 1; n++) {
    const player = game.players.find(p => p.getWaitingFor());
    assert.ok(player, 'a player must be able to act');
    const prompt = player.getWaitingFor().toModel(player);
    const pass = findChoice(prompt, p => p.type === 'option' && titleText(p.title) === 'Pass for this generation');
    const input = pass ?? minimalResponse(prompt);
    if (pass) passed.push(player.color);
    const command = {seatId: player.id, input};
    game = await applyInput(manifest, journal, command);
    journal.push(command);
  }
  assert.deepEqual(passed, manifest.seats.map(s => s.color));
  assert.equal(game.generation, 2);
  assert.equal(game.first.color, 'green');
  for (const player of game.players) assert.equal(player.megaCredits, 62);
  assert.equal(game.phase, 'research');
  assert.equal(game.players.filter(p => p.getWaitingFor()).length, 6);
});

test('replay resumes the second ocean choice of Great Aquifer exactly', async () => {
  const manifest = fixture();
  const journal = [];
  let game = await replayGame(manifest, journal);
  for (const seat of manifest.seats) {
    const prompt = projectGame(game, seat.id, journal.length).decision;
    const command = {seatId: seat.id, input: minimalResponse(prompt)};
    game = await applyInput(manifest, journal, command);
    journal.push(command);
  }
  let foundFirstOcean = false;
  for (let n = 0; n < 10; n++) {
    const player = game.players.find(p => p.getWaitingFor());
    assert.equal(player.id, 'p-0');
    const prompt = player.getWaitingFor().toModel(player);
    const command = {seatId: player.id, input: minimalResponse(prompt)};
    if (prompt.type === 'space') foundFirstOcean = true;
    game = await applyInput(manifest, journal, command);
    journal.push(command);
    if (foundFirstOcean) break;
  }
  assert.ok(foundFirstOcean);
  assert.equal(game.board.getOceanSpaces().length, 1);
  assert.equal(projectGame(game, 'p-0', journal.length).decision.type, 'space');
  assert.equal(projectGame(game, 'p-0', journal.length).actionContext, undefined, 'a follow-up ocean choice is not a new turn menu');
  assert.deepEqual(projectGame(game, 'p-0', journal.length).resolutionContext, {
    sources: [{kind: 'cardPlay', name: 'Great Aquifer'}], confirmedChoices: 2,
    lastSpace: journal.at(-1).input.spaceId,
  });
  for (const seat of manifest.seats.slice(1)) assert.equal(projectGame(game, seat.id, journal.length).resolutionContext, undefined);
  const restored = await replayGame(JSON.parse(JSON.stringify(manifest)), JSON.parse(JSON.stringify(journal)));
  for (const seat of manifest.seats) assert.deepEqual(projectGame(restored, seat.id, journal.length), projectGame(game, seat.id, journal.length));
  const command = {seatId: 'p-0', input: minimalResponse(projectGame(restored, 'p-0', journal.length).decision)};
  const continued = await applyInput(manifest, journal, command);
  assert.equal(continued.board.getOceanSpaces().length, 2);
  assert.equal(continued.players[0].terraformRating, 22);
  assert.equal(projectGame(continued, 'p-0', journal.length + 1).resolutionContext, undefined, 'the next Prelude is a separate effect');
});

test('rejected input cannot alter the accepted recovery history', async () => {
  const manifest = fixture();
  const game = await replayGame(manifest, []);
  const before = projectGame(game, 'p-0', 0);
  const input = minimalResponse(before.decision);
  input.responses[2].cards = ['not a card'];
  await assert.rejects(applyInput(manifest, [], {seatId: 'p-0', input}));
  assert.deepEqual(projectGame(await replayGame(manifest, []), 'p-0', 0), before);
});

test('unsupported seat counts and impossible deal configurations fail before setup', () => {
  const manifest = fixture();
  assert.throws(() => createManifest([...manifest.seats, {...manifest.seats[0], id: 'p-6'}], manifest.settings, 'g-test'), /one to six/);
  assert.throws(() => createManifest(manifest.seats, {...manifest.settings, corporateEra: false, prelude: false}, 'g-test'), /distinct corporation/);
  assert.throws(() => createManifest([...manifest.seats.slice(0, 5), manifest.seats[0]], manifest.settings, 'g-test'), /unique/);
});

test('history includes public and own messages while removing other private messages and timestamps', async () => {
  const game = await replayGame(fixture(), []);
  for (const player of game.players) game.log('private marker ${0}', b => b.string(`secret-${player.id}`), {reservedFor: player});
  game.log('A public marker');
  for (const player of game.players) {
    const history = projectGame(game, player.id, 1).history;
    const encoded = JSON.stringify(history);
    assert.ok(encoded.includes(`secret-${player.id}`));
    assert.ok(encoded.includes('A public marker'));
    for (const other of game.players.filter(p => p.id !== player.id)) assert.ok(!encoded.includes(`secret-${other.id}`));
    assert.ok(!encoded.includes('timestamp'));
    assert.ok(!encoded.includes('playerId'));
  }
});

test('six beginner corporations use independent ten-card hands, 42 M€, and base production', async () => {
  const manifest = fixture({prelude: false, beginner: true});
  manifest.settings.corporateEra = false;
  const game = await replayGame(manifest, []);
  assert.equal(game.phase, 'action');
  const cards = [];
  for (const player of game.players) {
    assert.equal(player.megaCredits, 42);
    assert.equal(player.cardsInHand.length, 10);
    assert.deepEqual(player.production.asUnits(), {megacredits: 1, steel: 1, titanium: 1, plants: 1, energy: 1, heat: 1});
    assert.equal(player.dealtCorporationCards.length, 0);
    assert.ok(player.tableau.has('Beginner Corporation'));
    cards.push(...player.cardsInHand.map(c => c.name));
  }
  assert.equal(new Set(cards).size, 60);
  assert.equal(game.projectDeck.drawPile.length, 137 - 60);
  assert.throws(() => fixture({count: 1, prelude: false, beginner: true}), /Solo play/);
});

test('mixed beginner and regular seats stay in research until corporation selection finishes', async () => {
  const manifest = fixture({prelude: false, beginner: true});
  manifest.seats[5].beginner = false;
  let game = await replayGame(manifest, []);
  assert.equal(game.phase, 'research');
  assert.equal(game.players.filter(player => player.getWaitingFor()).length, 1);
  assert.equal(projectGame(game, 'p-5', 0).decision.type, 'initialCards');
  const command = {seatId: 'p-5', input: minimalResponse(projectGame(game, 'p-5', 0).decision)};
  game = await applyInput(manifest, [], command);
  assert.equal(game.phase, 'action');
  assert.equal(game.players[0].cardsInHand.length, 10);
  assert.equal(game.players[0].megaCredits, 42);
});
