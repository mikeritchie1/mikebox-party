import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,act,legalActions,gameView,infectCity,botAction,COLORS,CITY,DATA} from '../games/pandemic.js';
import {createPartyServer} from '../server.js';
import {io} from 'socket.io-client';
const seats=n=>Array.from({length:n},(_,i)=>({id:`p${i}`,name:`Player ${i}`}));
function fixture(n=2){
  const g=createGame(seats(n));
  for(const city of Object.values(g.cubes))for(const color of COLORS)city[color]=0;
  g.supply=Object.fromEntries(COLORS.map(c=>[c,24]));g.actor=0;g.phase='actions';g.actionsLeft=4;
  g.players.forEach(p=>{p.role='researcher';p.hand=[];p.city='atlanta';});return g;
}
function move(g,type,fields={},id=g.players[g.actor].id){
  const option=legalActions(g,id).find(a=>a.type===type&&Object.entries(fields).every(([k,v])=>Array.isArray(v)?JSON.stringify([...a[k]].sort())===JSON.stringify([...v].sort()):a[k]===v));
  assert.ok(option,`No ${type} action: ${JSON.stringify(fields)}`);act(g,id,option);return option;
}
function cubes(g,city,color,n){g.supply[color]+=g.cubes[city][color]-n;g.cubes[city][color]=n;}
const blue=['atlanta','chicago','montreal','new-york','washington','london'];

test('Pandemic sets up 48 symmetric cities, all decks, 18 cubes, random roles, population order and balanced epidemic piles',()=>{
  assert.equal(DATA.cities.length,48);assert.equal(DATA.roles.length,7);assert.equal(DATA.events.length,5);
  assert.equal(DATA.cities.reduce((n,c)=>n+c.neighbors.length,0),186);
  for(const c of DATA.cities){assert.equal(new Set(c.neighbors).size,c.neighbors.length);for(const id of c.neighbors)assert.ok(CITY[id].neighbors.includes(c.id));}
  for(const n of [2,3,4])for(const difficulty of [3,4,6]){
    const g=createGame(seats(n),()=>0,{difficulty,openHands:false}),size={2:4,3:3,4:2}[n];
    assert.ok(g.players.every(p=>p.hand.length===size&&p.city==='atlanta'));assert.equal(new Set(g.players.map(p=>p.role)).size,n);
    assert.equal(g.playerDeck.length,53+difficulty-size*n);assert.equal(g.playerDeck.filter(id=>id.startsWith('epidemic-')).length,difficulty);
    assert.equal(g.infectionDiscard.length,9);assert.equal(g.infectionDeck.length,39);assert.equal(Object.values(g.cubes).reduce((n,c)=>n+Object.values(c).reduce((a,b)=>a+b,0),0),18);
    const highest=Math.max(...g.players.flatMap(p=>p.hand.map(c=>CITY[c]?.population||0)));
    assert.ok(g.players[g.actor].hand.some(c=>CITY[c]?.population===highest));assert.equal(g.outbreaks,0);
    assert.deepEqual(g.stations,['atlanta']);
  }
  assert.throws(()=>createGame(seats(5)));assert.throws(()=>createGame(seats(2),()=>0,{difficulty:7}));
});

test('movement spends one action and the right card, and illegal moves are atomic',()=>{
  const g=fixture();g.players[0].hand=['tokyo','chicago'];
  const before=JSON.stringify(g);assert.throws(()=>act(g,'p1',{type:'drive',pawnId:'p1',city:'chicago'}));assert.throws(()=>act(g,'p0',{type:'drive',pawnId:'p0',city:'tokyo'}));assert.equal(JSON.stringify(g),before);
  move(g,'drive',{city:'chicago'});assert.equal(g.players[0].city,'chicago');assert.equal(g.actionsLeft,3);
  move(g,'direct-flight',{city:'tokyo'});assert.equal(g.actionsLeft,2);assert.ok(g.playerDiscard.includes('tokyo'));
  g.players[0].hand.push('tokyo');move(g,'charter-flight',{city:'paris'});assert.ok(!g.players[0].hand.includes('tokyo'));
  g.stations.push('paris');move(g,'shuttle-flight',{city:'atlanta'});assert.equal(g.phase,'draw');assert.equal(g.actionsLeft,0);
});

test('operations expert builds freely, relocates the sixth station and flies once per own turn',()=>{
  const g=fixture();g.players[0].role='operations-expert';g.players[0].city='chicago';g.players[0].hand=['tokyo','paris'];
  move(g,'build');assert.ok(g.stations.includes('chicago'));assert.equal(g.players[0].hand.length,2);
  move(g,'operations-flight',{cardId:'tokyo',city:'atlanta'});assert.ok(g.operationsUsed);assert.ok(!legalActions(g,'p0').some(a=>a.type==='operations-flight'));
  g.stations=['atlanta','chicago','london','paris','essen','milan'];g.players[0].city='tokyo';
  move(g,'build',{replaceStationId:'essen'});assert.equal(g.stations.length,6);assert.ok(!g.stations.includes('essen'));assert.ok(g.stations.includes('tokyo'));
});

test('normal treatment, Medic treatment, cure eradication, quarantine and cured-Medic protection conserve cubes',()=>{
  const g=fixture();cubes(g,'atlanta','blue',3);move(g,'treat',{color:'blue'});assert.equal(g.cubes.atlanta.blue,2);
  g.players[0].role='medic';move(g,'treat',{color:'blue'});assert.equal(g.cubes.atlanta.blue,0);
  g.cures.red=true;cubes(g,'chicago','red',2);move(g,'drive',{city:'chicago'});assert.equal(g.cubes.chicago.red,0);assert.equal(g.supply.red,24);
  infectCity(g,'tokyo','red');assert.equal(g.cubes.tokyo.red,0);
  g.cures.blue=true;cubes(g,'atlanta','blue',1);infectCity(g,'chicago','blue');assert.equal(g.cubes.chicago.blue,0);
  g.players[1].role='quarantine-specialist';g.players[1].city='paris';infectCity(g,'essen','yellow',3);assert.equal(g.cubes.essen.yellow,0);
  infectCity(g,'madrid','black',3,{setup:true});assert.equal(g.cubes.madrid.black,3);
  infectCity(g,'madrid','black');assert.equal(g.outbreaks,0);
  for(const color of COLORS)assert.equal(g.supply[color]+Object.values(g.cubes).reduce((n,c)=>n+c[color],0),24);
});

test('scientists need four cards, other roles need five, cures need stations and the fourth cure wins immediately',()=>{
  const g=fixture();g.players[0].role='scientist';g.players[0].hand=blue.slice(0,4);
  assert.equal(legalActions(g,'p0').filter(a=>a.type==='cure').length,1);
  g.players[0].city='tokyo';assert.ok(!legalActions(g,'p0').some(a=>a.type==='cure'));g.players[0].city='atlanta';
  g.players[0].role='medic';assert.ok(!legalActions(g,'p0').some(a=>a.type==='cure'));g.players[0].hand.push('washington');
  g.cures.red=g.cures.yellow=g.cures.black=true;move(g,'cure',{color:'blue'});
  assert.equal(g.finished,true);assert.equal(g.won,true);assert.equal(g.players[0].hand.length,0);assert.equal(g.phase,'finished');
});

test('sharing needs agreement, Researcher can give any city card, and forced hand limits interrupt and resume the turn',()=>{
  const g=fixture();g.players[0].hand=['tokyo'];g.players[1].hand=blue.concat('madrid');
  move(g,'share-give',{playerId:'p1',cardId:'tokyo'});assert.equal(g.actionsLeft,4);assert.equal(g.players[1].hand.length,7);
  assert.throws(()=>act(g,'p0',{type:'accept'}));move(g,'accept',{},'p1');assert.equal(g.players[1].hand.length,8);assert.equal(g.actionsLeft,3);assert.equal(g.phase,'discard');
  assert.ok(!legalActions(g,'p0').some(a=>a.type==='drive'));move(g,'discard',{cardId:'tokyo'},'p1');assert.equal(g.phase,'actions');assert.equal(g.actionsLeft,3);
  g.players[0].role='medic';g.players[0].hand=['tokyo','atlanta'];assert.ok(!legalActions(g,'p0').some(a=>a.type==='share-give'&&a.cardId==='tokyo'));
  move(g,'share-give',{cardId:'atlanta'});move(g,'decline',{},'p1');assert.equal(g.actionsLeft,3);assert.ok(g.players[0].hand.includes('atlanta'));
});

test('private Researcher requests expose no hand until the owner chooses an eligible city card',()=>{
  const g=fixture();g.options.openHands=false;g.players[1].hand=['tokyo','forecast'];
  const view=gameView(g,'p0');assert.equal(view.players[1].hand,undefined);assert.equal(view.legal.some(a=>a.cardId==='tokyo'),false);
  move(g,'share-take',{playerId:'p1'});assert.equal(gameView(g,'p0').pendingConsent.card,null);
  assert.equal(gameView(g,'spectator').legal.length,0);assert.equal(gameView(g,'spectator').hand.length,0);
  assert.throws(()=>act(g,'p1',{type:'accept',cardId:'forecast'}));move(g,'accept',{cardId:'tokyo'},'p1');assert.ok(g.players[0].hand.includes('tokyo'));assert.equal(g.actionsLeft,3);
});

test('Dispatcher uses their own travel cards and obtains agreement; Airlift triggers Medic cleanup',()=>{
  const g=fixture();g.players[0].role='dispatcher';g.players[0].hand=['tokyo','airlift'];g.players[1].role='medic';g.players[1].hand=['madrid'];
  move(g,'direct-flight',{pawnId:'p1',city:'tokyo'});assert.equal(g.players[1].city,'atlanta');assert.ok(g.players[0].hand.includes('tokyo'));
  move(g,'accept',{},'p1');assert.equal(g.players[1].city,'tokyo');assert.deepEqual(g.players[1].hand,['madrid']);assert.ok(!g.players[0].hand.includes('tokyo'));
  g.cures.blue=true;cubes(g,'paris','blue',2);move(g,'event',{cardId:'airlift',pawnId:'p1',city:'paris'});move(g,'accept',{},'p1');
  assert.equal(g.players[1].city,'paris');assert.equal(g.cubes.paris.blue,0);assert.equal(g.actionsLeft,3);
  g.players[1].role='operations-expert';g.stations.push('paris');assert.ok(!legalActions(g,'p0').some(a=>a.type==='operations-flight'&&a.pawnId==='p1'));
});

test('outbreak chains visit a city once, spread mixed colors, and lose at outbreak eight or cube exhaustion',()=>{
  const g=fixture();for(const city of ['atlanta','chicago','washington'])cubes(g,city,'blue',3);
  infectCity(g,'atlanta','blue');assert.equal(g.outbreaks,3);assert.equal(g.cubes.atlanta.blue,3);assert.equal(g.cubes.miami.blue,2);assert.equal(g.cubes.montreal.blue,2);
  const final=fixture();cubes(final,'atlanta','red',3);final.outbreaks=7;infectCity(final,'atlanta','red');assert.equal(final.finished,true);assert.match(final.reason,/Eight outbreaks/);
  const empty=fixture();empty.supply.yellow=0;infectCity(empty,'miami');assert.equal(empty.finished,true);assert.match(empty.reason,/cube supply/);
});

test('epidemics fill and outbreak a city once, permit Resilient Population before intensifying, and never draw replacement cards',()=>{
  const g=fixture();g.players[0].hand=['resilient-population'];g.playerDeck=['epidemic-1','chicago','madrid','tokyo'];g.infectionDeck=['tokyo','paris','atlanta'];g.infectionDiscard=['chicago'];
  cubes(g,'atlanta','blue',2);move(g,'end-turn');move(g,'continue');assert.equal(g.phase,'epidemic-intensify');assert.equal(g.infectionRate,1);assert.equal(g.cubes.atlanta.blue,3);assert.equal(g.outbreaks,1);assert.equal(g.playerDeck.length,2);assert.ok(g.players[0].hand.includes('chicago'));
  move(g,'event',{cardId:'resilient-population',city:'atlanta'});assert.deepEqual(g.removedInfections,['atlanta']);
  move(g,'continue');assert.equal(g.phase,'infection');assert.ok(!g.infectionDeck.includes('atlanta'));assert.equal(g.infectionDeck[0],'chicago');assert.equal(g.infectionDiscard.length,0);
});

test('two epidemics have separate event windows and hand limits wait until epidemics finish',()=>{
  const g=fixture();g.playerDeck=['epidemic-1','epidemic-2','tokyo'];g.players[1].hand=['one-quiet-night'];
  move(g,'end-turn');move(g,'continue');assert.equal(g.epidemicsRemaining,1);assert.equal(g.phase,'epidemic-intensify');
  move(g,'event',{cardId:'one-quiet-night'},'p1');move(g,'continue');assert.equal(g.phase,'epidemic-next');move(g,'continue');assert.equal(g.infectionRate,2);move(g,'continue');assert.equal(g.phase,'infection');
  const cubesBefore=JSON.stringify(g.cubes);move(g,'continue');assert.equal(g.actor,1);assert.equal(JSON.stringify(g.cubes),cubesBefore);assert.equal(g.playerDeck.length,1);
  const limit=fixture();limit.players[0].hand=[...blue,'madrid'];limit.playerDeck=['epidemic-1','forecast','tokyo'];move(limit,'end-turn');move(limit,'continue');assert.equal(limit.players[0].hand.length,8);assert.equal(limit.phase,'epidemic-intensify');move(limit,'continue');assert.equal(limit.phase,'discard');
});

test('Forecast is private and validates a complete permutation; Planner stores outside the hand then removes played events',()=>{
  const g=fixture();g.players[0].role='contingency-planner';g.players[0].hand=['forecast'];
  const original=g.infectionDeck.slice(0,6);move(g,'event',{cardId:'forecast'});assert.equal(gameView(g,'p1').forecast.cards,undefined);assert.equal(gameView(g,'p0').forecast.cards.length,6);
  const before=JSON.stringify(g);assert.throws(()=>act(g,'p0',{type:'forecast-order',order:Array(6).fill(original[0])}));assert.equal(JSON.stringify(g),before);
  act(g,'p0',{type:'forecast-order',order:[...original].reverse()});assert.deepEqual(g.infectionDeck.slice(0,6),[...original].reverse());assert.equal(g.actionsLeft,4);
  move(g,'recover-event',{cardId:'forecast'});assert.equal(g.players[0].storedEvent,'forecast');assert.equal(g.players[0].hand.length,0);assert.equal(g.actionsLeft,3);
  move(g,'event',{cardId:'forecast'});assert.equal(g.players[0].storedEvent,null);assert.ok(g.removedPlayerCards.includes('forecast'));assert.ok(!g.playerDiscard.includes('forecast'));
});

test('Government Grant relocates a station without an action, and empty player decks lose before a partial draw',()=>{
  const g=fixture();g.players[1].hand=['government-grant'];g.stations=['atlanta','chicago','paris','london','essen','milan'];
  move(g,'event',{cardId:'government-grant',city:'tokyo',replaceStationId:'essen'},'p1');assert.equal(g.actionsLeft,4);assert.equal(g.stations.length,6);assert.ok(g.stations.includes('tokyo'));assert.ok(!g.stations.includes('essen'));
  g.playerDeck=['madrid'];move(g,'end-turn');move(g,'continue');assert.equal(g.finished,true);assert.equal(g.won,false);assert.equal(g.playerDeck.length,1);
});

test('complete bot games across player counts and difficulties conserve every card and cube',()=>{
  for(let n=2;n<=4;n++)for(const difficulty of [3,4,6])for(let run=0;run<3;run++){
    const g=createGame(seats(n),undefined,{difficulty,openHands:true});let actions=0;
    while(!g.finished&&actions++<1200){
      const id=g.forecast?.ownerId||g.pendingConsent?.ownerId||g.players.find(p=>p.hand.length>7&&g.phase==='discard')?.id||g.players[g.actor].id;
      const action=botAction(g,id);assert.ok(action);act(g,id,action);
      for(const color of COLORS){assert.equal(g.supply[color]+Object.values(g.cubes).reduce((n,c)=>n+c[color],0),24);assert.ok(Object.values(g.cubes).every(c=>c[color]>=0&&c[color]<=3));}
      const cards=[...g.playerDeck,...g.playerDiscard,...g.removedPlayerCards,...g.players.flatMap(p=>[...p.hand,...(p.storedEvent?[p.storedEvent]:[])])];
      assert.equal(cards.length,53+difficulty);assert.equal(new Set(cards).size,cards.length);
      const infection=[...g.infectionDeck,...g.infectionDiscard,...g.removedInfections];assert.equal(infection.length,48);assert.equal(new Set(infection).size,48);assert.ok(g.stations.length<=6);
    }
    assert.ok(g.finished,`Game did not finish after ${actions} actions`);
  }
});

test('Pandemic sockets use four seats, shared readiness/options, private views, spectator joins and preserved restart seats',async t=>{
  const server=createPartyServer({botDelay:60000});await new Promise(r=>server.http.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.http.address().port}`,clients=[];
  t.after(async()=>{clients.forEach(c=>c.disconnect());await server.close();});
  const connect=async()=>{const c=io(url,{transports:['websocket']});clients.push(c);c.on('state',s=>c.state=s);await new Promise(r=>c.once('connect',r));return c;};
  const ask=(c,event,data={})=>new Promise(r=>c.emit(event,data,r));const host=await connect(),guest=await connect();
  const created=await ask(host,'create-room',{name:'Host',game:'pandemic'}),code=created.code;await ask(guest,'join-room',{name:'Guest',code});
  assert.equal(host.state.maxPlayers,4);assert.equal(host.state.options.difficulty,3);assert.equal((await ask(guest,'set-options',{difficulty:6,openHands:false})).ok,false);
  await ask(host,'set-options',{difficulty:4,openHands:false});await ask(host,'add-bot');await ask(host,'add-bot');assert.equal((await ask(host,'add-bot')).ok,false);
  await ask(host,'set-ready',{ready:true});await ask(guest,'set-ready',{ready:true});assert.equal((await ask(host,'start-game')).ok,true);
  assert.equal(host.state.opening.phase,'waiting');
  assert.equal(host.state.game.setup,null);
  assert.deepEqual(host.state.game.legal,[]);
  assert.equal((await ask(host,'move',{type:'end-turn'})).ok,false);
  const deadline=Date.now()+4000;
  while(host.state.opening){
    assert.ok(Date.now()<deadline,'Pandemic setup did not start after introducing players');
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  assert.equal(host.state.game.setup.steps.filter(step=>step.kind==='infection-cubes').length,9);
  assert.deepEqual(host.state.game.legal,[]);
  assert.equal((await ask(host,'move',{type:'end-turn'})).ok,false);
  assert.equal(host.state.game.players.find(p=>p.id===guest.state.selfId).hand,undefined);assert.equal(host.state.game.playerDeck,undefined);
  const watcher=await connect();assert.equal((await ask(watcher,'join-room',{name:'TV',code})).spectator,true);assert.equal(watcher.state.game.hand.length,0);
  const room=server.rooms.get(code),ids=room.players.map(p=>p.id);room.game.finished=true;room.game.phase='finished';
  assert.equal((await ask(guest,'restart-game')).ok,false);assert.equal((await ask(host,'restart-game')).ok,true);assert.deepEqual(room.players.map(p=>p.id),ids);
  room.game.finished=true;room.game.phase='finished';await ask(host,'back-to-lobby');assert.equal(room.status,'lobby');assert.equal(room.players.length,4);assert.equal(room.spectators.length,1);
});
