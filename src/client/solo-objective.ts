export type SoloObjectiveTable = {
  players: {terraformRating:number}[];
  game: {phase:string;generation:number;lastSoloGeneration:number;oxygen:number;temperature:number;oceans:number;soloWin?:boolean};
};

export const FINAL_SOLO_GREENERY = 'Final greenery is for scoring. It does not raise oxygen or TR and cannot rescue a missed solo objective. Normal placement bonuses still apply.';

/** Progress uses public counts; only the completed game's reported result declares a win. */
export function soloObjective(table:SoloObjectiveTable,soloTR:boolean) {
  if(table.players.length!==1)return null;
  const g=table.game,deadline=g.lastSoloGeneration;
  const rows=soloTR?[{id:'tr',label:'Terraform rating',value:`${table.players[0].terraformRating} / 63 TR`,remaining:Math.max(0,63-table.players[0].terraformRating),unit:'TR'}]:[
    {id:'oxygen',label:'Oxygen',value:`${g.oxygen}% / 14%`,remaining:Math.max(0,14-g.oxygen),unit:'step'},
    {id:'temperature',label:'Temperature',value:`${g.temperature}°C / +8°C`,remaining:Math.max(0,Math.ceil((8-g.temperature)/2)),unit:'step'},
    {id:'oceans',label:'Oceans',value:`${g.oceans} / 9`,remaining:Math.max(0,9-g.oceans),unit:'ocean'},
  ];
  const met=rows.every(row=>row.remaining===0),remainingTracks=rows.filter(row=>row.remaining>0).length;
  // Supported solo presets reach final production at this public deadline.
  // Do not infer this stage from an English prompt title or a completed track.
  const stage=g.phase==='end'?'finished':g.phase==='production'&&g.generation===deadline?'final-greenery':'playing';
  const result=stage==='finished'?(g.soloWin===true?'Solo objective achieved':g.soloWin===false?'Solo objective not reached':'Solo result pending'):null;
  const progress=met?'Goal currently met':soloTR?`${rows[0].remaining} TR left`:`${remainingTracks} track${remainingTracks===1?'':'s'} left`;
  const summary=result??(stage==='final-greenery'?'Final greenery · scoring':`${g.generation===deadline?'Final generation':soloTR?'Solo TR':'Terraform'} · ${progress}`);
  return {goal:soloTR?'Reach 63 TR':'Complete oxygen, temperature and all nine oceans',deadline,rows,met,stage,result,summary,
    laterGenerations:Math.max(0,deadline-g.generation)};
}

export type SoloObjectiveProgress = NonNullable<ReturnType<typeof soloObjective>>;
