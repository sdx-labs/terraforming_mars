import {initialResponse, messageText, responseErrors, type PromptModel, type ResponseModel, type Catalog} from './prompt-logic';

const identity=(prompt:PromptModel)=>`${prompt.type}:${messageText(prompt.title)}:${prompt.buttonLabel??''}`;

/** Preserve only choices still offered by the new authoritative prompt. Never submit here. */
export function reconcileDraft(previous:PromptModel|null, next:PromptModel, value:ResponseModel|null, table:any, catalog:Catalog):ResponseModel {
  if(!previous||!value||identity(previous)!==identity(next)||value.type!==next.type) return initialResponse(next,table,catalog);
  if(next.type==='or') {
    const selected=previous.options[value.index];
    if(!selected)return initialResponse(next,table,catalog);
    const matches=next.options.map((p:PromptModel,i:number)=>identity(p)===identity(selected)?i:-1).filter((i:number)=>i>=0);
    if(matches.length!==1)return initialResponse(next,table,catalog);
    const index=matches[0];
    return {type:'or',index,response:reconcileDraft(selected,next.options[index],value.response,table,catalog)};
  }
  if(next.type==='and'||next.type==='initialCards') return {type:next.type,responses:next.options.map((p:PromptModel,i:number)=>reconcileDraft(previous.options[i],p,value.responses?.[i],table,catalog))};
  if(next.type==='card') return {...value,cards:(value.cards??[]).filter((name:string)=>next.cards.some((c:any)=>c.name===name&&!c.isDisabled)).slice(0,next.max)};
  if(next.type==='projectCard'&&!next.cards.some((c:any)=>c.name===value.card&&!c.isDisabled))return initialResponse(next,table,catalog);
  if(next.type==='space'&&!next.spaces.includes(value.spaceId))return {...value,spaceId:''};
  if(next.type==='player'&&!next.players.includes(value.player))return {...value,player:''};
  if(next.type==='resource'&&!next.include.includes(value.resource))return {...value,resource:''};
  // Payment/amount limits are revalidated visibly, not silently spent or clamped.
  return value;
}

export type SpaceChoice={path:number[];prompt:PromptModel;value:ResponseModel};
export function spaceChoices(prompt:PromptModel|null,value:ResponseModel|null,path:number[]=[]):SpaceChoice[] {
  if(!prompt||!value)return [];
  if(prompt.type==='space')return [{path,prompt,value}];
  if(prompt.type==='or')return spaceChoices(prompt.options[value.index],value.response,[...path,value.index]);
  if(prompt.type==='and'||prompt.type==='initialCards')return prompt.options.flatMap((p:PromptModel,i:number)=>spaceChoices(p,value.responses[i],[...path,i]));
  return [];
}
export function setSpace(value:ResponseModel,path:number[],spaceId:string):ResponseModel {
  if(!path.length)return {...value,spaceId};
  const [head,...tail]=path;
  return value.type==='or'?{...value,response:setSpace(value.response,tail,spaceId)}:{...value,responses:value.responses.map((r:ResponseModel,i:number)=>i===head?setSpace(r,tail,spaceId):r)};
}

/** Select a project through its original server option path, never reorder protocol indices. */
export function selectProject(prompt:PromptModel|null,value:ResponseModel|null,name:string,table:any,catalog:Catalog):ResponseModel|null {
  if(!prompt)return null;
  if(prompt.type==='projectCard') {
    const card=prompt.cards.find((c:any)=>c.name===name&&!c.isDisabled);
    return card?initialResponse({...prompt,cards:[card]},table,catalog):null;
  }
  if(prompt.type==='or') {
    for(let index=0;index<prompt.options.length;index++) {
      const child=selectProject(prompt.options[index],index===value?.index?value?.response:null,name,table,catalog);
      if(child)return {type:'or',index,response:child};
    }
  }
  return null;
}

/** Only an explicitly marked, server-offered card action can be chosen here. */
export function selectCardAction(prompt:PromptModel|null,name:string):ResponseModel|null {
  if(!prompt)return null;
  if(prompt.type==='card'&&prompt.selectBlueCardAction===true&&prompt.min===1&&prompt.max===1) {
    return prompt.cards.some((card:any)=>card.name===name&&!card.isDisabled)?{type:'card',cards:[name]}:null;
  }
  if(prompt.type==='or') {
    for(let index=0;index<prompt.options.length;index++) {
      const response=selectCardAction(prompt.options[index],name);
      if(response)return {type:'or',index,response};
    }
  }
  return null;
}

export function currentChoice(prompt:PromptModel,value:ResponseModel):{prompt:PromptModel;value:ResponseModel} {
  if(prompt.type==='or'&&prompt.options[value.index])return currentChoice(prompt.options[value.index],value.response);
  return {prompt,value};
}
export function confirmLabel(prompt:PromptModel,value:ResponseModel):string {
  const choice=currentChoice(prompt,value),p=choice.prompt,v=choice.value;
  const title=messageText(p.title);
  if(p.warnings?.includes('pass')||/^pass(?:\s|$)/i.test(title))return 'Pass for this generation';
  if(/^end (?:your )?turn/i.test(title))return 'End turn';
  if(p.type==='projectCard'&&v.card)return `Play ${v.card.replace(/:SP$/,'')}`;
  if(p.type==='card'&&p.selectBlueCardAction===true&&v.cards?.length===1)return `Use ${v.cards[0]} action`;
  if(p.type==='initialCards')return 'Confirm starting cards';
  if(p.type==='space')return 'Confirm placement';
  if(p.type==='card')return `Confirm ${v.cards?.length??0} card${v.cards?.length===1?'':'s'}`;
  return p.buttonLabel&&p.buttonLabel!=='Save'?p.buttonLabel:'Confirm choice';
}
export function draftErrors(prompt:PromptModel|null,value:ResponseModel|null,table:any,catalog:Catalog) {
  return prompt&&value?responseErrors(prompt,value,table,catalog):[];
}
