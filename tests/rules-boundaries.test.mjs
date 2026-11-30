import test from 'node:test';
import assert from 'node:assert/strict';
import {projectGame, replayGame} from '../dist/engine.mjs';
import {fixture, findChoice, minimalResponse, titleText} from './helpers.mjs';

// These are test-only fixture arrangements. No fixture endpoint or bypass is
// added to the Worker. Expected scores below are hand-calculated rule examples.
function placeFixtureTile(game, id, tileType, owner) {
  const space = game.board.getSpaceOrThrow(id);
  space.tile = {tileType};
  space.player = owner;
}

function setTerraformingFixture(game, {oxygen = 14, temperature = 8, oceans = 9} = {}) {
  Reflect.set(game, 'oxygenLevel', oxygen);
  Reflect.set(game, 'temperature', temperature);
  const oceanSpaces = game.board.spaces.filter(s => s.spaceType === 'ocean');
  for (const [index, space] of oceanSpaces.entries()) {
    space.tile = index < oceans ? {tileType: 1} : undefined;
    space.player = undefined;
  }
}

function findFixtureCard(game, name) {
  const cards = [...game.projectDeck.drawPile, ...game.projectDeck.discardPile,
    ...game.players.flatMap(p => [...p.dealtProjectCards, ...p.cardsInHand])];
  const card = cards.find(c => c.name === name);
  assert.ok(card, `${name} must exist in the selected deck`);
  return card;
}

async function soloAtAction(prelude, soloTR) {
  const game = await replayGame(fixture({count: 1, prelude, soloTR}), []);
  for (let i = 0; game.phase !== 'action' && i < 40; i++) {
    const player = game.players.find(p => p.getWaitingFor() && !p.getWaitingFor().optional);
    assert.ok(player);
    player.process(minimalResponse(player.getWaitingFor().toModel(player)));
    await Promise.resolve();
  }
  assert.equal(game.phase, 'action');
  return game;
}

for (const count of [2, 3, 4, 5, 6]) {
  test(`${count} seats: Corporate Era + Prelude deals unique offers with correct deck remainder`, async () => {
    const game = await replayGame(fixture({count}), []);
    const projects = game.players.flatMap(p => p.dealtProjectCards.map(c => c.name));
    const corporations = game.players.flatMap(p => p.dealtCorporationCards.map(c => c.name));
    const preludes = game.players.flatMap(p => p.dealtPreludeCards.map(c => c.name));
    assert.equal(new Set(projects).size, 10 * count);
    assert.equal(new Set(corporations).size, 2 * count);
    assert.equal(new Set(preludes).size, 4 * count);
    assert.equal(game.projectDeck.drawPile.length, 215 - 10 * count);
    assert.equal(game.corporationDeck.drawPile.length, 17 - 2 * count);
    assert.equal(game.preludeDeck.drawPile.length, 35 - 4 * count);
    for (const player of game.players) {
      const view = projectGame(game, player.id, 0);
      assert.equal(view.players.length, count);
      assert.equal(view.game.extendedTable, count === 6);
      assert.equal(view.offers.projects.length, 10);
    }
  });

  test(`${count} seats: every seat passes once, then all receive production and the next research offer`, async () => {
    const manifest = fixture({count, prelude: false, beginner: true});
    const game = await replayGame(manifest, []);
    const turns = [];
    for (let i = 0; game.generation === 1 && i < count + 2; i++) {
      const player = game.players.find(p => p.getWaitingFor());
      assert.ok(player);
      const pass = findChoice(player.getWaitingFor().toModel(player), p => p.type === 'option' && titleText(p.title) === 'Pass for this generation');
      assert.ok(pass);
      turns.push(player.color);
      player.process(pass);
      await Promise.resolve();
    }
    assert.deepEqual(turns, manifest.seats.map(s => s.color));
    assert.equal(game.generation, 2);
    assert.equal(game.first.color, 'green');
    assert.equal(game.phase, 'research');
    for (const player of game.players) {
      assert.equal(player.megaCredits, 62, '42 starting M€ + 20 TR income');
      const prompt = player.getWaitingFor().toModel(player);
      assert.equal(prompt.type, 'card');
      assert.equal(prompt.cards.length, 4);
    }
  });
}

test('independent final score: TR, owned greenery, all adjacent greenery, cards, milestone, and award total 52', async () => {
  const game = await replayGame(fixture({prelude: false}), []);
  const [red, green, , , , purple] = game.players;
  // On Tharsis, 09, 17 and 24 border city 16. The distant 59 does not.
  // Greenery belongs to red, green, purple, and red respectively.
  placeFixtureTile(game, '16', 2, red);
  placeFixtureTile(game, '18', 2, green);
  placeFixtureTile(game, '09', 0, red);
  placeFixtureTile(game, '17', 0, green);
  placeFixtureTile(game, '24', 0, purple);
  placeFixtureTile(game, '59', 0, red);
  red.terraformRating = 35;
  game.claimedMilestones.push({player: red, milestone: game.milestones.find(m => m.name === 'Terraformer')});
  game.fundedAwards.push({player: purple, award: game.awards.find(a => a.name === 'Thermalist')});
  [12, 3, 4, 6, 10, 8].forEach((heat, i) => {game.players[i].heat = heat;});
  const pets = findFixtureCard(game, 'Pets');
  pets.resourceCount = 5;
  red.playedCards.push(pets, findFixtureCard(game, 'Earth Catapult'), findFixtureCard(game, 'Nuclear Zone'));
  game.phase = 'end';
  const score = red.getVictoryPoints();
  assert.equal(score.terraformRating, 35);
  assert.equal(score.greenery, 2, 'only red-owned greenery scores its tile point');
  assert.equal(score.city, 3, 'the red city counts adjacent greenery owned by anyone');
  assert.equal(score.victoryPoints, 2, 'Pets floor(5/2)=2, Earth Catapult +2, Nuclear Zone −2');
  assert.equal(score.milestones, 5);
  assert.equal(score.awards, 5, 'award funding ownership does not determine the winner');
  assert.equal(score.total, 52);
  assert.equal(green.getVictoryPoints().city, 1, 'only greenery 17 borders green city 18');
  assert.equal(purple.getVictoryPoints().greenery, 1);
});

for (const {label, heat, points} of [
  {label: 'tie for first gives both five points and no second place', heat: [10, 10, 9, 3, 2, 1], points: [5, 5, 0, 0, 0, 0]},
  {label: 'tie for second gives both two points', heat: [10, 9, 9, 2, 1, 0], points: [5, 2, 2, 0, 0, 0]},
  {label: 'sixth seat can win while fifth takes second', heat: [0, 1, 2, 3, 4, 5], points: [0, 0, 0, 0, 2, 5]},
]) {
  test(`independent six-seat award scoring: ${label}`, async () => {
    const game = await replayGame(fixture({prelude: false}), []);
    game.fundedAwards.push({player: game.players[0], award: game.awards.find(a => a.name === 'Thermalist')});
    heat.forEach((value, i) => {game.players[i].heat = value;});
    game.phase = 'end';
    assert.deepEqual(game.players.map(p => p.getVictoryPoints().awards), points);
  });
}

test('two-player funded award gives no runner-up points', async () => {
  const game = await replayGame(fixture({count: 2, prelude: false}), []);
  game.fundedAwards.push({player: game.players[1], award: game.awards.find(a => a.name === 'Thermalist')});
  game.players[0].heat = 9;
  game.players[1].heat = 8;
  game.phase = 'end';
  assert.deepEqual(game.players.map(p => p.getVictoryPoints().awards), [5, 0]);
});

for (const prelude of [false, true]) {
  const deadline = prelude ? 12 : 14;
  test(`solo terraform (${deadline} generations) requires every global target and accepts the exact deadline`, async () => {
    const game = await soloAtAction(prelude, false);
    game.generation = deadline;
    game.players[0].terraformRating = 99; // A high TR does not substitute for a missing global target.
    for (const missing of [{oxygen: 13}, {temperature: 6}, {oceans: 8}]) {
      setTerraformingFixture(game, missing);
      assert.equal(game.isSoloModeWin(), false, JSON.stringify(missing));
    }
    setTerraformingFixture(game);
    assert.equal(game.isSoloModeWin(), true);
    assert.equal(game.gameIsOver(), true);
    game.generation = deadline - 1;
    assert.equal(game.gameIsOver(), false, 'solo keeps its generation deadline even when targets are already complete');
    game.generation = deadline;
    const player = game.players[0];
    player.plants = 0;
    player.process(findChoice(player.getWaitingFor().toModel(player), p => p.type === 'option' && titleText(p.title) === 'Pass for this generation'));
    await Promise.resolve();
    assert.equal(game.phase, 'end');
    assert.equal(projectGame(game, player.id, 1).game.soloWin, true);
  });

  test(`solo TR (${deadline} generations) wins at 63, loses at 62, and does not require completed globals`, async () => {
    const game = await soloAtAction(prelude, true);
    game.generation = deadline;
    setTerraformingFixture(game, {oxygen: 0, temperature: -30, oceans: 0});
    const player = game.players[0];
    player.terraformRating = 62;
    assert.equal(game.isSoloModeWin(), false);
    player.terraformRating = 63;
    assert.equal(game.isSoloModeWin(), true);
    assert.equal(game.marsIsTerraformed(), false);
    player.plants = 0;
    player.process(findChoice(player.getWaitingFor().toModel(player), p => p.type === 'option' && titleText(p.title) === 'Pass for this generation'));
    await Promise.resolve();
    assert.equal(game.phase, 'end');
    assert.equal(projectGame(game, player.id, 1).game.soloWin, true);
  });
}
