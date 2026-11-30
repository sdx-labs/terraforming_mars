import test from 'node:test';
import assert from 'node:assert/strict';
import {newerRoom, roomIdFromHash, messageText, requestJSON, RequestError, catalogueLookup} from '../src/client/state.ts';

test('late polls cannot replace a newer revision or a different open table', () => {
  const current = {id: 'g-open', revision: 9, hand: ['private']};
  assert.equal(newerRoom(current, {id: 'g-open', revision: 8}, 'g-open'), current);
  assert.equal(newerRoom(current, {id: 'g-other', revision: 40}, 'g-open'), current);
  assert.equal(newerRoom(current, {id: 'g-open', revision: 10}, 'g-open').revision, 10);
});
test('table hash only accepts bounded game locators', () => {
  assert.equal(roomIdFromHash('#/table/g-1234567890123456'), 'g-1234567890123456');
  assert.equal(roomIdFromHash('#/table/../../secret'), null);
  assert.equal(roomIdFromHash('#/table/g-short'), null);
});
test('catalogue includes standard projects and normalizes corporation starting funds', () => {
  const catalog = catalogueLookup({cards:[{name:'PhoboLog',startingMoney:23}],standardProjects:[{name:'Asteroid:SP',cost:14}]});
  assert.equal(catalog.PhoboLog.startingMegaCredits,23);
  assert.equal(catalog['Asteroid:SP'].cost,14);
});
test('messages interpolate player names and resource text without creating markup', () => {
  assert.equal(messageText({message:'${0} spent 3:r:mc:',data:[{value:'red'}]},[{color:'red',name:'Player one'}]), 'Player one spent 3 M€');
  assert.equal(messageText('<script>hello</script>'), '<script>hello</script>');
});
test('request helper preserves command identifiers on a retry and distinguishes server conflicts', async t => {
  const old = globalThis.fetch;
  t.after(() => {globalThis.fetch = old;});
  const bodies = [];
  globalThis.fetch = async (_url, init) => {bodies.push(init.body); if (bodies.length === 1) throw new Error('lost response'); return Response.json({error:{code:'stale_revision',message:'Refresh'}},{status:409});};
  const body = {commandId:'one-command-identifier',expectedRevision:8,response:{type:'option'}};
  await assert.rejects(requestJSON('/api/rooms/g-test',body), e => e instanceof RequestError && e.status === 0);
  await assert.rejects(requestJSON('/api/rooms/g-test',body), e => e.status === 409 && e.code === 'stale_revision');
  assert.equal(bodies[0], bodies[1]);
});
test('non-JSON Sites authentication failures preserve status for private-view clearing', async t => {
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old;});
  for (const status of [401,403]) {
    globalThis.fetch=async()=>new Response('<html>Sign in or request access</html>',{status,headers:{'content-type':'text/html'}});
    await assert.rejects(requestJSON('/api/rooms/g-test'),e=>e instanceof RequestError && e.status===status);
  }
});
