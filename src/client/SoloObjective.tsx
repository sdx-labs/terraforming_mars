import React from 'react';
import {FINAL_SOLO_GREENERY, type SoloObjectiveProgress} from './solo-objective';

export default function SoloObjective({progress}:{progress:SoloObjectiveProgress}) {
  const {goal,deadline,rows,stage,met,laterGenerations}=progress;
  return <section className="solo-objective-progress" aria-label="Solo goal progress">
    <p>{goal} by generation {deadline}.</p>
    <dl className="solo-goal-counts">{rows.map(row=><div key={row.id} data-goal={row.id}>
      <dt>{row.label}</dt><dd><strong>{row.value}</strong><span>{row.remaining===0?'Target reached':`${row.remaining} ${row.unit}${row.unit!=='TR'&&row.remaining!==1?'s':''} remaining`}</span></dd>
    </div>)}</dl>
    {stage==='playing'?<>
      <p>{laterGenerations===0?'Final generation: meet the objective before finishing your action phase.':`${laterGenerations} more generation${laterGenerations===1?'':'s'} after this one.`}</p>
      {met&&<p>Goal currently met. Solo play continues through generation {deadline}; the final result follows scoring.</p>}
      <p className="solo-goal-note">Victory points do not replace the solo objective. Each oxygen step is 1%; each temperature step is 2°C.</p>
    </>:<p>{FINAL_SOLO_GREENERY}</p>}
  </section>;
}
