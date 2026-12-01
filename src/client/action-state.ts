import {ACTION_GROUP_LABELS, type ActionGroup} from '../shared/action-context';
import {selectCardAction} from './table-state';
import type {Catalog} from './reference-data';
import type {ProjectFailure, RequirementFailure, StandardProjectFailure} from '../shared/project-eligibility';
import type {CardActionFailure} from '../shared/card-action-eligibility';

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

export function projectFailureText(reason: ProjectFailure, subject = 'card'): string {
  if (reason.code === 'payment') {
    const reserve = Object.entries(reason.reserve).map(([unit,count]) => `${count} ${unit === 'megacredits' ? 'M€' : unit}`).join(', ');
    return reserve ? `Cannot cover the ${reason.cost} M€ payment and reserve ${reserve}.` : `Cannot pay ${reason.cost} M€ with the resources allowed for this ${subject}.`;
  }
  if (reason.code === 'requirements') {
    const detail = reason.requirement && failedRequirementText(reason.requirement);
    return detail ? `Requirement not met: ${detail}. Your requirement modifiers are included.` : 'The card requirements cannot all be met, including your requirement modifiers and wild tags.';
  }
  if (reason.code === 'production') return `Cannot reduce ${reason.resource === 'megacredits' ? 'M€' : reason.resource} production by ${reason.reduction}: your current production is ${reason.current} (minimum ${reason.minimum}).`;
  if (reason.code === 'city-energy') return `Cannot cover the ${reason.required}-step energy-production decrease: your current production is ${reason.current}, and no legal city space provides the needed energy production.`;
  if (reason.code === 'placement') {
    if (reason.constraint === 'phobos-space-haven' || reason.constraint === 'ganymede-colony') {
      return `The reserved ${reason.constraint === 'phobos-space-haven' ? 'Phobos Space Haven' : 'Ganymede Colony'} space is already occupied.`;
    }
    const spaces = {
      'metal-bonus': 'space with a steel or titanium bonus',
      'owned-adjacent-metal-bonus': 'space with a steel or titanium bonus next to one of your non-ocean tiles',
      'city-adjacent': 'space next to a city',
      'two-cities-adjacent': 'space next to at least two cities',
      'ocean-on-land': 'unreserved land space for this ocean',
    };
    const detail = reason.constraint && spaces[reason.constraint];
    return detail ? `No legal ${detail} is available with your current resources.` : 'No legal placement is available for this card with your current resources. Check its placement rules.';
  }
  return 'Another play condition is not met. Check the required effects, production, and targets in the card rules.';
}

export function standardProjectFailureText(reason: StandardProjectFailure): string {
  if (reason.code === 'payment') return projectFailureText(reason, 'standard project');
  if (reason.code === 'placement') return `No legal ${reason.tile} placement is available for this project with your current resources.`;
  return 'This standard project is not available in the current decision. Check its requirements and placement rules.';
}

/** Require a disabled standard project in this exact ordinary-turn prompt. */
export function standardProjectUnavailableReason(table:any, name:string):string|undefined {
  if (table?.actionContext?.kind !== 'turnActions' || table.decision?.type !== 'or') return undefined;
  const offered = table.decision.options.some((option:any)=>option.type==='projectCard' && option.cards.some((card:any)=>
    card.name===name && card.isDisabled===true && card.standardProjectCanPayWith!==undefined));
  if (!offered) return undefined;
  const failure = table.actionContext.unavailableStandardProjects?.find((card:any)=>card.name===name);
  return failure ? standardProjectFailureText(failure.reason) : undefined;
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

export function cardActionFailureText(reason:CardActionFailure):string {
  if(reason.code==='payment')return projectFailureText(reason,'card action');
  if(reason.code==='stock')return `Action needs ${reason.required} ${reason.resource}; you have ${reason.available} available.`;
  if(reason.code==='alternative-stock')return `No option can be paid. This action needs either ${reason.options.map(option=>`${option.required} ${option.resource==='plants'&&option.required===1?'plant':option.resource} (${option.available} available)`).join(' or ')}.`;
  if(reason.code==='resource-target') {
    const owner=reason.source==='self'?'card of yours':reason.source==='opponents'?'opponent card':'card';
    return `No eligible ${owner} can supply ${reason.count} ${reason.resource.toLowerCase()}${reason.count===1?'':'s'} for this action. Protected resources are excluded.`;
  }
  if(reason.code==='draw')return `The project deck and discard pile cannot supply the required ${reason.count} card${reason.count===1?'':'s'}.`;
  if(reason.code==='terraform-rating')return 'First raise your Terraform Rating this generation to use this action.';
  return 'An action condition or target is unavailable. Check the action in the card rules.';
}

/** The used list is public. Availability belongs only to the viewer's actual prompt. */
export function playedCardActionState(table:any, owner:any, name:string, catalog:Catalog, blocked=''):CardActionState|undefined {
  if(!catalog[name]?.hasAction||!owner.tableau?.some((card:any)=>card.name===name)||!Array.isArray(owner.actionsThisGeneration))return undefined;
  if(owner.actionsThisGeneration.includes(name))return {status:'used',label:'Used this generation'};
  if(owner.color===table.color) {
    if(selectCardAction(table.decision,name))return blocked?{status:'blocked',label:blocked}:{status:'offered',label:'Action available'};
    if(table.actionContext?.kind==='turnActions'){
      const failure=table.actionContext.unavailableCardActions?.find((card:any)=>card.name===name);
      return {status:'unavailable',label:failure?cardActionFailureText(failure.reason):'Action unavailable now'};
    }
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
