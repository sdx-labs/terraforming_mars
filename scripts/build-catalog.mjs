import {build} from 'esbuild';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {engineBuildOptions, root} from './engine-build-options.mjs';

await mkdir(`${root}/dist`, {recursive: true});
await build({...engineBuildOptions, entryPoints: [`${root}/src/catalog/facts.ts`], outfile: `${root}/dist/catalog-facts.mjs`});
const {getCardFacts, getStandardProjectFacts} = await import(pathToFileURL(`${root}/dist/catalog-facts.mjs`).href);
const facts = getCardFacts();
if (facts.length !== 268 || new Set(facts.map(c => c.name)).size !== 268) throw new Error('The catalog must contain exactly 268 distinct definitions.');
await writeFile(`${root}/dist/catalog-source.json`, JSON.stringify(facts, null, 2));
const summaries = {};
for (const group of ['base-a', 'base-b', 'remaining']) {
  try {Object.assign(summaries, JSON.parse(await readFile(`${root}/src/catalog/${group}.json`, 'utf8')));} catch (error) {if (error.code !== 'ENOENT') throw error;}
}
const cards = facts.map(({sourceDescription, sourceHelp, sourceRender, sourceVictoryPoints, ...fact}) => ({
  ...fact,
  description: summaries[fact.name] ?? '',
  descriptionStatus: summaries[fact.name] ? 'authored_from_pinned_behavior_pending_independent_review' : 'pending',
}));
const standardDescriptions = JSON.parse(await readFile(`${root}/src/catalog/standard-projects.json`, 'utf8'));
const standardProjects = getStandardProjectFacts().map(fact => ({...fact, description: standardDescriptions[fact.name]}));
if (standardProjects.some(p => !p.description)) throw new Error('Every standard project needs a description.');
if (cards.some(card => !card.description)) throw new Error('Every card needs a complete authored rule summary.');
if (Object.keys(summaries).length !== 268) throw new Error('Summary keys must match the 268 card definitions exactly.');
const rulesNotes = [
  'A card action can normally be used once per generation. An ongoing effect applies whenever its trigger occurs.',
  'A selected Prelude that cannot be played is discarded for 15 M€; its other effects do not resolve.',
  'Placement bonuses, ocean adjacency income, and global-parameter threshold bonuses apply in addition to the effects stated on cards.',
  'When a card scores per group of resources or tags, count complete groups only.',
];
await writeFile(`${root}/dist/catalog.json`, JSON.stringify({version: 1, engineVersion: 'ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e', cards, standardProjects, rulesNotes}));
console.log(`Built ${cards.length} public card definitions; ${cards.filter(c => c.description).length} authored rule summaries.`);
