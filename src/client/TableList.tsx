import React from 'react';
import {PHASE_LABELS, type TableProgress} from '../shared/table-progress';

type SavedTable = {id:string;title:string;status:string;updatedAt?:string;playerCount:number;joinedCount:number;
  joined:boolean;isHost:boolean;progress?:TableProgress|null};

function priority(room:SavedTable) {
  if(room.status==='archived'||room.status==='finished')return 5;
  if(room.status==='paused')return 4;
  if(room.status==='playing'&&room.progress?.needsAction)return 0;
  if(room.status==='lobby'&&(!room.joined||(room.isHost&&room.joinedCount===room.playerCount)))return 1;
  return room.status==='playing'?2:3;
}

function status(room:SavedTable) {
  if(room.status==='archived')return 'Archived';
  if(room.status==='finished')return 'Game complete';
  if(room.status==='paused')return 'Paused by host';
  if(room.status==='lobby')return !room.joined?'Join your seat':room.isHost&&room.joinedCount===room.playerCount?'Ready to start':`${room.joinedCount} of ${room.playerCount} joined`;
  if(room.progress?.needsAction)return 'Your action';
  if(room.progress)return room.progress.waitingFor.length?'Waiting for other players':'Waiting for the table';
  return 'Resume game';
}

export default function TableList({rooms,loaded,archived,busy,open}:{rooms:SavedTable[];loaded:boolean;archived:boolean;busy:boolean;open:(id:string)=>void}) {
  const ordered=[...rooms].sort((a,b)=>priority(a)-priority(b)||(Date.parse(b.updatedAt??'')-Date.parse(a.updatedAt??'')||0));
  return <div className="room-grid">{ordered.map(room=>{
    const progress=room.progress;
    const saved=room.updatedAt?new Date(room.updatedAt):null;
    const validDate=saved&&!Number.isNaN(saved.getTime());
    const action=room.status==='playing'&&progress?.needsAction;
    return <button type="button" className="room-card" key={room.id} data-needs-action={action||undefined} disabled={busy} onClick={()=>open(room.id)}>
      <span className="eyebrow">{room.playerCount===1?'Solo mission':`${room.playerCount} player table`}</span>
      <h2>{room.title}</h2><strong className="room-status">{status(room)}</strong>
      {progress&&<p className="room-progress">Generation {progress.generation} · {progress.phase==='research'&&progress.generation===1?'Starting cards':PHASE_LABELS[progress.phase]??'In progress'}</p>}
      {room.status==='playing'&&progress&&!action&&!!progress.waitingFor.length&&<p className="room-waiting">Choosing: {progress.waitingFor.map(player=>player.name).join(', ')}.</p>}
      {room.status==='playing'&&!progress&&<p className="room-progress">Open to view the current turn.</p>}
      <span className="muted">{room.isHost?'You are hosting':room.joined?'Your seat is saved':'You are invited'}</span>
      {validDate&&<small className="room-saved">Last saved <time dateTime={room.updatedAt}>{saved.toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</time></small>}
    </button>;
  })}{!loaded&&<p role="status">Loading your tables…</p>}{loaded&&!rooms.length&&<div className="empty-table"><h2>{archived?'No archived games':'No active games'}</h2><p>{archived?'Games archived by their host appear here. The host can restore or delete them.':'Create a six-person table or a solo mission, or find an older game under Archived games.'}</p></div>}</div>;
}
