import React, {useEffect, useId, useRef, useState} from 'react';
import Board from './Board';
import Prompt from './Prompt';
import WaitingDecision from './WaitingDecision';
import ResolutionContext from './ResolutionContext';
import Objectives from './Objectives';
import SoloObjective from './SoloObjective';
import {FINAL_SOLO_GREENERY, soloObjective} from './solo-objective';
import Activity, {RecentActivity} from './Activity';
import TableManagement from './TableManagement';
import {focusWorkspacePanel, useWorkspaceLayout, WorkspaceControls, WorkspaceDividers, WorkspacePanel} from './Workspace';
import {PANEL_IDS, type PanelId} from './table-layout';
import {TagList} from './Card';
import Hand from './Hand';
import PublicTableau from './PublicTableau';
import ChoiceReview from './ChoiceReview';
import SetupReview from './SetupReview';
import DisplaySettings, {useTableDisplay} from './DisplaySettings';
import {useTurnSound} from './use-turn-sound';
import {cardChoiceReviews} from './choice-review';
import {useReference} from './reference-context';
import {initialResponse, LABELS, UNIT_KEYS, messageText, responseIssues, type ResponseIssue} from './prompt-logic';
import {confirmLabel, currentChoice, reconcileDraft, setSpace, spaceChoices} from './table-state';
import {focusIssue, issueContext} from './validation';
import {resolutionSourceLabel} from '../shared/resolution-context';
import type {Catalog} from './reference-data';

const MARKS:Record<string,string>={red:'R',green:'G',yellow:'Y',blue:'Bu',black:'Bk',purple:'P'};

export function ResourceStrip({player}: {player:any}) {
  const help=useReference();
  return <div className="resources" role="group" aria-label={`${player.name}'s resources`}>{UNIT_KEYS.map(resource=><button type="button" className={`resource resource-${resource}`} key={resource} onClick={()=>help.topic(resource)} aria-description={`Explain ${LABELS[resource]}`}>
    <span>{LABELS[resource]}</span><strong>{player.resources[resource]}</strong><small>Production {player.production[resource]>=0?'+':''}{player.production[resource]}</small>
  </button>)}</div>;
}

function Tracks({table,soloTR}: {table:any;soloTR:boolean}) {
  const help=useReference(),g=table.game,solo=soloObjective(table,soloTR);
  const temperatureBonus=g.temperature< -24?'−24°C: +1 heat production':g.temperature< -20?'−20°C: +1 heat production':g.temperature<0?'0°C: place an ocean':g.temperature<8?'Target +8°C':'Complete';
  return <div className="table-tracks">
    <button type="button" className="generation-track" onClick={()=>help.topic(solo?'solo':'generation')}><span>Generation <strong>{g.generation}{solo?` / ${g.lastSoloGeneration}`:''}</strong></span><small>{solo?solo.summary:g.phase==='action'?'Action phase':g.phase==='research'?'Research & setup':g.phase==='drafting'?'Research drafting':g.phase==='end'?'Final scores':g.phase}</small></button>
    <button type="button" className="global-track" onClick={()=>help.topic('global-tracks')}><span>Oxygen <strong>{g.oxygen}% <small>/ 14%</small></strong></span><progress max={14} value={g.oxygen} aria-label="Oxygen" aria-valuetext={`${g.oxygen} percent of 14 percent`}/><small>{g.oxygen<8?'8%: raise temperature':g.oxygen<14?'Target 14%':'Complete'}</small></button>
    <button type="button" className="global-track" onClick={()=>help.topic('global-tracks')}><span>Temperature <strong>{g.temperature}°C</strong></span><progress max={38} value={g.temperature+30} aria-label="Temperature" aria-valuetext={`${g.temperature} degrees Celsius; target plus 8`}/><small>{temperatureBonus}</small></button>
    <button type="button" className="global-track" onClick={()=>help.topic('oceans')}><span>Oceans <strong>{g.oceans} <small>/ 9</small></strong></span><progress max={9} value={g.oceans} aria-label="Oceans"/><small>{g.oceans===9?'Complete':`${9-g.oceans} remaining`}</small></button>
  </div>;
}

function PlayerRail({table,onInspect,onCompare,onActivity}: {table:any;onInspect:(color:string)=>void;onCompare:()=>void;onActivity:()=>void}) {
  const help=useReference();
  const simultaneous=['research','drafting'].includes(table.game.phase);
  return <aside className="player-rail" aria-label="All players"><h2>Players <span>{table.players.length}</span></h2>
    <div className="players-strip">{table.players.map((p:any)=><button type="button" onClick={()=>onInspect(p.color)} key={p.color} className={`player-summary ${p.color} ${p.hasRequiredDecision?'active':''}`} aria-description="Inspect public cards and resources">
      <span className={`seat-badge ${p.color}`} aria-hidden="true">{MARKS[p.color]}</span><span className="player-identity"><strong>{p.name}{p.color===table.color?' · You':''}</strong><span>{p.hasRequiredDecision?'Choosing':table.game.phase==='end'?'Finished':table.game.passedPlayers.includes(p.color)?'Passed':simultaneous?'Ready':'Waiting'}{table.game.firstColor===p.color?' · First':''}</span></span>
      <span className="player-metrics"><b>{p.terraformRating}</b> TR · {p.resources.megacredits} M€ · {p.cardsInHand} cards</span>
    </button>)}</div>
    <div className="rail-objectives">{table.players.length===1?<button type="button" className="text-button" onClick={onCompare}>Solo objective</button>:<><button type="button" className="text-button" onClick={onCompare}>Compare objectives</button><h3>Milestones <button type="button" className="text-button" onClick={()=>help.topic('milestones')}>Rules</button></h3><span>{table.game.milestones.filter((x:any)=>x.playerName||x.color).length} / 3 claimed</span>
      <h3>Awards <button type="button" className="text-button" onClick={()=>help.topic('awards')}>Rules</button></h3><span>{table.game.awards.filter((x:any)=>x.playerName||x.color).length} / 3 funded</span>
      </>}
    </div>
    <RecentActivity history={table.history} players={table.players} spaces={table.game.spaces} onOpen={onActivity}/>
  </aside>;
}

function Results({room,command,disabled}:any) {
  const table=room.table,solo=soloObjective(table,room.settings.soloTR);
  const players=[...table.players].sort((a:any,b:any)=>b.score.total-a.score.total||b.resources.megacredits-a.resources.megacredits);
  const leaders=players.filter((p:any)=>p.score.total===players[0].score.total&&p.resources.megacredits===players[0].resources.megacredits);
  return <section className="results"><h2 tabIndex={-1}>{solo?solo.result:`${leaders.map((p:any)=>p.name).join(' & ')} ${leaders.length>1?'share the win':'wins'}`}</h2>
    {solo&&<SoloObjective progress={solo}/>}
    <div className="table-scroll"><table><thead><tr>{['Player','Total','TR','Cards','Greenery','Cities','Milestones','Awards','M€'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{players.map((p:any)=><tr key={p.color}><th>{p.name}</th>{[p.score.total,p.score.terraformRating,p.score.victoryPoints,p.score.greenery,p.score.city,p.score.milestones,p.score.awards,p.resources.megacredits].map((n,i)=><td key={i}>{n}</td>)}</tr>)}</tbody></table></div>
    {!solo&&<p>Equal VP totals are separated by remaining M€. A tie after that is shared.</p>}
    {room.isHost&&<div className="result-actions"><button type="button" className="primary" disabled={disabled} onClick={()=>command('rematch')}>New game with these players</button></div>}
  </section>;
}

export default function GameTable({room,catalog,disabled,managementDisabled=disabled,blocked='',command,acceptedCount}:any) {
  const table=room.table,prompt=table.decision,help=useReference();
  const workspace=useWorkspaceLayout();
  const display=useTableDisplay();
  const sound=useTurnSound({identity:`${room.id}:${table.seatId}`,enabled:display.preferences.turnSound,
    active:room.status==='playing'&&table.game.phase!=='end'&&!disabled&&!blocked,ready:!!prompt&&!table.draftPickSaved});
  const own=table.players.find((p:any)=>p.color===table.color);
  const solo=soloObjective(table,room.settings.soloTR);
  const epoch=`${room.id}:${table.seatId}:${table.game.phase}:${table.decisionSequence??acceptedCount}`;
  const signature=JSON.stringify(prompt);
  const [draft,setDraft]=useState(()=>({epoch,signature,prompt,value:prompt?initialResponse(prompt,table,catalog):null,edited:false,notice:''}));
  const isNew=epoch!==draft.epoch;
  const changed=signature!==draft.signature;
  const value=isNew?(prompt?initialResponse(prompt,table,catalog):null):changed?(prompt?reconcileDraft(draft.prompt,prompt,draft.value,table,catalog):null):draft.value;
  const selectionsKept=changed&&draft.edited&&JSON.stringify(value)===JSON.stringify(draft.value);
  const notice=!prompt?'':isNew||!draft.prompt?'Your next decision is ready.':changed&&draft.edited?(selectionsKept?'The table changed. Your selections were kept; review them before confirming.':'The table changed. Review your selections; any unavailable choices have been cleared.'):draft.notice;
  const heading=useRef<HTMLHeadingElement>(null);
  const setupConfirmation=useRef<HTMLHeadingElement>(null);
  const form=useRef<HTMLFormElement>(null),errorsId=useId(),reviewId=useId();
  useEffect(()=>{
    setDraft({epoch,signature,prompt,value,edited:!!prompt&&!isNew&&!!draft.prompt&&draft.edited,notice});
  },[epoch,signature]);
  const update=(next:any)=>setDraft({epoch,signature,prompt,value:next,edited:true,notice:''});
  const [view,setView]=useState('board'),[inspectPlayer,setInspectPlayer]=useState(table.color),[mobileView,setMobileView]=useState('action');
  const [panelFocus,setPanelFocus]=useState<{id:PanelId}|null>(null);
  const jumpToPanel=(id:PanelId,boardView='board')=>{setMobileView(id);if(id==='board')setView(boardView);setPanelFocus({id});};
  useEffect(()=>{if(panelFocus)focusWorkspacePanel(workspace.ref.current,panelFocus.id);},[panelFocus]);
  const focusIdentity=`${room.id}:${table.seatId}`,ready=!!prompt;
  const previousDecision=useRef({identity:focusIdentity,epoch,ready});
  useEffect(()=>{
    const previous=previousDecision.current;
    previousDecision.current={identity:focusIdentity,epoch,ready};
    if(previous.identity!==focusIdentity||!ready||(previous.ready&&previous.epoch===epoch))return;
    const active=document.activeElement,action=workspace.ref.current?.querySelector('[data-panel="action"]');
    // Arriving choices must not interrupt another panel, rules, management or recovery.
    // Reveal the destination first; the panel-focus effect then runs after that render.
    if(!help.isOpen&&!disabled&&!blocked&&!workspace.dragging&&room.status==='playing'&&!workspace.ref.current?.querySelector('[role="dialog"]')&&
      (active===document.body||active===action||(!!active&&action?.querySelector('.action-region')?.contains(active))))jumpToPanel('action');
  },[focusIdentity,epoch,ready,help.isOpen,disabled,blocked,room.status,workspace.dragging]);
  const returnPanel=table.game.phase==='end'?'board':'action';
  useEffect(()=>help.registerFocusFallback(()=>jumpToPanel(returnPanel)),[help.registerFocusFallback,focusIdentity,returnPanel]);
  useEffect(()=>{if(table.game.phase==='end'){setView('board');setMobileView('board');}},[table.game.phase]);
  const [choiceFocus,setChoiceFocus]=useState(0);
  const chooseFromCard=(response:any)=>{update(response);setMobileView('action');setChoiceFocus(n=>n+1);};
  useEffect(()=>{if(choiceFocus)heading.current?.focus();},[choiceFocus]);
  const [spacePath,setSpacePath]=useState<number[]>([]);
  const [issueTarget,setIssueTarget]=useState<{issue:ResponseIssue;epoch:string;signature:string}|null>(null);
  const reviewIssue=(issue:ResponseIssue)=>{setMobileView('action');if(issue.field==='spaceId')setSpacePath(issue.path);setIssueTarget({issue,epoch,signature});};
  useEffect(()=>{if(issueTarget?.epoch===epoch&&issueTarget.signature===signature)focusIssue(form.current,issueTarget.issue);},[issueTarget,epoch,signature]);
  const choices=spaceChoices(prompt,value),placement=choices.find(c=>JSON.stringify(c.path)===JSON.stringify(spacePath))??choices[0];
  const issues=prompt&&value?responseIssues(prompt,value,table,catalog):[];
  const reviews=cardChoiceReviews(prompt,value,table,catalog);
  const selecting=prompt&&value?currentChoice(prompt,value):null;
  const setup=prompt?.type==='initialCards';
  const canArrange=!setup&&table.game.phase!=='end';
  const archived=room.status==='archived';
  const paused=room.status==='paused'||archived;
  const actionBlocked=archived?'Game archived':paused?'Table paused':blocked||(disabled?'Please wait':'');
  const resolution=prompt?table.resolutionContext:undefined;
  const resolutionLabel=resolution?.sources.map(resolutionSourceLabel).join(' → ');
  const publicPlayer=table.players.find((p:any)=>p.color===inspectPlayer)??own;
  const showBoard=(path:number[])=>{setSpacePath(path);jumpToPanel('board');};
  const showPlayer=(color:string)=>{setInspectPlayer(color);jumpToPanel('board','players');};
  const panels={players:(<PlayerRail table={table} onInspect={showPlayer} onCompare={()=>jumpToPanel('board','objectives')} onActivity={()=>jumpToPanel('board','history')}/>),board:(<section className="board-workspace" id="mars-workspace" aria-label="Table views">
      <nav className="table-view-nav" aria-label="Table information">{[['board',table.game.phase==='end'?'Results':'Mars'],['players','Public tableaux'],['objectives','Objectives'],['history','Activity']].map(([id,label])=><button type="button" key={id} aria-pressed={view===id} className={view===id?'selected':''} onClick={()=>setView(id)}>{label}</button>)}</nav>
      {table.game.phase==='end'&&view==='board'?<Results room={room} command={command} disabled={disabled}/>:<>
        {view==='board'&&<>{placement&&resolutionLabel&&<p className="placement-context">Resolving {resolutionLabel}</p>}<Board spaces={table.game.spaces} players={table.players} allowed={disabled||paused?[]:placement?.prompt.spaces??[]} selected={placement?.value.spaceId} onSelect={placement&&!disabled&&!paused?spaceId=>update(setSpace(value,placement.path,spaceId)):undefined}/></>}
        {view==='objectives'&&<section className="table-detail"><Objectives table={table} soloTR={room.settings.soloTR} onInspect={showPlayer}/></section>}
      </>}
      <section className="table-detail public-player-detail" hidden={view!=='players'}><label>Public player<select value={publicPlayer.color} onChange={e=>setInspectPlayer(e.target.value)}>{table.players.map((p:any)=><option key={p.color} value={p.color}>{p.name}</option>)}</select></label><ResourceStrip player={publicPlayer}/><h3>Public tags <button type="button" className="text-button" onClick={()=>help.topic('tags')}>Tag rules</button></h3><TagList explain tags={Object.entries(publicPlayer.tags).flatMap(([tag,count])=>Array(Number(count)).fill(tag))}/>
        <PublicTableau key={`${room.id}:${table.seatId}:${publicPlayer.color}`} table={table} owner={publicPlayer} catalog={catalog} active={view==='players'} selected={selecting?.prompt.selectBlueCardAction===true?selecting?.value.cards?.[0]:undefined} disabled={disabled||paused} blocked={actionBlocked} choose={chooseFromCard}/>
      </section>
      <Activity key={`${room.id}:${table.seatId}`} history={table.history} players={table.players} spaces={table.game.spaces} catalog={catalog} active={view==='history'} onInspect={showPlayer}/>
    </section>),action:(<aside className="action-region" aria-label="Your decision">
      {paused&&<p className="notice" role="status">{archived?'This game is archived. Its progress is saved; the host can restore it from Manage game.':'Table paused by the host. Saved choices are preserved.'}</p>}
      {!prompt?<WaitingDecision table={table}/>:<>
        <div className="decision-title"><span className="private-label">Your private choice</span><h2 ref={heading} tabIndex={-1}>{prompt.type==='initialCards'?'Choose your starting cards':messageText(prompt.title,table)||'Choose an action'}</h2></div>
        <form ref={form} noValidate className="decision-form" onKeyDown={event=>{
          // Editing a field must not implicitly activate the default Confirm button.
          // Keep native select, disclosure, button and IME interactions intact.
          if(event.key==='Enter'&&!event.nativeEvent.isComposing&&event.target instanceof HTMLInputElement&&!['submit','button','reset','image'].includes(event.target.type))event.preventDefault();
        }} onSubmit={event=>{event.preventDefault();if(disabled||paused)return;if(issues.length)reviewIssue(issues[0]);else command('decision',{response:value,promptId:table.promptId});}}>
          <div className="decision-scroll">
            {setup&&<SetupReview id={reviewId} groups={reviews} disabled={disabled||paused} onReview={path=>reviewIssue({path,field:'cards',message:''})} onConfirmReview={()=>{setupConfirmation.current?.scrollIntoView?.({block:'center'});setupConfirmation.current?.focus({preventScroll:true});}}/>}
            {solo?.stage==='final-greenery'&&<p className="notice final-greenery-note">{FINAL_SOLO_GREENERY} <button type="button" className="text-button" onClick={()=>help.topic('solo')}>Solo rules</button></p>}<ResolutionContext context={resolution} spaces={table.game.spaces}/>{notice&&<p className="notice">{notice}</p>}
            <fieldset disabled={disabled||paused} className="decision-fields"><Prompt key={epoch} prompt={prompt} value={value} onChange={update} table={table} catalog={catalog} onBoardRequest={showBoard} issues={issues}/></fieldset>
          </div>
          <div className={`decision-footer ${reviews.length?'has-choice-review':''}`}>
            {setup?<h3 className="setup-confirmation-heading" ref={setupConfirmation} tabIndex={-1}>Review starting cards</h3>:<ChoiceReview id={reviewId} groups={reviews} disabled={disabled||paused} onReview={path=>reviewIssue({path,field:'cards',message:''})}/>}
            {!!issues.length&&<div className="decision-validation">
            <p id={errorsId}>{issues.length} issue{issues.length===1?'':'s'} to review before confirming.</p>
            <button type="button" className="text-button" disabled={disabled||paused} onClick={()=>reviewIssue(issues[0])} aria-label={`Review first issue: ${issueContext(prompt,issues[0],table)}. ${issues[0].message}`}>Review first issue</button>
            <details><summary>Review all issues</summary><ul>{issues.map((issue,index)=><li key={`${issue.path.join('.')}:${issue.field}:${index}`}><button type="button" disabled={disabled||paused} onClick={()=>reviewIssue(issue)}><strong>{issueContext(prompt,issue,table)}</strong><span>{issue.message}</span></button></li>)}</ul></details>
          </div>}
            {actionBlocked&&<p className="save-note" role="status">{actionBlocked}</p>}
            <button type="submit" className="primary confirm" disabled={disabled||paused||issues.length>0} aria-describedby={[issues.length?errorsId:'',reviews.length?reviewId:''].filter(Boolean).join(' ')||undefined}>{actionBlocked||confirmLabel(prompt,value)}</button>
            <small>Only confirmation submits this choice. Accepted steps are saved.</small>
          </div>
        </form>
      </>}
    </aside>),hand:(<Hand key={`${room.id}:${table.seatId}`} table={table} catalog={catalog} value={value} selected={selecting?.value.card} compact={!canArrange||workspace.slot('hand')==='hand'} disabled={disabled||paused} blocked={actionBlocked} choose={chooseFromCard}/>)};
  return <div ref={workspace.ref} style={canArrange?workspace.style:undefined} data-density={display.preferences.density} data-motion={display.preferences.motion} className={`table-surface ${canArrange?'custom-layout':''} mobile-${mobileView} ${setup?'is-setup':''} ${table.game.phase==='end'?'is-finished':''}`}>
    <header className="table-heading"><h1>{room.title}</h1><div className="table-tools"><span>{table.players.length===6?'6-player variant':table.players.length===1?'Solo':`${table.players.length} players`} · {room.settings.prelude?'Prelude':'Base'}</span><button type="button" onClick={help.browse}>Rules & cards</button><DisplaySettings display={display} sound={sound}/>{canArrange&&<WorkspaceControls workspace={workspace} onJump={jumpToPanel}/>}<TableManagement room={room} disabled={managementDisabled} command={command}/></div></header>
    <Tracks table={table} soloTR={room.settings.soloTR}/>
    <section className="own-ledger" aria-label="Your economy"><button type="button" className="tr-value" onClick={()=>help.topic('tr')}><strong>{own.terraformRating}</strong> TR</button><ResourceStrip player={own}/></section>
    <nav className="mobile-table-nav" aria-label="Game workspace">{[['action','Decision'],['board','Mars'],['hand',`Hand (${table.hand.length})`],['players','Players']].map(([key,label])=><button type="button" key={key} aria-pressed={mobileView===key} onClick={()=>jumpToPanel(key as PanelId)}>{label}</button>)}</nav>
    {(canArrange?workspace.layout.order:PANEL_IDS).map(id=><WorkspacePanel key={id} id={id} workspace={workspace} editable={canArrange}>{panels[id]}</WorkspacePanel>)}
    {canArrange&&<WorkspaceDividers workspace={workspace}/>}
    <span className="visually-hidden" role="status">{workspace.notice}</span>
    <span className="visually-hidden decision-announcement" role="status" aria-atomic="true">{notice}</span>

    <div className="mobile-choice-bar"><span>{archived?'Game archived':paused?'Table paused':resolutionLabel?`${resolutionLabel} · ${placement?.value.spaceId?'space selected':'follow-up choice'}`:prompt?placement?.value.spaceId?`Space selected · review to confirm`:messageText(prompt.title,table)||'Your decision is ready':'Waiting for the table'}</span><button type="button" onClick={()=>jumpToPanel('action')}>Review choice</button></div>
  </div>;
}
