import React, {useEffect, useId, useRef, useState} from 'react';
import {CardInspect} from './Card';
import {browseHand, DEFAULT_HAND_VIEW, HAND_SORT_LABELS, handFilterLabels, type HandView} from './hand-view';
import {CARD_TYPE_TOPICS, TAG_TOPICS, type Catalog} from './reference-data';
import type {PromptModel} from './prompt-logic';

/** Presentation-only browsing: selection order and whole-offer commands stay explicit. */
export default function CardChoices({prompt,selected,onChange,catalog,id,title,field,facts}:{prompt:PromptModel;selected:string[];onChange:(cards:string[])=>void;catalog:Catalog;id:string;title:string;field:Record<string,any>;facts:(card:any)=>React.ReactNode}) {
  const [view,setView]=useState<HandView>({...DEFAULT_HAND_VIEW}),[open,setOpen]=useState(false);
  const controls=useId(),toggle=useRef<HTMLButtonElement>(null),search=useRef<HTMLInputElement>(null),lastFocus=useRef<HTMLElement|null>(null);
  const entries=prompt.cards.map((card:any,index:number)=>({card,index,offered:!card.isDisabled}));
  const visible=browseHand(entries,catalog,view),labels=handFilterLabels(view),changed=labels.length>0||view.sort!=='hand';
  const hidden=selected.filter(name=>!visible.some(entry=>entry.card.name===name));
  const reset=()=>{setView({...DEFAULT_HAND_VIEW});(search.current??toggle.current)?.focus();};
  const close=()=>{setOpen(false);toggle.current?.focus();};
  useEffect(()=>{if(lastFocus.current&&!lastFocus.current.isConnected&&document.activeElement===document.body)(search.current??toggle.current)?.focus();});
  return <div className="card-choices" onFocusCapture={event=>{lastFocus.current=event.target as HTMLElement;}}>
    <div className="choice-tools"><button ref={toggle} type="button" className="choice-filter-toggle" aria-expanded={open} aria-controls={controls} onClick={()=>setOpen(!open)}>Filter & sort choices{labels.length?` · ${labels.length}`:''}</button>
      {prompt.min===0&&<button type="button" className="subtle" onClick={()=>onChange([])}>Select none</button>}
      {prompt.showSelectAll&&prompt.max>=entries.filter((entry:any)=>entry.offered).length&&<button type="button" className="subtle" onClick={()=>onChange(entries.filter((entry:any)=>entry.offered).map((entry:any)=>entry.card.name))}>{labels.length?'Select all offered cards':'Select all'}</button>}
    </div>
    <div id={controls} hidden={!open}>{open&&<div className="choice-filter-controls" onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();close();}}}>
      <label>Search these choices<input ref={search} type="search" maxLength={160} value={view.query} onChange={e=>setView({...view,query:e.target.value})} placeholder="Card, tag or rule text"/></label>
      <label>Choice type<select value={view.type} onChange={e=>setView({...view,type:e.target.value})}><option value="">All types</option>{Object.keys(CARD_TYPE_TOPICS).map(type=><option key={type} value={type}>{type.replaceAll('_',' ')}</option>)}</select></label>
      <label>Choice tag<select value={view.tag} onChange={e=>setView({...view,tag:e.target.value})}><option value="">All tags</option>{Object.keys(TAG_TOPICS).filter(tag=>tag!=='event').sort().map(tag=><option key={tag} value={tag}>{tag}</option>)}</select></label>
      <label>Sort choices<select value={view.sort} onChange={e=>setView({...view,sort:e.target.value as HandView['sort']})}>{Object.entries(HAND_SORT_LABELS).map(([key,label])=><option key={key} value={key}>{key==='hand'?'Offer order':label}</option>)}</select></label>
      <div className="choice-filter-buttons"><button type="button" onClick={reset}>Reset choice view</button><button type="button" onClick={close}>Done</button></div>
    </div>}</div>
    {changed&&<p className="choice-view-status">{visible.length} of {entries.length} cards{labels.length?` · ${labels.join(' · ')}`:''}{view.sort!=='hand'?` · ${HAND_SORT_LABELS[view.sort]}`:''}. Selection commands apply to the whole offer.{!open&&<button type="button" className="text-button" onClick={reset}>Reset choice view</button>}</p>}
    {!!hidden.length&&<p className="choice-hidden-selected">{hidden.length} selected card{hidden.length===1?' is':'s are'} hidden by these filters: {hidden.join(', ')}. They remain selected. <button type="button" className="text-button" onClick={reset}>Show all offered cards</button></p>}
    <div className="prompt-card-grid" role={prompt.max===1?'radiogroup':'group'} aria-labelledby={title?`${id}-legend`:undefined} aria-label={title?undefined:'Choose cards'} {...field}>{visible.map(({card,index}:any)=>{
      const checked=selected.includes(card.name);
      return <div className={`prompt-card ${checked?'selected':''} ${card.isDisabled?'unavailable':''}`} key={`${card.name}:${index}`}>
        <label className="card-choice-label"><input type={prompt.max===1?'radio':'checkbox'} name={id} aria-describedby={field['aria-describedby']} disabled={card.isDisabled} checked={checked} onChange={()=>onChange(prompt.max===1?[card.name]:checked?selected.filter(name=>name!==card.name):[...selected,card.name])}/>{facts(card)}</label><CardInspect card={card}/>
      </div>;
    })}{!visible.length&&<div className="choice-empty"><p>{entries.length?'No offered cards match this view.':'No cards are offered for this choice.'}</p>{changed&&<button type="button" aria-describedby={field['aria-describedby']} onClick={reset}>Show all offered cards</button>}</div>}</div>
  </div>;
}
