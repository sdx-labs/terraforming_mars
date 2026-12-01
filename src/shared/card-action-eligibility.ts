import type {ProjectFailure} from './project-eligibility';

export type ActionStockShortfall = {code:'stock';resource:string;required:number;available:number};
export type CardActionFailure =
  | Extract<ProjectFailure, {code: 'payment'}>
  | ActionStockShortfall
  | {code:'alternative-stock';options:ActionStockShortfall[]}
  | {code:'resource-target';resource:string;count:number;source:'self'|'opponents'|'all'}
  | {code: 'draw'; count: number}
  | {code: 'terraform-rating'}
  | {code: 'condition'};
export type UnavailableCardAction = {name: string; reason: CardActionFailure};
