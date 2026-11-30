import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const catalog = JSON.parse(await readFile(new URL('../dist/catalog.json', import.meta.url), 'utf8'));
const cards = catalog.cards;
const byName = new Map(cards.map(card => [card.name, card]));

test('public catalog covers the exact supported deck with original summaries', async () => {
  const csv = await readFile(new URL('../docs/card-coverage.csv', import.meta.url), 'utf8');
  const expected = csv.trim().split('\n').slice(1).map(line => [...line.matchAll(/"((?:[^"]|"")*)"(?:,|$)/g)][3][1].replaceAll('""', '"'));
  assert.equal(cards.length, 268);
  assert.deepEqual([...byName.keys()].sort(), expected.sort());
  assert.equal(new Set(cards.map(c => c.id)).size, 268);
  assert.equal(cards.filter(c => c.type === 'prelude').length, 35);
  assert.equal(cards.filter(c => c.type === 'corporation').length, 18);
  for (const card of cards) {
    assert.ok(card.description.trim().length > 6, card.name);
    assert.ok(Array.isArray(card.tags));
    assert.ok(Array.isArray(card.requirements));
    if (card.hasAction) assert.match(card.description, /Action:/, card.name);
  }
});

test('catalog contains static facts only and strips source rendering metadata', () => {
  const encoded = JSON.stringify(catalog);
  for (const forbidden of ['randomState', 'drawPile', 'dealtProjectCards', 'seatId', 'userId', 'journal', 'sourceRender', 'sourceDescription', 'sourceHelp']) {
    assert.ok(!encoded.includes(`"${forbidden}"`), forbidden);
  }
  const allowed = new Set(['name', 'id', 'module', 'type', 'cost', 'tags', 'startingMoney', 'resourceType', 'victoryPoints', 'requirements', 'hasAction', 'description', 'descriptionStatus']);
  for (const card of cards) for (const key of Object.keys(card)) assert.ok(allowed.has(key), `${card.name}: ${key}`);
});

test('important card facts and standard projects retain their costs and scoring', () => {
  assert.equal(byName.get('CrediCor').startingMoney, 57);
  assert.equal(byName.get('Vitor').startingMoney, 48);
  assert.equal(byName.get('AI Central').cost, 21);
  assert.equal(byName.get('Nuclear Zone').victoryPoints, -2);
  assert.equal(byName.get('Pets').victoryPoints.per, 2);
  const projects = new Map(catalog.standardProjects.map(p => [p.name, p]));
  assert.equal(projects.size, 7);
  assert.equal(projects.get('Buffer Gas').cost, 16);
  assert.equal(projects.get('City').cost, 25);
  assert.ok(catalog.standardProjects.every(p => p.description));
});
