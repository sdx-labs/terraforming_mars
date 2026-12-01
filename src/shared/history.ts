export type HistoryDatum = {type?:number;value:string|number|ReadonlyArray<string>};
export type HistoryEntry = {
  message:string;data?:ReadonlyArray<HistoryDatum>;type?:number;
  sequence?:number;visibility?:'public'|'private';generation?:number|null;
};

/** Only the explicit supported generation marker establishes chronology. */
export function recordedGeneration(entry:HistoryEntry):number|null {
  if(entry.type!==1||entry.message!=='Generation ${0}'||entry.data?.[0]?.type!==1)return null;
  const value=entry.data[0].value;
  if(typeof value!=='string'||!/^\d+$/.test(value))return null;
  const generation=Number(value);
  return Number.isSafeInteger(generation)&&generation>0?generation:null;
}
