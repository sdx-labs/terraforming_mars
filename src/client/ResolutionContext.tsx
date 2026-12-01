import React from 'react';
import {useReference} from './reference-context';
import {resolutionSourceLabel, type ResolutionContext as Context} from '../shared/resolution-context';

export default function ResolutionContext({context,spaces}: {context?:Context;spaces:any[]}) {
  const help=useReference();
  if(!context?.sources.length)return null;
  const last=context.lastSpace&&spaces.find(space=>space.id===context.lastSpace);
  return <section className="resolution-context" aria-label="Current effect and saved choices">
    <span className="resolution-label">Resolving</span>
    <ol>{context.sources.map((source,index)=><li key={`${index}:${source.kind}:${source.name}`}>{source.kind==='action'?<span>{resolutionSourceLabel(source)}</span>:<button type="button" onClick={()=>help.card({name:source.name})} aria-label={`${resolutionSourceLabel(source)}: read rules`}>{resolutionSourceLabel(source)}</button>}</li>)}</ol>
    <p>{context.confirmedChoices} confirmed choice{context.confirmedChoices===1?'':'s'} saved.{last&&` Last confirmed space: ${last.a9??last.id}.`} Review and confirm the next choice below.</p>
  </section>;
}
