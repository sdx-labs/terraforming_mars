import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const catalog = JSON.parse(await readFile(new URL('../dist/catalog.json', import.meta.url), 'utf8'));
const cards = catalog.cards;
const byName = new Map(cards.map(card => [card.name, card]));
const section = (name, kind) => byName.get(name).sections.find(part => part.kind === kind)?.text;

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
  for (const card of [...cards, ...catalog.standardProjects]) {
    assert.ok(card.sections.length, card.name);
    assert.equal(card.description, card.sections.map(part => part.text).join(' '), card.name);
    assert.equal(new Set(card.sections.map(part => part.kind)).size, card.sections.length, card.name);
    assert.equal(Boolean(card.hasAction), card.sections.some(part => part.kind === 'action'), card.name);
    if (card.type === 'corporation') assert.ok(card.sections.some(part => part.kind === 'setup'), card.name);
    if (card.victoryPoints !== undefined) assert.ok(card.sections.some(part => part.kind === 'scoring'), card.name);
  }
});

test('catalog contains static facts only and strips source rendering metadata', () => {
  const encoded = JSON.stringify(catalog);
  for (const forbidden of ['randomState', 'drawPile', 'dealtProjectCards', 'seatId', 'userId', 'journal', 'sourceRender', 'sourceDescription', 'sourceHelp']) {
    assert.ok(!encoded.includes(`"${forbidden}"`), forbidden);
  }
  const allowed = new Set(['name', 'id', 'module', 'type', 'cost', 'tags', 'startingMoney', 'resourceType', 'victoryPoints', 'requirements', 'hasAction', 'description', 'sections', 'descriptionStatus']);
  for (const card of cards) for (const key of Object.keys(card)) assert.ok(allowed.has(key), `${card.name}: ${key}`);
  for (const card of [...cards, ...catalog.standardProjects]) for (const part of card.sections) {
    assert.deepEqual(Object.keys(part).sort(), ['kind', 'text']);
    assert.ok(['requirement', 'setup', 'firstAction', 'effect', 'action', 'ongoing', 'scoring'].includes(part.kind));
    assert.ok(typeof part.text === 'string' && part.text.trim().length > 0, card.name);
  }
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

test('reviewed rules text preserves choices, timing, and wild-tag exclusions', () => {
  const description = name => byName.get(name).description;
  assert.match(description('Mining Expedition'), /may remove up to 2 plants.*none/);
  assert.match(description('Moss'), /Viral Enhancers.*cover/);
  assert.match(description('Nitrophilic Moss'), /Viral Enhancers.*one/);
  assert.match(description('Power Infrastructure'), /1 or more.*cannot choose zero/);
  assert.match(description('Valley Trust'), /2 M€ per science tag.*Research.*4 M€/);
  assert.match(description('Media Group'), /after paying.*cannot fund/);
  for (const name of ['Research Coordination', 'Research Network']) {
    assert.match(description(name), /own action/);
    assert.match(description(name), /triggers no effect when played/);
    assert.match(description(name), /does not count during final scoring/);
  }
  assert.match(description('Search For Life'), /Discard the revealed card/);
  assert.match(description('Robotic Workforce'), /immediate production.*including its decreases/);
  assert.match(description('Flooding'), /up to 4 M€.*one player.*including yourself.*none/);
  assert.match(description('Sabotage'), /one player.*including yourself.*none/);
  assert.match(description('Hired Raiders'), /one player.*Taking none.*neutral opponent.*up to/);
  assert.match(description('Artificial Lake'), /unreserved land space/);
  assert.ok(catalog.rulesNotes.some(note => /production decreases/i.test(note) && /−5/.test(note)));
  assert.ok(catalog.rulesNotes.some(note => /action costs.*mandatory production decreases/.test(note)));
});

test('structured rules separate play costs, repeated actions, triggers and scoring without losing exceptions', () => {
  assert.match(section('Fish', 'effect'), /Reduce one player's plant production by 1/);
  assert.equal(section('Fish', 'action'), 'Action: place 1 animal here.');
  assert.match(section('Fish', 'scoring'), /1 VP per animal/);
  assert.match(section('Search For Life', 'action'), /pay 1 M€.*Discard the revealed card/);
  assert.match(section('Search For Life', 'scoring'), /3 VP total.*any science/);
  assert.match(section('Psychrophiles', 'action'), /add 1 microbe/);
  assert.match(section('Psychrophiles', 'ongoing'), /plant-tagged.*2 M€ each/);
  assert.match(section('Pets', 'effect'), /1 animal/);
  assert.match(section('Pets', 'ongoing'), /Each new city.*cannot be removed/);
  assert.match(section('Media Group', 'ongoing'), /after paying.*cannot fund/);
  assert.equal(section('Media Group', 'action'), undefined);
  assert.match(section('Robotic Workforce', 'effect'), /including its decreases.*retain their original metal.*Do not copy actions/);
  assert.match(section('Mining Area', 'effect'), /next to one of your tiles.*indicated metal/);
  assert.match(section('Business Empire', 'effect'), /Pay 6 M€.*production by 6/);
  assert.equal(section('Donation', 'effect'), 'Receive 21 M€.');
  assert.match(section('Helion', 'setup'), /42 M€.*3 heat production/);
  assert.match(section('Helion', 'ongoing'), /heat wherever.*reverse exchange is not allowed/);
  assert.match(section('Vitor', 'firstAction'), /funds an award.*solo play omits/);
  assert.match(section('Valley Trust', 'firstAction'), /3 Preludes.*discard the other 2/);
  assert.equal(section('Valley Trust', 'action'), undefined);
  assert.match(section('Valley Trust', 'ongoing'), /per science tag.*4 M€/);
  for (const name of ['Research Network', 'Research Coordination']) {
    assert.match(section(name, 'ongoing'), /own action.*triggers no effect.*does not count during final scoring/);
    assert.equal(section(name, 'scoring'), undefined);
  }
});
