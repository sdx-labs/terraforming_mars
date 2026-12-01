import React, {useEffect, useId, useRef, useState} from 'react';
import {MAP_ROWS as rows, MAP_ROW_LENGTHS as lengths, mapLocation as location, nextMapSpace} from './board-navigation';
import {useReference} from './reference-context';
import {describeSpace, spaceBonuses as bonuses, spaceName, spaceTopic, tileNames, type BoardSpace} from './board-space';
import './board.css';

export type {BoardSpace} from './board-space';

type Props = {
  spaces: BoardSpace[];
  allowed?: string[];
  selected?: string;
  onSelect?: (id: string) => void;
  players?: {color:string;name:string}[];
};

const colors: Record<string, string> = {
  red: '#fc786b', green: '#74d894', yellow: '#f7d469', blue: '#78b9ff', black: '#d4d8df', purple: '#d09aff', neutral: '#f2e9da',
};
const marks: Record<string, string> = {red: 'R', green: 'G', yellow: 'Y', blue: 'Bu', black: 'Bk', purple: 'P', neutral: 'N'};
const zoomSteps = [.8, 1, 1.25, 1.5, 2];
function tileClass(space: BoardSpace) {
  if (space.tileType === 0) return 'greenery';
  if (space.tileType === 1) return 'ocean';
  if (space.tileType === 2 || space.tileType === 3) return 'city';
  if (space.tileType !== undefined) return 'special';
  return space.spaceType === 'ocean' ? 'ocean-reserve' : 'land';
}

function Glyph({type}: {type: number}) {
  if (type === 0) return <g className="board-glyph"><path d="M0 6V-13M0 0C-17 0-14-15-14-15S0-14 0 0ZM0-4C0-17 13-18 13-18S15-4 0-4Z" /></g>;
  if (type === 1) return <g className="board-glyph"><path d="M-16-11Q-8-17 0-11T16-11M-16-3Q-8-9 0-3T16-3M-16 5Q-8-1 0 5T16 5" /></g>;
  if (type === 2 || type === 3) return <g className="board-glyph"><path d="M-16 7H16M-12 7V-6H-4V7M-4 7V-18H5V7M5 7V-10H13V7" /><path d="M-1-13H2M-1-7H2M-1-1H2" /></g>;
  return <g className="board-glyph"><path d="M0-19L15-4 0 11-15-4ZM-6-4H6M0-10V2" /></g>;
}

/** Board coordinates are public geometry. Legal targets come exclusively from the current server prompt. */
export default function Board({spaces, allowed = [], selected, onSelect, players=[]}: Props) {
  const help=useReference();
  const id = useId().replaceAll(':', '');
  const legal = new Set(allowed);
  const [inspected,setInspected]=useState('');
  const [navigation,setNavigation]=useState('legal');
  const svg=useRef<SVGSVGElement>(null);
  const pan=useRef<HTMLDivElement>(null);
  const [zoom,setZoom]=useState<number|'fit'>(1);
  const [viewport,setViewport]=useState({width:600,height:625});
  useEffect(()=>{
    const measure=()=>{
      const node=pan.current;if(!node?.clientWidth||!node.clientHeight)return;
      const next={width:node.clientWidth,height:node.clientHeight};
      setViewport(previous=>previous.width===next.width&&previous.height===next.height?previous:next);
    };
    measure();window.addEventListener('resize',measure);
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(measure);
    if(pan.current)observer?.observe(pan.current);
    return()=>{window.removeEventListener('resize',measure);observer?.disconnect();};
  },[]);
  const mapWidth=zoom==='fit'?Math.max(1,Math.min(viewport.width,viewport.height*600/625)):zoom*600;
  const smaller=[...zoomSteps].reverse().find(step=>step<mapWidth/600-.001);
  const larger=zoomSteps.find(step=>step>mapWidth/600+.001);
  const placement=Boolean(onSelect&&allowed.length);
  const choices=spaces.filter(s=>location(s)&&(!placement||navigation==='all'||legal.has(s.id)));
  // Fresh unrestricted views start on Mars; explicit inspection and placement keep their targets.
  const initial=placement?choices[0]:choices.find(s=>s.a9==='E5')??choices.find(s=>s.a9)??choices[0];
  const active=choices.some(s=>s.id===inspected)?inspected:choices.some(s=>s.id===selected)?selected:initial?.id;
  const navigationKey=JSON.stringify(choices.map(s=>s.id));
  const mapNode=(spaceId:string|undefined)=>Array.from(svg.current?.querySelectorAll<SVGGElement>('[data-space-id]')??[]).find(node=>node.dataset.spaceId===spaceId);
  const reveal=(node:SVGGElement|undefined)=>{
    const scroller=pan.current;if(!node||!scroller?.clientWidth||!scroller.clientHeight)return;
    const frame=scroller.getBoundingClientRect(),tile=(node.querySelector('.board-hex')??node).getBoundingClientRect();
    // Adjust only the map while another panel owns focus. Explicit map navigation
    // may also reveal its containing panel, without selecting or submitting a tile.
    scroller.scrollLeft+=tile.x+tile.width/2-frame.x-scroller.clientWidth/2;
    scroller.scrollTop+=tile.y+tile.height/2-frame.y-scroller.clientHeight/2;
    if(scroller.closest('.mars-board')?.contains(document.activeElement))(zoom==='fit'?svg.current:node)?.scrollIntoView?.({block:'nearest',inline:'nearest',behavior:'instant'});
  };
  useEffect(()=>{
    const focused=svg.current?.ownerDocument.activeElement as SVGGElement|null;
    reveal(mapNode(focused?.ownerSVGElement===svg.current?focused?.dataset.spaceId:selected||active));
  },[mapWidth,viewport.width,viewport.height,selected,active]);
  useEffect(()=>{
    const focused=svg.current?.ownerDocument.activeElement as SVGGElement|null;
    // A new legal-target set may invalidate the focused space. Never take focus from another control.
    if(focused?.ownerSVGElement===svg.current&&!choices.some(s=>s.id===focused?.dataset.spaceId)){
      svg.current?.querySelector<SVGGElement>('[data-space-id][tabindex="0"]')?.focus();
    }
  },[navigationKey]);
  const selection = spaces.find(space => space.id === inspected)??spaces.find(space=>space.id===selected);
  const selectedOnMap=spaces.some(space=>space.id===selected&&location(space));
  const selectionTopic=selection?spaceTopic(selection):'board';
  const describe=(space:BoardSpace)=>describeSpace(space,players,legal.has(space.id));
  return <section className="mars-board" data-map-size={zoom==='fit'?'fit':'detail'} aria-label="Tharsis board">
    <div className="board-header"><div><span className="board-eyebrow">THARSIS PLANITIA</span><h3>The surface of Mars</h3></div><span className="board-map-label">61 surface spaces</span></div>
    {allowed.length > 0 && <p className="board-instruction" aria-live="polite">{selected ? `Selected ${spaceName(spaces.find(s=>s.id===selected)??{id:selected})}. Confirm your decision to place the tile.` : `Choose one of ${allowed.length} highlighted spaces. Selection is confirmed in your decision panel.`}</p>}
    <div className="board-navigation">
      <div className="board-zoom" role="group" aria-label="Map size">
        <button type="button" aria-label="Zoom out map" disabled={smaller===undefined} onClick={()=>smaller!==undefined&&setZoom(smaller)}><span aria-hidden="true">−</span></button>
        <span className="board-zoom-value">{zoom==='fit'?'Fit':`${Math.round(zoom*100)}%`}</span>
        <button type="button" aria-label="Zoom in map" disabled={larger===undefined} onClick={()=>larger!==undefined&&setZoom(larger)}><span aria-hidden="true">+</span></button>
        <button type="button" aria-pressed={zoom==='fit'} onClick={()=>setZoom('fit')}>Fit map</button>
      </div>
      {selectedOnMap&&<button type="button" onClick={()=>{const node=mapNode(selected);node?.focus();reveal(node);}}>Show selected space</button>}
      <details className="board-tools"><summary>Map tools</summary><div>
        <button type="button" onClick={()=>help.topic('board')}>Placement rules</button>
        {placement&&<label>Navigate map<select value={navigation} onChange={event=>setNavigation(event.target.value)}><option value="legal">Legal placements</option><option value="all">All spaces</option></select></label>}
        <p id={`${id}-keys`}>Scroll to move around the map. Arrow keys move between spaces; Home / End reach the first / last space. {placement?'Enter or Space selects a highlighted target.':''} Fit map shows the whole board; zoom in for larger tiles.</p>
      </div></details>
    </div>
    <div ref={pan} className="board-pan" role="group" tabIndex={0} aria-label="Scrollable Mars map. Use arrow keys to pan.">
      <svg ref={svg} style={{width:mapWidth,height:mapWidth*625/600}} className="board-svg" viewBox="0 0 600 625" role="group" aria-labelledby={`${id}-title`} aria-describedby={`${id}-description ${id}-keys`}>
        <title id={`${id}-title`}>Tharsis, original Mars map</title>
        <desc id={`${id}-description`}>Ocean reserves are blue. Placement bonuses are printed on unoccupied spaces. Player initials identify tile ownership. {placement ? `Navigating ${navigation==='legal'?'legal placements':'all spaces'}. Only highlighted spaces can be selected.` : 'Tile placement is available only when requested by the game.'}</desc>
        <defs>
          <radialGradient id={`${id}-surface`}><stop offset="0" stopColor="#813d2c" /><stop offset="0.65" stopColor="#522b25" /><stop offset="1" stopColor="#281e21" /></radialGradient>
          <pattern id={`${id}-topography`} width="100" height="100" patternUnits="userSpaceOnUse"><path d="M-20 40Q20-20 60 40T140 40M-20 55Q20-5 60 55T140 55M-20 70Q20 10 60 70T140 70" stroke="#dc9472" strokeWidth="0.7" opacity="0.16" fill="none" /></pattern>
        </defs>
        <circle cx="300" cy="267" r="260" fill={`url(#${id}-surface)`} />
        <circle cx="300" cy="267" r="260" fill={`url(#${id}-topography)`} />
        <circle cx="300" cy="267" r="260" className="board-orbit" />
        {rows.map((row, index) => <text className="board-row-label" key={row} x={300 - ((lengths[index] - 1) / 2) * 59 - 44} y={68 + index * 51}>{row}</text>)}
        {spaces.map(space => {
          const point = location(space);
          if (!point) return null;
          const available = legal.has(space.id) && Boolean(onSelect);
          const isSelected = selected === space.id;
          const tile = space.tileType === undefined ? null : tileNames[space.tileType] ?? 'Special tile';
          const bonus = bonuses(space);
          const description = describe(space);
          return <g key={space.id} data-space-id={space.id} data-legal={available?'true':undefined} transform={`translate(${point.x},${point.y})`} className={`board-space ${tileClass(space)} ${available ? 'is-legal' : ''} ${isSelected ? 'is-selected' : ''}`} role="button" aria-pressed={available ? isSelected : undefined} tabIndex={space.id===active?0:-1} onFocus={()=>setInspected(space.id)} onClick={()=>{setInspected(space.id);if(available)onSelect?.(space.id);}} onKeyDown={event=>{
            if(event.altKey||event.ctrlKey||event.metaKey)return;
            if(event.key==='Enter'||event.key===' '){event.preventDefault();setInspected(space.id);if(available)onSelect?.(space.id);}
            if(['ArrowRight','ArrowDown','ArrowLeft','ArrowUp','Home','End'].includes(event.key)){
              event.preventDefault();const next=nextMapSpace(choices,space,event.key);
              const node=Array.from(event.currentTarget.ownerSVGElement?.querySelectorAll<SVGGElement>('[data-space-id]')??[]).find(n=>n.dataset.spaceId===next);node?.focus();
            }
          }}>

            {/* Native SVG titles expand the printed symbols into resource, feature and owner names. */}
            <title>{description}</title>
            <polygon className="board-hex" points="0,-32 27.7,-16 27.7,16 0,32 -27.7,16 -27.7,-16" />
            {space.a9 ? <text className="board-coordinate" y="-18">{space.a9}</text> : <text className="board-colony-label" y="-42">{space.id === 'c01' ? 'GANYMEDE' : 'PHOBOS'}</text>}
            {tile ? <Glyph type={space.tileType!} /> : <>
              {bonus.length > 0 && <text className="board-bonus" y="5">{bonus.map(b => `${b.count > 1 ? b.count : ''}${b.mark}`).join(' ')}</text>}
              {space.highlight && !space.color && <text className="board-feature" y="22">{space.highlight === 'noctis' ? 'NOCTIS' : 'VOLC'}</text>}
              {!space.a9 && <path className="board-colony-glyph" d="M-13 3H13M-8 3V-12H8V3M-18 9H18" />}
            </>}
            {space.color && <g transform="translate(0,21)"><rect x="-13" y="-8" width="26" height="16" rx="4" fill={colors[space.color] ?? '#e0dbd2'} /><text className="board-owner" y="4">{marks[space.color] ?? space.color.slice(0,2)}</text></g>}
            {isSelected && <path className="board-check" d="M13-17L17-13 24-22" />}
          </g>;
        })}
      </svg>
    </div>
    <div className="space-inspector"><p>{selection?describe(selection):'Select or focus a space to inspect its tile, owner and bonuses.'}</p>{selection&&<button type="button" onClick={()=>help.topic(selectionTopic)}>Explain this space</button>}</div>
    <div className="board-legend" role="group" aria-label="Board legend"><span><b>Ti</b> Titanium</span><span><b>St</b> Steel</span><span><b>Pl</b> Plant</span><span><b>C</b> Card</span><span className="ocean-key">Ocean reserve</span><span>R / G / Y / Bu / Bk / P = owner</span></div>
    <p className="board-small-screen">On smaller screens, swipe across the map to inspect and select a space.</p>
  </section>;
}
