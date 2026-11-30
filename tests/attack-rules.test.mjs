import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {engineBuildOptions, root} from '../scripts/engine-build-options.mjs';

// One bundle ensures the fixtures exercise exactly the classes patched by the adapter.
await mkdir(`${root}/dist`, {recursive: true});
await build({...engineBuildOptions, platform: 'node', packages: 'external',
  stdin: {resolveDir: root, sourcefile: 'attack-test-fixture.ts', contents: `
    import '${root}/src/engine/index.ts';
    export {installRulePatches} from '${root}/src/engine/rule-patches.ts';
    export {testGame} from '${root}/vendor/terraforming-mars/tests/TestGame.ts';
    export {RemoveAnyPlants} from '${root}/vendor/terraforming-mars/src/server/deferredActions/RemoveAnyPlants.ts';
    export {RemoveResourcesFromCard} from '${root}/vendor/terraforming-mars/src/server/deferredActions/RemoveResourcesFromCard.ts';
    export {HiredRaiders} from '${root}/vendor/terraforming-mars/src/server/cards/base/HiredRaiders.ts';
    export {Sabotage} from '${root}/vendor/terraforming-mars/src/server/cards/base/Sabotage.ts';
    export {Flooding} from '${root}/vendor/terraforming-mars/src/server/cards/base/Flooding.ts';
    export {Virus} from '${root}/vendor/terraforming-mars/src/server/cards/base/Virus.ts';
    export {Fish} from '${root}/vendor/terraforming-mars/src/server/cards/base/Fish.ts';
    export {Pets} from '${root}/vendor/terraforming-mars/src/server/cards/base/Pets.ts';
    export {ProtectedHabitats} from '${root}/vendor/terraforming-mars/src/server/cards/base/ProtectedHabitats.ts';
    export {BotanicalExperience} from '${root}/vendor/terraforming-mars/src/server/cards/pathfinders/BotanicalExperience.ts';
  `}, outfile: `${root}/dist/attack-test-fixture.mjs`});
const {installRulePatches, testGame, RemoveAnyPlants, RemoveResourcesFromCard, HiredRaiders, Sabotage, Flooding, Virus, Fish, Pets, ProtectedHabitats, BotanicalExperience} =
  await import(pathToFileURL(`${root}/dist/attack-test-fixture.mjs`).href);
installRulePatches();
installRulePatches();

function titleText(value) {
  if (typeof value === 'string') return value;
  return (value?.message ?? '').replace(/\$\{(\d+)\}/g, (_, index) => value.data[index]?.value ?? '');
}
function isTarget(node, target) {
  const title = titleText(node.title);
  return title.includes(target.color) || title.includes(target.name);
}
function responseTo(prompt, player, predicate, leafResponse) {
  const model = prompt.toModel(player);
  function visit(node) {
    if (predicate(node)) return leafResponse(node);
    if (node.type === 'or') {
      for (let index = 0; index < node.options.length; index++) {
        const response = visit(node.options[index]);
        if (response) return {type: 'or', index, response};
      }
    }
  }
  const response = visit(model);
  assert.ok(response, `No matching input in ${JSON.stringify(model)}`);
  return response;
}
function choosePartial(prompt, player, target, amount, resource) {
  const response = responseTo(prompt, player,
    node => node.type === 'amount' && (!target || isTarget(node, target)) && (!resource || titleText(node.title).toLowerCase().includes(resource.toLowerCase())),
    () => ({type: 'amount', amount}));
  prompt.process(response, player);
  return response;
}
function chooseSkip(prompt, player) {
  prompt.process(responseTo(prompt, player,
    node => node.type === 'option' && /do not|don't|skip|nothing|none|steal 0/i.test(titleText(node.title)),
    () => ({type: 'option'})), player);
}
function chooseOption(prompt, player, predicate) {
  prompt.process(responseTo(prompt, player,
    node => node.type === 'option' && predicate(node),
    () => ({type: 'option'})), player);
}

test('plant removal preserves full choices and accepts a smaller amount from one opponent', () => {
  const [, actor, opponent] = testGame(2);
  opponent.plants = 8;
  actor.plants = 7;
  const prompt = new RemoveAnyPlants(actor, 5).execute();
  const model = prompt.toModel(actor);
  assert.equal(model.options[0].type, 'option');
  assert.match(titleText(model.options[0].title), /5/);
  assert.match(titleText(model.options[1].title), /skip/i);
  assert.equal(model.options[2].type, 'option');
  choosePartial(prompt, actor, opponent, 2);
  assert.equal(opponent.plants, 6);
  assert.equal(actor.plants, 7);
});

test('plant removal offers the acting player even when no opponent has plants', () => {
  const [, actor, opponent] = testGame(2);
  actor.plants = 6;
  opponent.plants = 0;
  const prompt = new RemoveAnyPlants(actor, 5).execute();
  assert.ok(prompt);
  choosePartial(prompt, actor, actor, 3);
  assert.equal(actor.plants, 3);
  assert.equal(opponent.plants, 0);
});

test('partial plant removal validates integer bounds and still respects protected habitats', () => {
  const [, actor, opponent] = testGame(2);
  opponent.plants = 7;
  const prompt = new RemoveAnyPlants(actor, 5).execute();
  for (const amount of [0, 5, 1.5]) {
    assert.throws(() => choosePartial(prompt, actor, opponent, amount));
    assert.equal(opponent.plants, 7);
  }
  opponent.playedCards.push(new ProtectedHabitats());
  const protectedPrompt = new RemoveAnyPlants(actor, 5).execute();
  assert.ok(!protectedPrompt || !JSON.stringify(protectedPrompt.toModel(actor)).includes('"type":"amount"'));
  assert.equal(opponent.plants, 7);
});

test('solo plant choices defer neutral attack and insurance effects until neutral is selected', () => {
  for (const choice of ['skip', 'own full', 'own partial', 'neutral']) {
    const [game, actor] = testGame(1);
    actor.plants = 8;
    let insuranceCalls = 0;
    actor.resolveInsuranceInSoloGame = () => {insuranceCalls++;};
    const prompt = new RemoveAnyPlants(actor, 5).execute();
    assert.ok(prompt);
    assert.equal(game.someoneHasRemovedOtherPlayersPlants, false, `${choice}: prompt creation`);
    assert.equal(insuranceCalls, 0, `${choice}: prompt creation`);
    if (choice === 'skip') chooseSkip(prompt, actor);
    if (choice === 'own full') chooseOption(prompt, actor, node => isTarget(node, actor));
    if (choice === 'own partial') choosePartial(prompt, actor, actor, 2, 'plants');
    if (choice === 'neutral') chooseOption(prompt, actor, node => /neutral/i.test(titleText(node.title)));
    assert.equal(actor.plants, choice === 'own full' ? 3 : choice === 'own partial' ? 6 : 8, choice);
    assert.equal(game.someoneHasRemovedOtherPlayersPlants, choice === 'neutral', choice);
    assert.equal(insuranceCalls, choice === 'neutral' ? 1 : 0, choice);
  }
});

test('Botanical Experience caps both full and partial plant removal for self and opponents', () => {
  for (const ownerIndex of [1, 2]) {
    const fixture = testGame(2);
    const actor = fixture[1];
    const target = fixture[ownerIndex];
    target.plants = 8;
    target.playedCards.push(new BotanicalExperience());
    const prompt = new RemoveAnyPlants(actor, 4).execute();
    const amounts = prompt.toModel(actor).options.filter(node => node.type === 'amount');
    assert.equal(amounts.length, 1);
    assert.equal(amounts[0].min, 1);
    assert.equal(amounts[0].max, 1);
    assert.throws(() => choosePartial(prompt, actor, target, 2, 'plants'));
    assert.equal(target.plants, 8);
    choosePartial(prompt, actor, target, 1, 'plants');
    assert.equal(target.plants, 7);
    const full = new RemoveAnyPlants(actor, 4).execute();
    chooseOption(full, actor, node => isTarget(node, target) && /2 plants/.test(titleText(node.title)));
    assert.equal(target.plants, 5);
    const one = new RemoveAnyPlants(actor, 1).execute();
    assert.ok(one.toModel(actor).options.every(node => node.type !== 'amount'));
  }
});

test('Hired Raiders partial stealing transfers only the chosen resources and keeps full-choice indices', () => {
  const [, actor, opponent] = testGame(2);
  actor.steel = 0;
  opponent.steel = 4;
  opponent.megaCredits = 0;
  const prompt = new HiredRaiders().bespokePlay(actor);
  assert.equal(prompt.toModel(actor).options[0].type, 'option');
  assert.match(titleText(prompt.toModel(actor).options[0].title), /2 steel/i);
  choosePartial(prompt, actor, opponent, 1, 'steel');
  assert.equal(actor.steel, 1);
  assert.equal(opponent.steel, 3);
});

test('Hired Raiders solo neutral theft supports partial amounts and declining both rewards', () => {
  const [, actor] = testGame(1);
  actor.steel = 0;
  actor.megaCredits = 0;
  const prompt = new HiredRaiders().bespokePlay(actor);
  const model = prompt.toModel(actor);
  assert.match(titleText(model.options[0].title), /2 steel/i);
  assert.match(titleText(model.options[1].title), /3 M€/i);
  choosePartial(prompt, actor, undefined, 1, 'steel');
  assert.equal(actor.steel, 1);
  assert.equal(actor.megaCredits, 0);
  chooseSkip(new HiredRaiders().bespokePlay(actor), actor);
  assert.equal(actor.steel, 1);
  assert.equal(actor.megaCredits, 0);
  choosePartial(new HiredRaiders().bespokePlay(actor), actor, undefined, 2, 'M€');
  assert.equal(actor.steel, 1);
  assert.equal(actor.megaCredits, 2);
});

test('Sabotage allows partial removal from an opponent or the acting player', () => {
  const [, actor, opponent] = testGame(2);
  actor.megaCredits = 10;
  opponent.megaCredits = 10;
  actor.steel = opponent.steel = actor.titanium = opponent.titanium = 0;
  const prompt = new Sabotage().bespokePlay(actor);
  const model = prompt.toModel(actor);
  assert.equal(model.options[0].type, 'option');
  assert.match(titleText(model.options[0].title), /7 M€/);
  assert.match(titleText(model.options[1].title), /do not remove/i);
  choosePartial(prompt, actor, opponent, 2);
  assert.equal(opponent.megaCredits, 8);
  assert.equal(actor.megaCredits, 10);
  choosePartial(new Sabotage().bespokePlay(actor), actor, actor, 3);
  assert.equal(actor.megaCredits, 7);
  assert.equal(opponent.megaCredits, 8);
});

function floodingPrompt(includeOpponent = true) {
  const [game, actor, opponent] = testGame(2);
  game.addGreenery(actor, game.board.getSpaceOrThrow('03'));
  if (includeOpponent) game.addGreenery(opponent, game.board.getSpaceOrThrow('05'));
  actor.megaCredits = opponent.megaCredits = 10;
  new Flooding().bespokePlay(actor);
  game.drainQueue(() => {});
  const placement = actor.popWaitingFor();
  assert.equal(placement.type, 'space');
  placement.process({type: 'space', spaceId: '04'}, actor);
  game.drainQueue(() => {});
  return {game, actor, opponent, prompt: actor.popWaitingFor()};
}

test('Flooding keeps full opponent selection and adds adjacent-owner partial choices', () => {
  const {actor, opponent, prompt} = floodingPrompt();
  const model = prompt.toModel(actor);
  assert.equal(model.options[0].type, 'player');
  assert.deepEqual(model.options[0].players, [opponent.color]);
  assert.equal(model.options[1].type, 'option');
  const balance = opponent.megaCredits;
  choosePartial(prompt, actor, opponent, 1);
  assert.equal(opponent.megaCredits, balance - 1);
});

test('Flooding permits choosing your own adjacent tile as the removal target', () => {
  const {actor, opponent, prompt} = floodingPrompt();
  const balance = actor.megaCredits;
  choosePartial(prompt, actor, actor, 2);
  assert.equal(actor.megaCredits, balance - 2);
  assert.equal(opponent.megaCredits, 10);
});

test('Flooding still offers self removal when no opponent owns an adjacent tile', () => {
  const {actor, opponent, prompt} = floodingPrompt(false);
  const balance = actor.megaCredits;
  assert.ok(prompt);
  choosePartial(prompt, actor, actor, 2);
  assert.equal(actor.megaCredits, balance - 2);
  assert.equal(opponent.megaCredits, 10);
});

test('optional animal removal offers a partial choice or skip and excludes protected Pets', () => {
  const [, actor, opponent] = testGame(2);
  const fish = new Fish();
  const pets = new Pets();
  fish.resourceCount = pets.resourceCount = 4;
  opponent.playedCards.push(fish, pets);
  const action = new RemoveResourcesFromCard(actor, 'Animal', 2, {mandatory: false});
  const prompt = action.execute();
  assert.equal(prompt.toModel(actor).options[0].type, 'card');
  assert.equal(prompt.toModel(actor).options[1].type, 'option');
  assert.ok(!JSON.stringify(prompt.toModel(actor)).includes('"name":"Pets"'));
  choosePartial(prompt, actor, undefined, 1, 'Fish');
  assert.equal(fish.resourceCount, 3);
  assert.equal(pets.resourceCount, 4);
  chooseSkip(new RemoveResourcesFromCard(actor, 'Animal', 2, {mandatory: false}).execute(), actor);
  assert.equal(fish.resourceCount, 3);
});

test('mandatory resource costs remain exact and cannot use the partial-removal option', () => {
  const [, actor] = testGame(2);
  const fish = new Fish();
  fish.resourceCount = 3;
  actor.playedCards.push(fish);
  let outcome;
  const action = new RemoveResourcesFromCard(actor, 'Animal', 2, {source: 'self', mandatory: true, blockable: false, min: 2}).andThen(result => {outcome = result;});
  assert.equal(action.execute(), undefined);
  assert.equal(fish.resourceCount, 1);
  assert.equal(outcome.proceed, true);
  outcome = undefined;
  const cannotPay = new RemoveResourcesFromCard(actor, 'Animal', 2, {source: 'self', mandatory: true, blockable: false, min: 2}).andThen(result => {outcome = result;});
  assert.equal(cannotPay.execute(), undefined);
  assert.equal(fish.resourceCount, 1);
  assert.equal(outcome.proceed, false);
});

test('Virus exposes its animal partial-removal choices and can decline removal entirely', () => {
  const [, actor, opponent] = testGame(2);
  const fish = new Fish();
  fish.resourceCount = 3;
  opponent.playedCards.push(fish);
  choosePartial(new Virus().bespokePlay(actor), actor, undefined, 1, 'Fish');
  assert.equal(fish.resourceCount, 2);
  chooseSkip(new Virus().bespokePlay(actor), actor);
  assert.equal(fish.resourceCount, 2);
});

test('Virus in solo mode allows partial removal from your own animals or plants', () => {
  const [, actor] = testGame(1);
  const fish = new Fish();
  fish.resourceCount = 3;
  actor.playedCards.push(fish);
  actor.plants = 5;
  choosePartial(new Virus().bespokePlay(actor), actor, undefined, 1, 'Fish');
  assert.equal(fish.resourceCount, 2);
  assert.equal(actor.plants, 5);
  choosePartial(new Virus().bespokePlay(actor), actor, actor, 2, 'plants');
  assert.equal(actor.plants, 3);
  assert.equal(fish.resourceCount, 2);
});

test('Virus preserves the original opponent full, self full, and skip choice indices', () => {
  const [, actor, opponent] = testGame(2);
  actor.plants = opponent.plants = 8;
  const prompt = new Virus().bespokePlay(actor);
  const model = prompt.toModel(actor);
  assert.equal(model.options[0].type, 'option');
  assert.equal(isTarget(model.options[0], opponent), true);
  assert.match(titleText(model.options[0].title), /5 plants/);
  assert.equal(model.options[1].type, 'option');
  assert.equal(isTarget(model.options[1], actor), true);
  assert.match(titleText(model.options[1].title), /5 plants/);
  assert.equal(model.options[2].type, 'option');
  assert.match(titleText(model.options[2].title), /skip/i);
  assert.ok(model.options.slice(3).every(node => node.type === 'amount'));
  prompt.process({type: 'or', index: 2, response: {type: 'option'}}, actor);
  assert.equal(actor.plants, 8);
  assert.equal(opponent.plants, 8);
});

test('Virus solo own and skip choices avoid neutral effects, while neutral resolves insurance once', () => {
  for (const choice of ['skip', 'own animal full', 'own animal partial', 'own plant full', 'own plant partial', 'neutral']) {
    const [game, actor] = testGame(1);
    const fish = new Fish();
    fish.resourceCount = 3;
    actor.playedCards.push(fish);
    actor.plants = 8;
    let insuranceCalls = 0;
    actor.resolveInsuranceInSoloGame = () => {insuranceCalls++;};
    const prompt = new Virus().bespokePlay(actor);
    assert.ok(prompt);
    assert.equal(game.someoneHasRemovedOtherPlayersPlants, false, `${choice}: prompt creation`);
    assert.equal(insuranceCalls, 0, `${choice}: prompt creation`);
    if (choice === 'skip') chooseSkip(prompt, actor);
    if (choice === 'own animal full') prompt.process(responseTo(prompt, actor,
      node => node.type === 'card' && node.cards.some(card => card.name === fish.name),
      () => ({type: 'card', cards: [fish.name]})), actor);
    if (choice === 'own animal partial') choosePartial(prompt, actor, undefined, 1, 'Fish');
    if (choice === 'own plant full') chooseOption(prompt, actor, node => isTarget(node, actor) && /plants/.test(titleText(node.title)));
    if (choice === 'own plant partial') choosePartial(prompt, actor, actor, 2, 'plants');
    if (choice === 'neutral') chooseOption(prompt, actor, node => /neutral/i.test(titleText(node.title)));
    assert.equal(fish.resourceCount, choice === 'own animal full' ? 1 : choice === 'own animal partial' ? 2 : 3, choice);
    assert.equal(actor.plants, choice === 'own plant full' ? 3 : choice === 'own plant partial' ? 6 : 8, choice);
    assert.equal(game.someoneHasRemovedOtherPlayersPlants, choice === 'neutral', choice);
    assert.equal(insuranceCalls, choice === 'neutral' ? 1 : 0, choice);
  }
});
