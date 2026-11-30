import React, {useCallback, useEffect, useRef, useState} from 'react';
import GameTable from './GameTable';
import ReferenceProvider from './Reference';
import TableManagement from './TableManagement';
import LobbyEditors, {SeatProfileEditor} from './LobbyEditors';
import {settingsErrors} from './lobby-logic';
import {catalogueLookup, forgetPendingRequest, newerRoom, RequestError, requestDelay, requestJSON, retainPendingAfter, roomIdFromHash, terminalTableFailure} from './state';

import type {Catalog} from './reference-data';
type Pending = {endpoint: string; body: any; tableTitle?: string};
const SYMBOLS: Record<string, string> = {red: 'R', green: 'G', yellow: 'Y', blue: 'Bu', black: 'Bk', purple: 'P'};
const uid = () => crypto.randomUUID();
const savingLabel = (type?: string) => type==='delete'?'Deleting game…':type==='archive'?'Archiving game…':type==='restore'?'Restoring game…':type==='decision'?'Saving your choice…':'Saving table changes…';

function CreateTable({busy, create, cancel, email}: any) {
  const [count, setCount] = useState(6);
  const [prelude, setPrelude] = useState(true);
  const [corporateEra, setCorporateEra] = useState(true);
  const [drafting, setDrafting] = useState(false);
  const [soloTR, setSoloTR] = useState(false);
  const [beginner, setBeginner] = useState(false);
  const presetErrors = settingsErrors({prelude, corporateEra: count === 1 || corporateEra, drafting: count > 1 && drafting, soloTR: count === 1 && soloTR}, count, beginner ? count : 0);
  const formRef = useRef<HTMLFormElement>(null);
  return <section className="panel create-panel"><div className="panel-title"><div><p className="eyebrow">New table</p><h2>Set your table</h2></div><button onClick={cancel} disabled={busy}>Cancel</button></div>
    <form ref={formRef} onSubmit={event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      create({title: String(data.get('title')), name: String(data.get('name')), beginner: count > 1 && beginner, settings: {prelude, corporateEra: count === 1 ? true : corporateEra, drafting: count === 1 ? false : drafting, soloTR: count === 1 && soloTR}, invites: Array.from({length: count - 1}, (_, i) => ({name: String(data.get(`name-${i}`)), email: String(data.get(`email-${i}`)), beginner}))});
    }}><fieldset disabled={busy}><div className="form-row"><label>Table name<input name="title" maxLength={60} required defaultValue="Friends on Mars" /></label><label>Your name<input name="name" maxLength={40} required defaultValue={email.split('@')[0].replace(/[._-]/g, ' ')} /></label></div>
      <label>Players<select value={count} onChange={e => {const next = Number(e.target.value); setCount(next); if (next === 1) setBeginner(false);}}>{[6,5,4,3,2,1].map(n => <option key={n} value={n}>{n === 1 ? 'Solo mission' : `${n} people${n === 6 ? ' · extended table' : ''}`}</option>)}</select></label>
      {count === 6 && <p className="muted">Six seats use the extended-table variant, with the usual terraforming and scoring rules.</p>}
      <div className="settings-grid"><label className="check"><input type="checkbox" checked={prelude} disabled={beginner} onChange={e => setPrelude(e.target.checked)} />Prelude</label><label className="check"><input type="checkbox" checked={count === 1 || corporateEra} disabled={count === 1} onChange={e => setCorporateEra(e.target.checked)} />Corporate Era</label>{count > 1 && <label className="check"><input type="checkbox" checked={drafting} onChange={e => setDrafting(e.target.checked)} />Research drafting</label>}{count === 1 && <label className="check"><input type="checkbox" checked={soloTR} onChange={e => setSoloTR(e.target.checked)} />63 TR objective</label>}{count > 1 && <label className="check"><input type="checkbox" checked={beginner} onChange={event => {setBeginner(event.target.checked); if (event.target.checked) setPrelude(false);}} />Beginner corporations for the crew</label>}</div>
      {beginner && <p className="notice">Each player starts with 42 M€ and ten free project cards. Prelude is off. Players can choose experienced corporations from their lobby profile before the game starts.</p>}
      {count === 1 ? <p className="notice">{prelude ? 12 : 14} generations. {soloTR ? 'Reach 63 TR before the deadline.' : 'Finish oxygen, temperature, and all nine oceans.'}</p> : <><h3>Your invited players</h3><p className="muted">Use each friend’s ChatGPT sign-in email to reserve their seat. After creating the table, share the Site with those friends through ChatGPT’s Site sharing controls and send them the table link. Creating a table does not send invitations or grant Site access.</p><div className="invite-list">{Array.from({length: count - 1}, (_, i) => <div className="form-row" key={i}><label>Player {i + 2} name<input required name={`name-${i}`} maxLength={40} placeholder={`Player ${i + 2}`} /></label><label>Player {i + 2} email<input required type="email" name={`email-${i}`} maxLength={254} autoComplete="off" placeholder="friend@example.com" /></label></div>)}</div></>}
      {!!presetErrors.length && <ul className="validation">{presetErrors.map(error => <li key={error}>{error}</li>)}</ul>}
      <button className="primary" type="submit" disabled={busy || presetErrors.length > 0}>{busy ? 'Creating…' : 'Create private table'}</button>
    </fieldset></form>
  </section>;
}

function Lobby({room, disabled, command}: any) {
  const [copied, setCopied] = useState(false);
  return <section className="panel lobby"><div className="panel-title"><div><p className="eyebrow">Players</p><h2>{room.joinedCount} of {room.playerCount} ready</h2></div><button onClick={async () => {try {await navigator.clipboard.writeText(location.href); setCopied(true);} catch {setCopied(false);}}}>{copied ? 'Link copied' : 'Copy table link'}</button></div>
    <p>Each player joins with their own ChatGPT account. Hands and starting choices stay private.</p><div className="crew-grid">{room.seats.map((s: any) => <article className={`crew-seat ${s.color}`} key={s.id}><span className={`seat-badge ${s.color}`}>{SYMBOLS[s.color]}</span><h3>{s.name}{s.yours ? ' · You' : ''}</h3><p>{s.joined ? 'Joined the table' : 'Waiting to join'}</p>{s.email && <span className="muted">{s.email}</span>}</article>)}</div>
    <p className="notice">Share this Site with the same friends using ChatGPT’s Site sharing controls, then send them this table link. A table invitation does not change Site access.</p>
    {room.status==='archived'&&<p className="notice">This game is archived. The host can restore it from Manage game.</p>}
    <div className="lobby-actions">{!room.joined && <button className="primary" disabled={disabled} onClick={() => command('join')}>Join your seat</button>}{room.isHost && <button className="primary" disabled={disabled || room.joinedCount !== room.playerCount} onClick={() => command('start')}>{room.joinedCount === room.playerCount ? 'Start game' : 'Waiting for all players'}</button>}</div>
    <SeatProfileEditor room={room} disabled={disabled} command={command} />
    <LobbyEditors key={room.id} room={room} disabled={disabled} command={command} />
    <p className="muted">Original map · {room.settings.corporateEra ? 'Corporate Era · ' : ''}{room.settings.prelude ? 'Prelude · ' : ''}{room.settings.drafting ? 'Research drafting' : 'No drafting'}</p>
  </section>;
}

export default function App() {
  const [actor, setActor] = useState<any>(null);
  const [authReady, setAuthReady] = useState(false);
  const [catalog, setCatalog] = useState<Catalog>({});
  const [catalogWarning, setCatalogWarning] = useState(false);
  const [rulesNotes,setRulesNotes]=useState<string[]>([]);
  const [roomsLoaded,setRoomsLoaded]=useState(false);
  const [showArchived,setShowArchived]=useState(false);
  const loadCatalog=()=>{setCatalogWarning(false);return requestJSON('/api/catalog').then(data=>{setCatalog(catalogueLookup(data));setRulesNotes(data.rulesNotes??[]);}).catch(()=>setCatalogWarning(true));};
  const [rooms, setRooms] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState(() => roomIdFromHash(location.hash));
  const selectedRef = useRef(selectedId);
  const [room, setRoom] = useState<any>(null);
  const roomRef = useRef<any>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPendingState] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const setPending = (operation: Pending | null) => {pendingRef.current = operation; setPendingState(operation);};
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [acceptedCount, setAcceptedCount] = useState(0);
  const [syncState, setSyncState] = useState('Connecting');
  const actorRef = useRef<any>(null);
  const cooldownRef = useRef(0);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const receive = useCallback((incoming: any) => {
    setRoom((current: any) => {const next = newerRoom(current, incoming, selectedRef.current); roomRef.current = next; return next;});
  }, []);
  const go = (id: string | null) => {if (!busyRef.current) location.hash = id ? `/table/${id}` : '';};
  const clearRecovery = () => {
    if (actorRef.current) forgetPendingRequest(actorRef.current.id);
    setPending(null); cooldownRef.current = 0; setCooldownUntil(0); setCooldownSeconds(0);
  };
  const signedOut = () => {clearRecovery(); setActor(null); actorRef.current = null; setRoom(null); roomRef.current = null; setRooms([]);setRoomsLoaded(false);};
  const report = (reason: unknown) => {
    const e = reason as RequestError;
    if (e.status === 429) {
      const until = Math.max(cooldownRef.current, Date.now() + (e.retryAfterSeconds ?? 5) * 1000);
      cooldownRef.current = until; setCooldownUntil(until); setCooldownSeconds(Math.ceil(requestDelay(until, 0) / 1000));
      setSyncState('Waiting before retry'); setError(''); return;
    }
    if (e.status === 401) signedOut();
    if (e.status === 403 || e.status === 404) {clearRecovery(); setRoom(null); roomRef.current = null;}
    if (terminalTableFailure(e)) {
      clearRecovery(); setRoom(null); roomRef.current = null;
      selectedRef.current = null; setSelectedId(null); setCreateOpen(false);
      // Leave the authoritative save alone. Removing only the local route also
      // stops repeated reads of an incompatible table without losing its error.
      history.replaceState(null, '', location.pathname + location.search);
      setSyncState('Saved table needs attention');
    }
    setError(e.message || 'The request could not be completed.');
  };

  useEffect(() => {
    if (!cooldownUntil) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const remaining = requestDelay(cooldownUntil, 0);
      setCooldownSeconds(Math.ceil(remaining / 1000));
      if (remaining > 0) timer = setTimeout(tick, Math.min(remaining, 1000));
    };
    tick(); return () => clearTimeout(timer);
  }, [cooldownUntil]);

  useEffect(() => {
    const change = () => {const id = roomIdFromHash(location.hash); selectedRef.current = id; setSelectedId(id); setRoom(null); roomRef.current = null; setCreateOpen(false); setError('');};
    window.addEventListener('hashchange', change);
    requestJSON('/api/me').then(data => {
      setActor(data); actorRef.current = data;
      try {
        const raw = sessionStorage.getItem(`mars-pending:${data.id}`);
        if (raw) {const saved = JSON.parse(raw); if (/^\/api\/rooms(?:\/g-[\w-]{16,80})?$/.test(saved.endpoint) && saved.body?.commandId) setPending(saved);}
      } catch {/* Storage is optional; the server remains authoritative. */}
    }).catch(report).finally(() => setAuthReady(true));
    void loadCatalog();
    return () => window.removeEventListener('hashchange', change);
  }, []);

  useEffect(() => {
    if (!actor) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController | null = null;
    let sequence = 0;
    const poll = async () => {
      if (cancelled) return;
      const turn = ++sequence;
      if (document.hidden) {timer = setTimeout(poll, 5000); return;}
      const delay = requestDelay(cooldownRef.current, 0);
      if (delay > 0) {timer = setTimeout(poll, delay); return;}
      // Resolve an uncertain write before spending another replay on background reads.
      if (pendingRef.current && (!selectedId || pendingRef.current.endpoint === `/api/rooms/${selectedId}`)) {timer = setTimeout(poll, 2500); return;}
      controller = new AbortController();
      try {
        if (selectedId) {
          const known = roomRef.current?.id === selectedId ? `?revision=${roomRef.current.revision}` : '';
          const result = await requestJSON(`/api/rooms/${selectedId}${known}`, undefined, controller.signal);
          if (!cancelled && turn === sequence && result && actorRef.current?.id === actor.id) receive(result.room);
        } else {
          const result = await requestJSON(showArchived?'/api/rooms?archived=true':'/api/rooms', undefined, controller.signal);
          if (!cancelled && turn === sequence && actorRef.current?.id === actor.id) {setRooms(result.rooms);setRoomsLoaded(true);}
        }
        if (!cancelled && turn === sequence) setSyncState('Saved and connected');
      } catch (reason) {
        if (!cancelled && turn === sequence && actorRef.current?.id === actor.id) {setSyncState('Reconnecting'); if ((reason as RequestError).status) report(reason);}
      } finally {if (!cancelled && turn === sequence) timer = setTimeout(poll, requestDelay(cooldownRef.current, selectedId ? 2500 : 10000));}
    };
    const focus = async () => {
      if (document.hidden) return;
      const focusTurn = ++sequence; clearTimeout(timer); controller?.abort();
      try {
        const freshActor = await requestJSON('/api/me');
        if (cancelled || focusTurn !== sequence) return;
        if (freshActor.id !== actorRef.current?.id) {
          clearRecovery(); setRoom(null); roomRef.current = null; setRooms([]); setRoomsLoaded(false); setError('');
          actorRef.current = freshActor; setActor(freshActor); return;
        }
        void poll();
      } catch (reason) {if (!cancelled && focusTurn === sequence) {report(reason); if (![401,403].includes((reason as RequestError).status)) timer = setTimeout(poll, requestDelay(cooldownRef.current, selectedId ? 2500 : 10000));}}
    };
    void poll(); window.addEventListener('focus', focus); document.addEventListener('visibilitychange', focus);
    return () => {cancelled = true; clearTimeout(timer); controller?.abort(); window.removeEventListener('focus', focus); document.removeEventListener('visibilitychange', focus);};
  }, [actor?.id, selectedId, showArchived, receive]);

  const transact = async (operation: Pending) => {
    if (busyRef.current || !actorRef.current || requestDelay(cooldownRef.current, 0) > 0) return;
    const requestActor = actorRef.current.id;
    busyRef.current = true; setBusy(true); setPending(operation); setSyncState(savingLabel(operation.body.type)); setError('');
    try {sessionStorage.setItem(`mars-pending:${requestActor}`, JSON.stringify(operation));} catch {}
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const result = await requestJSON(operation.endpoint, operation.body, controller.signal);
      if (actorRef.current?.id !== requestActor) return;
      forgetPendingRequest(requestActor);
      setPending(null); setSyncState(result.deleted?'Game deleted':operation.body.type==='archive'?'Game archived':operation.body.type==='restore'?'Game restored':'Decision saved');
      if (result.deleted) {
        setRooms(current=>current.filter(saved=>saved.id!==result.roomId));
        if(selectedRef.current===result.roomId) {
          setRoom(null);roomRef.current=null;selectedRef.current=null;setSelectedId(null);
          history.replaceState(null,'',location.pathname+location.search);
          setRoomsLoaded(false);
        }
      }
      if (operation.body.type === 'decision') setAcceptedCount(count => count + 1);
      if (result.room) {
        if (operation.endpoint === '/api/rooms' || operation.body.type === 'rematch') {
          selectedRef.current = result.room.id; setSelectedId(result.room.id); setCreateOpen(false);
          history.replaceState(null, '', `#/table/${result.room.id}`);
        }
        receive(result.room);
      }
    } catch (reason) {
      const e = reason as RequestError;
      if (actorRef.current?.id !== requestActor) return;
      if (!retainPendingAfter(e)) {
        forgetPendingRequest(requestActor);
        setPending(null);
        if (e.status === 409 && selectedRef.current) {
          try {const fresh = await requestJSON(`/api/rooms/${selectedRef.current}`); if (actorRef.current?.id === requestActor) receive(fresh.room);} catch (refreshError) {if (actorRef.current?.id === requestActor) report(refreshError); return;}
        }
      }
      report(reason);
    } finally {clearTimeout(timeout); busyRef.current = false; setBusy(false);}
  };

  const command = (type: string, extra: any = {}) => {
    if (!roomRef.current || pending) return;
    void transact({endpoint: `/api/rooms/${roomRef.current.id}`, tableTitle:roomRef.current.title, body: {commandId: uid(), expectedRevision: roomRef.current.revision, type, ...extra}});
  };

  if (!authReady) return <div className="loading"><span className="planet" /><h1>Opening Mars Private Table</h1><p>Connecting to your saved games…</p></div>;
  if (!actor) return <main className="sign-in"><div className="planet" /><p className="eyebrow">Mars Private Table</p><h1>A shared world.<br />Your own strategy.</h1><p>Terraform Mars with up to six players, or take on a solo mission. Sign in to find your private tables and saved turns.</p><a className="primary button-link" href={`/signin-with-chatgpt?return_to=${encodeURIComponent('/' + location.hash)}`} target="_top">Sign in with ChatGPT</a></main>;
  const disabled = busy || !!pending || cooldownSeconds > 0;
  return <ReferenceProvider key={`${actor.id}:${room?.id??'none'}`} catalog={catalog} notes={rulesNotes}><div className={`app-shell ${room?.table?'is-playing':''}`}><a className="skip-link" href="#main-content" onClick={event => {event.preventDefault(); document.getElementById('main-content')?.focus();}}>Skip to game</a><header className="site-header"><button className="brand" disabled={busy} onClick={() => go(null)}><span className="planet small" aria-hidden="true" /><span>Mars<span className="brand-subtitle">Private Table</span></span></button><div className="header-right"><span className="sync-state" role="status">{syncState}</span><button type="button" disabled={busy} onClick={()=>go(null)}>All tables</button><details className="account-menu"><summary>Account</summary><div><span>{actor.email}</span><a href="/signout-with-chatgpt?return_to=/" target="_top">Sign out</a><a href="https://github.com/sdx-labs/terraforming_mars" target="_blank" rel="noreferrer">Source & credits</a></div></details></div></header>
    <div className="content" id="main-content" tabIndex={-1}>
      {error && <div role="alert" className="error-banner"><span>{error}</span><button onClick={() => setError('')}>Dismiss</button></div>}
      {cooldownSeconds > 0 && <div role="status" className="notice"><strong>Please wait {cooldownSeconds} second{cooldownSeconds === 1 ? '' : 's'}</strong><p>Table updates are temporarily limited. Your saved game is safe.{pending ? ' Your exact request is kept for retry.' : ' Updates will resume automatically.'}</p></div>}
      {pending && !busy && <div role="status" className="notice retry"><div><strong>Checking the last request{pending.tableTitle?` for ${pending.tableTitle}`:' for the affected table'}</strong><p>The response may have been lost after saving. Retry this exact request to check safely; other tables remain read-only.</p>{pending.endpoint.startsWith('/api/rooms/')&&<button type="button" className="text-button" onClick={()=>go(pending.endpoint.slice('/api/rooms/'.length))}>Return to the affected table</button>}</div><button className="primary" disabled={cooldownSeconds > 0} onClick={() => void transact(pending)}>{cooldownSeconds > 0 ? `Retry in ${cooldownSeconds}s` : 'Retry last request'}</button></div>}
      {catalogWarning && <div className="notice"><p>Card reference could not be loaded. Your current game and selections are preserved.</p><button type="button" onClick={()=>void loadCatalog()}>Retry card reference</button></div>}
      {!selectedId && <><div className="page-heading"><div><p className="eyebrow">Private games</p><h1>Your tables</h1><p className="muted">Resume a saved game or create a private table.</p></div>{!createOpen && <button className="primary" disabled={disabled} onClick={() => setCreateOpen(true)}>Create a table</button>}</div>
        {createOpen ? <CreateTable busy={disabled} email={actor.email} cancel={() => setCreateOpen(false)} create={(data: any) => void transact({endpoint: '/api/rooms', tableTitle:data.title, body: {commandId: uid(), ...data}})} /> : <><nav className="room-list-tabs" aria-label="Saved games"><button type="button" aria-pressed={!showArchived} onClick={()=>{if(showArchived){setRooms([]);setRoomsLoaded(false);setShowArchived(false);}}}>Active games</button><button type="button" aria-pressed={showArchived} onClick={()=>{if(!showArchived){setRooms([]);setRoomsLoaded(false);setShowArchived(true);}}}>Archived games</button></nav><div className="room-grid">{rooms.map(saved => <button className="room-card" key={saved.id} disabled={busy} onClick={() => go(saved.id)}><span className="eyebrow">{saved.playerCount === 1 ? 'Solo mission' : `${saved.playerCount} player table`}</span><h2>{saved.title}</h2><p>{saved.status === 'lobby' ? `${saved.joinedCount} of ${saved.playerCount} joined` : saved.status}</p><span className="muted">{saved.isHost ? 'You are hosting' : saved.joined ? 'Your seat is saved' : 'You are invited'}</span></button>)}{!roomsLoaded&&<p role="status">Loading your tables…</p>}{roomsLoaded&&!rooms.length && <div className="empty-table"><h2>{showArchived?'No archived games':'No active games'}</h2><p>{showArchived?'Games archived by their host appear here. The host can restore or delete them.':'Create a six-person table or a solo mission, or find an older game under Archived games.'}</p></div>}</div></>}

      </>}
      {selectedId && !room && !error && <div className="loading"><p>Opening your table…</p></div>}
      {room && <>{!room.table&&<div className="page-heading"><div><button className="text-button" disabled={busy} onClick={() => go(null)}>All tables</button><h1>{room.title}</h1><p className="muted">{room.playerCount === 6 ? 'Six-person extended table' : room.playerCount === 1 ? 'Solo mission' : `${room.playerCount} players`} · {room.settings.prelude ? 'Base + Prelude' : 'Base game'}{room.settings.drafting ? ' · Research drafting' : ''}</p></div><TableManagement room={room} disabled={disabled} command={command}/></div>}
        {room.table ? <GameTable room={room} catalog={catalog} managementDisabled={disabled} disabled={disabled || !Object.keys(catalog).length} blocked={busy?savingLabel(pending?.body.type):pending?'Check your last request':cooldownSeconds>0?`Wait ${cooldownSeconds} seconds`:catalogWarning?'Card reference unavailable':!Object.keys(catalog).length?'Loading card reference…':''} command={command} acceptedCount={acceptedCount} /> : <Lobby room={room} disabled={disabled || room.status==='archived'} command={command} />}
      </>}
    </div><footer><span>Original interface for a private Terraforming Mars table.</span><span>Community rules engine · GPLv3 · <a href="https://github.com/sdx-labs/terraforming_mars" target="_blank" rel="noreferrer">Source & credits</a></span></footer>
  </div></ReferenceProvider>;
}
