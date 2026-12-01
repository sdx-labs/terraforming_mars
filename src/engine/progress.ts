import type {Game} from '../../vendor/terraforming-mars/src/server/Game';
import type {SavedProgress} from '../shared/table-progress';

export function requiredDecisionColors(game:Game) {
  return game.players.filter(player=>{
    const input=player.getWaitingFor();
    return input!==undefined && input.optional!==true;
  }).map(player=>player.color);
}

/** Inspect existing public coordination state; never build models or run callbacks. */
export function gameProgress(game:Game, decisionCount:number):SavedProgress {
  return {version:1,decisionCount,generation:game.generation,phase:game.phase,
    requiredColors:requiredDecisionColors(game)};
}
