/** Describes the existing server award numbers, without forecasting further actions. */
export type AwardScoreBasis = 'current' | 'after-production' | 'final';
export type ObjectiveScore = {color:string;score:number;claimable?:boolean};
export type Objective = {name:string;playerName?:string;color?:string;scores:ObjectiveScore[];scoreBasis?:AwardScoreBasis};
