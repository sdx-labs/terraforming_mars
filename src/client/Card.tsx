import React, {useId} from 'react';
import {useReference} from './reference-context';
import {CARD_TYPE_TOPICS, TAG_TOPICS, requirementText, type Catalog} from './reference-data';
import {LABELS} from './prompt-logic';
import {CARD_SECTION_LABELS} from '../catalog/sections';
import type {CardActionState} from './action-state';

export function TagList({tags = [], explain=false}: {tags?: string[];explain?:boolean}) {
  const help=useReference();
  const counts = new Map<string, number>();
  for(const tag of tags) counts.set(tag,(counts.get(tag)??0)+1);
  return <span className="tags">{[...counts].map(([tag,count])=>{
    const label=`${tag}${count>1?` ×${count}`:''}`;
    return explain&&TAG_TOPICS[tag]?<button type="button" className="tag tag-help" key={tag} aria-label={`Explain ${tag} tag${count>1?`; ${count} shown`:''}`} onClick={()=>help.topic(TAG_TOPICS[tag])}>{label}</button>:<span className="tag" key={tag}>{label}</span>;
  })}</span>;
}

export function CardContent({card, catalog, compact = false, owner, explain=false}: {card: any; catalog: Catalog; compact?: boolean; owner?: string;explain?:boolean}) {
  const help=useReference();
  const facts=catalog[card.name]??{name:card.name};
  const typeLabel=facts.type?.replaceAll('_',' ')??'Project';
  const cost=card.calculatedCost??facts.cost;
  const requirements=requirementText(facts.requirements);
  const sections=facts.sections??[];
  const hasSection=(kind:string)=>sections.some(section=>section.kind===kind);
  return <>
    <div className="card-heading">{explain&&CARD_TYPE_TOPICS[facts.type??'']?<button type="button" className={`card-type card-type-help type-${facts.type}`} aria-label={`Explain ${typeLabel} cards`} onClick={()=>help.topic(CARD_TYPE_TOPICS[facts.type!])}>{typeLabel}</button>:<span className={`card-type type-${facts.type}`}>{typeLabel}</span>}{typeof cost==='number'&&!['corporation','prelude'].includes(facts.type??'')&&<span className="cost">{cost} M€</span>}</div>
    <h3 className="card-name">{card.name.replace(/:SP$/,'')}</h3>
    <TagList tags={facts.tags} explain={explain}/>
    {requirements&&(compact||!hasSection('requirement'))&&<p className="card-requirement"><strong>Requires</strong> {requirements}</p>}
    {!compact&&<>
      {sections.length?<dl className="card-description card-sections">{sections.map(section=><div key={section.kind} className={`card-section section-${section.kind}`}>
        <dt>{section.kind==='effect'&&facts.type==='standard_project'?'Effect':CARD_SECTION_LABELS[section.kind]}</dt>
        <dd>{section.kind==='action'?section.text.replace(/^Action: /,''):section.text}</dd>
      </div>)}</dl>:facts.description&&<p className="card-description">{facts.description}</p>}
      {!hasSection('setup')&&typeof facts.startingMegaCredits==='number'&&<p>Starting funds: <strong>{facts.startingMegaCredits} M€</strong></p>}
      {!hasSection('scoring')&&typeof facts.victoryPoints==='number'&&<p><strong>{facts.victoryPoints} VP</strong> at scoring</p>}
      {facts.hasAction&&<p className="card-action-note">Card action · normally once per generation. Current legal actions are listed in your turn controls.</p>}
    </>}
    {typeof card.resources==='number'&&facts.resourceType&&<p className="card-resources">{card.resources} stored {facts.resourceType}</p>}
    {!!card.bonusResource?.length&&<p className="card-resources">Chosen production: {card.bonusResource.map((x:string)=>LABELS[x]??x).join(', ')}</p>}
    {owner&&<p className="card-owner">Owner: {owner}</p>}
  </>;
}

export function CardInspect({card, describedBy}: {card:any;describedBy?:string}) {
  const reference=useReference();
  return <button type="button" className="card-explain" onClick={()=>reference.card(card)} aria-describedby={describedBy} aria-label={`Read ${card.name.replace(/:SP$/,'')} rules`}>Details & rules</button>;
}

export default function Card({card, catalog, compact=false, select, selected=false, disabled=false, selectLabel='Choose to play', actionState}: {card:any;catalog:Catalog;compact?:boolean;select?:()=>void;selected?:boolean;disabled?:boolean;selectLabel?:string;actionState?:CardActionState}) {
  const stateId=useId(),describedBy=actionState?stateId:undefined;
  return <article className={`game-card type-${catalog[card.name]?.type??''} ${selected?'selected':''}`}>
    <CardContent card={card} catalog={catalog} compact={compact}/>
    {actionState&&<p id={stateId} className="card-action-state" data-state={actionState.status}>{actionState.label}</p>}
    <div className="card-controls"><CardInspect card={card} describedBy={describedBy}/>{select&&<button type="button" disabled={disabled} className="card-select" aria-describedby={describedBy} onClick={select} aria-label={`${selectLabel}: ${card.name}`}>{selected?'Selected':selectLabel}</button>}</div>
  </article>;
}
