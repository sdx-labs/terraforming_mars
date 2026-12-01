import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {applyInput, projectGame, replayGame} from '../dist/engine.mjs';
import {fixture, findChoice, minimalResponse, titleText} from './helpers.mjs';
import {gameProgress} from '../src/engine/progress.ts';

await build({entryPoints: ['src/client/WaitingDecision.tsx'], outfile: 'dist/waiting-status-component.mjs',
  bundle: true, format: 'esm', platform: 'node', packages: 'external', jsx: 'automatic'});
const {default: WaitingDecision} = await import('../dist/waiting-status-component.mjs');
const render = table => renderToStaticMarkup(React.createElement(WaitingDecision, {table}));

function assertStatus(game, expected, revision) {
  assert.deepEqual(gameProgress(game,revision),{version:1,decisionCount:revision,generation:game.generation,phase:game.phase,
    requiredColors:Object.keys(expected).filter(color=>expected[color])});
  for (const viewer of game.players) {
    const view = projectGame(game, viewer.id, revision);
    assert.deepEqual(Object.fromEntries(view.players.map(player => [player.color, player.hasRequiredDecision])), expected);
    for (const player of view.players) assert.equal(typeof player.hasRequiredDecision, 'boolean');
    for (const other of game.players.filter(player => player !== viewer)) {
      for (const card of other.dealtCorporationCards) assert.ok(!JSON.stringify(view).includes(JSON.stringify(card.name)));
    }
  }
}
async function apply(manifest, journal, seatId, input) {
  const command = {seatId, input};
  const game = await applyInput(manifest, journal, command);
  journal.push(command);
  return game;
}
async function generationTwo(drafting) {
  const manifest = fixture({prelude: false, beginner: true, drafting});
  const journal = [];
  let game = await replayGame(manifest, journal);
  while (game.generation === 1) {
    const player = game.players.find(player => player.getWaitingFor());
    const pass = findChoice(projectGame(game, player.id, journal.length).decision,
      prompt => prompt.type === 'option' && titleText(prompt.title) === 'Pass for this generation');
    assert.ok(pass);
    game = await apply(manifest, journal, player.id, pass);
  }
  return {manifest, journal, game};
}

test('all six seats see public setup readiness without receiving another seat’s choice', async () => {
  const manifest = fixture();
  const journal = [];
  let game = await replayGame(manifest, journal);
  const expected = Object.fromEntries(game.players.map(player => [player.color, true]));
  assertStatus(game, expected, 0);
  const owner = game.players[0];
  game = await apply(manifest, journal, owner.id, minimalResponse(projectGame(game, owner.id, 0).decision));
  expected[owner.color] = false;
  assertStatus(game, expected, 1);
  const table = projectGame(game, owner.id, 1);
  const html = render(table);
  assert.equal(table.decision, null);
  assert.ok(!html.includes(`Waiting for ${owner.name}`));
  for (const other of game.players.slice(1)) assert.ok(html.includes(other.name));
});

test('a submitted research player waits for outstanding buyers rather than the stale active-player marker', async () => {
  let {manifest, journal, game} = await generationTwo(false);
  const owner = game.activePlayer;
  game = await apply(manifest, journal, owner.id, {type: 'card', cards: []});
  assert.equal(game.phase, 'research');
  assert.equal(game.activePlayer.color, owner.color, 'fixture reproduces the stale turn marker');
  const expected = Object.fromEntries(game.players.map(player => [player.color, player.id !== owner.id]));
  assertStatus(game, expected, journal.length);
  const table = projectGame(game, owner.id, journal.length);
  const html = render(table);
  assert.ok(html.includes('Your selection is saved'));
  assert.ok(!html.includes(`Waiting for ${owner.name}`));
  for (const other of game.players.filter(player => player.id !== owner.id)) assert.ok(html.includes(other.name));
  const restored = await replayGame(manifest, journal);
  for (const player of game.players) assert.deepEqual(projectGame(restored, player.id, journal.length), projectGame(game, player.id, journal.length));
});

test('saved optional draft prompts count as ready while the remaining five required picks stay visible', async () => {
  let {manifest, journal, game} = await generationTwo(true);
  const owner = game.players[0];
  game = await apply(manifest, journal, owner.id, minimalResponse(projectGame(game, owner.id, journal.length).decision));
  const expected = Object.fromEntries(game.players.map(player => [player.color, player.id !== owner.id]));
  assertStatus(game, expected, journal.length);
  const table = projectGame(game, owner.id, journal.length);
  assert.equal(game.getPlayerById(owner.id).getWaitingFor().optional, true);
  assert.equal(table.draftPickSaved, true);
  assert.equal(table.decision, null);
  const html = render(table);
  assert.ok(html.includes('Draft pick saved'));
  assert.ok(html.includes('Waiting for the other players to pick. Your next choice will appear when the round advances.'));
  assert.ok(html.includes('Still choosing:'));
  assert.ok(!html.includes(owner.name));
  for (const other of game.players.slice(1)) assert.ok(html.includes(other.name));
});

test('waiting view does not invent an outstanding action when every public readiness flag is false', () => {
  const html = render({color: 'red', game: {phase: 'action', activeColor: 'green'},
    players: [{color: 'red', name: 'You', hasRequiredDecision: false}, {color: 'green', name: 'Finished player', hasRequiredDecision: false}]});
  assert.ok(html.includes('Waiting for the table to advance.'));
  assert.ok(!html.includes('Waiting for Finished player'));
});
