import React, {useEffect, useId, useRef, useState} from 'react';
import Card from './Card';
import {handCardPlayState} from './action-state';
import {browseHand, DEFAULT_HAND_VIEW, HAND_SORT_LABELS, handFilterLabels, type HandView} from './hand-view';
import {TAG_TOPICS, type Catalog} from './reference-data';
import {selectProject} from './table-state';
import type {ResponseModel} from './prompt-logic';

export default function Hand({table,catalog,value,selected,compact,disabled,blocked,choose}:{table:any;catalog:Catalog;value:ResponseModel|null;selected?:string;compact:boolean;disabled:boolean;blocked:string;choose:(response:ResponseModel)=>void}) {
  const [view,setView]=useState<HandView>({...DEFAULT_HAND_VIEW}),[open,setOpen]=useState(false);
  const search=useRef<HTMLInputElement>(null),toggle=useRef<HTMLButtonElement>(null),lastFocus=useRef<HTMLElement|null>(null);
  const controls=useId();
  const entries=table.hand.map((card:any)=>{const response=selectProject(table.decision,value,card.name,table,catalog);return {card,response,offered:!!response};});
  const visible=browseHand(entries,catalog,view),labels=handFilterLabels(view);
  const hiddenChoice=selected&&entries.some((entry:any)=>entry.card.name===selected)&&!visible.some(entry=>entry.card.name===selected);
  const changed=labels.length>0||view.sort!=='hand';
  const reset=()=>{setView({...DEFAULT_HAND_VIEW});search.current?.focus();};
  const close=()=>{setOpen(false);toggle.current?.focus();};
  // A public update may remove the focused card from an offered-only view.
  // Recover only lost focus; never take it from a decision or reference control.
  useEffect(()=>{if(lastFocus.current&&!lastFocus.current.isConnected&&document.activeElement===document.body)search.current?.focus();});
  return <section className={`hand-dock ${open?'hand-filters-open':''}`} aria-label="Your private hand" onFocusCapture={event=>{
    const target=event.target as HTMLElement;lastFocus.current=target;
    // Native Tab can leave a partly visible card control outside a long hand's viewport.
    if(target.matches(':focus-visible'))target.scrollIntoView?.({block:'nearest',inline:'nearest',behavior:'instant'});
  }}>
    <header><h2>Your hand <span>{table.hand.length}</span></h2><span className="private-label">Private</span>
      <label><span className="visually-hidden">Filter your hand</span><input ref={search} type="search" maxLength={160} placeholder="Find a card, tag or rule text" value={view.query} onChange={e=>setView({...view,query:e.target.value})}/></label>
      <button ref={toggle} type="button" className="hand-filter-toggle" aria-expanded={open} aria-controls={controls} onClick={()=>setOpen(!open)}>Filter & sort{labels.length?` · ${labels.length}`:''}</button>
    </header>
    <div id={controls} className="hand-filter-controls" hidden={!open} onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();close();}}}>
      <label>Card type<select value={view.type} onChange={e=>setView({...view,type:e.target.value})}><option value="">All types</option><option value="automated">Automated</option><option value="active">Active</option><option value="event">Event</option></select></label>
      <label>Card tag<select value={view.tag} onChange={e=>setView({...view,tag:e.target.value})}><option value="">All tags</option>{Object.keys(TAG_TOPICS).filter(tag=>tag!=='event').sort().map(tag=><option key={tag} value={tag}>{tag}</option>)}</select></label>
      <label>Sort hand<select value={view.sort} onChange={e=>setView({...view,sort:e.target.value as HandView['sort']})}>{Object.entries(HAND_SORT_LABELS).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label className="check"><input type="checkbox" checked={view.offeredOnly} onChange={e=>setView({...view,offeredOnly:e.target.checked})}/>Offered to play in this decision</label>
      <label className="check"><input type="checkbox" checked={view.hasAction} onChange={e=>setView({...view,hasAction:e.target.checked})}/>Has a reusable action after play</label>
      <div className="hand-filter-buttons"><button type="button" onClick={reset}>Reset hand view</button><button type="button" onClick={close}>Done</button></div>
    </div>
    {changed&&<div className="hand-view-status"><span>{visible.length} of {table.hand.length} cards{labels.length?` · ${labels.join(' · ')}`:''}{view.sort!=='hand'?` · ${HAND_SORT_LABELS[view.sort]}`:''}</span>{!open&&<button type="button" className="text-button" onClick={reset}>Reset hand view</button>}</div>}
    {view.offeredOnly&&<p className="hand-view-note">Uses the current decision. Waiting or another choice may offer no projects.{blocked?` ${blocked}; selection is disabled.`:''}</p>}
    {hiddenChoice&&<p className="hand-hidden-choice">Your selected card, {selected}, is hidden by these filters. Your pending choice is unchanged. <button type="button" className="text-button" onClick={reset}>Show all cards</button></p>}
    <div className="hand-cards">{visible.map(({card,response,offered}:any)=><Card key={card.name} card={card} catalog={catalog} compact={compact} selected={selected===card.name} disabled={disabled} actionState={handCardPlayState(table,card.name,offered,blocked)} select={response?()=>choose(response):undefined}/>)}{!visible.length&&<p className="muted">{table.hand.length?'No cards match this view. Change the filters or reset your hand view.':'No project cards in hand yet.'}</p>}</div>
  </section>;
}
