import {Player} from '../../vendor/terraforming-mars/src/server/Player';
import type {IPlayer, CanAffordOptions} from '../../vendor/terraforming-mars/src/server/IPlayer';
import type {IProjectCard} from '../../vendor/terraforming-mars/src/server/cards/IProjectCard';
import type {OrOptions} from '../../vendor/terraforming-mars/src/server/inputs/OrOptions';
import {SelectStandardProjectToPlay} from '../../vendor/terraforming-mars/src/server/inputs/SelectStandardProjectToPlay';
import {StandardProjectCard} from '../../vendor/terraforming-mars/src/server/cards/StandardProjectCard';
import {CityStandardProject} from '../../vendor/terraforming-mars/src/server/cards/base/standardProjects/CityStandardProject';
import {GreeneryStandardProject} from '../../vendor/terraforming-mars/src/server/cards/base/standardProjects/GreeneryStandardProject';
import {CardRequirements} from '../../vendor/terraforming-mars/src/server/cards/requirements/CardRequirements';
import {CardRequirement} from '../../vendor/terraforming-mars/src/server/cards/requirements/CardRequirement';
import {InequalityRequirement} from '../../vendor/terraforming-mars/src/server/cards/requirements/InequalityRequirement';
import {GlobalParameterRequirement} from '../../vendor/terraforming-mars/src/server/cards/requirements/GlobalParameterRequirement';
import {getBehaviorExecutor} from '../../vendor/terraforming-mars/src/server/behavior/BehaviorExecutor';
import type {Behavior} from '../../vendor/terraforming-mars/src/server/behavior/Behavior';
import {MarsBoard} from '../../vendor/terraforming-mars/src/server/boards/MarsBoard';
import {MiningCard} from '../../vendor/terraforming-mars/src/server/cards/base/MiningCard';
import {MiningArea} from '../../vendor/terraforming-mars/src/server/cards/base/MiningArea';
import {IndustrialCenter} from '../../vendor/terraforming-mars/src/server/cards/base/IndustrialCenter';
import {UrbanizedArea} from '../../vendor/terraforming-mars/src/server/cards/base/UrbanizedArea';
import {ArtificialLake} from '../../vendor/terraforming-mars/src/server/cards/base/ArtificialLake';
import {NoctisCity} from '../../vendor/terraforming-mars/src/server/cards/base/NoctisCity';
import {CardName} from '../../vendor/terraforming-mars/src/common/cards/CardName';
import {SpaceName} from '../../vendor/terraforming-mars/src/common/boards/SpaceName';
import type {Space} from '../../vendor/terraforming-mars/src/server/boards/Space';
import {Production} from '../../vendor/terraforming-mars/src/server/player/Production';
import {PRODUCTION_MINIMUMS} from '../../vendor/terraforming-mars/src/common/constants';
import type {PlacementConstraint, ProjectFailure, RequirementFailure, StandardProjectFailure, UnavailableProject, UnavailableStandardProject} from '../shared/project-eligibility';

type Candidate = {player: IPlayer; card: IProjectCard; paymentObserved: boolean; reason?: ProjectFailure};
type RequirementTrace = {player: IPlayer; card: IProjectCard; results: Map<CardRequirement, boolean>};
type TurnTrace = {player: IPlayer; failures: Map<string, ProjectFailure>; standardFailures: Map<string, StandardProjectFailure>};
type StandardCandidate = {player: IPlayer; card: StandardProjectCard; checkingPlacement: boolean; reason?: StandardProjectFailure};
const menuFailures = new WeakMap<OrOptions, UnavailableProject[]>();
const menuStandardFailures = new WeakMap<OrOptions, UnavailableStandardProject[]>();
let turn: TurnTrace | undefined;
let candidate: Candidate | undefined;
let production: {candidate: Candidate; pending: boolean} | undefined;
let placement: {candidate: Candidate; behavior: Behavior; options?: CanAffordOptions} | undefined;
let standardCandidate: StandardCandidate | undefined;
let customPlacement: Candidate | undefined;
let cityEnergy: Candidate | undefined;
let requirements: RequirementTrace | undefined;
let installed = false;

function requirementFailure(requirement: CardRequirement): RequirementFailure {
  const detail = requirement as CardRequirement & {tag?: string; resource?: string};
  return {type: detail.type, count: detail.count, max: detail.max, all: detail.all,
    ...(detail.tag === undefined ? {} : {tag: detail.tag}),
    ...(detail.resource === undefined ? {} : {resource: detail.resource})};
}

function paymentFailure(options: CanAffordOptions): Extract<ProjectFailure, {code: 'payment'}> {
  const reserve: Extract<ProjectFailure, {code: 'payment'}>['reserve'] = {};
  for (const unit of ['megacredits','steel','titanium','plants','energy','heat'] as const) {
    const count = options.reserveUnits?.[unit] ?? 0;
    if (count > 0) reserve[unit] = count;
  }
  return {code: 'payment', cost: options.cost, reserve};
}

/** Observe the pinned engine's ORIGINAL synchronous checks. Every delegate is called
 * exactly once, with the same receiver/arguments/result/error. The diagnostic
 * projection runs no checks, replaces no callbacks/options, and adds no save data.
 * Traces are bound to the returned menu object, so they cannot outlive that decision.
 * These presentation observers do not change rules or adapter/input compatibility. */
export function installEligibilityObservers() {
  if (installed) return;
  installed = true;
  const getActions = Player.prototype.getActions;
  Player.prototype.getActions = function() {
    const previous = turn;
    const trace: TurnTrace = {player: this, failures: new Map(), standardFailures: new Map()};
    turn = trace;
    try {
      const menu = getActions.call(this);
      menuFailures.set(menu, [...trace.failures].map(([name, reason]) => ({name, reason})));
      menuStandardFailures.set(menu, [...trace.standardFailures].map(([name, reason]) => ({name, reason})));
      return menu;
    } finally { turn = previous; }
  };

  const canAct = StandardProjectCard.prototype.canAct;
  StandardProjectCard.prototype.canAct = function(player) {
    if (turn?.player !== player || !player.game.standardProjects.includes(this)) return canAct.call(this, player);
    const previous = standardCandidate;
    const trace: StandardCandidate = {player, card: this, checkingPlacement: false};
    standardCandidate = trace;
    try {
      const result = canAct.call(this, player);
      if (result) turn.standardFailures.delete(this.name);
      else turn.standardFailures.set(this.name, trace.reason ?? {code: 'condition'});
      return result;
    } finally { standardCandidate = previous; }
  };

  // These pinned bespoke checks return false only for an empty available-space
  // list. Placement can include affordability, so never label it just "board full"
  // or misreport an individual rejected space's cost as the whole project's cost.
  for (const [cardPrototype, tile] of [[CityStandardProject.prototype, 'city'], [GreeneryStandardProject.prototype, 'greenery']] as const) {
    const prototype = cardPrototype as unknown as {bespokeCanAct(this: StandardProjectCard, player: IPlayer): boolean};
    const check = prototype.bespokeCanAct;
    prototype.bespokeCanAct = function(player) {
      const trace = standardCandidate;
      if (trace?.player !== player || trace.card !== this) return check.call(this, player);
      const previous = trace.checkingPlacement;
      trace.checkingPlacement = true;
      try {
        const result = check.call(this, player);
        if (!result) trace.reason = {code: 'placement', tile};
        return result;
      } finally { trace.checkingPlacement = previous; }
    };
  }

  const canPlay = Player.prototype.canPlay;
  Player.prototype.canPlay = function(card) {
    if (turn?.player !== this) return canPlay.call(this, card);
    const previous = candidate;
    const trace: Candidate = {player: this, card, paymentObserved: false};
    candidate = trace;
    try {
      const result = canPlay.call(this, card);
      if (result) turn.failures.delete(card.name);
      else turn.failures.set(card.name, trace.reason ?? {code: 'condition'});
      return result;
    } finally { candidate = previous; }
  };

  // These pinned bespoke checks consume their own final filtered space list.
  // Observe that existing list exactly once, including adjacency/bonus/cost filters;
  // never infer a failure from an intermediate list or scan the board again.
  const constraints = new Map<string, PlacementConstraint>([
    [CardName.MINING_RIGHTS, 'metal-bonus'], [CardName.MINING_AREA, 'owned-adjacent-metal-bonus'],
    [CardName.INDUSTRIAL_CENTER, 'city-adjacent'], [CardName.URBANIZED_AREA, 'two-cities-adjacent'],
  ]);
  type SpaceCheck = {getAvailableSpaces(this: IProjectCard, player: IPlayer, options?: CanAffordOptions): ReadonlyArray<Space>};
  for (const cardPrototype of [MiningCard.prototype, MiningArea.prototype, IndustrialCenter.prototype, UrbanizedArea.prototype]) {
    const prototype = cardPrototype as unknown as SpaceCheck, check = prototype.getAvailableSpaces;
    prototype.getAvailableSpaces = function(player, options) {
      const trace = candidate?.player === player && candidate.card === this ? candidate : undefined;
      if (!trace) return check.apply(this, arguments as unknown as Parameters<typeof check>);
      const previous = customPlacement;
      customPlacement = trace;
      try {
        const result = check.apply(this, arguments as unknown as Parameters<typeof check>);
        const constraint = constraints.get(this.name);
        // Mining Area calls its parent's less restrictive filter first. Only the
        // outer result describes this card's complete placement constraint.
        if (previous !== trace && candidate === trace && result.length === 0 && constraint) {
          trace.reason = {code: 'placement', constraint};
        }
        return result;
      } finally { customPlacement = previous; }
    };
  }
  // Artificial Lake's only false branch is its original affordable-land check.
  // A completed ocean track returns true before that check and remains playable.
  const lakeCanPlay = ArtificialLake.prototype.bespokeCanPlay;
  ArtificialLake.prototype.bespokeCanPlay = function(player, options) {
    const result = lakeCanPlay.apply(this, arguments as unknown as Parameters<typeof lakeCanPlay>);
    if (result === false && candidate?.player === player && candidate.card === this) {
      candidate.reason = {code: 'placement', constraint: 'ocean-on-land'};
    }
    return result;
  };

  // These two bespoke city checks may cover their energy decrease through a
  // legal placement bonus. Observe the original coverage check, not a new scan.
  type CityCheck = {bespokeCanPlay(this: IProjectCard, player: IPlayer, options?: CanAffordOptions): boolean};
  for (const cardPrototype of [NoctisCity.prototype, UrbanizedArea.prototype]) {
    const prototype = cardPrototype as unknown as CityCheck, check = prototype.bespokeCanPlay;
    prototype.bespokeCanPlay = function(player, options) {
      const previous = cityEnergy;
      const trace = candidate?.player === player && candidate.card === this ? candidate : undefined;
      cityEnergy = trace;
      try {
        const result = check.apply(this, arguments as unknown as Parameters<typeof check>);
        // On the supported reserved-space board, Noctis City's only false
        // branch is its direct >= 1 energy-production test, with no space bonus.
        if (result === false && trace && candidate === trace && this.name === CardName.NOCTIS_CITY && player.game.board.noctisCitySpaceId !== undefined) {
          trace.reason = {code: 'production', resource: 'energy', reduction: 1, current: player.production.energy, minimum: 0};
        }
        return result;
      } finally { cityEnergy = previous; }
    };
  }
  const hasEnergyCoverage = MarsBoard.hasEnergyCoverage;
  MarsBoard.hasEnergyCoverage = function(player, spaces) {
    const result = hasEnergyCoverage.apply(this, arguments as unknown as Parameters<typeof hasEnergyCoverage>);
    if (result === false && cityEnergy && cityEnergy === candidate && cityEnergy.player === player) {
      cityEnergy.reason = {code: 'city-energy', required: 1, current: player.production.energy};
    }
    return result;
  };
  const availableCitySpaces = MarsBoard.prototype.getAvailableSpacesForCity;
  MarsBoard.prototype.getAvailableSpacesForCity = function(player, options) {
    const result = availableCitySpaces.apply(this, arguments as unknown as Parameters<typeof availableCitySpaces>);
    if (result.length === 0 && cityEnergy && cityEnergy === candidate && cityEnergy.player === player &&
        cityEnergy.card.name === CardName.NOCTIS_CITY && player.game.board === this && this.noctisCitySpaceId === undefined) {
      cityEnergy.reason = {code: 'placement'};
    }
    return result;
  };

  // Only mandatory gates of this card's root play behavior.
  // Nested alternatives and unrelated/bespoke checks must not supply its reason.
  const executor = getBehaviorExecutor(), canExecute = executor.canExecute;
  executor.canExecute = function(behavior, player, card, options) {
    const previous = production, previousPlacement = placement;
    const root = candidate?.player === player && candidate.card === card && behavior === candidate.card.behavior;
    production = root && behavior.production !== undefined ? {candidate: candidate!, pending: true} : undefined;
    placement = root && (behavior.city || behavior.greenery || behavior.tile) ? {candidate: candidate!, behavior, options} : undefined;
    try { return canExecute.apply(this, arguments as unknown as Parameters<typeof canExecute>); }
    finally { production = previous; placement = previousPlacement; }
  };
  const canAdjust = Production.prototype.canAdjust;
  Production.prototype.canAdjust = function(units) {
    const trace = production?.pending && production.candidate.player.production === this ? production : undefined;
    if (trace) trace.pending = false;
    const result = canAdjust.apply(this, arguments as unknown as Parameters<typeof canAdjust>);
    if (result === false && trace && candidate === trace.candidate) {
      // The original counter has already evaluated these units. Read own current
      // production; do not rerun the counter, compare resource stocks, or scan targets.
      for (const resource of ['megacredits','steel','titanium','plants','energy','heat'] as const) {
        const change = units[resource], current = this[resource], minimum = PRODUCTION_MINIMUMS[resource];
        if (Number.isFinite(change) && change < 0 && Number.isFinite(current) && current + change < minimum) {
          trace.candidate.reason = {code: 'production', resource, reduction: -change, current, minimum};
          break;
        }
      }
    }
    return result;
  };

  const availableSpaces = MarsBoard.prototype.getAvailableSpacesForType;
  MarsBoard.prototype.getAvailableSpacesForType = function(player, type, options) {
    const trace = placement;
    const result = availableSpaces.apply(this, arguments as unknown as Parameters<typeof availableSpaces>);
    if (result.length === 0 && trace && trace.candidate === candidate && trace.candidate.player === player &&
        player.game.board === this && trace.options === options) {
      const behavior = trace.behavior;
      const mandatory = (behavior.city && behavior.city.space === undefined && type === (behavior.city.on ?? 'city')) ||
        (behavior.greenery && type === (behavior.greenery.on ?? 'greenery')) || (behavior.tile && type === behavior.tile.on);
      // Preserve the engine's exact empty result, including affordability and
      // reserved-space restrictions. Never imply that the whole board is full.
      if (mandatory) trace.candidate.reason = {code: 'placement'};
    }
    return result;
  };

  const fixedSpaces = new Map<string, PlacementConstraint>([
    [SpaceName.PHOBOS_SPACE_HAVEN, 'phobos-space-haven'], [SpaceName.GANYMEDE_COLONY, 'ganymede-colony'],
  ]);
  const getSpace = MarsBoard.prototype.getSpaceOrThrow;
  MarsBoard.prototype.getSpaceOrThrow = function(id) {
    const result = getSpace.apply(this, arguments as unknown as Parameters<typeof getSpace>), trace = placement;
    const constraint = fixedSpaces.get(id);
    if (constraint && trace && trace.candidate === candidate && trace.candidate.player.game.board === this &&
        trace.behavior.city?.space === id && result.tile !== undefined) {
      trace.candidate.reason = {code: 'placement', constraint};
    }
    return result;
  };

  // The first canAffordInternal call is Player.canPlay's existing payment gate.
  // Later calls inside bespoke effects must not be reported as this payment gate.
  const playerPrototype = Player.prototype as unknown as {
    canAffordInternal(this: IPlayer, options: CanAffordOptions): {canAfford: boolean; redsCost: number};
  };
  const canAfford = playerPrototype.canAffordInternal;
  playerPrototype.canAffordInternal = function(options) {
    const result = canAfford.call(this, options);
    if (candidate?.player === this && !candidate.paymentObserved) {
      candidate.paymentObserved = true;
      if (!result.canAfford) candidate.reason = paymentFailure(options);
    }
    if (!result.canAfford && standardCandidate?.player === this && !standardCandidate.checkingPlacement) standardCandidate.reason = paymentFailure(options);
    return result;
  };

  const satisfies = CardRequirements.prototype.satisfies;
  CardRequirements.prototype.satisfies = function(player, card) {
    if (candidate?.player !== player || candidate.card !== card) return satisfies.call(this, player, card);
    const previous = requirements;
    const trace: RequirementTrace = {player, card, results: new Map()};
    requirements = trace;
    try {
      const result = satisfies.call(this, player, card);
      if (!result) {
        const failed = this.requirements.find(requirement => trace.results.get(requirement) === false);
        // The combined wild-tag check can fail before individual requirements run.
        candidate.reason = {code: 'requirements', ...(failed ? {requirement: requirementFailure(failed)} : {})};
      }
      return result;
    } finally { requirements = previous; }
  };

  // Record the final outcome of global-parameter modifiers, not just their inner
  // comparison. Unknown requirement classes retain the honest general explanation.
  for (const prototype of [InequalityRequirement.prototype, GlobalParameterRequirement.prototype]) {
    const check = prototype.satisfies;
    prototype.satisfies = function(player, card) {
      const result = check.call(this, player, card);
      if (requirements?.player === player && requirements.card === card) requirements.results.set(this, result);
      return result;
    };
  }
}

export function unavailableProjects(player: IPlayer, menu: OrOptions): UnavailableProject[] | undefined {
  const failures = menuFailures.get(menu);
  if (!failures) return undefined;
  // Only the viewer's own hand. Self-Replicating Robots targets and other choices
  // retain their existing prompt state until explicitly supported here.
  const hand = new Set(player.cardsInHand.map(card => card.name));
  return failures.filter(failure => hand.has(failure.name as IProjectCard['name']));
}

export function unavailableStandardProjects(menu: OrOptions): UnavailableStandardProject[] | undefined {
  const failures = menuStandardFailures.get(menu);
  if (!failures) return undefined;
  const disabled = new Set(menu.options.flatMap(option => option instanceof SelectStandardProjectToPlay ?
    option.cards.flatMap((card, index) => option.config?.enabled?.[index] === false ? [card.name] : []) : []));
  return failures.filter(failure => disabled.has(failure.name as StandardProjectCard['name']));
}
