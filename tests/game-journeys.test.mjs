import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {projectGame, replayGame} from '../dist/engine.mjs';
import {fixture, minimalResponse, titleText} from './helpers.mjs';

const emptyPayment = {auroraiData: 0, floaters: 0, heat: 0, lunaArchivesScience: 0, spireScience: 0, megacredits: 0, microbes: 0, seeds: 0, steel: 0, titanium: 0, graphene: 0, kuiperAsteroids: 0, plants: 0};

function responseFor(prompt, game, terraform) {
  if (prompt.type === 'or') {
    const options = prompt.options;
    let index = options.findIndex(o => titleText(o.title).startsWith('Take first action'));
    if (index < 0 && terraform && game.phase === 'action') {
      index = options.findIndex(o => o.type === 'projectCard' && titleText(o.title) === 'Standard projects' && standardCard(o, game));
    }
    if (index < 0 && game.phase === 'action') index = options.findIndex(o => titleText(o.title) === 'Pass for this generation');
    if (index < 0) index = 0;
    return {type: 'or', index, response: responseFor(options[index], game, terraform)};
  }
  if (prompt.type === 'projectCard') {
    const card = standardCard(prompt, game);
    assert.ok(card, 'the journey only spends credits on eligible terraforming standard projects');
    return {type: 'projectCard', card: card.name, payment: {...emptyPayment, megacredits: card.calculatedCost}};
  }
  return minimalResponse(prompt);
}

function standardCard(prompt, game) {
  const targets = [
    ...(game.board.getOceanSpaces().length < 9 ? ['Aquifer'] : []),
    ...(game.getOxygenLevel() < 14 ? ['Greenery'] : []),
    ...(game.getTemperature() < 8 ? ['Asteroid:SP'] : []),
  ];
  return prompt.cards.find(c => targets.includes(c.name) && !c.isDisabled && c.calculatedCost <= game.activePlayer.megaCredits);
}

async function playJourney(manifest, terraform, maxCommands = 1200) {
  const game = await replayGame(manifest, []);
  const journal = [];
  const seenSeats = new Set();
  const seenPrompts = new Set();
  while (game.phase !== 'end' && journal.length < maxCommands) {
    const player = game.players.find(p => p.getWaitingFor() && !p.getWaitingFor().optional);
    assert.ok(player, `no decision at ${game.phase}, generation ${game.generation}`);
    const prompt = player.getWaitingFor().toModel(player);
    seenPrompts.add(prompt.type);
    seenSeats.add(player.id);
    const command = {seatId: player.id, input: responseFor(prompt, game, terraform)};
    player.process(structuredClone(command.input));
    await Promise.resolve();
    journal.push(command);
  }
  assert.equal(game.phase, 'end', `did not finish after ${journal.length} commands`);
  const started = performance.now();
  const restored = await replayGame(JSON.parse(JSON.stringify(manifest)), JSON.parse(JSON.stringify(journal)));
  const replayMs = performance.now() - started;
  for (const seat of manifest.seats) assert.deepEqual(projectGame(restored, seat.id, journal.length), projectGame(game, seat.id, journal.length));
  return {game, journal, replayMs, seenSeats, seenPrompts};
}

test('complete six-player Prelude game reaches final scoring and replays the same result', async t => {
  const result = await playJourney(fixture(), true);
  const {game, journal, replayMs} = result;
  assert.equal(result.seenSeats.size, 6);
  assert.equal(game.getOxygenLevel(), 14);
  assert.equal(game.getTemperature(), 8);
  assert.equal(game.board.getOceanSpaces().length, 9);
  for (const p of game.players) {
    const score = p.getVictoryPoints();
    assert.ok(Number.isInteger(score.total));
    assert.ok(score.total >= p.terraformRating);
  }
  const view = projectGame(game, 'p-5', journal.length);
  assert.ok(view.players.every(p => typeof p.score.total === 'number'));
  t.diagnostic(`${journal.length} accepted decisions; ${game.generation} generations; replay ${replayMs.toFixed(1)} ms; journal ${JSON.stringify(journal).length} bytes.`);
});

test('six-player research drafting completes full rounds and replay through end game', async t => {
  const result = await playJourney(fixture({drafting: true}), true);
  assert.equal(result.seenSeats.size, 6);
  assert.ok(result.journal.some(c => c.input.type === 'card' && c.input.cards.length === 1));
  assert.ok(result.game.generation > 1);
  t.diagnostic(`${result.journal.length} accepted decisions with drafting; replay ${result.replayMs.toFixed(1)} ms.`);
});

for (const prelude of [false, true]) {
  for (const soloTR of [false, true]) {
    test(`solo ${prelude ? 'Prelude (12)' : 'base (14)'} ${soloTR ? 'TR' : 'terraform'} mode stops at its deadline and records a loss`, async () => {
      const {game} = await playJourney(fixture({count: 1, prelude, soloTR}), false);
      assert.equal(game.generation, prelude ? 12 : 14);
      assert.equal(game.isSoloModeWin(), false);
      assert.equal(projectGame(game, 'p-0', 1).game.soloWin, false);
    });
  }
}
