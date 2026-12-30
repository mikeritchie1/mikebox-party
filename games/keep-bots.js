import {routes} from './keep-routes.js';
import {activeSpawnSlots,constructionTicks,distance,gates,height,key,resourceAt,terrain,width,workPoint} from '../public/keep/rules.js';
import {approachFoundation,builderStart,startingGold,startingTowerLimit,buildable,overlaps,withinFoundation,
  plans,upgradeCost,maxLevel,isTower,researchTier,researchRequirements} from '../public/keep/rules.js';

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
    g.builders.push(Object.assign(bot,{style,name,waiting:false}));
  }
  // Keep abandoned construction moving when the bot leaves a saved world.
  for(const old of previous)if(!g.builders.includes(old)&&old.job!=null){
    const site=g.buildings.find(b=>!b.ready&&key(b.x,b.y)===old.job);
    if(!site)continue;
    if(site.startedAt!=null){
      site.workDone=constructionTicks(site,g.tick);
      delete site.startedAt;
    }
    const host=g.builders.find(b=>!b.bot);
    if(host&&host.job==null){
      host.job=old.job;
      host.to=workPoint(site,host);
      delete host.gather;
    }
  }
}

const mazeRows={
  rows:[16,24,33],
  offset:[16,22,28,34],
  staggered:[16,20,25,30],
  switchback:[16,20,25,30,35],
  diagonal:[16,19,23,27,32],
  cross:[16,19,22,25,28]
};

export function mazeSites(slot,layout,paired=false){
  const outer=paired&&slot>=4;
  const start=outer?27:15;
  if(layout==='scattered'){
    const points=[[0,-4],[9,4],[3,2],[6,-2],[0,0],[9,-4],[3,-4],[6,4],[0,4],[9,0],[3,0],[6,0]];
    return points.map(([depth,offset])=>approachFoundation(slot,start+depth,offset));
  }
  const depths=paired?[0,3,6,9].slice(0,Math.min(4,mazeRows[layout].length-1)).map(d=>start+d):mazeRows[layout];
  // Keep the open end of each wall clear even after the bot reaches its tower limit.
  return depths.flatMap((depth,index)=>{
    const offsets=(index+Number(outer))%2?[4,2,0,-2]:[-4,-2,0,2];
    return offsets.map(offset=>approachFoundation(slot,depth,offset));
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
  for(let radius=4;radius<=28;radius+=2){
    for(let depth=15;depth<=15+radius;depth+=2)for(const offset of [-radius,radius]){
      const point={...approachFoundation(bot.spawnSlot,depth,offset),type};
      if([0,1,2,3].every(slot=>buildable({...approachFoundation(slot,depth,offset),type},g))&&
        !g.buildings.some(b=>overlaps(b,point)))return point;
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
  if(rank>1&&expandable&&towers.length<(rank>=3?8:6))return build(towers.length%4===0?'cannon':'bolt');
  if(focus&&towers.length>=3&&towers.filter(b=>b.level>=2||b.upgrade).length<(rank>=4?2:1))return level(focus);
  if(expandable&&towers.length<baseline){
    const type=nextType(staple);
    if(!affordable(plans[type].cost)&&focus&&affordable(upgradeCost(focus)))return level(focus);
    return build(type);
  }

  const forges=owned.filter(b=>b.type==='forge');
  if(rank>=3&&g.wave>=10&&!forges.length)return build('forge');
  const coverage=rank>=6?16:14;
  if(rank>=5&&g.wave>=24&&expandable&&towers.length<coverage){
    if(towers.length%4===1)return build('cannon');
    return build(towers.length%4===2&&unlocked('sniper')?'sniper':'bolt');
  }
  const coreTiers=rank===7?(g.wave<30?3:4):rank===6?3:rank===3?2:0;
  if(focus&&towers.filter(b=>b.level===3).length<coreTiers&&g.wave>=10)return level(focus);
  const forge=forges.find(b=>b.ready&&!b.upgrade&&b.level<maxLevel('forge'));
  if(forge){
    if(!expandable||affordable(upgradeCost(forge)))return level(forge);
  }
  if(advanced&&expandable&&g.wave>=12)return build(advanced);

  const lab=owned.find(b=>b.type==='research');
  const researchWave=rank===7?18:rank===6?16:rank===3?24:22;
  if(tier<goal&&g.wave>=researchWave){
    if(!lab)return build('research');
    if(lab.ready&&!lab.upgrade)return level(lab);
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
  const paired=activeSpawnSlots(g).includes((bot.spawnSlot+4)%8);
  const sites=mazeSites(bot.spawnSlot,profile.layout,paired).filter(site=>buildable({...site,type:'bolt'},g)&&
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
      (profile.rank===1||openMazeSite(g,p,type))):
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

export function parkBot(game,bot){
  if(bot.job!=null||bot.to)return;
  const x=Math.round(bot.x),y=Math.round(bot.y);
  const others=game.builders.filter(builder=>builder!==bot&&builder.bot);
  const clear=point=>terrain(point.x,point.y)==='grass'&&!resourceAt(game,point.x,point.y)&&
    !game.buildings.some(b=>withinFoundation(b,point,1))&&
    !others.some(builder=>distance(builder.to??builder,point)<1.4);
  if(clear({x,y}))return;
  let closest,shortest=Infinity;
  for(let py=Math.max(0,y-16);py<=Math.min(height-1,y+16);py++){
    for(let px=Math.max(0,x-16);px<=Math.min(width-1,x+16);px++){
      const point={x:px,y:py};
      const length=distance(bot,point);
      if(length>=shortest||!clear(point))continue;
      closest=point;
      shortest=length;
    }
  }
  if(closest)bot.to=closest;
}
