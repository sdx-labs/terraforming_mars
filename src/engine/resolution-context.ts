import type {IPlayer} from '../../vendor/terraforming-mars/src/server/IPlayer';
import type {PlayerInput} from '../../vendor/terraforming-mars/src/server/PlayerInput';
import type {InputResponse} from '../../vendor/terraforming-mars/src/common/inputs/InputResponse';
import {OrOptions} from '../../vendor/terraforming-mars/src/server/inputs/OrOptions';
import {SelectCard} from '../../vendor/terraforming-mars/src/server/inputs/SelectCard';
import {SelectProjectCardToPlay} from '../../vendor/terraforming-mars/src/server/inputs/SelectProjectCardToPlay';
import {SelectStandardProjectToPlay} from '../../vendor/terraforming-mars/src/server/inputs/SelectStandardProjectToPlay';
import {SelectSpace} from '../../vendor/terraforming-mars/src/server/inputs/SelectSpace';
import {turnActionMenu} from './action-context';
import type {ResolutionContext, ResolutionSource} from '../shared/resolution-context';

type Frame = ResolutionContext & {generation:number; actionNumber:number};
// Derived during ordinary accepted-input replay. Never serialize this map into a save.
const frames = new WeakMap<IPlayer,Frame>();
const supportedPhase = (player:IPlayer) => ['action','preludes'].includes(player.game.phase);

function label(input:PlayerInput, player:IPlayer):string {
  if (typeof input.title==='string') return input.title;
  const title=input.title;
  return title.message.replace(/\$\{(\d+)\}/g,(_,index)=>{
    const item=title.data[Number(index)];
    return String(item?.type===2?player.game.players.find(p=>p.color===item.value)?.name??item.value:item?.value??'');
  });
}

function selected(input:PlayerInput|undefined, response:InputResponse):{input:PlayerInput;response:InputResponse}|undefined {
  if (!input||input.type!==response?.type) return undefined;
  if (input instanceof OrOptions && response.type==='or') {
    return Number.isInteger(response.index)?selected(input.options[response.index],response.response):undefined;
  }
  return {input,response};
}

function source(player:IPlayer, waiting:PlayerInput, response:InputResponse, leaf:ReturnType<typeof selected>):ResolutionSource|undefined {
  if (!leaf) return undefined;
  const input=leaf.input, answer=leaf.response;
  if ((input instanceof SelectProjectCardToPlay || input instanceof SelectStandardProjectToPlay) && answer.type==='projectCard') {
    const card=input.cards.find(c=>c.name===answer.card);
    if (card) return {kind:input instanceof SelectStandardProjectToPlay?'standardProject':'cardPlay',name:card.name};
  }
  if (input instanceof SelectCard && answer.type==='card' && Array.isArray(answer.cards) && answer.cards.length===1) {
    const card=input.cards.find(c=>c.name===answer.cards[0]);
    if (card && input.config.selectBlueCardAction) return {kind:'cardAction',name:card.name};
    if (card?.type==='prelude' && input.title==='Select prelude card to play') return {kind:'cardPlay',name:card.name};
  }
  if (typeof input.title!=='string' && input.title.message==='Take first action of ${0} corporation') {
    const corporation=player.pendingInitialActions.find(c=>typeof input.title!=='string' && input.title.data.some(item=>item.value===c.name));
    if (corporation) return {kind:'corporationAction',name:corporation.name};
  }
  // Only the existing normal action menu supplies a generic action source.
  if (waiting===turnActionMenu(player) && waiting instanceof OrOptions && response.type==='or') {
    const branch=waiting.options[response.index];
    if (!branch || ['End Turn','Pass for this generation'].includes(label(input,player))) return undefined;
    const parent=label(branch,player),child=label(input,player);
    return {kind:'action',name:parent===child?parent:`${parent} · ${child}`};
  }
  return undefined;
}

function sameAction(player:IPlayer, frame:Frame) {
  return supportedPhase(player) && player.game.generation===frame.generation &&
    player.actionsTakenThisGame===frame.actionNumber;
}

function stillResolving(player:IPlayer, frame:Frame) {
  return sameAction(player,frame) && !!player.getWaitingFor() && !turnActionMenu(player);
}

/** Inspect only the choice already offered to this player. No callbacks, legality
 * calculations, new model generation or hidden deck/history reads occur here. */
export function prepareResolution(player:IPlayer, response:InputResponse):Frame|undefined {
  const waiting=player.getWaitingFor();
  if (!waiting || !supportedPhase(player)) return undefined;
  const prior=frames.get(player);
  const previous=prior&&stillResolving(player,prior)?prior:undefined;
  const leaf=selected(waiting,response);
  const nextSource=source(player,waiting,response,leaf);
  let sources=previous?.sources??[];
  if (nextSource && (sources.at(-1)?.kind!==nextSource.kind || sources.at(-1)?.name!==nextSource.name)) sources=[...sources,nextSource];
  if (!sources.length) return undefined;
  // Supported nested plays fit this bound; retain the originating effect if extended.
  if (sources.length>4) sources=[sources[0],...sources.slice(-3)];
  let lastSpace=previous?.lastSpace;
  if (leaf?.input instanceof SelectSpace && leaf.response.type==='space') {
    const spaceId=leaf.response.spaceId;
    if (leaf.input.spaces.some(s=>s.id===spaceId)) lastSpace=spaceId;
  }
  return {generation:player.game.generation,actionNumber:player.actionsTakenThisGame,sources,
    confirmedChoices:(previous?.confirmedChoices??0)+1,...(lastSpace?{lastSpace}:{})};
}

/** Call only after the engine accepts the input, at its existing async boundary. */
export function acceptResolution(player:IPlayer, frame:Frame|undefined) {
  // Keep the origin if a deferred choice temporarily belongs to another seat.
  // Projection still requires this player to have a pending follow-up choice.
  if (frame && sameAction(player,frame)) frames.set(player,frame);
  else frames.delete(player);
}

/** Only the requesting seat receives its context, copied as a small explicit view. */
export function resolutionContext(player:IPlayer):ResolutionContext|undefined {
  const frame=frames.get(player);
  if (!frame || !stillResolving(player,frame)) return undefined;
  return {sources:frame.sources.map(s=>({kind:s.kind,name:s.name})),confirmedChoices:frame.confirmedChoices,
    ...(frame.lastSpace?{lastSpace:frame.lastSpace}:{})};
}
