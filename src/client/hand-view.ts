import {cardSearchText, referenceMatches, type Catalog} from './reference-data';

export type HandView = {query:string;tag:string;type:string;offeredOnly:boolean;hasAction:boolean;sort:'hand'|'name'|'cost-up'|'cost-down'};
export const DEFAULT_HAND_VIEW:HandView={query:'',tag:'',type:'',offeredOnly:false,hasAction:false,sort:'hand'};
export const HAND_SORT_LABELS={hand:'Hand order',name:'Name A–Z','cost-up':'Displayed cost: low to high','cost-down':'Displayed cost: high to low'};

/** Reorder presentation entries only, retaining their original server response. */
export function browseHand<T extends {card:{name:string;calculatedCost?:number};offered:boolean}>(entries:T[],catalog:Catalog,view:HandView):T[] {
  const cost=(entry:T)=>entry.card.calculatedCost??catalog[entry.card.name]?.cost;
  return entries.map((entry,index)=>({entry,index})).filter(({entry})=>{
    const facts=catalog[entry.card.name]??{name:entry.card.name};
    return referenceMatches(view.query,cardSearchText(facts))&&(!view.tag||facts.tags?.includes(view.tag))&&(!view.type||facts.type===view.type)&&(!view.hasAction||facts.hasAction)&&(!view.offeredOnly||entry.offered);
  }).sort((a,b)=>{
    if(view.sort==='name')return a.entry.card.name.localeCompare(b.entry.card.name)||a.index-b.index;
    if(view.sort==='cost-up'||view.sort==='cost-down'){
      const x=cost(a.entry),y=cost(b.entry),knownX=typeof x==='number'&&Number.isFinite(x),knownY=typeof y==='number'&&Number.isFinite(y);
      if(knownX!==knownY)return knownX?-1:1;
      if(knownX&&knownY&&x!==y)return view.sort==='cost-up'?x-y:y-x;
    }
    return a.index-b.index;
  }).map(({entry})=>entry);
}

export function handFilterLabels(view:HandView):string[] {
  return [view.query.trim()?`Search: ${view.query.trim()}`:'',view.tag?`${view.tag} tag`:'',view.type?`${view.type} cards`:'',view.offeredOnly?'Offered to play':'',view.hasAction?'Has a reusable action':''].filter(Boolean);
}
