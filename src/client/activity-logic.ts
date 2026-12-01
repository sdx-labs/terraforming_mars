import {LogMessageDataType as DataType} from '../../vendor/terraforming-mars/src/common/logs/LogMessageDataType';
import {recordedGeneration, type HistoryDatum, type HistoryEntry} from '../shared/history';

export type ActivityPart = {text:string;card?:string;player?:string;topic?:string};
export type ActivityContext = {players:{color:string;name:string}[];spaces:{id:string;a9?:string}[]};
const tiles=['Greenery','Ocean','City','Capital','Commercial district','Ecological zone','Industrial center','Lava flows','Mining area','Mining rights','Mohole area','Natural preserve','Nuclear zone','Restricted area'];
const bonuses=['Titanium','Steel','Plant','Card','Heat','Ocean','M€','Animal','Microbe','Energy'];
const plain=(text:string)=>text.replace(/:r:mc:/g,' M€').replace(/:(?:r|cr):(\w+):/g,' $1');
const literal=(value:HistoryDatum['value'])=>Array.isArray(value)?value.join(', '):String(value);
const resource=(value:string)=>value==='megacredits'?'M€':value;

function datumParts(datum:HistoryDatum|undefined,context:ActivityContext):ActivityPart[] {
  if(!datum)return [{text:'[unavailable detail]'}];
  const value=literal(datum.value);
  if(datum.type===DataType.PLAYER){const player=context.players.find(p=>p.color===value);return [{text:player?.name??value,...(player?{player:player.color}:{})}];}
  if(datum.type===DataType.CARD)return [{text:value.replace(/:SP$/,''),card:value}];
  if(datum.type===DataType.CARDS&&Array.isArray(datum.value))return datum.value.flatMap((card,index)=>[...(index?[{text:', '}]:[]),{text:card.replace(/:SP$/,''),card}]);
  if(datum.type===DataType.AWARD)return [{text:value,topic:'awards'}];
  if(datum.type===DataType.MILESTONE)return [{text:value,topic:'milestones'}];
  if(datum.type===DataType.TILE_TYPE)return [{text:tiles[Number(value)]??`Tile ${value}`}];
  if(datum.type===DataType.SPACE_BONUS)return [{text:bonuses[Number(value)]??`Bonus ${value}`}];
  if(datum.type===DataType.SPACE){const space=context.spaces.find(s=>s.id===value);return [{text:space?.a9??(value==='c01'?'Ganymede colony':value==='c02'?'Phobos Space Haven':value)}];}
  if([DataType.RESOURCE,DataType.PRODUCTION,DataType.CARD_RESOURCE].includes(datum.type!))return [{text:resource(value)}];
  return [{text:plain(value)}];
}

/** Links are based on typed, already-authorized data, never inferred from prose. */
export function activityParts(entry:HistoryEntry,context:ActivityContext):ActivityPart[] {
  return entry.message.split(/(\$\{\d+\})/g).filter(Boolean).flatMap(part=>{
    const match=/^\$\{(\d+)\}$/.exec(part);
    return match?datumParts(entry.data?.[Number(match[1])],context):[{text:plain(part)}];
  });
}

export function activityEntries(history:HistoryEntry[],context:ActivityContext) {
  return history.map((entry,index)=>({...entry,sequence:Number.isSafeInteger(entry.sequence)&&entry.sequence!>0?entry.sequence!:index+1,
    parts:activityParts(entry,context)})).filter(entry=>!(entry.visibility==='public'&&recordedGeneration(entry)!==null));
}

export type ActivityFilters = {query:string;scope:string;player:string;generation:string};
export const EMPTY_ACTIVITY_FILTERS:ActivityFilters={query:'',scope:'all',player:'',generation:''};
export function matchesActivity(entry:HistoryEntry&{parts:ActivityPart[]},filters:ActivityFilters) {
  return (filters.scope==='all'||entry.visibility===filters.scope)&&
    (!filters.player||entry.data?.some(d=>d.type===DataType.PLAYER&&d.value===filters.player))&&
    (!filters.generation||(filters.generation==='unmarked'?entry.generation==null:String(entry.generation)===filters.generation))&&
    entry.parts.map(part=>part.text).join('').toLocaleLowerCase().includes(filters.query.trim().toLocaleLowerCase());
}
