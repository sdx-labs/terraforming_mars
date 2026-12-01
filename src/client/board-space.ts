import {mapLocation} from './board-navigation';

export type BoardSpace = {id:string;a9?:string;spaceType:string;bonus:number[];color?:string;tileType?:number;highlight?:string};
export type BoardPlayer = {color:string;name:string};
export const tileNames = ['Greenery', 'Ocean', 'City', 'Capital', 'Commercial district', 'Ecological zone', 'Industrial center', 'Lava flows', 'Mining area', 'Mining rights', 'Mohole area', 'Natural preserve', 'Nuclear zone', 'Restricted area'];
const bonusNames = ['Titanium', 'Steel', 'Plant', 'Card', 'Heat', 'Ocean', 'M€', 'Animal', 'Microbe', 'Energy'];
const bonusMarks = ['Ti', 'St', 'Pl', 'C', 'H', 'O', 'M€', 'A', 'Mi', 'E'];

export const spaceName=(space:{id:string;a9?:string})=>space.a9??(space.id==='c01'?'Ganymede colony':space.id==='c02'?'Phobos Space Haven':space.id);
export function spaceBonuses(space:BoardSpace) {
  const counts=new Map<number,number>();
  for(const bonus of space.bonus??[])counts.set(bonus,(counts.get(bonus)??0)+1);
  return [...counts].map(([bonus,count])=>({name:bonusNames[bonus]??'Bonus',mark:bonusMarks[bonus]??'+',count}));
}
export const spaceTopic=(space:BoardSpace)=>space.tileType===0?'greenery':space.tileType===1?'oceans':space.tileType===2||space.tileType===3?'cities':space.tileType!==undefined||space.highlight||space.spaceType==='colony'?'special-tiles':space.spaceType==='ocean'?'oceans':'board';

/** Shared public description; legality is supplied by the current original prompt only. */
export function describeSpace(space:BoardSpace,players:BoardPlayer[]=[],legal=false) {
  return [spaceName(space),space.tileType===undefined?`${space.spaceType} space`:tileNames[space.tileType]??'Special tile',
    space.color?`owned by ${players.find(player=>player.color===space.color)?.name??space.color}`:'',
    space.tileType===undefined?spaceBonuses(space).map(bonus=>`${bonus.count} ${bonus.name}`).join(', '):'',
    space.highlight==='noctis'?'reserved for Noctis City':space.highlight==='volcanic'?'volcanic area':'',
    legal?'legal placement':''].filter(Boolean).join(' · ');
}

/** Public Tharsis adjacency, not placement legality or a predicted resource award. */
export function adjacentPublicSpaces(space:BoardSpace,spaces:BoardSpace[]):BoardSpace[]|null {
  if(!space.a9)return space.id==='c01'||space.id==='c02'?[]:null;
  const point=mapLocation(space);if(!point)return null;
  return spaces.filter(other=>{
    const next=other.a9&&other.id!==space.id?mapLocation(other):null;if(!next)return false;
    const dx=Math.abs(next.x-point.x),dy=Math.abs(next.y-point.y);
    return (dy===0&&dx===59)||(dy===51&&dx===29.5);
  });
}
