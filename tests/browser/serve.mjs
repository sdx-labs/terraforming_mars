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
const cards=(title,names,min,max)=>({type:'card',title,min,max,cards:names.map(name=>({name}))});
const keyboardPrompts={
  option:{type:'option',title:'Accept the benefit',buttonLabel:'Take this benefit'},
  amount:{type:'amount',title:'Choose an amount',min:0,max:5},
  player:{type:'player',title:'Choose a player',players:['red','purple']},
  resource:{type:'resource',title:'Choose a resource',include:['steel','heat']},
  space:{type:'space',title:'Choose a space',spaces:[spaceId('E5'),spaceId('A1')]},
  card:{...cards('Choose a card',['Fish','Tardigrades','Birds'],1,1),cards:[{name:'Fish',isDisabled:true},{name:'Tardigrades'},{name:'Birds'}]},
  projectCard:{type:'projectCard',title:'Play a project',cards:[{name:'Artificial Lake',calculatedCost:15,isDisabled:true},{name:'Mining Area',calculatedCost:17}]},
  payment:{type:'payment',title:'Pay 11 M€',amount:11,paymentOptions:{steel:true}},
  resources:{type:'resources',title:'Gain three resources',count:3},
  productionToLose:{type:'productionToLose',title:'Lose two production',payProduction:{cost:2,units:{megacredits:-4,steel:1,titanium:0,plants:0,energy:1,heat:0}}},
  and:{type:'and',title:'Choose amount and player',options:[{type:'amount',title:'Choose an amount',min:0,max:5},{type:'player',title:'Choose a player',players:['red','purple']}]},
  or:{type:'or',title:'Choose one benefit',options:[{type:'option',title:'Take a card'},{type:'amount',title:'Take resources',min:0,max:5}]},
  initialCards:{type:'initialCards',title:'Choose starting cards',options:[cards('Corporation',['Mining Guild','PhoboLog'],1,1),cards('Preludes',['Donation','Business Empire'],2,2),cards('Buy projects',['Tardigrades','Birds'],0,2)]},
};
const keyboardRooms=Object.fromEntries(Object.entries(keyboardPrompts).map(([type,prompt])=>{
  const current=structuredClone(placement);current.title=`Keyboard ${type}`;current.table.decision=prompt;
  if(type==='initialCards')current.table.game.phase='research';
  return [`keyboard-${type}`,current];
}));
const drafting=structuredClone(action);
drafting.title='Six-seat research drafting';drafting.settings={prelude:false,corporateEra:false,drafting:true,soloTR:false};
drafting.table.game.phase='drafting';drafting.table.game.generation=3;
drafting.table.players.forEach((p,i)=>{p.name=`Browser Player ${i+1}`;});
drafting.table.decision=cards('Select a card to keep and pass the rest to Browser Player 5',['Nitrogen-Rich Asteroid','Fish','Ants','Comet'],1,1);
const draftingWaiting=structuredClone(drafting);draftingWaiting.table.decision=null;
const contrast=structuredClone(placement);
contrast.title='Map contrast fixtures';
for(const [index,color] of ['red','green','yellow','blue','black','purple'].entries())
  Object.assign(contrast.table.game.spaces.find(s=>s.a9===`B${index+1}`),{tileType:[0,2,4][index%3],color});
Object.assign(contrast.table.game.spaces.find(s=>s.a9==='A1'),{highlight:'noctis'});
Object.assign(contrast.table.game.spaces.find(s=>s.a9==='A2'),{spaceType:'ocean'});
contrast.table.decision.options[1].spaces.push(spaceId('A2'));
// Deliberately edited public-board fixtures; the real engine supplies all
// availability metadata. These are presentation states, not accepted play journals.
const specialGame=await replayGame(fixture({prelude:false,beginner:true}),[]),specialPlayer=specialGame.players[0];
const specialPool=[...specialGame.projectDeck.drawPile,...specialGame.players.flatMap(player=>player.cardsInHand)];
specialPlayer.cardsInHand=['Mining Area','Mining Rights','Industrial Center','Urbanized Area','Artificial Lake','Tardigrades'].map(name=>specialPool.find(card=>card.name===name));
specialPlayer.megaCredits=100;specialPlayer.production.energy=1;Reflect.set(specialGame,'temperature',0);
const specialView=()=>{specialPlayer.waitingFor=undefined;specialPlayer.setWaitingFor(specialPlayer.getActions());const view=room(structuredClone(projectGame(specialGame,specialPlayer.id,0)));view.settings.prelude=false;return view;};
for(const space of specialGame.board.spaces)if(space.spaceType==='land')space.tile={tileType:0};
const placementUnavailable=specialView();placementUnavailable.title='Special placement choices';
for(const space of specialGame.board.spaces)if(space.spaceType==='land')delete space.tile;
for(const [a9,owner] of [['B3',specialPlayer],['C2',specialGame.players[1]]]){
  const id=placementUnavailable.table.game.spaces.find(space=>space.a9===a9).id;
  const space=specialGame.board.getSpaceOrThrow(id);space.tile={tileType:2};space.player=owner;
}
const placementRestored=specialView();placementRestored.title=placementUnavailable.title;placementRestored.revision=2;placementRestored.table.revision=2;
specialPlayer.cardsInHand=['Noctis City','Urbanized Area','Phobos Space Haven','Ganymede Colony','Tardigrades'].map(name=>specialPool.find(card=>card.name===name));
specialPlayer.production.energy=0;
const fixedCitySpaces=specialPlayer.cardsInHand.filter(card=>card.behavior?.city?.space).map(card=>specialGame.board.getSpaceOrThrow(card.behavior.city.space));
for(const space of fixedCitySpaces)space.tile={tileType:2};
const cityUnavailable=specialView();cityUnavailable.title='City conditions';
specialPlayer.production.energy=1;for(const space of fixedCitySpaces)delete space.tile;
const cityRestored=specialView();cityRestored.title=cityUnavailable.title;cityRestored.revision=2;cityRestored.table.revision=2;
const fixtures={catalog,rooms:{setup,placement,action,late,waiting,solo,contrast,drafting,'placement-unavailable':placementUnavailable,'placement-restored':placementRestored,'city-unavailable':cityUnavailable,'city-restored':cityRestored,'drafting-waiting':draftingWaiting,...keyboardRooms},spaceId:spaceId('E5')};
const runtime=new Miniflare({modules:true,scriptPath:process.env.MARS_BROWSER_WORKER??'dist/server/index.js',compatibilityDate:'2026-01-01',cf:false});
await runtime.dispatchFetch('http://fixture.local/');
const server=createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://127.0.0.1');
    if(req.method==='GET'&&url.pathname==='/__fixtures'){
      res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(fixtures));return;
    }
    if(req.method==='GET'&&url.pathname==='/__axe.js'){
      res.writeHead(200,{'content-type':'text/javascript','cache-control':'no-store'});
      res.end(await readFile('node_modules/axe-core/axe.min.js'));return;
    }
    if(req.method!=='GET'||!(url.pathname==='/'||url.pathname.startsWith('/assets/'))){res.writeHead(404);res.end();return;}
    const response=await runtime.dispatchFetch(`http://fixture.local${url.pathname}`);
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch(error){console.error(error);res.writeHead(500);res.end('Fixture server failed');}
});
server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({url:`http://127.0.0.1:${server.address().port}`})));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{server.close();await runtime.dispose();process.exit(0);});
