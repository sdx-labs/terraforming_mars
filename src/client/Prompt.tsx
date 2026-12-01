import React, {useEffect, useId, useRef, useState} from 'react';
import {CardContent, CardInspect} from './Card';
import {reconcileDraft} from './table-state';
import Board from './Board';
import {actionGroups, projectUnavailableReason, standardProjectUnavailableReason} from './action-state';
import {ACTION_GROUP_LABELS} from '../shared/action-context';
import {promptPath} from './validation';
import {initialResponse, LABELS, messageText, ownPlayer, paymentFields, paymentTotal, responseIssues, UNIT_KEYS, type Catalog, type PromptModel, type ResponseModel, type ResponseIssue} from './prompt-logic';

export type PromptProps = {prompt: PromptModel; value: ResponseModel; onChange: (response: ResponseModel) => void; table: any; catalog: Catalog; onBoardRequest?: (path:number[])=>void; path?:number[]; issues?:ResponseIssue[]};
type FieldAttributes={'data-validation-field':string;'aria-invalid'?:true;'aria-describedby'?:string};

const WARNING_COPY: Record<string, string> = {
  pass: 'Passing ends your actions for this generation.',
  maxtemp: 'Temperature is already complete. This choice will not raise temperature or award TR for that increase.',
  maxoxygen: 'Oxygen is already complete. This choice will not raise oxygen or award TR for that increase.',
  'maxoxygen-reduce': 'Oxygen is already complete and cannot be reduced.',
  maxoceans: 'All nine oceans are already placed. This choice will not place another ocean or award its TR.',
  decreaseOwnProduction: 'Your own production will have to decrease; no opponent is an eligible target.',
  removeOwnPlants: 'This choice removes your own plants.',
  selfTarget: 'This choice targets your own resources or production.',
  preludeFizzle: 'This Prelude cannot be played now. Choosing it will discard it and give you 15 M€ instead of its printed effects. Playing another Prelude first may make it playable.',
  deckTooSmall: 'The deck does not contain enough cards to resolve the normal effect.',
  marsIsTerraformed: 'Mars is already fully terraformed; this choice cannot advance its global parameters.',
  noMatchingCards: 'No cards match this effect, so it will not draw a matching card.',
  noEffect: 'This choice currently has no effect.',
};

function ConsequenceWarnings({warnings}: {warnings?: string[]}) {
  if (!warnings?.length) return null;
  return <ul className="prompt-warning" aria-label="Important consequences">{[...new Set(warnings)].map(warning =>
    <li key={warning}>{WARNING_COPY[warning] ?? 'The server flagged an unusual consequence for this choice. Review its effect before confirming.'}</li>)}</ul>;
}

function CardFacts({card, catalog, table, showOwner = false, showWarnings = true}: {card: any; catalog: Catalog; table?: any; showOwner?: boolean; showWarnings?: boolean}) {
  const owner = showOwner ? table?.players?.find((player: any) => player.tableau?.some((played: any) => played.name === card.name)) : null;
  return <div className="prompt-card-facts">{showWarnings&&<ConsequenceWarnings warnings={card.warnings}/>}<CardContent card={card} catalog={catalog} owner={showOwner?(owner?`${owner.name} · ${owner.color}`:'unavailable'):undefined}/></div>;
}

function Counter({label, value, max, onChange, min = 0, validation}: {label: string; value: number; max: number; min?: number; validation?:FieldAttributes; onChange: (n: number) => void}) {
  const id = useId();
  return <label htmlFor={id} className="prompt-counter"><span>{label}</span><input {...validation} id={id} type="number" inputMode="numeric" min={min} max={max} step={1} value={value} onChange={event => onChange(event.target.value === '' ? 0 : Number(event.target.value))}/></label>;
}

function PaymentEditor({prompt, value, onChange, table, catalog, fieldAttributes}: PromptProps & {fieldAttributes:(field:string)=>FieldAttributes}) {
  const [autoBalance,setAutoBalance]=useState(true);
  const card = prompt.cards?.find((c: any) => c.name === value.card);
  const cost = card?.calculatedCost ?? prompt.amount ?? 0;
  const fields = paymentFields(prompt, card, table, catalog);
  const total = paymentTotal(prompt, value, table, catalog);
  const fill=(payment:any)=>({...payment,megacredits:Math.max(0,cost-fields.filter(f=>f.key!=='megacredits').reduce((sum,f)=>sum+(payment[f.key]??0)*f.value,0))});
  return <div className="payment-editor" role="group" aria-label="Payment" {...fieldAttributes('payment')}>
    <div className="payment-summary"><span>Play cost <strong>{cost} M€</strong></span><span>Payment value <strong>{total} M€</strong></span><span>{total<cost?'Still needed':'Overpayment'} <strong>{Math.abs(cost-total)} M€</strong></span></div>
    <label className="check payment-auto"><input type="checkbox" checked={autoBalance} onChange={e=>{setAutoBalance(e.target.checked);if(e.target.checked)onChange({...value,payment:fill(value.payment)});}}/>Use M€ for the remainder</label>
    <div className="payment-grid">{fields.map(field => <div key={field.key}>
      <Counter validation={fieldAttributes(`payment.${field.key}`)} label={`${field.label}${field.value !== 1 ? ` (${field.value} M€ each)` : ''}`} max={field.available} value={value.payment?.[field.key] ?? 0} onChange={amount => {
        let payment={...value.payment,[field.key]:amount};
        if(field.key==='megacredits')setAutoBalance(false);else if(autoBalance)payment=fill(payment);
        onChange({...value,payment});
      }}/>
      <small>{field.available} available · {field.available-(value.payment?.[field.key]??0)} after payment</small>
    </div>)}</div>
    <button type="button" className="subtle" onClick={()=>{setAutoBalance(true);onChange({...value,payment:fill(value.payment)});}}>Fill remaining M€</button>
    <button type="button" className="subtle" onClick={()=>{setAutoBalance(true);onChange({...value,payment:initialResponse(prompt.type==='projectCard'?{...prompt,cards:card?[card]:[]}:prompt,table,catalog).payment});}}>Reset payment</button>
    {total > cost && <p className="prompt-warning" role="status">This spends {total - cost} M€ more than required. No change is returned.</p>}
  </div>;
}

export default function Prompt(props: PromptProps): React.ReactElement {
  const {prompt, value, onChange, table, catalog, onBoardRequest, path=[]} = props;
  const branches=useRef(new Map<number,{prompt:PromptModel;value:ResponseModel}>());
  useEffect(()=>{
    if(prompt.type==='or')branches.current.set(value.index,{prompt:prompt.options[value.index],value:value.response});
  },[prompt,value]);
  const id = useId();
  const title = messageText(prompt.title, table).trim();
  const issues=props.issues??responseIssues(prompt,value,table,catalog,path);
  const local=issues.filter(issue=>promptPath(issue.path)===promptPath(path)).map((issue,index)=>({...issue,id:`${id}-error-${index}`}));
  const attributes=(field:string):FieldAttributes=>{
    const exact=local.filter(issue=>issue.field===field);
    const described=local.filter(issue=>issue.field===field||(field.includes('.')&&issue.field===field.split('.')[0]));
    return {'data-validation-field':field,'aria-invalid':exact.length?true:undefined,'aria-describedby':described.map(issue=>issue.id).join(' ')||undefined};
  };
  const nested = (child: PromptModel, response: ResponseModel, change: (r: ResponseModel) => void, index=0) => <Prompt prompt={child} value={response} onChange={change} table={table} catalog={catalog} onBoardRequest={onBoardRequest} path={[...path,index]} issues={issues}/>;
  const control = (() => {
    switch (prompt.type) {
      case 'option': return <p className="prompt-option-detail">{prompt.buttonLabel || 'Confirm this choice'}</p>;
      case 'and': case 'initialCards': return <div className="prompt-sections">
        {prompt.type === 'initialCards' && (() => {
          const corporation = catalog[value.responses[0]?.cards?.[0]];
          const cost = corporation?.cardCost ?? 3;
          const projectCount = value.responses.at(-1)?.cards?.length ?? 0;
          return <p className="setup-budget">Starting projects cost {cost} M€ each. Selected: {projectCount * cost} M€{typeof corporation?.startingMegaCredits === 'number' && ` · ${corporation.startingMegaCredits - projectCount * cost} M€ left from your corporation`}. Prelude effects resolve after setup.</p>;
        })()}
        {prompt.options.map((p: PromptModel, index: number) => <div key={index}>{nested(p, value.responses[index], response => onChange({...value, responses: value.responses.map((r: ResponseModel, i: number) => i === index ? response : r)}), index)}</div>)}</div>;
      case 'or': {
        const groups=path.length===0?actionGroups(table,prompt.options.length):null;
        const option=(index:number)=>{const p=prompt.options[index];return <button type="button" key={index} aria-pressed={value.index===index} className={value.index===index?'selected':''} onClick={()=>{
          if(index===value.index)return;
          branches.current.set(value.index,{prompt:prompt.options[value.index],value:value.response});
          const saved=branches.current.get(index);
          onChange({type:'or',index,response:saved?reconcileDraft(saved.prompt,p,saved.value,table,catalog):initialResponse(p,table,catalog)});
        }}>{messageText(p.title,table)||p.buttonLabel||`Choice ${index+1}`}</button>;};
        return <>
        {groups?<div className="turn-action-groups" role="group" aria-label="Choose action" {...attributes('option')}>{groups.map(group=><section className="turn-action-group" key={group.id}><h3 id={`${id}-${group.id}`}>{ACTION_GROUP_LABELS[group.id]}</h3><div className="action-options" role="group" aria-labelledby={`${id}-${group.id}`}>{group.indices.map(option)}</div></section>)}</div>
          :<div className="action-options" role="group" aria-label="Choose action" {...attributes('option')}>{prompt.options.map((_:PromptModel,index:number)=>option(index))}</div>}
        {prompt.options[value.index]&&<div className="prompt-selected-option">{nested(prompt.options[value.index],value.response,response=>onChange({...value,response}),value.index)}</div>}
      </>;
      }
      case 'card': {
        const selected = value.cards ?? [];
        return <>
          <p className="muted">Choose {prompt.min === prompt.max ? prompt.min : `${prompt.min}–${prompt.max}`} · {selected.length} selected</p>
          {/\bbuy\b/i.test(title) && <p className="muted">Purchase price: {ownPlayer(table).cardCost ?? 3} M€ per project, separate from its play cost.</p>}
          {prompt.min === 0 && <button type="button" className="subtle" onClick={() => onChange({...value, cards: []})}>Select none</button>}
          {prompt.showSelectAll && prompt.max >= prompt.cards.filter((c: any) => !c.isDisabled).length && <button type="button" className="subtle" onClick={() => onChange({...value, cards: prompt.cards.filter((c: any) => !c.isDisabled).map((c: any) => c.name)})}>Select all</button>}
          <div className="prompt-card-grid" role={prompt.max===1?'radiogroup':'group'} aria-labelledby={title?`${id}-legend`:undefined} aria-label={title?undefined:'Choose cards'} {...attributes('cards')}>{prompt.cards.map((card: any, index: number) => {
            const checked = selected.includes(card.name);
            return <div className={`prompt-card ${checked ? 'selected' : ''} ${card.isDisabled ? 'unavailable' : ''}`} key={`${card.name}:${index}`}>
              <label className="card-choice-label"><input type={prompt.max === 1 ? 'radio' : 'checkbox'} name={id} aria-describedby={attributes('cards')['aria-describedby']} disabled={card.isDisabled} checked={checked} onChange={() => {
                const cards = prompt.max === 1 ? [card.name] : checked ? selected.filter((name: string) => name !== card.name) : [...selected, card.name];
                onChange({...value, cards});
              }}/>
              <CardFacts card={card} catalog={catalog} table={table} showOwner={prompt.showOwner}/></label><CardInspect card={card}/>
            </div>;
          })}</div>
        </>;
      }
      case 'projectCard': return <>
        <div className="project-options" role="group" aria-label="Choose project" {...attributes('card')}>{prompt.cards.map((card:any,index:number)=>{
          const reason=card.isDisabled?(standardProjectUnavailableReason(table,card.name)??projectUnavailableReason(table,card.name)):undefined;
          const reasonId=reason?`${id}-project-${index}-reason`:undefined;
          const warningId=card.warnings?.length?`${id}-project-${index}-warnings`:undefined;
          const describedBy=[reasonId,warningId].filter(Boolean).join(' ')||undefined;
          return <div className="project-option" key={card.name}><button type="button" disabled={card.isDisabled} aria-describedby={describedBy} aria-pressed={value.card===card.name} onClick={()=>{if(value.card!==card.name)onChange(initialResponse({...prompt,cards:[card]},table,catalog));}}><strong>{card.name.replace(/:SP$/,'')}</strong><span>{card.calculatedCost??0} M€{card.isDisabled?' · Unavailable':''}</span></button><CardInspect card={card} describedBy={describedBy}/>{reason&&<p className="project-unavailable" id={reasonId}>{reason}</p>}{warningId&&<div className="project-consequences" id={warningId}><ConsequenceWarnings warnings={card.warnings}/></div>}</div>;
        })}</div>
        {prompt.cards.find((c:any)=>c.name===value.card)&&<CardFacts card={prompt.cards.find((c:any)=>c.name===value.card)} catalog={catalog} showWarnings={false}/>}
        <PaymentEditor key={value.card} {...props} fieldAttributes={attributes}/>
      </>;
      case 'payment': return <PaymentEditor {...props} fieldAttributes={attributes}/>;
      case 'space': return <>
        <div className="prompt-space-map">{onBoardRequest?<button type="button" onClick={()=>onBoardRequest(path)}>Choose on the main map</button>:<Board spaces={table.game.spaces} allowed={prompt.spaces} selected={value.spaceId} onSelect={spaceId => onChange({...value, spaceId})}/>}</div>
        <label htmlFor={id}>Board space</label>
        <select {...attributes('spaceId')} id={id} value={value.spaceId} onChange={event => onChange({...value, spaceId: event.target.value})}><option value="">Select a highlighted space</option>{prompt.spaces.map((spaceId: string) => {
          const space = table.game.spaces.find((s: any) => s.id === spaceId);
          return <option key={spaceId} value={spaceId}>{space?.a9 ?? spaceId}{space?.spaceType ? ` · ${space.spaceType}` : ''}</option>;
        })}</select>
        <p className="muted">Select here or on the highlighted board, then confirm your decision.</p>
      </>;
      case 'player': return <><label htmlFor={id}>Player</label><select {...attributes('player')} id={id} value={value.player} onChange={event => onChange({...value, player: event.target.value})}><option value="">Select a player</option>{prompt.players.map((color: string) => <option key={color} value={color}>{table.players.find((p: any) => p.color === color)?.name ?? color} · {color}</option>)}</select></>;
      case 'amount': return <Counter validation={attributes('amount')} label={`Amount (${prompt.min}–${prompt.max})`} min={prompt.min} max={prompt.max} value={value.amount} onChange={amount => onChange({...value, amount})}/>;
      case 'resource': return <><label htmlFor={id}>Resource</label><select {...attributes('resource')} id={id} value={value.resource} onChange={event => onChange({...value, resource: event.target.value})}><option value="">Select a resource</option>{prompt.include.map((resource: string) => <option key={resource} value={resource}>{LABELS[resource] ?? resource}</option>)}</select></>;
      case 'resources': case 'productionToLose': {
        const count = prompt.type === 'resources' ? prompt.count : prompt.payProduction.cost;
        return <><p>Allocate exactly {count} {prompt.type === 'resources' ? 'resources' : 'production reductions'}.</p><div className="payment-grid" role="group" aria-label="Resource allocation" {...attributes('units')}>{UNIT_KEYS.map(key => {
          const max = prompt.type === 'resources' ? count : Math.max(0, Math.min(count, prompt.payProduction.units[key] + (key === 'megacredits' ? 5 : 0)));
          return <Counter key={key} validation={attributes(`units.${key}`)} label={LABELS[key]} max={max} value={value.units[key]} onChange={amount => onChange({...value, units: {...value.units, [key]: amount}})}/>;
        })}</div></>;
      }
      default: return <p role="alert">This decision type ({prompt.type}) needs a newer interface. Your game is saved.</p>;
    }
  })();
  return <fieldset className={`prompt-group prompt-${prompt.type}`} data-prompt-path={promptPath(path)} tabIndex={-1} aria-invalid={local.length?true:undefined} aria-describedby={local.map(issue=>issue.id).join(' ')||undefined}>
    {title && <legend id={`${id}-legend`}>{title}</legend>}
    {prompt.warning && <p className="prompt-warning">{messageText(prompt.warning, table)}</p>}
    <ConsequenceWarnings warnings={prompt.warnings}/>
    {control}
    {!!local.length&&<ul className="field-errors">{local.map(issue=><li id={issue.id} key={issue.id}>{issue.message}</li>)}</ul>}
  </fieldset>;
}
