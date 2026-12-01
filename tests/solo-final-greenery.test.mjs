import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {projectGame, replayGame} from '../dist/engine.mjs';
import {fixture, findChoice, minimalResponse, titleText} from './helpers.mjs';
import {soloObjective} from '../src/client/solo-objective.ts';

// Independent rule expectations: the base rulebook's Game End/Solo Variant
// and the publisher Prelude rulebook's Solo Game (sources already reviewed in
// docs/CARD_RULES_REVIEW.md). The objective must be met by the solo deadline;
// final greenery cannot supply oxygen/TR to rescue a failed objective. Final
// production precedes the plant conversions of an already successful game.
// Unlike rules-boundaries.test.mjs, these fixtures deliberately retain plants.
// Only test state is arranged; gameplay then proceeds through real typed inputs
// and production exports, without adding a Worker endpoint or changing rules.

async function atSoloDeadline(prelude, soloTR) {
  const game = await replayGame(fixture({count: 1, prelude, soloTR}), []);
  for (let step = 0; game.phase !== 'action' && step < 40; step++) {
    const actor = game.players.find(player => player.getWaitingFor() && !player.getWaitingFor().optional);
    assert.ok(actor, `missing setup decision at ${game.phase}`);
    actor.process(minimalResponse(actor.getWaitingFor().toModel(actor)));
    await Promise.resolve();
  }
  assert.equal(game.phase, 'action');
  const player = game.players[0];
  game.generation = prelude ? 12 : 14;
  Reflect.set(game, 'oxygenLevel', 13);
  Reflect.set(game, 'temperature', 8);
  for (const [index, space] of game.board.spaces.filter(space => space.spaceType === 'ocean').entries()) {
    space.tile = index < 9 ? {tileType: 1} : undefined;
    space.player = undefined;
  }
  player.production.override({plants: 1});
  return {game, player};
}

async function passFinalTurn(game, player) {
  const response = findChoice(player.getWaitingFor().toModel(player),
    prompt => prompt.type === 'option' && titleText(prompt.title) === 'Pass for this generation');
  assert.ok(response);
  player.process(response);
  await Promise.resolve();
}

// If an implementation offers optional greenery even after a loss, resolve it
// instead of assuming that suppressing that prompt is itself a published rule.
// The independently important outcome is that no final conversion creates a win.
async function resolveAnyFinalGreenery(player, game) {
  for (let step = 0; game.phase !== 'end' && step < 20; step++) {
    const prompt = player.getWaitingFor()?.toModel(player);
    assert.ok(prompt, `missing final decision at ${game.phase}`);
    assert.match(titleText(prompt.title), /final greenery/i);
    const place = findChoice(prompt, option => option.type === 'space');
    assert.ok(place);
    player.process(place);
    await Promise.resolve();
  }
  assert.equal(game.phase, 'end');
}

for (const prelude of [false, true]) {
  const label = prelude ? 'Prelude' : 'base';

  test(`solo ${label}: final-production plants cannot rescue missing oxygen`, async () => {
    const {game, player} = await atSoloDeadline(prelude, false);
    player.terraformRating = 70;
    player.plants = 2 * player.plantsNeededForGreenery;
    const oxygenBefore = game.getOxygenLevel();
    const trBefore = player.terraformRating;
    await passFinalTurn(game, player);
    await resolveAnyFinalGreenery(player, game);
    assert.equal(game.getOxygenLevel(), oxygenBefore);
    assert.equal(player.terraformRating, trBefore);
    assert.equal(game.isSoloModeWin(), false);
    assert.equal(projectGame(game, player.id, 1).game.soloWin, false);
    const progress=soloObjective(projectGame(game,player.id,1),false);
    assert.equal(progress.result,'Solo objective not reached');
    assert.equal(progress.rows.find(row=>row.id==='oxygen').remaining,1);
  });

  test(`solo ${label} TR: enough plants at TR62 cannot create a late TR63 win`, async () => {
    const {game, player} = await atSoloDeadline(prelude, true);
    player.terraformRating = 62;
    player.plants = 2 * player.plantsNeededForGreenery;
    await passFinalTurn(game, player);
    await resolveAnyFinalGreenery(player, game);
    assert.equal(game.getOxygenLevel(), 13);
    assert.equal(player.terraformRating, 62);
    assert.equal(game.isSoloModeWin(), false);
    assert.equal(projectGame(game, player.id, 1).game.soloWin, false);
    const progress=soloObjective(projectGame(game,player.id,1),true);
    assert.equal(progress.result,'Solo objective not reached');
    assert.equal(progress.rows[0].remaining,1);
  });

  test(`solo ${label} TR: a winner uses final-production plants without raising oxygen or TR`, async () => {
    const {game, player} = await atSoloDeadline(prelude, true);
    player.terraformRating = 63;
    const cost = prelude ? 8 : 7; // Seeded base corporation is Ecoline; Prelude corporation is Inventrix.
    assert.equal(player.plantsNeededForGreenery, cost);
    const catalog = JSON.parse(await readFile(new URL('../dist/catalog.json', import.meta.url), 'utf8'));
    if (!prelude) assert.match(catalog.cards.find(card => card.name === 'Ecoline').description, /7 plants instead of 8/);
    player.plants = cost - 1;
    const greeneryBefore = player.getVictoryPoints().greenery;
    await passFinalTurn(game, player);
    assert.equal(game.phase, 'production', 'final greenery follows the last production');
    assert.equal(player.plants, cost, 'the final production supplies the missing plant');
    const progress=soloObjective(projectGame(game,player.id,1),true);
    assert.equal(progress.stage,'final-greenery');assert.equal(progress.met,true);
    assert.equal(progress.result,null,'a pending final placement is not presented as a completed result');
    const prompt = player.getWaitingFor().toModel(player);
    assert.match(titleText(prompt.title), /final greenery/i);
    const response = findChoice(prompt, option => option.type === 'space');
    const spaces = prompt.options.find(option => option.type === 'space').spaces;
    const spaceId = spaces.find(id => game.board.getSpaceOrThrow(id).bonus.length === 0);
    assert.ok(spaceId, 'use a tile with no placement-resource bonus to isolate the conversion');
    response.response.spaceId = spaceId;
    player.process(response);
    await Promise.resolve();
    assert.equal(game.phase, 'end');
    assert.equal(player.plants, 0);
    assert.equal(game.board.getSpaceOrThrow(spaceId).player, player);
    assert.equal(player.getVictoryPoints().greenery, greeneryBefore + 1);
    assert.equal(game.getOxygenLevel(), 13, 'final greenery does not finish the oxygen track');
    assert.equal(player.terraformRating, 63, 'final greenery gives no extra TR');
    const view = projectGame(game, player.id, 1);
    assert.equal(view.game.soloWin, true);
    assert.equal(view.game.phase, 'end');
    assert.equal(soloObjective(view,true).result,'Solo objective achieved');
  });
}
