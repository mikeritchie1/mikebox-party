import {styles,seatBots,mazeSites} from '../games/keep-bots.js';
import {approachFoundation,frostSlow,frostSlowStrength,playerGold,waveGoldBudget,waveHealthBudget,waveShare,withinFoundation} from '../public/keep/rules.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {io} from 'socket.io-client';
import {createPartyServer} from '../server.js';
import {newGame,command,advanceFrame,step,expandMap,configureWaveGates} from '../games/keep.js';
import {routes} from '../games/keep-routes.js';
import {resaleCost,resalePercent,waveGoldUpgradeCost,waveCompletionGold,upgradeTicks,waveCount} from '../public/keep/rules.js';
import {activeAuras,auraRange,auraRangeCost,cannonBlastRadius,enemyStats,poisonInterval,rootDuration,towerAuras} from '../public/keep/rules.js';
import {naturalResource,resourceAt,trainingTicks,trainedCount,unitCapacity,cargoCapacity,gatheringTicks,resourceRemaining,rootTargets,towerReload} from '../public/keep/rules.js';
import {blinkCooldownTicks,buildTicks,constructionTicks,buildSpeed,buildSpeedCost,upgradeProgress,workPoint} from '../public/keep/rules.js';
import {center,footprint,buildable,overlaps,levelFoundation,cx,cy,gates,key,terrain,waveRules,towerStats,startingGold,upgradeCost,builderStart,plans,width,height,castleLives,castleLifeCost,frostSlowRadius,towerLimitCost,builderSpeedCost,builderSpeed,usedTowerSlots} from '../public/keep/rules.js';

function prepare(){
  const game=newGame();
  game.builders.push({id:0,x:cx,y:cy+2});
  command(game,0,{op:'start'});
  return game;
}
test('World speed cycles and advances identical full ticks at each speed',()=>{
  const game=prepare(), reference=prepare();
  for(const g of [game,reference]){
    g.wave=9;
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

test('the Academy queues owned units within the shared cap and the Town Hall unlocks Blink',()=>{
  const game=prepare();
  game.wave=8;
  game.gold=6000;
  const hall={type:'works',x:cx+15,y:cy+11,ready:true,level:1};
  const academy={type:'academy',x:cx+18,y:cy+11,ready:true,level:1};
  game.buildings.push(hall,academy);
  const train={op:'train',x:academy.x,y:academy.y,role:'worker'};
  assert.throws(()=>command(game,0,{...train,role:'builder'}),/only trains workers/);
  for(let i=0;i<5;i++)command(game,0,train);
  assert.throws(()=>command(game,0,train),/Unit capacity/);
  ticks(game,trainingTicks);
  const [worker]=game.workers;
  assert.equal(worker.owner,0);
  assert.equal(worker.role,'worker');
  assert.throws(()=>command(game,0,{op:'build',unit:worker.id,type:'bolt',x:cx+6,y:cy+2}),/starting builder/);
  assert.equal(trainedCount(game),5);
  game.builders.push({id:1,x:cx,y:cy});
  assert.throws(()=>command(game,1,{op:'move',unit:worker.id,x:cx,y:cy}),/Choose a builder or worker/);
  command(game,0,{op:'move',unit:worker.id,x:cx,y:cy});
  assert.deepEqual(worker.to,{x:cx,y:cy});
  assert.throws(()=>command(game,0,{op:'build',type:'works',x:cx+20,y:cy+11}),/already have a Town Hall/);
  const blink={op:'blink',x:cx-12,y:cy-12};
  assert.throws(()=>command(game,0,blink),/Research Blink/);
  command(game,0,{op:'research',tech:'blink',x:hall.x,y:hall.y});
  ticks(game,upgradeTicks);
  const events=[];
  command(game,0,blink,events);
  assert.ok(events.some(event=>event.type==='blink'&&event.arrival));
  assert.equal(game.builders[0].x,blink.x);
  assert.equal(game.builders[0].y,blink.y);
  assert.throws(()=>command(game,0,blink),/recharging/);
  ticks(game,blinkCooldownTicks);
  command(game,0,blink);
  for(const cap of [10,15]){
    const gold=game.gold,price=upgradeCost(academy);
    command(game,0,{op:'upgrade',x:academy.x,y:academy.y});
    ticks(game,academy.upgrade.duration);
    assert.equal(unitCapacity(game),cap);
    assert.equal(game.gold,gold-price);
  }
  for(const [tech,measure,levels] of [['gathering',gatheringTicks,[6,4]],['cargo',cargoCapacity,[10,15]]]){
    for(const value of levels){
      command(game,0,{op:'research',tech,x:academy.x,y:academy.y});
      ticks(game,upgradeTicks);
      assert.equal(measure(game),value);
    }
  }
  command(game,0,{op:'sell',x:hall.x,y:hall.y});
  assert.ok(!game.buildings.includes(hall));
});

test('named construction and upgrade notifications are published once, and old builders load as workers',()=>{
  const game=prepare();
  game.gold=4000;
  const site={type:'poison',x:cx+5,y:cy+2,level:1,ready:false,startedAt:0};
  game.buildings.push(site);
  game.builders[0].job=key(site.x,site.y);
  game.workers=[{id:1,owner:0,role:'builder',name:'Builder',x:cx,y:cy,job:key(cx+8,cy+8),to:{x:cx+8,y:cy+8}}];
  expandMap(game);
  assert.equal(game.workers[0].name,'Worker');
  assert.equal(game.workers[0].role,'worker');
  const events=[],sounds=[];
  for(let i=0;i<buildTicks+2;i++)step(game,sounds,events);
  assert.equal(game.workers[0].job,undefined);
  assert.deepEqual(events,[{type:'buildComplete',recipient:0,name:'Poison tower'}]);
  assert.equal(sounds.filter(sound=>sound.name==='build').length,1);
  command(game,0,{op:'upgrade',x:site.x,y:site.y});
  for(let i=0;i<upgradeTicks+2;i++)step(game,sounds,events);
  assert.deepEqual(events.at(-1),{type:'upgradeComplete',recipient:0,name:'Poison tower · Level 2'});
  assert.equal(events.length,2);
});

test('Academy rallies follow depleted resources and workers can redirect or deposit partial loads',()=>{
  const game=prepare();
  const gold={x:cx+12,y:cy+12};
  const tree=Array.from({length:12},(_,i)=>({x:cx+13+i,y:cy+13}))
    .find(({x,y})=>naturalResource(x,y)==='wood');
  assert.ok(tree);
  const academy={type:'academy',x:cx+18,y:cy+11,ready:true,level:1};
  const bank={type:'bank',x:cx+13,y:cy+10,ready:true,level:1};
  game.buildings.push(academy,bank);
  const pos={x:academy.x,y:academy.y};
  command(game,0,{op:'academyRally',...pos,target:gold});
  command(game,0,{op:'train',...pos,role:'worker'});
  ticks(game,trainingTicks);
  const [worker]=game.workers;
  const unit=worker.id;
  assert.deepEqual(worker.gather,{...gold,kind:'gold'});
  const balance=game.gold;
  worker.cargo={kind:'gold',amount:3};
  command(game,0,{op:'move',unit,x:bank.x-1,y:bank.y});
  command(game,0,{op:'deposit',unit,x:bank.x,y:bank.y});
  for(let i=0;i<40&&worker.delivery;i++)step(game);
  assert.equal(game.gold,balance+3);
  assert.equal(worker.cargo,undefined);
  assert.equal(worker.gather.kind,'gold');
  worker.cargo={kind:'gold',amount:2};
  command(game,0,{op:'gather',unit,...tree});
  assert.equal(worker.cargo,undefined);
  assert.equal(worker.gather.kind,'wood');
  assert.equal(game.gold,balance+3);

  game.trees={[key(tree.x,tree.y)]:1};
  command(game,0,{op:'academyRally',...pos,target:tree});
  Object.assign(worker,workPoint(tree,undefined,1));
  const events=[];
  step(game,[],events);
  assert.equal(resourceRemaining(game,tree.x,tree.y),0);
  assert.ok(events.some(event=>event.type==='treeFall'));
  assert.equal(academy.rally.kind,'wood');
  assert.notDeepEqual(academy.rally,{...tree,kind:'wood'});
  step(game);
  assert.deepEqual(worker.gather,academy.rally);
  command(game,0,{op:'academyRally',...pos});
  assert.equal(academy.rally,undefined);
});

test('workers carry one resource, deliver to the nearest matching building and clear trees for construction',()=>{
  const game=prepare();
  let tree,plot;
  for(let x=cx+13;x<cx+30&&!tree;x++)for(let y=cy+13;y<cy+30&&!tree;y++){
    const candidate={type:'lumber',x,y};
    if(!buildable(candidate))continue;
    const resources=footprint(candidate).filter(p=>naturalResource(p.x,p.y));
    if(resources.length===1&&naturalResource(resources[0].x,resources[0].y)==='wood'){
      plot=candidate;
      tree=resources[0];
    }
  }
  assert.ok(tree);
  const gold={x:cx+12,y:cy+12};
  assert.equal(resourceAt(game,gold.x,gold.y),'gold');
  const hall={type:'works',x:cx-15,y:cy-15,ready:true,level:1};
  const mill={type:'lumber',x:tree.x+2,y:tree.y+2,ready:true,level:1};
  const dropOff={type:'works',owner:1,x:gold.x-2,y:gold.y,ready:true,level:1};
  game.buildings.push(hall,mill,dropOff);
  const worker={id:91,owner:0,role:'worker',x:tree.x+.2,y:tree.y-2};
  game.workers.push(worker);
  game.trees={[key(tree.x,tree.y)]:7};
  assert.equal(buildable(plot,game),false);
  command(game,0,{op:'gather',unit:worker.id,...tree});
  step(game);
  assert.deepEqual(worker.to,{x:tree.x+.2,y:tree.y-.78});
  assert.equal(worker.cargo,undefined);
  ticks(game,2);
  assert.deepEqual(worker.cargo,{kind:'wood',amount:1});
  assert.equal(game.wood,0);
  const events=[];
  for(let i=0;i<120&&game.wood<7;i++)step(game,[],events);
  assert.deepEqual(events.filter(e=>e.type==='delivery').map(e=>[e.kind,e.amount,e.x,e.y]),
    [['wood',5,mill.x+.5,mill.y+.5],['wood',2,mill.x+.5,mill.y+.5]]);
  assert.equal(events.filter(e=>e.type==='treeFall').length,1);
  assert.equal(game.wood,7);
  assert.equal(buildable(plot,game),true);
  const previousGold=game.gold;
  Object.assign(worker,{x:gold.x+2,y:gold.y+.25});
  command(game,0,{op:'gather',unit:worker.id,...gold});
  step(game,[],events);
  assert.deepEqual(worker.to,{x:gold.x+.78,y:gold.y+.25});
  for(let i=0;i<100;i++){
    step(game,[],events);
    if(events.at(-1)?.kind==='gold'&&events.at(-1)?.type==='delivery')break;
  }
  assert.ok(game.gold>=previousGold+5);
  assert.ok(events.some(e=>e.type==='delivery'&&e.kind==='gold'&&e.x===dropOff.x+.5&&e.y===dropOff.y+.5));
  assert.equal(worker.x,dropOff.x+1.85);
  assert.equal(worker.y,gold.y+.25);
});

test('a sealed lane triggers one-hit breaches and castle contact emits a life event',()=>{
  const game=prepare();
  game.infiniteGold=true;
  game.wave=8;
  game.buildings.push({type:'research',ready:true,level:2,x:cx+15,y:cy+11});
  for(const x of [cx-19,cx-17])for(let y=cy-5;y<cy+5;y+=2){
    command(game,0,{op:'build',type:'aura',x,y});
  }
  ticks(game,500);
  assert.equal(game.buildings.length,11);
  assert.ok(game.buildings.every(b=>b.ready));
  assert.equal(routes(game.buildings).waypoint({x:gates[0][0],y:gates[0][1]}),undefined);
  configureWaveGates(game,[0]);
  command(game,0,{op:'jumpWave',wave:10});
  const events=[];
  const start=game.tick;
  while(game.phase==='battle'&&game.tick<start+1200)step(game,undefined,events);
  const breaches=events.filter(e=>e.type==='collapse');
  assert.equal(breaches.length,2);
  assert.equal(game.buildings.length,9);
  assert.ok(routes(game.buildings).waypoint({x:gates[0][0],y:gates[0][1]}));
  const arrivals=events.filter(e=>e.type==='lifeLost');
  assert.equal(arrivals.length,1);
  for(const event of arrivals)assert.equal(Math.max(Math.abs(event.x-cx),Math.abs(event.y-cy)),1.5);
  assert.equal(game.lives,castleLives-10);
  assert.equal(arrivals[0].livesLost,10);
  assert.deepEqual(events.at(-2),{type:'waveComplete',wave:10,gold:100});
  assert.deepEqual(events.at(-1),{type:'checkpoint',wave:10});
});

test('four Ballistas fit the opening budget and regular tower limit',()=>{
  const g=prepare();
  for(let x=cx+3;x<=cx+9;x+=2)command(g,0,{op:'build',type:'bolt',x,y:cy});
  assert.equal(g.wave,0);
  assert.equal(usedTowerSlots(g),4);
  assert.equal(g.gold,20);
  assert.throws(()=>command(g,0,{op:'build',type:'bolt',x:cx-4,y:cy}),/Not enough gold/);
});

test('construction approaches from the nearest side and starts on arrival',()=>{
  const site={type:'bolt',x:cx+4,y:cy};
  for(const [dx,dy,x,y] of [[-3,.2,-.85,.2],[3,.8,1.85,.8],[.2,-3,.2,-.85],[.8,3,.8,1.85]]){
    const game=prepare();
    const [builder]=game.builders;
    Object.assign(builder,{x:site.x+dx,y:site.y+dy});
    command(game,0,{op:'build',...site});
    assert.deepEqual(builder.to,{x:site.x+x,y:site.y+y});
    builder.to=workPoint(site); // A world saved while walking to the former destination.
    expandMap(game);
    assert.deepEqual(builder.to,{x:site.x+x,y:site.y+y});
    step(game);
    assert.equal(game.buildings[0].startedAt,undefined);
    ticks(game,4);
    assert.equal(builder.to,undefined);
    assert.deepEqual({x:builder.x,y:builder.y},{x:site.x+x,y:site.y+y});
    assert.ok(game.buildings[0].startedAt<=game.tick);
  }
});

test('build orders reserve full sites and the builder visits the closest plot next',()=>{
  const g=prepare();
  const build=(x,y,queue=true)=>command(g,0,{op:'build',type:'bolt',x,y,queue});
  build(cx+4,cy);
  assert.throws(()=>build(cx+5,cy+1),/taken/);
  assert.throws(()=>build(cx+11,cy),/Stone/);
  build(cx+8,cy);
  build(cx+6,cy,false);
  assert.equal(g.gold,startingGold-3*plans.bolt.cost);
  assert.equal(g.builders[0].job,key(cx+4,cy));
  while(g.buildings[0].startedAt==null)step(g);
  assert.equal(g.buildings[0].startedAt,g.tick);
  ticks(g,29);
  assert.equal(g.buildings[0].ready,false);
  assert.equal(g.buildings[1].startedAt,undefined);
  step(g);
  assert.deepEqual(g.buildings.map(b=>b.ready),[true,false,false]);
  ticks(g,34);
  assert.deepEqual(g.buildings.map(b=>b.ready),[true,false,true]);
  ticks(g,34);
  assert.ok(g.buildings.every(b=>b.ready));
  assert.equal(g.builders[0].job,undefined);
});

test('moving pauses a plot and resuming finishes its saved progress before finding the closest plot',()=>{
  const game=prepare();
  const [builder]=game.builders;
  const a={x:cx+3,y:cy},b={x:cx+5,y:cy},c={x:cx+7,y:cy},d={x:cx+9,y:cy};
  const build=site=>command(game,0,{op:'build',type:'bolt',...site});
  for(const site of [a,b,c])build(site);
  const first=game.buildings[0];
  while(first.startedAt==null)step(game);
  ticks(game,10);
  command(game,0,{op:'move',x:cx-15,y:cy+3});
  assert.equal(first.workDone,10);
  assert.equal(first.startedAt,undefined);
  assert.equal(builder.job,undefined);
  ticks(game,5);
  assert.equal(first.workDone,10);
  command(game,0,{op:'resumeBuild',...a});
  build(d);
  assert.equal(builder.job,key(a.x,a.y));
  while(first.startedAt==null)step(game);
  ticks(game,buildTicks-11);
  assert.equal(first.ready,false);
  step(game);
  assert.equal(first.ready,true);
  assert.equal(builder.job,key(b.x,b.y));
  ticks(game,150);
  assert.ok(game.buildings.every(site=>site.ready));
});

test('a manual construction order overrides the current job and then finds unassigned team plots',()=>{
  const game=prepare();
  const [builder]=game.builders;
  const a={x:cx+3,y:cy},b={x:cx+5,y:cy},c={x:cx+7,y:cy},d={x:cx+9,y:cy};
  game.infiniteGold=true;
  game.builders.push({id:1,x:cx-20,y:cy});
  for(const [id,site] of [[0,a],[0,d],[1,c],[1,b]])command(game,id,{op:'build',type:'bolt',...site});
  while(game.buildings[0].startedAt==null)step(game);
  ticks(game,5);
  command(game,0,{op:'resumeBuild',...d});
  assert.equal(builder.job,key(d.x,d.y));
  assert.equal(game.buildings[0].workDone,5);
  while(!game.buildings[1].ready)step(game);
  assert.equal(builder.job,key(b.x,b.y));
  ticks(game,140);
  assert.ok(game.buildings.every(site=>site.ready));
});

test('towers require dirt paths and support buildings require raised grass',()=>{
  const g=prepare();
  g.wave=8;
  const ledge={x:cx+11,y:cy+11};
  assert.deepEqual(footprint(ledge).map(p=>terrain(p.x,p.y)),['road','grass','grass','grass']);
  const grass={x:cx+15,y:cy+11},path={x:cx+4,y:cy};
  for(const type of ['bolt','cannon']){
    assert.equal(buildable({type,...ledge}),false);
    assert.throws(()=>command(g,0,{op:'build',type,...grass}),/dirt path/);
    assert.throws(()=>command(g,0,{op:'build',type,...ledge}),/dirt path/);
  }
  for(const type of ['lumber','forge']){
    assert.equal(buildable({type,...ledge}),false);
    assert.throws(()=>command(g,0,{op:'build',type,...path}),/raised grass/);
  }
  assert.equal(g.gold,startingGold);
  assert.equal(g.buildings.length,0);
  command(g,0,{op:'build',type:'bolt',...path});
  command(g,0,{op:'build',type:'lumber',...grass});
  assert.equal(g.buildings.length,2);
});

test('diagonally touching corners seal a lane, a full one-tile opening works',()=>{
  const [x,y]=gates[0];
  const walls=[-5,-3,-1,1,3].map((dy,i)=>({x:cx-18+(i>=2?2:0),y:cy+dy}));
  assert.equal(routes(walls).waypoint({x,y}),undefined);
  for(const b of walls.slice(2))b.y++;
  assert.ok(routes(walls).waypoint({x,y}));
});

test('a test run locks during battle and Satan spawns once per active gate on wave 100',()=>{
  const g=prepare();
  configureWaveGates(g,[0]);
  const jump=wave=>command(g,0,{op:'jumpWave',wave});
  for(const n of [0,101,2.5,'4'])assert.throws(()=>jump(n));
  jump(30);
  assert.throws(()=>jump(1),/still running/);
  assert.throws(()=>command(g,0,{op:'wave'}),/still running/);
  step(g);
  assert.equal(g.enemies.length,1);
  assert.ok(g.enemies.every(enemy=>enemy.boss&&enemy.kind==='demon'));
  assert.deepEqual(g.enemies.map(enemy=>[Math.round(enemy.x),Math.round(enemy.y)]),[gates[g.enemies[0].slot]]);
  ticks(g,1200);
  assert.equal(g.wave,30);
  assert.equal(g.phase,'prepare');
  assert.equal(g.checkpoint,30);
  jump(100);
  step(g);
  assert.equal(g.enemies.length,1);
  assert.equal(g.enemies[0].kind,'satan');
  assert.equal(g.enemies[0].attackDamage,10);
  g.enemies[0].hp=0;
  step(g);
  assert.equal(g.checkpoint,100);
  assert.equal(g.phase,'won');
  jump(1);
  assert.equal(g.phase,'battle');
});

test('previous victors keep their defenses and resume at wave 31',()=>{
  const game=prepare();
  Object.assign(game,{wave:30,checkpoint:30,phase:'won',gold:4321});
  const tower={type:'beam',level:3,ready:true,x:cx+4,y:cy};
  game.buildings.push(tower);
  expandMap(game);
  expandMap(game);
  assert.equal(game.phase,'prepare');
  assert.equal(game.checkpoint,30);
  assert.equal(game.gold,4321);
  assert.deepEqual(game.buildings,[tower]);
  command(game,0,{op:'wave'});
  assert.equal(game.wave,31);
  assert.equal(game.lineup.kind,'tidecrab');
});

test('Satan costs ten lives and defeat preserves the last chapter checkpoint',()=>{
  const game=prepare();
  Object.assign(game,{checkpoint:90,wave:99,phase:'prepare'});
  command(game,0,{op:'wave'});
  step(game);
  game.enemies=[{...game.enemies[0],x:cx+1.6,y:cy}];
  game.lives=10;
  step(game);
  assert.equal(game.phase,'lost');
  assert.equal(game.lives,0);
  command(game,0,{op:'retry'});
  assert.equal(game.wave,90);
  command(game,0,{op:'wave'});
  assert.equal(game.wave,91);
});

test('chapter bosses grow stronger through the bounded late-game curve',()=>{
  let previousHealth=0;
  for(let wave=10;wave<=waveCount;wave+=10){
    const game=prepare();
    configureWaveGates(game,[0]);
    command(game,0,{op:'jumpWave',wave});
    step(game);
    const boss=game.enemies[0];
    assert.ok(boss.max>previousHealth);
    assert.ok(boss.armor<100&&boss.magicResistance<100);
    assert.equal(game.enemies.length,1);
    previousHealth=boss.max;
  }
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
    const flying=type!=='cannon';
    g.enemies=[{id:99,x:cx+5.5,y:cy+.5,kind:flying?'bat':undefined,flying,hp:1}];
    const enemy=g.enemies[0],events=[];
    assert.deepEqual(advanceFrame(g,events),[
      {name:type,x:cx+5.5,y:cy+.5,lift:.9},
      {name:type+'-hit',x:enemy.x,y:enemy.y,...(flying?{flying}:{blastRadius:cannonBlastRadius(1)}),
        ...(type==='frost'?{slowRadius:frostSlowRadius(1)}:{})}
    ]);
    assert.deepEqual(events.find(event=>event.type==='death'),{
      type:'death',x:enemy.x,y:enemy.y,flying,boss:undefined,gold:5
    });
    assert.deepEqual(events.find(event=>event.type==='damage'),{
      type:'damage',x:cx+5.5,y:cy+.5,tower:type,amount:1,critical:false
    });
    assert.deepEqual(advanceFrame(g),[]);
  }
});

test('cannons fire at a fixed point and damage only ground enemies within the level-specific blast',()=>{
  for(const level of [1,2,3]){
    const game=prepare();
    game.phase='battle';
    game.wave=1;
    const tower={type:'cannon',ready:true,x:cx+2,y:cy,level,cooldown:0};
    game.buildings=[tower];
    const aim={x:cx+7,y:cy+.5};
    const target={id:99,...aim,hp:1000,speed:0};
    const flyer={...target,id:100,flying:true};
    game.enemies=[flyer];
    step(game);
    assert.equal(game.shots.length,0);
    game.enemies.push(target);
    const sounds=[],events=[];
    step(game,sounds,events);
    assert.deepEqual(game.shots[0].aim,aim);
    assert.equal(game.shots[0].target,target.id);
    // The original target moves away and another ground enemy enters the impact point.
    target.x+=4;
    if(level===3)game.enemies=game.enemies.filter(enemy=>enemy!==target);
    const distances=[0,2.1,2.7,3.2];
    const bystanders=distances.map((offset,index)=>({...target,id:101+index,x:aim.x+offset}));
    game.enemies.push(...bystanders);
    for(let i=0;i<6;i++)step(game,sounds,events);
    assert.deepEqual(sounds.find(sound=>sound.name==='cannon-hit'),{
      name:'cannon-hit',...aim,blastRadius:cannonBlastRadius(level)
    });
    assert.equal(target.hp,1000);
    assert.equal(flyer.hp,1000);
    assert.deepEqual(bystanders.map(enemy=>enemy.hp<1000),distances.map((_,index)=>index<level));
    assert.deepEqual(events.filter(event=>event.type==='damage'),[{
      type:'damage',...center(tower),tower:'cannon',amount:bystanders.reduce((total,enemy)=>total+1000-enemy.hp,0),critical:false
    }]);
  }
});

test('glaive upgrades add one ricochet and a blade never revisits an enemy',()=>{
  for(const level of [1,2,3]){
    const game=prepare();
    game.phase='battle';
    game.wave=1;
    const tower={type:'glaive',ready:true,x:cx+2,y:cy,level,cooldown:0};
    game.buildings=[tower];
    game.enemies=Array.from({length:7},(_,i)=>({id:200+i,x:cx+4.5+i,y:cy+.5,hp:1000,speed:0}));
    const stats=towerStats(tower,game.buildings);
    assert.equal(stats.critChance,10);
    const sounds=[],events=[];
    for(let tick=0;tick<7;tick++)step(game,sounds,events);
    const impacts=sounds.filter(cue=>cue.name==='glaive-hit');
    assert.deepEqual(impacts.map(cue=>cue.x),game.enemies.slice(0,level+2).map(enemy=>enemy.x));
    const damage=events.filter(event=>event.type==='damage');
    assert.equal(damage.length,level+2);
    assert.ok(damage.every(event=>event.x===tower.x+.5&&event.y===tower.y+.5));
    assert.equal(game.shots.length,0);
  }
});

test('sniper reaches distant enemies and uses a five percent triple critical',t=>{
  const game=prepare();
  game.phase='battle';
  game.wave=1;
  const tower={type:'sniper',ready:true,x:cx+2,y:cy,level:1,cooldown:0};
  game.buildings=[tower,{...tower,type:'bolt',y:cy+2}];
  const enemy={id:200,x:cx+12.5,y:cy+.5,hp:1000,speed:0};
  game.enemies=[enemy];
  const stats=towerStats(tower,game.buildings);
  assert.equal(stats.critChance,5);
  assert.equal(stats.critMultiplier,3);
  const random=t.mock.method(Math,'random',()=>.049);
  step(game);
  random.mock.restore();
  assert.deepEqual(game.shots.map(shot=>shot.type),['sniper']);
  const events=[];
  for(let tick=0;tick<4;tick++)step(game,undefined,events);
  assert.equal(enemy.hp,1000-3*stats.damage);
  assert.deepEqual(events.find(event=>event.type==='damage'),{
    type:'damage',x:tower.x+.5,y:tower.y+.5,tower:'sniper',amount:3*stats.damage,critical:true
  });
  assert.equal(tower.firedAt,1);
  ticks(game,plans.sniper.reload-4);
  assert.equal(tower.firedAt,1+plans.sniper.reload);
});

test('every Frostspire tier slows an area, with greater reach and strength at higher levels',()=>{
  for(const level of [1,2,3]){
    const game=prepare();
    game.phase='battle';
    game.wave=1;
    game.buildings=[{type:'frost',ready:true,x:cx+4,y:cy,level,cooldown:0}];
    game.enemies=[0,1,1.35,2,3,1].map((offset,index)=>({
      id:200+index,x:cx+6.5+offset,y:cy+.5,hp:1000,speed:0,immune:index===5,flying:index===1
    }));
    const sounds=[];
    for(let tick=0;tick<3;tick++)step(game,sounds);
    const slow=frostSlowStrength(level);
    assert.deepEqual(game.enemies.map(enemy=>frostSlow(enemy,game.tick)),
      [slow,slow,level>=2?slow:0,level>=3?slow:0,0,0]);
    assert.ok(game.enemies[0].hp<1000);
    assert.ok(game.enemies.slice(1).every(enemy=>enemy.hp===1000));
    assert.equal(sounds.find(sound=>sound.name==='frost-hit').slowRadius??0,frostSlowRadius(level));
    game.buildings[0].cooldown=999;
    ticks(game,22);
    assert.ok(game.enemies.every(enemy=>frostSlow(enemy,game.tick)===0));
  }
});

test('aura branches apply their own in-range buff, without stacking copies',()=>{
  const game=prepare();
  game.gold=5000;
  const sniper={type:'sniper',ready:true,x:cx+2,y:cy,level:1,cooldown:0,critChance:0};
  const distant={...sniper,x:cx+20};
  const damage={type:'aura',ready:true,x:cx+2,y:cy+3,level:1};
  const speed={type:'aura',ready:true,x:cx+6,y:cy+3,level:1};
  game.buildings=[sniper,distant,damage,speed];
  const base=towerStats(sniper,game.buildings);
  const upgrade=(tower,aura)=>command(game,0,{op:'upgrade',x:tower.x,y:tower.y,aura});
  assert.throws(()=>upgrade(damage),/Choose a damage, speed, or precision aura/);
  assert.equal(game.gold,5000);
  upgrade(damage,'damage');
  upgrade(speed,'speed');
  assert.throws(()=>upgrade(speed,'damage'),/already in progress/);
  assert.deepEqual(towerStats(sniper,game.buildings),base);
  ticks(game,upgradeTicks);
  assert.throws(()=>upgrade(speed,'damage'),/already has an aura specialization/);
  const inRange=towerStats(sniper,game.buildings);
  assert.equal(inRange.damage,Math.round(base.damage*1.2));
  assert.ok(Math.abs(inRange.attacksPerSecond-base.attacksPerSecond*1.25)<1e-12);
  const anotherAura={...damage,x:damage.x+2};
  assert.deepEqual(towerStats(sniper,[...game.buildings,anotherAura]),inRange);
  assert.deepEqual(towerStats(distant,game.buildings),base);
  assert.deepEqual(towerStats(sniper,[sniper,{...damage,ready:false},{...speed,ready:false}]),base);

  game.phase='battle';
  game.wave=1;
  game.enemies=[{id:200,x:cx+10,y:cy+.5,hp:10000,speed:0}];
  const sounds=[];
  ticks(game,1);
  const firstShot=sniper.firedAt;
  assert.equal(game.shots[0].type,'sniper');
  assert.equal(game.shots[0].power,inRange.damage);
  const firstInterval=Math.ceil(towerReload(sniper)/1.25);
  const secondShot=Math.ceil(towerReload(sniper)*2/1.25);
  for(let i=1;i<firstInterval;i++)step(game,sounds);
  assert.equal(sounds.filter(sound=>sound.name==='sniper').length,0);
  step(game,sounds);
  assert.equal(sniper.firedAt,firstShot+firstInterval);
  ticks(game,secondShot-firstInterval);
  assert.equal(sniper.firedAt,firstShot+secondShot);
  assert.equal(sounds.some(sound=>sound.name==='aura'),false);
});

test('specialized auras gain two tiers and Research Center expands their shared radius',()=>{
  const game=prepare();
  game.gold=35000;
  const research={type:'research',ready:true,level:1,x:cx+12,y:cy-7};
  const aura={type:'aura',ready:true,level:1,x:cx+4,y:cy};
  const other={...aura,x:aura.x+2,level:2,aura:'precision'};
  const tower={type:'bolt',ready:true,level:1,x:aura.x,y:aura.y+8};
  game.buildings=[research,aura,other,tower];
  const order=(target,op,extra)=>command(game,0,{op,x:target.x,y:target.y,...extra});
  const effects=()=>towerAuras(tower,activeAuras(game.buildings),auraRange(game));
  assert.throws(()=>order(research,'research',{tech:'auraRange'}),/level 2/);
  order(research,'upgrade');
  assert.throws(()=>order(research,'research',{tech:'auraRange'}),/level 2/);
  ticks(game,upgradeTicks);
  order(aura,'upgrade',{aura:'precision'});
  ticks(game,upgradeTicks);
  assert.equal(aura.level,2);
  assert.equal(effects().precision,0);
  let previousCost=0;
  for(const radius of [8.75,10.25,12]){
    assert.ok(auraRangeCost(game)>previousCost);
    previousCost=auraRangeCost(game);
    order(research,'research',{tech:'auraRange'});
    ticks(game,upgradeTicks);
    assert.equal(auraRange(game),radius);
    assert.equal(effects().precision,10);
  }
  assert.throws(()=>order(research,'research',{tech:'auraRange'}),/already complete/);
  for(const bonus of [17,25]){
    order(aura,'upgrade');
    ticks(game,upgradeTicks);
    assert.equal(towerStats(tower,game.buildings,effects()).critChance,bonus);
  }
  assert.throws(()=>order(aura,'upgrade'),/fully upgraded/);
  for(const [kind,bonus,dx] of [['damage',.45,4],['speed',.55,6]]){
    const branch={type:'aura',ready:true,level:1,x:aura.x+dx,y:aura.y};
    game.buildings.push(branch);
    order(branch,'upgrade',{aura:kind});
    ticks(game,upgradeTicks);
    for(let level=3;level<=4;level++){
      order(branch,'upgrade');
      ticks(game,upgradeTicks);
    }
    assert.equal(effects()[kind],bonus);
  }
});

function combatTower(type,level=1){
  const game=prepare();
  const tower={type,ready:true,level,x:cx+4,y:cy+3};
  Object.assign(game,{phase:'battle',wave:1,buildings:[tower]});
  const origin=center(tower);
  const enemy=(id,x,y,fields={})=>({id,x:origin.x+x,y:origin.y+y,kind:'sheep',hp:1000,max:1000,speed:0,...fields});
  return {game,tower,enemy};
}

test('poison darts inflict a small hit followed by persistent stronger damage',()=>{
  const {game,enemy}=combatTower('poison');
  const target=enemy(101,2,0);
  game.enemies=[target];
  ticks(game,3);
  assert.equal(target.hp,986);
  assert.ok(target.poison);
  const expires=target.poison.endsAt;
  game.buildings=[];
  ticks(game,poisonInterval);
  assert.equal(target.hp,971);
  ticks(game,expires-game.tick);
  assert.equal(target.hp,881);
  assert.equal(target.poison,undefined);
});

test('flame damages multiple enemies in its facing cone and misses those behind it',()=>{
  const {game,enemy}=combatTower('flame');
  const targets=[enemy(101,2,0),enemy(102,2,.5),enemy(103,-2,0),enemy(104,1,2)];
  game.enemies=targets;
  ticks(game,3);
  assert.deepEqual(targets.map(e=>e.hp),[974,974,1000,1000]);
});

test('a beam retains its original target, ramps damage, and resets on a switch',()=>{
  const {game,tower,enemy}=combatTower('beam');
  const target=enemy(101,2,0),next=enemy(102,2,1);
  game.enemies=[target];
  step(game);
  assert.equal(target.hp,983);
  game.enemies.unshift(next);
  ticks(game,16);
  assert.equal(tower.targetId,target.id);
  assert.equal(next.hp,1000);
  assert.equal(target.hp,745);
  target.hp=0;
  ticks(game,2);
  assert.equal(tower.targetId,next.id);
  assert.equal(next.hp,983);
});

test('entanglement holds a ground unit in place and corrosion applies only within its radius',()=>{
  const {game,tower,enemy}=combatTower('roots',3);
  const flying=enemy(101,2,0,{flying:true});
  const target=enemy(102,3,0,{speed:.2,armor:80});
  game.enemies=[flying,target];
  step(game);
  const position={x:target.x,y:target.y};
  assert.equal(tower.cooldown,towerReload(tower));
  assert.equal(target.rootedAt,game.tick);
  assert.equal(target.rootedUntil,game.tick+rootDuration(tower.level)+1);
  assert.equal(flying.rootedUntil,undefined);
  ticks(game,rootDuration(tower.level));
  assert.deepEqual({x:target.x,y:target.y},position);
  step(game);
  assert.notDeepEqual({x:target.x,y:target.y},position);
  game.buildings=[{...tower,type:'corrosion'},{...tower,type:'corrosion',level:1}];
  step(game);
  assert.equal(enemyStats(target).armor,12);
  game.buildings=[];
  step(game);
  assert.equal(enemyStats(target).armor,80);
});

test('Entanglement scales its target count, and a boss can only be rooted once across towers',()=>{
  for(const level of [1,2,3]){
    const {game,tower,enemy}=combatTower('roots',level);
    const boss=enemy(100,2,0,{boss:true});
    game.enemies=[boss,...[101,102,103].map(id=>enemy(id,2,0))];
    step(game);
    assert.equal(game.enemies.filter(e=>e.rootedAt===game.tick).length,rootTargets(level));
    assert.equal(tower.cooldown,towerReload(tower));
    const firstRoot=boss.rootedAt;
    ticks(game,45);
    game.buildings.push({...tower,cooldown:0});
    game.enemies=game.enemies.filter(e=>e===boss);
    ticks(game,50);
    assert.equal(boss.rootedAt,firstRoot);
  }
});

test('wave totals set the spawn spacing at every gate and ordinary waves share a speed',()=>{
  for(const [wave,count] of [[1,18],[2,30],[3,8],[5,20],[8,10],[10,1],[12,40],[13,12],[100,1]]){
    assert.equal(waveRules(wave).count,count);
    const interval=({8:14,10:13,12:12,18:9,20:8})[count]??6;
    assert.equal(waveRules(wave).spawnInterval,interval);
    for(const slots of [[0],[0,5],[0,1,2,3,4,5,6,7]]){
      const game=prepare();
      configureWaveGates(game,slots);
      command(game,0,{op:'jumpWave',wave});
      const spawnTicks=[];
      const sizes=[];
      while(game.waves[0].remaining){
        const before=game.waves[0].remaining;
        step(game);
        const spawned=before-game.waves[0].remaining;
        if(spawned){spawnTicks.push(game.tick);sizes.push(spawned);}
      }
      assert.equal(game.lineup.perGate,count);
      assert.equal(game.lineup.count,count*slots.length);
      assert.deepEqual(sizes,Array(count).fill(slots.length));
      assert.equal(spawnTicks.length,count);
      assert.deepEqual(spawnTicks,spawnTicks.map((_,i)=>1+i*interval));
      assert.ok(game.enemies.every(enemy=>enemy.boss?enemy.speed<.28:enemy.speed===.28));
      const rows=Object.values(game.waves[0].results);
      assert.deepEqual(rows.map(row=>row.slot),slots);
      assert.ok(rows.every(row=>row.spawned===count));
    }
  }
});

test('each occupied branch receives its quota and newly active branches join the current wave',()=>{
  for(const slots of [[6],[0,5],[3,7]]){
    const game=prepare();
    configureWaveGates(game,slots);
    command(game,0,{op:'jumpWave',wave:2});
    const endpoints=[];
    while(game.waves[0].remaining){
      const nextId=game.nextId;
      step(game);
      for(const enemy of game.enemies.filter(e=>e.id>=nextId)){
        endpoints.push(gates.findIndex(([x,y])=>Math.hypot(enemy.x-x,enemy.y-y)<.6));
      }
    }
    assert.equal(endpoints.length,waveRules(2,slots.length).count);
    assert.deepEqual(new Set(endpoints),new Set(slots));
    const counts=slots.map(slot=>endpoints.filter(endpoint=>endpoint===slot).length);
    assert.ok(Math.max(...counts)-Math.min(...counts)<=1);
  }
  const game=prepare();
  configureWaveGates(game,[0,4]);
  command(game,0,{op:'jumpWave',wave:2});
  step(game);
  configureWaveGates(game,[6]);
  assert.equal(game.waves[0].remaining,waveRules(2).count);
  while(game.waves[0].remaining){
    const nextId=game.nextId;
    step(game);
    for(const enemy of game.enemies.filter(e=>e.id>=nextId)){
      assert.ok(Math.hypot(enemy.x-gates[6][0],enemy.y-gates[6][1])<.6);
    }
  }
  assert.equal(Object.values(game.waves[0].results).reduce((sum,row)=>sum+row.spawned,0),waveRules(2).count+2);
  assert.equal(game.lineup.count,waveRules(2).count+2);
});

test('an in-progress save keeps its old quota when returning with the same party size',()=>{
  const game=prepare();
  configureWaveGates(game,[0]);
  command(game,0,{op:'wave'});
  const stream=game.waves[0];
  delete stream.total;
  delete stream.perGate;
  stream.remaining=3;
  game.lineup.count=4;
  configureWaveGates(game,[5]);
  assert.equal(stream.remaining,3);
  assert.equal(game.lineup.count,4);
});

test('an old boss stream fills the remaining active gates without duplicating its first boss',()=>{
  const game=prepare();
  configureWaveGates(game,[0]);
  command(game,0,{op:'jumpWave',wave:10});
  step(game);
  const stream=game.waves[0];
  stream.perGate=game.lineup.perGate=null;
  configureWaveGates(game,[0,5]);
  while(stream.remaining)step(game);
  assert.equal(stream.perGate,1);
  assert.equal(game.lineup.count,2);
  assert.deepEqual(game.enemies.map(enemy=>enemy.slot),[0,5]);
});

test('advanced tower construction requires a completed Research Center of the correct tier',()=>{
  const game=prepare();
  game.gold=30000;
  const site={x:cx+15,y:cy+11};
  const build=type=>command(game,0,{op:'build',type,x:cx+4,y:cy});
  assert.throws(()=>build('glaive'),/level 1/);
  command(game,0,{op:'build',type:'research',...site});
  assert.equal(game.gold,29400);
  assert.throws(()=>build('glaive'),/level 1/);
  ticks(game,140);
  for(const [index,types] of [['glaive'],['sniper','aura','poison'],['flame','beam'],['roots','corrosion']].entries()){
    if(index){
      const balance=game.gold;
      command(game,0,{op:'upgrade',...site});
      const research=game.buildings[0];
      assert.equal(balance-game.gold,[1200,2500,4000][index-1]);
      const duration=[50,200,450][index-1];
      assert.equal(research.upgrade.duration,duration);
      ticks(game,duration-1);
      assert.throws(()=>build(types[0]),new RegExp('level '+(index+1)));
      step(game);
      assert.equal(research.level,index+1);
    }
    for(const type of types){
      build(type);
      const tower=game.buildings.at(-1);
      assert.equal(tower.type,type);
      ticks(game,100);
      command(game,0,{op:'sell',x:tower.x,y:tower.y});
    }
  }
  assert.throws(()=>command(game,0,{op:'upgrade',...site}),/fully upgraded/);
});

test('Ballistas use the longer range, stop firing through upgrades, and resume when the tier changes',()=>{
  const game=prepare();
  const tower={type:'bolt',x:cx+5,y:cy,ready:true,level:1,cooldown:0};
  game.buildings=[tower];
  game.phase='battle';
  game.wave=1;
  game.enemies=[{id:100,kind:'sheep',x:tower.x+6,y:tower.y+.5,hp:1000,speed:0}];
  step(game);
  assert.equal(tower.firedAt,game.tick);
  const lastShot=tower.firedAt;

  command(game,0,{op:'upgrade',x:tower.x,y:tower.y});
  assert.equal(towerStats(tower,game.buildings).attacksPerSecond,0);
  ticks(game,upgradeTicks-1);
  assert.equal(tower.level,1);
  assert.equal(tower.firedAt,lastShot);
  assert.ok(tower.upgrade);
  step(game);
  assert.equal(tower.level,2);
  assert.equal(tower.upgrade,undefined);
  assert.equal(tower.firedAt,game.tick);
});

test('Siegefall builders complete upgrades, towers fire and projectiles kill enemies',()=>{
  const g=prepare();
  const [x,y]=gates[0];
  const site={x:x+3,y:y-1};
  command(g,0,{op:'build',type:'bolt',...site});
  ticks(g,240);
  command(g,0,{op:'upgrade',...site});
  ticks(g,upgradeTicks-1);
  assert.equal(g.buildings[0].level,1);
  step(g);
  assert.equal(g.buildings[0].level,2);
  assert.equal(towerStats(g.buildings[0],g.buildings).critChance,0);
  const base=towerStats(g.buildings[0],g.buildings);
  for(const level of [1,2,3]){
    const stats=towerStats(g.buildings[0],[{type:'forge',ready:true,level},{type:'forge',ready:true,level:1,owner:1}]);
    assert.equal(stats.damage,Math.round(plans.bolt.power*2.2*(1+.1*level)));
    assert.equal(stats.critChance,base.critChance);
  }
  command(g,0,{op:'wave'});
  step(g);
  assert.ok(g.shots.length);
  ticks(g,25);
  assert.ok(g.gold>startingGold-plans.bolt.cost-upgradeCost({type:'bolt',level:1}));
  assert.ok(Number.isFinite(g.buildings[0].angle));
});

test('each approach has a shared lane and two mirrored outer branches',()=>{
  for(const side of [-1,1])for(const vertical of [false,true]){
    const at=(d,o)=>terrain(cx+side*(vertical?-o:d),cy+side*(vertical?d:o));
    for(const [d,offset,r] of [[17,0,5],[52,24,10],[72,-24,7]]){
      for(let i=-r;i<=r+1;i++)assert.equal(at(d,offset+i),i===-r||i===r+1?'grass':'road');
    }
    for(let i=-4;i<=5;i++)assert.equal(at(40+i,10),i===-4||i===5?'grass':'road');
    for(let i=-6;i<=7;i++)assert.equal(at(65+i,0),i===-6||i===7?'grass':'stone');
    for(let i=-11;i<=11;i++)assert.equal(at(11,i),'road');
    for(let d=78;d<(vertical?101:105);d++){
      for(let offset=12;offset<39;offset++)assert.equal(at(d,-24-offset),at(d,-24+offset));
    }
    for(const y of [-56,8]){
      assert.equal(at(96,y),'road');
      assert.equal(at(vertical?99:103,y),'gate');
    }
    assert.equal(at(94,-24),'grass');
    assert.equal(at(78,-24),'road');
  }
});

test('each altar reserves a centered three by three patch entirely inside its lane',()=>{
  const game=prepare();
  for(const [x,y] of gates){
    assert.equal(Math.min(x,y,width-1-x,height-1-y),2);
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)assert.equal(terrain(x+dx,y+dy),'gate');
    assert.throws(()=>command(game,0,{op:'build',type:'bolt',x,y}),/spawn altars/);
  }
  assert.equal(game.buildings.length,0);
});

test('successive enemies leave a visible gap at the gate in early and late waves',()=>{
  for(const wave of [1,97]){
    const {spawnInterval}=waveRules(wave);
    const game=prepare();
    configureWaveGates(game,[0]);
    command(game,0,{op:'jumpWave',wave});
    step(game);
    assert.equal(game.enemies.length,1);
    ticks(game,spawnInterval-1);
    assert.equal(game.enemies.length,1);
    step(game);
    assert.equal(game.enemies.length,2);
    const first=game.enemies[0],second=game.enemies[1];
    const gap=Math.hypot(first.x-second.x,first.y-second.y);
    assert.ok(gap>1.4&&gap<3);
  }
});

test('the final spawn starts the countdown and the next wave can overlap',()=>{
  const g=prepare();
  configureWaveGates(g,[0]);
  command(g,0,{op:'wave'});
  step(g);
  assert.equal(g.enemies.length,1);
  assert.equal(g.nextWaveTick,undefined);
  assert.throws(()=>command(g,0,{op:'wave'}),/still running/);

  // A countdown in a save is only valid once the latest wave finishes spawning.
  g.nextWaveTick=g.tick+1;
  expandMap(g);
  assert.equal(g.nextWaveTick,undefined);
  while(g.waves[0].remaining)step(g);
  const sheep=g.enemies.slice();
  assert.equal(sheep.length,waveRules(1).count);
  assert.equal(g.nextWaveTick-g.tick,150);
  expandMap(g);
  assert.equal(g.nextWaveTick-g.tick,150);

  command(g,0,{op:'speed'});
  for(let i=0;i<74;i++)advanceFrame(g);
  assert.equal(g.nextWaveTick-g.tick,2);
  command(g,0,{op:'speed'});
  const starts=[];
  advanceFrame(g,starts);
  assert.deepEqual(starts.filter(event=>event.type==='waveStart'),[{type:'waveStart',wave:2}]);
  assert.deepEqual(g.waves.map(w=>w.wave),[1,2]);
  assert.ok(g.enemies.some(enemy=>enemy.kind==='sheep'));
  assert.equal(g.enemies.filter(e=>e.kind==='hen').length,1);
  assert.equal(g.nextWaveTick,undefined);

  for(const enemy of sheep)enemy.hp=0;
  const events=[];
  step(g,undefined,events);
  assert.deepEqual(events.filter(event=>event.type==='waveComplete'),[{type:'waveComplete',wave:1,gold:100}]);
  assert.equal(g.gold,startingGold+waveGoldBudget(1)+100);
  assert.equal(g.nextWaveTick,undefined);

  const legacy=prepare();
  legacy.tick=400;
  legacy.speed=3;
  legacy.nextWaveAt=700;
  expandMap(legacy);
  assert.equal(legacy.nextWaveTick,500);
  assert.equal(legacy.nextWaveAt,undefined);
});

test('guarded arrivals, a loss and a retry do not add gold',()=>{
  const game=prepare();
  const invader={id:100,x:cx+1.6,y:cy,kind:'sheep',hp:10};
  game.wave=1;
  game.phase='battle';
  game.lives=1;
  game.enemies=[invader];
  const events=[];
  assert.equal(game.godMode,false);
  command(game,0,{op:'godMode'});
  step(game,undefined,events);
  assert.equal(game.lives,1);
  assert.equal(game.enemies.length,0);
  assert.equal(events[0].type,'escape');
  command(game,0,{op:'godMode'});
  game.enemies=[{...invader,id:101,x:cx+1.6,arrived:false}];
  step(game,undefined,events);
  assert.equal(game.phase,'lost');
  assert.equal(game.gold,startingGold);
  command(game,0,{op:'retry'});
  assert.equal(game.gold,startingGold);
});

test('infinite gold makes purchases free and selling returns only paid gold',()=>{
  const game=prepare(),events=[];
  const ordinary={x:cx+4,y:cy},free={x:cx+6,y:cy};
  command(game,0,{op:'build',type:'bolt',...ordinary});
  assert.equal(game.infiniteGold,false);
  command(game,0,{op:'infiniteGold'});
  command(game,0,{op:'build',type:'bolt',...free});
  ticks(game,100);
  command(game,0,{op:'upgrade',...free});
  command(game,0,{op:'upgradeCastle'});
  assert.equal(game.gold,startingGold-plans.bolt.cost);
  command(game,0,{op:'infiniteGold'});
  ticks(game,upgradeTicks);
  command(game,0,{op:'sell',...free},events);
  command(game,0,{op:'sell',...ordinary},events);
  assert.deepEqual(events,[{type:'sale',...center(free),gold:0},{type:'sale',...center(ordinary),gold:plans.bolt.cost/2}]);
  assert.equal(game.gold,startingGold-plans.bolt.cost/2);
});

test('selling a Ballista refunds the owner for construction and completed upgrades',()=>{
  const game=prepare();
  const owner={id:1,x:cx+4,y:cy+2,gold:3000};
  game.builders.push(owner);
  const site={x:cx+4,y:cy};
  for(const legacy of [false,true]){
    command(game,owner.id,{op:'build',type:'bolt',...site});
    ticks(game,100);
    const [tower]=game.buildings;
    command(game,owner.id,{op:'upgrade',...site});
    ticks(game,upgradeTicks+1);
    if(legacy)delete tower.paid;
    command(game,owner.id,{op:'upgrade',...site});
    ticks(game,upgradeTicks+1);
    assert.equal(tower.level,3);
    const before=owner.gold;
    command(game,owner.id,{op:'sell',...site});
    assert.equal(owner.gold-before,385);
    assert.equal(game.gold,startingGold);
  }
});

test('canceling construction removes the plot and returns the amount paid',()=>{
  const game=prepare(),events=[];
  const site={x:cx+4,y:cy};
  command(game,0,{op:'build',type:'bolt',...site});
  assert.equal(game.gold,startingGold-plans.bolt.cost);
  command(game,0,{op:'cancelBuild',...site},events);
  assert.equal(game.gold,startingGold);
  assert.equal(game.buildings.length,0);
  assert.equal(game.builders[0].job,undefined);
  assert.deepEqual(events,[{type:'sale',...center(site),gold:plans.bolt.cost}]);
  assert.throws(()=>command(game,0,{op:'cancelBuild',...site}),/unfinished structure/);
  command(game,0,{op:'build',type:'bolt',...site});
  ticks(game,100);
  assert.throws(()=>command(game,0,{op:'cancelBuild',...site}),/unfinished structure/);
});

test('the Town Hall raises the shared tower limit and builder speed',()=>{
  const game=prepare();
  game.gold=3000;
  const hall={type:'works',x:cx+15,y:cy+11};
  const research=tech=>command(game,0,{op:'research',...hall,tech});
  assert.equal(game.towerLimit,20);
  assert.throws(()=>research('capacity'),/completed Town Hall/);
  command(game,0,{op:'build',...hall});
  assert.throws(()=>research('builderSpeed'),/completed Town Hall/);
  ticks(game,140);
  assert.ok(game.buildings[0].ready);
  const towers=[];
  for(let y=cy-10;y<cy+10;y+=2)for(let x=cx-10;x<cx+10;x+=2){
    const site={type:'bolt',x,y};
    if(buildable(site))towers.push(site);
  }
  game.buildings.push(...towers.slice(0,20));
  assert.equal(usedTowerSlots(game),20);
  assert.throws(()=>command(game,0,{op:'build',...towers[20]}),/Tower capacity reached.*Town Hall/);
  const expansion=towerLimitCost(game);
  research('capacity');
  assert.equal(game.towerLimit,20);
  ticks(game,upgradeTicks);
  assert.equal(game.towerLimit,30);
  assert.ok(towerLimitCost(game)>expansion);
  command(game,0,{op:'build',...towers[20]});
  assert.equal(usedTowerSlots(game),21);
  const firstSpeed=builderSpeed(game);
  const firstCost=builderSpeedCost(game);
  research('builderSpeed');
  ticks(game,upgradeTicks);
  const secondSpeed=builderSpeed(game),secondCost=builderSpeedCost(game);
  research('builderSpeed');
  ticks(game,upgradeTicks);
  assert.ok(firstSpeed<secondSpeed&&secondSpeed<builderSpeed(game));
  assert.equal(game.builderSpeedLevel,3);
  const builder=game.builders[0],before={x:builder.x,y:builder.y};
  command(game,0,{op:'move',x:before.x-5,y:before.y});
  step(game);
  assert.ok(Math.abs(Math.hypot(builder.x-before.x,builder.y-before.y)-builderSpeed(game))<1e-8);
  assert.equal(game.gold,3000-plans.works.cost-expansion-plans.bolt.cost-firstCost-secondCost);
  assert.throws(()=>research('builderSpeed'),/already complete/);
  command(game,0,{op:'upgrade',...hall});
  ticks(game,upgradeTicks);
  assert.equal(game.buildings[0].level,2);
});

test('Town Hall build speed preserves active progress and speeds up construction and upgrades',()=>{
  const game=prepare();
  game.gold=10000;
  const hall={type:'works',x:cx+15,y:cy+11,level:1,ready:true};
  const tower={type:'bolt',x:cx+4,y:cy,level:1,ready:true};
  const lab={type:'research',x:cx+17,y:cy+11,level:2,ready:true};
  game.buildings.push(hall,tower,lab);
  const research=()=>command(game,0,{op:'research',...hall,tech:'buildSpeed'});
  const firstPrice=buildSpeedCost(game);
  research();
  assert.equal(game.gold,10000-firstPrice);
  ticks(game,upgradeTicks-10);
  command(game,0,{op:'upgrade',...tower});
  command(game,0,{op:'upgrade',...lab});
  const plot={type:'bolt',x:cx+6,y:cy};
  Object.assign(game.builders[0],workPoint(plot));
  command(game,0,{op:'build',...plot});
  const site=game.buildings.at(-1);
  ticks(game,10);
  assert.equal(buildSpeed(game),1.5);
  assert.equal(constructionTicks(site,game.tick),9);
  assert.ok(Math.abs(upgradeProgress(tower.upgrade,game.tick)-.2)<1e-8);
  assert.equal(lab.upgrade.duration,134);
  assert.ok(Math.abs(upgradeProgress(lab.upgrade,game.tick)-.05)<1e-8);
  ticks(game,14);
  assert.equal(site.ready,true);
  assert.equal(tower.level,1);
  ticks(game,14);
  assert.equal(tower.level,2);
  for(const rate of [2,3]){
    const duration=Math.ceil(upgradeTicks/buildSpeed(game));
    research();
    ticks(game,duration);
    assert.equal(buildSpeed(game),rate);
  }
  ticks(game,Math.ceil(lab.upgrade.endsAt-game.tick)-1);
  assert.equal(lab.level,2);
  step(game);
  assert.equal(lab.level,3);
  assert.throws(research,/already complete/);
});

test('a saved upgrade can be canceled for its exact payment and only once',()=>{
  let game=prepare();
  const pos={x:cx+4,y:cy};
  command(game,0,{op:'build',type:'bolt',...pos});
  ticks(game,100);
  const gold=game.gold;
  command(game,0,{op:'upgrade',...pos});
  assert.equal(game.gold,gold-upgradeCost(game.buildings[0]));
  ticks(game,upgradeTicks-1);
  game=JSON.parse(JSON.stringify(game));
  expandMap(game);
  assert.throws(()=>command(game,0,{op:'sell',...pos}),/Cancel the current upgrade/);
  const cancel={op:'cancelUpgrade',...pos,id:game.buildings[0].upgrade.id};
  command(game,0,cancel);
  assert.equal(game.gold,gold);
  assert.throws(()=>command(game,0,cancel),/no longer in progress/);
  command(game,0,{op:'upgrade',...pos});
  assert.throws(()=>command(game,0,cancel),/no longer in progress/);
  ticks(game,upgradeTicks);
  assert.equal(game.buildings[0].level,2);
  assert.equal(game.buildings[0].paid,plans.bolt.cost+upgradeCost({type:'bolt',level:1}));
});

test('Bank research increases the shared resale refund through level five',()=>{
  const game=prepare(),events=[];
  game.wave=8;
  game.gold=10000;
  const bank={type:'bank',x:cx+13,y:cy+11};
  const second={...bank,x:bank.x+2};
  const centerSite={type:'research',x:bank.x+4,y:bank.y};
  game.builders.push({id:1,x:cx+8,y:cy,name:'Ally'});
  command(game,0,{op:'build',...bank});
  assert.throws(()=>command(game,0,{op:'build',...second}),/already have a Bank/);
  command(game,1,{op:'build',...second});
  command(game,0,{op:'build',...centerSite});
  ticks(game,180);
  assert.ok(game.buildings.every(b=>b.ready));
  assert.equal(game.buildings.find(b=>b.type==='research').level,1);
  assert.equal(resalePercent(game),50);
  for(let level=1;level<=5;level++){
    const priorGold=game.gold,price=resaleCost(game);
    command(game,0,{op:'upgradeResale',...bank});
    assert.equal(game.gold,priorGold-price);
    assert.throws(()=>command(game,1,{op:'upgradeResale',...second}),/already in progress/);
    assert.equal(resalePercent(game),40+10*level);
    ticks(game,upgradeTicks);
    assert.equal(resalePercent(game),50+10*level);
  }
  assert.throws(()=>command(game,0,{op:'upgradeResale',...bank}),/100%/);
  command(game,0,{op:'sell',...bank},events);
  command(game,0,{op:'sell',...centerSite},events);
  assert.deepEqual(events.map(event=>event.gold),[plans.bank.cost,plans.research.cost]);
  assert.equal(resalePercent(game),100);
});

test('legacy mines and extra support buildings are removed and refunded once',()=>{
  const game=prepare();
  delete game.personalGold;
  game.builders.push({id:1,name:'Ally',x:cx,y:cy});
  const mine={type:'mine',x:cx+15,y:cy+11,level:2,ready:true,paid:225,owner:1};
  const bank={type:'bank',x:mine.x+2,y:mine.y,level:1,ready:true,paid:180};
  const duplicate={...bank,x:bank.x+2,ready:false};
  game.buildings=[mine,bank,duplicate];
  expandMap(game);
  assert.deepEqual(game.buildings,[bank]);
  assert.equal(game.gold,startingGold/2+180);
  assert.equal(playerGold(game,1),startingGold/2+225);
  expandMap(game);
  assert.equal(playerGold(game,1),startingGold/2+225);
  assert.throws(()=>command(game,0,{op:'build',type:'mine',x:mine.x,y:mine.y}),/Choose a building/);
});

test('the Bank raises the shared wave payout from 100 to 500 in four upgrades',()=>{
  const game=prepare();
  game.gold=10000;
  configureWaveGates(game,[0]);
  const bank={type:'bank',x:cx+13,y:cy+11};
  const second={...bank,x:bank.x+2};
  game.builders.push({id:1,x:cx+8,y:cy,name:'Ally'});
  const upgrade=(site,id=0)=>command(game,id,{op:'upgradeWaveGold',...site});
  command(game,0,{op:'build',...bank});
  assert.throws(()=>upgrade(bank),/completed Bank/);
  command(game,1,{op:'build',...second});
  ticks(game,180);

  for(const gold of [100,200,300,400,500]){
    const before=game.gold;
    const events=[];
    command(game,0,{op:'jumpWave',wave:10});
    step(game);
    game.enemies[0].hp=0;
    step(game,undefined,events);
    ticks(game,10);
    assert.equal(game.gold,before+waveGoldBudget(10)+gold);
    assert.deepEqual(events.filter(e=>e.type==='waveComplete'),[{type:'waveComplete',wave:10,gold}]);
    assert.equal(game.completed.at(-1).completionGold,gold);
    if(gold===500)break;
    const price=waveGoldUpgradeCost(game);
    const balance=game.gold;
    upgrade(bank);
    assert.equal(game.gold,balance-price);
    assert.throws(()=>upgrade(second,1),/already in progress/);
    assert.equal(waveCompletionGold(game),gold);
    ticks(game,upgradeTicks);
    assert.equal(waveCompletionGold(game),gold+100);
  }
  assert.throws(()=>upgrade(bank),/500 gold/);
  assert.equal(resalePercent(game),50);
});

test('campaign pauses after each cleared boss and retries from the last checkpoint',()=>{
  const game=prepare();
  const finish=()=>{
    const starts=[];
    for(let t=0;t<6500&&game.phase==='battle';t++){
      for(const enemy of game.enemies)enemy.hp=0;
      step(game,undefined,starts);
    }
    return starts.filter(event=>event.type==='waveStart').map(event=>event.wave);
  };
  command(game,0,{op:'wave'});
  assert.deepEqual(finish(),[2,3,4,5,6,7,8,9,10]);
  assert.equal(game.checkpoint,10);
  assert.equal(game.phase,'prepare');
  ticks(game,750);
  assert.equal(game.wave,10);
  command(game,0,{op:'wave'});
  assert.equal(game.wave,11);
  assert.deepEqual(finish(),[12,13,14,15,16,17,18,19,20]);
  assert.equal(game.checkpoint,20);
  command(game,0,{op:'wave'});
  game.wave=24;
  game.phase='lost';
  command(game,0,{op:'retry'});
  command(game,0,{op:'wave'});
  assert.equal(game.wave,21);
  assert.deepEqual(finish(),[22,23,24,25,26,27,28,29,30]);
  for(let start=31;start<=waveCount;start+=10){
    command(game,0,{op:'wave'});
    const bosses=Array.from({length:9},(_,i)=>start+i+1);
    assert.deepEqual(finish(),bosses);
    assert.equal(game.checkpoint,start+9);
    assert.equal(game.phase,start+9===waveCount?'won':'prepare');
  }
});

test('castle upgrades increase current lives, grow in cost, and set checkpoint and retry refills',()=>{
  const game=prepare();
  game.lives=12;
  const initialCost=castleLifeCost(game);
  command(game,0,{op:'upgradeCastle'});
  assert.equal(game.lives,12);
  ticks(game,upgradeTicks);
  assert.equal(game.gold,startingGold-initialCost);
  assert.equal(game.lives,13);
  assert.equal(game.maxLives,31);
  const nextCost=castleLifeCost(game);
  assert.ok(nextCost>initialCost);
  command(game,0,{op:'upgradeCastle'});
  ticks(game,upgradeTicks);
  assert.equal(game.gold,startingGold-initialCost-nextCost);
  assert.equal(game.lives,14);
  assert.equal(game.maxLives,32);
  game.gold=0;
  assert.throws(()=>command(game,0,{op:'upgradeCastle'}),/Not enough gold/);
  assert.equal(game.maxLives,32);

  game.wave=9;
  command(game,0,{op:'wave'});
  step(game);
  assert.equal(game.lives,14);
  for(const enemy of game.enemies)enemy.hp=0;
  step(game);
  assert.equal(game.checkpoint,10);
  assert.equal(game.lives,32);
  command(game,0,{op:'wave'});
  Object.assign(game,{phase:'lost',lives:0,wave:15});
  command(game,0,{op:'retry'});
  assert.equal(game.wave,10);
  assert.equal(game.lives,32);
  assert.equal(game.maxLives,32);
});

test('older saves receive the default castle capacity without resetting current lives',()=>{
  const game=prepare();
  delete game.maxLives;
  game.lives=19;
  expandMap(game);
  assert.equal(game.maxLives,castleLives);
  assert.equal(game.lives,19);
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

test('v5 worlds retain their progress and receive credit for legacy fourth tower tiers',()=>{
  const game=prepare();
  game.mapVersion=5;
  game.phase='rest';
  game.wave=10;
  game.wait=50;
  const tower={x:cx+5,y:cy,type:'bolt',level:4,ready:true};
  game.buildings=[tower];
  expandMap(game);
  assert.equal(game.phase,'prepare');
  assert.equal(game.checkpoint,10);
  assert.equal(tower.level,3);
  assert.equal(game.gold,startingGold+310);
  assert.throws(()=>command(game,0,{op:'upgrade',x:tower.x,y:tower.y}),/fully upgraded/);
  command(game,0,{op:'wave'});
  assert.equal(game.wave,11);
});

test('redrawn bridges preserve construction jobs, shots and routes in v2 saves',()=>{
  const game=prepare();
  game.mapVersion=2;
  game.buildings=[{type:'lumber',x:42,y:49,ready:false}];
  game.builders=[{id:0,x:55,y:51,job:49*111+42,to:{x:42,y:49}}];
  game.enemies=[{x:1,y:44}];
  game.shots=[{x:45,y:49,origin:{x:42,y:49}}];
  expandMap(game);
  const [mine]=game.buildings;
  assert.ok(levelFoundation(mine));
  assert.equal(game.builders[0].job,key(mine.x,mine.y));
  assert.equal(game.builders[0].to.x,mine.x+1.85);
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
  const field=routes([]);
  for(const [x,y] of gates){
    const enemy={x,y};
    const xs=new Set(),ys=new Set();
    let diagonal=false,arrived=false;
    for(let t=0;t<1250&&!arrived;t++){
      arrived=field.move(enemy,.28);
      if(arrived)break;
      xs.add(Math.round(enemy.x));
      ys.add(Math.round(enemy.y));
      const dx=Math.abs(enemy.x-enemy.to.x),dy=Math.abs(enemy.y-enemy.to.y);
      if(Math.min(dx,dy)>.1&&Math.abs(dx-dy)>.1)diagonal=true;
      assert.notEqual(terrain(Math.round(enemy.x),Math.round(enemy.y)),'grass');
    }
    assert.ok(arrived&&diagonal&&xs.size>10&&ys.size>10);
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

test('a flying wave spawns flyers at all eight gates with ordinary castle damage',()=>{
  assert.ok(waveRules(7).flying);
  assert.ok(waveRules(15).immune);
  assert.ok(waveRules(2).count>waveRules(3).count);
  const game=prepare();
  command(game,0,{op:'jumpWave',wave:7});
  step(game);
  while(game.enemies.length<8)step(game);
  assert.equal(new Set(game.enemies.map(enemy=>enemy.slot)).size,8);
  assert.ok(game.enemies.every(enemy=>enemy.flying&&enemy.attackDamage===1));
  const field=routes([]);
  const last=game.enemies.at(-1);
  const [x,y]=gates[last.slot];
  assert.deepEqual(last.to,field.waypoint({x,y}));
});

test('flyers breach a sealed lane instead of passing through towers',()=>{
  const game=prepare();
  const [x,y]=gates[0];
  game.phase='battle';
  game.wave=7;
  game.buildings=Array.from({length:5},(_,i)=>({x:cx-19,y:cy-5+i*2,type:'aura',ready:true,level:1}));
  assert.equal(routes(game.buildings).waypoint({x,y}),undefined);
  const enemy={id:99,x,y,kind:'hawk',flying:true,hp:100,slow:0};
  game.enemies=[enemy];
  const events=[];
  while(game.phase==='battle'&&game.tick<1000){
    step(game,undefined,events);
    assert.notEqual(terrain(Math.round(enemy.x),Math.round(enemy.y)),'grass');
    assert.ok(game.buildings.every(tower=>!withinFoundation(tower,enemy,0)));
  }
  assert.equal(game.buildings.length,4);
  assert.ok(events.some(event=>event.type==='lifeLost'&&event.flying));
  assert.equal(events.filter(event=>event.type==='collapse').length,1);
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

test('Siegefall damage respects armor, magic resistance, penetration and status immunity',()=>{
  const game=prepare();
  game.wave=4;
  command(game,0,{op:'wave'});
  step(game);
  const [enemy]=game.enemies;
  assert.ok(enemy.immune);
  Object.assign(enemy,{hp:100,max:100,armor:50,magicResistance:40});
  const shot={x:enemy.x,y:enemy.y,target:enemy.id,power:20,penetration:10};
  game.shots.push({...shot,type:'bolt',damageType:'Physical'},{...shot,type:'frost',damageType:'Magic'});
  step(game);
  assert.equal(enemy.hp,enemy.max-12-14);
  assert.equal(enemy.slow,0);
  enemy.immune=false;
  game.shots.push({...shot,x:enemy.x,y:enemy.y,type:'frost',damageType:'Magic'});
  step(game);
  assert.equal(frostSlow(enemy,game.tick),.5);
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

test('the shared Siegefall lobby enrolls players, enforces lane capacity and launches the selected save',{timeout:8000},async t=>{
  const worldDirectory=mkdtempSync(join(tmpdir(),'siegefall-lobby-'));
  const server=createPartyServer({worldDirectory});
  server.http.listen(0,'127.0.0.1');
  await once(server.http,'listening');
  const url='http://127.0.0.1:'+server.http.address().port;
  const sockets=[];
  t.after(async()=>{
    sockets.forEach(socket=>socket.close());
    await server.close();
    rmSync(worldDirectory,{recursive:true,force:true});
  });
  function connect(letter,battlefield=false){
    const key=letter.repeat(64);
    const socket=io(url+(battlefield?'/wildkeep':''),{reconnection:false,ackTimeout:2000,
      auth:battlefield?{member:key}:{wildkeepMember:key}});
    sockets.push(socket);
    return socket;
  }
  const host=connect('a'),guest=connect('b'),third=connect('c');
  const {id}=await host.emitWithAck('siege-create-world',{name:'Timber Watch',player:'Host'});
  assert.ok(id);
  assert.match((await guest.emitWithAck('siege-create-world',{name:'  TIMBER WATCH ',player:'Guest'})).error,/same|already exists/);
  const spare=await host.emitWithAck('siege-create-world',{name:'Spare',player:'Host'});
  assert.match((await guest.emitWithAck('siege-delete-world',{id:spare.id})).error,/owner/);
  assert.ok((await host.emitWithAck('siege-delete-world',{id:spare.id})).ok);
  assert.ok((await guest.emitWithAck('siege-create-world',{name:'Spare',player:'Guest'})).id);
  const {code}=await host.emitWithAck('create-room',{game:'siegefall',name:'Host'});
  assert.ok(code);
  assert.ok((await host.emitWithAck('siege-select-world',{id})).ok);
  await guest.emitWithAck('join-room',{code,name:'Guest'});
  await third.emitWithAck('join-room',{code,name:'Third'});
  assert.equal((await guest.emitWithAck('siege-worlds',{})).worlds.some(world=>world.id===id),true);
  assert.ok((await host.emitWithAck('siege-lane',{lane:3,branch:1})).ok);
  assert.match((await guest.emitWithAck('siege-lane',{lane:3,branch:1})).error,/already has a player/);
  assert.ok((await guest.emitWithAck('siege-lane',{lane:3,branch:0})).ok);
  assert.match((await third.emitWithAck('siege-lane',{lane:3})).error,/two players/);
  assert.match((await host.emitWithAck('start-game',{})).error,/ready/);
  const field=connect('a',true);
  assert.match((await field.emitWithAck('order',{op:'join',id,player:'Host'})).error,/lobby/);
  for(const socket of [host,guest,third])await socket.emitWithAck('set-ready',{ready:true});
  assert.ok((await host.emitWithAck('start-game',{})).ok);
  const snapshot=once(field,'world');
  assert.equal((await field.emitWithAck('order',{op:'join',id,player:'Host'})).id,id);
  const [launched]=await snapshot;
  assert.equal(launched.game.phase,'prepare');
  assert.deepEqual(launched.game.spawnSlots,[2,3,7]);
  assert.equal((await fetch(url+'/api/rooms').then(response=>response.json())).find(room=>room.code===code).status,'playing');
  for(const [index,slot] of [[0,7],[1,3]]){
    const {x,y,lane}=launched.game.builders[index];
    assert.equal(lane,3);
    assert.deepEqual({x,y},builderStart(slot));
  }
  await field.emitWithAck('order',{op:'speed',world:id});
  await field.emitWithAck('order',{op:'leave'});
  const returning=connect('b',true);
  assert.match((await returning.emitWithAck('order',{op:'join',id,player:'Guest'})).error,/lobby/);
  const resumedRoom=await guest.emitWithAck('create-room',{game:'siegefall',name:'Guest'});
  assert.ok(resumedRoom.code);
  for(let i=0;i<7;i++)assert.ok((await guest.emitWithAck('add-bot',{})).ok);
  assert.match((await guest.emitWithAck('add-bot',{})).error,/already has/);
  assert.ok((await guest.emitWithAck('siege-select-world',{id})).ok);
  await guest.emitWithAck('set-ready',{ready:true});
  assert.ok((await guest.emitWithAck('start-game',{})).ok);
  const restored=once(returning,'world');
  assert.equal((await returning.emitWithAck('order',{op:'join',id,player:'Guest'})).id,id);
  const [resumed]=await restored;
  assert.equal(resumed.game.speed,2);
  assert.deepEqual(resumed.game.spawnSlots,[0,1,2,3,4,5,6,7]);
  const bots=resumed.game.builders.filter(b=>b.bot);
  assert.equal(bots.length,7);
  assert.deepEqual(bots.map(b=>styles[b.style].rank).sort((a,b)=>a-b),[1,2,3,4,5,6,7]);
  assert.deepEqual((await returning.emitWithAck('order',{op:'report',world:id})).reports,[]);
});

test('Siegefall pairs eight builders by approach and restores their frozen world after a restart',async t=>{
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
  const teammates=['c','d','e','f','0','1'].map(connect);
  let eightBuilders;
  for(const [i,socket] of teammates.entries()){
    const snapshot=once(socket,'world');
    await socket.emitWithAck('order',{op:'join',id,player:'Builder '+(i+3)});
    [eightBuilders]=await snapshot;
  }
  assert.deepEqual(eightBuilders.game.builders.map(({x,y})=>({x,y})),Array.from({length:8},(_,i)=>builderStart(i)));
  const rejected=await connect('2').emitWithAck('order',{op:'join',id,player:'Ninth'});
  assert.match(rejected.error,/eight builders/);
  for(const socket of teammates)await socket.emitWithAck('order',{op:'leave'});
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

test('bot mazes use the same rotated foundations and keep both branches open',()=>{
  function travel(slot,walls){
    const field=routes(walls);
    const [x,y]=gates[slot];
    const enemy={x,y};
    assert.ok(field.hasRoute(enemy));
    for(let ticks=1;ticks<320;ticks++)if(field.move(enemy,1))return ticks;
    assert.fail('Enemy failed to reach the castle');
  }
  for(const slot of [0,1,2,3]){
    const vanilla=travel(slot,[]);
    const rookie=mazeSites(slot,'scattered');
    const basic=mazeSites(slot,'rows');
    assert.deepEqual(basic.slice(0,8),[...[-4,-2,0,2].map(offset=>approachFoundation(slot,16,offset)),
      ...[4,2,0,-2].map(offset=>approachFoundation(slot,24,offset))]);
    assert.ok(travel(slot,basic)>Math.max(vanilla,travel(slot,rookie)));
    assert.ok(travel(slot,mazeSites(slot,'cross'))>travel(slot,basic));
    for(const {layout} of styles){
      const a=mazeSites(slot,layout,true),b=mazeSites(slot+4,layout,true);
      for(const site of [...a,...b])assert.ok(buildable({...site,type:'bolt'}));
      assert.ok(!a.some(site=>b.some(other=>overlaps(site,other))));
      travel(slot,[...a,...b]);
      travel(slot+4,[...a,...b]);
    }
  }
});

test('all strategies spend independently and completed waves report by spawn branch',()=>{
  const g=prepare();
  const players=styles.map(({name},style)=>({bot:true,slot:style+1,style,name}));
  seatBots(g,players);
  configureWaveGates(g,[0,1,2,3,4,5,6,7]);
  ticks(g,350);
  assert.equal(g.gold,startingGold);
  assert.equal(usedTowerSlots(g),0);
  for(const bot of g.builders.filter(b=>b.bot)){
    assert.ok(bot.gold>=0&&bot.gold<startingGold);
    assert.ok(g.buildings.some(b=>b.botSlot===bot.spawnSlot&&b.ready));
  }
  command(g,0,{op:'wave'});
  ticks(g,1000);
  const wave=g.completed.find(w=>w.wave===1);
  assert.equal(wave.rows.length,8);
  assert.equal(wave.rows.reduce((sum,row)=>sum+row.spawned,0),144);
  for(const row of wave.rows){
    assert.equal(row.spawned,18);
    assert.equal(row.kills+row.leaks,row.spawned);
    assert.equal(row.earned,row.kills*waveShare(waveGoldBudget(1),18,0));
    assert.equal(row.livesLost,row.leaks);
  }
  assert.ok(wave.rows.some(r=>Object.keys(r.damage).length));
  assert.ok(g.wave>1);
  const funds=g.builders.filter(b=>b.bot).map(b=>b.gold);
  seatBots(g,[]);
  seatBots(g,players);
  assert.deepEqual(g.builders.filter(b=>b.bot).map(b=>b.gold),funds);
});

test('prices rise by tier, and every wave increases the gold and health budgets',()=>{
  assert.deepEqual([1,2].map(level=>upgradeCost({type:'bolt',level})),[250,400]);
  for(const [type,plan] of Object.entries(plans)){
    assert.equal(plan.cost%10,0);
    if(!plan.range)continue;
    const tiers=[1,2].map(level=>upgradeCost({type,level}));
    assert.ok(plan.cost<tiers[0]&&tiers[0]<tiers[1]);
    assert.ok(tiers.every(price=>price%10===0));
  }
  for(let wave=1;wave<=waveCount;wave++){
    if(wave>1){
      assert.ok(waveGoldBudget(wave)>waveGoldBudget(wave-1));
      assert.ok(waveHealthBudget(wave)>waveHealthBudget(wave-1));
    }
  }
});

test('swarm and tank waves distribute their entire budgets independently at each gate',()=>{
  const averages=[];
  for(const wave of [2,3]){
    const game=prepare();
    configureWaveGates(game,[0,2]);
    command(game,0,{op:'jumpWave',wave});
    const stream=game.waves[0];
    const health=[0,0],count=[0,0];
    while(stream.remaining){
      step(game);
      for(const enemy of game.enemies){
        health[enemy.slot/2]+=enemy.max;
        count[enemy.slot/2]++;
        enemy.hp=0;
      }
    }
    step(game);
    assert.deepEqual(health,[waveHealthBudget(wave),waveHealthBudget(wave)]);
    assert.deepEqual(count,[stream.perGate,stream.perGate]);
    assert.deepEqual(game.completed[0].rows.map(row=>row.earned),[waveGoldBudget(wave),waveGoldBudget(wave)]);
    averages.push(health[0]/count[0]);
  }
  assert.ok(averages[1]>averages[0]*3);
});

test('a wave report is saved immediately and survives leaving and rejoining',async t=>{
  const worldDirectory=mkdtempSync(join(tmpdir(),'siege-report-'));
  const member='a'.repeat(64),id='1234567890abcdef',file=join(worldDirectory,id+'.json');
  const game=prepare();
  configureWaveGates(game,[0]);
  command(game,0,{op:'wave'});
  while(game.waves[0].remaining)step(game);
  for(const enemy of game.enemies)enemy.hp=0;
  writeFileSync(file,JSON.stringify({game,members:[member],id,name:'Reports'}));
  const server=createPartyServer({worldDirectory});
  server.http.listen(0,'127.0.0.1');
  await once(server.http,'listening');
  const socket=io('http://127.0.0.1:'+server.http.address().port+'/wildkeep',{auth:{member},ackTimeout:2000});
  t.after(async()=>{
    socket.close();
    await server.close();
    rmSync(worldDirectory,{recursive:true,force:true});
  });
  const joinWorld=()=>socket.emitWithAck('order',{op:'join',id,player:'Host'});
  assert.equal((await joinWorld()).id,id);
  const [frame]=await once(socket,'world');
  assert.ok(frame.events.some(e=>e.type==='waveComplete'));
  assert.equal(frame.game.completed,undefined);
  const saved=JSON.parse(readFileSync(file,'utf8')).reports;
  assert.equal(saved[0].rows[0].kills,18);
  assert.equal(saved[0].livesLost,0);
  assert.equal(saved[0].completionGold,100);
  await socket.emitWithAck('order',{op:'leave'});
  await joinWorld();
  const report=await socket.emitWithAck('order',{op:'report',world:id});
  assert.deepEqual(report.reports,saved);
  assert.equal(report.members,undefined);
});

test('canceling and selling bot purchases refunds the branch budget',()=>{
  const g=prepare();
  seatBots(g,[{bot:true,style:6,name:'Architect',slot:1}]);
  ticks(g,90);
  const bot=g.builders.at(-1),b=g.buildings[0];
  const pos={x:b.x,y:b.y};
  const paid=upgradeCost(b);
  bot.gold=paid;
  assert.throws(()=>command(g,0,{op:'upgrade',...pos}),/your own buildings/);
  command(g,bot.id,{op:'upgrade',...pos});
  assert.equal(bot.gold,0);
  assert.throws(()=>command(g,0,{op:'cancelUpgrade',id:b.upgrade.id,...pos}),/your own buildings/);
  command(g,bot.id,{op:'cancelUpgrade',id:b.upgrade.id,...pos});
  const before=bot.gold;
  assert.equal(before,paid);
  assert.throws(()=>command(g,0,{op:'sell',...pos}),/your own buildings/);
  command(g,bot.id,{op:'sell',...pos});
  assert.equal(bot.gold,before+plans.bolt.cost/2);
  assert.equal(g.gold,startingGold);
});

test('the Trade Center transfers gold to bots and delivers private notices to online and returning players',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'siege-trade-'));
  const id='fedcba0987654321',members=['a'.repeat(64),'b'.repeat(64)];
  const game=prepare();
  game.builders[0].name='Sender';
  game.builders.push({id:1,x:cx-6,y:cy,name:'Recipient',gold:300});
  seatBots(game,[{bot:true,style:0,name:'Rookie',slot:2}]);
  const bot=game.builders.find(builder=>builder.bot);
  bot.gold=0;
  const site={x:cx+13,y:cy+11};
  game.buildings.push({...site,type:'trade',owner:0,level:1,ready:true});
  writeFileSync(join(directory,id+'.json'),JSON.stringify({id,name:'Trade',members,game}));
  const server=createPartyServer({worldDirectory:directory});
  server.http.listen(0,'127.0.0.1');
  await once(server.http,'listening');
  const clients=members.map(member=>io('http://127.0.0.1:'+server.http.address().port+'/wildkeep',
    {auth:{member},ackTimeout:2000,reconnection:false}));
  t.after(async()=>{
    clients.forEach(client=>client.disconnect());
    await server.close();
    rmSync(directory,{recursive:true,force:true});
  });
  await Promise.all(clients.map(client=>once(client,'connect')));
  const [sender,recipient]=clients;
  const order=(client,op,data={})=>client.emitWithAck('order',{op,world:id,...data});
  const joinWorld=(client,player)=>order(client,'join',{id,player});
  const receiveGift=()=>new Promise(resolve=>{
    const onWorld=frame=>{
      if(!frame.events.some(event=>event.type==='goldReceived'))return;
      recipient.off('world',onWorld);
      resolve(frame);
    };
    recipient.on('world',onWorld);
  });
  const latest=clients.map(client=>{
    const frames=[];
    client.on('world',frame=>frames.push(frame));
    return frames;
  });
  await joinWorld(sender,'Sender');
  await joinWorld(recipient,'Recipient');
  const gift={...site,recipient:1,amount:200};
  assert.match((await order(sender,'sendGold',{...gift,amount:501})).error,/within your balance/);
  assert.match((await order(sender,'sendGold',{...gift,amount:1.5})).error,/whole gold amount/);
  assert.match((await order(sender,'sendGold',{...gift,recipient:0})).error,/another builder/);
  assert.match((await order(recipient,'sendGold',{...gift,recipient:0})).error,/your completed Trade Center/);
  const onlineGift=receiveGift();
  assert.deepEqual(await order(sender,'sendGold',gift),{});
  const online=await onlineGift;
  assert.equal(playerGold(online.game,0),300);
  assert.equal(playerGold(online.game,1),500);
  assert.deepEqual(online.events,[{type:'goldReceived',recipient:1,sender:0,name:'Sender',amount:200}]);
  assert.deepEqual(latest[0].at(-1).events,[]);
  await order(recipient,'leave');
  await order(sender,'sendGold',{...gift,amount:70});
  await order(sender,'sendGold',{...gift,amount:30});
  const saved=JSON.parse(readFileSync(join(directory,id+'.json'),'utf8'));
  assert.equal(saved.goldInbox[1][0].amount,100);
  assert.equal(playerGold(saved.game,1),600);
  const offlineGift=receiveGift();
  await joinWorld(recipient,'Recipient');
  const returning=await offlineGift;
  assert.equal(playerGold(returning.game,0),200);
  assert.equal(playerGold(returning.game,1),600);
  assert.deepEqual(returning.events,[{type:'goldReceived',recipient:1,sender:0,name:'Sender',amount:100}]);
  assert.deepEqual(await order(sender,'sendGold',{...gift,recipient:bot.id,amount:120}),{});
  const afterBotGift=JSON.parse(readFileSync(join(directory,id+'.json'),'utf8'));
  assert.equal(playerGold(afterBotGift.game,0),80);
  assert.equal(afterBotGift.goldInbox?.[bot.id],undefined);
});

test('gate bounties reach their assigned builders and the wave reward is split',()=>{
  const game=prepare();
  game.builders.push({id:1,x:cx,y:cy,name:'Ally',spawnSlot:3});
  configureWaveGates(game,[0,3],{0:0,3:1});
  command(game,0,{op:'jumpWave',wave:10});
  step(game);
  assert.equal(game.enemies.length,2);
  // A builder keeps their bounties after disconnecting during the wave.
  configureWaveGates(game,[0],{0:0});
  for(const enemy of game.enemies)enemy.hp=0;
  const events=[];
  step(game,undefined,events);
  assert.equal(playerGold(game,0),startingGold+waveGoldBudget(10)+100);
  assert.equal(playerGold(game,1),startingGold+waveGoldBudget(10));
  configureWaveGates(game,[0,3],{0:0,3:1});
  command(game,0,{op:'jumpWave',wave:10});
  step(game);
  for(const enemy of game.enemies)enemy.hp=0;
  step(game,undefined,events);
  assert.deepEqual(events.findLast(event=>event.type==='waveComplete').shares,{0:50,1:50});
});

test('an idle bot parks off the lane and starts construction as soon as a gift funds it',()=>{
  const game=prepare(),trade={type:'trade',x:cx+15,y:cy+11,ready:true,owner:0};
  game.buildings=[trade];
  seatBots(game,[{bot:true,style:0,name:'Rookie',slot:0}]);
  const bot=game.builders.find(builder=>builder.bot);
  Object.assign(bot,{gold:0,x:cx-20,y:cy});
  ticks(game,62);
  assert.equal(bot.waiting,true);
  assert.equal(bot.nextCost,plans.bolt.cost);
  assert.equal(bot.to,undefined);
  assert.equal(terrain(bot.x,bot.y),'grass');
  assert.ok(!withinFoundation(trade,bot,1));
  const events=[];
  command(game,0,{op:'sendGold',x:trade.x,y:trade.y,recipient:bot.id,amount:plans.bolt.cost},events);
  assert.equal(game.gold,startingGold-plans.bolt.cost);
  assert.deepEqual(events,[]);
  step(game);
  assert.equal(game.tick,63);
  assert.equal(game.wave,0);
  assert.equal(bot.gold,0);
  assert.ok(bot.job!=null);
  for(let i=0;i<100&&!events.length;i++)step(game,undefined,events);
  assert.deepEqual(events,[{type:'buildComplete',recipient:bot.id,name:'Ballista tower'}]);
});

test('construction and upgrade notices only reach the player who placed the order',{timeout:10000},async t=>{
  const worldDirectory=mkdtempSync(join(tmpdir(),'siege-private-events-'));
  const id='1234567890abcdef',members=['a'.repeat(64),'b'.repeat(64)];
  const game=prepare();
  game.speed=3;
  game.builders[0]={id:0,x:cx+4.5,y:cy+1.85};
  game.builders.push({id:1,x:cx-5,y:cy});
  writeFileSync(join(worldDirectory,id+'.json'),JSON.stringify({game,members,id,name:'Notices'}));
  const server=createPartyServer({worldDirectory});
  server.http.listen(0,'127.0.0.1');
  await once(server.http,'listening');
  const clients=members.map(member=>io('http://127.0.0.1:'+server.http.address().port+'/wildkeep',
    {auth:{member},ackTimeout:2000,reconnection:false}));
  t.after(async()=>{
    clients.forEach(client=>client.close());
    await server.close();
    rmSync(worldDirectory,{recursive:true,force:true});
  });
  const record=clients.map(client=>{
    const events=[];
    client.on('world',frame=>events.push(...frame.events));
    return events;
  });
  const [owner,guest]=clients;
  const order=(client,op,site)=>client.emitWithAck('order',{op,world:id,...site});
  const waitFor=(client,predicate)=>new Promise(resolve=>{
    function onWorld(frame){
      if(!predicate(frame))return;
      client.off('world',onWorld);
      resolve(frame);
    }
    client.on('world',onWorld);
  });
  await Promise.all(clients.map((client,i)=>order(client,'join',{id,player:'Builder '+i})));
  const site={type:'bolt',x:cx+4,y:cy};
  const built=clients.map(client=>waitFor(client,frame=>frame.game.buildings.some(b=>b.ready)));
  assert.equal((await order(owner,'build',site)).error,undefined);
  await Promise.all(built);
  assert.match((await order(guest,'upgrade',site)).error,/your own buildings/);
  assert.match((await order(guest,'sell',site)).error,/your own buildings/);
  const upgraded=clients.map(client=>waitFor(client,frame=>frame.game.buildings.some(b=>b.level===2)));
  assert.equal((await order(owner,'upgrade',site)).error,undefined);
  await Promise.all(upgraded);
  assert.deepEqual(record[0].map(e=>e.type),['buildComplete','upgradeComplete']);
  assert.deepEqual(record[1].map(e=>e.type),[]);
});
