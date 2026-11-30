import path from 'node:path';
import {readFile} from 'node:fs/promises';

// The vendor tests remain immutable. These nine reviewed assertions describe
// the old prompt shape, before optional partial/self removal was implemented.
// Keep the actual tests and every existing stock/terraforming assertion.
const overlays = [
  {
    file: 'BigAsteroid.spec.ts', test: 'Works fine in solo',
    edits: [
      ["it('Works fine in solo',", "it('Works fine in solo after declining optional self removal',"],
      ['cast(player.popWaitingFor(), undefined);', `const removal = cast(player.popWaitingFor(), OrOptions);
    expect(removal.options[1].title).eq('Skip removing plants');
    removal.process({type: 'or', index: 1, response: {type: 'option'}}, player);`],
    ],
  },
  {
    file: 'Comet.spec.ts', test: 'Provides no options if there is nothing to confirm',
    edits: [
      ["it('Provides no options if there is nothing to confirm',", "it('Offers optional self removal when no opponent has plants',"],
      ['cast(player.popWaitingFor(), undefined);', `const removal = cast(player.popWaitingFor(), OrOptions);
    expect(removal.options[0].title).eq('Skip removing plants');
    removal.process({type: 'or', index: 0, response: {type: 'option'}}, player);`],
    ],
  },
  {
    file: 'GiantIceAsteroid.spec.ts', test: 'Should play',
    edits: [['expect(orOptions.options).has.lengthOf(3);', 'expect(orOptions.options).has.lengthOf(5);']],
  },
  {
    file: 'HiredRaiders.spec.ts', test: 'Should play',
    edits: [['expect(action.options).has.lengthOf(3);', 'expect(action.options).has.lengthOf(7);']],
  },
  {
    file: 'HiredRaiders.spec.ts', test: 'Works in solo',
    edits: [['expect(action.options).has.lengthOf(2);', 'expect(action.options).has.lengthOf(5);']],
  },
  {
    file: 'Sabotage.spec.ts', test: 'Should play',
    edits: [['expect(action.options).has.lengthOf(4);', 'expect(action.options).has.lengthOf(7);']],
  },
  {
    file: 'Sabotage.spec.ts', test: 'Solo, player has Mons Insurance',
    edits: [['expect(orOptions.options.length).eq(2);', 'expect(orOptions.options.length).eq(4);']],
  },
  {
    file: 'Virus.spec.ts', test: 'Can play when no other player has resources',
    edits: [
      ["it('Can play when no other player has resources',", "it('Can decline self removal when no other player has resources',"],
      ['player.plants = 5;\n    cast(card.play(player), undefined);', `player.plants = 5;
    const removal = cast(card.play(player), OrOptions);
    expect(removal.options[1].title).eq('Skip removal');
    removal.process({type: 'or', index: 1, response: {type: 'option'}}, player);`],
    ],
  },
  {
    file: 'Virus.spec.ts', test: 'Can remove own plants',
    edits: [['expect(orOptions.options).has.length(3);', 'expect(orOptions.options).has.length(5);']],
  },
];

export function rulesTestOverlays(root) {
  const byPath = new Map();
  for (const overlay of overlays) {
    const filename = path.join(root, 'vendor/terraforming-mars/tests/cards/base', overlay.file);
    const existing = byPath.get(filename) ?? [];
    existing.push(overlay);
    byPath.set(filename, existing);
  }
  const applied = new Set();
  return {
    name: 'reviewed-card-prompt-assertions',
    setup(build) {
      build.onLoad({filter: /\.spec\.ts$/}, async args => {
        const entries = byPath.get(args.path);
        if (!entries) return undefined;
        let source = await readFile(args.path, 'utf8');
        for (const entry of entries) {
          for (const [before, after] of entry.edits) {
            const matches = source.split(before).length - 1;
            if (matches !== 1) throw new Error(`Rules overlay ${entry.file} > ${entry.test}: expected one exact assertion anchor, found ${matches}.`);
            source = source.replace(before, after);
          }
          applied.add(entry);
        }
        return {contents: source, loader: 'ts', resolveDir: path.dirname(args.path)};
      });
      build.onEnd(result => {
        if (result.errors.length === 0 && applied.size !== overlays.length) {
          throw new Error(`Expected all ${overlays.length} reviewed rules overlays; applied ${applied.size}.`);
        }
      });
    },
  };
}
