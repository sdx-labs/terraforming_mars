import {ALL_MODULE_MANIFESTS} from '../engine/manifests';

/** Build-time facts only. Never instantiate a Game, Player, deck, or random generator here. */
export function getCardFacts() {
  return ALL_MODULE_MANIFESTS.flatMap(manifest =>
    (['projectCards', 'corporationCards', 'preludeCards'] as const).flatMap(deck =>
      Object.values(manifest[deck]).map(spec => {
        const card = new spec!.Factory();
        return {
          name: card.name,
          id: card.metadata.cardNumber,
          module: manifest.module,
          type: card.type,
          cost: card.cost,
          tags: card.tags,
          startingMoney: card.type === 'corporation' ? card.startingMegaCredits : undefined,
          resourceType: card.resourceType,
          victoryPoints: card.victoryPoints,
          requirements: card.requirements,
          hasAction: typeof card.action === 'function',
          sourceDescription: card.metadata.description,
          sourceHelp: card.metadata.helpText,
          sourceRender: card.metadata.renderData,
          sourceVictoryPoints: card.metadata.victoryPoints,
        };
      }),
    ),
  );
}

export function getStandardProjectFacts() {
  return ALL_MODULE_MANIFESTS.flatMap(manifest => Object.values(manifest.standardProjects).map(spec => {
    const card = new spec!.Factory();
    return {name: card.name, id: card.metadata.cardNumber, type: card.type, cost: card.cost, tags: card.tags};
  }));
}
