import React from 'react';
import {adjacentPublicSpaces, describeSpace, spaceName, spaceTopic, type BoardPlayer, type BoardSpace} from './board-space';
import {useReference} from './reference-context';

export default function SpaceReview({id,spaceId,spaces,players=[]}:{id:string;spaceId:string;spaces:BoardSpace[];players?:BoardPlayer[]}) {
  const help=useReference(),space=spaces.find(candidate=>candidate.id===spaceId);
  const oceans=space?adjacentPublicSpaces(space,spaces)?.filter(neighbor=>neighbor.tileType===1):undefined;
  return <div className="placement-review">
    <p id={id}><strong>Selected {space?describeSpace(space,players,true):spaceName({id:spaceId})}.</strong>
      {space?<><span>{space.tileType===undefined&&!space.bonus?.length?'No printed bonus. ':''}{oceans?`Adjacent oceans: ${oceans.length}${oceans.length?` (${oceans.map(spaceName).join(', ')})`:''}.`:'Ocean adjacency is unavailable.'}</span>
        <span>The current action determines which bonuses apply.</span></>:<span>Board details are unavailable for this space.</span>}
    </p>
    <button type="button" className="text-button" onClick={()=>help.topic(space?spaceTopic(space):'board')}>Explain selected space</button>
  </div>;
}
