export const PHASE_LABELS:Record<string,string> = {
  research:'Research', drafting:'Research draft', preludes:'Prelude choices', action:'Action phase',
  production:'Production', solar:'End of generation', intergeneration:'Next generation', end:'Final results',
};

/** Small, derived cache committed with the accepted journal, never a recovery source. */
export type SavedProgress = {
  version:1;
  decisionCount:number;
  generation:number;
  phase:string;
  requiredColors:string[];
};

export type TableProgress = {
  generation:number;
  phase:string;
  needsAction:boolean;
  waitingFor:Array<{name:string;color:string}>;
};
