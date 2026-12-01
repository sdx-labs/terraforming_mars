import React, {useEffect, useRef, useState} from 'react';

export default function CopyTableLink({roomId}:{roomId:string}) {
  const url=`${location.origin}/#/table/${roomId}`;
  const [state,setState]=useState<'idle'|'copying'|'copied'|'manual'>('idle');
  const input=useRef<HTMLInputElement>(null),attempt=useRef(0);
  useEffect(()=>{setState('idle');return()=>{attempt.current++;};},[url]);
  useEffect(()=>{if(state==='manual'){input.current?.focus();input.current?.select();}},[state]);
  const copy=async()=>{
    const request=++attempt.current;setState('copying');
    try {
      await navigator.clipboard.writeText(url);
      if(request===attempt.current)setState('copied');
    } catch {
      if(request===attempt.current)setState('manual');
    }
  };
  return <div className="copy-table-link">
    <button type="button" disabled={state==='copying'} onClick={()=>void copy()}>{state==='copying'?'Copying link…':state==='manual'?'Try copying again':'Copy table link'}</button>
    <span role="status">{state==='copied'?'Link copied.':state==='manual'?'Automatic copy did not work. Copy the link below.':''}</span>
    {state==='manual'&&<label>Table link<input ref={input} readOnly value={url} spellCheck={false} onFocus={event=>event.target.select()}/></label>}
  </div>;
}
