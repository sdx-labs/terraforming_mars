import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {engineBuildOptions, root} from '../scripts/engine-build-options.mjs';
import {fixture, findChoice, minimalResponse, titleText} from './helpers.mjs';

// Keep card behavior and the production projection in one bundle. The first
// three tests use accepted six-seat histories; later tests isolate real card
// behavior with controlled hands/decks, not complete legal game strategies.
await mkdir(`${root}/dist`, {recursive: true});
await build({...engineBuildOptions, platform: 'node', packages: 'external',
  stdin: {resolveDir: root, sourcefile: 'history-privacy-fixture.ts', contents: [
    `export {applyInput, replayGame, projectGame} from '${root}/src/engine/index.ts';`,
    ...['InventorsGuild', 'MarsUniversity', 'SearchForLife'].map(name => `export {${name}} from '${root}/vendor/terraforming-mars/src/server/cards/base/${name}.ts';`),
    ...['AcquiredSpaceAgency', 'ValleyTrust'].map(name => `export {${name}} from '${root}/vendor/terraforming-mars/src/server/cards/prelude/${name}.ts';`),
    `export {SellPatentsStandardProject} from '${root}/vendor/terraforming-mars/src/server/cards/base/standardProjects/SellPatentsStandardProject.ts';`,
  ].join('\n')}, outfile: `${root}/dist/history-privacy-fixture.mjs`});
const {applyInput, replayGame, projectGame, InventorsGuild, MarsUniversity, SearchForLife, AcquiredSpaceAgency, ValleyTrust, SellPatentsStandardProject} =
  await import(pathToFileURL(`${root}/dist/history-privacy-fixture.mjs`).href);

const names = cards => cards.map(card => card.name);
const contains = (value, name) => JSON.stringify(value).includes(JSON.stringify(name));
function privateNames(player) {
  return names([...player.cardsInHand, ...player.dealtProjectCards, ...player.dealtCorporationCards,
    ...player.dealtPreludeCards, ...player.preludeCardsInHand, ...player.draftedCards, ...player.draftHand,
    ...(player.pickedCorporationCard ? [player.pickedCorporationCard] : [])]);
}
function assertSixPrivateViews(game, revision) {
  const publicNames = new Set(game.players.flatMap(player => names(player.tableau.asArray())));
  for (const viewer of game.players) {
    const view = projectGame(game, viewer.id, revision);
    const visibleLogs=game.gameLog.filter(log=>log.playerId===undefined||log.playerId===viewer.id);
    assert.equal(view.history.length,visibleLogs.length);
    view.history.forEach((entry,index)=>{
      assert.equal(entry.sequence,index+1);
      assert.equal(entry.visibility,visibleLogs[index].playerId===undefined?'public':'private');
      assert.equal(Object.hasOwn(entry,'timestamp'),false);assert.equal(Object.hasOwn(entry,'playerId'),false);
    });
    const own = new Set(privateNames(viewer));
    assert.equal(view.players.length, 6);
    assert.deepEqual(names(view.hand), names(viewer.cardsInHand));
    assert.ok(view.players.every(player => typeof player.cardsInHand === 'number'));
    for (const other of game.players.filter(player => player !== viewer)) {
      for (const name of privateNames(other)) {
        if (!publicNames.has(name) && !own.has(name)) assert.ok(!contains(view, name), `${viewer.color} received ${other.color}'s private ${name}`);
      }
    }
    for (const key of ['randomState', 'journal', 'drawPile', 'spectatorId', 'requestId', 'pickedCorporationCard']) {
      assert.ok(!JSON.stringify(view).includes(`"${key}"`));
    }
  }
}
function assertPrivateTo(game, owner, cardNames) {
  for (const other of game.players.filter(player => player !== owner)) {
    for (const name of cardNames) assert.ok(!contains(projectGame(game, other.id, 1), name), `${other.color} received private ${name}`);
  }
}
async function advance(manifest, journal, seatId, input) {
  const command = {seatId, input};
  const game = await applyInput(manifest, journal, command);
  journal.push(command);
  return game;
}
async function nextGeneration(drafting) {
  const manifest = fixture({prelude: false, beginner: true, drafting});
  const journal = [];
  let game = await replayGame(manifest, journal);
  while (game.generation === 1) {
    const player = game.players.find(player => player.getWaitingFor());
    const pass = findChoice(projectGame(game, player.id, journal.length).decision,
      prompt => prompt.type === 'option' && titleText(prompt.title) === 'Pass for this generation');
    assert.ok(pass);
    game = await advance(manifest, journal, player.id, pass);
  }
  return {manifest, journal, game};
}

test('six-seat setup keeps submitted corporations, projects, and unplayed Preludes private until their public reveal', async () => {
  const manifest = fixture();
  const journal = [];
  let game = await replayGame(manifest, journal);
  assertSixPrivateViews(game, 0);
  const selectedCorporations = [];
  for (const seat of manifest.seats) {
    const prompt = projectGame(game, seat.id, journal.length).decision;
    const input = minimalResponse(prompt);
    input.responses[2].cards = prompt.options[2].cards.slice(0, 2).map(card => card.name);
    selectedCorporations.push(input.responses[0].cards[0]);
    game = await advance(manifest, journal, seat.id, input);
    assertSixPrivateViews(game, journal.length);
    if (journal.length < 6) {
      for (const other of game.players.filter(player => player.id !== seat.id)) {
        assert.ok(!contains(projectGame(game, other.id, journal.length), selectedCorporations.at(-1)));
      }
    }
  }
  for (const viewer of game.players) {
    for (const name of selectedCorporations) assert.ok(contains(projectGame(game, viewer.id, journal.length).history, name));
  }
  const restored = await replayGame(manifest, journal);
  for (const seat of manifest.seats) assert.deepEqual(projectGame(restored, seat.id, journal.length), projectGame(game, seat.id, journal.length));
});

test('six-seat research reveals purchase counts while offers, kept cards, and discards stay private', async () => {
  let {manifest, journal, game} = await nextGeneration(false);
  assert.equal(game.phase, 'research');
  assertSixPrivateViews(game, journal.length);
  for (const seat of manifest.seats) {
    const view = projectGame(game, seat.id, journal.length);
    const offers = names(view.decision.cards);
    assert.equal(offers.length, 4);
    game = await advance(manifest, journal, seat.id, {type: 'card', cards: offers.slice(0, 2)});
    assertSixPrivateViews(game, journal.length);
    const owner = game.getPlayerById(seat.id);
    for (const name of offers.slice(0, 2)) assert.ok(contains(projectGame(game, seat.id, journal.length).history, name));
    assertPrivateTo(game, owner, offers);
    if (seat.id === 'p-2') {
      const restored = await replayGame(manifest, journal);
      for (const other of manifest.seats) assert.deepEqual(projectGame(restored, other.id, journal.length), projectGame(game, other.id, journal.length));
    }
  }
  assert.equal(game.phase, 'action');
  for (const player of game.players) assert.equal(player.cardsInHand.length, 12);
  for (const viewer of game.players) assert.equal(projectGame(game, viewer.id, journal.length).history.filter(entry => entry.data?.some(item => item.value === 'bought')).length, 6);
});

test('six-seat research drafting exposes only each current packet and own picks at every round and after resume', async () => {
  let {manifest, journal, game} = await nextGeneration(true);
  assert.equal(game.phase, 'drafting');
  const rounds = new Set();
  let choices = 0;
  while (game.phase === 'drafting') {
    rounds.add(game.draftRound);
    assertSixPrivateViews(game, journal.length);
    const player = game.players.find(player => player.getWaitingFor() && !player.getWaitingFor().optional);
    assert.ok(player);
    const beforeRound = game.draftRound;
    const input = minimalResponse(projectGame(game, player.id, journal.length).decision);
    game = await advance(manifest, journal, player.id, input);
    choices++;
    assertSixPrivateViews(game, journal.length);
    if (game.phase === 'drafting' && game.draftRound === beforeRound) {
      const waiting = projectGame(game, player.id, journal.length);
      assert.equal(waiting.decision, null);
      assert.equal(waiting.draftPickSaved, true);
      assert.ok(names(waiting.draftedCards).includes(input.cards[0]));
    }
    if (choices === 7) {
      const restored = await replayGame(manifest, journal);
      for (const seat of manifest.seats) assert.deepEqual(projectGame(restored, seat.id, journal.length), projectGame(game, seat.id, journal.length));
    }
  }
  assert.deepEqual([...rounds], [1, 2, 3]);
  assert.equal(choices, 18);
  assert.equal(game.phase, 'research');
  for (const player of game.players) assert.equal(projectGame(game, player.id, journal.length).decision.cards.length, 4);
  assertSixPrivateViews(game, journal.length);
});

async function cardFixture() {
  const game = await replayGame(fixture({prelude: false, beginner: true}), []);
  for (const player of game.players) player.clearWaitingFor();
  return {game, owner: game.players[0]};
}
const drain = game => game.drainQueue(() => {});
function takePrompt(player) {
  const prompt = player.getWaitingFor();
  assert.ok(prompt);
  player.clearWaitingFor();
  return prompt;
}

test('ordinary draws and Inventors Guild look/buy/discard keep card identities out of all five opponent views', async () => {
  const {game, owner} = await cardFixture();
  owner.drawCard(2);
  const drawn = names(owner.cardsInHand.slice(-2));
  for (const name of drawn) assert.ok(contains(projectGame(game, owner.id, 1).history, name));
  assertPrivateTo(game, owner, drawn);
  const guild = new InventorsGuild();
  for (const buy of [true, false]) {
    guild.action(owner);
    drain(game);
    const prompt = owner.getWaitingFor().toModel(owner);
    assert.equal(prompt.type, 'card');
    const peeked = names(prompt.cards);
    assert.equal(peeked.length, 1);
    assertPrivateTo(game, owner, peeked);
    const moneyBefore = owner.megaCredits;
    takePrompt(owner).process({type: 'card', cards: buy ? peeked : []}, owner);
    drain(game);
    assert.equal(owner.megaCredits, moneyBefore - (buy ? 3 : 0));
    assert.equal(owner.cardsInHand.some(card => card.name === peeked[0]), buy);
    assertPrivateTo(game, owner, peeked);
  }
});

test('Mars University and selling patents reveal the operation without exposing discarded hand identities', async () => {
  const {game, owner} = await cardFixture();
  const university = new MarsUniversity();
  university.onScienceTagAdded(owner, 1);
  drain(game);
  const discarded = owner.cardsInHand[0].name;
  takePrompt(owner).process({type: 'or', index: 0, response: {type: 'card', cards: [discarded]}}, owner);
  drain(game);
  const drawn = owner.cardsInHand.at(-1).name;
  assert.ok(contains(projectGame(game, owner.id, 1).history, discarded));
  assertPrivateTo(game, owner, [discarded, drawn]);
  const sold = owner.cardsInHand[0].name;
  const sale = new SellPatentsStandardProject().action(owner);
  sale.process({type: 'card', cards: [sold]}, owner);
  drain(game);
  assert.ok(!owner.cardsInHand.some(card => card.name === sold));
  assertPrivateTo(game, owner, [sold]);
});

test('Search for Life and tag-filtered Prelude draws preserve their explicitly public reveal history', async () => {
  const {game, owner} = await cardFixture();
  const top = game.projectDeck.drawPile.at(-1).name;
  new SearchForLife().action(owner);
  drain(game);
  assert.ok(game.projectDeck.discardPile.some(card => card.name === top));
  for (const viewer of game.players) assert.ok(contains(projectGame(game, viewer.id, 1).history, top));
  const beforeHand = owner.cardsInHand.length;
  const beforeDiscard = game.projectDeck.discardPile.length;
  new AcquiredSpaceAgency().play(owner);
  drain(game);
  const kept = names(owner.cardsInHand.slice(beforeHand));
  const discarded = names(game.projectDeck.discardPile.slice(beforeDiscard));
  assert.equal(kept.length, 2);
  assert.ok(discarded.length > 0, 'fixture must exercise nonmatching revealed discards');
  for (const viewer of game.players) {
    const history = projectGame(game, viewer.id, 1).history;
    for (const name of [...kept, ...discarded]) assert.ok(contains(history, name), `${viewer.color} lost public reveal ${name}`);
  }
});

test('Valley Trust extra Prelude offers stay private while only the selected Prelude becomes public', async () => {
  const {game, owner} = await cardFixture();
  owner.setWaitingFor(new ValleyTrust().initialAction(owner));
  const offers = names(owner.getWaitingFor().toModel(owner).cards);
  assert.equal(offers.length, 3);
  assertPrivateTo(game, owner, offers);
  takePrompt(owner).process({type: 'card', cards: [offers[0]]}, owner);
  drain(game);
  for (const viewer of game.players) assert.ok(contains(projectGame(game, viewer.id, 1).history, offers[0]));
  assertPrivateTo(game, owner, offers.slice(1));
});
