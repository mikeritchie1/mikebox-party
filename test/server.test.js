import test from 'node:test';
import assert from 'node:assert/strict';
import { io as client } from 'socket.io-client';
import { createPartyServer } from '../server.js';

const ask = (socket, event, data = {}) => new Promise((resolve, reject) => {
  socket.timeout(3000).emit(event, data, (err, response) => err ? reject(err) : resolve(response));
});
async function setup(t,options={}) {
  const party = createPartyServer({ botDelay: 10,...options });
  await new Promise(resolve => party.http.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${party.http.address().port}`;
  const clients = [];
  t.after(async () => { for (const c of clients) c.disconnect(); await party.close(); });
  async function connect() {
    const c = client(url, { transports: ['websocket'], forceNew: true });
    clients.push(c); c.clients=clients;
    c.on('state', state => { c.state = state; });
    await new Promise((resolve, reject) => { c.once('connect', resolve); c.once('connect_error', reject); });
    return c;
  }
  return { party, url, connect };
}
async function start(socket) {
  for (const c of socket.clients.filter(c=>c.state?.code===socket.state?.code && c.state?.selfId)) await ask(c,'set-ready',{ready:true});
  const result=await ask(socket,'start-game');
  if(result.ok)while(socket.state?.opening)await new Promise(resolve=>setTimeout(resolve,10));
  return result;
}
const tick = () => new Promise(resolve => setTimeout(resolve, 30));

test('Dead Drop lets a spectator host lock a board and watch bots without seeing the key',async t=>{
  const {connect}=await setup(t,{timerScale:.01});
  const host=await connect(), guest=await connect();
  const {code}=await ask(host,'create-room',{game:'dead-drop',name:'Host',spectator:true});
  await ask(guest,'join-room',{code,name:'Watcher',spectator:true});
  for(let slot=0;slot<4;slot++) assert.ok((await ask(host,'add-bot',{slot})).ok);
  assert.ok((await start(host)).ok);
  const gameId=host.state.game.id;
  const begin={gameId,activity:0,type:'begin'};
  assert.equal((await ask(guest,'move',begin)).ok,false);
  assert.ok((await ask(host,'move',begin)).ok);
  assert.equal((await ask(host,'move',{gameId,activity:1,type:'clue',word:'undercover',count:1})).ok,false);
  const deadline=Date.now()+5000;
  while(!host.state.game.finished && Date.now()<deadline){
    for(const socket of [guest,host]){
      const g=socket.state.game;
      if(!g.finished) assert.ok(g.cards.every(c=>c.open||c.role===null));
    }
    await tick();
  }
  assert.ok(host.state.game.finished);
  assert.ok(host.state.game.cards.every(c=>c.role));
});

test('card games wait and deal before enabling moves or starting player clocks',async t=>{
 const {connect,party}=await setup(t,{timerScale:.1,botDelay:60000});
 for(const game of ['durak','shithead','love-letter']){
  const host=await connect(),guest=await connect();
  const {code}=await ask(host,'create-room',{game,name:'Host'});await ask(guest,'join-room',{code,name:'Guest'});
  await ask(host,'set-ready',{ready:true});await ask(guest,'set-ready',{ready:true});await ask(host,'start-game');
  const room=party.rooms.get(code);assert.equal(room.opening.phase,'waiting');assert.equal(room.turnEndsAt,null);
  assert.equal((await ask(host,'move',{type:'ready'})).ok,false);
  await new Promise((resolve,reject)=>{const deadline=setTimeout(()=>reject(new Error('Opening did not finish')),3000);const listener=state=>{if(!state.opening){clearTimeout(deadline);host.off('state',listener);resolve();}};host.on('state',listener);});
  assert.equal(room.opening,null);assert.ok(room.turnEndsAt>Date.now());
  await ask(host,'back-to-lobby');await ask(host,'leave-room');await ask(guest,'leave-room');
 }
});
test('player choices are shared, validated and held before play resumes',async t=>{
 const {connect,party}=await setup(t,{timerScale:.1,botDelay:60000}),host=await connect(),guest=await connect(),other=await connect();
 const {code}=await ask(host,'create-room',{game:'durak',name:'Host'});await ask(guest,'join-room',{code,name:'Guest'});await ask(other,'join-room',{code,name:'Other'});await start(host);
 const room=party.rooms.get(code),g=room.game,card=(rank,suit)=>({id:`${suit}-${rank}`,rank,suit});
 g.players[0].hand=[card(8,'clubs'),card(9,'clubs')];g.players[1].hand=[{id:'joker-black',rank:15,suit:'jokers'}];g.players[2].hand=[card(10,'clubs'),card(11,'clubs')];
 Object.assign(g,{actor:1,defender:1,attacker:0,phase:'defend',table:[{attack:card(6,'clubs'),defense:null}],attackers:[0,2],taking:false,limit:2});g.activity++;
 await ask(host,'update-profile',{name:'Host',avatar:'fox'});
 const target=room.players[2].id;
 assert.equal((await ask(host,'player-choice-open',{ids:[target]})).ok,false);
 const opened=new Promise(resolve=>host.once('player-choice',resolve));
 assert.equal((await ask(guest,'player-choice-open',{ids:[target]})).ok,true);assert.deepEqual((await opened).ids,[target]);
 assert.equal((await ask(guest,'player-choice-select',{id:room.players[0].id})).ok,false);
 const selected=new Promise(resolve=>host.once('player-choice',resolve));
 assert.equal((await ask(guest,'player-choice-select',{id:target})).ok,true);assert.equal((await selected).selectedId,target);
 assert.equal((await ask(guest,'move',{type:'transfer',cardId:'joker-black',targetId:target})).ok,false);
 await new Promise(resolve=>setTimeout(resolve,1320));assert.equal(room.playerChoice,null);assert.equal(room.choiceHold,true);
 await new Promise(resolve=>setTimeout(resolve,400));assert.equal(room.choiceHold,false);
 assert.equal((await ask(guest,'move',{type:'transfer',cardId:'joker-black',targetId:target})).ok,true);
});

test('only the host can pause, preserving the turn clock and blocking moves until resume',async t=>{
 const {connect,party}=await setup(t,{timerScale:.04,botDelay:60000}),host=await connect(),guest=await connect();
 const {code}=await ask(host,'create-room',{game:'durak',name:'Host'});await ask(guest,'join-room',{code,name:'Guest'});await start(host);
 const room=party.rooms.get(code);
 assert.equal((await ask(guest,'pause-game')).ok,false);
 assert.equal((await ask(host,'pause-game')).ok,true);
 const remaining=room.resumeClock.remaining,activity=room.game.activity;
 assert.equal(host.state.game.timer.paused,true);assert.equal(host.state.game.timer.remaining,remaining);
 await new Promise(r=>setTimeout(r,700));
 assert.equal(room.game.activity,activity);assert.equal(room.paused,true);
 assert.equal((await ask(guest,'move',{type:'pass'})).ok,false);
 assert.equal((await ask(guest,'resume-game')).ok,false);
 assert.equal((await ask(host,'resume-game')).ok,true);
 assert.equal(room.paused,false);assert.ok(room.turnEndsAt-Date.now()<=remaining&&room.turnEndsAt-Date.now()>remaining-100);
 assert.equal((await ask(host,'pause-game')).ok,true);
 assert.equal((await ask(host,'back-to-lobby')).ok,true);assert.equal(room.status,'lobby');assert.equal(room.paused,false);
});

test('lobby seats keep their positions through moves, joins, bots and reconnects', async t => {
  const { connect, party } = await setup(t);
  const host = await connect(), guest = await connect(), newcomer = await connect();
  const { code } = await ask(host, 'create-room', { name: 'Host' });
  const { token } = await ask(guest, 'join-room', { code, name: 'Guest' });
  const seats = () => party.rooms.get(code).players.map(p => [p.name, p.slot]);
  assert.deepEqual(seats(), [['Host', 0], ['Guest', 1]]);

  assert.equal((await ask(guest, 'move-slot', { slot: 0 })).ok, false);
  assert.equal((await ask(guest, 'add-bot', { slot: 7 })).ok, false);
  await ask(guest, 'set-ready', { ready: true });
  assert.equal((await ask(guest, 'move-slot', { slot: 7 })).ok, true);
  assert.equal(guest.state.players.find(p => p.id === guest.state.selfId).ready, true);
  assert.equal((await ask(host, 'move-slot', { slot: 4 })).ok, true);
  assert.equal((await ask(host, 'add-bot', { slot: 5 })).ok, true);
  assert.equal((await ask(host, 'add-bot', { slot: 5 })).ok, false);
  assert.equal((await ask(host, 'add-bot', { slot: 8 })).ok, false);
  await ask(newcomer, 'join-room', { code, name: 'Newcomer' });
  assert.deepEqual(seats(), [['Newcomer', 0], ['Host', 4], ['Chip', 5], ['Guest', 7]]);

  const replacement = await connect();
  await ask(replacement, 'join-room', { code, token });
  assert.equal(replacement.state.players.find(p => p.id === replacement.state.selfId).slot, 7);
  await ask(newcomer, 'set-spectating', { spectator: true });
  assert.equal((await ask(newcomer, 'move-slot', { slot: 2 })).ok, true);
  assert.deepEqual(seats(), [['Newcomer', 2], ['Host', 4], ['Chip', 5], ['Guest', 7]]);
  assert.equal((await start(host)).ok, true);
  assert.equal((await ask(replacement, 'move-slot', { slot: 0 })).ok, false);
  assert.deepEqual(party.rooms.get(code).game.players.map(p => p.name), seats().map(([name]) => name));
});

test('server clocks expire openings and defenses, reset on cards, and keep the same deadline on Pass',async t=>{
  const {connect,party}=await setup(t,{timerScale:.04});const host=await connect(),defender=await connect(),right=await connect();
  const {code}=await ask(host,'create-room',{name:'Host'});await ask(defender,'join-room',{code,name:'Defender'});await ask(right,'join-room',{code,name:'Right'});await start(host);
  const room=party.rooms.get(code),g=room.game;
  const until=async predicate=>{const end=Date.now()+3000;while(!predicate()){assert.ok(Date.now()<end,'clock event did not arrive');await new Promise(r=>setTimeout(r,10));}};
  const original=g.attacker;assert.equal(host.state.game.timer.duration,1200);
  await until(()=>g.round===2);assert.equal(g.attacker,(original+1)%3);
  const c=(rank,suit='clubs')=>({id:`${suit}-${rank}`,rank,suit});
  async function reset(){
    g.players[0].hand=[c(6),c(6,'diamonds'),c(10)];g.players[1].hand=[c(7),c(7,'spades'),c(7,'diamonds')];g.players[2].hand=[c(6,'spades'),c(12)];
    Object.assign(g,{attacker:0,refillAttacker:0,defender:1,actor:0,phase:'attack',table:[],passed:[],attackers:[0,2],limit:3,deck:[],discard:[],taking:false});g.activity++;
    await ask(host,'update-profile',{name:'Host',avatar:'fox'});
  }
  await reset();await ask(host,'move',{type:'attack',cardId:'clubs-6'});
  assert.equal(host.state.game.timer.duration,1200);const first=room.turnEndsAt;
  await tick();await ask(host,'update-profile',{name:'Host',avatar:'fox'});assert.equal(room.turnEndsAt,first);
  assert.equal((await ask(host,'move',{type:'pass'})).ok,false);
  await tick();await ask(right,'move',{type:'attack',cardId:'spades-6'});assert.ok(room.turnEndsAt>first);
  const second=room.turnEndsAt;await tick();await ask(defender,'move',{type:'defend',cardId:'clubs-7'});assert.ok(room.turnEndsAt>second);
  await ask(defender,'move',{type:'defend',cardId:'spades-7'});assert.equal(host.state.game.timer.duration,1200);
  const addingDeadline=room.turnEndsAt;await ask(host,'move',{type:'pass'});assert.equal(room.turnEndsAt,addingDeadline);
  await until(()=>right.state.game.passedIds.length===1);assert.deepEqual(right.state.game.passedIds,[room.players[0].id]);
  const round=g.round;await ask(right,'move',{type:'pass'});
  assert.equal(g.round,round);assert.equal(g.discard.length,0);
  assert.equal(right.state.game.resolvingPass,true);
  assert.deepEqual(right.state.game.passedIds,[room.players[0].id,room.players[2].id]);
  assert.equal(right.state.game.timer.duration,40);
  assert.deepEqual(right.state.game.legal,[]);
  await until(()=>g.round===round+1);assert.equal(g.discard.length,4);
  await reset();await ask(host,'move',{type:'attack',cardId:'clubs-6'});const beforeTimeout=g.round;
  await until(()=>g.round>beforeTimeout);
  assert.equal(g.players[1].hand.length,4);assert.equal(g.attacker,2);assert.equal(g.discard.length,0);
  await until(()=>defender.state.game.pickup&&host.state.game.pickup);
  assert.deepEqual(defender.state.game.pickup.cards.map(card=>card.id),['clubs-6']);
  assert.equal(host.state.game.pickup.count,1);
  assert.equal(host.state.game.pickup.cards,undefined);
});

test('simultaneous socket attacks share the defender capacity and bots can attack a waiting human',async t=>{
  const {connect,party}=await setup(t);const left=await connect(),defender=await connect(),right=await connect();
  const {code}=await ask(left,'create-room',{name:'Left'});await ask(defender,'join-room',{code,name:'Defender'});await ask(right,'join-room',{code,name:'Right'});await start(left);
  const room=party.rooms.get(code),g=room.game,c=(rank,suit='clubs')=>({id:`${suit}-${rank}`,rank,suit});
  g.players[0].hand=[c(6),c(6,'diamonds')];g.players[1].hand=[c(7,'hearts'),c(8,'hearts')];g.players[2].hand=[c(6,'spades'),c(10)];
  Object.assign(g,{attacker:0,refillAttacker:0,defender:1,actor:0,phase:'attack',table:[],passed:[],attackers:[0,2],limit:2,trump:'hearts'});
  assert.equal((await ask(left,'move',{type:'attack',cardId:'clubs-6'})).ok,true);
  const results=await Promise.all([ask(left,'move',{type:'attack',cardId:'diamonds-6'}),ask(right,'move',{type:'attack',cardId:'spades-6'})]);
  assert.equal(results.filter(r=>r.ok).length,1);assert.equal(g.table.length,2);
  assert.equal((await ask(defender,'move',{type:'defend',cardId:'hearts-7',target:1})).ok,true);
  assert.equal((await ask(defender,'move',{type:'defend',cardId:'hearts-8',target:0})).ok,true);
  assert.equal(g.discard.length,4);
  g.players[0].hand=[c(6),c(10)];g.players[1].hand=[c(7),c(8),c(9)];g.players[2].hand=[c(6,'spades'),c(11)];
  room.players[2].bot=true;
  Object.assign(g,{attacker:0,refillAttacker:0,defender:1,actor:0,phase:'attack',table:[],passed:[],attackers:[0,2],limit:3});
  await ask(left,'move',{type:'attack',cardId:'clubs-6'});await tick();
  assert.equal(g.table.length,2);assert.equal(g.table[1].attack.id,'spades-6');assert.equal(g.actor,1);
});

test('a bot defends consecutive cards quickly and pauses before taking', async t => {
  const delay = 800;
  const { connect, party } = await setup(t, { botDelay: delay });
  const host = await connect(), defender = await connect();
  const { code } = await ask(host, 'create-room', { name: 'Host' });
  await ask(defender, 'join-room', { code, name: 'Defender' });
  await start(host);
  const room = party.rooms.get(code), game = room.game;
  const card = (suit, rank) => ({ id: `${suit}-${rank}`, suit, rank });
  room.players[1].bot = true;
  game.players[0].hand = [card('clubs', 10)];
  game.players[1].hand = [card('clubs', 7), card('diamonds', 7), card('hearts', 8)];
  Object.assign(game, {
    attacker: 0, refillAttacker: 0, defender: 1, actor: 1, attackers: [0],
    phase: 'defend', trump: 'spades', limit: 4, passed: [],
    table: ['clubs', 'diamonds', 'spades'].map(suit => ({ attack: card(suit, 6), defense: null })),
  });
  game.activity++;
  const times = [];
  const finished = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Bot did not finish defending')), 5000);
    host.on('state', ({ game }) => {
      const covered = game.table.filter(pair => pair.defense).length;
      if (covered > times.length) times.push(performance.now());
      if (game.taking) {
        clearTimeout(timer);
        resolve(performance.now());
      }
    });
  });
  const started = performance.now();
  await ask(host, 'update-profile', { name: 'Host', avatar: 'fox' });
  const took = await finished;
  assert.equal(times.length, 2);
  assert.ok(times[0] - started >= delay - 20);
  assert.ok(times[1] - times[0] < delay - 100);
  assert.ok(took - times[1] >= delay - 20);
});

test('only hosts restart or return finished games to the lobby without moving any seats', async t => {
  const {connect,party}=await setup(t);const host=await connect();const guest=await connect();const watcher=await connect();
  const {code}=await ask(host,'create-room',{name:'Host'});
  await ask(guest,'join-room',{code,name:'Guest'});await ask(watcher,'join-room',{code,name:'Watcher',spectator:true});
  await start(host);const room=party.rooms.get(code);
  const seats=room.players.map(p=>p.id),spectators=room.spectators.map(p=>p.id),options={...room.options};
  const activeGame=room.game;assert.equal((await ask(host,'restart-game')).ok,true);assert.notEqual(room.game,activeGame);assert.equal(room.status,'playing');
  assert.equal((await ask(guest,'back-to-lobby')).ok,false);assert.equal((await ask(host,'back-to-lobby')).ok,true);
  assert.equal(room.status,'lobby');assert.equal(room.game,null);await start(host);
  room.game.finished=true;room.game.loser=seats[1];
  assert.equal((await ask(guest,'restart-game')).ok,false);assert.equal((await ask(watcher,'back-to-lobby')).ok,false);
  const old=room.game;assert.equal((await ask(host,'restart-game')).ok,true);assert.notEqual(room.game,old);
  assert.equal(room.game.finished,false);assert.equal(room.game.round,1);assert.deepEqual(room.options,options);
  assert.deepEqual(room.players.map(p=>p.id),seats);assert.deepEqual(room.spectators.map(p=>p.id),spectators);
  room.game.finished=true;
  assert.equal((await ask(host,'back-to-lobby')).ok,true);
  assert.equal(room.game,null);assert.equal(room.status,'lobby');assert.ok(room.players.every(p=>!p.ready));
  assert.deepEqual(room.players.map(p=>p.id),seats);assert.deepEqual(room.spectators.map(p=>p.id),spectators);
});

test('private rooms disappear from discovery but remain joinable by code', async t => {
  const {connect,url}=await setup(t);
  const host=await connect();const guest=await connect();const observer=await connect();
  let listing=[];observer.on('rooms',rooms=>{listing=rooms;});
  const {code}=await ask(host,'create-room',{name:'Host'});await tick();
  assert.ok(listing.some(r=>r.code===code));
  assert.equal((await ask(guest,'join-room',{code,name:'Guest'})).ok,true);
  assert.equal((await ask(guest,'set-visibility',{isPublic:false})).ok,false);
  assert.equal((await ask(host,'set-visibility',{isPublic:'private'})).ok,false);
  assert.equal((await ask(host,'set-visibility',{isPublic:false})).ok,true);await tick();
  assert.ok(!listing.some(r=>r.code===code));
  assert.ok(!(await (await fetch(`${url}/api/rooms`)).json()).some(r=>r.code===code));
  assert.equal(host.state.isPublic,false);assert.equal(guest.state.isPublic,false);
  assert.equal((await ask(observer,'join-room',{code,name:'By code'})).ok,true);
  assert.equal((await ask(host,'set-visibility',{isPublic:true})).ok,true);await tick();
  assert.ok(listing.some(r=>r.code===code));
  await start(host);
  assert.equal((await ask(host,'set-visibility',{isPublic:false})).ok,false);
});

test('multiplayer room sync, host permissions, capacity, and private spectator state', async t => {
  const { connect } = await setup(t);
  const host = await connect();
  const created = await ask(host, 'create-room', { name: 'Mike' });
  assert.equal(created.ok, true);
  assert.match(created.code, /^[A-Z]{4}$/);
  const guest = await connect();
  assert.equal((await ask(guest, 'join-room', { code: created.code.toLowerCase(), name: '<b>Alex</b>' })).ok, true);
  assert.equal((await ask(guest, 'start-game')).ok, false);
  assert.equal((await ask(guest, 'add-bot')).ok, false);
  for (let n = 0; n < 6; n++) assert.equal((await ask(host, 'add-bot')).ok, true);
  assert.equal((await ask(host, 'add-bot')).ok, false);
  const extra = await connect();
  assert.equal((await ask(extra, 'join-room', { code: created.code, name: 'Extra' })).ok, false);
  assert.equal((await ask(extra, 'watch-room', { code: created.code })).ok, true);
  assert.equal((await ask(extra, 'start-game')).ok, false);
  assert.equal((await start(host)).ok, true);
  await tick();
  assert.equal(host.state.players.length, 8);
  assert.equal(host.state.game.deckSize, 54);
  assert.equal(extra.state.game.hand.length, 0);
  assert.equal(extra.state.game.legal.length, 0);
  assert.ok(host.state.game.players.every(p => !('hand' in p)));
  assert.ok(host.state.players.every(p => !('token' in p) && !('socketId' in p)));
  assert.notDeepEqual(host.state.game.hand, guest.state.game.hand);
});
test('a refresh/reconnect restores the exact seat and cards with its private token', async t => {
  const { connect } = await setup(t);
  const host = await connect();
  const created = await ask(host, 'create-room', { name: 'Host' });
  const guest = await connect();
  const joined = await ask(guest, 'join-room', { code: created.code, name: 'Guest' });
  await start(host);
  await tick();
  const old = guest.state;
  guest.disconnect();
  await tick();
  const restored = await connect();
  assert.equal((await ask(restored, 'join-room', { code: created.code, token: joined.token })).ok, true);
  await tick();
  assert.equal(restored.state.selfId, old.selfId);
  assert.deepEqual(restored.state.game.hand, old.game.hand);
  assert.equal(restored.state.players.length, 2);
});
test('room isolation, invalid codes and moves, and replacing an offline player with a bot', async t => {
  const { connect } = await setup(t);
  const a = await connect();
  const b = await connect();
  assert.equal((await ask(a, 'join-room', { code: 'NOPE', name: 'A' })).ok, false);
  const first = await ask(a, 'create-room', { name: 'A' });
  const second = await ask(b, 'create-room', { name: 'B' });
  assert.notEqual(first.code, second.code);
  await ask(a, 'add-bot');
  await tick();
  assert.equal(b.state.players.length, 1);
  const c = await connect();
  await ask(c, 'join-room', { code: second.code, name: 'C' });
  await start(b);
  await tick();
  const before = b.state.game;
  assert.equal((await ask(b, 'move', { type: 'attack', cardId: 'clubs-999' })).ok, false);
  const id = c.state.selfId;
  c.disconnect();
  await tick();
  assert.equal((await ask(b, 'replace-bot', { id })).ok, true);
  await tick();
  assert.equal(b.state.players.find(p => p.id === id).bot, true);
  assert.equal(b.state.game.deckSize, before.deckSize);
});
test('HTTP serves the app, LAN discovery and locally generated QR invites', async t => {
  const { url } = await setup(t);
  const page = await fetch(url);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Mikebox Party/);
  const { version } = await (await fetch(`${url}/api/version`)).json();
  assert.ok(html.includes(`data-client-version="${version}"`));
  assert.ok(html.includes(`/app.js?v=${version}`));
  assert.equal(page.headers.get('cache-control'), 'no-store');
  const network = await (await fetch(`${url}/api/network`)).json();
  assert.ok(network.port > 0);
  const qr = await fetch(`${url}/api/qr?url=${encodeURIComponent(`${url}/?room=ABCD`)}`);
  assert.match(qr.headers.get('content-type'), /svg/);
  assert.match(await qr.text(), /<svg/);
});

test('player and spectator reactions use a fixed emoji list and stay inside the room', async t => {
  const { connect } = await setup(t);
  const host = await connect();
  const { code } = await ask(host, 'create-room', { name: 'Host' });
  const guest = await connect();
  await ask(guest, 'join-room', { code, name: 'Guest' });
  const watcher = await connect();
  await ask(watcher, 'watch-room', { code });
  const outsider = await connect();
  await ask(outsider, 'create-room', { name: 'Other room' });
  const received = [];
  watcher.on('reaction', data => received.push(data));
  const outside = [];
  outsider.on('reaction', data => outside.push(data));
  assert.equal((await ask(host, 'reaction', { emoji: 'laugh' })).ok, false);
  await start(host);
  assert.equal((await ask(watcher, 'reaction', { emoji: 'clap', spectator: false })).ok, true);
  assert.equal((await ask(guest, 'reaction', { emoji: '<script>' })).ok, false);
  assert.equal((await ask(guest, 'reaction', { emoji: 'laugh', playerId: 'spoofed' })).ok, true);
  assert.equal((await ask(guest, 'reaction', { emoji: 'smile' })).ok, false);
  await tick();
  assert.equal(received.length, 2);
  assert.equal(received[0].playerId, watcher.state.selfMemberId);
  assert.equal(received[0].spectator, true);
  assert.equal(received[1].playerId, guest.state.selfId);
  assert.equal(received[1].emoji, 'laugh');
  assert.equal(received[1].spectator, false);
  assert.ok(host.state.spectators.some(p=>p.id===watcher.state.selfMemberId));
  assert.ok(host.state.spectators.every(p=>!('token' in p)&&!('socketId' in p)));
  assert.equal(outside.length, 0);
});

test('player names are unique across joins and edits, and profiles sync during play', async t => {
  const { connect } = await setup(t);
  const host = await connect();
  const { code } = await ask(host, 'create-room', { name: 'Mike', avatar: 'cat' });
  const guest = await connect();
  const duplicate = await ask(guest, 'join-room', { code, name: '  MIKE  ' });
  assert.equal(duplicate.ok, false);
  assert.match(duplicate.error, /already using this name/);
  await ask(guest, 'join-room', { code, name: 'Pixel', avatar: 'alien' });
  await start(host);
  assert.equal((await ask(guest, 'update-profile', { name: 'mike', avatar: 'bear' })).ok, false);
  assert.equal((await ask(guest, 'update-profile', { name: 'Pixel', avatar: 'robot' })).ok, false);
  assert.equal((await ask(guest, 'update-profile', { name: 'Nova', avatar: 'bear' })).ok, true);
  await tick();
  assert.equal(host.state.players.find(p => p.id === guest.state.selfId).name, 'Nova');
  assert.equal(host.state.players.find(p => p.id === guest.state.selfId).avatar, 'bear');
  assert.equal(host.state.game.players.find(p => p.id === guest.state.selfId).name, 'Nova');
});


test('readiness is enforced and spectator role changes preserve host and reconnect identity',async t=>{
  const {connect}=await setup(t);const host=await connect();const guest=await connect();
  const created=await ask(host,'create-room',{name:'Host'});
  const joined=await ask(guest,'join-room',{code:created.code,name:'Guest'});
  assert.equal((await ask(host,'start-game')).ok,false);
  await ask(host,'set-ready',{ready:true});
  assert.equal((await ask(host,'start-game')).ok,false);
  await ask(guest,'set-ready',{ready:true});await tick();assert.equal(host.state.canStart,true);
  await ask(guest,'set-ready',{ready:false});await tick();assert.equal(host.state.canStart,false);
  await ask(host,'set-spectating',{spectator:true});await tick();
  assert.equal(host.state.isHost,true);assert.equal(host.state.selfId,null);assert.equal(host.state.players.length,1);
  assert.equal((await ask(host,'set-ready',{ready:true})).ok,false);
  await ask(host,'add-bot');await ask(guest,'set-ready',{ready:true});
  assert.equal((await ask(host,'start-game')).ok,true);await tick();
  assert.equal(host.state.game.hand.length,0);assert.equal(host.state.game.players.length,2);
  assert.equal((await ask(guest,'set-spectating',{spectator:true})).ok,false);
  host.disconnect();await tick();const recovered=await connect();
  assert.equal((await ask(recovered,'join-room',{code:created.code,token:created.token})).ok,true);await tick();
  assert.equal(recovered.state.isHost,true);assert.equal(recovered.state.selfId,null);
});

test('spectators can regain a seat in the lobby, but cannot exceed eight seats',async t=>{
  const {connect}=await setup(t);const host=await connect();
  await ask(host,'create-room',{name:'Host'});await ask(host,'set-spectating',{spectator:true});
  for(let n=0;n<8;n++) await ask(host,'add-bot');
  assert.equal((await ask(host,'set-spectating',{spectator:false})).ok,false);
  await tick();await ask(host,'remove-player',{id:host.state.players[0].id});
  assert.equal((await ask(host,'set-spectating',{spectator:false})).ok,true);await tick();
  assert.equal(host.state.players.length,8);assert.ok(host.state.selfId);assert.equal(host.state.isHost,true);
  assert.equal(host.state.players.find(p=>p.id===host.state.selfId).ready,false);
});

test('room discovery publishes only public metadata and tracks active rooms',async t=>{
  const {connect,url}=await setup(t);const browser=await connect();const host=await connect();
  const listing=[];browser.on('rooms',rooms=>listing.push(rooms));
  const created=await ask(host,'create-room',{name:'Public Host'});await tick();
  const rooms=await (await fetch(`${url}/api/rooms`)).json();
  assert.equal(rooms.length,1);assert.equal(rooms[0].code,created.code);
  assert.deepEqual(Object.keys(rooms[0]).sort(),['code','game','host','maxPlayers','players','roster','status']);
  assert.equal(rooms[0].roster[0].name,'Public Host');assert.ok(!('hand' in rooms[0].roster[0]) && !('token' in rooms[0].roster[0]));
  assert.equal(rooms[0].host,'Public Host');assert.equal(rooms[0].status,'lobby');
  await ask(host,'add-bot');await ask(host,'set-ready',{ready:true});await ask(host,'start-game');await tick();
  assert.equal(listing.at(-1)[0].status,'playing');
  host.disconnect();await tick();
  assert.equal((await (await fetch(`${url}/api/rooms`)).json()).length,0);
});

test('custom avatar payloads are bounded and only JPEG data URLs are accepted',async t=>{
  const {connect}=await setup(t);const host=await connect();
  const image='data:image/jpeg;base64,'+Buffer.from([255,216,255,...Array(30).fill(0)]).toString('base64');
  const created=await ask(host,'create-room',{name:'Photo',avatar:'custom',avatarImage:image});
  assert.equal(created.ok,true);assert.equal(host.state.players[0].avatarImage,image);
  assert.equal((await ask(host,'update-profile',{name:'Photo',avatar:'custom',avatarImage:'https://example.com/photo.jpg'})).ok,false);
  assert.equal((await ask(host,'update-profile',{name:'Photo',avatar:'custom',avatarImage:'data:image/svg+xml;base64,AAAA'})).ok,false);
  assert.equal((await ask(host,'update-profile',{name:'Photo',avatar:'custom',avatarImage:'data:image/jpeg;base64,'+'A'.repeat(40000)})).ok,false);
  assert.equal((await ask(host,'update-profile',{name:'Photo',avatar:'cat'})).ok,true);
  await tick();assert.equal(host.state.players[0].avatarImage,null);
});

test('only hosts change game options and insufficient deals cannot start',async t=>{
  const {connect}=await setup(t);const host=await connect();const guest=await connect();
  const {code}=await ask(host,'create-room',{name:'Host'});await ask(guest,'join-room',{code,name:'Guest'});
  assert.equal(host.state.options.jokers,true);assert.equal(host.state.options.attackMode,'neighbors');
  const options={jokers:true,attackMode:'everyone',startingHand:20};
  assert.equal((await ask(guest,'set-options',options)).ok,false);
  assert.equal((await ask(host,'set-options',options)).ok,true);
  await ask(host,'set-ready',{ready:true});await ask(guest,'set-ready',{ready:true});await tick();
  assert.equal(host.state.canStart,false);assert.equal(host.state.deckSize,38);
  assert.match((await ask(host,'start-game')).error,/Not enough cards/);
  await ask(host,'set-options',{jokers:false,attackMode:'everyone',startingHand:18});
  await ask(host,'set-ready',{ready:true});await ask(guest,'set-ready',{ready:true});
  assert.equal((await ask(host,'start-game')).ok,true);await tick();
  assert.equal(host.state.game.deckSize,36);assert.equal(host.state.game.hand.length,18);assert.equal(guest.state.game.hand.length,18);
  assert.equal((await ask(host,'set-options',options)).ok,false);
});

test('host can return an active game to lobby and an explicitly departing host hands over to a connected member',async t=>{
 const {connect,party}=await setup(t,{botDelay:60000}),host=await connect(),a=await connect(),b=await connect();
 const {code}=await ask(host,'create-room',{name:'Host'});await ask(a,'join-room',{code,name:'Alice'});await ask(b,'join-room',{code,name:'Bob'});await start(host);
 const room=party.rooms.get(code);assert.equal((await ask(a,'back-to-lobby')).ok,false);
 assert.equal((await ask(host,'back-to-lobby')).ok,true);assert.equal(room.status,'lobby');assert.equal(room.game,null);assert.equal(room.turnEndsAt,null);
 await start(host);await ask(host,'leave-room');assert.ok([a.state.selfId,b.state.selfId].includes(room.hostId));assert.notEqual(room.hostId,host.state.selfId);
 const next=room.hostId===a.state.selfId?a:b;assert.equal((await ask(next,'back-to-lobby')).ok,true);
});
test('Shithead planning keeps one deadline through swaps and readiness and automatically starts play',async t=>{
 const {connect,party}=await setup(t,{timerScale:.01,botDelay:60000}),host=await connect(),guest=await connect();
 const {code}=await ask(host,'create-room',{game:'shithead',name:'Host'});await ask(guest,'join-room',{code,name:'Guest'});await start(host);
 const room=party.rooms.get(code),g=room.game,p=g.players[0],deadline=room.turnEndsAt;
 assert.equal(g.phase,'planning');assert.equal(room.turnDuration,450);
 assert.equal((await ask(host,'move',{type:'swap',handId:p.hand[0].id,faceUpId:p.faceUp[0].id})).ok,true);assert.equal(room.turnEndsAt,deadline);
 assert.equal((await ask(host,'move',{type:'ready'})).ok,true);assert.equal(room.turnEndsAt,deadline);
 assert.equal((await ask(host,'move',{type:'unready'})).ok,true);assert.equal(p.ready,false);assert.equal(room.turnEndsAt,deadline);
 assert.equal((await ask(host,'move',{type:'swap',handId:p.hand[0].id,faceUpId:p.faceUp[0].id})).ok,true);
 assert.equal((await ask(host,'move',{type:'ready'})).ok,true);assert.equal(room.turnEndsAt,deadline);
 const timeUp=new Promise(resolve=>host.once('time-up',resolve));
 await timeUp;assert.equal(g.phase,'planning');
 await new Promise(r=>setTimeout(r,1100));assert.equal(g.phase,'play');assert.ok(g.players.every(p=>p.ready));
});

test('selected card moves are played at timeout and stale selections are ignored',async t=>{
 const {connect,party}=await setup(t,{timerScale:.01,botDelay:60000});
 for(const gameId of ['durak','shithead','love-letter']){
  const host=await connect(),guest=await connect();
  const {code}=await ask(host,'create-room',{game:gameId,name:'Host'});await ask(guest,'join-room',{code,name:'Guest'});await start(host);
  const room=party.rooms.get(code),g=room.game;
  if(gameId==='shithead'){g.phase='play';g.actor=0;g.pile=[];g.players[0].hand=[{id:'clubs-8',rank:8,suit:'clubs'},{id:'hearts-8',rank:8,suit:'hearts'}];}
  if(gameId==='durak'){g.actor=0;g.attacker=0;g.defender=1;g.attackers=[0];g.limit=6;g.passed=[];g.taking=false;g.phase='attack';g.table=[];g.players[0].hand=[{id:'clubs-8',rank:8,suit:'clubs'},{id:'hearts-8',rank:8,suit:'hearts'}];}
  if(gameId==='love-letter'){g.presentation=null;g.pendingPlay=null;g.phase='play';g.actor=0;}
  g.activity++;await ask(host,'update-profile',{name:'Host',avatar:'fox'});
  const legal=engineSelection(host.state.game,gameId);
  assert.ok(legal.length);
  assert.equal((await ask(guest,'select-cards',{gameId:g.id,activity:g.activity,cardIds:legal})).ok,false);
  assert.equal((await ask(host,'select-cards',{gameId:g.id,activity:g.activity-1,cardIds:legal})).ok,false);
  assert.equal((await ask(host,'select-cards',{gameId:g.id,activity:g.activity,cardIds:legal})).ok,true);
  const before=g.activity,until=Date.now()+2500;while(g.activity===before&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,10));
  assert.notEqual(g.activity,before);
  if(gameId==='durak')assert.ok(legal.every(id=>g.table.some(pair=>pair.attack.id===id)));
  if(gameId==='shithead')assert.ok(legal.every(id=>g.pile.some(card=>card.id===id)));
  if(gameId==='love-letter')assert.equal(g.pendingPlay?.card.id,legal[0]);
  await ask(host,'leave-room');await ask(guest,'leave-room');
 }
});
function engineSelection(game,id){
 if(id==='durak')return ['clubs-8','hearts-8'];
 if(id==='shithead')return ['clubs-8','hearts-8'];
 const move=game.legal.find(action=>action.cardId);return move?[move.cardId]:[];
}

test('Shithead waits for the whole card flight before allowing the next move',async t=>{
 const {connect,party}=await setup(t,{botDelay:60000,timerScale:.3}),host=await connect(),guest=await connect();
 const {code}=await ask(host,'create-room',{game:'shithead',name:'Host'});await ask(guest,'join-room',{code,name:'Guest'});await start(host);
 const room=party.rooms.get(code),g=room.game,card=(rank,suit='clubs')=>({id:`${suit}-${rank}`,rank,suit});
 Object.assign(g,{phase:'play',actor:0,pile:[],acePair:null,finished:false});
 g.players[0].hand=[card(8),card(8,'hearts'),card(11)];g.players[1].hand=[card(9),card(12)];g.activity++;
 await ask(host,'update-profile',{name:'Host',avatar:'fox'});
 assert.equal((await ask(host,'move',{type:'play',cardIds:['clubs-8','hearts-8']})).ok,true);
 const ends=room.botFlightEndsAt;
 assert.deepEqual(guest.state.game.legal,[]);assert.equal(room.turnEndsAt,null);
 const early=await ask(guest,'move',{type:'play',cardIds:['clubs-9']});assert.equal(early.ok,false);assert.match(early.error,/land/i);
 assert.equal(g.pile.length,2);
 while(Date.now()<=ends||!guest.state.game.legal.length)await new Promise(resolve=>setTimeout(resolve,10));
 assert.ok(room.turnEndsAt>Date.now());
 assert.equal((await ask(guest,'move',{type:'play',cardIds:['clubs-9']})).ok,true);
 assert.equal(g.pile.length,3);
});

test('Shithead waits for burn and pickup animations before allowing another move',async t=>{
 const {connect,party}=await setup(t,{botDelay:60000,timerScale:.3}),host=await connect(),guest=await connect();
 const {code}=await ask(host,'create-room',{game:'shithead',name:'Host'});await ask(guest,'join-room',{code,name:'Guest'});await start(host);
 const room=party.rooms.get(code),g=room.game,card=(rank,suit='clubs')=>({id:`${suit}-${rank}`,rank,suit});
 g.options.turnSeconds=null;Object.assign(g,{phase:'play',actor:0,pile:[card(8)],acePair:null,finished:false});
 g.players[0].hand=[card(10),card(12),card(13)];g.players[1].hand=[card(6),card(9)];g.activity++;
 await ask(host,'update-profile',{name:'Host',avatar:'fox'});
 assert.equal((await ask(host,'move',{type:'play',cardIds:['clubs-10']})).ok,true);
 assert.equal(g.lastPlay.burned,true);const burnEnd=room.botFlightEndsAt;
 assert.ok(burnEnd-Date.now()>800);assert.equal((await ask(host,'move',{type:'play',cardIds:['clubs-12']})).ok,false);
 while(room.botFlightEndsAt&&Date.now()<burnEnd+500)await new Promise(resolve=>setTimeout(resolve,10));
 assert.equal((await ask(host,'move',{type:'play',cardIds:['clubs-12']})).ok,true);
 while(room.botFlightEndsAt)await new Promise(resolve=>setTimeout(resolve,10));
 assert.equal((await ask(guest,'move',{type:'take'})).ok,true);
 while(room.pendingTake)await new Promise(resolve=>setTimeout(resolve,10));
 assert.ok(room.botFlightEndsAt>Date.now());
 assert.equal((await ask(host,'move',{type:'play',cardIds:['clubs-13']})).ok,false);
 while(room.botFlightEndsAt)await new Promise(resolve=>setTimeout(resolve,10));
 assert.equal((await ask(host,'move',{type:'play',cardIds:['clubs-13']})).ok,true);
});

test('Shithead bots wait for the preceding card flight',async t=>{
 const {connect,party}=await setup(t,{botDelay:10,timerScale:.1}),host=await connect();
 const {code}=await ask(host,'create-room',{game:'shithead',name:'Host'});await ask(host,'add-bot',{slot:1});await start(host);
 const room=party.rooms.get(code),game=room.game;
 const card=(rank,suit='clubs')=>({id:`${suit}-${rank}`,rank,suit});
 game.phase='play';game.actor=0;game.pile=[];game.acePair=null;game.players[0].hand=[card(8),card(10)];game.players[1].hand=[card(9),card(11)];game.activity++;
 await ask(host,'update-profile',{name:'Host',avatar:'fox'});
 assert.equal((await ask(host,'move',{type:'play',cardIds:['clubs-8']})).ok,true);
 const sent=Date.now();await new Promise(resolve=>setTimeout(resolve,50));assert.equal(game.lastPlay.playerId,room.players[0].id);
 const deadline=sent+2500;while(game.lastPlay.playerId!==room.players[1].id&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));
 assert.equal(game.lastPlay.playerId,room.players[1].id);assert.ok(Date.now()-sent>=90);
});

test('taking in Shithead and Durak is announced before the move and pauses with the game',async t=>{
 const {connect,party}=await setup(t,{botDelay:60000,timerScale:.3});
 for(const gameId of ['shithead','durak']){
  const host=await connect();const {code}=await ask(host,'create-room',{game:gameId,name:'Host'});await ask(host,'add-bot',{slot:1});await start(host);
  const room=party.rooms.get(code),g=room.game,id=room.players[0].id,card={id:'clubs-8',rank:8,suit:'clubs'};
  if(gameId==='shithead'){Object.assign(g,{phase:'play',actor:0,pile:[card],acePair:null});g.players[0].hand=[{id:'clubs-6',rank:6,suit:'clubs'}];}
  else Object.assign(g,{phase:'defend',actor:0,attacker:1,defender:0,attackers:[1],taking:false,passed:[],table:[{attack:card,defense:null}]});
  g.activity++;await ask(host,'update-profile',{name:'Host',avatar:'fox'});
  assert.equal((await ask(host,'move',{type:'take'})).ok,true);
  assert.ok(room.pendingTake.endsAt-Date.now()>350);
  assert.equal(host.state.takingPlayerId,id);assert.equal(gameId==='shithead'?g.pile.length:g.taking,gameId==='shithead'?1:false);
  assert.equal((await ask(host,'move',{type:'take'})).ok,false);
  await ask(host,'pause-game');await new Promise(resolve=>setTimeout(resolve,350));
  assert.equal(gameId==='shithead'?g.pile.length:g.taking,gameId==='shithead'?1:false);
  await ask(host,'resume-game');const deadline=Date.now()+2000;
  while(room.pendingTake&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(room.pendingTake,null);assert.equal(gameId==='shithead'?g.pile.length:g.taking,gameId==='shithead'?0:true);
  await ask(host,'back-to-lobby');host.disconnect();
 }
});

test('bot target choices are shared before the target move resolves',async t=>{
 const {connect,party}=await setup(t,{botDelay:20,timerScale:.4}),host=await connect(),guest=await connect();
 const {code}=await ask(host,'create-room',{game:'shithead',name:'Host'});await ask(guest,'join-room',{code,name:'Guest'});await ask(host,'add-bot',{slot:2});await start(host);
 const room=party.rooms.get(code),g=room.game,events=[];host.on('player-choice',choice=>events.push(choice&&structuredClone(choice)));
 Object.assign(g,{phase:'ace-target',actor:2,acePair:null,pile:[],finished:false});g.activity++;
 await ask(host,'update-profile',{name:'Host',avatar:'fox'});
 const deadline=Date.now()+3000;while(!events.some(choice=>choice?.selectedId)&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));
 const opened=events.find(choice=>choice&&!choice.selectedId),selected=events.find(choice=>choice?.selectedId);
 assert.ok(opened);assert.equal(opened.actorId,room.players[2].id);assert.deepEqual(opened.ids,room.players.slice(0,2).map(p=>p.id));
 assert.ok(selected);assert.ok(opened.ids.includes(selected.selectedId));assert.equal(g.phase,'ace-target');
 while(room.choiceHold&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));
 assert.equal(room.playerChoice,null);assert.equal(g.players[g.actor].id,selected.selectedId);assert.equal(g.phase,'play');
});

test('bot joker and Love Letter target choices use the shared player picker',async t=>{
 const {connect,party}=await setup(t,{botDelay:20,timerScale:.2});
 for(const gameId of ['durak','love-letter']){
  const host=await connect(),guest=await connect();const {code}=await ask(host,'create-room',{game:gameId,name:'Host'});
  await ask(guest,'join-room',{code,name:'Guest'});await ask(host,'add-bot',{slot:2});await start(host);
  const room=party.rooms.get(code),g=room.game,bot=room.players[2].id,events=[];host.on('player-choice',choice=>events.push(choice&&structuredClone(choice)));
  if(gameId==='durak'){
   Object.assign(g,{actor:2,defender:2,attacker:0,attackers:[0,1],phase:'defend',table:[{attack:{id:'clubs-8',rank:8,suit:'clubs'},defense:null}],taking:false,passed:[],limit:6,resolvingPass:false});
   g.players[2].hand=[{id:'joker-red',rank:16,suit:'jokers'}];
  }else{
   Object.assign(g,{actor:2,phase:'play',finished:false,presentation:null,pendingPlay:null});
   g.players[2].hand=[{id:'bot-priest',value:2,name:'Priest'},{id:'bot-princess',value:8,name:'Princess'}];
  }
  g.activity++;await ask(host,'update-profile',{name:'Host',avatar:'fox'});
  const deadline=Date.now()+6000;while(!events.some(choice=>choice?.selectedId)&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));
  const opened=events.find(choice=>choice&&!choice.selectedId),selected=events.find(choice=>choice?.selectedId);
  assert.ok(opened,`${gameId} did not announce a choice`);assert.equal(opened.actorId,bot);assert.equal(opened.ids.length,2);
  assert.ok(selected,`${gameId} did not announce the selected player`);assert.ok(opened.ids.includes(selected.selectedId));
  while(room.choiceHold&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(room.playerChoice,null);
  await ask(host,'back-to-lobby');host.disconnect();guest.disconnect();
 }
});

test('ready Shithead bots remain ready while a human changes their mind',async t=>{
 const {connect,party}=await setup(t,{timerScale:.1,botDelay:20}),host=await connect();
 const {code}=await ask(host,'create-room',{game:'shithead',name:'Host'});await ask(host,'add-bot',{slot:1});await start(host);
 const room=party.rooms.get(code),game=room.game,bot=game.players[1];
 const deadline=Date.now()+2000;while(!bot.ready&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,10));
 assert.equal(bot.ready,true);const activity=game.activity;await new Promise(resolve=>setTimeout(resolve,120));
 assert.equal(game.activity,activity);assert.equal(game.phase,'planning');assert.equal(bot.ready,true);
 assert.equal((await ask(host,'move',{type:'ready'})).ok,true);assert.equal(game.phase,'play');
});
