import {build} from 'esbuild';
import {mkdir, writeFile} from 'node:fs/promises';
import {engineBuildOptions, root} from './engine-build-options.mjs';

await mkdir(`${root}/dist/server`, {recursive: true});
const result = await build({...engineBuildOptions, entryPoints: [`${root}/src/server/worker.ts`], outfile: `${root}/dist/server/index.js`, metafile: true});
await writeFile(`${root}/dist/worker-meta.json`, JSON.stringify(result.metafile));
console.log(`Built table Worker (${Object.keys(result.metafile.inputs).length} bundled modules).`);
