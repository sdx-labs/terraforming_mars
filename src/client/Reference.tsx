import React, {useCallback, useEffect, useId, useRef, useState} from 'react';
import {ReferenceContext} from './reference-context';
import {RULE_TOPICS, cardSearchText, referenceMatches, topicSearchText, type Catalog, type RuleTopic} from './reference-data';
import {CardContent} from './Card';

export default function ReferenceProvider({catalog, notes=[], children}: {catalog:Catalog;notes?:string[];children:React.ReactNode}) {
  const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[selection,setSelection]=useState<{card?:any;topic?:string}>({});
  const priorFocus=useRef<HTMLElement|null>(null),closeButton=useRef<HTMLButtonElement>(null),search=useRef<HTMLInputElement>(null),detail=useRef<HTMLElement>(null);
  const focusRequest=useRef<'close'|'search'|'detail'|null>(null);
  const focusFallback=useRef<(()=>void)|null>(null);
  const registerFocusFallback=useCallback((callback:()=>void)=>{
    focusFallback.current=callback;
    return ()=>{if(focusFallback.current===callback)focusFallback.current=null;};
  },[]);
  const heading=useId();
  const topics:RuleTopic[]=[...RULE_TOPICS,...notes.map((text,i)=>({id:`note-${i+1}`,title:`Rules note ${i+1}`,category:'Clarifications',text}))];
  const navigate=(next:{card?:any;topic?:string})=>{focusRequest.current=next.card||next.topic?'detail':'search';setSelection(next);setQuery('');};
  const show=(next:{card?:any;topic?:string})=>{if(!open){priorFocus.current=document.activeElement as HTMLElement;focusRequest.current='close';setSelection(next);setQuery('');setOpen(true);}else navigate(next);};
  const close=()=>{
    setOpen(false);
    const origin=priorFocus.current;priorFocus.current=null;
    if(origin?.isConnected&&origin!==document.body&&!origin.closest('[hidden],[inert]')&&!origin.matches(':disabled')){
      origin.focus();
      if(document.activeElement===origin)return;
    }
    focusFallback.current?.();
  };
  useEffect(()=>{if(open&&focusRequest.current){({close:closeButton,search,detail}[focusRequest.current]).current?.focus();focusRequest.current=null;}},[open,selection]);
  const topic=topics.find(t=>t.id===selection.topic);
  const related=(topic?.related??[]).flatMap(id=>{const found=topics.find(t=>t.id===id);return found?[found]:[];});
  const browsing=open&&!selection.card&&!topic;
  const matchingTopics=browsing?topics.filter(t=>referenceMatches(query,topicSearchText(t))):[];
  const matchingCards=browsing?Object.values(catalog).filter(c=>referenceMatches(query,cardSearchText(c))).sort((a,b)=>a.name.localeCompare(b.name)):[];
  return <ReferenceContext.Provider value={{topic:id=>show({topic:id}),card:card=>show({card}),browse:()=>show({}),isOpen:open,registerFocusFallback}}>
    {children}
    {open&&<section className="reference-panel" role="dialog" aria-modal="false" aria-labelledby={heading} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();close();}}}>
      <header role="none"><div><span className="eyebrow">Base · Corporate Era · Prelude</span><h2 id={heading}>Rules & reference</h2></div><button ref={closeButton} type="button" onClick={close} aria-label="Close rules reference">Close</button></header>
      <label className="reference-search">Find a card or rule<input ref={search} type="search" placeholder="Card, resource, tag or rule" value={query} onChange={e=>{setQuery(e.target.value);setSelection({});}}/></label>
      <div className="reference-body">
        {(selection.card||topic)&&<button type="button" className="text-button" onClick={()=>navigate({})}>All reference topics</button>}
        {selection.card?<article className="reference-card" ref={detail} tabIndex={-1} aria-label={`Card rules: ${selection.card.name.replace(/:SP$/,'')}`}><CardContent card={selection.card} catalog={catalog} explain/><button type="button" className="text-button" onClick={()=>navigate({topic:'requirements'})}>How requirements work</button><button type="button" className="text-button" onClick={()=>navigate({topic:'payment'})}>How payment works</button></article>
          :topic?<article ref={detail} tabIndex={-1} aria-label={topic.title}><p className="eyebrow">{topic.category}</p><h3>{topic.title}</h3><p>{topic.text}</p>{related.length>0&&<nav className="related-topics" aria-label="Related rules"><h4>Related rules</h4>{related.map(t=><button type="button" className="text-button" key={t.id} onClick={()=>navigate({topic:t.id})}>{t.title}</button>)}</nav>}</article>
          :<><section><h3>Rules and game objects</h3><div className="reference-results">{matchingTopics.map(t=><button type="button" key={t.id} onClick={()=>navigate({topic:t.id})}><strong>{t.title}</strong><span>{t.category}</span></button>)}</div></section>
          <section><h3>Card catalog · {Object.keys(catalog).length}</h3><div className="reference-results">{matchingCards.map(c=><button type="button" key={c.name} onClick={()=>navigate({card:{name:c.name}})}><strong>{c.name.replace(/:SP$/,'')}</strong><span>{c.type?.replaceAll('_',' ')}</span></button>)}</div></section>
          {query.trim()&&!matchingTopics.length&&!matchingCards.length&&<p>No matching cards or rules. Try a resource, card name, or “production”.</p>}</>}
      </div>
      <footer role="none">Original explanations · <a href="https://fryxgames.se/wp-content/uploads/2023/04/TMRULESFINAL.pdf" target="_blank" rel="noreferrer">Base rules</a> · <a href="https://fryxgames.se/wp-content/uploads/2023/07/TM_PRELUDE_ENG_RULESi.pdf" target="_blank" rel="noreferrer">Prelude rules</a></footer>
    </section>}
  </ReferenceContext.Provider>;
}
