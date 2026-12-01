import React, {useEffect, useMemo, useRef, useState} from 'react';
import {activityEntries, activityParts, EMPTY_ACTIVITY_FILTERS, matchesActivity, type ActivityContext, type ActivityFilters, type ActivityPart} from './activity-logic';
import {recordedGeneration, type HistoryEntry} from '../shared/history';
import {useReference} from './reference-context';
import type {Catalog} from './reference-data';

type Props=ActivityContext&{history:HistoryEntry[];catalog:Catalog;active:boolean;onInspect:(color:string)=>void};
const generationLabel=(generation:number|null|undefined)=>generation==null?'Other recorded activity':`Generation ${generation}`;

function Message({parts,catalog,onInspect}:{parts:ActivityPart[];catalog:Catalog;onInspect:(color:string)=>void}) {
  const help=useReference();
  return <span className="activity-message">{parts.map((part,index)=>part.card&&catalog[part.card]?
    <button type="button" key={index} onClick={()=>help.card({name:part.card})} aria-label={`Explain ${part.text} from activity`}>{part.text}</button>:
    part.player?<button type="button" key={index} onClick={()=>onInspect(part.player!)} aria-label={`Inspect ${part.text} from activity`}>{part.text}</button>:
    part.topic?<button type="button" key={index} onClick={()=>help.topic(part.topic!)}>{part.text}</button>:<React.Fragment key={index}>{part.text}</React.Fragment>)}</span>;
}

export function RecentActivity({history,players,spaces,onOpen}:ActivityContext&{history:HistoryEntry[];onOpen:()=>void}) {
  const latest=useMemo(()=>history.findLast(entry=>entry.visibility==='public'&&recordedGeneration(entry)===null&&
    !['The id of this game is ${0}','This game id was ${0}'].includes(entry.message)),[history]);
  const text=latest?activityParts(latest,{players,spaces}).map(part=>part.text).join(''):'';
  return <section className="recent-activity" aria-label="Latest public activity"><h3>Latest public event</h3><p>{text||'Public activity will appear as the game progresses.'}</p><button type="button" className="text-button" onClick={onOpen}>View activity</button></section>;
}

export default function Activity({history,players,spaces,catalog,active,onInspect}:Props) {
  const entries=useMemo(()=>activityEntries(history,{players,spaces}),[history,players,spaces]);
  const last=history.at(-1)?.sequence??history.length;
  const [filters,setFilters]=useState<ActivityFilters>({...EMPTY_ACTIVITY_FILTERS});
  const [through,setThrough]=useState(last),[limit,setLimit]=useState(50),[focusRequest,setFocusRequest]=useState(0);
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{if(active){setThrough(last);setLimit(50);}},[active]);
  useEffect(()=>{if(focusRequest)heading.current?.focus();},[focusRequest]);
  const update=(next:ActivityFilters)=>{setFilters(next);setLimit(50);setThrough(last);};
  const fresh=entries.filter(entry=>entry.sequence>through).length;
  const matching=entries.filter(entry=>entry.sequence<=through&&matchesActivity(entry,filters)).reverse();
  const shown=matching.slice(0,limit);
  const groups=new Map<string,typeof shown>();
  for(const entry of shown){const label=generationLabel(entry.generation);groups.set(label,[...(groups.get(label)??[]),entry]);}
  const generations=[...new Set(entries.map(e=>e.generation).filter((g):g is number=>typeof g==='number'))].sort((a,b)=>b-a);
  return <section hidden={!active} className="table-detail activity-panel">
    <h2 ref={heading} className="activity-heading" tabIndex={-1}>Table activity</h2>
    <p>Recorded events, newest first. Public events and your own private entries are included.</p>
    {fresh>0&&<div className="activity-arrivals"><span role="status">{fresh} new recorded event{fresh===1?'':'s'} available.</span><button type="button" onClick={()=>{setThrough(last);setLimit(50);setFocusRequest(n=>n+1);}}>Show new events</button></div>}
    <div className="activity-filters">
      <label>Search activity<input type="search" value={filters.query} onChange={event=>update({...filters,query:event.target.value})} placeholder="Card, player or event"/></label>
      <label>Visibility<select value={filters.scope} onChange={event=>update({...filters,scope:event.target.value})}><option value="all">Public and yours</option><option value="public">Public only</option><option value="private">Your private entries</option></select></label>
      <label>Player mentioned<select value={filters.player} onChange={event=>update({...filters,player:event.target.value})}><option value="">Any player</option>{players.map(player=><option key={player.color} value={player.color}>{player.name}</option>)}</select></label>
      <label>Generation<select value={filters.generation} onChange={event=>update({...filters,generation:event.target.value})}><option value="">All recorded generations</option>{generations.map(generation=><option key={generation} value={generation}>Generation {generation}</option>)}{entries.some(e=>e.generation==null)&&<option value="unmarked">Other recorded activity</option>}</select></label>
      <button type="button" onClick={()=>update({...EMPTY_ACTIVITY_FILTERS})}>Clear filters</button>
    </div>
    <p className="activity-count">Showing {shown.length} of {matching.length} matching recorded events. New arrivals wait until you choose to show them.</p>
    {!shown.length&&<p>{entries.length?'No recorded events match these filters.':'Activity will appear after the first recorded events.'}</p>}
    {[...groups].map(([label,events])=><section className="activity-generation" key={label} aria-label={`${label} events`}><h3>{label}</h3><ol className="history">{events.map(entry=><li key={entry.sequence} data-event-sequence={entry.sequence}><span className="activity-visibility">{entry.visibility==='private'?'Only you':entry.visibility==='public'?'Public':'Recorded'}</span><Message parts={entry.parts} catalog={catalog} onInspect={onInspect}/></li>)}</ol></section>)}
    {matching.length>0&&<button type="button" className="activity-more" disabled={shown.length>=matching.length} onClick={()=>setLimit(n=>n+50)}>{shown.length>=matching.length?'All matching events shown':'Show older events'}</button>}
  </section>;
}
