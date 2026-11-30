import {build} from 'esbuild';
import {readFile, mkdir} from 'node:fs/promises';
import {engineBuildOptions, root} from './engine-build-options.mjs';
import {rulesTestOverlays} from './rules-test-overlays.mjs';

const raw = process.argv.includes('--raw');
const rows = (await readFile(`${root}/docs/card-coverage.csv`, 'utf8')).trim().split('\n').slice(1);
const paths = [...new Set(rows.map(row => [...row.matchAll(/"((?:[^"]|"")*)"(?:,|$)/g)][6][1]))];
if (paths.length !== 268) throw new Error('Expected 268 independent card test files.');
await mkdir(`${root}/dist`, {recursive: true});
const imports = [
  `import '${root}/src/engine/index.ts';`,
  ...paths.map(p => `import '${root}/vendor/terraforming-mars/${p}';`),
];
await build({...engineBuildOptions, platform: 'node', packages: 'external',
  plugins: [...engineBuildOptions.plugins, ...(raw ? [] : [rulesTestOverlays(root)])],
  stdin: {contents: imports.join('\n'), resolveDir: root, sourcefile: 'rules-tests.ts'}, outfile: `${root}/dist/rules-tests${raw ? '.raw' : ''}.mjs`});
console.log(`Bundled ${paths.length} inherited card test files against the production engine adapters (${raw ? 'raw assertions' : '9 reviewed prompt assertions updated'}).`);
