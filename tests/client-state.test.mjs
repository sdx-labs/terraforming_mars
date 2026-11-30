import test from 'node:test';
import assert from 'node:assert/strict';
import {newerRoom, roomIdFromHash, messageText, requestJSON, RequestError, catalogueLookup, parseRetryAfter, requestDelay, retainPendingAfter, terminalTableFailure, forgetPendingRequest} from '../src/client/state.ts';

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

test('definitive capacity and version responses clear actor-bound persisted retries and preserve the explanation', async t => {
  const old=globalThis.fetch;
  t.after(()=>{globalThis.fetch=old;});
  const command={endpoint:'/api/rooms/g-preserved-table',body:{commandId:'restored-command-id',expectedRevision:48,type:'decision',response:{type:'option'}}};
  for(const [status,code,message] of [
    [507,'table_capacity','This table has reached its supported save size. Your previous save is intact.'],
    [503,'saved_version_unavailable','This saved table needs its original rules adapter. Its saved decisions have been preserved.'],
    [503,'version_unavailable','This table needs a newer server version.'],
  ]) {
    const stored=new Map([['mars-pending:current',JSON.stringify(command)],['mars-pending:other','other account request']]);
    const storage={removeItem:key=>stored.delete(key)};
    const restored=JSON.parse(stored.get('mars-pending:current'));
    let displayedError='';
    globalThis.fetch=async()=>Response.json({error:{code,message}},{status});
    try {await requestJSON(restored.endpoint,restored.body);assert.fail('Expected definitive rejection');}
    catch(error) {
      assert.ok(error instanceof RequestError);
      assert.equal(retainPendingAfter(error),false,code);
      forgetPendingRequest('current',storage);
      assert.equal(terminalTableFailure(error),true,code);
      displayedError=error.message;
    }
    assert.equal(displayedError,message);
    assert.equal(stored.has('mars-pending:current'),false,'Reload must not restore a definitively rejected request');
    assert.equal(stored.get('mars-pending:other'),'other account request');
  }
});

test('uncertain errors retain exact recovery data while authentication failures discard it', () => {
  const serialized=JSON.stringify({endpoint:'/api/rooms/g-private-table',body:{commandId:'same-id-on-retry',expectedRevision:22,type:'decision',response:{type:'card',cards:['Private choice']}}});
  for(const [status,code,retained] of [
    [0,'connection',true], [429,'replay_rate_limited',true], [500,'internal_error',true],
    [503,'storage_unavailable',true], [503,'unknown_future_code',true], [507,'unknown_future_code',true],
    [401,'sign_in_required',false], [403,'access_denied',false], [409,'stale_revision',false],
  ]) {
    const stored=new Map([['mars-pending:current',serialized]]);
    const error=new RequestError('Server explanation',status,code);
    assert.equal(retainPendingAfter(error),retained,code);
    assert.equal(terminalTableFailure(error),false,code);
    if(!retainPendingAfter(error)) forgetPendingRequest('current',{removeItem:key=>stored.delete(key)});
    assert.equal(stored.get('mars-pending:current'),retained?serialized:undefined,code);
  }
  assert.doesNotThrow(()=>forgetPendingRequest('current',{removeItem(){throw new Error('Storage unavailable');}}));
});
