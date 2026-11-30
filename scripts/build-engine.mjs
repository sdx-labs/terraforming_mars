import {build} from 'esbuild';
import {mkdir, writeFile} from 'node:fs/promises';
import {engineBuildOptions, root} from './engine-build-options.mjs';

await mkdir(`${root}/dist`, {recursive: true});
const result = await build({...engineBuildOptions, entryPoints: [`${root}/src/engine/index.ts`], outfile: `${root}/dist/engine.mjs`, metafile: true});
await writeFile(`${root}/dist/engine-meta.json`, JSON.stringify(result.metafile));
console.log(`Built Worker-compatible engine (${Object.keys(result.metafile.inputs).length} bundled modules).`);
