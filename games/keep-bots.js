import {cx,cy,builderStart,startingGold,startingTowerLimit,buildable,overlaps,withinFoundation,
  plans,upgradeCost,maxLevel,isTower,researchTier,researchRequirements,constructionWave,upgradeWave,openingTowerLimitReached} from '../public/keep/rules.js';

// Width before upgrading, then preferred tower order for upgrades.
export const styles=[
  ['Rookie',8,'bolt cannon bolt frost','cannon bolt frost'],
  ['Rows',6,'bolt cannon glaive frost','bolt cannon glaive frost'],
  ['Sharpshooter',3,'sniper bolt sniper frost','sniper bolt frost'],
  ['Barrage',5,'glaive cannon frost flame','glaive flame cannon frost'],
  ['Venom',4,'poison frost bolt sniper','poison sniper bolt frost'],
  ['Lockdown',5,'beam roots frost bolt sniper','beam sniper bolt frost roots'],
  ['Architect',4,'bolt frost glaive beam sniper corrosion','beam glaive bolt frost sniper corrosion']
].map(([name,width,order,priority])=>({name,width,order:order.split(' '),priority:priority.split(' ')}));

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

// Rotate 2x2 foundations into the local coordinates of each approach.
// Branch partners use separate stretches of the shared ten-tile road.
function sites(slot,style,outer){
  const points=[];
  for(let row=0;row<5;row++)for(let col=0;col<4;col++){
    const sign=slot%2?1:-1;
    const zig=style===3?[1,3,4].includes(row):style===4?row%3===0:style===5?row%2===0:row%2;
    const index=row*4+col;
    const offset=style===6?[3,6,2,7][Math.floor(index/5)]:style===5?[5,2,7,4][Math.floor(index/5)]:style===0?[0,7,3,5][col]:
      style===1?[3,6,1,8][Math.floor(index/5)]:
      style===2?col*2+1:zig?8-col*2:col*2;
    const along=(outer?31:16)+([1,5,6].includes(style)?3*(index%5):3*row);
    const a=sign*along-(sign<0?1:0),b=offset-4-Number([0,3].includes(slot%4));
    points.push(slot%4<2?{x:cx+a,y:cy+b}:{x:cx+b,y:cy+a});
  }
  return points;
}

const starters=['bolt','cannon','bolt','cannon','frost','bolt'];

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

export function playBot(g,bot,command){
  const {style,spawnSlot:slot}=bot;
  const profile=styles[style];
  const owned=g.buildings.filter(b=>b.botSlot===slot);
  const towers=owned.filter(b=>isTower(b.type));
  const researchCenter=owned.find(b=>b.type==='research');
  const forge=owned.find(b=>b.type==='forge');
  const tier=researchTier(g,slot);
  const upgrades=towers.filter(b=>b.ready&&!b.upgrade&&b.level<maxLevel(b.type));
  const priority=type=>profile.priority.includes(type)?profile.priority.indexOf(type):profile.priority.length;
  upgrades.sort((a,b)=>b.level-a.level||priority(a.type)-priority(b.type));
  const desiredTier=Math.max(0,...profile.order.map(type=>researchRequirements[type]??0));
  const plannedTier=Math.min(desiredTier,1+Math.floor(g.wave/15));
  const nextTowerIndex=Math.max(0,towers.length-starters.length);
  const desiredType=profile.order[nextTowerIndex%profile.order.length];
  const newUnlock=profile.order.find(type=>researchRequirements[type]===tier&&!towers.some(b=>b.type===type));
  const buildType=type=>({op:'build',type});
  const upgrade=b=>({op:'upgrade',x:b.x,y:b.y});
  let action;
  if(towers.length<starters.length&&!openingTowerLimitReached(g,slot)){
    const type=starters[towers.length];
    const affordableUpgrade=upgrades.find(b=>b.level===1&&upgradeCost(b)<=bot.gold);
    action=bot.gold<plans[type].cost&&affordableUpgrade?upgrade(affordableUpgrade):buildType(type);
  }else if(upgrades.length&&towers.filter(b=>b.level>=3||b.level===2&&b.upgrade).length<2){
    action=upgrade(upgrades[0]);
  }else if(upgrades.length&&g.wave>=8&&g.wave<25&&towers.filter(b=>b.level>=2||b.upgrade).length<4){
    action=upgrade(upgrades.find(b=>b.level===1)??upgrades[0]);
  }else if(g.wave>=20&&towers.length<Math.min(12,6+Math.floor((g.wave-10)/10))){
    action=buildType(starters[towers.length%starters.length]);
  }else if(newUnlock&&g.wave>=8&&towers.length<startingTowerLimit){
    action=buildType(newUnlock);
  }else if(tier<plannedTier&&(!researchCenter?g.wave>=Math.max(8,constructionWave('research')):researchCenter.ready&&!researchCenter.upgrade&&g.wave>=upgradeWave(researchCenter))){
    action=researchCenter?upgrade(researchCenter):buildType('research');
  }else if(g.wave>=12&&!forge){
    action=buildType('forge');
  }else if(forge?.ready&&!forge.upgrade&&forge.level<maxLevel('forge')&&g.wave>=upgradeWave(forge)&&
    towers.length>=Math.min(12,6+Math.floor(g.wave/10))){
    action=upgrade(forge);
  }else if(upgrades.length&&(towers.length>=profile.width||towers.length>=startingTowerLimit)){
    action=upgrade(upgrades[0]);
  }else if(towers.length<startingTowerLimit&&!openingTowerLimitReached(g,slot)){
    const available=(researchRequirements[desiredType]??0)<=tier;
    action=buildType(available?desiredType:starters[towers.length%starters.length]);
  }
  const target=action?.op==='upgrade'?owned.find(b=>b.x===action.x&&b.y===action.y):null;
  const cost=target?upgradeCost(target):plans[action?.type]?.cost;
  bot.nextCost=cost;
  bot.waiting=true;
  if(!action||(!g.infiniteGold&&bot.gold<cost))return;
  if(action.op==='build'){
    if(bot.job!=null)return;
    const type=action.type;
    const spot=isTower(type)?sites(slot,style,bot.outer).find(p=>buildable({...p,type},g)&&
      !g.buildings.some(b=>overlaps(b,p))&&!g.enemies.some(e=>!e.flying&&withinFoundation(p,e))):
      supportSite(g,bot,type);
    if(!spot)return;
    Object.assign(action,spot);
  }
  command(g,bot.id,action);
  bot.waiting=false;
}
