import React, {useEffect, useId, useRef, useState} from 'react';
import Card from './Card';
import {playedCardActionState} from './action-state';
import {browseHand, DEFAULT_HAND_VIEW, HAND_SORT_LABELS, handFilterLabels, type HandView} from './hand-view';
import {TAG_TOPICS, type Catalog} from './reference-data';
import {selectCardAction} from './table-state';
import type {ResponseModel} from './prompt-logic';

const ACTION_FILTERS={'':'All played cards',action:'Has a reusable action',used:'Used this generation',unused:'Not used this generation',offered:'Offered in your current decision'};
type ActionFilter=keyof typeof ACTION_FILTERS;

export default function PublicTableau({table,owner,catalog,selected,active,disabled,blocked,choose}:{table:any;owner:any;catalog:Catalog;selected?:string;active:boolean;disabled:boolean;blocked:string;choose:(response:ResponseModel)=>void}) {
  const [view,setView]=useState<HandView>({...DEFAULT_HAND_VIEW}),[action,setAction]=useState<ActionFilter>(''),[open,setOpen]=useState(false);
  const search=useRef<HTMLInputElement>(null),toggle=useRef<HTMLButtonElement>(null),lastFocus=useRef<HTMLElement|null>(null);
  const controls=useId(),heading=useId(),own=owner.color===table.color,knownUse=Array.isArray(owner.actionsThisGeneration);
  const entries:Array<{card:any;index:number;response:ResponseModel|null;offered:boolean;used:boolean|undefined}>=owner.tableau.map((card:any,index:number)=>{
    const response=own?selectCardAction(table.decision,card.name):null;
    const used=catalog[card.name]?.hasAction&&knownUse?owner.actionsThisGeneration.includes(card.name):undefined;
    return {card,index,response,offered:!!response,used};
  });
  // Printed tags describe cards; ongoing public tag totals remain separate.
  // Unused is a public fact, never an inference about another player's legal actions.
  const visible=browseHand(entries,catalog,{...view,hasAction:action!==''&&action!=='offered',offeredOnly:action==='offered'}).filter(entry=>action==='used'?entry.used===true:action==='unused'?entry.used===false:true);
  const labels=[...handFilterLabels(view),...(action?[ACTION_FILTERS[action]]:[])];
  const changed=labels.length>0||view.sort!=='hand';
  const hiddenChoice=own&&selected&&entries.some((entry:any)=>entry.card.name===selected)&&!visible.some(entry=>entry.card.name===selected);
  const reset=()=>{setView({...DEFAULT_HAND_VIEW});setAction('');search.current?.focus();};
  const close=()=>{setOpen(false);toggle.current?.focus();};
  useEffect(()=>{if(active&&lastFocus.current&&!lastFocus.current.isConnected&&document.activeElement===document.body)search.current?.focus();});
  return <section className="public-tableau" aria-labelledby={heading} onFocusCapture={event=>{lastFocus.current=event.target as HTMLElement;}}>
    <header><h2 id={heading}>{owner.name} · Played cards</h2><span>{owner.tableau.length} cards</span></header>
    <div className="tableau-tools"><label><span className="visually-hidden">Search played cards</span><input ref={search} type="search" maxLength={160} placeholder="Find a card, tag or rule text" value={view.query} onChange={e=>setView({...view,query:e.target.value})}/></label>
      <button ref={toggle} type="button" className="tableau-filter-toggle" aria-controls={controls} aria-expanded={open} onClick={()=>setOpen(!open)}>Filter & sort{labels.length?` · ${labels.length}`:''}</button>
    </div>
    <div id={controls} hidden={!open} onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();close();}}}>{open&&<div className="tableau-filter-controls">
      <label>Card type<select value={view.type} onChange={e=>setView({...view,type:e.target.value})}><option value="">All types</option>{['automated','active','event','corporation','prelude'].map(type=><option key={type} value={type}>{type[0].toUpperCase()+type.slice(1)}</option>)}</select></label>
      <label>Printed tag<select value={view.tag} onChange={e=>setView({...view,tag:e.target.value})}><option value="">All tags</option>{Object.keys(TAG_TOPICS).filter(tag=>tag!=='event').sort().map(tag=><option key={tag} value={tag}>{tag}</option>)}</select></label>
      <label>Card action<select value={action} onChange={e=>setAction(e.target.value as ActionFilter)}>{Object.entries(ACTION_FILTERS).filter(([key])=>own||key!=='offered').map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label>Sort played cards<select value={view.sort} onChange={e=>setView({...view,sort:e.target.value as HandView['sort']})}>{Object.entries(HAND_SORT_LABELS).map(([key,label])=><option key={key} value={key}>{key==='hand'?'Played order':label}</option>)}</select></label>
      <div className="tableau-filter-buttons"><button type="button" onClick={reset}>Reset played-card view</button><button type="button" onClick={close}>Done</button></div>
    </div>}</div>
    {changed&&<p className="tableau-view-status">{visible.length} of {owner.tableau.length} cards{labels.length?` · ${labels.join(' · ')}`:''}{view.sort!=='hand'?` · ${HAND_SORT_LABELS[view.sort]}`:''}{!open&&<button type="button" className="text-button" onClick={reset}>Reset played-card view</button>}</p>}
    {view.tag&&<p className="tableau-view-note">Filters use printed tags, including tags on events. Public tag totals above follow the game rules.</p>}
    {action==='offered'&&<p className="tableau-view-note">Uses your current decision. Waiting or another choice may offer no card actions.{blocked?` ${blocked}; selection is disabled.`:''}</p>}
    {(action==='used'||action==='unused')&&<p className="tableau-view-note">{knownUse?'Action use is public. Not used does not mean available to use.':'Action-use history is unavailable for this player; no used or unused state is assumed.'}</p>}
    {hiddenChoice&&<p className="tableau-hidden-choice">Your selected action, {selected}, is hidden by these filters. Your pending choice is unchanged. <button type="button" className="text-button" onClick={reset}>Show all played cards</button></p>}
    <div className="card-grid">{visible.map(({card,index,response}:any)=><Card key={`${card.name}:${index}`} card={card} catalog={catalog}
      actionState={playedCardActionState(table,owner,card.name,catalog,blocked)} selected={own&&selected===card.name}
      disabled={disabled} selectLabel="Choose action" select={response?()=>choose(response):undefined}/>)}</div>
    {!visible.length&&<p className="tableau-empty">{owner.tableau.length?'No played cards match this view.':'No cards played yet.'}{changed&&<button type="button" className="text-button" onClick={reset}>Show all played cards</button>}</p>}
  </section>;
}
