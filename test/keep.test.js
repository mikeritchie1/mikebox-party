import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {io} from 'socket.io-client';
import {createPartyServer} from '../server.js';
import {newGame,command,advanceFrame,step,expandMap} from '../games/keep.js';
import {routes} from '../games/keep-routes.js';
import {cx,cy,gates,key,terrain,waveRules,towerStats} from '../public/keep/rules.js';

function prepare(){
  const game=newGame();
  game.builders.push({id:0,x:cx,y:cy+2});
  command(game,0,{op:'start'});
  return game;
}
test('World speed cycles and advances identical full ticks at each speed',()=>{
  const game=prepare(), reference=prepare();
  for(const g of [game,reference]){
    command(g,0,{op:'move',x:cx+10,y:cy});
    command(g,0,{op:'wave'});
  }
  for(const speed of [1,2,3,1]){
    assert.equal(game.speed,speed);
    for(let i=0;i<12;i++)advanceFrame(game);
    ticks(reference,12*speed);
    assert.deepEqual({...game,speed:1},reference);
    command(game,0,{op:'speed',speed:99});
  }
  delete game.speed;
  expandMap(game);
  assert.equal(game.speed,1);
});

function ticks(game,n){
  for(let i=0;i<n;i++)step(game);
}

test('Wildkeep lanes allow mazes, protect the last route and charge one life per arrival',()=>{
  const game=prepare();
  const build=(x,y)=>command(game,0,{op:'build',type:'mine',x,y});
  game.gold=1300;
  assert.throws(()=>build(cx-13,cy),/Stone/);
  for(let y=cy-5;y<cy+4;y++){
    build(cx-17,y);
    ticks(game,45);
  }
  assert.throws(()=>build(cx-17,cy+4),/route/);
  assert.equal(game.gold,400);
  command(game,0,{op:'wave'});
  for(let i=0;i<600&&game.phase==='battle';i++)step(game);
  assert.equal(game.lives,20);
  assert.equal(game.gold,775);
  assert.equal(game.phase,'rest');
  ticks(game,180);
  assert.equal(game.wave,2);
  ticks(game,1500);
  assert.equal(game.lives,0);
  assert.equal(game.phase,'lost');
});

test('Wildkeep builders complete upgrades, towers fire and projectiles kill enemies',()=>{
  const g=prepare();
  const [x,y]=gates[0];
  const site={x:x+3,y:y-1};
  command(g,0,{op:'build',type:'bolt',...site});
  assert.throws(()=>command(g,0,{op:'move',x:0,y:1}));
  ticks(g,150);
  command(g,0,{op:'upgrade',...site});
  assert.equal(g.buildings[0].level,2);
  assert.equal(towerStats(g.buildings[0],g.buildings).critChance,0);
  assert.equal(towerStats(g.buildings[0],[{type:'forge',ready:true,level:2}]).critChance,5);
  command(g,0,{op:'wave'});
  step(g);
  assert.ok(g.shots.length);
  ticks(g,25);
  assert.ok(g.gold>410-55-39);
  assert.ok(Number.isFinite(g.buildings[0].angle));
});

test('all four approaches and bends are ten tiles wide around a 23-square plaza',()=>{
  for(const side of [-1,1])for(const vertical of [false,true]){
    const at=(d,o)=>terrain(cx+side*(vertical?-o:d),cy+side*(vertical?d:o));
    const first=vertical?25:27;
    for(const [d,offset] of [[17,0],[first+8,14],[first+23,-14],[vertical?64:68,6]]){
      for(let i=-5;i<=6;i++)assert.equal(at(d,offset+i),i===-5||i===6?'grass':'road');
    }
    for(let i=-5;i<=6;i++)assert.equal(at(first+16+i,0),i===-5||i===6?'grass':'stone');
    for(let i=-11;i<=11;i++)assert.equal(at(11,i),'road');
  }
});

test('redrawn bridges preserve construction jobs, shots and routes in v2 saves',()=>{
  const game=prepare();
  game.mapVersion=2;
  game.buildings=[{type:'mine',x:42,y:49,ready:false}];
  game.builders=[{id:0,x:55,y:51,job:49*111+42,to:{x:42,y:49}}];
  game.enemies=[{x:1,y:44}];
  game.shots=[{x:45,y:49,origin:{x:42,y:49}}];
  expandMap(game);
  const [mine]=game.buildings;
  assert.equal(terrain(mine.x,mine.y),'grass');
  assert.equal(game.builders[0].job,key(mine.x,mine.y));
  assert.deepEqual(game.builders[0].to,{x:mine.x,y:mine.y});
  assert.deepEqual(game.shots[0].origin,{x:cx-13,y:cy});
  assert.ok(routes(game.buildings).waypoint(game.enemies[0]));
  ticks(game,60);
  assert.ok(mine.ready);
});

test('every gate has a winding route to the keep',()=>{
  const game=prepare();
  game.wave=3;
  command(game,0,{op:'wave'});
  const paths=new Map();
  for(let t=0;t<900&&game.phase==='battle';t++){
    step(game);
    for(const enemy of game.enemies){
      if(!paths.has(enemy.id))paths.set(enemy.id,{xs:new Set(),ys:new Set(),diagonal:false});
      const path=paths.get(enemy.id);
      path.xs.add(Math.round(enemy.x));
      path.ys.add(Math.round(enemy.y));
      const dx=Math.abs(enemy.x-enemy.to.x),dy=Math.abs(enemy.y-enemy.to.y);
      if(Math.min(dx,dy)>.1&&Math.abs(dx-dy)>.1)path.diagonal=true;
      assert.notEqual(terrain(Math.round(enemy.x),Math.round(enemy.y)),'grass');
    }
  }
  assert.equal(game.phase,'rest');
  assert.equal(game.lives,14);
  assert.equal(paths.size,16);
  for(const path of paths.values()){
    assert.ok(path.xs.size>10&&path.ys.size>10);
    assert.ok(path.diagonal);
  }
});

test('routes take a straight line to the closest castle corner and reroute around new walls',()=>{
  const enemy={x:cx-9,y:cy-2};
  const open=routes([]);
  assert.deepEqual(open.waypoint(enemy),{x:cx-1.5,y:cy-1.5});
  open.move(enemy,.26);
  const wall={x:cx-6,y:cy-2};
  const maze=routes([wall]);
  assert.ok(maze.waypoint(enemy).y>wall.y+.5);
  for(let i=0;i<50;i++){
    if(maze.move(enemy,.26))return;
    assert.ok(Math.max(Math.abs(wall.x-enemy.x),Math.abs(wall.y-enemy.y))>=.739);
  }
  assert.fail('Enemy failed to arrive');
});

test('Wildkeep flying and boss waves bypass walls and apply the right castle damage',()=>{
  assert.ok(waveRules(7).flying);
  assert.ok(waveRules(15).immune);
  assert.ok(waveRules(2).count>waveRules(3).count);
  const game=prepare();
  game.wave=69;
  command(game,0,{op:'wave'});
  step(game);
  assert.equal(game.remaining,0);
  const [boss]=game.enemies;
  assert.ok(boss.boss&&boss.flying);
  assert.equal(boss.attackDamage,5);
  assert.deepEqual(boss.to,{x:cx,y:cy});
  for(let i=0;i<600&&game.phase==='battle';i++)step(game);
  assert.equal(game.lives,25);
});

test('Wildkeep damage respects armor, magic resistance, penetration and status immunity',()=>{
  const game=prepare();
  game.wave=4;
  command(game,0,{op:'wave'});
  step(game);
  const [enemy]=game.enemies;
  assert.ok(enemy.immune);
  Object.assign(enemy,{armor:50,magicResistance:40});
  const shot={x:enemy.x,y:enemy.y,target:enemy.id,power:20,penetration:10};
  game.shots.push({...shot,type:'bolt',damageType:'Physical'},{...shot,type:'frost',damageType:'Magic'});
  step(game);
  assert.equal(enemy.hp,enemy.max-12-14);
  assert.equal(enemy.slow,0);
  enemy.immune=false;
  game.shots.push({...shot,x:enemy.x,y:enemy.y,type:'frost',damageType:'Magic'});
  step(game);
  assert.equal(enemy.slow,22);
});

test('expanding a saved valley keeps construction and moving units aligned',()=>{
  const g=prepare();
  delete g.mapVersion;
  g.builders=[{id:0,x:19,y:15,to:{x:17,y:13},job:13*39+17}];
  g.buildings=[{x:17,y:13,type:'bolt',ready:false,level:1,cooldown:0}];
  g.enemies=[{x:5.5,y:13,to:{x:6,y:13}}];
  expandMap(g);
  expandMap(g);
  assert.equal(g.builders[0].job,key(cx-2,cy));
  assert.equal(g.enemies[0].x,cx-13.5);
  assert.deepEqual(g.enemies[0].to,{x:cx-13,y:cy});
  ticks(g,10);
  assert.ok(g.buildings[0].ready);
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
  const speedUpdate=once(host,'world');
  await guest.emitWithAck('order',{op:'speed',world:id});
  assert.equal((await speedUpdate)[0].game.speed,2);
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
