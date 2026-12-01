import {Player} from '../../vendor/terraforming-mars/src/server/Player';
import type {CanAffordOptions, IPlayer} from '../../vendor/terraforming-mars/src/server/IPlayer';
import type {ICard} from '../../vendor/terraforming-mars/src/server/cards/ICard';
import {ActionCard} from '../../vendor/terraforming-mars/src/server/cards/ActionCard';
import {SearchForLife} from '../../vendor/terraforming-mars/src/server/cards/base/SearchForLife';
import {PowerInfrastructure} from '../../vendor/terraforming-mars/src/server/cards/base/PowerInfrastructure';
import {RobinsonIndustries} from '../../vendor/terraforming-mars/src/server/cards/prelude/RobinsonIndustries';
import {UnitedNationsMarsInitiative} from '../../vendor/terraforming-mars/src/server/cards/corporation/UnitedNationsMarsInitiative';
import {Deck} from '../../vendor/terraforming-mars/src/server/cards/Deck';
import {getBehaviorExecutor} from '../../vendor/terraforming-mars/src/server/behavior/BehaviorExecutor';
import type {Behavior} from '../../vendor/terraforming-mars/src/server/behavior/Behavior';
import type {OrOptions} from '../../vendor/terraforming-mars/src/server/inputs/OrOptions';
import {SelectCard} from '../../vendor/terraforming-mars/src/server/inputs/SelectCard';
import {RemoveResourcesFromCard} from '../../vendor/terraforming-mars/src/server/deferredActions/RemoveResourcesFromCard';
import type {ActionStockShortfall, CardActionFailure, UnavailableCardAction} from '../shared/card-action-eligibility';

type Turn = {player: IPlayer; failures: Map<string, CardActionFailure>};
type Check = {player: IPlayer; card: ICard; direct: boolean; depth: number; behavior?: Behavior; heat?: number; reason?: CardActionFailure; alternatives?:Map<Behavior,{allowed:boolean;shortfall?:ActionStockShortfall}>};
const menus = new WeakMap<OrOptions, UnavailableCardAction[]>();
let turn: Turn | undefined, check: Check | undefined;
let installed = false;
const scoped = () => check && (check.direct || (check.depth === 1 && !check.behavior?.or));

/** Bounded diagnostics of literal mandatory costs after an observed failed root
 * behavior. These read own stock, never run another rules check. Unsupported costs
 * retain a general explanation; heat uses an observed reading. */
function literalShortfall(behavior: Behavior, trace: Check): ActionStockShortfall | undefined {
  const spend = behavior.spend;
  if (!spend || behavior.or) return undefined;
  for (const resource of ['steel','titanium','plants','heat','energy'] as const) {
    const required = spend[resource], available = resource === 'heat' ? trace.heat : trace.player[resource];
    if (typeof required === 'number' && typeof available === 'number' && required > available) return {code:'stock',resource,required,available};
  }
  return undefined;
}

/** Observe the original synchronous action gates once. No action callback is
 * invoked, no gate is rerun, and ephemeral traces never enter a game save. */
export function installCardActionObservers() {
  if (installed) return;
  installed = true;
  const getActions = Player.prototype.getActions;
  Player.prototype.getActions = function() {
    const previous = turn, trace: Turn = {player:this,failures:new Map()};
    turn = trace;
    try {
      const menu = getActions.call(this);
      menus.set(menu,[...trace.failures].map(([name,reason])=>({name,reason})));
      return menu;
    } finally { turn = previous; }
  };

  for (const prototype of [ActionCard.prototype, SearchForLife.prototype, PowerInfrastructure.prototype, RobinsonIndustries.prototype, UnitedNationsMarsInitiative.prototype]) {
    const canAct: (this: ICard, player: IPlayer) => boolean = prototype.canAct;
    prototype.canAct = function(player: IPlayer) {
      if (turn?.player !== player || player.tableau.get(this.name) !== this) return canAct.call(this,player);
      const previous = check, trace: Check = {player,card:this,direct:prototype !== ActionCard.prototype,depth:0};
      check = trace;
      try {
        const result = canAct.call(this,player);
        if (result) turn.failures.delete(this.name);
        else {
          if (!trace.reason && this instanceof PowerInfrastructure) trace.reason={code:'stock',resource:'energy',required:1,available:player.energy};
          if (!trace.reason && this instanceof UnitedNationsMarsInitiative && !player.hasIncreasedTerraformRatingThisGeneration) trace.reason={code:'terraform-rating'};
          turn.failures.set(this.name,trace.reason ?? {code:'condition'});
        }
        return result;
      } finally { check = previous; }
    };
  }

  const executor = getBehaviorExecutor(), canExecute = executor.canExecute;
  executor.canExecute = function(behavior,player,card,options) {
    const trace = check;
    if (!trace || trace.player !== player || trace.card !== card || trace.direct) return canExecute.call(this,behavior,player,card,options);
    trace.depth++;
    if (trace.depth === 1) {trace.behavior=behavior;trace.alternatives=behavior.or?new Map():undefined;}
    try {
      const result = canExecute.call(this,behavior,player,card,options);
      if (trace.depth === 2 && trace.behavior?.or?.behaviors.includes(behavior)) {
        trace.alternatives?.set(behavior,{allowed:result,shortfall:result?undefined:literalShortfall(behavior,{...trace,heat:undefined})});
      }
      if (trace.depth === 1) {
        if (result) trace.reason=undefined;
        else if (behavior.or) {
          const branches=behavior.or.behaviors.map(branch=>trace.alternatives?.get(branch));
          // Require every actual alternative to have failed with a known stock
          // shortfall. Mixed, nested, skipped or unsupported branches stay general.
          trace.reason=branches.length>1&&branches.length<=4&&branches.every(branch=>branch?.allowed===false&&branch.shortfall)
            ?{code:'alternative-stock',options:branches.map(branch=>branch!.shortfall!)}:undefined;
        } else trace.reason ??= literalShortfall(behavior,trace);
      }
      return result;
    } finally { trace.depth--; }
  };

  const playerPrototype = Player.prototype as unknown as {
    canAffordInternal(this: IPlayer, options: CanAffordOptions): {canAfford:boolean;redsCost:number};
  };
  const canAfford = playerPrototype.canAffordInternal;
  playerPrototype.canAffordInternal = function(options) {
    const result = canAfford.call(this,options);
    if (!result.canAfford && check?.player === this && scoped() && options.cost > 0 &&
        (check.direct || options.cost === check.behavior?.spend?.megacredits)) {
      check.reason={code:'payment',cost:options.cost,reserve:{}};
    }
    return result;
  };

  const availableHeat = Player.prototype.availableHeat;
  Player.prototype.availableHeat = function() {
    const result = availableHeat.call(this);
    if (check?.player === this && scoped()) check.heat=result;
    return result;
  };

  const canDraw = Deck.prototype.canDraw;
  Deck.prototype.canDraw = function(count) {
    const result = canDraw.call(this,count);
    if (!result && check?.player.game.projectDeck === this && scoped()) check.reason={code:'draw',count};
    return result;
  };

  const getTargets = RemoveResourcesFromCard.getAvailableTargetCards;
  RemoveResourcesFromCard.getAvailableTargetCards = function(player,resource,source='all',count=1) {
    const result=getTargets.apply(this,arguments as unknown as Parameters<typeof getTargets>);
    const trace=check,removal=trace?.behavior?.removeResourcesFromAnyCard;
    if(result.length===0 && trace?.player===player && !trace.direct && scoped() && removal &&
        removal.type===resource && (removal.source??'self')===source && typeof resource==='string' &&
        Number.isSafeInteger(count) && count>0) {
      trace.reason={code:'resource-target',resource,count,source};
    }
    return result;
  };
}

export function unavailableCardActions(player: IPlayer, menu: OrOptions): UnavailableCardAction[] | undefined {
  const failures = menus.get(menu);
  if (!failures) return undefined;
  const offered = new Set(menu.options.flatMap(option => option instanceof SelectCard && option.config.selectBlueCardAction ? option.cards.map(card=>card.name) : []));
  return failures.filter(failure=>player.tableau.has(failure.name as ICard['name']) &&
    !player.actionsThisGeneration.has(failure.name as ICard['name']) && !offered.has(failure.name as ICard['name']));
}
