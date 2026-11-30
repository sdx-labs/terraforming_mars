import React, {useId} from 'react';
import Board from './Board';
import {initialResponse, LABELS, messageText, ownPlayer, paymentFields, paymentTotal, UNIT_KEYS, type Catalog, type PromptModel, type ResponseModel} from './prompt-logic';

export type PromptProps = {prompt: PromptModel; value: ResponseModel; onChange: (response: ResponseModel) => void; table: any; catalog: Catalog};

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

function CardFacts({card, catalog, table, showOwner = false}: {card: any; catalog: Catalog; table?: any; showOwner?: boolean}) {
  const info = catalog[card.name];
  const owner = showOwner ? table?.players?.find((player: any) => player.tableau?.some((played: any) => played.name === card.name)) : null;
  return <div className="prompt-card-facts">
    <strong>{card.name.replace(/:SP$/, '')}</strong>
    <ConsequenceWarnings warnings={card.warnings}/>
    <span className="muted">{info?.tags?.join(' · ')}{typeof card.calculatedCost === 'number' && !['corporation', 'prelude'].includes(info?.type) && ` · Play cost ${card.calculatedCost} M€`}</span>
    {info?.description && <p>{typeof info.description === 'string' ? info.description : messageText(info.description)}</p>}
    {typeof info?.startingMegaCredits === 'number' && <small>Starting funds: {info.startingMegaCredits} M€</small>}
    {showOwner && <small className="card-owner">Owner: {owner ? `${owner.name} · ${owner.color}` : 'unavailable'}</small>}
    {typeof card.resources === 'number' && <small>{card.resources} stored {info?.resourceType ?? 'resources'}</small>}
    {!!card.bonusResource?.length && <small>Chosen production: {card.bonusResource.map((resource: string) => LABELS[resource] ?? resource).join(' + ')}</small>}
    {info?.id && <small>Card {info.id}</small>}
  </div>;
}

function Counter({label, value, max, onChange, min = 0}: {label: string; value: number; max: number; min?: number; onChange: (n: number) => void}) {
  const id = useId();
  return <label htmlFor={id} className="prompt-counter"><span>{label}</span><input id={id} type="number" inputMode="numeric" min={min} max={max} step={1} value={value} onChange={event => onChange(event.target.value === '' ? 0 : Number(event.target.value))}/></label>;
}

function PaymentEditor({prompt, value, onChange, table, catalog}: PromptProps) {
  const card = prompt.cards?.find((c: any) => c.name === value.card);
  const cost = card?.calculatedCost ?? prompt.amount ?? 0;
  const fields = paymentFields(prompt, card, table, catalog);
  const total = paymentTotal(prompt, value, table, catalog);
  return <div className="payment-editor">
    <p className="payment-total">Cost <strong>{cost} M€</strong><span> · Selected payment <strong>{total} M€</strong></span></p>
    <div className="payment-grid">{fields.map(field => <div key={field.key}>
      <Counter label={`${field.label}${field.value !== 1 ? ` (${field.value} M€ each)` : ''}`} max={field.available} value={value.payment?.[field.key] ?? 0} onChange={amount => onChange({...value, payment: {...value.payment, [field.key]: amount}})}/>
      <small className="muted">{field.available} available</small>
    </div>)}</div>
    <button type="button" className="subtle" onClick={() => {
      const otherValue = fields.filter(f => f.key !== 'megacredits').reduce((sum, f) => sum + (value.payment[f.key] ?? 0) * f.value, 0);
      onChange({...value, payment: {...value.payment, megacredits: Math.max(0, cost - otherValue)}});
    }}>Fill remaining M€</button>
    {total > cost && <p className="muted">This spends {total - cost} M€ more than required. No change is returned.</p>}
  </div>;
}

export default function Prompt(props: PromptProps): React.ReactElement {
  const {prompt, value, onChange, table, catalog} = props;
  const id = useId();
  const title = messageText(prompt.title, table).trim();
  const nested = (child: PromptModel, response: ResponseModel, change: (r: ResponseModel) => void) => <Prompt prompt={child} value={response} onChange={change} table={table} catalog={catalog}/>;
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
        {prompt.options.map((p: PromptModel, index: number) => <div key={index}>{nested(p, value.responses[index], response => onChange({...value, responses: value.responses.map((r: ResponseModel, i: number) => i === index ? response : r)}))}</div>)}</div>;
      case 'or': return <>
        <label className="visually-hidden" htmlFor={id}>Choose action</label>
        <select id={id} value={value.index} onChange={event => {
          const index = Number(event.target.value);
          onChange({type: 'or', index, response: initialResponse(prompt.options[index], table, catalog)});
        }}>{prompt.options.map((p: PromptModel, index: number) => <option key={index} value={index}>{messageText(p.title, table) || p.buttonLabel || `Choice ${index + 1}`}</option>)}</select>
        <div className="prompt-selected-option">{nested(prompt.options[value.index], value.response, response => onChange({...value, response}))}</div>
      </>;
      case 'card': {
        const selected = value.cards ?? [];
        return <>
          <p className="muted">Choose {prompt.min === prompt.max ? prompt.min : `${prompt.min}–${prompt.max}`} · {selected.length} selected</p>
          {/\bbuy\b/i.test(title) && <p className="muted">Purchase price: {ownPlayer(table).cardCost ?? 3} M€ per project, separate from its play cost.</p>}
          {prompt.min === 0 && <button type="button" className="subtle" onClick={() => onChange({...value, cards: []})}>Select none</button>}
          {prompt.showSelectAll && prompt.max >= prompt.cards.filter((c: any) => !c.isDisabled).length && <button type="button" className="subtle" onClick={() => onChange({...value, cards: prompt.cards.filter((c: any) => !c.isDisabled).map((c: any) => c.name)})}>Select all</button>}
          <div className="prompt-card-grid">{prompt.cards.map((card: any, index: number) => {
            const checked = selected.includes(card.name);
            return <label className={`prompt-card ${checked ? 'selected' : ''} ${card.isDisabled ? 'unavailable' : ''}`} key={`${card.name}:${index}`}>
              <input type={prompt.max === 1 ? 'radio' : 'checkbox'} name={id} disabled={card.isDisabled} checked={checked} onChange={() => {
                const cards = prompt.max === 1 ? [card.name] : checked ? selected.filter((name: string) => name !== card.name) : [...selected, card.name];
                onChange({...value, cards});
              }}/>
              <CardFacts card={card} catalog={catalog} table={table} showOwner={prompt.showOwner}/>
            </label>;
          })}</div>
        </>;
      }
      case 'projectCard': return <>
        <label htmlFor={id}>Project</label>
        <select id={id} value={value.card} onChange={event => {
          const card = prompt.cards.find((c: any) => c.name === event.target.value);
          const response = initialResponse({...prompt, cards: [card]}, table, catalog);
          onChange(response);
        }}>{prompt.cards.map((card: any) => <option key={card.name} value={card.name} disabled={card.isDisabled}>{card.name.replace(/:SP$/, '')} · {card.calculatedCost ?? 0} M€{card.isDisabled ? ' · unavailable' : ''}</option>)}</select>
        {prompt.cards.find((c: any) => c.name === value.card) && <CardFacts card={prompt.cards.find((c: any) => c.name === value.card)} catalog={catalog}/>}
        <PaymentEditor {...props}/>
      </>;
      case 'payment': return <PaymentEditor {...props}/>;
      case 'space': return <>
        <div className="prompt-space-map"><Board spaces={table.game.spaces} allowed={prompt.spaces} selected={value.spaceId} onSelect={spaceId => onChange({...value, spaceId})}/></div>
        <label htmlFor={id}>Board space</label>
        <select id={id} value={value.spaceId} onChange={event => onChange({...value, spaceId: event.target.value})}><option value="">Select a highlighted space</option>{prompt.spaces.map((spaceId: string) => {
          const space = table.game.spaces.find((s: any) => s.id === spaceId);
          return <option key={spaceId} value={spaceId}>{space?.a9 ?? spaceId}{space?.spaceType ? ` · ${space.spaceType}` : ''}</option>;
        })}</select>
        <p className="muted">Select here or on the highlighted board, then confirm your decision.</p>
      </>;
      case 'player': return <><label htmlFor={id}>Player</label><select id={id} value={value.player} onChange={event => onChange({...value, player: event.target.value})}><option value="">Select a player</option>{prompt.players.map((color: string) => <option key={color} value={color}>{table.players.find((p: any) => p.color === color)?.name ?? color} · {color}</option>)}</select></>;
      case 'amount': return <Counter label={`Amount (${prompt.min}–${prompt.max})`} min={prompt.min} max={prompt.max} value={value.amount} onChange={amount => onChange({...value, amount})}/>;
      case 'resource': return <><label htmlFor={id}>Resource</label><select id={id} value={value.resource} onChange={event => onChange({...value, resource: event.target.value})}><option value="">Select a resource</option>{prompt.include.map((resource: string) => <option key={resource} value={resource}>{LABELS[resource] ?? resource}</option>)}</select></>;
      case 'resources': case 'productionToLose': {
        const count = prompt.type === 'resources' ? prompt.count : prompt.payProduction.cost;
        return <><p>Allocate exactly {count} {prompt.type === 'resources' ? 'resources' : 'production reductions'}.</p><div className="payment-grid">{UNIT_KEYS.map(key => {
          const max = prompt.type === 'resources' ? count : Math.max(0, Math.min(count, prompt.payProduction.units[key] + (key === 'megacredits' ? 5 : 0)));
          return <Counter key={key} label={LABELS[key]} max={max} value={value.units[key]} onChange={amount => onChange({...value, units: {...value.units, [key]: amount}})}/>;
        })}</div></>;
      }
      default: return <p role="alert">This decision type ({prompt.type}) needs a newer interface. Your game is saved.</p>;
    }
  })();
  return <fieldset className={`prompt-group prompt-${prompt.type}`}>
    {title && <legend>{title}</legend>}
    {prompt.warning && <p className="prompt-warning">{messageText(prompt.warning, table)}</p>}
    <ConsequenceWarnings warnings={prompt.warnings}/>
    {control}
  </fieldset>;
}
