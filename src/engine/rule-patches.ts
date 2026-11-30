/**
 * Local rules corrections for the pinned GPLv3 engine. Vendor source stays unchanged.
 * Red-bordered resource removal can be partial or declined (base rules, p. 15).
 * Full-amount upstream choices remain first, preserving their existing indices.
 */
import {RemoveAnyPlants} from '../../vendor/terraforming-mars/src/server/deferredActions/RemoveAnyPlants';
import {RemoveResourcesFromCard} from '../../vendor/terraforming-mars/src/server/deferredActions/RemoveResourcesFromCard';
import {PlaceOceanTile} from '../../vendor/terraforming-mars/src/server/deferredActions/PlaceOceanTile';
import {Priority} from '../../vendor/terraforming-mars/src/server/deferredActions/Priority';
import {HiredRaiders} from '../../vendor/terraforming-mars/src/server/cards/base/HiredRaiders';
import {Sabotage} from '../../vendor/terraforming-mars/src/server/cards/base/Sabotage';
import {Flooding} from '../../vendor/terraforming-mars/src/server/cards/base/Flooding';
import {Virus} from '../../vendor/terraforming-mars/src/server/cards/base/Virus';
import {OrOptions} from '../../vendor/terraforming-mars/src/server/inputs/OrOptions';
import {SelectOption} from '../../vendor/terraforming-mars/src/server/inputs/SelectOption';
import {SelectAmount} from '../../vendor/terraforming-mars/src/server/inputs/SelectAmount';
import {SelectPlayer} from '../../vendor/terraforming-mars/src/server/inputs/SelectPlayer';
import {SelectCard} from '../../vendor/terraforming-mars/src/server/inputs/SelectCard';
import {Resource} from '../../vendor/terraforming-mars/src/common/Resource';
import {CardResource} from '../../vendor/terraforming-mars/src/common/CardResource';
import {CardName} from '../../vendor/terraforming-mars/src/common/cards/CardName';
import type {IPlayer} from '../../vendor/terraforming-mars/src/server/IPlayer';
import type {ICard} from '../../vendor/terraforming-mars/src/server/cards/ICard';
import {message} from '../../vendor/terraforming-mars/src/server/logs/MessageBuilder';

let installed = false;
const noRemoval = () => new SelectOption('Do not remove resource');
function amountChoice(title: string, max: number, apply: (count: number) => void) {
  return new SelectAmount(title, 'Confirm amount', 1, max).andThen(count => {apply(count); return undefined;});
}
function stock(player: IPlayer, resource: Resource) {
  return resource === Resource.MEGACREDITS ? player.megaCredits : player[resource];
}
function metalProtected(actor: IPlayer, target: IPlayer, resource: Resource) {
  return actor !== target && (resource === Resource.STEEL || resource === Resource.TITANIUM) && target.alloysAreProtected();
}
function maxPlantRemoval(target: IPlayer, limit: number) {
  const maximum = Math.min(target.plants, limit);
  return target.tableau.has(CardName.BOTANICAL_EXPERIENCE) ? Math.ceil(maximum / 2) : maximum;
}
function neutralRemoval(player: IPlayer, title: string, plants = false) {
  // Resolve only after selection: constructing an optional attack must not attack.
  return new SelectOption(title).andThen(() => {
    if (plants) player.game.someoneHasRemovedOtherPlayersPlants = true;
    player.resolveInsuranceInSoloGame();
    return undefined;
  });
}
function addOwnPlantRemoval(options: OrOptions, player: IPlayer, limit: number) {
  const maximum = maxPlantRemoval(player, limit);
  if (maximum <= 0) return;
  options.options.push(new SelectOption(`Remove ${maximum} plants from ${player.name}`, 'Remove plants', ['removeOwnPlants'])
    .andThen(() => {player.attack(player, Resource.PLANTS, maximum, {log: true}); return undefined;}));
}
function addPartialPlantRemoval(options: OrOptions, actor: IPlayer, target: IPlayer, limit: number) {
  if (target !== actor && target.plantsAreProtected()) return;
  const maximum = maxPlantRemoval(target, limit);
  if (maximum > 1) options.options.push(amountChoice(`Remove fewer plants from ${target.name}`, maximum - 1,
    amount => target.attack(actor, Resource.PLANTS, amount, {log: true})));
}
function addResourceChoices(options: OrOptions, actor: IPlayer, target: IPlayer, resource: Resource, limit: number, includeFull: boolean, stealing = false) {
  if (metalProtected(actor, target, resource)) return;
  const max = Math.min(limit, stock(target, resource));
  if (max <= 0) return;
  const verb = stealing ? 'Steal' : 'Remove';
  const label = resource === Resource.MEGACREDITS ? 'M€' : resource;
  const apply = (count: number) => {
    // Own theft has zero net resource movement; do not trigger irrelevant attack hooks.
    if (stealing && actor === target) return;
    target.attack(actor, resource, count, {log: true, stealing});
  };
  if (includeFull) options.options.push(new SelectOption(`${verb} ${max} ${label} from ${target.name}`).andThen(() => {apply(max); return undefined;}));
  if (max > 1) options.options.push(amountChoice(`${verb} fewer ${label} from ${target.name}`, max - 1, apply));
}

type OptionalRemoval = {
  player: IPlayer; count: number; cardResource?: CardResource;
  source: 'self' | 'opponents' | 'all'; mandatory: boolean; min: number;
  blockable: boolean; log: boolean;
  cb: (response: {card: ICard | undefined; owner: IPlayer | undefined; proceed: boolean}) => unknown;
};
function removeCardResources(removal: OptionalRemoval, card: ICard, count: number) {
  const owner = removal.player.game.getCardPlayerOrThrow(card.name);
  const resolve = (proceed: boolean) => {
    if (proceed) owner.removeResourceFrom(card, count, {removingPlayer: removal.player, log: removal.log});
    removal.cb({card, owner, proceed});
    return undefined;
  };
  if (!removal.blockable) {resolve(true); return;}
  owner.maybeBlockAttack(removal.player, message('${0} ${1} from ${2}', b => b.number(count).string(card.resourceType ?? 'resources').card(card)), resolve);
}
function addPartialCardRemovals(options: OrOptions, removal: OptionalRemoval) {
  const cards = RemoveResourcesFromCard.getAvailableTargetCards(removal.player, removal.cardResource, removal.source, removal.min);
  for (const card of cards) {
    const max = Math.min(removal.count, card.resourceCount);
    if (max > 1) options.options.push(amountChoice(`Remove fewer resources from ${card.name}`, max - 1, count => removeCardResources(removal, card, count)));
  }
}

export function installRulePatches() {
  if (installed) return;
  installed = true;

  const plantExecute = RemoveAnyPlants.prototype.execute;
  RemoveAnyPlants.prototype.execute = function() {
    const count = (this as unknown as {count: number}).count;
    const player = this.player;
    if (player.game.isSoloMode() && player.plants > 0) {
      const options = new OrOptions(neutralRemoval(player, 'Remove plants from the neutral opponent', true), new SelectOption('Skip removing plants'));
      addOwnPlantRemoval(options, player, count);
      addPartialPlantRemoval(options, player, player, count);
      return options;
    }
    const existing = plantExecute.call(this);
    const options = existing ?? new OrOptions(new SelectOption('Skip removing plants'));
    // Upstream returns before offering self when no opponent has plants.
    if (!existing) addOwnPlantRemoval(options, player, count);
    for (const target of player.game.players) addPartialPlantRemoval(options, player, target, count);
    return options.options.length > 1 ? options : existing;
  };

  const hiredPlay = HiredRaiders.prototype.bespokePlay;
  HiredRaiders.prototype.bespokePlay = function(player) {
    const existing = hiredPlay.call(this, player);
    const options = existing ?? new OrOptions(new SelectOption('Do not steal'));
    if (player.game.isSoloMode()) {
      // Preserve the two upstream neutral-opponent full theft options.
      options.options.push(new SelectOption('Do not steal'));
      options.options.push(amountChoice('Steal fewer steel from neutral opponent', 1, amount => player.stock.add(Resource.STEEL, amount)));
      options.options.push(amountChoice('Steal fewer M€ from neutral opponent', 2, amount => player.stock.add(Resource.MEGACREDITS, amount)));
    } else {
      for (const target of player.opponents) {
        addResourceChoices(options, player, target, Resource.STEEL, 2, false, true);
        addResourceChoices(options, player, target, Resource.MEGACREDITS, 3, false, true);
      }
    }
    addResourceChoices(options, player, player, Resource.STEEL, 2, true, true);
    addResourceChoices(options, player, player, Resource.MEGACREDITS, 3, true, true);
    return options;
  };

  const sabotagePlay = Sabotage.prototype.bespokePlay;
  Sabotage.prototype.bespokePlay = function(player) {
    const hasOwnTarget = player.titanium > 0 || player.steel > 0 || player.megaCredits > 0;
    const existing = player.game.isSoloMode() && hasOwnTarget ?
      new OrOptions(neutralRemoval(player, 'Remove resources from the neutral opponent'), noRemoval()) : sabotagePlay.call(this, player);
    const options = existing ?? new OrOptions(noRemoval());
    for (const target of player.game.players) {
      for (const [resource, limit] of [[Resource.TITANIUM, 3], [Resource.STEEL, 4], [Resource.MEGACREDITS, 7]] as const) {
        addResourceChoices(options, player, target, resource, limit, target === player);
      }
    }
    return options.options.length > 1 ? options : existing;
  };

  Flooding.prototype.bespokePlay = function(player) {
    player.game.defer(new PlaceOceanTile(player)).andThen(space => {
      if (!space) return;
      const adjacent = new Set<IPlayer>();
      for (const neighbor of player.game.board.getAdjacentSpaces(space)) {
        if (neighbor.tile && neighbor.player) adjacent.add(neighbor.player);
      }
      if (adjacent.size === 0) return;
      const opponents = [...adjacent].filter(p => p !== player);
      const options = new OrOptions();
      if (opponents.length > 0) {
        // Retain the original SelectPlayer full-amount option, then original skip.
        options.options.push(new SelectPlayer(opponents, 'Select adjacent player to remove 4 M€ from', 'Remove credits')
          .andThen(target => {target.attack(player, Resource.MEGACREDITS, 4, {log: true}); return undefined;}));
      }
      options.options.push(new SelectOption("Don't remove M€ from adjacent player"));
      for (const target of adjacent) addResourceChoices(options, player, target, Resource.MEGACREDITS, 4, target === player);
      if (options.options.length > 1) player.defer(options, Priority.BEFORE_OPPONENT_TRIGGER);
    });
    return undefined;
  };

  const resourceExecute = RemoveResourcesFromCard.prototype.execute;
  RemoveResourcesFromCard.prototype.execute = function() {
    const state = this as unknown as OptionalRemoval;
    // Never turn a mandatory removal or action cost into an optional/partial payment.
    if (state.mandatory || state.count <= 1 || state.player.game.isSoloMode()) return resourceExecute.call(this);
    const existing = resourceExecute.call(this);
    if (existing instanceof OrOptions) addPartialCardRemovals(existing, state);
    return existing;
  };

  const virusPlay = Virus.prototype.bespokePlay;
  Virus.prototype.bespokePlay = function(player) {
    // Virus flattens only the first animal choice from the deferred action above,
    // so its additional amount choices must also be appended at this level.
    const ownAnimals = player.game.isSoloMode() ? RemoveResourcesFromCard.getAvailableTargetCards(player, CardResource.ANIMAL, 'self') : [];
    const hasSoloSelfTarget = player.game.isSoloMode() && (ownAnimals.length > 0 || player.plants > 0);
    const existing = hasSoloSelfTarget ?
      new OrOptions(neutralRemoval(player, 'Remove plants or animals from the neutral opponent', true), new SelectOption('Skip removal')) : virusPlay.call(this, player);
    const options = existing instanceof OrOptions ? existing : new OrOptions(new SelectOption('Skip removal'));
    // The upstream Virus flattens the plant choices before adding its skip.
    // Keep that established full-choice/skip prefix before appended amounts.
    const partials = options.options.filter(option => option instanceof SelectAmount);
    options.options = [...options.options.filter(option => !(option instanceof SelectAmount)), ...partials];
    const removal = new RemoveResourcesFromCard(player, CardResource.ANIMAL, 2, {mandatory: false}) as unknown as OptionalRemoval;
    if (hasSoloSelfTarget) {
      if (ownAnimals.length > 0) options.options.push(new SelectCard('Remove animals from one of your cards', 'Remove animals', ownAnimals)
        .andThen(([card]) => {removeCardResources(removal, card, Math.min(2, card.resourceCount)); return undefined;}));
      addOwnPlantRemoval(options, player, 5);
      addPartialPlantRemoval(options, player, player, 5);
    }
    addPartialCardRemovals(options, removal);
    return options.options.length > 1 ? options : existing;
  };
}
