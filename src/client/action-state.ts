import {ACTION_GROUP_LABELS, type ActionGroup} from '../shared/action-context';
import {selectCardAction} from './table-state';
import type {Catalog} from './reference-data';

export type CardActionState = {status: 'used' | 'offered' | 'unavailable' | 'unused' | 'blocked'; label: string};

/** The used list is public. Availability belongs only to the viewer's actual prompt. */
export function playedCardActionState(table:any, owner:any, name:string, catalog:Catalog, blocked=''):CardActionState|undefined {
  if(!catalog[name]?.hasAction||!owner.tableau?.some((card:any)=>card.name===name)||!Array.isArray(owner.actionsThisGeneration))return undefined;
  if(owner.actionsThisGeneration.includes(name))return {status:'used',label:'Used this generation'};
  if(owner.color===table.color) {
    if(selectCardAction(table.decision,name))return blocked?{status:'blocked',label:blocked}:{status:'offered',label:'Action available'};
    if(table.actionContext?.kind==='turnActions')return {status:'unavailable',label:'Action unavailable now'};
  }
  return {status:'unused',label:'Not used this generation'};
}

/** Fail back to the complete flat menu if presentation metadata is incompatible. */
export function actionGroups(table:any, optionCount:number):ActionGroup[]|null {
  const context=table?.actionContext;
  if(context?.kind!=='turnActions'||!Array.isArray(context.groups))return null;
  const seenGroups=new Set<string>(),indices:number[]=[];
  for(const group of context.groups) {
    if(!group||!Object.hasOwn(ACTION_GROUP_LABELS,group.id)||seenGroups.has(group.id)||!Array.isArray(group.indices)||!group.indices.length)return null;
    seenGroups.add(group.id);
    for(const index of group.indices) {
      if(!Number.isInteger(index)||index<0||index>=optionCount)return null;
      indices.push(index);
    }
  }
  return indices.length===optionCount&&new Set(indices).size===optionCount?context.groups:null;
}
