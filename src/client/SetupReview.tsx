import React, {useId, useLayoutEffect, useRef, useState} from 'react';
import ChoiceReview from './ChoiceReview';
import type {CardChoiceReview} from './choice-review';

/** Keep setup totals available without letting the sticky review cover focused fields. */
export default function SetupReview({groups,id,disabled,onReview,onConfirmReview}:{groups:CardChoiceReview[];id:string;disabled:boolean;onReview:(path:number[])=>void;onConfirmReview:()=>void}) {
  const ref=useRef<HTMLDivElement>(null),toggle=useRef<HTMLButtonElement>(null),afterClose=useRef<(()=>void)|null>(null);
  const [open,setOpen]=useState(false),contentId=useId();
  const closeAnd=(action:()=>void)=>{if(open){afterClose.current=action;setOpen(false);}else action();};
  useLayoutEffect(()=>{
    const review=ref.current,scroll=review?.parentElement,panel=review?.closest<HTMLElement>('.action-region');
    if(!review||!scroll||!panel)return;
    const measure=()=>{
      const height=window.getComputedStyle(review).position==='sticky'?Math.ceil(review.getBoundingClientRect().height)+8:0;
      for(const element of [scroll,panel])element.style.setProperty('--setup-review-height',`${height}px`);
    };
    measure();
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(measure);
    observer?.observe(review);observer?.observe(panel);
    return ()=>{observer?.disconnect();for(const element of [scroll,panel])element.style.removeProperty('--setup-review-height');};
  },[open]);
  useLayoutEffect(()=>{if(!open&&afterClose.current){const action=afterClose.current;afterClose.current=null;action();}},[open]);
  const projects=groups.find(group=>group.setup),total=projects?projects.count*(projects.unitCost??0):0,funds=projects?.setup?.funds;
  return <div ref={ref} className={`setup-review ${open?'expanded':''}`} onKeyDown={event=>{if(open&&event.key==='Escape'){event.stopPropagation();closeAnd(()=>toggle.current?.focus());}}}>
    <button ref={toggle} type="button" className="setup-review-toggle" aria-expanded={open} aria-controls={contentId} disabled={disabled} onClick={()=>setOpen(!open)}>
      <span>Starting-card review</span><span>{groups.map(group=>`${group.count} ${group.label.toLowerCase()}`).join(' · ')}</span>
      <strong>Projects: {total} M€{typeof funds==='number'?` · ${funds-total} M€ left`:' · Choose a corporation'}</strong>
    </button>
    <div id={contentId} className="setup-review-content"><ChoiceReview id={id} groups={groups} disabled={disabled} onReview={path=>closeAnd(()=>onReview(path))}/><button type="button" className="setup-review-confirm" disabled={disabled} onClick={()=>closeAnd(onConfirmReview)}>Review confirmation</button></div>
  </div>;
}
