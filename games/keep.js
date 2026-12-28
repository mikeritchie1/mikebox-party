import {width,height,cx,cy,gates,plans,ground,terrain,key,distance,upgradeCost,range} from '../public/keep/rules.js';

export function newGame(){
  return {mapVersion:2,phase:'lobby',lives:30,gold:410,wave:0,tick:0,nextId:1,builders:[],buildings:[],enemies:[],shots:[]};
}

export function expandMap(game){
  if(game.mapVersion)return;
  for(const item of [...game.builders,...game.buildings,...game.enemies,...game.shots]){
    item.x+=cx-19;
    item.y+=cy-13;
    if(item.to){
      item.to.x+=cx-19;
      item.to.y+=cy-13;
    }
    if(item.job!=null)item.job=key(item.job%39+cx-19,Math.floor(item.job/39)+cy-13);
  }
  game.mapVersion=2;
}

function requireMove(condition,message){
  if(!condition)throw new Error(message);
}

// A reverse breadth-first search gives all four lanes a common distance field.
function routes(buildings){
  const blocked=new Set(buildings.map(b=>key(b.x,b.y)));
  const queue=[{x:cx,y:cy}],field=new Map([[key(cx,cy),0]]);
  for(const {x,y} of queue){
    const steps=field.get(key(x,y))+1;
    for(const [a,b] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]){
      const id=key(a,b);
      if(a<0||b<0||a>=width||b>=height||blocked.has(id)||field.has(id)||terrain(a,b)==='grass')continue;
      field.set(id,steps);
      queue.push({x:a,y:b});
    }
  }
  return field;
}

const routeCache=new WeakMap();
function currentRoutes(game){
  if(!routeCache.has(game))routeCache.set(game,routes(game.buildings));
  return routeCache.get(game);
}

function place(g,builder,{type,x,y}){
  requireMove(typeof type==='string'&&Object.hasOwn(plans,type)&&ground(x,y),'Build on grass or dirt. Stone lanes must stay clear.');
  requireMove(builder.job==null,'Finish construction first.');
  requireMove(!g.buildings.some(b=>b.x===x&&b.y===y),'That space is taken.');
  requireMove(g.gold>=plans[type].cost,'Not enough gold.');
  const site={x,y,type,level:1,ready:false,cooldown:0};
  if(terrain(x,y)==='road'){
    const field=routes([...g.buildings,site]);
    requireMove(gates.every(([a,b])=>field.has(key(a,b))),'Leave a route from every gate.');
    for(const enemy of g.enemies){
      requireMove(distance(enemy,site)>.85&&field.has(key(enemy.to.x,enemy.to.y)),'Leave a route for passing enemies.');
    }
  }
  g.gold-=plans[type].cost;
  g.buildings.push(site);
  routeCache.delete(g);
  builder.job=key(x,y);
  builder.to={x,y};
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
  requireMove(['prepare','battle','rest'].includes(g.phase),'Start the game first.');
  const {x,y}=action;
  switch(action.op){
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
  g.remaining=8+g.wave*2;
  g.spawnIn=0;
}

function spawn(g){
  const index=8+g.wave*2-g.remaining;
  const [x,y]=gates[(index+g.wave-1)%Math.min(4,g.wave)];
  const kind=g.wave>=3&&g.remaining%5===0?'ogre':g.wave>=2&&index%3===0?'wolf':'goblin';
  const multiplier={ogre:2.6,wolf:.8,goblin:1}[kind];
  const hp=Math.round((24+g.wave*8)*1.095**(g.wave-1)*multiplier);
  g.enemies.push({id:g.nextId++,kind,x,y,to:{x,y},hp,max:hp,slow:0});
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

function fight(g){
  const bonus=g.buildings.reduce((n,b)=>n+(b.ready&&b.type==='forge' ? .15*b.level : 0),1);
  for(const tower of g.buildings){
    const plan=plans[tower.type];
    if(!tower.ready||!plan.range)continue;
    const target=g.enemies.find(e=>distance(e,tower)<=range(tower));
    if(target)tower.angle=Math.atan2(target.y-tower.y,target.x-tower.x);
    if(tower.cooldown>0)tower.cooldown--;
    if(!target||tower.cooldown)continue;
    tower.cooldown=plan.reload;
    g.shots.push({id:g.nextId++,x:tower.x,y:tower.y,type:tower.type,target:target.id,
      power:Math.round(plan.power*bonus*(1+.75*(tower.level-1)))});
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
    target.hp-=shot.power;
    if(shot.type==='frost')target.slow=22;
    if(shot.type==='cannon'){
      for(const e of g.enemies)if(e!==target&&distance(target,e)<1.6)e.hp-=Math.round(shot.power*.65);
    }
    return false;
  });
  g.enemies=g.enemies.filter(enemy=>{
    if(enemy.hp>0)return true;
    g.gold+=5;
    return false;
  });
}

// Ten simulation ticks per second. All deadlines use simulation time so empty worlds freeze.
export function step(g){
  if(g.phase==='lobby'||g.phase==='lost')return;
  g.tick++;
  for(const builder of g.builders){
    if(!builder.to||!advance(builder,.52))continue;
    delete builder.to;
    if(builder.job!=null){
      const site=g.buildings.find(b=>key(b.x,b.y)===builder.job);
      site.ready=true;
      builder.to={x:site.x,y:site.y+(site.y<cy?1.15:-1.15)};
      delete builder.job;
    }
  }
  if(g.phase==='rest'&&--g.wait<=0)beginWave(g);
  if(g.phase!=='battle')return;
  if(g.remaining&&g.spawnIn--<=0)spawn(g);
  const field=currentRoutes(g);
  for(const enemy of g.enemies){
    const speed={wolf:.36,ogre:.17,goblin:.26}[enemy.kind];
    if(!advance(enemy,enemy.slow>0?speed/2:speed)){
      if(enemy.slow>0)enemy.slow--;
      continue;
    }
    const {x,y}=enemy;
    if(terrain(x,y)==='keep'){
      enemy.arrived=true;
      g.lives--;
      if(!g.lives){g.phase='lost';break;}
      continue;
    }
    const next=field.get(key(x,y))-1;
    enemy.to=[{x:x+1,y},{x:x-1,y},{x,y:y+1},{x,y:y-1}].find(p=>
      p.x>=0&&p.x<width&&field.get(key(p.x,p.y))===next);
  }
  g.enemies=g.enemies.filter(e=>!e.arrived);
  if(g.phase==='lost')return;
  fight(g);
  if(!g.remaining&&!g.enemies.length){
    g.phase='rest';
    g.shots=[];
    g.wait=180;
    g.gold+=60+g.buildings.reduce((n,b)=>n+(b.ready&&b.type==='mine'?35*b.level:0),0);
  }
}
