import {width,height,cx,cy,key,footprint,terrain,distance} from '../public/keep/rules.js';

// Expand walls by a unit's half width, leaving room to run through a one-tile gap.
const margin=.24;
const half=.5+margin;
const epsilon=1e-8;

function visible(a,b,walls){
  const dx=b.x-a.x,dy=b.y-a.y;
  for(const wall of walls){
    if(Math.max(a.x,b.x)<=wall.left||Math.min(a.x,b.x)>=wall.right||
       Math.max(a.y,b.y)<=wall.top||Math.min(a.y,b.y)>=wall.bottom)continue;
    // Intersect the open intervals where the segment is inside both wall slabs.
    const enterX=dx?((dx>0?wall.left:wall.right)-a.x)/dx:0;
    const exitX=dx?((dx>0?wall.right:wall.left)-a.x)/dx:1;
    const enterY=dy?((dy>0?wall.top:wall.bottom)-a.y)/dy:0;
    const exitY=dy?((dy>0?wall.bottom:wall.top)-a.y)/dy:1;
    if(Math.max(0,enterX,enterY)+epsilon<Math.min(1,exitX,exitY))return false;
  }
  return true;
}

export function castleContact(p){
  return {x:Math.max(cx-1.5,Math.min(cx+1.5,p.x)),y:Math.max(cy-1.5,Math.min(cy+1.5,p.y))};
}

// Find a route through a blockade while preferring open tiles. Each step is
// cardinal so a diagonal seam can't count as a gap between foundations.
function breachField(buildings){
  const owners=new Map();
  for(const building of buildings)for(const {x,y} of footprint(building))owners.set(key(x,y),building);
  const start=key(cx,cy);
  const costs=new Map([[start,0]]),next=new Map();
  const queue=[[start]];
  for(let cost=0;cost<queue.length;cost++){
    for(const id of queue[cost]??[]){
      if(costs.get(id)!==cost)continue;
      const x=id%width,y=Math.floor(id/width);
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const nx=x+dx,ny=y+dy;
        if(terrain(nx,ny)==='grass')continue;
        const neighbor=key(nx,ny);
        const owner=owners.get(id);
        const total=cost+1+(owner&&owner!==owners.get(neighbor)?100:0);
        if(total>=(costs.get(neighbor)??Infinity))continue;
        costs.set(neighbor,total);
        next.set(neighbor,{x,y,building:owner});
        (queue[total]??=[]).push(neighbor);
      }
    }
  }
  const targets=new WeakMap();
  return (enemy,speed)=>{
    const x=Math.round(enemy.x),y=Math.round(enemy.y);
    let target=targets.get(enemy);
    if(!target){
      const nextTile=next.get(key(x,y));
      if(!nextTile)return;
      // Approach the current tile center before making the cardinal turn.
      if(distance(enemy,{x,y})>1e-6)target={x,y};
      else if(nextTile.building){
        target={x:x+(nextTile.x-x)*(.5-margin),y:y+(nextTile.y-y)*(.5-margin),building:nextTile.building};
      }else target=nextTile;
      targets.set(enemy,target);
    }
    enemy.to={x:target.x,y:target.y};
    const length=distance(enemy,target);
    if(length>speed){
      enemy.x+=(target.x-enemy.x)*speed/length;
      enemy.y+=(target.y-enemy.y)*speed/length;
      return;
    }
    Object.assign(enemy,enemy.to);
    targets.delete(enemy);
    return target.building;
  };
}

export function routes(buildings){
  const occupied=new Set(buildings.flatMap(footprint).map(b=>key(b.x,b.y)));
  const blocked=(x,y)=>terrain(x,y)==='grass'||occupied.has(key(x,y));
  const corners=[],walls=[];
  // Collect wall runs and the convex corners where a taut path can change direction.
  for(let y=0;y<height;y++){
    for(let x=0;x<width;x++){
      if(!blocked(x,y))continue;
      if(x===0||!blocked(x-1,y))walls.push({left:x-half,top:y-half,bottom:y+half});
      walls.at(-1).right=x+half;
      for(const dx of [-1,1]){
        if(blocked(x+dx,y))continue;
        for(const dy of [-1,1]){
          if(!blocked(x,y+dy)&&!blocked(x+dx,y+dy))corners.push({x:x+dx*half,y:y+dy*half});
        }
      }
    }
  }
  function direct(p){
    const goal=castleContact(p);
    if(visible(p,goal,walls))return goal;
  }

  // Reverse Dijkstra on the visibility graph. Share the result across all waves.
  const costs=new Map(),next=new Map(),open=new Set(corners);
  const entrances=[-1.5,1.5].flatMap(dx=>[-1.5,1.5].map(dy=>({x:cx+dx,y:cy+dy})));
  function visibleContact(p){
    const closest=direct(p);
    if(closest)return closest;
    let goal,shortest=Infinity;
    for(const entrance of entrances){
      const length=distance(p,entrance);
      if(length<shortest&&visible(p,entrance,walls)){
        goal=entrance;
        shortest=length;
      }
    }
    return goal;
  }
  for(const p of corners){
    const goal=visibleContact(p);
    if(goal){
      costs.set(p,distance(p,goal));
      next.set(p,goal);
    }
  }
  while(open.size){
    let best,minimum=Infinity;
    for(const p of open){
      if(costs.get(p)<minimum){
        best=p;
        minimum=costs.get(p);
      }
    }
    if(!best)break;
    open.delete(best);
    for(const p of open){
      const cost=minimum+distance(p,best);
      if(cost<(costs.get(p)??Infinity)&&visible(p,best,walls)){
        costs.set(p,cost);
        next.set(p,best);
      }
    }
  }
  function waypoint(p){
    if(next.has(p))return next.get(p);
    const goal=direct(p);
    if(goal)return goal;
    let best=visibleContact(p),minimum=best?distance(p,best):Infinity;
    for(const [corner,cost] of costs){
      const length=distance(p,corner)+cost;
      if(length<minimum&&visible(p,corner,walls)){
        minimum=length;
        best=corner;
      }
    }
    return best;
  }
  const targets=new WeakMap();
  function move(enemy,remaining){
    let target=targets.get(enemy)??waypoint(enemy);
    if(target)blockedEnemies.delete(enemy);
    while(target){
      const d=distance(enemy,target);
      if(d>remaining){
        enemy.x+=(target.x-enemy.x)*remaining/d;
        enemy.y+=(target.y-enemy.y)*remaining/d;
        targets.set(enemy,target);
        enemy.to=target;
        return false;
      }
      enemy.x=target.x;
      enemy.y=target.y;
      remaining-=d;
      target=next.get(target);
      if(!target)return true;
    }
    return false;
  }
  let breach;
  const blockedEnemies=new WeakSet();
  return {
    waypoint,move,
    openTile:(x,y)=>!blocked(x,y),
    hasRoute(enemy){
      if(blockedEnemies.has(enemy))return false;
      if(!targets.has(enemy)){
        const target=waypoint(enemy);
        if(target)targets.set(enemy,target);
        else blockedEnemies.add(enemy);
      }
      return targets.has(enemy);
    },
    advanceBlocked(enemy,speed){
      breach??=breachField(buildings);
      return breach(enemy,speed);
    }
  };
}
