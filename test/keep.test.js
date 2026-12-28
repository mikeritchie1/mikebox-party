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
import {center,footprint,buildable,cx,cy,gates,key,terrain,waveRules,towerStats} from '../public/keep/rules.js';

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

test('a sealed lane triggers one-hit breaches and castle contact emits a life event',()=>{
  const game=prepare();
  game.gold=1300;
  for(const x of [cx-19,cx-17])for(let y=cy-5;y<cy+5;y+=2){
    command(game,0,{op:'build',type:'mine',x,y,queue:true});
  }
  ticks(game,500);
  assert.equal(game.buildings.length,10);
  assert.ok(game.buildings.every(b=>b.ready));
  assert.equal(routes(game.buildings).waypoint({x:gates[0][0],y:gates[0][1]}),undefined);
  command(game,0,{op:'wave'});
  const events=[];
  const start=game.tick;
  while(game.phase==='battle'&&game.tick<start+1200)step(game,undefined,events);
  const breaches=events.filter(e=>e.type==='collapse');
  assert.equal(breaches.length,2);
  assert.equal(game.buildings.length,8);
  assert.ok(routes(game.buildings).waypoint({x:gates[0][0],y:gates[0][1]}));
  const arrivals=events.filter(e=>e.type==='lifeLost');
  assert.equal(arrivals.length,10);
  for(const event of arrivals)assert.equal(Math.max(Math.abs(event.x-cx),Math.abs(event.y-cy)),1.5);
  assert.equal(game.lives,20);
  assert.deepEqual(events.at(-1),{type:'waveComplete',wave:1});
  game.wait=1;
  step(game,undefined,events);
  assert.deepEqual(events.at(-1),{type:'waveStart',wave:2});
});

test('Shift reserves full sites immediately and completes jobs in click order',()=>{
  const g=prepare();
  const build=(x,y,queue=true)=>command(g,0,{op:'build',type:'bolt',x,y,queue});
  build(cx+4,cy);
  assert.throws(()=>build(cx+5,cy+1),/taken/);
  assert.throws(()=>build(cx+6,cy,false),/Shift/);
  assert.throws(()=>build(cx+11,cy),/Stone/);
  build(cx+6,cy);
  build(cx+8,cy);
  assert.equal(g.gold,245);
  assert.deepEqual(g.builders[0].queue,[key(cx+6,cy),key(cx+8,cy)]);
  ticks(g,9);
  assert.equal(g.buildings[0].startedAt,g.tick);
  ticks(g,29);
  assert.equal(g.buildings[0].ready,false);
  assert.equal(g.buildings[1].startedAt,undefined);
  step(g);
  assert.deepEqual(g.buildings.map(b=>b.ready),[true,false,false]);
  ticks(g,34);
  assert.deepEqual(g.buildings.map(b=>b.ready),[true,true,false]);
  ticks(g,34);
  assert.ok(g.buildings.every(b=>b.ready));
  assert.equal(g.builders[0].job,undefined);
});

test('a foundation must fit entirely on one level even when all four tiles are usable',()=>{
  const g=prepare();
  const ledge={x:cx+11,y:cy+11};
  assert.deepEqual(footprint(ledge).map(p=>terrain(p.x,p.y)),['road','grass','grass','grass']);
  assert.equal(buildable(ledge),false);
  assert.throws(()=>command(g,0,{op:'build',type:'bolt',...ledge}),/level 2 by 2/);
  assert.equal(g.gold,410);
  assert.equal(g.buildings.length,0);
  command(g,0,{op:'build',type:'bolt',x:cx+4,y:cy,queue:true});
  command(g,0,{op:'build',type:'bolt',x:cx+15,y:cy+11,queue:true});
  assert.equal(g.buildings.length,2);
});

test('diagonally touching corners seal a lane, a full one-tile opening works',()=>{
  const [x,y]=gates[0];
  const walls=[-5,-3,-1,1,3].map((dy,i)=>({x:cx-18+(i>=2?2:0),y:cy+dy}));
  assert.equal(routes(walls).waypoint({x,y}),undefined);
  for(const b of walls.slice(2))b.y++;
  assert.ok(routes(walls).waypoint({x,y}));
});

test('wave picker preserves active spawns and the final boss ends the campaign',()=>{
  const g=prepare();
  const jump=wave=>command(g,0,{op:'jumpWave',wave});
  for(const n of [0,31,2.5,'4'])assert.throws(()=>jump(n));
  const kinds=new Set();
  for(const wave of [7,14,21,28]){
    jump(wave);
    step(g);
    assert.equal(g.enemies.length,kinds.size+1);
    assert.ok(g.enemies.at(-1).flying);
    kinds.add(g.enemies.at(-1).kind);
  }
  assert.equal(kinds.size,4);
  assert.equal(g.waves.length,4);
  g.lives=500;
  jump(30);
  ticks(g,2000);
  assert.equal(g.wave,30);
  assert.equal(g.phase,'won');
  jump(1);
  assert.equal(g.phase,'battle');
});

test('ballistas reload while the target is gone, independent of new orders',()=>{
  const g=prepare();
  command(g,0,{op:'wave'});
  const tower={type:'bolt',ready:true,x:cx+5,y:cy,level:1,cooldown:0};
  g.buildings=[tower];
  g.enemies=[{id:99,x:cx+5.5,y:cy+.5,kind:'bat',flying:true,hp:1}];
  step(g);
  assert.equal(tower.firedAt,1);
  assert.equal(tower.cooldown,6);
  command(g,0,{op:'move',x:cx+3,y:cy});
  ticks(g,6);
  assert.equal(tower.cooldown,0);
  assert.equal(tower.firedAt,1);
  ticks(g,5);
  assert.equal(tower.cooldown,0);
});

test('fast frames preserve firing, impact and splatter positions for instant kills',()=>{
  for(const type of ['bolt','cannon','frost']){
    const g=prepare();
    g.phase='battle';
    g.speed=3;
    g.wave=1;
    g.buildings=[{type,ready:true,x:cx+5,y:cy,level:1,cooldown:0}];
    g.enemies=[{id:99,x:cx+5.5,y:cy+.5,kind:'bat',flying:true,hp:1}];
    const enemy=g.enemies[0],events=[];
    assert.deepEqual(advanceFrame(g,events),[
      {name:type,x:cx+5.5,y:cy+.5,lift:.9},
      {name:type+'-hit',x:enemy.x,y:enemy.y,flying:true}
    ]);
    assert.deepEqual(events.find(event=>event.type==='death'),{
      type:'death',x:enemy.x,y:enemy.y,flying:true,boss:undefined
    });
    assert.deepEqual(advanceFrame(g),[]);
  }
});

test('Wildkeep builders complete upgrades, towers fire and projectiles kill enemies',()=>{
  const g=prepare();
  const [x,y]=gates[0];
  const site={x:x+3,y:y-1};
  command(g,0,{op:'build',type:'bolt',...site});
  assert.throws(()=>command(g,0,{op:'move',x:0,y:1}));
  ticks(g,240);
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

test('all approaches have clear 8, 10, 14, 16 and 20 cell sections',()=>{
  for(const side of [-1,1])for(const vertical of [false,true]){
    const at=(d,o)=>terrain(cx+side*(vertical?-o:d),cy+side*(vertical?d:o));
    for(const [d,offset,r] of [[17,0,5],[52,24,10],[76,-24,7],[vertical?100:104,8,8]]){
      for(let i=-r;i<=r+1;i++)assert.equal(at(d,offset+i),i===-r||i===r+1?'grass':'road');
    }
    for(let i=-4;i<=5;i++)assert.equal(at(40+i,10),i===-4||i===5?'grass':'road');
    for(let i=-6;i<=7;i++)assert.equal(at(65+i,0),i===-6||i===7?'grass':'stone');
    for(let i=-11;i<=11;i++)assert.equal(at(11,i),'road');
  }
});

test('Start wave runs concurrent streams and pays each reward exactly once',()=>{
  const g=prepare();
  command(g,0,{op:'wave'});
  step(g);
  const first=g.enemies[0];
  command(g,0,{op:'wave'});
  ticks(g,16);
  assert.ok(g.enemies.includes(first));
  assert.deepEqual(g.waves.map(w=>w.wave),[1,2]);
  assert.equal(g.enemies.filter(e=>e.kind==='sheep').length,2);
  assert.equal(g.enemies.filter(e=>e.kind==='hen').length,2);
  g.lives=100;
  ticks(g,1100);
  assert.equal(g.lives,70);
  assert.equal(g.gold,530);
});

test('expansion rekeys the current job and queued sites in v4 worlds',()=>{
  const game=prepare();
  game.mapVersion=4;
  game.builders=[{id:0,x:69,y:67,job:65*139+74,queue:[65*139+76]}];
  game.buildings=[74,76].map(x=>({x,y:65,type:'bolt',ready:false,level:1,cooldown:0}));
  expandMap(game);
  ticks(game,80);
  assert.ok(game.buildings.every(b=>b.ready));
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
  assert.ok(buildable(mine));
  assert.equal(game.builders[0].job,key(mine.x,mine.y));
  assert.equal(game.builders[0].to.x,mine.x+.5);
  assert.deepEqual(game.shots[0].origin,center(mine));
  assert.ok(routes(game.buildings).waypoint(game.enemies[0]));
  ticks(game,72);
  assert.ok(mine.ready);
});

test('single-cell saves migrate adjacent towers once without losing jobs or blocking gates',()=>{
  const game=prepare();
  game.mapVersion=3;
  game.buildings=Array.from({length:5},(_,i)=>({x:69-17,y:65-4+i,type:'bolt',level:2,ready:i!==4}));
  game.builders[0]={x:69,y:67,id:0,job:65*139+52};
  expandMap(game);
  const tiles=game.buildings.flatMap(footprint).map(p=>key(p.x,p.y));
  assert.equal(new Set(tiles).size,20);
  assert.equal(game.builders[0].job,key(game.buildings[4].x,game.buildings[4].y));
  const field=routes(game.buildings);
  assert.ok(gates.every(([x,y])=>field.waypoint({x,y})));
  const snapshot=structuredClone(game);
  expandMap(game);
  assert.deepEqual(game,snapshot);
  ticks(game,80);
  assert.ok(game.buildings.every(b=>b.ready&&b.level===2));
});

test('every gate has a winding route to the keep',()=>{
  const game=prepare();
  game.wave=3;
  command(game,0,{op:'wave'});
  const paths=new Map();
  for(let t=0;t<1250&&game.phase==='battle';t++){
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
  assert.ok(Math.abs(maze.waypoint(enemy).y-wall.y-.5)>1);
  for(let i=0;i<50;i++){
    if(maze.move(enemy,.26))return;
    for(const p of footprint(wall))assert.ok(Math.max(Math.abs(p.x-enemy.x),Math.abs(p.y-enemy.y))>=.739);
  }
  assert.fail('Enemy failed to arrive');
});

test('Wildkeep flying and boss waves overlap and apply the right castle damage',()=>{
  assert.ok(waveRules(7).flying);
  assert.ok(waveRules(15).immune);
  assert.ok(waveRules(2).count>waveRules(3).count);
  const game=prepare();
  command(game,0,{op:'jumpWave',wave:7});
  command(game,0,{op:'jumpWave',wave:10});
  step(game);
  const [hawk,boss]=game.enemies;
  assert.ok(hawk.flying&&boss.boss);
  assert.equal(boss.attackDamage,1);
  assert.deepEqual(hawk.to,routes([]).waypoint({x:gates[2][0],y:gates[2][1]}));
  game.lives=50;
  while(game.phase==='battle'&&game.tick<1400)step(game);
  assert.equal(game.lives,19);
});

test('flyers follow the low lane through bends and pass over a sealed line of towers',()=>{
  const game=prepare();
  const [x,y]=gates[0];
  game.phase='battle';
  game.wave=7;
  game.buildings=Array.from({length:5},(_,i)=>({x:cx-19,y:cy-5+i*2,type:'mine',ready:true,level:1}));
  assert.equal(routes(game.buildings).waypoint({x,y}),undefined);
  const enemy={id:99,x,y,kind:'hawk',flying:true,hp:100,slow:0};
  game.enemies=[enemy];
  const events=[];
  let passedOver=false;
  while(game.phase==='battle'&&game.tick<1000){
    step(game,undefined,events);
    assert.notEqual(terrain(Math.round(enemy.x),Math.round(enemy.y)),'grass');
    passedOver||=game.buildings.some(tower=>Math.abs(enemy.x-tower.x-.5)<1&&Math.abs(enemy.y-tower.y-.5)<1);
  }
  assert.ok(passedOver);
  assert.equal(game.buildings.length,5);
  assert.ok(events.some(event=>event.type==='lifeLost'&&event.flying));
  assert.ok(events.every(event=>event.type!=='collapse'));
});

test('saved flyers over a bank rejoin a lane and keep flying on later ticks',()=>{
  const game=prepare();
  game.phase='battle';
  game.wave=7;
  const enemy={id:99,x:cx+14,y:cy+11,kind:'hawk',flying:true,hp:100,slow:0};
  assert.equal(terrain(enemy.x,enemy.y),'grass');
  game.enemies=[enemy];
  step(game);
  assert.notEqual(terrain(Math.round(enemy.x),Math.round(enemy.y)),'grass');
  const position={x:enemy.x,y:enemy.y};
  step(game);
  assert.notDeepEqual({x:enemy.x,y:enemy.y},position);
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
  assert.equal(g.builders[0].job,key(cx-3,cy));
  assert.equal(g.enemies[0].x,cx-13.5);
  assert.deepEqual(g.enemies[0].to,{x:cx-13,y:cy});
  ticks(g,45);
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
