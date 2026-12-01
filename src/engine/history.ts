import type {LogMessage} from '../../vendor/terraforming-mars/src/common/logs/LogMessage';
import {recordedGeneration, type HistoryEntry} from '../shared/history';

/** Number only authorized entries: neither gaps nor totals reveal hidden events. */
export function projectHistory(logs:ReadonlyArray<LogMessage>,seatId:string):HistoryEntry[] {
  let generation:number|null=null;
  return logs.filter(log=>log.playerId===undefined||log.playerId===seatId).map((log,index)=>{
    if(log.playerId===undefined&&log.type===1)generation=recordedGeneration(log);
    return {message:log.message,data:log.data,type:log.type,sequence:index+1,
      visibility:log.playerId===undefined?'public':'private',generation};
  });
}
