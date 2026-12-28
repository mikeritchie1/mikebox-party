import {routes} from './keep-routes.js';
import {center,footprint,buildable,overlaps,waveCount,width,height,cx,cy,gates,plans,terrain,key,distance,upgradeCost,waveRules,towerStats,enemyStats,builderStats} from '../public/keep/rules.js';

export function newGame(){
  return {mapVersion:4,speed:1,phase:'lobby',lives:30,gold:410,wave:0,tick:0,nextId:1,builders:[],buildings:[],enemies:[],shots:[]};
}

export function expandMap(game){
  game.speed??=1;
  if(game.mapVersion>=4)return;
  const oldWidth=game.mapVersion===3?width:game.mapVersion===2?111:39;
  const dx=cx-Math.floor(oldWidth/2),dy=cy-(game.mapVersion===3?cy:game.mapVersion===2?49:13);
  const shift=p=>{p.x+=dx;p.y+=dy;};
  for(const item of [...game.builders,...game.buildings,...game.enemies,...game.shots]){
    shift(item);
    if(item.to)shift(item.to);
    if(item.origin)shift(item.origin);
    if(item.job!=null)item.job=key(item.job%oldWidth+dx,Math.floor(item.job/oldWidth)+dy);
  }
  // Keep existing defenses in place wherever possible. New bridges and bends
  // can cover a former build site or strand a walking unit mid-wave.
  const jobs=new Map(game.builders.filter(b=>b.job!=null).map(b=>[b.job,b]));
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
  const placed=[],origins=new Map();
  for(const b of game.buildings){
    const previous=key(b.x,b.y);
    const builder=jobs.get(key(b.x,b.y));
    function fits(x,y){
      const site={x,y};
      if(!buildable(site)||placed.some(other=>overlaps(other,site)))return false;
      if(footprint(site).some(p=>terrain(p.x,p.y)==='road')){
        const next=routes([...placed,site]);
        if(!gates.every(([a,b])=>next.waypoint({x:a,y:b})))return false;
      }
      return true;
    }
    if(!fits(b.x,b.y))Object.assign(b,nearest(b,fits));
    placed.push(b);
    origins.set(previous,center(b));
    if(builder){
      builder.job=key(b.x,b.y);
      builder.to=center(b);
    }
  }
  for(const shot of game.shots){
    if(shot.origin)shot.origin=origins.get(key(shot.origin.x,shot.origin.y))??shot.origin;
  }
  const field=routes(placed);
  for(const enemy of game.enemies){
    if(enemy.flying){
      enemy.kind=waveRules(game.wave).flyer??'bat';
      continue;
    }
    if(field.waypoint(enemy))continue;
    Object.assign(enemy,nearest(enemy,(x,y)=>terrain(x,y)==='road'&&field.waypoint({x,y})));
    delete enemy.to;
  }
  if(game.wave>=waveCount&&game.phase==='rest')game.phase='won';
  game.mapVersion=4;
}

function requireMove(condition,message){
  if(!condition)throw new Error(message);
}

const routeCache=new WeakMap();
function currentRoutes(game){
  if(!routeCache.has(game))routeCache.set(game,routes(game.buildings));
  return routeCache.get(game);
}

function place(g,builder,{type,x,y,queue}){
  requireMove(typeof type==='string'&&Object.hasOwn(plans,type)&&buildable({x,y}),'Choose a 2 by 2 area on grass or dirt. Stone lanes must stay clear.');
  requireMove(builder.job==null||queue===true,'Hold Shift to queue another building.');
  requireMove(!g.buildings.some(b=>overlaps(b,{x,y})),'That space is taken.');
  requireMove(g.gold>=plans[type].cost,'Not enough gold.');
  const site={x,y,type,level:1,ready:false,cooldown:0};
  const cells=footprint(site);
  if(cells.some(p=>terrain(p.x,p.y)==='road')){
    const field=routes([...g.buildings,site]);
    requireMove(gates.every(([a,b])=>field.waypoint({x:a,y:b})),'Leave a route from every gate.');
    for(const enemy of g.enemies){
      requireMove(enemy.flying||(!cells.some(p=>distance(p,enemy)<=.85)&&field.waypoint(enemy)),'Leave a route for passing enemies.');
    }
    routeCache.set(g,field);
  }
  g.gold-=plans[type].cost;
  g.buildings.push(site);
  if(builder.job!=null)(builder.queue??=[]).push(key(x,y));
  else{
    builder.job=key(x,y);
    builder.to=center(site);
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
    g.lives=30;
    g.gold+=120;
    g.wave--;
    g.enemies=[];
    g.shots=[];
    g.phase='prepare';
    return;
  }
  if(action.op==='jumpWave'){
    requireMove(g.phase!=='lobby'&&Number.isInteger(action.wave)&&action.wave>=1&&action.wave<=waveCount,'Choose a wave from 1 to 30.');
    g.wave=action.wave-1;
    g.enemies=[];
    g.shots=[];
    if(!g.lives)g.lives=30;
    for(const tower of g.buildings)tower.cooldown=0;
    beginWave(g);
    return;
  }
  requireMove(['prepare','battle','rest'].includes(g.phase),'Start the game first.');
  const {x,y}=action;
  switch(action.op){
    case 'speed':
      g.speed=g.speed%3+1;
      break;
    case 'wave':
      requireMove(g.phase!=='battle','A wave is already running.');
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
        g.buildings.splice(g.buildings.indexOf(b),1);
        routeCache.delete(g);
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

function beginWave(g){
  g.phase='battle';
  g.wave++;
  g.lineup=waveRules(g.wave);
  g.remaining=g.lineup.count;
  g.spawnIn=0;
}

function spawn(g){
  const lineup=g.lineup;
  const index=(lineup?.count??8+g.wave*2)-g.remaining;
  const [x,y]=gates[(index+g.wave-1)%Math.min(4,g.wave)];
  const kind=lineup?.flyer??(lineup?.boss?'ogre':({Tank:'ogre',Haste:'wolf',Swarm:'goblin'}[lineup?.style]??
    (g.wave>=3&&g.remaining%5===0?'ogre':g.wave>=2&&index%3===0?'wolf':'goblin')));
  const multiplier={ogre:2.6,wolf:.8,goblin:1,bat:.75,wyvern:1.16,raven:.92,drake:1.3}[kind];
  const healthScale=lineup?.boss?9:({Swarm:.53,Tank:1.65,Haste:.76}[lineup?.style]??1);
  const hp=Math.round((24+g.wave*8)*1.095**(g.wave-1)*multiplier*healthScale);
  const stats=enemyStats({kind});
  g.enemies.push({id:g.nextId++,kind,x,y,to:{x,y},hp,max:hp,slow:0,
    boss:!!lineup?.boss,flying:!!lineup?.flying,immune:!!lineup?.immune,
    attackDamage:lineup?.boss?5:1,
    speed:stats.speed*(lineup?.boss ? .86 : ({Swarm:1.15,Tank:.84,Haste:1.25}[lineup?.style]??1)),
    armor:lineup?.boss?40:({ogre:27,wolf:8,goblin:12}[kind]),
    magicResistance:lineup?.boss?35:({ogre:15,wolf:12,goblin:6}[kind])});
  g.remaining--;
  g.spawnIn=Math.max(4,12-Math.floor(g.wave/2));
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

function fight(g,sounds){
  for(const tower of g.buildings){
    const plan=plans[tower.type];
    if(!tower.ready||!plan.range)continue;
    const stats=towerStats(tower,g.buildings);
    const origin=center(tower);
    const target=g.enemies.find(e=>e.hp>0&&distance(e,origin)<=stats.range);
    if(target)tower.angle=Math.atan2(target.y-origin.y,target.x-origin.x);
    if(tower.cooldown>0)tower.cooldown--;
    if(!target||tower.cooldown)continue;
    tower.cooldown=plan.reload;
    const critical=stats.critChance>0&&Math.random()*100<stats.critChance;
    sounds?.add(tower.type);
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
    sounds?.add(shot.type+'-hit');
    hit(target,shot);
    if(shot.type==='frost'&&!target.immune)target.slow=22;
    if(shot.type==='cannon'){
      for(const e of g.enemies)if(e!==target&&e.flying===target.flying&&distance(target,e)<1.6)hit(e,shot,.65);
    }
    return false;
  });
  g.enemies=g.enemies.filter(enemy=>{
    if(enemy.hp>0)return true;
    sounds?.add('death');
    g.gold+=5;
    return false;
  });
}

// Run whole simulation ticks so fast play preserves targeting, collisions and cooldowns.
export function advanceFrame(game){
  const sounds=new Set();
  for(let i=0;i<game.speed;i++)step(game,sounds);
  return [...sounds];
}

export function step(g,sounds){
  if(g.phase==='lobby'||g.phase==='lost'||g.phase==='won')return;
  g.tick++;
  for(const builder of g.builders){
    if(!builder.to||!advance(builder,builderStats.speed))continue;
    delete builder.to;
    if(builder.job!=null){
      const site=g.buildings.find(b=>key(b.x,b.y)===builder.job);
      site.ready=true;
      sounds?.add('build');
      if(builder.queue?.length){
        builder.job=builder.queue.shift();
        builder.to=center(g.buildings.find(b=>key(b.x,b.y)===builder.job));
      }else{
        builder.to={x:site.x+.5,y:site.y+(site.y<cy?2:-1)};
        delete builder.job;
      }
    }
  }
  if(g.phase==='rest'&&--g.wait<=0)beginWave(g);
  if(g.phase!=='battle')return;
  if(g.remaining&&g.spawnIn--<=0)spawn(g);
  const field=currentRoutes(g);
  for(const enemy of g.enemies){
    const stats=enemyStats(enemy);
    const speed=enemy.slow>0&&!enemy.immune?stats.speed/2:stats.speed;
    if(enemy.flying)enemy.to={x:cx,y:cy};
    const arrived=enemy.flying?advance(enemy,speed):field.move(enemy,speed);
    if(enemy.slow>0)enemy.slow--;
    if(arrived){
      enemy.arrived=true;
      g.lives=Math.max(0,g.lives-stats.attackDamage);
      if(!g.lives){g.phase='lost';break;}
    }
  }
  g.enemies=g.enemies.filter(e=>!e.arrived);
  if(g.phase==='lost')return;
  fight(g,sounds);
  if(!g.remaining&&!g.enemies.length){
    g.phase=g.wave>=waveCount?'won':'rest';
    g.shots=[];
    g.wait=180;
    g.gold+=60+g.buildings.reduce((n,b)=>n+(b.ready&&b.type==='mine'?35*b.level:0),0);
  }
}
