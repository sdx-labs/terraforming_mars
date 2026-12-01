import type {UnavailableProject, UnavailableStandardProject} from './project-eligibility';
import type {UnavailableCardAction} from './card-action-eligibility';

export const ACTION_GROUP_LABELS = {
  cards: 'Cards',
  terraforming: 'Standard projects & resources',
  objectives: 'Milestones & awards',
  other: 'Other actions',
  finish: 'End turn or pass',
} as const;
export type ActionGroup = {id: keyof typeof ACTION_GROUP_LABELS; indices: number[]};
export type ActionContext = {kind: 'turnActions'; groups: ActionGroup[]; unavailableProjects?: UnavailableProject[]; unavailableStandardProjects?: UnavailableStandardProject[]; unavailableCardActions?: UnavailableCardAction[]};
