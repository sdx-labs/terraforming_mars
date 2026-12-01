import {messageText, ownPlayer, type Catalog, type PromptModel, type ResponseModel} from './prompt-logic';

export type CardChoiceReview={path:number[];label:string;title:string;count:number;min:number;max:number;unitCost?:number;setup?:{funds?:number;prelude:boolean}};

/** Review only the current response tree. Counts include selections hidden by display filters. */
export function cardChoiceReviews(prompt:PromptModel|null,value:ResponseModel|null,table:any,catalog:Catalog,path:number[]=[]):CardChoiceReview[] {
  if(!prompt||!value||prompt.type!==value.type)return [];
  if(prompt.type==='or')return cardChoiceReviews(prompt.options[value.index],value.response,table,catalog,[...path,value.index]);
  if(prompt.type==='and'||prompt.type==='initialCards') {
    const corporation=prompt.type==='initialCards'?catalog[value.responses?.[0]?.cards?.[0]]:undefined;
    return prompt.options.flatMap((child:PromptModel,index:number)=>cardChoiceReviews(child,value.responses?.[index],table,catalog,[...path,index]).map(review=>{
      if(prompt.type!=='initialCards')return review;
      if(index===0)return {...review,label:'Corporation'};
      if(index===prompt.options.length-1)return {...review,label:'Projects',unitCost:corporation?.cardCost??3,setup:{funds:corporation?.startingMegaCredits,prelude:prompt.options.length>2}};
      return {...review,label:'Preludes'};
    }));
  }
  // Blue-action choices already identify their selected action in confirmation.
  if(prompt.type!=='card'||prompt.selectBlueCardAction)return [];
  const title=messageText(prompt.title,table).trim();
  return [{path,label:'Cards',title,count:Array.isArray(value.cards)?value.cards.length:0,min:prompt.min,max:prompt.max,
    unitCost:/\bbuy\b/i.test(title)?ownPlayer(table).cardCost??3:undefined}];
}
