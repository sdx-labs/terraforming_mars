import {build} from 'esbuild';
import {mkdir, writeFile, readFile, copyFile, cp, rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {engineBuildOptions, root} from './engine-build-options.mjs';

await import('./build-catalog.mjs');
await mkdir(`${root}/dist/server`, {recursive: true});
const client = await build({entryPoints: [`${root}/src/client/entry.tsx`], bundle: true, minify: true,
  format: 'esm', platform: 'browser', target: 'es2022', jsx: 'automatic',
  outdir: `${root}/dist/client`, write: false, legalComments: 'eof', define: {'process.env.NODE_ENV': '"production"'}});
const files = {};
let scriptPath, stylePath;
for (const file of client.outputFiles) {
  const css = file.path.endsWith('.css');
  const hash = createHash('sha256').update(file.contents).digest('hex').slice(0, 16);
  const path = `/assets/table.${hash}.${css ? 'css' : 'js'}`;
  files[path] = {content: file.text, type: css ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8'};
  if (css) stylePath = path; else scriptPath = path;
}
const assets = {
  files, catalog: JSON.parse(await readFile(`${root}/dist/catalog.json`, 'utf8')),
  html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0c1620"><title>Mars Private Table</title><meta name="description" content="A private Terraforming Mars table for six friends, with Prelude and solo play."><link rel="stylesheet" href="${stylePath}"><script type="module" src="${scriptPath}"></script></head><body><div id="root"></div><noscript>This game requires JavaScript to display your table and submit decisions.</noscript></body></html>`,
};
const assetPlugin = {name: 'embedded-site-assets', setup(build) {
  build.onResolve({filter: /^virtual:site-assets$/}, () => ({path: 'site-assets', namespace: 'embedded'}));
  build.onLoad({filter: /.*/, namespace: 'embedded'}, () => ({contents: `export default ${JSON.stringify(assets)}`, loader: 'js'}));
}};
const result = await build({...engineBuildOptions, plugins: [...engineBuildOptions.plugins, assetPlugin], entryPoints: [`${root}/src/server/worker.ts`], outfile: `${root}/dist/server/index.js`, metafile: true});
await writeFile(`${root}/dist/worker-meta.json`, JSON.stringify(result.metafile));
// Match @openai/sites-vite-plugin's artifact contract. Replace the whole
// directory so removed migration metadata cannot survive an earlier build.
await rm(`${root}/dist/.openai`, {recursive: true, force: true});
await mkdir(`${root}/dist/.openai`, {recursive: true});
await copyFile(`${root}/.openai/hosting.json`, `${root}/dist/.openai/hosting.json`);
// This application always uses D1; a missing generated migration is a build error.
await cp(`${root}/drizzle`, `${root}/dist/.openai/drizzle`, {recursive: true});
console.log(`Built table Worker (${Object.keys(result.metafile.inputs).length} bundled modules).`);
