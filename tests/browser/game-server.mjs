// Test-only loopback gateway. The built Worker, rules and D1 writes are unchanged.
// Synthetic identities stand in for Sites dispatch; this is not a sign-in test.
import {createServer} from 'node:http';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createInterface} from 'node:readline';
import {Miniflare} from 'miniflare';
import {drizzle} from 'drizzle-orm/d1';
import {migrate} from 'drizzle-orm/d1/migrator';

const directory=await mkdtemp(path.join(tmpdir(),'mars-browser-game-'));
const options={modules:true,scriptPath:path.resolve('dist/server/index.js'),compatibilityDate:'2026-01-01',cf:false,
  d1Databases:{DB:'browser-game'},d1Persist:directory};
let runtime=new Miniflare(options),database=await runtime.getD1Database('DB'),restarts=0;
await migrate(drizzle(database),{migrationsFolder:path.resolve('dist/.openai/drizzle')});
await runtime.dispatchFetch('http://fixture.local/');
const inFlight=new Set();
let base;
async function serve(req,res){
  try{
    const url=new URL(req.url,base),headers=new Headers();
    for(const [key,value] of Object.entries(req.headers))if(value!==undefined)headers.set(key,Array.isArray(value)?value.join(', '):value);
    headers.delete('oai-authenticated-user-id');headers.delete('oai-authenticated-user-email');
    const actor=headers.get('x-mars-test-seat');headers.delete('x-mars-test-seat');
    if(/^(?:[0-5]|outsider)$/.test(actor??'')){
      headers.set('oai-authenticated-user-id',`browser-actor-${actor}`);
      headers.set('oai-authenticated-user-email',`browser-player${actor}@example.com`);
    }
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const response=await runtime.dispatchFetch(url.href,{method:req.method,headers,
      ...(req.method==='GET'||req.method==='HEAD'?{}:{body:Buffer.concat(chunks)})});
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{
    console.error('Local browser gateway request failed.');
    if(!res.headersSent)res.writeHead(500);res.end('Local test request failed.');
  }
}
const server=createServer((req,res)=>{const pending=serve(req,res);inFlight.add(pending);void pending.finally(()=>inFlight.delete(pending));});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
base=`http://127.0.0.1:${server.address().port}`;
console.log(JSON.stringify({kind:'ready',url:base}));

// Process-private controls: no debug/read-save/restart route exists in HTTP.
const controls=createInterface({input:process.stdin});
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
controls.on('line',async line=>{
  let message;
  try{
    message=JSON.parse(line);let data;
    if(message.action==='restart'){
      await Promise.allSettled([...inFlight]);await runtime.dispose();
      runtime=new Miniflare(options);database=await runtime.getD1Database('DB');
      await migrate(drizzle(database),{migrationsFolder:path.resolve('dist/.openai/drizzle')});
      data={restarts:++restarts};
    }else if(message.action==='seedSoloWinner'){
      // Reproducible initial deal only: every decision must still come from the browser.
      // This stdin-only fixture cannot be invoked through the production Worker or HTTP.
      if(!['base','prelude','terraform-base','terraform-prelude'].includes(message.preset)||![0,1,4,5].includes(message.actor))throw Error('Invalid solo fixture');
      const {manifest}=JSON.parse(await readFile(new URL(`../fixtures/solo-winners/${message.preset}.json`,import.meta.url),'utf8'));
      const actor=`browser-actor-${message.actor}`,email=`browser-player${message.actor}@example.com`;
      const record={version:1,title:`Winning solo ${message.preset}`,hostId:actor,createdAt:manifest.createdAt,
        creationHash:'0'.repeat(64),settings:manifest.settings,
        seats:manifest.seats.map(seat=>({...seat,userId:actor,email})),manifest,journal:[],receipts:[],paused:false,archived:false};
      await database.prepare('INSERT INTO rooms (id,revision,document,audience,updated_at) VALUES (?,0,?,?,?)')
        .bind(manifest.gameId,JSON.stringify(record),JSON.stringify([`user:${actor}`]),manifest.createdAt).run();
      data={roomId:manifest.gameId};
    }else if(message.action==='seedSixPlayerGame'){
      const {manifest}=JSON.parse(await readFile(new URL('../fixtures/multiplayer/complete-six.json',import.meta.url),'utf8'));
      const record={version:1,title:'Complete six-player browser game',hostId:'browser-actor-0',createdAt:manifest.createdAt,
        creationHash:'0'.repeat(64),settings:manifest.settings,
        seats:manifest.seats.map((seat,index)=>({...seat,userId:`browser-actor-${index}`,email:`browser-player${index}@example.com`})),
        manifest,journal:[],receipts:[],paused:false,archived:false};
      await database.prepare('INSERT INTO rooms (id,revision,document,audience,updated_at) VALUES (?,0,?,?,?)')
        .bind(manifest.gameId,JSON.stringify(record),JSON.stringify(record.seats.map(seat=>`user:${seat.userId}`)),manifest.createdAt).run();
      data={roomId:manifest.gameId};
    }else if(message.action==='summary'){
      const row=await database.prepare('SELECT revision,document FROM rooms WHERE id = ?').bind(message.roomId).first();
      if(!row)throw Error('Missing test room');
      const record=JSON.parse(row.document);
      data={revision:row.revision,decisions:record.journal?.length??0,journalHash:hash(record.journal??[]),
        savedGameHash:hash({manifest:record.manifest,journal:record.journal,checkpoint:record.checkpoint}),
        archived:record.archived===true,paused:record.paused===true,finished:record.finished===true,
        deleted:record.deleted===true,seats:record.seats?.length??0};
    }else throw Error('Unsupported test control');
    console.log(JSON.stringify({kind:'control',id:message.id,data}));
  }catch{console.log(JSON.stringify({kind:'control',id:message?.id,error:'Local test control failed'}));}
});
let closing=false;
async function close(){
  if(closing)return;closing=true;server.close();controls.close();
  await Promise.allSettled([...inFlight]);await runtime.dispose();await rm(directory,{recursive:true,force:true});process.exit(0);
}
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>void close());
controls.on('close',()=>void close());
