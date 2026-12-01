import React from 'react';
import type {CardChoiceReview} from './choice-review';

export default function ChoiceReview({groups,id,disabled,onReview}:{groups:CardChoiceReview[];id:string;disabled:boolean;onReview:(path:number[])=>void}) {
  if(!groups.length)return null;
  return <section id={id} className="choice-review" aria-label="Selected cards and purchase review">
    <div className="choice-review-counts">{groups.map(group=><button key={group.path.join('.')} type="button" disabled={disabled} onClick={()=>onReview(group.path)} aria-label={`Review ${group.title||group.label}: ${group.count} selected; choose ${group.min===group.max?group.min:`${group.min}–${group.max}`}`}>
      <span>{group.label}</span><strong>{group.count} selected · {group.min===group.max?`${group.max} required`:`${group.min}–${group.max} allowed`}</strong>
    </button>)}</div>
    {groups.filter(group=>group.unitCost!==undefined).map(group=>{
      const total=group.count*group.unitCost!,funds=group.setup?.funds;
      return group.setup?<p key={group.path.join('.')} className="setup-budget">Starting projects cost {group.unitCost} M€ each. <strong>Selected: {total} M€</strong>{typeof funds==='number'?` · ${funds-total} M€ left from your corporation`:' · Choose a corporation to see starting funds.'}{group.setup.prelude&&<span>Prelude effects resolve after setup.</span>}</p>
        :<p key={group.path.join('.')} className="purchase-review"><strong>Purchase: {total} M€</strong> · {group.count} card{group.count===1?'':'s'} × {group.unitCost} M€ each. Purchase cost is separate from play costs.</p>;
    })}
  </section>;
}
