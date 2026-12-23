import {test} from 'node:test';
import assert from 'node:assert/strict';
import {io} from 'socket.io-client';
import {createPartyServer} from '../server.js';
const ask=(s,event,data={})=>new Promise((resolve,reject)=>s.timeout(3000).emit(event,data,(error,response)=>error?reject(error):resolve(response)));
const until=async predicate=>{const end=Date.now()+3000;while(!predicate()){assert.ok(Date.now()<end,'Expected state did not arrive');await new Promise(r=>setTimeout(r,10));}};
test('Love Letter shares four-seat lobbies, spectators, private views, host round controls and reconnect',async t=>{
 const party=createPartyServer({botDelay:60000,setupScale:.001});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${party.http.address().port}`,clients=[];
 t.after(async()=>{clients.forEach(s=>s.disconnect());await party.close();});
 async function connect(){const s=io(base,{transports:['websocket'],forceNew:true});clients.push(s);s.on('state',state=>s.state=state);await new Promise(r=>s.once('connect',r));return s;}
 const host=await connect(),guest=await connect(),watcher=await connect();
 const {code,...created}=await ask(host,'create-room',{name:'Host',game:'love-letter'});assert.equal(created.ok,true);
 await ask(guest,'join-room',{code,name:'Guest'});await ask(host,'add-bot');await ask(host,'add-bot');assert.equal((await ask(host,'add-bot')).ok,false);
 assert.equal((await ask(watcher,'join-room',{code,name:'Watcher'})).ok,false);assert.equal((await ask(watcher,'join-room',{code,name:'Watcher',spectator:true})).ok,true);
 assert.equal(host.state.options.targetScore,5);assert.equal((await ask(guest,'set-options',{targetScore:3})).ok,false);assert.equal((await ask(host,'set-options',{targetScore:2})).ok,false);
 await ask(guest,'set-ready',{ready:true});assert.equal((await ask(host,'set-options',{targetScore:10})).ok,true);assert.equal(party.rooms.get(code).players.find(p=>p.id===guest.state.selfId).ready,false);
 await ask(host,'set-ready',{ready:true});await ask(guest,'set-ready',{ready:true});assert.equal((await ask(host,'start-game')).ok,true);
 await until(()=>guest.state.game&&!guest.state.game.setupDeal&&watcher.state.game&&!watcher.state.game.setupDeal);
 const room=party.rooms.get(code),g=room.game;assert.equal(host.state.maxPlayers,4);assert.equal(g.players.length,4);assert.equal(host.state.game.deckSize,16);assert.equal(host.state.game.targetScore,10);
 assert.ok(guest.state.game.hand.length>=1);assert.deepEqual(watcher.state.game.hand,[]);assert.ok(watcher.state.game.players.every(p=>!('hand'in p)&&!('revealedHand'in p)));assert.equal(watcher.state.game.privateInfo,null);
 const oldHand=guest.state.game.hand;assert.ok(!('token'in guest.state));assert.ok(guest.state.players.every(p=>!('token'in p)));
 const original=room.players.find(p=>p.id===guest.state.selfId),reconnected=await connect();assert.equal((await ask(reconnected,'join-room',{code,token:original.token})).ok,true);
 await until(()=>reconnected.state?.game);assert.deepEqual(reconnected.state.game.hand,oldHand);
 g.phase='round-over';g.actor=-1;g.roundWinners=[room.players[1].id];g.players[1].score=1;
 assert.equal((await ask(reconnected,'move',{type:'next-round'})).ok,false);assert.equal((await ask(host,'move',{type:'next-round'})).ok,true);assert.equal(g.round,2);assert.equal(g.players[g.actor].id,room.players[1].id);assert.equal(g.players[1].score,1);
 assert.equal((await ask(reconnected,'back-to-lobby')).ok,false);assert.equal((await ask(host,'back-to-lobby')).ok,true);assert.equal(room.status,'lobby');assert.equal(room.players.length,4);
 const html=await(await fetch(base)).text();assert.ok(html.includes('"love-letter"'));for(const path of ['/games/love-letter.js','/games/love-letter.css','/games/love-letter/cards.jpg','/games/love-letter/back.jpg','/images/games/love-letter.webp'])assert.equal((await fetch(base+path)).status,200);
});
