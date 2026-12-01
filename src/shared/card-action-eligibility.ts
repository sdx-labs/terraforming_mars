import type {ProjectFailure} from './project-eligibility';

export type CardActionFailure =
  | Extract<ProjectFailure, {code: 'payment'}>
  | {code: 'stock'; resource: string; required: number; available: number}
  | {code: 'draw'; count: number}
  | {code: 'terraform-rating'}
  | {code: 'condition'};
export type UnavailableCardAction = {name: string; reason: CardActionFailure};
