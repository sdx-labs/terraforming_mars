/** UI validation is advisory; the server always validates the accepted response. */
export type PromptModel = Record<string, any>;
export type ResponseModel = Record<string, any>;
export type Catalog = Record<string, any>;
export const UNIT_KEYS = ['megacredits', 'steel', 'titanium', 'plants', 'energy', 'heat'] as const;
export const PAYMENT_KEYS = ['auroraiData', 'floaters', 'heat', 'lunaArchivesScience', 'spireScience', 'megacredits', 'microbes', 'seeds', 'steel', 'titanium', 'graphene', 'kuiperAsteroids', 'plants'] as const;
export const LABELS: Record<string, string> = {megacredits: 'M€', steel: 'Steel', titanium: 'Titanium', plants: 'Plants', energy: 'Energy', heat: 'Heat', microbes: 'Microbes', floaters: 'Floaters', seeds: 'Seeds', auroraiData: 'Data', lunaArchivesScience: 'Science', spireScience: 'Spire science', graphene: 'Graphene', kuiperAsteroids: 'Asteroids'};
export const emptyUnits = () => Object.fromEntries(UNIT_KEYS.map(k => [k, 0]));
export const emptyPayment = () => Object.fromEntries(PAYMENT_KEYS.map(k => [k, 0]));

export function messageText(message: any, table?: any): string {
  if (typeof message === 'string') return message;
  if (!message?.message) return '';
  return String(message.message).replace(/\$\{(\d+)\}/g, (_: string, index: string) => {
    const item = message.data?.[Number(index)];
    if (item?.type === 2) return table?.players?.find((p: any) => p.color === item.value)?.name ?? String(item?.value ?? 'player');
    return String(item?.value ?? '');
  });
}
export function ownPlayer(table?: any): any {return table?.players?.find((p: any) => p.color === table.color) ?? {};}

export function paymentFields(prompt: PromptModel, card: any, table?: any, catalog: Catalog = {}) {
  const player = ownPlayer(table);
  const tags = catalog[card?.name]?.tags ?? [];
  const standard = card?.standardProjectCanPayWith !== undefined;
  const options = prompt.paymentOptions ?? {};
  const accepted: Record<string, boolean> = {
    megacredits: true,
    heat: options.heat === true,
    steel: prompt.type === 'projectCard' ? (standard ? !!card.standardProjectCanPayWith.steel : tags.includes('building')) : options.steel === true,
    titanium: prompt.type === 'projectCard' ? (standard ? !!card.standardProjectCanPayWith.titanium : tags.includes('space')) : options.titanium === true,
    microbes: prompt.type === 'projectCard' ? !standard && tags.includes('plant') : options.microbes === true,
    floaters: false, lunaArchivesScience: false, spireScience: false, seeds: false, auroraiData: false, graphene: false, kuiperAsteroids: false,
    plants: false,
  };
  const multipliers: Record<string, number> = {megacredits: 1, heat: 1, steel: player.steelValue ?? 2, titanium: player.titaniumValue ?? 3, microbes: 2};
  const reserve = card?.reserveUnits ?? prompt.reserveUnits ?? {};
  return PAYMENT_KEYS.filter(k => accepted[k]).map(key => ({
    key, label: LABELS[key], value: multipliers[key] ?? 1,
    available: Math.max(0, (UNIT_KEYS.includes(key as any) ? player.resources?.[key] ?? 0 : prompt[key] ?? 0) - (reserve[key] ?? 0)),
  }));
}

function defaultPayment(prompt: PromptModel, card?: any, table?: any, catalog?: Catalog) {
  const payment = emptyPayment();
  // Never allocate other resources without an explicit choice. An unaffordable default
  // remains editable rather than silently spending metals or corporation resources.
  payment.megacredits = card?.calculatedCost ?? prompt.amount ?? 0;
  return payment;
}

export function initialResponse(prompt: PromptModel, table?: any, catalog: Catalog = {}): ResponseModel {
  switch (prompt.type) {
    case 'option': return {type: 'option'};
    case 'or': {
      const index = Math.max(0, Math.min(prompt.options.length - 1, prompt.initialIdx ?? 0));
      return {type: 'or', index, response: initialResponse(prompt.options[index], table, catalog)};
    }
    case 'and': case 'initialCards': return {type: prompt.type, responses: prompt.options.map((p: PromptModel) => initialResponse(p, table, catalog))};
    case 'card': return {type: 'card', cards: []};
    case 'projectCard': {
      const card = prompt.cards.find((c: any) => !c.isDisabled);
      return {type: 'projectCard', card: card?.name ?? '', payment: defaultPayment(prompt, card, table, catalog)};
    }
    case 'payment': return {type: 'payment', payment: defaultPayment(prompt, undefined, table, catalog)};
    case 'space': return {type: 'space', spaceId: ''};
    case 'player': return {type: 'player', player: ''};
    case 'amount': return {type: 'amount', amount: prompt.maxByDefault ? prompt.max : prompt.min};
    case 'resource': return {type: 'resource', resource: ''};
    case 'resources': case 'productionToLose': return {type: prompt.type, units: emptyUnits()};
    default: return {type: prompt.type};
  }
}

export function paymentTotal(prompt: PromptModel, response: ResponseModel, table?: any, catalog: Catalog = {}) {
  const card = prompt.cards?.find((c: any) => c.name === response.card);
  return paymentFields(prompt, card, table, catalog).reduce((sum, field) => sum + (response.payment?.[field.key] ?? 0) * field.value, 0);
}

export function responseErrors(prompt: PromptModel, response: ResponseModel | undefined, table?: any, catalog: Catalog = {}): string[] {
  if (!response || response.type !== prompt.type) return ['Choose a response.'];
  switch (prompt.type) {
    case 'option': return [];
    case 'or':
      if (!Number.isInteger(response.index) || !prompt.options[response.index]) return ['Choose an action.'];
      return responseErrors(prompt.options[response.index], response.response, table, catalog);
    case 'and': case 'initialCards': {
      if (response.responses?.length !== prompt.options.length) return ['Complete every choice.'];
      const errors = prompt.options.flatMap((p: PromptModel, index: number) => responseErrors(p, response.responses[index], table, catalog));
      if (prompt.type === 'initialCards') {
        const corpName = response.responses[0]?.cards?.[0];
        const corp = catalog[corpName];
        const projects = response.responses.at(-1)?.cards?.length ?? 0;
        if (corp && typeof corp.startingMegaCredits === 'number' && projects * (corp.cardCost ?? 3) > corp.startingMegaCredits) errors.push('Your corporation cannot afford all of these starting projects.');
      }
      return errors;
    }
    case 'card': {
      const selected = response.cards;
      if (!Array.isArray(selected) || new Set(selected).size !== selected.length || selected.length < prompt.min || selected.length > prompt.max) return [`Select ${prompt.min === prompt.max ? prompt.min : `${prompt.min}–${prompt.max}`} card${prompt.max === 1 ? '' : 's'}.`];
      if (selected.some((name: string) => !prompt.cards.some((c: any) => c.name === name && !c.isDisabled))) return ['A selected card is no longer available.'];
      return [];
    }
    case 'projectCard': case 'payment': {
      const card = prompt.cards?.find((c: any) => c.name === response.card && !c.isDisabled);
      if (prompt.type === 'projectCard' && !card) return ['Choose an available project.'];
      const fields = paymentFields(prompt, card, table, catalog);
      const errors: string[] = [];
      for (const key of PAYMENT_KEYS) {
        const amount = response.payment?.[key];
        const field = fields.find(f => f.key === key);
        if (!Number.isSafeInteger(amount) || amount < 0) errors.push('Payment must use whole, nonnegative amounts.');
        else if (amount > 0 && !field) errors.push(`${LABELS[key]} cannot pay for this action.`);
        else if (field && amount > field.available) errors.push(`You do not have enough ${field.label} available.`);
      }
      if (paymentTotal(prompt, response, table, catalog) < (card?.calculatedCost ?? prompt.amount ?? 0)) errors.push('The payment does not cover the cost.');
      return [...new Set(errors)];
    }
    case 'space': return prompt.spaces.includes(response.spaceId) ? [] : ['Select a highlighted space.'];
    case 'player': return prompt.players.includes(response.player) ? [] : ['Select an eligible player.'];
    case 'amount': return Number.isSafeInteger(response.amount) && response.amount >= prompt.min && response.amount <= prompt.max ? [] : [`Choose a whole number from ${prompt.min} to ${prompt.max}.`];
    case 'resource': return prompt.include.includes(response.resource) ? [] : ['Select a resource.'];
    case 'resources': case 'productionToLose': {
      const units = response.units ?? {};
      if (UNIT_KEYS.some(k => !Number.isSafeInteger(units[k]) || units[k] < 0)) return ['Choose whole, nonnegative amounts.'];
      const count = prompt.type === 'resources' ? prompt.count : prompt.payProduction.cost;
      if (UNIT_KEYS.reduce((sum, k) => sum + units[k], 0) !== count) return [`Select exactly ${count} ${prompt.type === 'resources' ? 'resources' : 'production steps'}.`];
      if (prompt.type === 'productionToLose' && UNIT_KEYS.some(k => units[k] > (prompt.payProduction.units[k] + (k === 'megacredits' ? 5 : 0)))) return ['That production cannot be reduced by this much.'];
      return [];
    }
    default: return [`This ${prompt.type} decision needs a newer interface.`];
  }
}
