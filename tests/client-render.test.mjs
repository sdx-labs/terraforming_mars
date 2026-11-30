import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {replayGame, projectGame} from '../dist/engine.mjs';
import {fixture} from './helpers.mjs';
import {initialResponse} from '../src/client/prompt-logic.ts';
import {catalogueLookup} from '../src/client/state.ts';

await build({entryPoints: ['src/client/Prompt.tsx', 'src/client/Board.tsx'], outdir: 'dist/test-components',
  bundle: true, format: 'esm', platform: 'node', packages: 'external', jsx: 'automatic', loader: {'.css': 'empty'}});
const {default: Prompt} = await import('../dist/test-components/Prompt.js');
const {default: Board} = await import('../dist/test-components/Board.js');
const catalog = catalogueLookup(JSON.parse(await readFile('dist/catalog.json', 'utf8')));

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
  assert.equal((html.match(/role="button"/g) ?? []).length, allowed.length);
  assert.equal((html.match(/tabindex="0"/g) ?? []).length, allowed.length + 1);
  assert.ok(html.includes('A1'));
  assert.ok(html.includes('J5'));
  assert.ok(html.includes('aria-pressed="true"'));
});
