import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const engineBuildOptions = {
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  legalComments: 'eof',
  define: {
    'process.env.NODE_ENV': '"production"',
    'process.env.THROW_STATE_ERRORS': '"true"',
    'process.env': '{}',
  },
  plugins: [{
    name: 'worker-engine-boundary',
    setup(build) {
      build.onResolve({filter: /(?:^|\/)database\/(?:Database|GameLoader)(?:\.ts)?$/}, () => ({path: path.join(root, 'src/engine/side-effects.ts')}));
      build.onResolve({filter: /(?:^|\/)cards\/AllManifests(?:\.ts)?$/}, () => ({path: path.join(root, 'src/engine/manifests.ts')}));
      build.onResolve({filter: /^@\//}, (args) => ({path: path.join(root, 'vendor/terraforming-mars/src', args.path.slice(2) + '.ts')}));
      build.onResolve({filter: /^@tests\//}, (args) => ({path: path.join(root, 'vendor/terraforming-mars/tests', args.path.slice(7) + '.ts')}));
    },
  }],
};
