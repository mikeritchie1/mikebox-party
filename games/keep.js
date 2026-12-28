import {routes} from './keep-routes.js';
import {withinFoundation,covers,buildTicks,center,footprint,buildable,overlaps,waveCount,width,height,cx,cy,gates,plans,terrain,key,distance,upgradeCost,waveRules,towerStats,enemyStats,builderStats,castleLives} from '../public/keep/rules.js';

export function newGame(){
  return {mapVersion:5,waves:[],speed:1,phase:'lobby',lives:castleLives,gold:410,wave:0,tick:0,nextId:1,builders:[],buildings:[],enemies:[],shots:[]};
}

function nearest(p,valid){
  let best,minimum=Infinity;
  const ox=Math.round(p.x),oy=Math.round(p.y);
  for(let r=0;r<=Math.max(width,height)&&r<=minimum+.5;r++){
    for(let i=-r;i<=r;i++){
      for(const [x,y] of [[ox+i,oy-r],[ox+i,oy+r],[ox-r,oy+i],[ox+r,oy+i]]){
        if(x<0||x>=width||y<0||y>=height)continue;
        const d=Math.hypot(x-p.x,y-p.y);
        if(d<minimum&&valid(x,y)){
          minimum=d;
          best={x,y};
        }
      }
    }
  }
  return best;
}

export function expandMap(game){
  game.speed??=1;
  if(game.mapVersion>=5)return;
  const oldWidth=game.mapVersion>=3?139:game.mapVersion===2?111:39;
  const dx=cx-Math.floor(oldWidth/2),dy=cy-(game.mapVersion>=3?65:game.mapVersion===2?49:13);
  const shift=p=>{p.x+=dx;p.y+=dy;};
  const rekey=id=>key(id%oldWidth+dx,Math.floor(id/oldWidth)+dy);
  for(const item of [...game.builders,...game.buildings,...game.enemies,...game.shots]){
    shift(item);
    if(item.to)shift(item.to);
    if(item.origin)shift(item.origin);
    if(item.job!=null)item.job=rekey(item.job);
    if(item.queue)item.queue=item.queue.map(rekey);
  }
  // Keep existing defenses in place wherever possible. New bridges and bends
  // can cover a former build site or strand a walking unit mid-wave.
  const jobs=new Map(game.builders.filter(b=>b.job!=null).map(b=>[b.job,b]));
  const placed=[],origins=new Map(),relocated=new Map();
  for(const b of game.buildings){
    const previous=key(b.x,b.y);
    const builder=jobs.get(key(b.x,b.y));
    function fits(x,y){
      const site={x,y};
      if(!buildable(site)||placed.some(other=>overlaps(other,site)))return false;
      return true;
    }
    if(!fits(b.x,b.y))Object.assign(b,nearest(b,fits));
    placed.push(b);
    origins.set(previous,center(b));
    relocated.set(previous,key(b.x,b.y));
    if(builder){
      builder.job=key(b.x,b.y);
      builder.to=workPoint(b);
    }
  }
  for(const builder of game.builders)if(builder.queue)builder.queue=builder.queue.map(id=>relocated.get(id));
  for(const shot of game.shots){
    if(shot.origin)shot.origin=origins.get(key(Math.floor(shot.origin.x),Math.floor(shot.origin.y)))??shot.origin;
  }
  game.wave=Math.min(game.wave,waveCount);
  game.waves=[];
  if(game.phase==='battle'||game.phase==='lost'){
    game.lineup=waveRules(game.wave);
    game.waves.push({id:game.nextId++,wave:game.wave,remaining:game.remaining??0,spawnIn:game.spawnIn??0});
  }
  delete game.remaining;
  delete game.spawnIn;
  for(const enemy of game.enemies){
    if(game.waves.length){
      enemy.waveId=game.waves[0].id;
      enemy.kind=game.lineup.kind;
    }
    if(enemy.flying){
      continue;
    }
    if(terrain(Math.round(enemy.x),Math.round(enemy.y))!=='grass'&&!placed.some(b=>covers(b,Math.round(enemy.x),Math.round(enemy.y))))continue;
    Object.assign(enemy,nearest(enemy,(x,y)=>terrain(x,y)==='road'&&!placed.some(b=>covers(b,x,y))));
    delete enemy.to;
  }
  if(game.phase!=='battle')for(const tower of game.buildings)tower.cooldown=0;
  if(game.wave>=waveCount&&game.phase==='rest')game.phase='won';
  game.mapVersion=5;
}

function requireMove(condition,message){
  if(!condition)throw new Error(message);
}

const routeCache=new WeakMap();
let airRoutes;
function currentRoutes(game){
  if(!routeCache.has(game))routeCache.set(game,routes(game.buildings));
  return routeCache.get(game);
}

function workPoint(site){
  return {x:site.x+.5,y:site.y+1.85<height?site.y+1.85:site.y-.85};
}

function place(g,builder,{type,x,y,queue}){
  requireMove(typeof type==='string'&&Object.hasOwn(plans,type)&&buildable({x,y}),'Choose a level 2 by 2 area entirely on grass or dirt. Stone lanes must stay clear.');
  requireMove(builder.job==null||queue===true,'Hold Shift to queue another building.');
  requireMove(!g.buildings.some(b=>overlaps(b,{x,y})),'That space is taken.');
  requireMove(g.gold>=plans[type].cost,'Not enough gold.');
  const site={x,y,type,level:1,ready:false,cooldown:0};
  const cells=footprint(site);
  if(cells.some(p=>terrain(p.x,p.y)==='road')){
    for(const enemy of g.enemies){
      requireMove(enemy.flying||(!withinFoundation(site,enemy)),'Leave a route for passing enemies.');
    }
    routeCache.delete(g);
  }
  g.gold-=plans[type].cost;
  g.buildings.push(site);
  if(builder.job!=null)(builder.queue??=[]).push(key(x,y));
  else{
    builder.job=key(x,y);
    builder.to=workPoint(site);
  }
}

function removeBuilding(g,building){
  const id=key(building.x,building.y);
  g.buildings.splice(g.buildings.indexOf(building),1);
  routeCache.delete(g);
  for(const builder of g.builders){
    if(builder.queue)builder.queue=builder.queue.filter(queued=>queued!==id);
    if(builder.job!==id)continue;
    delete builder.job;
    delete builder.to;
    if(builder.queue?.length){
      builder.job=builder.queue.shift();
      builder.to=workPoint(g.buildings.find(b=>key(b.x,b.y)===builder.job));
    }
  }
}

export function command(g,id,action){
  const builder=g.builders.find(p=>p.id===id);
  requireMove(builder,'Join the world first.');
  if(action.op==='start'){
    requireMove(g.phase==='lobby','Already started.');
    g.phase='prepare';
    return;
  }
  if(action.op==='retry'){
    requireMove(g.phase==='lost','The castle still stands.');
    g.lives=castleLives;
    g.gold+=120;
    for(const tower of g.buildings)tower.cooldown=0;
    g.wave--;
    g.waves=[];
    g.enemies=[];
    g.shots=[];
    g.phase='prepare';
    return;
  }
  if(action.op==='jumpWave'){
    requireMove(g.phase!=='lobby'&&Number.isInteger(action.wave)&&action.wave>=1&&action.wave<=waveCount,'Choose a wave from 1 to 30.');
    if(g.phase==='lost')g.lives=castleLives;
    beginWave(g,action.wave);
    return;
  }
  requireMove(['prepare','battle','rest'].includes(g.phase),'Start the game first.');
  const {x,y}=action;
  switch(action.op){
    case 'speed':
      g.speed=g.speed%3+1;
      break;
    case 'wave':
      requireMove(g.wave<waveCount,'Choose a wave from the wave menu.');
      beginWave(g);
      break;
    case 'move':
      requireMove(builder.job==null,'Finish construction first.');
      requireMove(Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&x<width&&y>=0&&y<height,'Choose a point on the map.');
      builder.to={x,y};
      break;
    case 'build':
      place(g,builder,action);
      break;
    case 'upgrade':
    case 'sell': {
      const b=g.buildings.find(item=>item.x===x&&item.y===y);
      requireMove(b?.ready,'Choose a completed structure.');
      if(action.op==='sell'){
        g.gold+=Math.floor(plans[b.type].cost*.7);
        removeBuilding(g,b);
      }else{
        requireMove(b.level<4&&g.gold>=upgradeCost(b),'Check your gold and upgrade level.');
        g.gold-=upgradeCost(b);
        b.level++;
      }
      break;
    }
    default: throw new Error('Unknown order.');
  }
}

function beginWave(g,wave=g.wave+1){
  g.phase='battle';
  g.wave=wave;
  g.lineup=waveRules(wave);
  g.waves.push({id:g.nextId++,wave,remaining:g.lineup.count,spawnIn:0});
}

function spawn(g,stream){
  const {wave}=stream;
  const {kind,count,boss,style,flying,immune}=waveRules(wave);
  const index=count-stream.remaining;
  const [x,y]=gates[(index+wave-1)%Math.min(4,wave)];
  const healthScale=boss?15:({Swarm:.65,Tank:1.65,Haste:.86}[style]??1);
  const hp=Math.round((24+wave*2)*1.095**(wave-1)*healthScale);
  const tier=Math.floor((wave-1)/10);
  g.enemies.push({id:g.nextId++,waveId:stream.id,kind,x,y,to:{x,y},hp,max:hp,slow:0,
    boss,flying,immune,attackDamage:1,
    speed:enemyStats({kind}).speed*(boss ? .86 : ({Swarm:1.15,Tank:.84,Haste:1.25}[style]??1)),
    armor:boss?40:5+tier*8+(style==='Tank'?9:0),
    magicResistance:boss?35:4+tier*6});
  stream.remaining--;
  stream.spawnIn=Math.max(4,12-Math.floor(wave/2));
}

function advance(unit,speed){
  const d=distance(unit,unit.to);
  if(d<=speed){
    Object.assign(unit,unit.to);
    return true;
  }
  unit.x+=(unit.to.x-unit.x)*speed/d;
  unit.y+=(unit.to.y-unit.y)*speed/d;
  return false;
}

function hit(enemy,shot,scale=1){
  const stats=enemyStats(enemy);
  const resistance=shot.damageType==='Magic'?stats.magicResistance:stats.armor;
  const reduction=Math.min(100,Math.max(0,resistance-(shot.penetration??0)))/100;
  enemy.hp-=Math.round(shot.power*scale*(1-reduction));
}

function fight(g,sounds,events){
  for(const tower of g.buildings){
    const plan=plans[tower.type];
    if(!tower.ready||!plan.range)continue;
    const stats=towerStats(tower,g.buildings);
    const origin=center(tower);
    const target=g.enemies.find(e=>e.hp>0&&distance(e,origin)<=stats.range);
    if(target)tower.angle=Math.atan2(target.y-origin.y,target.x-origin.x);
    if(!target||tower.cooldown)continue;
    tower.cooldown=plan.reload;
    tower.firedAt=g.tick;
    const critical=stats.critChance>0&&Math.random()*100<stats.critChance;
    sounds?.push({name:tower.type,...origin,lift:.9});
    g.shots.push({id:g.nextId++,...origin,origin,type:tower.type,target:target.id,
      damageType:stats.damageType,penetration:stats.armorPenetration+stats.magicPenetration,
      power:Math.round(stats.damage*(critical?stats.critMultiplier:1))});
  }
  g.shots=g.shots.filter(shot=>{
    const target=g.enemies.find(e=>e.id===shot.target);
    if(!target)return false;
    if(distance(shot,target)>.85){
      const d=distance(shot,target);
      shot.x+=(target.x-shot.x)*.85/d;
      shot.y+=(target.y-shot.y)*.85/d;
      return true;
    }
    sounds?.push({name:shot.type+'-hit',x:target.x,y:target.y,flying:target.flying});
    hit(target,shot);
    if(shot.type==='frost'&&!target.immune)target.slow=22;
    if(shot.type==='cannon'){
      for(const e of g.enemies)if(e!==target&&e.flying===target.flying&&distance(target,e)<1.6)hit(e,shot,.65);
    }
    return false;
  });
  g.enemies=g.enemies.filter(enemy=>{
    if(enemy.hp>0)return true;
    events?.push({type:'death',x:enemy.x,y:enemy.y,flying:enemy.flying,boss:enemy.boss});
    g.gold+=5;
    return false;
  });
}

// Run whole simulation ticks so fast play preserves targeting, collisions and cooldowns.
export function advanceFrame(game,events){
  const sounds=[];
  for(let i=0;i<game.speed;i++)step(game,sounds,events);
  return sounds;
}

export function step(g,sounds,events){
  if(g.phase==='lobby'||g.phase==='lost'||g.phase==='won')return;
  g.tick++;
  for(const tower of g.buildings)if(tower.cooldown>0)tower.cooldown--;
  for(const builder of g.builders){
    if(builder.to){
      if(!advance(builder,builderStats.speed))continue;
      delete builder.to;
      if(builder.job!=null){
        g.buildings.find(b=>key(b.x,b.y)===builder.job).startedAt=g.tick;
        continue;
      }
    }
    if(builder.job!=null){
      const site=g.buildings.find(b=>key(b.x,b.y)===builder.job);
      if(g.tick-site.startedAt<buildTicks)continue;
      site.ready=true;
      delete site.startedAt;
      sounds?.push({name:'build',...center(site),lift:.75});
      if(builder.queue?.length){
        builder.job=builder.queue.shift();
        builder.to=workPoint(g.buildings.find(b=>key(b.x,b.y)===builder.job));
      }else{
        delete builder.job;
      }
    }
  }
  if(g.phase==='rest'&&--g.wait<=0){
    beginWave(g);
    events?.push({type:'waveStart',wave:g.wave});
  }
  if(g.phase!=='battle')return;
  for(const stream of g.waves)if(stream.remaining&&stream.spawnIn--<=0)spawn(g,stream);
  for(const enemy of g.enemies){
    const stats=enemyStats(enemy);
    const speed=enemy.slow>0&&!enemy.immune?stats.speed/2:stats.speed;
    let arrived=false;
    if(enemy.flying){
      airRoutes??=routes([]);
      if(!airRoutes.hasRoute(enemy)){
        // Older saves may have a flyer mid-flight above a raised bank.
        Object.assign(enemy,nearest(enemy,(x,y)=>terrain(x,y)!=='grass'&&airRoutes.waypoint({x,y})));
      }
      arrived=airRoutes.move(enemy,speed);
    }else{
      const field=currentRoutes(g);
      if(field.hasRoute(enemy))arrived=field.move(enemy,speed);
      else{
        const building=field.advanceBlocked(enemy,speed);
        if(building){
          removeBuilding(g,building);
          events?.push({type:'collapse',...center(building)});
        }
      }
    }
    if(enemy.slow>0)enemy.slow--;
    if(arrived){
      enemy.arrived=true;
      g.lives--;
      events?.push({type:'lifeLost',x:enemy.x,y:enemy.y,flying:enemy.flying});
      if(!g.lives){g.phase='lost';break;}
    }
  }
  g.enemies=g.enemies.filter(e=>!e.arrived);
  if(g.phase==='lost')return;
  fight(g,sounds,events);
  const alive=new Set(g.enemies.map(enemy=>enemy.waveId));
  g.waves=g.waves.filter(stream=>{
    if(stream.remaining||alive.has(stream.id))return true;
    events?.push({type:'waveComplete',wave:stream.wave});
    g.gold+=60+g.buildings.reduce((n,b)=>n+(b.ready&&b.type==='mine'?35*b.level:0),0);
    return false;
  });
  if(!g.waves.length&&!g.enemies.length){
    g.phase=g.wave>=waveCount?'won':'rest';
    g.shots=[];
    g.wait=180;
    for(const tower of g.buildings)tower.cooldown=0;
  }
}
