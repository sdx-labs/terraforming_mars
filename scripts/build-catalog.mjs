import {build} from 'esbuild';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {engineBuildOptions, root} from './engine-build-options.mjs';
import {cardText} from './catalog-content.mjs';

await mkdir(`${root}/dist`, {recursive: true});
await build({...engineBuildOptions, entryPoints: [`${root}/src/catalog/facts.ts`], outfile: `${root}/dist/catalog-facts.mjs`});
const {getCardFacts, getStandardProjectFacts} = await import(pathToFileURL(`${root}/dist/catalog-facts.mjs`).href);
const facts = getCardFacts();
if (facts.length !== 268 || new Set(facts.map(c => c.name)).size !== 268) throw new Error('The catalog must contain exactly 268 distinct definitions.');
await writeFile(`${root}/dist/catalog-source.json`, JSON.stringify(facts, null, 2));
const summaries = {};
for (const group of ['base-a', 'base-b', 'remaining']) {
  const entries = JSON.parse(await readFile(`${root}/src/catalog/${group}.json`, 'utf8'));
  for (const [name, sections] of Object.entries(entries)) {
    if (Object.hasOwn(summaries, name)) throw new Error(`Duplicate authored card: ${name}`);
    summaries[name] = sections;
  }
}
const cards = facts.map(({sourceDescription, sourceHelp, sourceRender, sourceVictoryPoints, ...fact}) => ({
  ...fact,
  ...cardText(fact, summaries[fact.name]),
  descriptionStatus: 'authored_from_pinned_behavior_pending_independent_review',
}));
const standardDescriptions = JSON.parse(await readFile(`${root}/src/catalog/standard-projects.json`, 'utf8'));
const standardProjects = getStandardProjectFacts().map(fact => ({...fact, ...cardText(fact, standardDescriptions[fact.name])}));
if (Object.keys(standardDescriptions).length !== standardProjects.length) throw new Error('Standard project text must match the supported definitions exactly.');
if (Object.keys(summaries).length !== 268) throw new Error('Summary keys must match the 268 card definitions exactly.');
const rulesNotes = JSON.parse(await readFile(`${root}/src/catalog/rules-notes.json`, 'utf8'));
await writeFile(`${root}/dist/catalog.json`, JSON.stringify({version: 2, engineVersion: 'ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e', cards, standardProjects, rulesNotes}));
console.log(`Built ${cards.length} public card definitions and ${standardProjects.length} standard projects with structured authored text.`);
