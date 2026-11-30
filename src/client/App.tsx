import React, {useCallback, useEffect, useRef, useState} from 'react';
import Board from './Board';
import Prompt from './Prompt';
import WaitingDecision from './WaitingDecision';
import LobbyEditors, {SeatProfileEditor} from './LobbyEditors';
import {settingsErrors} from './lobby-logic';
import {initialResponse, responseErrors} from './prompt-logic';
import {catalogueLookup, forgetPendingRequest, messageText, newerRoom, RequestError, requestDelay, requestJSON, retainPendingAfter, roomIdFromHash, terminalTableFailure} from './state';

type Catalog = Record<string, any>;
type Pending = {endpoint: string; body: any};
const RESOURCES = ['megacredits', 'steel', 'titanium', 'plants', 'energy', 'heat'];
const LABELS: Record<string, string> = {megacredits: 'M€', steel: 'Steel', titanium: 'Titanium', plants: 'Plants', energy: 'Energy', heat: 'Heat'};
const SYMBOLS: Record<string, string> = {red: 'R', green: 'G', yellow: 'Y', blue: 'B', black: 'K', purple: 'P'};
const uid = () => crypto.randomUUID();

function Cards({cards = [], catalog}: {cards?: any[]; catalog: Catalog}) {
  if (!cards.length) return <p className="muted">No cards here yet.</p>;
  return <div className="card-grid">{cards.map((card, index) => {
    const facts = catalog[card.name] ?? {};
    return <article className={`game-card type-${facts.type ?? ''}`} key={`${card.name}-${index}`}>
      <div className="card-heading"><span className="eyebrow">{facts.type ?? 'Project'} {facts.id ? `· ${facts.id}` : ''}</span>{typeof card.calculatedCost === 'number' && !['corporation', 'prelude'].includes(facts.type) && <span className="cost">Play {card.calculatedCost} M€</span>}</div>
      <h3>{card.name.replace(':SP', '')}</h3>
      {!!facts.tags?.length && <p className="tags">{facts.tags.map((tag: string) => <span className="tag" key={tag}>{tag}</span>)}</p>}
      {facts.description && <p>{typeof facts.description === 'string' ? facts.description : messageText(facts.description)}</p>}
      {typeof facts.startingMegaCredits === 'number' && <p>Starting funds: <strong>{facts.startingMegaCredits} M€</strong></p>}
      {card.resources > 0 && <p className="card-resources">{card.resources} stored {facts.resourceType ?? 'resources'}</p>}
      {!!card.bonusResource?.length && <p className="card-resources">Chosen production: {card.bonusResource.map((resource: string) => LABELS[resource] ?? resource).join(', ')}</p>}
    </article>;
  })}</div>;
}

function ResourceStrip({player}: {player: any}) {
  return <div className="resources">{RESOURCES.map(resource => <div className={`resource resource-${resource}`} key={resource}>
    <span>{LABELS[resource]}</span><strong>{player.resources[resource]}</strong><small>Prod {player.production[resource] >= 0 ? '+' : ''}{player.production[resource]}</small>
  </div>)}</div>;
}

function PlayerSummaries({table}: {table: any}) {
  const simultaneous = ['research', 'drafting'].includes(table.game.phase);
  return <section className="players-strip" aria-label="Players">{table.players.map((player: any) => <article key={player.color} className={`player-summary ${player.color} ${player.hasRequiredDecision ? 'active' : ''}`}>
    <div className="player-heading"><span className={`seat-badge ${player.color}`}>{SYMBOLS[player.color]}</span><strong>{player.name}{player.color === table.color ? ' · You' : ''}</strong></div>
    <p className="player-status">{table.game.phase === 'end' ? 'Finished' : player.hasRequiredDecision ? 'Choosing' : simultaneous ? 'Ready' : table.game.passedPlayers.includes(player.color) ? 'Passed' : 'Waiting'}{table.game.firstColor === player.color ? ' · First player' : ''}</p>
    <div className="player-numbers"><span><strong>{player.terraformRating}</strong> TR</span><span><strong>{player.cardsInHand}</strong> cards</span><span><strong>{player.resources.megacredits}</strong> M€</span></div>
  </article>)}</section>;
}

function Milestones({game, players}: {game: any; players: any[]}) {
  const explain: Record<string, string> = {Terraformer:'35 TR',Mayor:'3 cities',Gardener:'3 greeneries',Builder:'8 building tags',Planner:'16 cards in hand',Landlord:'Most owned tiles',Scientist:'Most science tags',Banker:'Highest M€ production',Thermalist:'Most heat',Miner:'Most steel + titanium'};
  const scores = (item: any) => <span className="objective-scores">{item.scores.map((s: any) => `${players.find(p => p.color === s.color)?.name ?? s.color}: ${s.score}`).join(' · ')}</span>;
  return <div className="objectives"><section><h3>Milestones</h3>{game.milestones.map((item: any) => <div className="objective" key={item.name}><strong>{item.name}</strong><span>{item.playerName ? `Claimed by ${item.playerName}` : explain[item.name]}</span>{scores(item)}</div>)}</section>
    <section><h3>Awards</h3>{game.awards.map((item: any) => <div className="objective" key={item.name}><strong>{item.name}</strong><span>{item.playerName ? `Funded by ${item.playerName}` : explain[item.name]}</span>{scores(item)}</div>)}</section></div>;
}

function Result({room}: {room: any}) {
  const table = room.table;
  const players = [...table.players].sort((a: any, b: any) => b.score.total - a.score.total || b.resources.megacredits - a.resources.megacredits);
  const solo = players.length === 1;
  return <section className="panel results"><p className="eyebrow">Mission complete</p><h2>{solo ? table.game.soloWin ? 'Objective achieved' : 'Mission ended' : 'Final standings'}</h2>
    {solo && <p>{room.settings.soloTR ? 'Reach 63 TR' : 'Complete all three terraforming parameters'} by the end of generation {table.game.lastSoloGeneration}.</p>}
    <div className="table-scroll"><table><thead><tr><th>Player</th><th>Total</th><th>TR</th><th>Cards</th><th>Greenery</th><th>Cities</th><th>Milestones</th><th>Awards</th><th>M€</th></tr></thead><tbody>{players.map((p: any) => <tr key={p.color}><th>{p.name}</th><td><strong>{p.score.total}</strong></td><td>{p.score.terraformRating}</td><td>{p.score.victoryPoints}</td><td>{p.score.greenery}</td><td>{p.score.city}</td><td>{p.score.milestones}</td><td>{p.score.awards}</td><td>{p.resources.megacredits}</td></tr>)}</tbody></table></div>
    {!solo && <p className="muted">Equal scores are separated by remaining M€. A tie after that is shared.</p>}
  </section>;
}

function Decision({room, catalog, disabled, submit, acceptedCount}: {room: any; catalog: Catalog; disabled: boolean; submit: (response: any) => void; acceptedCount: number}) {
  const table = room.table;
  const prompt = table.decision;
  const signature = JSON.stringify(prompt);
  const [response, setResponse] = useState(() => prompt ? initialResponse(prompt, table, catalog) : null);
  const [draftRevision, setDraftRevision] = useState(room.revision);
  const [edited, setEdited] = useState(false);
  const [changed, setChanged] = useState(false);
  const prior = useRef(signature);
  useEffect(() => {
    const replaced = prior.current !== signature;
    prior.current = signature;
    setResponse(prompt ? initialResponse(prompt, table, catalog) : null);
    setDraftRevision(room.revision); setEdited(false); setChanged(replaced);
  }, [signature, acceptedCount]);
  const errors = prompt && response ? responseErrors(prompt, response, table, catalog) : [];
  if (table.game.phase === 'end') return null;
  if (!prompt) return <WaitingDecision table={table} />;
  return <aside className="panel decision" aria-labelledby="decision-heading"><div className="panel-title"><span className="eyebrow">Your decision</span><span className="private-label">Private</span></div>
    <h2 id="decision-heading">{prompt.type === 'initialCards' ? 'Choose your starting cards' : messageText(prompt.title, table.players) || 'Make your selection'}</h2>
    {changed && <p className="notice">Your next decision is ready.</p>}
    {edited && draftRevision !== room.revision && <p className="notice" role="status">The table updated. Your selections are preserved; review them before confirming.</p>}
    {room.status === 'paused' && <p className="notice">The host has paused this table.</p>}
    <form onSubmit={event => {event.preventDefault(); if (!errors.length && !disabled && room.status !== 'paused') submit(response);}}>
      <fieldset disabled={disabled || room.status === 'paused'} className="decision-fields"><Prompt prompt={prompt} value={response} onChange={(value: any) => {setResponse(value); setEdited(true); setChanged(false);}} table={table} catalog={catalog} /></fieldset>
      {!!errors.length && <ul className="validation">{errors.slice(0, 5).map((error: string, i: number) => <li key={i}>{error}</li>)}</ul>}
      <button className="primary confirm" disabled={disabled || room.status === 'paused' || errors.length > 0}>{disabled ? 'Saving…' : prompt.buttonLabel === 'Save' ? 'Confirm selection' : prompt.buttonLabel || 'Confirm selection'}</button>
      <p className="save-note">Every accepted decision is saved automatically.</p>
    </form>
  </aside>;
}

function GameTable({room, catalog, disabled, command, acceptedCount}: any) {
  const table = room.table;
  const [tab, setTab] = useState('board');
  const own = table.players.find((p: any) => p.color === table.color);
  const tabs = [['board', 'Mars'], ['hand', `Hand (${table.hand.length})`], ['tableau', 'Tableaux'], ['history', 'History']];
  return <>
    <PlayerSummaries table={table} />
    <div className="global-tracks"><div><span>Generation</span><strong>{table.game.generation}{table.players.length === 1 ? <small> / {table.game.lastSoloGeneration}</small> : ''}</strong></div>
      <div><span>Oxygen</span><strong>{table.game.oxygen}<small> / 14%</small></strong><progress max="14" value={table.game.oxygen} aria-label="Oxygen" /></div>
      <div><span>Temperature</span><strong>{table.game.temperature}°<small> / +8°C</small></strong><progress max="38" value={table.game.temperature + 30} aria-label="Temperature" /></div>
      <div><span>Oceans</span><strong>{table.game.oceans}<small> / 9</small></strong><progress max="9" value={table.game.oceans} aria-label="Oceans" /></div>
    </div>
    {table.game.phase === 'end' && <Result room={room} />}
    <div className="game-layout"><main className="play-area"><div className="panel own-resources"><div className="panel-title"><h2>{own.name}’s resources</h2><span>{own.terraformRating} TR</span></div><ResourceStrip player={own} /></div>
      <nav className="game-tabs" aria-label="Table views">{tabs.map(([id, label]) => <button key={id} className={tab === id ? 'selected' : ''} onClick={() => setTab(id)} aria-pressed={tab === id}>{label}</button>)}</nav>
      {tab === 'board' && <section className="panel board-panel"><div className="panel-title"><div><p className="eyebrow">Tharsis</p><h2>The surface of Mars</h2></div><span className="muted">{table.game.deckSize} cards in deck</span></div><Board spaces={table.game.spaces} /><Milestones game={table.game} players={table.players} /></section>}
      {tab === 'hand' && <section className="panel"><div className="panel-title"><h2>Your hand</h2><span className="private-label">Only you can see this</span></div><Cards cards={table.hand} catalog={catalog} />{!!table.pendingPreludes.length && <><h3>Preludes to resolve</h3><Cards cards={table.pendingPreludes} catalog={catalog} /></>}{!!table.draftedCards.length && <><h3>Drafted cards</h3><Cards cards={table.draftedCards} catalog={catalog} /></>}</section>}
      {tab === 'tableau' && <section className="panel">{table.players.map((p: any) => <details className="tableau" key={p.color} open={p.color === table.color}><summary><span className={`seat-badge ${p.color}`}>{SYMBOLS[p.color]}</span>{p.name} · {p.tableau.length} cards</summary><ResourceStrip player={p} /><Cards cards={p.tableau} catalog={catalog} /></details>)}</section>}
      {tab === 'history' && <section className="panel"><h2>Table history</h2>{table.history?.length ? <ol className="history">{[...table.history].reverse().map((entry: any, i: number) => <li key={i}>{messageText(entry, table.players)}</li>)}</ol> : <p className="muted">Game activity will appear here after the first decisions.</p>}</section>}
    </main><Decision key={JSON.stringify(table.decision)} room={room} catalog={catalog} disabled={disabled} acceptedCount={acceptedCount} submit={(response) => command('decision', {response, promptId: table.promptId})} /></div>
  </>;
}

function CreateTable({busy, create, cancel, email}: any) {
  const [count, setCount] = useState(6);
  const [prelude, setPrelude] = useState(true);
  const [corporateEra, setCorporateEra] = useState(true);
  const [drafting, setDrafting] = useState(false);
  const [soloTR, setSoloTR] = useState(false);
  const [beginner, setBeginner] = useState(false);
  const presetErrors = settingsErrors({prelude, corporateEra: count === 1 || corporateEra, drafting: count > 1 && drafting, soloTR: count === 1 && soloTR}, count, beginner ? count : 0);
  const formRef = useRef<HTMLFormElement>(null);
  return <section className="panel create-panel"><div className="panel-title"><div><p className="eyebrow">New expedition</p><h2>Set your table</h2></div><button onClick={cancel} disabled={busy}>Cancel</button></div>
    <form ref={formRef} onSubmit={event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      create({title: String(data.get('title')), name: String(data.get('name')), beginner: count > 1 && beginner, settings: {prelude, corporateEra: count === 1 ? true : corporateEra, drafting: count === 1 ? false : drafting, soloTR: count === 1 && soloTR}, invites: Array.from({length: count - 1}, (_, i) => ({name: String(data.get(`name-${i}`)), email: String(data.get(`email-${i}`)), beginner}))});
    }}><fieldset disabled={busy}><div className="form-row"><label>Table name<input name="title" maxLength={60} required defaultValue="Friends on Mars" /></label><label>Your name<input name="name" maxLength={40} required defaultValue={email.split('@')[0].replace(/[._-]/g, ' ')} /></label></div>
      <label>Players<select value={count} onChange={e => {const next = Number(e.target.value); setCount(next); if (next === 1) setBeginner(false);}}>{[6,5,4,3,2,1].map(n => <option key={n} value={n}>{n === 1 ? 'Solo mission' : `${n} people${n === 6 ? ' · extended table' : ''}`}</option>)}</select></label>
      {count === 6 && <p className="muted">Six seats use the extended-table variant, with the usual terraforming and scoring rules.</p>}
      <div className="settings-grid"><label className="check"><input type="checkbox" checked={prelude} disabled={beginner} onChange={e => setPrelude(e.target.checked)} />Prelude</label><label className="check"><input type="checkbox" checked={count === 1 || corporateEra} disabled={count === 1} onChange={e => setCorporateEra(e.target.checked)} />Corporate Era</label>{count > 1 && <label className="check"><input type="checkbox" checked={drafting} onChange={e => setDrafting(e.target.checked)} />Research drafting</label>}{count === 1 && <label className="check"><input type="checkbox" checked={soloTR} onChange={e => setSoloTR(e.target.checked)} />63 TR objective</label>}{count > 1 && <label className="check"><input type="checkbox" checked={beginner} onChange={event => {setBeginner(event.target.checked); if (event.target.checked) setPrelude(false);}} />Beginner corporations for the crew</label>}</div>
      {beginner && <p className="notice">Each player starts with 42 M€ and ten free project cards. Prelude is off. Players can choose experienced corporations from their lobby profile before the game starts.</p>}
      {count === 1 ? <p className="notice">{prelude ? 12 : 14} generations. {soloTR ? 'Reach 63 TR before the deadline.' : 'Finish oxygen, temperature, and all nine oceans.'}</p> : <><h3>Your invited players</h3><p className="muted">Use each friend’s ChatGPT sign-in email. They’ll claim their own seat from the table link.</p><div className="invite-list">{Array.from({length: count - 1}, (_, i) => <div className="form-row" key={i}><label>Player {i + 2} name<input required name={`name-${i}`} maxLength={40} placeholder={`Player ${i + 2}`} /></label><label>Player {i + 2} email<input required type="email" name={`email-${i}`} maxLength={254} autoComplete="off" placeholder="friend@example.com" /></label></div>)}</div></>}
      {!!presetErrors.length && <ul className="validation">{presetErrors.map(error => <li key={error}>{error}</li>)}</ul>}
      <button className="primary" type="submit" disabled={busy || presetErrors.length > 0}>{busy ? 'Creating…' : 'Create private table'}</button>
    </fieldset></form>
  </section>;
}

function Lobby({room, disabled, command}: any) {
  const [copied, setCopied] = useState(false);
  return <section className="panel lobby"><div className="panel-title"><div><p className="eyebrow">Expedition crew</p><h2>{room.joinedCount} of {room.playerCount} ready</h2></div><button onClick={async () => {try {await navigator.clipboard.writeText(location.href); setCopied(true);} catch {setCopied(false);}}}>{copied ? 'Link copied' : 'Copy table link'}</button></div>
    <p>Each player joins with their own ChatGPT account. Hands and starting choices stay private.</p><div className="crew-grid">{room.seats.map((s: any) => <article className={`crew-seat ${s.color}`} key={s.id}><span className={`seat-badge ${s.color}`}>{SYMBOLS[s.color]}</span><h3>{s.name}{s.yours ? ' · You' : ''}</h3><p>{s.joined ? 'Joined the table' : 'Waiting to join'}</p>{s.email && <span className="muted">{s.email}</span>}</article>)}</div>
    <p className="notice">Share this Site with the same friends using ChatGPT’s Site sharing controls, then send them this table link. A table invitation does not change Site access.</p>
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
  const signedOut = () => {clearRecovery(); setActor(null); actorRef.current = null; setRoom(null); roomRef.current = null; setRooms([]);};
  const report = (reason: unknown) => {
    const e = reason as RequestError;
    if (e.status === 429) {
      const until = Math.max(cooldownRef.current, Date.now() + (e.retryAfterSeconds ?? 5) * 1000);
      cooldownRef.current = until; setCooldownUntil(until); setCooldownSeconds(Math.ceil(requestDelay(until, 0) / 1000));
      setSyncState('Waiting before retry'); setError(''); return;
    }
    if (e.status === 401) signedOut();
    if (e.status === 403) {clearRecovery(); setRoom(null); roomRef.current = null;}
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
    requestJSON('/api/catalog').then(data => setCatalog(catalogueLookup(data))).catch(() => setCatalogWarning(true));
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
      if (pendingRef.current) {timer = setTimeout(poll, 2500); return;}
      controller = new AbortController();
      try {
        if (selectedId) {
          const known = roomRef.current?.id === selectedId ? `?revision=${roomRef.current.revision}` : '';
          const result = await requestJSON(`/api/rooms/${selectedId}${known}`, undefined, controller.signal);
          if (!cancelled && turn === sequence && result && actorRef.current?.id === actor.id) receive(result.room);
        } else {
          const result = await requestJSON('/api/rooms', undefined, controller.signal);
          if (!cancelled && turn === sequence && actorRef.current?.id === actor.id) setRooms(result.rooms);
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
          clearRecovery(); setRoom(null); roomRef.current = null; setRooms([]); setError('');
          actorRef.current = freshActor; setActor(freshActor); return;
        }
        void poll();
      } catch (reason) {if (!cancelled && focusTurn === sequence) {report(reason); if (![401,403].includes((reason as RequestError).status)) timer = setTimeout(poll, requestDelay(cooldownRef.current, selectedId ? 2500 : 10000));}}
    };
    void poll(); window.addEventListener('focus', focus); document.addEventListener('visibilitychange', focus);
    return () => {cancelled = true; clearTimeout(timer); controller?.abort(); window.removeEventListener('focus', focus); document.removeEventListener('visibilitychange', focus);};
  }, [actor?.id, selectedId, receive]);

  const transact = async (operation: Pending) => {
    if (busyRef.current || !actorRef.current || requestDelay(cooldownRef.current, 0) > 0) return;
    const requestActor = actorRef.current.id;
    busyRef.current = true; setBusy(true); setPending(operation); setError('');
    try {sessionStorage.setItem(`mars-pending:${requestActor}`, JSON.stringify(operation));} catch {}
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const result = await requestJSON(operation.endpoint, operation.body, controller.signal);
      if (actorRef.current?.id !== requestActor) return;
      forgetPendingRequest(requestActor);
      setPending(null); setSyncState('Decision saved');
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
    void transact({endpoint: `/api/rooms/${roomRef.current.id}`, body: {commandId: uid(), expectedRevision: roomRef.current.revision, type, ...extra}});
  };

  if (!authReady) return <div className="loading"><span className="planet" /><h1>Opening Mars Private Table</h1><p>Connecting to your saved games…</p></div>;
  if (!actor) return <main className="sign-in"><div className="planet" /><p className="eyebrow">Mars Private Table</p><h1>A shared world.<br />Your own strategy.</h1><p>Terraform Mars with up to six players, or take on a solo mission. Sign in to find your private tables and saved turns.</p><a className="primary button-link" href={`/signin-with-chatgpt?return_to=${encodeURIComponent('/' + location.hash)}`} target="_top">Sign in with ChatGPT</a></main>;
  const disabled = busy || !!pending || cooldownSeconds > 0;
  return <div className="app-shell"><a className="skip-link" href="#main-content" onClick={event => {event.preventDefault(); document.getElementById('main-content')?.focus();}}>Skip to game</a><header className="site-header"><button className="brand" disabled={busy} onClick={() => go(null)}><span className="planet small" aria-hidden="true" /><span>Mars<span className="brand-subtitle">Private Table</span></span></button><div className="header-right"><span className="sync-state" role="status">{syncState}</span><span className="account" title={actor.email}>{actor.email}</span><a href="/signout-with-chatgpt?return_to=/" target="_top">Sign out</a></div></header>
    <div className="content" id="main-content" tabIndex={-1}>
      {error && <div role="alert" className="error-banner"><span>{error}</span><button onClick={() => setError('')}>Dismiss</button></div>}
      {cooldownSeconds > 0 && <div role="status" className="notice"><strong>Please wait {cooldownSeconds} second{cooldownSeconds === 1 ? '' : 's'}</strong><p>Table updates are temporarily limited. Your saved game is safe.{pending ? ' Your exact request is kept for retry.' : ' Updates will resume automatically.'}</p></div>}
      {pending && !busy && <div role="status" className="notice retry"><div><strong>Confirming your last request</strong><p>The connection may have ended after it was saved. Retry the same request to find out safely.</p></div><button className="primary" disabled={cooldownSeconds > 0} onClick={() => void transact(pending)}>{cooldownSeconds > 0 ? `Retry in ${cooldownSeconds}s` : 'Retry last request'}</button></div>}
      {catalogWarning && <p className="notice">Card reference text could not be loaded. Reload before making choices that need the full card description.</p>}
      {!selectedId && <><div className="page-heading"><div><p className="eyebrow">Mission control</p><h1>Your tables</h1><p className="muted">Gather your crew. Pick up where you left off.</p></div>{!createOpen && <button className="primary" disabled={disabled} onClick={() => setCreateOpen(true)}>Create a table</button>}</div>
        {createOpen ? <CreateTable busy={disabled} email={actor.email} cancel={() => setCreateOpen(false)} create={(data: any) => void transact({endpoint: '/api/rooms', body: {commandId: uid(), ...data}})} /> : <div className="room-grid">{rooms.map(saved => <button className="room-card" key={saved.id} disabled={busy} onClick={() => go(saved.id)}><span className="eyebrow">{saved.playerCount === 1 ? 'Solo mission' : `${saved.playerCount} player table`}</span><h2>{saved.title}</h2><p>{saved.status === 'lobby' ? `${saved.joinedCount} of ${saved.playerCount} joined` : saved.status}</p><span className="muted">{saved.isHost ? 'You are hosting' : saved.joined ? 'Your seat is saved' : 'You are invited'}</span></button>)}{!rooms.length && <div className="empty-table"><span className="orbit-icon" aria-hidden="true">◌</span><h2>Your first expedition starts here</h2><p>Create a six-person table or a solo mission. Invited tables appear here when the host adds your sign-in email.</p></div>}</div>}
      </>}
      {selectedId && !room && !error && <div className="loading"><p>Opening your table…</p></div>}
      {room && <><div className="page-heading"><div><button className="text-button" disabled={busy} onClick={() => go(null)}>All tables</button><h1>{room.title}</h1><p className="muted">{room.playerCount === 6 ? 'Six-person extended table' : room.playerCount === 1 ? 'Solo mission' : `${room.playerCount} players`} · {room.settings.prelude ? 'Base + Prelude' : 'Base game'}{room.settings.drafting ? ' · Research drafting' : ''}</p></div><div className="table-actions">{room.isHost && room.table && !['end'].includes(room.table.game.phase) && <button disabled={disabled} onClick={() => command('pause', {paused: room.status !== 'paused'})}>{room.status === 'paused' ? 'Resume table' : 'Pause table'}</button>}{room.isHost && room.table?.game.phase === 'end' && <><button className="primary" disabled={disabled} onClick={() => command('rematch')}>New game with this crew</button>{room.status !== 'archived' && <button disabled={disabled} onClick={() => command('archive')}>Archive</button>}</>}</div></div>
        {room.table ? <GameTable room={room} catalog={catalog} disabled={disabled || !Object.keys(catalog).length} command={command} acceptedCount={acceptedCount} /> : <Lobby room={room} disabled={disabled} command={command} />}
      </>}
    </div><footer><span>Original interface for a private Terraforming Mars table.</span><span>Community rules engine · GPLv3 · <a href="https://github.com/sdx-labs/terraforming_mars" target="_blank" rel="noreferrer">Source & credits</a></span></footer>
  </div>;
}
