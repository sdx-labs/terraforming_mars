import React, {useEffect, useRef, useState} from 'react';
import {DEFAULT_LAYOUT, fitLayout, LAYOUT_KEY, movePanel, PANEL_IDS, resizeLayout, validLayout, type Bounds, type Layout, type PanelId} from './table-layout';

const names:Record<PanelId,string>={players:'Players',board:'Mars',action:'Decision',hand:'Hand'};
const slots:Record<PanelId,string>={players:'Left',board:'Center',action:'Right',hand:'Bottom'};

export function useWorkspaceLayout() {
  const [layout,setLayout]=useState<Layout>(()=>{try{return validLayout(JSON.parse(localStorage.getItem(LAYOUT_KEY)??'null'));}catch{return validLayout(null);}});
  const [bounds,setBounds]=useState<Bounds>({width:1366,height:768});
  const [dragging,setDragging]=useState<PanelId|null>(null);
  const [notice,setNotice]=useState('');
  const ref=useRef<HTMLDivElement>(null),focusPanel=useRef<PanelId|null>(null);
  const pointer=useRef<{edge:'left'|'right'|'bottom';x:number;y:number;layout:Layout;bounds:Bounds}|null>(null);
  useEffect(()=>{
    const measure=()=>{
      const rect=ref.current?.getBoundingClientRect();
      const next={width:rect?.width||window.innerWidth-24,height:rect?.height||Math.max(640,window.innerHeight-72)};
      setBounds(previous=>previous.width===next.width&&previous.height===next.height?previous:next);
    };
    measure();window.addEventListener('resize',measure);
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(measure);
    if(ref.current)observer?.observe(ref.current);
    return()=>{window.removeEventListener('resize',measure);observer?.disconnect();};
  },[]);
  useEffect(()=>{try{localStorage.setItem(LAYOUT_KEY,JSON.stringify(layout));}catch{/* Layout preferences are optional. */}},[layout]);
  useEffect(()=>{
    if(focusPanel.current){ref.current?.querySelector<HTMLSelectElement>(`[data-panel="${focusPanel.current}"] .panel-position`)?.focus();focusPanel.current=null;}
  },[layout.order]);
  const fitted=fitLayout(layout,bounds);
  const slot=(id:PanelId)=>PANEL_IDS[layout.order.indexOf(id)];
  const move=(id:PanelId,target:PanelId,keyboard=false)=>{
    if(keyboard)focusPanel.current=id;
    setLayout(previous=>movePanel(previous,id,target));setDragging(null);
    setNotice(`${names[id]} moved to ${slots[target].toLowerCase()}.`);
  };
  const resize=(edge:'left'|'right'|'bottom',delta:number)=>setLayout(previous=>resizeLayout(previous,edge,delta,bounds));
  const pointerDown=(edge:'left'|'right'|'bottom',event:React.PointerEvent)=>{
    if(event.button!==0)return;
    event.preventDefault();pointer.current={edge,x:event.clientX,y:event.clientY,layout:fitted,bounds};
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const pointerMove=(event:React.PointerEvent)=>{
    const start=pointer.current;if(!start)return;
    const delta=start.edge==='bottom'?start.y-event.clientY:start.edge==='right'?start.x-event.clientX:event.clientX-start.x;
    setLayout(resizeLayout(start.layout,start.edge,delta,start.bounds));
  };
  const pointerUp=()=>{pointer.current=null;};
  return {layout,fitted,ref,slot,dragging,setDragging,move,notice,resize,pointerDown,pointerMove,pointerUp,
    reset:()=>{setLayout(validLayout(DEFAULT_LAYOUT));setNotice('Default panel layout restored.');},
    style:{gridTemplateColumns:`${fitted.left}px minmax(0,1fr) ${fitted.right}px`,gridTemplateRows:`36px 60px 58px minmax(270px,1fr) ${fitted.bottom}px`} as React.CSSProperties,
    limits:{left:[130,Math.max(bounds.width,760)-16-fitted.right-260],right:[250,Math.max(bounds.width,760)-16-fitted.left-260],bottom:[120,Math.max(120,bounds.height-456)]}};
}
type Workspace=ReturnType<typeof useWorkspaceLayout>;

export function focusWorkspacePanel(root:HTMLElement|null,id:PanelId) {
  const panel=root?.querySelector<HTMLElement>(`[data-panel="${id}"]`);
  const entry={players:'.player-summary',board:'[data-space-id][tabindex="0"], .table-detail:not([hidden]) select, .objectives-heading, .activity-panel:not([hidden]) .activity-heading, .results h2',action:'.decision-title h2',hand:'.hand-dock input'}[id];
  (panel?.querySelector<HTMLElement>(entry)??panel)?.focus();
}

export function WorkspacePanel({id,workspace,editable,children}:{id:PanelId;workspace:Workspace;editable:boolean;children:React.ReactNode}) {
  const slot=editable?workspace.slot(id):id;
  return <section className={`workspace-panel ${workspace.dragging?'panel-drop-target':''}`} data-panel={id} data-slot={slot} tabIndex={-1} aria-label={`${names[id]} panel`}
    onDragOver={event=>{if(workspace.dragging){event.preventDefault();if(event.dataTransfer)event.dataTransfer.dropEffect='move';}}}
    onDrop={event=>{if(workspace.dragging){event.preventDefault();workspace.move(workspace.dragging,slot);}}}>
    {editable&&<header className="panel-layout-header"><span className="panel-grip" draggable title={`Drag ${names[id]} onto another panel to swap positions`} aria-hidden="true" onDragStart={event=>{workspace.setDragging(id);event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',id);}} onDragEnd={()=>workspace.setDragging(null)}>⠿</span><h2>{names[id]}</h2><label><span className="visually-hidden">{names[id]} panel position</span><select className="panel-position" value={slot} onChange={event=>workspace.move(id,event.target.value as PanelId,true)}>{PANEL_IDS.map(position=><option key={position} value={position}>{slots[position]}</option>)}</select></label></header>}
    {children}
  </section>;
}

export function WorkspaceDividers({workspace}:{workspace:Workspace}) {
  return <>{(['left','right','bottom'] as const).map(edge=><div key={edge} className={`workspace-divider divider-${edge}`} role="separator" tabIndex={0} aria-label={`Resize ${edge==='bottom'?'bottom panel height':`${edge} panel width`}`} aria-orientation={edge==='bottom'?'horizontal':'vertical'} aria-valuemin={workspace.limits[edge][0]} aria-valuemax={workspace.limits[edge][1]} aria-valuenow={workspace.fitted[edge]} aria-valuetext={`${workspace.fitted[edge]} pixels`} onPointerDown={event=>workspace.pointerDown(edge,event)} onPointerMove={workspace.pointerMove} onPointerUp={workspace.pointerUp} onPointerCancel={workspace.pointerUp} onLostPointerCapture={workspace.pointerUp}
    onKeyDown={event=>{
      const decrease=edge==='right'?'ArrowRight':edge==='bottom'?'ArrowDown':'ArrowLeft';
      const increase=edge==='right'?'ArrowLeft':edge==='bottom'?'ArrowUp':'ArrowRight';
      if([decrease,increase,'Home','End'].includes(event.key)){event.preventDefault();workspace.resize(edge,event.key==='Home'?-10000:event.key==='End'?10000:event.key===decrease?-16:16);}
    }}/>)}</>;
}

export function WorkspaceControls({workspace,onJump}:{workspace:Workspace;onJump:(id:PanelId)=>void}) {
  const menu=useRef<HTMLDetailsElement>(null);
  return <details ref={menu} className="workspace-controls" onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();if(menu.current)menu.current.open=false;menu.current?.querySelector('summary')?.focus();}}}><summary>Layout</summary><div>
    <nav className="panel-shortcuts" aria-label="Jump to panel">{workspace.layout.order.map(id=><button key={id} type="button" onClick={()=>{if(menu.current)menu.current.open=false;onJump(id);}}>{names[id]}</button>)}</nav>
    <p>Drag the dividers to resize. Drag a panel's dotted handle onto another panel to swap them, or choose its position menu.</p><p>For keyboard resizing, focus a divider and use the arrow keys. Layout is remembered on this device.</p><button type="button" onClick={workspace.reset}>Reset layout</button></div></details>;
}
