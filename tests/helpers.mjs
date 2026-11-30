import {createManifest, SEAT_COLORS} from '../dist/engine.mjs';

export function fixture({count = 6, prelude = true, beginner = false, drafting = false, soloTR = false, seed = 3} = {}) {
  return createManifest(SEAT_COLORS.slice(0, count).map((color, i) => ({
    id: `p-${i}`, name: `Player ${i + 1}`, color, beginner,
  })), {prelude, corporateEra: true, drafting, soloTR}, 'g-fixture', {kind: 'sfc32', state: [seed, 200, 300, 400]});
}

export function titleText(title) {
  return typeof title === 'string' ? title : title?.message ?? '';
}

export function findChoice(prompt, predicate) {
  if (predicate(prompt)) return minimalResponse(prompt);
  if (prompt.type === 'or') {
    for (let index = 0; index < prompt.options.length; index++) {
      const response = findChoice(prompt.options[index], predicate);
      if (response) return {type: 'or', index, response};
    }
  }
}

export function minimalResponse(prompt) {
  switch (prompt.type) {
    case 'option': return {type: 'option'};
    case 'initialCards': case 'and': return {type: prompt.type, responses: prompt.options.map(minimalResponse)};
    case 'or': return {type: 'or', index: 0, response: minimalResponse(prompt.options[0])};
    case 'card': return {type: 'card', cards: prompt.cards.slice(0, prompt.min).map(c => c.name)};
    case 'space': return {type: 'space', spaceId: prompt.spaces[0]};
    case 'amount': return {type: 'amount', amount: prompt.min};
    case 'player': return {type: 'player', player: prompt.players[0]};
    case 'resource': return {type: 'resource', resource: prompt.include[0]};
    default: throw new Error(`Fixture needs a deliberate response for ${prompt.type}: ${titleText(prompt.title)}`);
  }
}
