export const PANEL_IDS = ['players', 'board', 'action', 'hand'] as const;
export type PanelId = typeof PANEL_IDS[number];
export type Layout = {left:number;right:number;bottom:number;order:PanelId[]};
export const LAYOUT_KEY = 'mars-table-layout:v1';
export const DEFAULT_LAYOUT:Layout = {left:178,right:350,bottom:166,order:[...PANEL_IDS]};
export type Bounds = {width:number;height:number};
const clamp=(value:number,min:number,max:number)=>Math.round(Math.max(min,Math.min(max,value)));

export function validLayout(value:any):Layout {
  const number=(key:'left'|'right'|'bottom')=>typeof value?.[key]==='number'&&Number.isFinite(value[key])?clamp(value[key],80,1000):DEFAULT_LAYOUT[key];
  const order=Array.isArray(value?.order)&&value.order.length===4&&new Set(value.order).size===4&&value.order.every((id:any)=>PANEL_IDS.includes(id))?[...value.order]:[...PANEL_IDS];
  return {left:number('left'),right:number('right'),bottom:number('bottom'),order};
}

export function fitLayout(layout:Layout,bounds:Bounds):Layout {
  const width=Math.max(bounds.width,760)-16;
  const right=clamp(layout.right,250,width-130-260);
  const left=clamp(layout.left,130,width-right-260);
  const bottom=clamp(layout.bottom,120,Math.max(120,bounds.height-36-60-58-32-270));
  return {...layout,left,right,bottom};
}

export function resizeLayout(layout:Layout,edge:'left'|'right'|'bottom',delta:number,bounds:Bounds):Layout {
  const current=fitLayout(layout,bounds),width=Math.max(bounds.width,760)-16;
  const limits={left:[130,width-current.right-260],right:[250,width-current.left-260],bottom:[120,Math.max(120,bounds.height-36-60-58-32-270)]};
  return {...current,[edge]:clamp(current[edge]+delta,limits[edge][0],limits[edge][1])};
}

/** Swap slots without changing the identity or state of either panel. */
export function movePanel(layout:Layout,panel:PanelId,slot:PanelId):Layout {
  const from=layout.order.indexOf(panel),to=PANEL_IDS.indexOf(slot);
  if(from<0||to<0||from===to)return layout;
  const order=[...layout.order];[order[from],order[to]]=[order[to],order[from]];
  return {...layout,order};
}
