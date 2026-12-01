export type MapSpace = {id:string;a9?:string};
export const MAP_ROWS = ['A','B','C','D','E','F','G','H','J'];
export const MAP_ROW_LENGTHS = [5,6,7,8,9,8,7,6,5];

/** Public Tharsis geometry only. This never determines placement legality. */
export function mapLocation(space:MapSpace) {
  if(!space.a9)return space.id==='c01'?{x:140,y:560}:space.id==='c02'?{x:440,y:560}:null;
  const row=MAP_ROWS.indexOf(space.a9[0]),column=Number(space.a9.slice(1))-1;
  if(row<0||!Number.isInteger(column)||column<0||column>=MAP_ROW_LENGTHS[row])return null;
  return {x:300+(column-(MAP_ROW_LENGTHS[row]-1)/2)*59,y:63+row*51};
}

/** Arrow keys move spatially without wrapping across an edge. Home/End use map reading order. */
export function nextMapSpace(spaces:MapSpace[],current:MapSpace,key:string):string|undefined {
  const points=spaces.flatMap(space=>{const point=mapLocation(space);return point?[{id:space.id,...point}]:[];})
    .sort((a,b)=>a.y-b.y||a.x-b.x||a.id.localeCompare(b.id));
  if(key==='Home')return points[0]?.id;
  if(key==='End')return points.at(-1)?.id;
  const vector=({ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]} as Record<string,number[]>)[key];
  const origin=mapLocation(current);
  if(!vector||!origin)return undefined;
  const candidates=points.flatMap(point=>{
    const dx=point.x-origin.x,dy=point.y-origin.y;
    const forward=dx*vector[0]+dy*vector[1],sideways=Math.abs(dx*vector[1]-dy*vector[0]);
    // A 90-degree directional cone avoids sideways or backwards jumps on sparse legal targets.
    return forward>0&&sideways<=forward?[{...point,distance:Math.hypot(dx,dy),sideways}]:[];
  }).sort((a,b)=>a.distance-b.distance||a.sideways-b.sideways||a.y-b.y||a.x-b.x||a.id.localeCompare(b.id));
  return candidates[0]?.id??current.id;
}
