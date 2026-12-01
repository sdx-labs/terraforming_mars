import {ACTION_GROUP_LABELS, type ActionGroup} from '../shared/action-context';
import {selectCardAction} from './table-state';
import type {Catalog} from './reference-data';
import type {ProjectFailure, RequirementFailure} from '../shared/project-eligibility';

export type CardActionState = {status: 'used' | 'offered' | 'unavailable' | 'unused' | 'blocked'; label: string};

function failedRequirementText(requirement: RequirementFailure): string | undefined {
  const limit = requirement.max ? 'at most' : 'at least', count = requirement.count;
  switch (requirement.type) {
    case 'O2': return `oxygen ${limit} ${count}%`;
    case 'C': return `temperature ${limit} ${count}°C`;
    case 'Ocean': return `${limit} ${count} oceans`;
    case 'TR': return `TR ${limit} ${count}`;
    case 'City': return `${limit} ${count} ${requirement.all ? 'cities on Mars' : 'cities you own'}`;
    case 'Greenery': return `${limit} ${count} ${requirement.all ? 'greenery tiles on Mars' : 'greenery tiles you own'}`;
    case 'tag': return requirement.tag ? `${limit} ${count} ${requirement.tag} tags${requirement.all ? ' across all players' : ''}` : undefined;
    case 'production': return requirement.resource ? `${limit} ${count} ${requirement.resource === 'megacredits' ? 'M€' : requirement.resource} production` : undefined;
    default: return undefined;
  }
}

export function projectFailureText(reason: ProjectFailure): string {
  if (reason.code === 'payment') {
    const reserve = Object.entries(reason.reserve).map(([unit,count]) => `${count} ${unit === 'megacredits' ? 'M€' : unit}`).join(', ');
    return reserve ? `Cannot cover the ${reason.cost} M€ payment and reserve ${reserve}.` : `Cannot pay ${reason.cost} M€ with the resources allowed for this card.`;
  }
  if (reason.code === 'requirements') {
    const detail = reason.requirement && failedRequirementText(reason.requirement);
    return detail ? `Requirement not met: ${detail}. Your requirement modifiers are included.` : 'The card requirements cannot all be met, including your requirement modifiers and wild tags.';
  }
  return 'Another play condition is not met. Check the required effects, production, and targets in the card rules.';
}

/** Only failures observed for this viewer's own hand in the actual turn menu. */
export function projectUnavailableReason(table:any, name:string):string|undefined {
  if (table?.actionContext?.kind !== 'turnActions' || !table.hand?.some((card:any)=>card.name===name)) return undefined;
  const failure = table.actionContext.unavailableProjects?.find((card:any)=>card.name===name);
  return failure ? projectFailureText(failure.reason) : undefined;
}

export function handCardPlayState(table:any, name:string, offered:boolean, blocked=''):CardActionState|undefined {
  if (offered) return blocked ? {status:'blocked',label:blocked} : {status:'offered',label:'Available to play'};
  if (table.actionContext?.kind !== 'turnActions') return undefined;
  return {status:'unavailable',label:projectUnavailableReason(table,name) ?? 'Not available in the current decision.'};
}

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
