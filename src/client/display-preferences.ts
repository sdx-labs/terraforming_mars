export const DISPLAY_KEY = 'mars-table-display:v1';
export type DisplayPreferences = {density: 'comfortable' | 'compact'; motion: 'system' | 'reduce'; turnSound: boolean};
export const DEFAULT_DISPLAY: Readonly<DisplayPreferences> = {density: 'comfortable', motion: 'system', turnSound: false};

/** Allow only non-private display values, never spread a saved object. */
export function validDisplayPreferences(value: unknown): DisplayPreferences {
  const record = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return {density: record.density === 'compact' ? 'compact' : 'comfortable', motion: record.motion === 'reduce' ? 'reduce' : 'system', turnSound: record.turnSound === true};
}

export function parseDisplayPreferences(value: string | null): DisplayPreferences {
  try { return validDisplayPreferences(JSON.parse(value ?? 'null')); }
  catch { return {...DEFAULT_DISPLAY}; }
}
