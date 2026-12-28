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
    const goal={x:Math.max(cx-1.5,Math.min(cx+1.5,p.x)),y:Math.max(cy-1.5,Math.min(cy+1.5,p.y))};
    if(visible(p,goal,walls))return goal;
  }

  // Reverse Dijkstra on the visibility graph. Share the result across all waves.
  const costs=new Map(),next=new Map(),open=new Set(corners);
  for(const p of corners){
    const goal=direct(p);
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
    let best,minimum=Infinity;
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
  return {waypoint,move};
}
