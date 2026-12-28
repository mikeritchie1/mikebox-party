import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {io} from 'socket.io-client';
import {createPartyServer} from '../server.js';
import {newGame,command,step} from '../games/keep.js';

function prepare(){
  const game=newGame();
  game.builders.push({id:0,x:19,y:15});
  command(game,0,{op:'start'});
  return game;
}
function ticks(game,n){
  for(let i=0;i<n;i++)step(game);
}

test('Wildkeep lanes allow mazes, protect the last route and charge one life per arrival',()=>{
  const game=prepare();
  const build=(x,y)=>command(game,0,{op:'build',type:'mine',x,y});
  game.gold=1000;
  assert.throws(()=>build(7,13),/Stone/);
  for(let y=11;y<15;y++){
    build(11,y);
    ticks(game,30);
  }
  assert.throws(()=>build(11,15),/route/);
  assert.equal(game.gold,600);
  command(game,0,{op:'wave'});
  ticks(game,360);
  assert.equal(game.lives,20);
  assert.equal(game.gold,800);
  assert.equal(game.phase,'rest');
  ticks(game,180);
  assert.equal(game.wave,2);
  ticks(game,1500);
  assert.equal(game.lives,0);
  assert.equal(game.phase,'lost');
});

test('Wildkeep builders complete upgrades, towers fire and projectiles kill enemies',()=>{
  const g=prepare();
  command(g,0,{op:'build',type:'bolt',x:4,y:12});
  assert.throws(()=>command(g,0,{op:'move',x:0,y:1}));
  ticks(g,40);
  command(g,0,{op:'upgrade',x:4,y:12});
  assert.equal(g.buildings[0].level,2);
  command(g,0,{op:'wave'});
  step(g);
  assert.ok(g.shots.length);
  ticks(g,25);
  assert.ok(g.gold>410-55-39);
  assert.ok(Number.isFinite(g.buildings[0].angle));
});

test('Wildkeep freezes the last session and restores it to a teammate after a restart',async t=>{
  const worldDirectory=mkdtempSync(join(tmpdir(),'wildkeep-'));
  const sockets=[];
  let server;
  async function start(){
    server=createPartyServer({worldDirectory});
    server.http.listen(0,'127.0.0.1');
    await once(server.http,'listening');
  }
  function connect(letter){
    const socket=io('http://127.0.0.1:'+server.http.address().port+'/wildkeep',{auth:{member:letter.repeat(64)},reconnection:false});
    sockets.push(socket);
    return socket;
  }
  t.after(async()=>{
    for(const socket of sockets)socket.close();
    await server.close();
    rmSync(worldDirectory,{recursive:true,force:true});
  });
  await start();
  const host=connect('a'),guest=connect('b');
  const {id}=await host.emitWithAck('order',{op:'create',player:'Sam',name:'Woodland'});
  await host.emitWithAck('order',{op:'start',world:id});
  await guest.emitWithAck('order',{op:'join',id,player:'Ash'});
  await host.emitWithAck('order',{op:'leave'});
  await guest.emitWithAck('order',{op:'wave',world:id});
  const [snapshot]=await once(guest,'world');
  assert.equal(snapshot.online.length,1);
  assert.ok(snapshot.game.enemies.length);
  await guest.emitWithAck('order',{op:'leave'});
  await server.close();
  await start();
  const returning=connect('b');
  const {worlds}=await returning.emitWithAck('order',{op:'list'});
  assert.equal(worlds[0].online,0);
  assert.equal(worlds[0].name,'Woodland');
  const resumed=once(returning,'world');
  returning.emit('order',{op:'join',id,player:'Ash'},()=>{});
  const [restored]=await resumed;
  assert.deepEqual(restored.game,snapshot.game);
  assert.equal(restored.self,1);
});
