import {CARD_SECTION_LABELS} from '../src/catalog/sections.ts';

/** Validate explicit editorial sections. Never infer timing from sentence patterns. */
export function cardText(fact, sections) {
  const fail = message => {throw new Error(`${fact.name}: ${message}`);};
  if (!Array.isArray(sections) || !sections.length) fail('missing authored sections');
  const seen = new Set();
  for (const section of sections) {
    if (!section || typeof section !== 'object' ||
        Object.keys(section).sort().join(',') !== 'kind,text' ||
        !Object.hasOwn(CARD_SECTION_LABELS, section.kind) ||
        typeof section.text !== 'string' || section.text.trim() !== section.text || !section.text.length) {
      fail('invalid authored section');
    }
    if (seen.has(section.kind)) fail(`duplicate ${section.kind} section`);
    seen.add(section.kind);
  }
  if (Boolean(fact.hasAction) !== seen.has('action')) fail('action coverage does not match the supported card');
  if (fact.victoryPoints !== undefined && !seen.has('scoring')) fail('missing scoring explanation');
  if (fact.type === 'corporation' && !seen.has('setup')) fail('missing corporation setup');
  if (fact.type !== 'corporation' && (seen.has('setup') || seen.has('firstAction'))) fail('unexpected corporation section');
  return {sections, description: sections.map(section => section.text).join(' ')};
}
