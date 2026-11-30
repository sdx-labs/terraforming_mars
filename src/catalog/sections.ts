/** Authored reference text only; these labels never establish play eligibility. */
export const CARD_SECTION_LABELS = {
  requirement: 'Requirements',
  setup: 'Starting setup',
  firstAction: 'First action',
  effect: 'When played',
  action: 'Action',
  ongoing: 'Ongoing effect',
  scoring: 'Scoring',
} as const;

export type CardTextSection = {kind: keyof typeof CARD_SECTION_LABELS; text: string};
