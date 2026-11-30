import {Miniflare} from 'miniflare';
import {readFile} from 'node:fs/promises';
import path from 'node:path';

// Launched and owned by `sites-preview`; this runs the built Worker unchanged.
const args = process.argv.slice(2);
const flag = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const port = Number(flag('--port', '4173'));
const host = flag('--host', '127.0.0.1');
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid preview port.');
const runtime = new Miniflare({modules: true, scriptPath: path.resolve('dist/server/index.js'),
  compatibilityDate: '2026-01-01', cf: false, host, port,
  d1Databases: {DB: 'mars-local-preview'}, d1Persist: path.resolve('.wrangler/preview-d1')});
const db = await runtime.getD1Database('DB');
// Local preview initialization only; production schema changes use hosted
// migrations. Preserve existing rooms when adding another development table.
await db.exec((await readFile('db/schema.sql', 'utf8')).replaceAll('CREATE TABLE ', 'CREATE TABLE IF NOT EXISTS ').replaceAll('\n', ' '));
console.log(`Worker preview ready at ${await runtime.ready}`);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => {await runtime.dispose(); process.exit(0);});
