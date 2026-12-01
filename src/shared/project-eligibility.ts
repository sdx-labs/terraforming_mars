/** Observed failures from the viewer's existing ordinary-turn eligibility check. */
export type RequirementFailure = {
  type: string;
  count: number;
  max: boolean;
  all: boolean;
  tag?: string;
  resource?: string;
};
export type PlacementConstraint = 'metal-bonus' | 'owned-adjacent-metal-bonus' | 'city-adjacent' | 'two-cities-adjacent' | 'ocean-on-land' | 'phobos-space-haven' | 'ganymede-colony';
export type ProjectFailure =
  | {code: 'payment'; cost: number; reserve: Partial<Record<'megacredits'|'steel'|'titanium'|'plants'|'energy'|'heat', number>>}
  | {code: 'requirements'; requirement?: RequirementFailure}
  | {code: 'production'; resource: 'megacredits'|'steel'|'titanium'|'plants'|'energy'|'heat'; reduction: number; current: number; minimum: number}
  | {code: 'city-energy'; required: number; current: number}
  | {code: 'placement'; constraint?: PlacementConstraint}
  | {code: 'condition'};
export type UnavailableProject = {name: string; reason: ProjectFailure};
export type StandardProjectFailure =
  | Extract<ProjectFailure, {code: 'payment'}>
  | {code: 'placement'; tile: 'city' | 'greenery'}
  | {code: 'condition'};
export type UnavailableStandardProject = {name: string; reason: StandardProjectFailure};
