import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CARD_TYPE_TOPICS, RULE_TOPICS, TAG_TOPICS, cardSearchText, referenceMatches, topicSearchText} from '../src/client/reference-data.ts';

const catalog=JSON.parse(await readFile('dist/catalog.json','utf8'));

test('every supported tag, event marker and card type resolves to a unique, connected reference topic',()=>{
  const ids=new Set(RULE_TOPICS.map(t=>t.id));
  assert.equal(ids.size,RULE_TOPICS.length);
  const tags=new Set(catalog.cards.flatMap(card=>card.tags));tags.add('event');
  for(const tag of tags)assert.ok(ids.has(TAG_TOPICS[tag]),`Missing help for ${tag}`);
  for(const type of new Set([...catalog.cards,...catalog.standardProjects].map(card=>card.type)))assert.ok(ids.has(CARD_TYPE_TOPICS[type]),`Missing help for ${type}`);
  for(const topic of RULE_TOPICS){
    assert.ok(topic.related?.length,`${topic.id} has no onward explanation`);
    assert.equal(new Set(topic.related).size,topic.related.length);
    for(const id of topic.related)assert.ok(ids.has(id)&&id!==topic.id,`Broken link ${topic.id} → ${id}`);
  }
  const reachable=new Set();const visit=id=>{if(reachable.has(id))return;reachable.add(id);RULE_TOPICS.find(t=>t.id===id).related.forEach(visit);};
  visit('tags');assert.equal(reachable.size,ids.size,'all authored concepts can be reached through related rules');
  assert.equal(TAG_TOPICS.venus,undefined,'unsupported expansion tags are not presented as supported rules');
});

test('reference searches normalize money, punctuation and multiple words across static card and topic text',()=>{
  const money=RULE_TOPICS.find(t=>t.id==='megacredits');
  for(const query of ['money','credits','M€','MC','mega credits','money income'])assert.ok(referenceMatches(query,topicSearchText(money)),query);
  assert.ok(referenceMatches('forest',topicSearchText(RULE_TOPICS.find(t=>t.id==='greenery'))));
  assert.ok(referenceMatches('energy tag',topicSearchText(RULE_TOPICS.find(t=>t.id==='tag-power'))));
  const guild=catalog.cards.find(c=>c.name==="Inventors' Guild");
  assert.ok(referenceMatches('inventors’ guild',cardSearchText(guild)));
  const asteroid=catalog.cards.find(c=>c.name==='Nitrogen-Rich Asteroid');
  assert.ok(referenceMatches('nitrogen rich',cardSearchText(asteroid)));
  assert.ok(referenceMatches('VP',cardSearchText(catalog.cards.find(c=>c.name==='Research'))));
  assert.equal(referenceMatches('money nonexistentterm',topicSearchText(money)),false,'every query word is required');
  assert.equal(referenceMatches('hidden-private-card',cardSearchText({...guild,privateCard:'hidden-private-card'})),false);
});
