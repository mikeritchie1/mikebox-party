import {routes} from './keep-routes.js';
import {activeSpawnSlots,gates,key} from '../public/keep/rules.js';
import {cx,cy,builderStart,startingGold,startingTowerLimit,buildable,overlaps,withinFoundation,
  plans,upgradeCost,maxLevel,isTower,researchTier,researchRequirements,constructionWave,upgradeWave} from '../public/keep/rules.js';

// Array positions are saved with worlds. Rank is independent of the saved style ID.
export const styles=[
  {name:'Rookie',rank:1,layout:'scattered',opening:['bolt','bolt','frost'],mix:['bolt','frost'],research:0},
  {name:'Rows',rank:2,layout:'rows',opening:['bolt','cannon','bolt'],mix:['bolt','cannon','frost'],research:0},
  {name:'Sharpshooter',rank:3,layout:'offset',opening:['cannon','bolt','bolt'],mix:['sniper','bolt','cannon','frost'],research:2},
  {name:'Barrage',rank:5,layout:'switchback',opening:['cannon','bolt','bolt'],mix:['flame','glaive','cannon','frost','sniper'],research:3},
  {name:'Venom',rank:4,layout:'staggered',opening:['bolt','cannon','bolt'],mix:['poison','sniper','frost','cannon'],research:2},
  {name:'Lockdown',rank:6,layout:'diagonal',opening:['cannon','bolt','bolt'],mix:['beam','sniper','frost','cannon','glaive'],research:3},
  {name:'Architect',rank:7,layout:'cross',opening:['bolt','cannon','bolt'],mix:['beam','glaive','flame','sniper','corrosion','cannon','frost'],research:4}
];

export function seatBots(g,players){
  const previous=g.builders.filter(b=>b.bot);
  g.builders=g.builders.filter(b=>!b.bot);
  g.botFunds??={};
  for(const old of previous)g.botFunds[old.spawnSlot]=old.gold;
  for(const {slot,style,name} of players.filter(p=>p.bot)){
    const bot=previous.find(b=>b.spawnSlot===slot)??{
      id:8+slot,bot:true,spawnSlot:slot,lane:slot%4,...builderStart(slot),gold:g.botFunds[slot]??startingGold
    };
    g.builders.push(Object.assign(bot,{style,name,outer:players.some(p=>p.slot===slot-4)}));
  }
  // Keep abandoned construction moving when the bot leaves a saved world.
  for(const old of previous)if(!g.builders.includes(old)&&old.job!=null){
    const host=g.builders.find(b=>!b.bot);
    if(host)for(const job of [old.job,...old.queue??[]]){
      if(host.job!=null)(host.queue??=[]).push(job);
      else{
        host.job=job;
        host.to=old.to??{x:old.x,y:old.y};
        delete host.gather;
      }
    }
  }
}

// Each pair is depth along the lane and offset across it. The crossed diagonals
// leave the center open, and the later shoulders send creeps through it again.
const layouts={
  scattered:[[0,0],[12,8],[3,7],[9,2],[6,5]],
  rows:[[0,3],[3,3],[6,3],[9,3],[12,3]],
  offset:[[0,2],[3,2],[6,5],[9,5],[12,2]],
  staggered:[[0,1],[3,4],[6,7],[9,4],[12,1],[3,0],[9,8]],
  switchback:[[3,4],[6,1],[0,7],[6,3],[6,5],[0,3],[0,5],[12,4],[12,6],[12,8]],
  diagonal:[[6,4],[9,6],[3,2],[12,8],[0,0],[12,6],[3,0],[9,8],[0,2],[6,2],[6,0],[6,6]],
  cross:[[6,4],[3,4],[9,4],[3,2],[9,6],[3,6],[9,2],[3,0],[9,8],[0,0],[0,8],[12,0],[12,8],[6,0],[6,8]]
};

export function mazeSites(slot,layout,outer=false){
  const points=[...layouts[layout]];
  for(let offset=0;offset<=8;offset+=2){
    for(let depth=0;depth<=12;depth+=3)points.push([depth,offset]);
  }
  if(layout==='cross'||layout==='diagonal')for(const depth of [15,18,21,24]){
    for(const offset of [2,6,4,0,8])points.push([depth,offset]);
  }
  return points.map(([depth,offset])=>{
    const sign=slot%2?1:-1;
    const along=sign*((outer?31:16)+depth)-(sign<0?1:0);
    const across=offset-4-Number([0,3].includes(slot%4));
    return slot%4<2?{x:cx+along,y:cy+across}:{x:cx+across,y:cy+along};
  });
}

const routeChecks=new WeakMap();
function openMazeSite(g,site,type){
  const slots=activeSpawnSlots(g);
  const walls=g.buildings.filter(b=>isTower(b.type));
  const signature=slots.join(',')+':'+walls.map(b=>key(b.x,b.y)).join(',');
  let entry=routeChecks.get(g);
  if(entry?.signature!==signature){
    entry={signature,sites:new Map()};
    routeChecks.set(g,entry);
  }
  const id=key(site.x,site.y);
  if(!entry.sites.has(id)){
    const field=routes([...walls,{...site,type}]);
    const isReachable=(path,slot)=>{
      const [x,y]=gates[slot];
      return path.hasRoute({x,y});
    };
    const blocked=slots.filter(slot=>!isReachable(field,slot));
    if(blocked.length)entry.current??=routes(walls);
    entry.sites.set(id,blocked.every(slot=>!isReachable(entry.current,slot)));
  }
  return entry.sites.get(id);
}

function supportSite(g,bot,type){
  const origin=builderStart(bot.spawnSlot);
  for(let radius=4;radius<=28;radius+=2){
    for(let dx=-radius;dx<=radius;dx+=2)for(let dy=-radius;dy<=radius;dy+=2){
      if(Math.max(Math.abs(dx),Math.abs(dy))!==radius)continue;
      const point={x:origin.x+dx,y:origin.y+dy,type};
      if(buildable(point,g)&&!g.buildings.some(b=>overlaps(b,point)))return point;
    }
  }
}

const staple=['cannon','bolt','frost','cannon','bolt'];

function selectInvestment(g,bot,profile,owned,towers,sites){
  const {rank,opening,mix,research:goal}=profile;
  const affordable=cost=>g.infiniteGold||bot.gold>=cost;
  const build=type=>({op:'build',type});
  const level=b=>({op:'upgrade',x:b.x,y:b.y});
  if(towers.length<opening.length)return build(opening[towers.length]);

  const tier=researchTier(g,bot.spawnSlot);
  const unlocked=type=>(researchRequirements[type]??0)<=tier;
  const advanced=mix.find(type=>researchRequirements[type]===tier&&!towers.some(b=>b.type===type));
  const nextType=source=>source[towers.length%source.length];
  const canBuild=sites.length>0;
  const expandable=towers.length<startingTowerLimit&&canBuild;
  const upgrades=towers.filter(b=>b.ready&&!b.upgrade&&b.level<maxLevel(b.type));
  const focus=upgrades.sort((a,b)=>priority(b,rank)-priority(a,rank))[0];
  const earlyDepth=rank===1?8:rank===2?6:4;
  const reinforcement=rank===6&&g.wave>=24?2:0;
  const baseline=Math.min(12,earlyDepth+Math.floor(g.wave/12)+reinforcement);
  if(rank===1&&expandable&&towers.length<baseline)return build(nextType(mix));
  if(focus&&towers.length>=3&&towers.filter(b=>b.level>=2||b.upgrade).length<(rank>=4?2:1))return level(focus);
  if(expandable&&towers.length<baseline){
    const type=nextType(staple);
    if(!affordable(plans[type].cost)&&focus&&affordable(upgradeCost(focus)))return level(focus);
    return build(type);
  }

  const forges=owned.filter(b=>b.type==='forge');
  if(rank>=3&&g.wave>=10&&!forges.length)return build('forge');
  const coreTiers=rank===7?(g.wave<30?3:4):rank===6?3:0;
  if(focus&&towers.filter(b=>b.level===3).length<coreTiers&&g.wave>=10)return level(focus);
  if(rank===7&&g.wave>=28&&towers.length>=8&&forges.length<2)return build('forge');
  const forge=forges.find(b=>b.ready&&!b.upgrade&&b.level<maxLevel('forge'));
  if(forge?.ready&&!forge.upgrade&&forge.level<maxLevel('forge')&&g.wave>=upgradeWave(forge)){
    if(!expandable||affordable(upgradeCost(forge)))return level(forge);
  }
  if(rank===7&&expandable&&g.wave>=45&&towers.length<14){
    return build(towers.length%2===0&&unlocked('glaive')?'glaive':'cannon');
  }
  if(advanced&&expandable&&g.wave>=12)return build(advanced);

  const lab=owned.find(b=>b.type==='research');
  const researchWave=rank===7?18:rank===6?16:rank===3?18:22;
  if(tier<goal&&g.wave>=researchWave){
    if(!lab&&g.wave>=constructionWave('research'))return build('research');
    if(lab?.ready&&!lab.upgrade&&g.wave>=upgradeWave(lab))return level(lab);
  }
  if(focus&&(!expandable||rank>=3||towers.length>=baseline+2))return level(focus);
  if(expandable)return build(nextType(mix.filter(unlocked)));
}

function priority(tower,rank){
  if(rank===1)return -tower.level;
  const weight={beam:8,glaive:6,flame:5,cannon:4,sniper:4,bolt:3,poison:2,frost:1};
  return (weight[tower.type]??0)+(rank>=4?tower.level:0);
}

export function playBot(g,bot,command){
  const profile=styles[bot.style];
  const owned=g.buildings.filter(b=>b.botSlot===bot.spawnSlot);
  const towers=owned.filter(b=>isTower(b.type));
  const sites=mazeSites(bot.spawnSlot,profile.layout,bot.outer).filter(site=>buildable({...site,type:'bolt'},g)&&
    !g.buildings.some(b=>overlaps(b,site)));
  const action=selectInvestment(g,bot,profile,owned,towers,sites);
  const target=action?.op==='upgrade'?owned.find(b=>b.x===action.x&&b.y===action.y):null;
  const cost=target?upgradeCost(target):plans[action?.type]?.cost;
  bot.nextCost=cost;
  bot.waiting=true;
  if(!action||(!g.infiniteGold&&bot.gold<cost))return;
  if(action.op==='build'){
    if(bot.job!=null)return;
    const type=action.type;
    const spot=isTower(type)?sites.find(p=>!g.enemies.some(e=>!e.flying&&withinFoundation(p,e))&&
      (profile.rank<3||openMazeSite(g,p,type))):
      supportSite(g,bot,type);
    if(!spot){
      const fallback=towers.filter(b=>b.ready&&!b.upgrade&&b.level<maxLevel(b.type)&&
        (g.infiniteGold||bot.gold>=upgradeCost(b))).sort((a,b)=>priority(b,profile.rank)-priority(a,profile.rank))[0];
      if(!fallback)return;
      command(g,bot.id,{op:'upgrade',x:fallback.x,y:fallback.y});
      bot.waiting=false;
      return;
    }
    Object.assign(action,spot);
  }
  command(g,bot.id,action);
  bot.waiting=false;
}
