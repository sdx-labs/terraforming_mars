// Local-only rendered fixtures. The real built Worker supplies HTML/JS/CSS;
// Playwright intercepts API requests with explicitly synthetic game projections.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {Miniflare} from 'miniflare';
import {replayGame, projectGame} from '../../dist/engine.mjs';
import {fixture} from '../helpers.mjs';

const catalog=JSON.parse(await readFile('dist/catalog.json','utf8'));
const original=projectGame(await replayGame(fixture(),[]),'p-0',0);
const roomId='g-browser-fixture-0001';
function room(table=structuredClone(original)) {
  table.revision=1;table.promptId='1:p-0';table.decisionSequence=0;
  return {id:roomId,title:'Six friends on Mars',revision:1,status:'playing',isHost:true,joined:true,playerCount:table.players.length,joinedCount:table.players.length,
    settings:{prelude:true,corporateEra:true,soloTR:false,drafting:false},table};
}
const setup=room(),placement=room();
placement.table.game.phase='action';
placement.table.players[0].resources={megacredits:50,steel:10,titanium:5,plants:8,energy:3,heat:8};
placement.table.hand=[{name:'Mining Area',calculatedCost:17}];
const spaceId=a9=>original.game.spaces.find(s=>s.a9===a9).id;
placement.table.decision={type:'and',title:'Review project and space',options:[
  {type:'projectCard',title:'Pay for the project',cards:[{name:'Mining Area',calculatedCost:17}]},
  {type:'space',title:'Choose land',spaces:[spaceId('E5'),spaceId('A1')]},
]};
Object.assign(placement.table.game.spaces.find(s=>s.a9==='E5'),{bonus:[2,2],color:'red',spaceType:'land',highlight:undefined});
for(const a9 of ['D4','E4'])placement.table.game.spaces.find(s=>s.a9===a9).tileType=1;
const action=structuredClone(placement);
action.table.decision={type:'or',title:'Choose an action',options:[
  {type:'projectCard',title:'Play a project card',cards:[{name:'Mining Area',calculatedCost:17}]},
  {type:'option',title:'Pass for this generation'},
]};
const late=structuredClone(action);
late.title='A long table name for six friends exploring the surface of Mars';
late.table.hand=catalog.cards.filter(c=>c.type==='automated'||c.type==='active'||c.type==='event').slice(0,50).map(c=>({name:c.name,calculatedCost:c.cost??0}));
late.table.players.forEach((p,i)=>{p.name=`Player ${i+1} with a long public display name`;});
const waiting=structuredClone(placement);waiting.table.decision=null;
const solo=room(projectGame(await replayGame(fixture({count:1,soloTR:true}),[]),'p-0',0));
solo.settings.soloTR=true;solo.title='Solo final greenery';solo.table.game.phase='production';solo.table.game.generation=12;
solo.table.decision={type:'space',title:'Place final greenery',spaces:[spaceId('E5'),spaceId('A1')]};
const fixtures={catalog,rooms:{setup,placement,action,late,waiting,solo},spaceId:spaceId('E5')};
const runtime=new Miniflare({modules:true,scriptPath:process.env.MARS_BROWSER_WORKER??'dist/server/index.js',compatibilityDate:'2026-01-01',cf:false});
await runtime.dispatchFetch('http://fixture.local/');
const server=createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://127.0.0.1');
    if(req.method==='GET'&&url.pathname==='/__fixtures'){
      res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(fixtures));return;
    }
    if(req.method!=='GET'||!(url.pathname==='/'||url.pathname.startsWith('/assets/'))){res.writeHead(404);res.end();return;}
    const response=await runtime.dispatchFetch(`http://fixture.local${url.pathname}`);
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch(error){console.error(error);res.writeHead(500);res.end('Fixture server failed');}
});
server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({url:`http://127.0.0.1:${server.address().port}`})));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{server.close();await runtime.dispose();process.exit(0);});
