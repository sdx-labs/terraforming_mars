import React, {useEffect, useId, useRef, useState} from 'react';
import {ReferenceContext} from './reference-context';
import {RULE_TOPICS, type Catalog} from './reference-data';
import {CardContent} from './Card';

export default function ReferenceProvider({catalog, notes=[], children}: {catalog:Catalog;notes?:string[];children:React.ReactNode}) {
  const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[selection,setSelection]=useState<{card?:any;topic?:string}>({});
  const priorFocus=useRef<HTMLElement|null>(null),closeButton=useRef<HTMLButtonElement>(null);
  const heading=useId();
  const topics=[...RULE_TOPICS,...notes.map((text,i)=>({id:`note-${i+1}`,title:`Rules note ${i+1}`,category:'Clarifications',text}))];
  const show=(next:{card?:any;topic?:string})=>{if(!open)priorFocus.current=document.activeElement as HTMLElement;setSelection(next);setQuery('');setOpen(true);};
  const close=()=>{setOpen(false);priorFocus.current?.focus();};
  useEffect(()=>{if(open)closeButton.current?.focus();},[open]);
  const normalized=query.toLocaleLowerCase().replace(/money|credits/g,'m€').trim();
  const matches=(text:string)=>!normalized||text.toLocaleLowerCase().includes(normalized);
  const topic=topics.find(t=>t.id===selection.topic);
  return <ReferenceContext.Provider value={{topic:id=>show({topic:id}),card:card=>show({card}),browse:()=>show({})}}>
    {children}
    {open&&<aside className="reference-panel" role="dialog" aria-modal="false" aria-labelledby={heading} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();close();}}}>
      <header><div><span className="eyebrow">Base · Corporate Era · Prelude</span><h2 id={heading}>Rules & reference</h2></div><button ref={closeButton} type="button" onClick={close} aria-label="Close rules reference">Close</button></header>
      <label className="reference-search">Find a card or rule<input type="search" placeholder="Card, resource, tag or rule" value={query} onChange={e=>{setQuery(e.target.value);setSelection({});}}/></label>
      <div className="reference-body">
        {(selection.card||topic)&&<button type="button" className="text-button" onClick={()=>setSelection({})}>All reference topics</button>}
        {selection.card?<article className="reference-card"><CardContent card={selection.card} catalog={catalog}/><button type="button" className="text-button" onClick={()=>setSelection({topic:'requirements'})}>How requirements and payment work</button></article>
          :topic?<article><p className="eyebrow">{topic.category}</p><h3>{topic.title}</h3><p>{topic.text}</p></article>
          :<><section><h3>Rules and game objects</h3><div className="reference-results">{topics.filter(t=>matches(`${t.title} ${t.category} ${t.text}`)).map(t=><button type="button" key={t.id} onClick={()=>setSelection({topic:t.id})}><strong>{t.title}</strong><span>{t.category}</span></button>)}</div></section>
          <section><h3>Card catalog · {Object.keys(catalog).length}</h3><div className="reference-results">{Object.values(catalog).filter(c=>matches(`${c.name} ${c.tags?.join(' ')} ${c.description}`)).sort((a,b)=>a.name.localeCompare(b.name)).map(c=><button type="button" key={c.name} onClick={()=>setSelection({card:{name:c.name}})}><strong>{c.name.replace(/:SP$/,'')}</strong><span>{c.type}</span></button>)}</div></section>
          {normalized&&!topics.some(t=>matches(`${t.title} ${t.category} ${t.text}`))&&!Object.values(catalog).some(c=>matches(`${c.name} ${c.tags?.join(' ')} ${c.description}`))&&<p>No matching cards or rules. Try a resource, card name, or “production”.</p>}</>}
      </div>
      <footer>Original explanations · <a href="https://fryxgames.se/wp-content/uploads/2023/04/TMRULESFINAL.pdf" target="_blank" rel="noreferrer">Base rules</a> · <a href="https://fryxgames.se/wp-content/uploads/2023/07/TM_PRELUDE_ENG_RULESi.pdf" target="_blank" rel="noreferrer">Prelude rules</a></footer>
    </aside>}
  </ReferenceContext.Provider>;
}
