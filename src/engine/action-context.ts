import type {IPlayer} from '../../vendor/terraforming-mars/src/server/IPlayer';
import type {PlayerInput} from '../../vendor/terraforming-mars/src/server/PlayerInput';
import {OrOptions} from '../../vendor/terraforming-mars/src/server/inputs/OrOptions';
import {SelectCard} from '../../vendor/terraforming-mars/src/server/inputs/SelectCard';
import {SelectProjectCardToPlay} from '../../vendor/terraforming-mars/src/server/inputs/SelectProjectCardToPlay';
import {SelectStandardProjectToPlay} from '../../vendor/terraforming-mars/src/server/inputs/SelectStandardProjectToPlay';
import {ACTION_GROUP_LABELS, type ActionContext, type ActionGroup} from '../shared/action-context';
import {unavailableProjects, unavailableStandardProjects} from './project-eligibility';
import {unavailableCardActions} from './card-action-eligibility';

const title = (input: PlayerInput) => typeof input.title === 'string' ? input.title : input.title.message;

function group(input: PlayerInput): ActionGroup['id'] {
  if (input instanceof SelectStandardProjectToPlay) return 'terraforming';
  if (input instanceof SelectProjectCardToPlay) return 'cards';
  if (input instanceof SelectCard && (input.config.selectBlueCardAction || title(input) === 'Sell patents')) return 'cards';
  if (title(input) === 'Convert ${0} plants into greenery' || title(input) === 'Convert 8 heat into temperature') return 'terraforming';
  if (title(input) === 'Claim a milestone' || title(input) === 'Fund an award (${0} M€)') return 'objectives';
  if (title(input) === 'End Turn' || title(input) === 'Pass for this generation') return 'finish';
  return 'other';
}

/** Presentation metadata from the existing pinned action menu. Never call getActions,
 * canPlay, canAct or a callback here, and never reorder the engine's actual options. */
export function turnActionMenu(player: IPlayer): OrOptions | undefined {
  const input = player.getWaitingFor();
  if (player.game.phase !== 'action' || !(input instanceof OrOptions) ||
      !['Take your first action', 'Take your next action'].includes(title(input))) return undefined;
  return input;
}

export function actionContext(player: IPlayer): ActionContext | undefined {
  const input = turnActionMenu(player);
  if (!input) return undefined;
  const groups: ActionGroup[] = [];
  for (const id of Object.keys(ACTION_GROUP_LABELS) as ActionGroup['id'][]) {
    const indices = input.options.flatMap((option, index) => group(option) === id ? [index] : []);
    if (indices.length) groups.push({id, indices});
  }
  return {kind: 'turnActions', groups, unavailableProjects: unavailableProjects(player, input), unavailableStandardProjects: unavailableStandardProjects(input), unavailableCardActions: unavailableCardActions(player,input)};
}
