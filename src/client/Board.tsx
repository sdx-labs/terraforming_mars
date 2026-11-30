import React, {useId} from 'react';
import './board.css';

export type BoardSpace = {
  id: string;
  a9?: string;
  spaceType: string;
  bonus: number[];
  color?: string;
  tileType?: number;
  highlight?: string;
};

type Props = {
  spaces: BoardSpace[];
  allowed?: string[];
  selected?: string;
  onSelect?: (id: string) => void;
};

const rows = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J'];
const lengths = [5, 6, 7, 8, 9, 8, 7, 6, 5];
const colors: Record<string, string> = {
  red: '#fc786b', green: '#74d894', yellow: '#f7d469', blue: '#78b9ff', black: '#d4d8df', purple: '#d09aff', neutral: '#f2e9da',
};
const marks: Record<string, string> = {red: 'R', green: 'G', yellow: 'Y', blue: 'Bu', black: 'Bk', purple: 'P', neutral: 'N'};
const tileNames = ['Greenery', 'Ocean', 'City', 'Capital', 'Commercial district', 'Ecological zone', 'Industrial center', 'Lava flows', 'Mining area', 'Mining rights', 'Mohole area', 'Natural preserve', 'Nuclear zone', 'Restricted area'];
const bonusNames = ['Titanium', 'Steel', 'Plant', 'Card', 'Heat', 'Ocean', 'M€', 'Animal', 'Microbe', 'Energy'];
const bonusMarks = ['Ti', 'St', 'Pl', 'C', 'H', 'O', 'M€', 'A', 'Mi', 'E'];

function location(space: BoardSpace) {
  if (!space.a9) return {x: space.id === 'c01' ? 140 : 440, y: 560};
  const row = rows.indexOf(space.a9[0]);
  const column = Number(space.a9.slice(1)) - 1;
  if (row < 0 || !Number.isInteger(column)) return null;
  return {x: 300 + (column - (lengths[row] - 1) / 2) * 59, y: 63 + row * 51};
}

function bonuses(space: BoardSpace) {
  const counts = new Map<number, number>();
  for (const bonus of space.bonus ?? []) counts.set(bonus, (counts.get(bonus) ?? 0) + 1);
  return [...counts].map(([bonus, count]) => ({name: bonusNames[bonus] ?? 'Bonus', mark: bonusMarks[bonus] ?? '+', count}));
}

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
export default function Board({spaces, allowed = [], selected, onSelect}: Props) {
  const id = useId().replaceAll(':', '');
  const legal = new Set(allowed);
  const selection = spaces.find(space => space.id === selected);
  return <section className="mars-board" aria-label="Tharsis board">
    <div className="board-header"><div><span className="board-eyebrow">THARSIS PLANITIA</span><h3>The surface of Mars</h3></div><span className="board-map-label">61 surface spaces</span></div>
    {allowed.length > 0 && <p className="board-instruction" aria-live="polite">{selection ? `Selected ${selection.a9 ?? (selection.id === 'c01' ? 'Ganymede' : 'Phobos')}. Confirm your decision to place the tile.` : `Choose one of ${allowed.length} highlighted spaces. Selection is confirmed in your decision panel.`}</p>}
    <div className="board-pan" tabIndex={0} aria-label="Scrollable Mars map. Use arrow keys to pan on small screens.">
      <svg className="board-svg" viewBox="0 0 600 625" role="group" aria-labelledby={`${id}-title ${id}-description`}>
        <title id={`${id}-title`}>Tharsis, original Mars map</title>
        <desc id={`${id}-description`}>Ocean reserves are blue. Placement bonuses are printed on unoccupied spaces. Player initials identify tile ownership. {onSelect ? 'Highlighted legal targets can be selected with Enter or Space.' : 'The current board is shown for reference.'}</desc>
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
          const name = space.a9 ?? (space.id === 'c01' ? 'Ganymede colony' : 'Phobos Space Haven');
          const description = [name, tile ?? `${space.spaceType} space`, space.color ? `owned by ${space.color}` : '', !tile && bonus.length ? bonus.map(b => `${b.count} ${b.name}`).join(', ') : '', space.highlight === 'noctis' ? 'reserved for Noctis City' : space.highlight === 'volcanic' ? 'volcanic area' : '', available ? 'legal placement' : ''].filter(Boolean).join(', ');
          return <g key={space.id} transform={`translate(${point.x},${point.y})`} className={`board-space ${tileClass(space)} ${available ? 'is-legal' : ''} ${isSelected ? 'is-selected' : ''}`} role={available ? 'button' : 'img'} aria-label={description} aria-pressed={available ? isSelected : undefined} tabIndex={available ? 0 : undefined} onClick={available ? () => onSelect?.(space.id) : undefined} onKeyDown={available ? event => {if (event.key === 'Enter' || event.key === ' ') {event.preventDefault(); onSelect?.(space.id);}} : undefined}>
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
    <div className="board-legend" aria-label="Board legend"><span><b>Ti</b> Titanium</span><span><b>St</b> Steel</span><span><b>Pl</b> Plant</span><span><b>C</b> Card</span><span className="ocean-key">Ocean reserve</span><span>R / G / Y / Bu / Bk / P = owner</span></div>
    <p className="board-small-screen">On smaller screens, swipe across the map to inspect and select a space.</p>
  </section>;
}
