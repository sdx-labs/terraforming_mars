import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {replayGame, projectGame, applyInput} from '../dist/engine.mjs';
import {fixture, minimalResponse} from './helpers.mjs';
import {initialResponse} from '../src/client/prompt-logic.ts';
import {catalogueLookup} from '../src/client/state.ts';

await build({entryPoints: ['src/client/Prompt.tsx', 'src/client/Board.tsx', 'src/client/WaitingDecision.tsx'], outdir: 'dist/test-components',
  bundle: true, format: 'esm', platform: 'node', packages: 'external', jsx: 'automatic', loader: {'.css': 'empty'}});
const {default: Prompt} = await import('../dist/test-components/Prompt.js');
const {default: Board} = await import('../dist/test-components/Board.js');
const {default: WaitingDecision} = await import('../dist/test-components/WaitingDecision.js');
const catalog = catalogueLookup(JSON.parse(await readFile('dist/catalog.json', 'utf8')));

test('a submitted draft pick renders a saved waiting state without resubmission controls', () => {
  const html = renderToStaticMarkup(React.createElement(WaitingDecision,{table:{draftPickSaved:true,decision:null,promptId:null,game:{phase:'drafting'},players:[]}}));
  assert.ok(html.includes('Draft pick saved'));
  assert.ok(html.includes('Waiting for the other players to pick. Your next choice will appear when the round advances.'));
  assert.ok(!html.includes('<button'));
  assert.ok(!html.includes('<form'));
  assert.ok(!html.includes('change your pick'));
  const ordinary=renderToStaticMarkup(React.createElement(WaitingDecision,{table:{draftPickSaved:false,game:{phase:'action',activeColor:'green'},players:[{color:'green',name:'Next player'}]}}));
  assert.ok(ordinary.includes('Waiting for the next action'));
  assert.ok(!ordinary.includes('Your turn is saved'));
  assert.ok(ordinary.includes('Next player'));
});

test('all six private initial choices render using the real engine model and catalog', async () => {
  const game = await replayGame(fixture(), []);
  for (const player of game.players) {
    const table = projectGame(game, player.id, 0);
    const html = renderToStaticMarkup(React.createElement(Prompt, {prompt: table.decision,
      value: initialResponse(table.decision, table, catalog), table, catalog, onChange() {}}));
    for (const card of player.dealtCorporationCards) assert.ok(html.includes(card.name));
    assert.ok(html.includes('Prelude'));
    assert.ok(!html.includes('[object Object]'));
    const others = game.players.filter(p => p.id !== player.id).flatMap(p => p.dealtCorporationCards.map(c => c.name));
    for (const other of others) assert.ok(!html.includes(other));
  }
});

test('the real Tharsis model renders surface coordinates and keyboard-selectable legal oceans', async () => {
  const table = projectGame(await replayGame(fixture(), []), 'p-0', 0);
  const allowed = table.game.spaces.filter(s => s.spaceType === 'ocean').map(s => s.id);
  const html = renderToStaticMarkup(React.createElement(Board, {spaces: table.game.spaces, allowed, selected: allowed[0], onSelect() {}}));
  assert.equal((html.match(/data-legal="true"/g) ?? []).length, allowed.length);
  // Public spaces are inspectable; the map uses one roving tab stop plus its pan container.
  assert.equal((html.match(/role="button"/g) ?? []).length, table.game.spaces.length);
  assert.equal((html.match(/tabindex="0"/g) ?? []).length, 2);
  assert.ok(html.includes('A1'));
  assert.ok(html.includes('J5'));
  assert.ok(html.includes('aria-pressed="true"'));
});

test('Robotic Workforce choices retain the production actually chosen on mining cards', async () => {
  const game = await replayGame(fixture(), []);
  const cards = [...game.projectDeck.drawPile, ...game.players.flatMap(p => p.dealtProjectCards)];
  const area = cards.find(c => c.name === 'Mining Area');
  const rights = cards.find(c => c.name === 'Mining Rights');
  const workforce = cards.find(c => c.name === 'Robotic Workforce');
  assert.ok(area && rights && workforce);
  // Pin the two possible already-played mining outcomes; use the real engine's
  // Robotic Workforce prompt generator and public model for the rendering check.
  area.bonusResource = ['steel']; rights.bonusResource = ['titanium'];
  game.players[0].playedCards.push(area, rights);
  const prompt = workforce.selectBuildingCard(game.players[0], [area, rights], 'Select builder card to copy').toModel(game.players[0]);
  const table = projectGame(game, 'p-0', 0);
  const html = renderToStaticMarkup(React.createElement(Prompt, {prompt, value: initialResponse(prompt, table, catalog), table, catalog, onChange() {}}));
  assert.ok(html.includes('Chosen production: Steel'));
  assert.ok(html.includes('Chosen production: Titanium'));
});

test('cross-player card targets name their public owner and show zero stored resources', async () => {
  const game = await replayGame(fixture(), []);
  const cards = [...game.projectDeck.drawPile, ...game.players.flatMap(p => p.dealtProjectCards)];
  const fish = cards.find(c => c.name === 'Fish');
  const birds = cards.find(c => c.name === 'Birds');
  assert.ok(fish && birds);
  fish.resourceCount = 2; birds.resourceCount = 0;
  game.players[1].playedCards.push(fish); game.players[5].playedCards.push(birds);
  const table = projectGame(game, 'p-0', 0);
  // SelectCardModel's showOwner contract uses public tableau membership. Keep a
  // zero-resource option in this fixture so the display does not hide that fact.
  const prompt = {type: 'card', title: 'Choose a resource target', min: 1, max: 1, showOwner: true,
    cards: [...table.players.find(p => p.color === 'green').tableau, ...table.players.find(p => p.color === 'purple').tableau]};
  const html = renderToStaticMarkup(React.createElement(Prompt, {prompt, value: initialResponse(prompt, table, catalog), table, catalog, onChange() {}}));
  assert.ok(html.includes('Owner: Player 2 · green'));
  assert.ok(html.includes('Owner: Player 6 · purple'));
  assert.ok(html.includes('0 stored Animal'));
});

test('the real unaffordable Prelude warning explains the discard before confirmation and clears when funded', async () => {
  // This seed naturally offers PhoboLog, Business Empire and Donation to seat 1.
  // Buying seven starting projects leaves PhoboLog's 23 M€ at 2 M€.
  const manifest = fixture({seed: 401});
  const journal = [];
  let game = await replayGame(manifest, journal);
  for (const seat of manifest.seats) {
    const prompt = projectGame(game, seat.id, journal.length).decision;
    const input = minimalResponse(prompt);
    if (seat.id === 'p-0') {
      input.responses[0].cards = ['PhoboLog'];
      input.responses[1].cards = ['Business Empire', 'Donation'];
      input.responses[2].cards = prompt.options[2].cards.slice(0, 7).map(card => card.name);
    }
    const command = {seatId: seat.id, input};
    game = await applyInput(manifest, journal, command);
    journal.push(command);
  }
  assert.equal(game.players[0].megaCredits, 2);
  const table = projectGame(game, 'p-0', journal.length);
  assert.equal(table.decision.type, 'card');
  const business = table.decision.cards.find(card => card.name === 'Business Empire');
  assert.ok(business.warnings.includes('preludeFizzle'));
  const html = renderToStaticMarkup(React.createElement(Prompt, {prompt: table.decision,
    value: {type: 'card', cards: ['Business Empire']}, table, catalog, onChange() {}}));
  assert.ok(html.includes('Choosing it will discard it and give you 15 M€ instead of its printed effects.'));
  assert.ok(html.includes('Playing another Prelude first may make it playable.'));
  assert.ok(html.includes('aria-label="Important consequences"'));
  assert.ok(!html.includes('preludeFizzle'));

  // The warning accurately predicts the outcome if Business Empire is chosen now.
  const fizzled = await applyInput(manifest, journal, {seatId: 'p-0', input: {type: 'card', cards: ['Business Empire']}});
  assert.equal(fizzled.players[0].megaCredits, 17);
  assert.equal(fizzled.players[0].production.megacredits, 0);
  assert.ok(fizzled.preludeDeck.discardPile.some(card => card.name === 'Business Empire'));

  // Playing Donation instead changes the actual engine prompt and removes the warning.
  const donation = {seatId: 'p-0', input: {type: 'card', cards: ['Donation']}};
  const funded = await applyInput(manifest, journal, donation);
  assert.equal(funded.players[0].megaCredits, 23);
  const fundedTable = projectGame(funded, 'p-0', journal.length + 1);
  assert.ok(!fundedTable.decision.cards.find(card => card.name === 'Business Empire').warnings?.includes('preludeFizzle'));
  const fundedHtml = renderToStaticMarkup(React.createElement(Prompt, {prompt: fundedTable.decision,
    value: {type: 'card', cards: ['Business Empire']}, table: fundedTable, catalog, onChange() {}}));
  assert.ok(!fundedHtml.includes('Choosing it will discard it'));
  const played = await applyInput(manifest, [...journal, donation], {seatId: 'p-0', input: {type: 'card', cards: ['Business Empire']}});
  assert.equal(played.players[0].megaCredits, 17);
  assert.equal(played.players[0].production.megacredits, 6);
  assert.ok(played.players[0].tableau.has('Business Empire'));
});
