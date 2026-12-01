export type ResolutionSource = {
  kind: 'cardPlay' | 'cardAction' | 'corporationAction' | 'standardProject' | 'action';
  name: string;
};
export type ResolutionContext = {
  sources: ResolutionSource[];
  confirmedChoices: number;
  lastSpace?: string;
};

export function resolutionSourceLabel(source:ResolutionSource) {
  const name=source.name.replace(/:SP$/,'');
  return source.kind==='cardAction'?`${name} action`:source.kind==='corporationAction'?`${name} first action`:name;
}
