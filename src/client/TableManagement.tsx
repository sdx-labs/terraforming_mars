import React, {useEffect, useId, useRef, useState} from 'react';

/** Destructive intent is confirmed against the revision the host reviewed. */
export default function TableManagement({room, disabled, command}: any) {
  const [review, setReview] = useState<{kind:'archive'|'delete';revision:number;title:string}|null>(null);
  const [confirmation, setConfirmation] = useState('');
  const previousFocus = useRef<HTMLElement|null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const label = useId();
  const close = () => {setReview(null);setConfirmation('');previousFocus.current?.focus();};
  useEffect(() => {setReview(null);setConfirmation('');}, [room.id, room.status]);
  useEffect(() => {if(review)heading.current?.focus();}, [review?.kind]);
  if(!room.isHost)return null;
  const open = (kind:'archive'|'delete') => {
    previousFocus.current = document.activeElement as HTMLElement;
    setConfirmation('');setReview({kind,revision:room.revision,title:room.title});
  };
  const stale = !!review && review.revision !== room.revision;
  return <div className="table-management">
    <details><summary>Manage game</summary><div className="table-management-menu">
      {room.table&&room.table.game.phase!=='end'&&room.status!=='archived'&&<button type="button" disabled={disabled} onClick={()=>command('pause',{paused:room.status!=='paused'})}>{room.status==='paused'?'Resume table':'Pause table'}</button>}
      {room.status==='archived'
        ?<button type="button" disabled={disabled} onClick={()=>command('restore')}>Restore game</button>
        :<button type="button" disabled={disabled} onClick={()=>open('archive')}>Archive game</button>}
      <button type="button" disabled={disabled} onClick={()=>open('delete')}>Delete game</button>
    </div></details>
    {review&&<section className="table-management-review" role="dialog" aria-modal="false" aria-labelledby={label} onKeyDown={event=>{if(event.key==='Escape'&&!disabled){event.stopPropagation();close();}}}>
      <h2 id={label} ref={heading} tabIndex={-1}>{review.kind==='delete'?'Delete game permanently?':'Archive this game?'}</h2>
      <p><strong>{review.title}</strong></p>
      {review.kind==='delete'?<><p>This removes the game and its saved progress for every player. It cannot be restored.</p><label>Type the table name to confirm<input value={confirmation} disabled={disabled||stale} autoComplete="off" onChange={event=>setConfirmation(event.target.value)}/></label></>
        :<p>This moves the game to Archived for every player and stops further moves. All progress stays saved. You can restore it at any time, even if it has not finished.</p>}
      {stale&&<p role="status" className="notice">The table changed while you were reviewing. Cancel and review the latest state before continuing.</p>}
      <div className="management-actions"><button type="button" disabled={disabled} onClick={close}>Cancel</button><button type="button" className={review.kind==='delete'?'danger':'primary'} disabled={disabled||stale||(review.kind==='delete'&&confirmation!==review.title)} onClick={()=>command(review.kind,{expectedRevision:review.revision,...(review.kind==='delete'?{confirmTitle:confirmation}:{})})}>{review.kind==='delete'?'Delete permanently':'Confirm archive'}</button></div>
    </section>}
  </div>;
}
