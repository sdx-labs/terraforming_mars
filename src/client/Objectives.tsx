import React from 'react';
import {useReference} from './reference-context';
import SoloObjective from './SoloObjective';
import {soloObjective, type SoloObjectiveTable} from './solo-objective';
import type {Objective, ObjectiveScore} from '../shared/objectives';

const milestones:Record<string,{condition:string;target:number}>= {
  Terraformer:{condition:'35 TR',target:35},Mayor:{condition:'3 owned city tiles',target:3},
  Gardener:{condition:'3 owned greenery tiles',target:3},Builder:{condition:'8 building tags',target:8},
  Planner:{condition:'16 project cards in hand',target:16},
};
const awards:Record<string,{condition:string;unit:string}>= {
  Landlord:{condition:'Most owned tiles; oceans and empty land claims do not count.',unit:'Tiles'},
  Scientist:{condition:'Most science tags in play. Wild tags do not count for awards.',unit:'Science tags'},
  Banker:{condition:'Highest M€ production. TR income is not included.',unit:'M€ production'},
  Thermalist:{condition:'Most heat at game end.',unit:'Heat'},
  Miner:{condition:'Most steel and titanium combined at game end.',unit:'Steel + titanium'},
};
type Player = {name:string;color:string};
type Table = SoloObjectiveTable & {color:string;players:Player[];game:{milestones:Objective[];awards:Objective[]}};
const resolved=(objective:Objective)=>Boolean(objective.color||objective.playerName);

/** Ranking only compares already-public server counts; it does not calculate VP or eligibility. */
export function rankedStandings(scores:ObjectiveScore[]) {
  return scores.map(entry=>({...entry,rank:1+scores.filter(other=>other.score>entry.score).length,
    tied:scores.filter(other=>other.score===entry.score).length>1})).sort((a,b)=>a.rank-b.rank);
}
const ordinal=(rank:number)=>`${rank}${rank===1?'st':rank===2?'nd':rank===3?'rd':'th'}`;

export default function Objectives({table,soloTR,onInspect}:{table:Table;soloTR:boolean;onInspect:(color:string)=>void}) {
  const help=useReference(),finished=table.game.phase==='end';
  const name=(color:string)=>table.players.find(p=>p.color===color)?.name??color;
  const playerCell=(color:string)=><th scope="row"><button type="button" onClick={()=>onInspect(color)} aria-label={`Inspect ${name(color)} from objectives`}>{name(color)}{color===table.color?' · You':''}</button></th>;
  const claimed=table.game.milestones.filter(resolved).length,funded=table.game.awards.filter(resolved).length;
  const solo=soloObjective(table,soloTR);
  if(solo)return <section className="objective-comparison"><h2 className="objectives-heading" tabIndex={-1}>Solo objective</h2><p>Milestones and awards are not used in solo play.</p><SoloObjective progress={solo}/><button type="button" onClick={()=>help.topic('solo')}>Solo rules</button></section>;
  return <div className="objective-comparison">
    <section aria-label="Milestone comparison"><header><h2 className="objectives-heading" tabIndex={-1}>Milestones</h2><button type="button" onClick={()=>help.topic('milestones')}>Milestone rules</button></header>
      <p>{claimed} of 3 claimed · {Math.max(0,3-claimed)} slot{claimed===2?'':'s'} left. Claiming costs 8 M€ and secures 5 VP.</p>
      {!finished&&<p className="objective-note">Meeting a condition does not claim it. Use your decision panel when claiming is offered.</p>}
      <div className="objective-cards">{table.game.milestones.map(objective=>{
        const detail=milestones[objective.name],closed=claimed>=3;
        return <article className="objective-card" data-objective={objective.name} key={objective.name}>
          <h3>{objective.name}</h3><p>{detail?.condition??'See the milestone rules for its condition.'}</p>
          <p className="objective-state">{resolved(objective)?`Claimed by ${objective.playerName??name(objective.color!)} · 5 VP secured`:finished?'Not claimed · no VP':closed?'Not claimed · all three slots filled':'Not claimed'}</p>
          {objective.scores.length>0&&!resolved(objective)&&!closed&&!finished&&<div className="objective-table-scroll" tabIndex={0} role="region" aria-label={`${objective.name} progress, scrollable table`}><table><caption>{objective.name} progress</caption><thead><tr><th scope="col">Player</th><th scope="col">Progress</th><th scope="col">Condition</th></tr></thead><tbody>{objective.scores.map(score=><tr key={score.color} data-own={score.color===table.color?'true':undefined}>{playerCell(score.color)}<td>{score.score}{detail?` / ${detail.target}`:''}</td><td>{score.claimable===true?'Met':score.claimable===false?'Not met':'Not reported'}</td></tr>)}</tbody></table></div>}
        </article>;
      })}</div>
    </section>
    <section aria-label="Award comparison"><header><h2>Awards</h2><button type="button" onClick={()=>help.topic('awards')}>Award rules</button></header>
      <p>{funded} of 3 funded. {finished?'Only funded awards score VP.':funded>=3?'All funding slots are filled.':`Next regular funding costs ${[8,14,20][funded]} M€.`} Funding does not determine who wins.</p>
      {!finished&&funded<3&&<p className="objective-note">Vitor's first action can fund an award for free. Follow the payment offered in your decision.</p>}
      <p className="objective-note">{table.players.length===2?'Two-player scoring: first place receives 5 VP; no second-place points. A tied first gives each player 5 VP.':'First place receives 5 VP; second receives 2 VP. A tied first gives each player 5 VP and no second prize; tied seconds receive 2 VP each.'} {!finished&&'Standings can change before the game ends.'}</p>
      <div className="objective-cards">{table.game.awards.map(objective=>{
        const detail=awards[objective.name],ranks=rankedStandings(objective.scores),isFunded=resolved(objective);
        const basis=objective.scoreBasis==='after-production'?'Estimate after production':objective.scoreBasis==='final'?'Final comparison':objective.scoreBasis==='current'?'Current comparison':'Reported comparison';
        const closed=funded>=3&&!isFunded;
        return <article className="objective-card" data-objective={objective.name} key={objective.name}>
          <h3>{objective.name}</h3><p>{detail?.condition??'See the award rules for its condition.'}</p>
          <p className="objective-state">{isFunded?`Funded by ${objective.playerName??name(objective.color!)}`:finished?'Not funded · no VP':closed?'Not funded · all three slots filled':'Not funded · no VP unless funded'}</p>
          {!!ranks.length&&!closed&&<><p className="objective-basis">{basis}</p>
            {objective.scoreBasis==='after-production'&&<p className="objective-note">{objective.name==='Thermalist'?'Includes current heat, energy converted to heat, and heat production.':'Includes steel and titanium stocks plus their production.'} Assumes no further spending or changes before production.</p>}
            <div className="objective-table-scroll" tabIndex={0} role="region" aria-label={`${objective.name} standings, scrollable table`}><table><caption>{objective.name} · {basis.toLowerCase()}</caption><thead><tr><th scope="col">Player</th><th scope="col">{detail?.unit??'Count'}</th><th scope="col">Standing</th></tr></thead><tbody>{ranks.map(score=><tr key={score.color} data-own={score.color===table.color?'true':undefined}>{playerCell(score.color)}<td>{score.score}</td><td>{ordinal(score.rank)}{score.tied?' (tied)':''}</td></tr>)}</tbody></table></div>
          </>}
        </article>;
      })}</div>
    </section>
  </div>;
}
