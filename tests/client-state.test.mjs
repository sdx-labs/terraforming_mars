import test from 'node:test';
import assert from 'node:assert/strict';
import {newerRoom, roomIdFromHash, messageText, requestJSON, RequestError, catalogueLookup, parseRetryAfter, requestDelay, retainPendingAfter} from '../src/client/state.ts';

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

test('Retry-After accepts only integer seconds and bounds cooldowns to 1–60 seconds', () => {
  for (const [header,expected] of [['1',1],[' 12 ',12],['60',60],['0',1],['120',60],['999999999999999999999999999999999999999999',60],[null,5],['1.5',5],['12 seconds',5],['Wed, 21 Oct 2015 07:28:00 GMT',5]]) assert.equal(parseRetryAfter(header),expected);
  assert.equal(requestDelay(31_000,2500,1000),30_000);
  assert.equal(requestDelay(31_000,0,30_999),1);
  assert.equal(requestDelay(31_000,2500,31_000),2500);
  assert.equal(requestDelay(31_000,0,31_001),0);
});

test('a throttled lost-response retry retains the exact command until acknowledged', async t => {
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old;});
  const sent=[];
  globalThis.fetch=async(_url,init)=>{
    sent.push(init.body);
    if(sent.length===1) throw new Error('acknowledgement lost');
    if(sent.length===2) return Response.json({error:{code:'replay_rate_limited',message:'Wait before retrying'}},{status:429,headers:{'Retry-After':'17'}});
    return Response.json({duplicate:true,acceptedRevision:9});
  };
  const command={commandId:'exact-retry-id-123456',expectedRevision:8,type:'decision',response:{type:'card',cards:['Private choice']}};
  let pending=command;
  for(let attempt=0;attempt<2;attempt++) {
    try {await requestJSON('/api/rooms/g-test',pending);assert.fail('Expected uncertain outcome');}
    catch(error){assert.ok(retainPendingAfter(error));if(error.status===429){assert.equal(error.code,'replay_rate_limited');assert.equal(error.retryAfterSeconds,17);}}
  }
  const result=await requestJSON('/api/rooms/g-test',pending);
  assert.equal(result.duplicate,true);
  assert.equal(new Set(sent).size,1);
  for(const status of [401,403,409,422]) assert.equal(retainPendingAfter(new RequestError('clear',status)),false);
  assert.equal(retainPendingAfter(new RequestError('uncertain',500)),true);
});

test('non-JSON throttling also communicates a bounded retry delay', async t => {
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old;});
  globalThis.fetch=async()=>new Response('Temporarily limited',{status:429,headers:{'Retry-After':'8'}});
  await assert.rejects(requestJSON('/api/rooms/g-test'),error=>error.status===429 && error.retryAfterSeconds===8);
});
