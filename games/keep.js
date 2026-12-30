import {playBot,parkBot} from './keep-bots.js';
import {branch,recordWave} from './keep-report.js';
import {range,legacyWaveHealth,legacyKillGold,waveGoldBudget,waveHealthBudget,waveShare,ownsBuilding,
  researchTier,researchRequirements,towerRequirement,baseTowerLimit,constructionTicks,towerOperational} from '../public/keep/rules.js';
import {routes} from './keep-routes.js';
import {activeSpawnSlots,buildingName,frostSlow,gateBuilder,towerCapacityMessage,workPoint} from '../public/keep/rules.js';
import {buildSpeed,buildSpeedCost,buildSpeedLevel,levelUpgradeTicks,upgradeProgress} from '../public/keep/rules.js';
import {resaleCost,resaleLevel,waveGoldLevel,waveGoldUpgradeCost,waveCompletionGold,sharedUpgrade,upgradeTicks} from '../public/keep/rules.js';
import {resourceAt,resourceRemaining,acceptsResource,cargoCapacity,cargoUpgradeCost,gatheringTicks,gatheringUpgradeCost,rootTargets,
  hasBuilding,buildingOwner,playerGold,goldWallet,unitCapacity,blinkCost,
  blinkCooldownTicks,blinkRemaining,trainingCost,trainingTicks,trainedCount} from '../public/keep/rules.js';
import {auraRange,auraRangeCost,auraRangeLevel,beamMultiplier,cannonBlastRadius,corrosionRadius,corrosionReduction,flameHalfAngle,
  poisonInterval,poisonStats,rootDuration,towerReload} from '../public/keep/rules.js';
import {withinFoundation,covers,buildTicks,center,buildable,isTower,levelFoundation,overlaps,waveCount,width,height,cx,cy,gates,plans,terrain,key,distance,upgradeCost,maxLevel,waveRules,towerStats,enemyStats,castleLives,maxCastleLives,castleLifeCost,startingGold,checkpointSize,waveGapSeconds,ticksPerSecond,auraTypes,activeAuras,towerAuras,fireRate,glaiveBounces,glaiveBounceRadius,frostSlowRadius,startingTowerLimit,towerLimit,towerLimitCost,usedTowerSlots,builderSpeed,builderSpeedLevel,builderSpeedCost,goldPrice,sellRefund} from '../public/keep/rules.js';

import {enemyMoveSpeed,bossCastleDamage,buildingInvestment} from '../public/keep/rules.js';

const mapVersion=6;
const maxBossSpeed=.27;
const checkpointBefore=wave=>Math.floor((wave-1)/checkpointSize)*checkpointSize;

export function newGame(){
  return {mapVersion,personalGold:true,waveCap:true,waves:[],speed:1,phase:'lobby',lives:castleLives,maxLives:castleLives,gold:startingGold,
    godMode:false,infiniteGold:false,towerLimit:startingTowerLimit,builderSpeedLevel:1,
    wave:0,checkpoint:0,tick:0,nextId:1,wood:0,builders:[],workers:[],buildings:[],enemies:[],shots:[]};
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

function priorWaveCount(rules,gateCount){
  if(rules.final)return 1;
  return gateCount*(rules.boss?1:({Swarm:5,Tank:2,Haste:3}[rules.style]??4));
}

function capSavedWaves(game){
  if(game.waveCap)return;
  for(const stream of game.waves??[]){
    if(stream.wave<1||stream.wave>waveCount)continue;
    const rules=waveRules(stream.wave);
    if(rules.boss)continue;
    const wave=stream.wave;
    const baseline=wave<=30?9+Math.ceil(wave*.82):34+Math.floor((wave-30)*.36);
    const oldCount=(baseline+({Swarm:4,Tank:-2}[rules.style]??0))*gates.length;
    const spawned=Math.max(0,oldCount-stream.remaining);
    stream.remaining=Math.max(0,Math.min(stream.remaining,priorWaveCount(rules,gates.length)-spawned));
  }
  if(game.lineup&&game.wave>=1&&game.wave<=waveCount)game.lineup=waveRules(game.wave);
  game.waveCap=true;
}

function migrateEconomy(game){
  if(game.personalGold)return;
  const humans=game.builders.filter(builder=>!builder.bot).sort((a,b)=>a.id-b.id);
  const sharedGold=game.gold??startingGold;
  humans.forEach(({id},index)=>{goldWallet(game,id).gold=waveShare(sharedGold,humans.length,index);});
  const kept=new Map();
  const obsolete=[];
  for(const building of game.buildings){
    if(building.type==='mine'){
      obsolete.push(building);
      continue;
    }
    if(isTower(building.type))continue;
    const key=buildingOwner(building)+':'+building.type;
    const previous=kept.get(key);
    if(!previous){
      kept.set(key,building);
    }else if(building.ready&&(!previous.ready||building.level>previous.level)){
      kept.set(key,building);
      obsolete.push(previous);
    }else obsolete.push(building);
  }
  for(const building of obsolete){
    refundBuilding(game,building,building.paid??plans[building.type]?.cost??100);
    removeBuilding(game,building);
  }
  delete game.townHallPlaced;
  game.personalGold=true;
}

export function expandMap(game){
  for(const worker of game.workers??[]){
    if(worker.role==='builder')Object.assign(worker,{role:'worker',name:'Worker'});
  }
  for(const building of game.buildings){
    for(const trainee of building.training??[])trainee.role='worker';
  }
  game.speed??=1;
  game.maxLives??=castleLives;
  game.towerLimit??=startingTowerLimit;
  game.builderSpeedLevel??=1;
  game.godMode??=false;
  game.infiniteGold??=false;
  // A completed 30-wave campaign is now a cleared checkpoint.
  if(game.phase==='won'&&game.wave===30){
    game.checkpoint=30;
    game.phase='prepare';
  }
  if(game.nextWaveAt!=null){
    game.nextWaveTick=game.tick+Math.max(0,Math.ceil((game.nextWaveAt-game.tick)/game.speed));
    delete game.nextWaveAt;
  }
  for(const stream of game.waves??[]){
    if(stream.wave<1||stream.wave>waveCount)continue;
    const {spawnInterval}=waveRules(stream.wave);
    stream.spawnIn=Math.min(stream.spawnIn??0,spawnInterval-1);
  }
  for(const enemy of game.enemies){
    const boss=enemy.boss||enemy.kind==='satan';
    enemy.speed=boss?Math.min(enemy.speed??enemyMoveSpeed*.86,maxBossSpeed):enemyMoveSpeed;
    enemy.attackDamage=boss?bossCastleDamage:1;
  }
  for(const building of game.buildings){
    if(building.type!=='forge')continue;
    if(building.level>=3&&building.upgrade?.kind==='level')cancelUpgrade(game,building);
    if(building.level>3)building.level=3;
  }
  if(game.mapVersion>=mapVersion){
    migrateEconomy(game);
    for(const builder of game.builders){
      if(builder.bot)parkBot(game,builder);
      if(builder.job==null||!builder.to)continue;
      const site=game.buildings.find(b=>!b.ready&&key(b.x,b.y)===builder.job);
      if(site)builder.to=workPoint(site,builder);
    }
    capSavedWaves(game);
    normalizeWaveCountdown(game);
    return;
  }
  const oldCoordinates=(game.mapVersion??0)<5;
  if(oldCoordinates){
    const oldWidth=game.mapVersion>=3?139:game.mapVersion===2?111:39;
    const dx=cx-Math.floor(oldWidth/2),dy=cy-(game.mapVersion>=3?65:game.mapVersion===2?49:13);
    const shift=p=>{p.x+=dx;p.y+=dy;};
    const rekey=id=>key(id%oldWidth+dx,Math.floor(id/oldWidth)+dy);
    for(const item of [...game.builders,...game.buildings,...game.enemies,...game.shots]){
      shift(item);
      if(item.to)shift(item.to);
      if(item.origin)shift(item.origin);
      if(item.aim)shift(item.aim);
      if(item.job!=null)item.job=rekey(item.job);
      if(item.queue)item.queue=item.queue.map(rekey);
    }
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
      if(!levelFoundation(site)||placed.some(other=>overlaps(other,site)))return false;
      return true;
    }
    const moved=!fits(b.x,b.y);
    if(moved)Object.assign(b,nearest(b,fits));
    if(b.type!=='mine'&&b.level>maxLevel(b.type)){
      while(b.level>maxLevel(b.type)){
        b.level--;
        game.gold+=b.level===3&&isTower(b.type)?10*Math.round(plans[b.type].cost*2.6/10):upgradeCost(b);
      }
    }
    placed.push(b);
    origins.set(previous,center(b));
    relocated.set(previous,key(b.x,b.y));
    if(builder){
      builder.job=key(b.x,b.y);
      if(moved||oldCoordinates||builder.to)builder.to=workPoint(b,builder);
      if(moved||oldCoordinates){
        if(b.startedAt!=null)b.workDone=constructionTicks(b,game.tick);
        delete b.startedAt;
      }
    }
  }
  for(const builder of game.builders)if(builder.queue)builder.queue=builder.queue.map(id=>relocated.get(id));
  for(const shot of game.shots){
    if(shot.origin)shot.origin=origins.get(key(Math.floor(shot.origin.x),Math.floor(shot.origin.y)))??shot.origin;
  }
  game.wave=Math.min(game.wave,waveCount);
  if(game.wave===0)game.gold+=startingGold-410;
  if(oldCoordinates)game.waves=[];
  if(oldCoordinates&&(game.phase==='battle'||game.phase==='lost')){
    game.lineup=waveRules(game.wave);
    game.waves.push({id:game.nextId++,wave:game.wave,remaining:game.remaining??0,spawnIn:game.spawnIn??0});
  }
  delete game.remaining;
  delete game.spawnIn;
  for(const enemy of game.enemies){
    if(oldCoordinates&&game.waves.length){
      enemy.waveId=game.waves[0].id;
      enemy.kind=game.lineup.kind;
    }
    const passable=(x,y)=>terrain(x,y)!=='grass'&&!placed.some(b=>covers(b,x,y));
    if(passable(Math.round(enemy.x),Math.round(enemy.y)))continue;
    Object.assign(enemy,nearest(enemy,passable));
    delete enemy.to;
  }
  if(game.phase!=='battle')for(const tower of game.buildings)tower.cooldown=0;
  game.waves??=[];
  const unfinished=Math.min(...game.waves.map(stream=>stream.wave),game.wave);
  const active=game.phase==='battle'||game.phase==='lost';
  game.checkpoint=active?Math.max(0,checkpointBefore(unfinished)):Math.floor(game.wave/checkpointSize)*checkpointSize;
  if(game.phase==='rest'){
    game.phase=game.wave>=waveCount?'won':game.wave%checkpointSize===0?'prepare':'battle';
    delete game.wait;
  }
  game.mapVersion=mapVersion;
  migrateEconomy(game);
  capSavedWaves(game);
  normalizeWaveCountdown(game);
}

function requireMove(condition,message){
  if(!condition)throw new Error(message);
}

function addGold(game,id,amount){
  const wallet=goldWallet(game,id)??game;
  wallet.gold=(wallet.gold??startingGold)+amount;
  if(wallet.bot&&amount>0){
    if(wallet.waiting&&wallet.gold>=wallet.nextCost)wallet.investNow=true;
    wallet.waiting=false;
  }
}

function purchase(game,price,id){
  const paid=goldPrice(game,price);
  requireMove(playerGold(game,id)>=paid,'Not enough gold.');
  addGold(game,id,-paid);
  return paid;
}

function startUpgrade(game,target,kind,price,builder,aura){
  requireMove(!target.upgrade,'An upgrade is already in progress here.');
  const paid=purchase(game,price,builder.id);
  const baseDuration=kind==='level'?levelUpgradeTicks(target):upgradeTicks;
  const duration=Math.ceil(baseDuration/buildSpeed(game));
  target.upgrade={id:game.nextId++,kind,paid,baseDuration,duration,endsAt:game.tick+duration,aura,owner:builder.id};
  if(builder.bot)target.upgrade.botSlot=builder.spawnSlot;
}

function refund(game,slot,amount,owner=0){
  if(slot==null)addGold(game,owner,amount);
  else{
    const bot=game.builders.find(b=>b.bot&&b.spawnSlot===slot);
    if(bot)addGold(game,bot.id,amount);
    else (game.botFunds??={})[slot]=(game.botFunds[slot]??0)+amount;
  }
}

function cancelUpgrade(game,target){
  refund(game,target.upgrade.botSlot,target.upgrade.paid,target.upgrade.owner??(target===game?0:buildingOwner(target)));
  delete target.upgrade;
}

function increaseBuildSpeed(game){
  game.buildSpeedLevel=buildSpeedLevel(game)+1;
  const rate=buildSpeed(game);
  for(const target of [game,...game.buildings]){
    if(target.startedAt!=null&&!target.ready){
      target.workDone=constructionTicks(target,game.tick);
      target.startedAt=game.tick;
      target.buildRate=rate;
    }
    const project=target.upgrade;
    if(project&&project.endsAt>game.tick){
      const remaining=1-upgradeProgress(project,game.tick);
      const duration=Math.ceil((project.baseDuration??upgradeTicks)/rate);
      project.duration=duration;
      project.endsAt=game.tick+remaining*duration;
    }
  }
}

function finishUpgrade(game,target,events,sounds){
  const project=target.upgrade;
  if(!project||project.endsAt>game.tick)return;
  delete target.upgrade;
  switch(project.kind){
    case 'life':
      game.maxLives=maxCastleLives(game)+1;
      game.lives++;
      break;
    case 'capacity':
      game.towerLimit=baseTowerLimit(game)+10;
      break;
    case 'builderSpeed':
      game.builderSpeedLevel=builderSpeedLevel(game)+1;
      break;
    case 'buildSpeed':
      increaseBuildSpeed(game);
      break;
    case 'blink':
      game.blinkUnlocked=true;
      break;
    case 'gathering':
      game.gatheringLevel=(game.gatheringLevel??0)+1;
      break;
    case 'cargo':
      game.cargoLevel=(game.cargoLevel??0)+1;
      break;
    case 'unitCapacity':
      game.unitCapacityLevel=(game.unitCapacityLevel??0)+1;
      break;
    case 'resale':
      game.resaleLevel=resaleLevel(game)+1;
      break;
    case 'waveGold':
      game.waveGoldLevel=waveGoldLevel(game)+1;
      break;
    case 'auraRange':
      game.auraRangeLevel=auraRangeLevel(game)+1;
      break;
    case 'level':
      if(project.botSlot!=null){
        target.botPaid+=project.paid;
        const bot=goldWallet(game,project.owner);
        if(bot?.bot)bot.waiting=false;
      }
      target.paid=buildingInvestment(target)+project.paid;
      if(project.aura){
        target.aura=project.aura;
        sounds?.push({name:project.aura==='precision'?'precision':'select-aura',...center(target),lift:.9});
      }
      target.level++;
      break;
  }
  const name={
    life:'Castle vitality',capacity:'Tower capacity',builderSpeed:'Builder speed',buildSpeed:'Build speed',blink:'Blink',
    unitCapacity:'Unit capacity',gathering:'Gathering speed',cargo:'Carrying capacity',resale:'Sale refund',waveGold:'Wave reward',auraRange:'Aura range'
  }[project.kind];
  const structure=buildingName(target.type,target.aura);
  const level=target.aura?target.level-1:target.level;
  events?.push({type:'upgradeComplete',recipient:project.owner,name:name??(structure?structure+' · Level '+level:'Upgrade')});
}
const routeCache=new WeakMap();
function currentRoutes(game){
  if(!routeCache.has(game))routeCache.set(game,routes(game.buildings));
  return routeCache.get(game);
}

function place(g,builder,{type,x,y}){
  requireMove(typeof type==='string'&&Object.hasOwn(plans,type),'Choose a building to place.');
  const tower=isTower(type);
  requireMove(researchTier(g,builder.bot?builder.spawnSlot:undefined)>=(researchRequirements[type]??0),towerRequirement(type));
  requireMove(buildable({type,x,y}),tower?
    'Towers need a 2 by 2 area entirely on the dirt path. Stone lanes and spawn altars must stay clear.':
    'Buildings need a 2 by 2 area entirely on raised grass.');
  requireMove(tower||!hasBuilding(g,type,builder.id),'You already have a '+plans[type].name+'.');
  requireMove(buildable({type,x,y},g),'Clear the trees and leave gold deposits open.');
  requireMove(!g.buildings.some(b=>overlaps(b,{x,y})),'That space is taken.');
  requireMove(!tower||builder.bot||usedTowerSlots(g)<towerLimit(g),towerCapacityMessage);
  const site={x,y,type,level:1,ready:false,cooldown:0,owner:builder.id};
  if(tower){
    for(const enemy of g.enemies){
      requireMove(!withinFoundation(site,enemy),'Leave a route for passing enemies.');
    }
  }
  site.paid=purchase(g,plans[type].cost,builder.id);
  if(builder.bot)Object.assign(site,{botSlot:builder.spawnSlot,botPaid:site.paid});
  delete builder.gather;
  delete builder.delivery;
  if(tower)routeCache.delete(g);
  g.buildings.push(site);
  if(builder.job==null)beginConstruction(builder,site);
}

function beginConstruction(builder,site){
  builder.job=key(site.x,site.y);
  builder.to=workPoint(site,builder);
  delete builder.gather;
  delete builder.delivery;
}

function pauseConstruction(game,builder){
  if(builder.job==null)return;
  const site=game.buildings.find(b=>!b.ready&&key(b.x,b.y)===builder.job);
  if(site?.startedAt!=null){
    site.workDone=constructionTicks(site,game.tick);
    delete site.startedAt;
  }
  delete builder.job;
}

function nextConstruction(game,builder){
  delete builder.job;
  delete builder.to;
  delete builder.queue;
  const assigned=new Set(game.builders.map(other=>other.job));
  let closest,minimum=Infinity;
  for(const site of game.buildings){
    if(site.ready||assigned.has(key(site.x,site.y))||builder.bot&&site.botSlot!==builder.spawnSlot)continue;
    const length=distance(builder,workPoint(site,builder));
    if(length<minimum){
      closest=site;
      minimum=length;
    }
  }
  if(closest)beginConstruction(builder,closest);
}

function refundBuilding(game,building,gold){
  const share=building.botSlot==null?0:building.paid?Math.floor(gold*(building.botPaid??building.paid)/building.paid):gold;
  if(share)refund(game,building.botSlot,share);
  const owner=building.botSlot==null?buildingOwner(building):0;
  if(gold>share)addGold(game,owner,gold-share);
}

function removeBuilding(g,building){
  for(const trainee of building.training??[])addGold(g,trainee.owner??0,trainee.paid);
  if(building.upgrade)cancelUpgrade(g,building);
  const id=key(building.x,building.y);
  g.buildings.splice(g.buildings.indexOf(building),1);
  routeCache.delete(g);
  for(const builder of [...g.builders,...g.workers??[]]){
    if(builder.queue)builder.queue=builder.queue.filter(queued=>queued!==id);
    if(builder.job!==id)continue;
    nextConstruction(g,builder);
  }
}

function gatheringSource(game,x,y){
  const kind=resourceAt(game,x,y);
  if(kind&&!game.buildings.some(b=>covers(b,x,y)))return {x,y,kind};
}
function closestSource(game,origin,kind){
  const x=Math.max(0,Math.min(width-1,Math.round(origin.x)));
  const y=Math.max(0,Math.min(height-1,Math.round(origin.y)));
  let best,shortest=Infinity;
  for(let radius=0;radius<Math.max(width,height);radius++){
    for(let py=Math.max(0,y-radius);py<=Math.min(height-1,y+radius);py++){
      const edge=Math.abs(py-y)===radius;
      const stride=edge?1:2*radius;
      for(let px=x-radius;px<=x+radius;px+=stride){
        if(px<0||px>=width)continue;
        const length=Math.hypot(origin.x-px,origin.y-py);
        if(length>=shortest)continue;
        const source=gatheringSource(game,px,py);
        if(!source||kind&&source.kind!==kind)continue;
        best=source;
        shortest=length;
      }
    }
    if(shortest<=radius+.5)return best;
  }
  return best;
}
function setGathering(unit,source){
  delete unit.to;
  delete unit.delivery;
  if(source){
    if(unit.cargo?.kind!==source.kind)delete unit.cargo;
    unit.gather={...source};
  }else delete unit.gather;
}
function academyRally(game,academy){
  const rally=academy.rally;
  if(!rally)return;
  if(gatheringSource(game,rally.x,rally.y)?.kind===rally.kind)return rally;
  const next=closestSource(game,rally,rally.kind);
  if(next)academy.rally=next;
  else delete academy.rally;
  return next;
}

function academySpawn(game,academy){
  const point=workPoint(academy);
  const direction=Math.sign(point.y-academy.y);
  const units=[...game.builders,...game.workers??[]];
  for(const spread of [0,.75,1.5,2.25,3]){
    for(const dx of [0,-.75,.75,-1.5,1.5]){
      const candidate={x:point.x+dx,y:point.y+direction*spread};
      if(candidate.x>=0&&candidate.x<width&&candidate.y>=0&&candidate.y<height&&
        !units.some(unit=>distance(unit,candidate)<.68)&&
        !game.buildings.some(b=>withinFoundation(b,candidate,0)))return candidate;
    }
  }
  return point;
}

function deliverResources(game,unit,destination,events){
  const cargo=unit.cargo;
  unit.to=workPoint(destination,unit);
  if(!advance(unit,builderSpeed(game)))return false;
  delete unit.to;
  if(cargo.kind==='gold')addGold(game,unit.owner??unit.id,cargo.amount);
  else game.wood=(game.wood??0)+cargo.amount;
  events?.push({type:'delivery',...center(destination),kind:cargo.kind,amount:cargo.amount});
  delete unit.cargo;
  return true;
}

function gatherResources(game,unit,events){
  let job=unit.gather;
  if(unit.cargo&&unit.cargo.kind!==job.kind)delete unit.cargo;
  const cargo=unit.cargo;
  const sourceOpen=gatheringSource(game,job.x,job.y)?.kind===job.kind;
  if(cargo&&(cargo.amount>=cargoCapacity(game)||!sourceOpen)){
    let destination,shortest=Infinity;
    for(const site of game.buildings){
      if(!acceptsResource(site,cargo.kind))continue;
      const length=distance(unit,workPoint(site,unit));
      if(length<shortest){
        shortest=length;
        destination=site;
      }
    }
    if(destination){
      if(deliverResources(game,unit,destination,events)&&!sourceOpen)setGathering(unit,closestSource(game,job,job.kind));
      return;
    }
    if(cargo.amount>=cargoCapacity(game)){
      delete unit.to;
      return;
    }
  }
  if(!sourceOpen){
    setGathering(unit,closestSource(game,job,job.kind));
    job=unit.gather;
    if(!job)return;
  }
  unit.to=workPoint(job,unit,1);
  if(!advance(unit,builderSpeed(game)))return;
  delete unit.to;
  if(game.tick<Math.max(unit.gatherReadyAt??0,job.nextAt??0))return;
  unit.gatherReadyAt=game.tick+gatheringTicks(game);
  const stock=job.kind==='wood'?(game.trees??={}):(game.deposits??={});
  const tile=key(job.x,job.y);
  const remaining=stock[tile]=resourceRemaining(game,job.x,job.y,job.kind)-1;
  if(remaining===0){
    if(job.kind==='wood')events?.push({type:'treeFall',x:job.x,y:job.y});
    for(const academy of game.buildings){
      if(academy.rally?.x===job.x&&academy.rally?.y===job.y)academyRally(game,academy);
    }
  }
  (unit.cargo??={kind:job.kind,amount:0}).amount++;
}

export function command(g,id,action,events){
  const builder=g.builders.find(p=>p.id===id);
  requireMove(builder,'Join the world first.');
  if(action.op==='start'){
    requireMove(g.phase==='lobby','Already started.');
    g.phase='prepare';
    return;
  }
  if(action.op==='retry'){
    requireMove(g.phase==='lost','The castle still stands.');
    g.lives=maxCastleLives(g);
    for(const tower of g.buildings)tower.cooldown=0;
    g.wave=g.checkpoint;
    delete g.nextWaveTick;
    g.waves=[];
    g.enemies=[];
    g.shots=[];
    g.phase='prepare';
    return;
  }
  if(action.op==='jumpWave'){
    requireMove(['prepare','won','lost'].includes(g.phase),'The current set of waves is still running.');
    requireMove(Number.isInteger(action.wave)&&action.wave>=1&&action.wave<=waveCount,'Choose a wave from 1 to '+waveCount+'.');
    if(g.phase==='lost')g.lives=maxCastleLives(g);
    g.waves=[];
    g.enemies=[];
    g.shots=[];
    g.checkpoint=Math.min(g.checkpoint,checkpointBefore(action.wave));
    beginWave(g,action.wave);
    return;
  }
  if(action.op==='godMode'||action.op==='infiniteGold'){
    const mode=action.op;
    g[mode]=!g[mode];
    return;
  }
  const {x,y}=action;
  if(action.op==='cancelUpgrade'){
    const target=action.castle?g:g.buildings.find(b=>b.x===x&&b.y===y);
    requireMove(target?.upgrade&&target.upgrade.id===action.id,'That upgrade is no longer in progress.');
    requireMove(target===g||ownsBuilding(target,id),'You can only manage your own buildings.');
    cancelUpgrade(g,target);
    return;
  }
  requireMove(['prepare','battle'].includes(g.phase),'Start the game first.');
  const unit=action.unit==null?builder:g.workers?.find(worker=>worker.id===action.unit&&worker.owner===id);
  switch(action.op){
    case 'speed':
      g.speed=g.speed%3+1;
      break;
    case 'wave':
      requireMove(g.phase==='prepare','The current set of waves is still running.');
      requireMove(g.wave<waveCount,'The campaign is complete.');
      if(g.wave===g.checkpoint)g.lives=maxCastleLives(g);
      beginWave(g);
      break;
    case 'move':
    case 'blink':
      requireMove(unit,'Choose a builder or worker.');
      requireMove(Number.isFinite(x)&&Number.isFinite(y)&&x>=0&&x<width&&y>=0&&y<height,'Choose a point on the map.');
      if(action.op==='blink'){
        requireMove(unit===builder&&g.blinkUnlocked,'Research Blink at the Town Hall first.');
        requireMove(!blinkRemaining(builder,g),'Blink is still recharging.');
        pauseConstruction(g,unit);
        events?.push({type:'blink',x:unit.x,y:unit.y,player:id},{type:'blink',x,y,player:id,arrival:true});
        Object.assign(unit,{x,y,blinkReadyAt:g.tick+blinkCooldownTicks,blinkSequence:(unit.blinkSequence??0)+1});
        delete unit.to;
      }else{
        pauseConstruction(g,unit);
        unit.to={x,y};
      }
      delete unit.gather;
      delete unit.delivery;
      break;
    case 'deposit': {
      requireMove(unit?.cargo,'This unit is carrying nothing.');
      const site=g.buildings.find(b=>b.x===x&&b.y===y);
      requireMove(acceptsResource(site,unit.cargo.kind),'Choose a matching drop-off building.');
      pauseConstruction(g,unit);
      delete unit.gather;
      unit.delivery={x,y};
      unit.to=workPoint(site,unit);
      break;
    }
    case 'gather': {
      requireMove(unit,'Choose a builder or worker.');
      const source=gatheringSource(g,x,y);
      requireMove(source,'Choose a tree or gold deposit.');
      pauseConstruction(g,unit);
      setGathering(unit,source);
      break;
    }
    case 'academyRally': {
      const academy=g.buildings.find(b=>b.x===x&&b.y===y);
      requireMove(academy?.type==='academy'&&academy.ready,'Choose a completed Academy.');
      requireMove(ownsBuilding(academy,id),'You can only manage your own buildings.');
      if(action.target){
        const source=gatheringSource(g,action.target.x,action.target.y);
        requireMove(source,'Choose a tree or gold deposit.');
        academy.rally=source;
      }else delete academy.rally;
      break;
    }
    case 'train': {
      const academy=g.buildings.find(b=>b.x===x&&b.y===y);
      requireMove(academy?.type==='academy'&&academy.ready,'Choose a completed Academy.');
      requireMove(ownsBuilding(academy,id),'You can only manage your own buildings.');
      requireMove(action.role==='worker','The Academy only trains workers.');
      requireMove(trainedCount(g)<unitCapacity(g),'Unit capacity reached. Upgrade the Academy.');
      const paid=purchase(g,trainingCost[action.role],id);
      const queue=academy.training??=[];
      queue.push({owner:id,role:action.role,paid,endsAt:(queue.at(-1)?.endsAt??g.tick)+trainingTicks});
      break;
    }
    case 'resumeBuild': {
      requireMove(unit===builder,'Use your starting builder to construct buildings.');
      const site=g.buildings.find(b=>b.x===x&&b.y===y&&!b.ready);
      requireMove(site,'Choose an unfinished construction plot.');
      requireMove(ownsBuilding(site,id),'You can only manage your own buildings.');
      const siteKey=key(site.x,site.y);
      if(builder.job===siteKey)break;
      requireMove(!g.builders.some(other=>other.job===siteKey),'A builder is already assigned to this plot.');
      pauseConstruction(g,builder);
      for(const other of g.builders)if(other.queue)other.queue=other.queue.filter(id=>id!==siteKey);
      beginConstruction(builder,site);
      break;
    }
    case 'build':
      requireMove(unit===builder,'Use your starting builder to construct buildings.');
      place(g,builder,action);
      break;
    case 'sendGold': {
      const center=g.buildings.find(b=>b.x===x&&b.y===y);
      requireMove(center?.type==='trade'&&center.ready&&ownsBuilding(center,id)&&!builder.bot,'Use your completed Trade Center.');
      const recipient=g.builders.find(player=>player.id===action.recipient&&player.id!==id);
      requireMove(recipient,'Choose another builder.');
      const amount=action.amount;
      requireMove(Number.isSafeInteger(amount)&&amount>0&&amount<=playerGold(g,id),'Enter a whole gold amount within your balance.');
      requireMove(Number.isSafeInteger(playerGold(g,recipient.id)+amount),'That player cannot hold more gold.');
      addGold(g,id,-amount);
      addGold(g,recipient.id,amount);
      if(!recipient.bot)events?.push({type:'goldReceived',recipient:recipient.id,sender:id,name:builder.name,amount});
      break;
    }
    case 'upgradeCastle': {
      startUpgrade(g,g,'life',castleLifeCost(g),builder);
      break;
    }
    case 'research': {
      const b=g.buildings.find(b=>b.x===x&&b.y===y);
      const tech=action.tech;
      const aura=tech==='auraRange';
      const academy=tech==='gathering'||tech==='cargo';
      const station=aura?'research':academy?'academy':'works';
      requireMove(b?.type===station&&b.ready,'Choose a completed '+plans[station].name+'.');
      requireMove(ownsBuilding(b,id),'You can only manage your own buildings.');
      requireMove(!aura||b.level>=researchRequirements.aura,towerRequirement('aura'));
      const price=aura?auraRangeCost(g):tech==='capacity'?towerLimitCost(g):tech==='builderSpeed'?builderSpeedCost(g):
        tech==='blink'?blinkCost(g):tech==='buildSpeed'?buildSpeedCost(g):
        tech==='gathering'?gatheringUpgradeCost(g):tech==='cargo'?cargoUpgradeCost(g):undefined;
      requireMove(price!=null,'This research is already complete.');
      requireMove(!sharedUpgrade(g,tech),'This upgrade is already in progress.');
      startUpgrade(g,b,tech,price,builder);
      break;
    }
    case 'upgradeResale':
    case 'upgradeWaveGold': {
      const b=g.buildings.find(b=>b.x===x&&b.y===y);
      requireMove(b?.type==='bank'&&b.ready,'Choose a completed Bank.');
      requireMove(ownsBuilding(b,id),'You can only manage your own buildings.');
      const resale=action.op==='upgradeResale';
      const kind=resale?'resale':'waveGold';
      const price=resale?resaleCost(g):waveGoldUpgradeCost(g);
      requireMove(price!=null,resale?'The sale refund is already at 100%.':'The wave reward is already at 500 gold.');
      requireMove(!sharedUpgrade(g,kind),'This upgrade is already in progress.');
      startUpgrade(g,b,kind,price,builder);
      break;
    }
    case 'cancelBuild': {
      const site=g.buildings.find(b=>b.x===x&&b.y===y);
      requireMove(site&&!site.ready,'Choose an unfinished structure.');
      requireMove(ownsBuilding(site,id),'You can only manage your own buildings.');
      const gold=site.paid??plans[site.type].cost;
      refundBuilding(g,site,gold);
      events?.push({type:'sale',...center(site),gold});
      removeBuilding(g,site);
      break;
    }
    case 'upgrade':
    case 'sell': {
      const b=g.buildings.find(item=>item.x===x&&item.y===y);
      requireMove(b?.ready,'Choose a completed structure.');
      requireMove(ownsBuilding(b,id),'You can only manage your own buildings.');
      if(action.op==='sell'){
        requireMove(!b.upgrade,'Cancel the current upgrade before selling.');
        const gold=sellRefund(g,b);
        refundBuilding(g,b,gold);
        events?.push({type:'sale',...center(b),gold});
        removeBuilding(g,b);
      }else{
        requireMove(b.level<maxLevel(b.type),'This structure is already fully upgraded.');
        if(b.type==='aura'&&!b.aura){
          requireMove(typeof action.aura==='string'&&Object.hasOwn(auraTypes,action.aura),'Choose a damage, speed, or precision aura.');
        }
        requireMove(!b.aura||action.aura==null||action.aura===b.aura,'This tower already has an aura specialization.');
        startUpgrade(g,b,'level',upgradeCost(b),builder,b.type==='aura'&&!b.aura?action.aura:undefined);
      }
      break;
    }
    default: throw new Error('Unknown order.');
  }
}

export function configureWaveGates(game,slots,owners){
  game.spawnSlots=slots;
  if(owners)game.gateOwners=owners;
  for(const stream of game.waves){
    if(stream.perGate==null&&stream.results&&waveRules(stream.wave).boss){
      stream.perGate=1;
      updateSpawnQuota(game,stream);
      if(stream.wave===game.wave&&game.lineup)game.lineup.perGate=1;
    }else if(stream.remaining&&stream.perGate!=null)updateSpawnQuota(game,stream);
  }
}

function beginWave(g,wave=g.wave+1){
  g.phase='battle';
  g.wave=wave;
  const slots=activeSpawnSlots(g);
  g.lineup=waveRules(wave,slots.length);
  delete g.nextWaveTick;
  delete g.bossLeaked;
  const gate=(wave-1)%slots.length;
  const stream={id:g.nextId++,wave,remaining:g.lineup.count,total:g.lineup.count,perGate:g.lineup.perGate,spawnIn:0,gate,
    goldBudget:waveGoldBudget(wave),healthBudget:waveHealthBudget(wave)};
  for(const slot of slots)branch(g,stream,slot);
  g.waves.push(stream);
}

function waveFieldClear(game){
  return !game.waves.length&&!game.enemies.length;
}

function latestWaveSpawning(game){
  return game.waves?.some(stream=>stream.wave===game.wave&&stream.remaining>0);
}

function normalizeWaveCountdown(game){
  if(game.phase==='battle'&&(game.wave%checkpointSize===0||latestWaveSpawning(game)))delete game.nextWaveTick;
}

function scheduleWave(g){
  g.nextWaveTick=g.tick+waveGapSeconds*ticksPerSecond;
}

function updateSpawnQuota(game,stream){
  stream.remaining=activeSpawnSlots(game).reduce((total,slot)=>
    total+Math.max(0,stream.perGate-branch(game,stream,slot).spawned),0);
  stream.total=stream.remaining+Object.values(stream.results).reduce((total,row)=>total+row.spawned,0);
  if(stream.wave===game.wave&&game.lineup)game.lineup.count=stream.total;
}

function spawn(g,stream){
  const {wave}=stream;
  const slots=activeSpawnSlots(g);
  const {kind,boss,final,style,flying,immune,spawnInterval}=waveRules(wave);
  const tier=Math.floor((wave-1)/10);
  // Keep the old boss pace where it fits below the standard wave speed.
  const bossPace=enemyMoveSpeed*.86*(final ? .8 : 1)*(1+Math.min(wave-1,72)*.006);
  const speed=boss?Math.min(maxBossSpeed,bossPace):enemyMoveSpeed;
  const count=Math.min(slots.length,stream.remaining);
  let spawned=0;
  stream.gate=(stream.gate??0)%slots.length;
  for(let i=0;i<slots.length&&spawned<count;i++){
    const slot=slots[stream.gate];
    stream.gate=(stream.gate+1)%slots.length;
    const row=branch(g,stream,slot);
    if(stream.perGate!=null&&row.spawned>=stream.perGate)continue;
    const [x,y]=gates[slot];
    // Use each gate's spawn index so out-of-order kills still pay the exact total.
    const hp=stream.healthBudget==null?legacyWaveHealth(wave):waveShare(stream.healthBudget,stream.perGate,row.spawned);
    const bounty=stream.goldBudget==null?legacyKillGold(wave):waveShare(stream.goldBudget,stream.perGate,row.spawned);
    const beneficiary=gateBuilder(g,slot)?.id;
    row.spawned++;
    spawned++;
    g.enemies.push({id:g.nextId++,waveId:stream.id,slot,kind,x,y,to:{x,y},hp,max:hp,bounty,beneficiary,slow:0,
      boss,flying,immune,attackDamage:boss?bossCastleDamage:1,speed,
      armor:final?60:Math.min(78,boss?40+tier*5:5+Math.floor((wave-1)/3)+tier*8+(style==='Tank'?9:0)),
      magicResistance:final?52:Math.min(70,boss?35+tier*5:4+Math.floor((wave-1)/4)+tier*6)});
  }
  stream.remaining-=spawned;
  stream.spawnIn=spawnInterval-1;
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

function damageEvent(events,shot,amount){
  const source=shot.towerOrigin??shot.origin;
  if(amount>0&&source)events?.push({type:'damage',x:source.x,y:source.y,tower:shot.type,amount,critical:shot.critical===true});
}

function hit(g,enemy,shot,events,scale=1){
  const stats=enemyStats(enemy);
  const resistance=shot.damageType==='Magic'?stats.magicResistance:stats.armor;
  const reduction=Math.min(100,Math.max(0,resistance-(shot.penetration??0)))/100;
  const damage=Math.round(shot.power*scale*(1-reduction));
  const amount=Math.min(enemy.hp,damage);
  enemy.hp-=damage;
  if(amount>0&&shot.botSlot!=null){
    const stream=g.waves.find(s=>s.id===enemy.waveId);
    const row=branch(g,stream,shot.botSlot);
    if(row)row.damage[shot.type]=(row.damage[shot.type]??0)+amount;
  }
  damageEvent(events,shot,amount);
  return amount;
}

function applyCorrosion(g,sounds){
  for(const enemy of g.enemies)delete enemy.corroded;
  for(const tower of g.buildings){
    if(!towerOperational(tower)||tower.type!=='corrosion')continue;
    const origin=center(tower),radius=corrosionRadius(tower),reduction=corrosionReduction(tower.level);
    let active=false;
    for(const enemy of g.enemies){
      if(enemy.hp<=0||distance(enemy,origin)>radius)continue;
      enemy.corroded=Math.max(enemy.corroded??0,reduction);
      active=true;
    }
    if(active&&g.tick>=(tower.nextCue??0)){
      sounds?.push({name:'corrosion',...origin,lift:.9});
      tower.nextCue=g.tick+18;
    }
  }
}

function fight(g,sounds,events,auras,auraRadius){
  applyCorrosion(g,sounds);
  for(const enemy of g.enemies){
    const poison=enemy.poison;
    if(!poison)continue;
    if(g.tick===poison.nextTick){
      hit(g,enemy,poison,events);
      poison.nextTick+=poisonInterval;
    }
    if(g.tick>=poison.endsAt)delete enemy.poison;
  }
  for(const tower of g.buildings){
    const plan=plans[tower.type];
    if(!towerOperational(tower)){
      delete tower.targetId;
      continue;
    }
    if(!plan.range)continue;
    const radius=range(tower);
    const origin=center(tower);
    const eligible=e=>e.hp>0&&distance(e,origin)<=radius&&
      (tower.type!=='cannon'||!e.flying)&&
      (tower.type!=='roots'||(!e.immune&&!e.flying&&(e.rootedUntil??0)<=g.tick&&
        (!e.boss||e.rootedAt==null&&(e.rootedUntil??0)===0)));
    const beam=tower.type==='beam',flame=tower.type==='flame';
    const locked=beam&&g.enemies.find(e=>e.id===tower.targetId&&eligible(e));
    const target=locked||(tower.type==='poison'&&g.enemies.find(e=>!e.poison&&eligible(e)))||g.enemies.find(eligible);
    if(beam||flame){
      if(target)tower.targetId=target.id;
      else delete tower.targetId;
    }
    if(beam&&!locked)tower.lockedAt=g.tick;
    if(target)tower.angle=Math.atan2(target.y-origin.y,target.x-origin.x);
    if(!target||tower.cooldown>0)continue;
    // Carry fractions across shots so a speed aura reaches its stated attack rate.
    tower.cooldown=towerReload(tower)+Math.min(0,tower.cooldown??0);
    tower.firedAt=g.tick;
    if(tower.type==='roots'){
      const targets=g.enemies.filter(eligible).slice(0,rootTargets(tower.level));
      for(const enemy of targets){
        enemy.rootedAt=g.tick;
        enemy.rootedUntil=g.tick+rootDuration(tower.level)+1;
        sounds?.push({name:'roots',x:enemy.x,y:enemy.y});
      }
      continue;
    }
    const stats=towerStats(tower,g.buildings,towerAuras(tower,auras,auraRadius));
    const critical=stats.critChance>0&&(g.random??Math.random)()*100<stats.critChance;
    const shot={origin,botSlot:tower.botSlot,type:tower.type,target:target.id,critical,
      damageType:stats.damageType,penetration:stats.armorPenetration+stats.magicPenetration,
      power:Math.round(stats.damage*(critical?stats.critMultiplier:1))};
    if(beam||flame){
      if(g.tick>=(tower.nextCue??0)){
        sounds?.push({name:tower.type,...origin,lift:.9});
        tower.nextCue=g.tick+10;
      }
      if(beam)hit(g,target,shot,events,beamMultiplier(g.tick-tower.lockedAt));
      else for(const enemy of g.enemies){
        if(!eligible(enemy))continue;
        const direction=Math.atan2(enemy.y-origin.y,enemy.x-origin.x)-tower.angle;
        if(Math.cos(direction)>=Math.cos(flameHalfAngle))hit(g,enemy,shot,events);
      }
      continue;
    }
    sounds?.push({name:tower.type,...origin,lift:.9});
    Object.assign(shot,origin,{id:g.nextId++});
    if(tower.type==='cannon'){
      shot.aim={x:target.x,y:target.y};
      shot.blastRadius=cannonBlastRadius(tower.level);
    }
    if(tower.type==='poison')shot.poison={power:stats.poisonDamage,duration:poisonStats(tower.level).duration};
    if(tower.type==='glaive'){
      shot.bounces=glaiveBounces(tower);
      shot.hits=[];
    }
    if(tower.type==='frost'){
      shot.slowRadius=frostSlowRadius(tower.level);
      shot.frostTier=tower.level;
    }
    g.shots.push(shot);
  }
  const enemiesById=new Map(g.enemies.map(enemy=>[enemy.id,enemy])),ricochets=[];
  g.shots=g.shots.filter(shot=>{
    const target=enemiesById.get(shot.target);
    const cannon=shot.type==='cannon';
    if(cannon&&!shot.aim&&target&&!target.flying){
      // Saved shells from before fixed-point aiming still have a target ID.
      shot.aim={x:target.x,y:target.y};
    }
    const destination=cannon?shot.aim:target;
    if(!destination||!cannon&&target.hp<=0)return false;
    const speed=shot.type==='sniper'?3.6:shot.type==='glaive'?1.15:.85;
    const d=distance(shot,destination);
    if(d>speed){
      shot.x+=(destination.x-shot.x)*speed/d;
      shot.y+=(destination.y-shot.y)*speed/d;
      return true;
    }
    if(cannon){
      const blastRadius=shot.blastRadius??cannonBlastRadius(1);
      sounds?.push({name:'cannon-hit',...destination,blastRadius});
      let totalDamage=0;
      for(const enemy of g.enemies){
        if(enemy.hp>0&&!enemy.flying&&distance(destination,enemy)<=blastRadius){
          totalDamage+=hit(g,enemy,shot,undefined,enemy.id===shot.target?1:.75);
        }
      }
      damageEvent(events,shot,totalDamage);
      return false;
    }
    const impact={name:shot.type+'-hit',x:target.x,y:target.y,flying:target.flying};
    if(shot.slowRadius)impact.slowRadius=shot.slowRadius;
    sounds?.push(impact);
    hit(g,target,shot,events);
    if(shot.poison&&target.hp>0){
      const old=target.poison;
      if(!old||old.power<=shot.poison.power){
        target.poison={botSlot:shot.botSlot,origin:shot.origin,type:shot.type,damageType:shot.damageType,penetration:shot.penetration,
          power:shot.poison.power,nextTick:old?.nextTick??g.tick+poisonInterval,endsAt:g.tick+shot.poison.duration};
      }
    }
    if(shot.type==='frost'){
      const affected=shot.slowRadius?g.enemies.filter(e=>distance(target,e)<=shot.slowRadius):[target];
      for(const enemy of affected){
        if(enemy.immune||enemy.hp<=0)continue;
        (enemy.frostUntil??=[])[(shot.frostTier??2)-1]=g.tick+22;
      }
    }
    if(shot.bounces>0){
      const hits=[...shot.hits,target.id];
      let next,nearest=glaiveBounceRadius;
      for(const enemy of g.enemies){
        if(enemy.hp<=0||hits.includes(enemy.id))continue;
        const gap=distance(target,enemy);
        if(gap>nearest||next&&gap===nearest)continue;
        next=enemy;
        nearest=gap;
      }
      if(next){
        const origin={x:target.x,y:target.y};
        ricochets.push({...shot,...origin,origin,towerOrigin:shot.towerOrigin??shot.origin,id:g.nextId++,target:next.id,
          originFlying:Boolean(target.flying),bounces:shot.bounces-1,hits});
      }
    }
    return false;
  });
  g.shots.push(...ricochets);
  g.enemies=g.enemies.filter(enemy=>{
    if(enemy.hp>0)return true;
    const stream=g.waves.find(s=>s.id===enemy.waveId);
    const gold=enemy.bounty??legacyKillGold(stream?.wave||1);
    const row=branch(g,stream,enemy.slot);
    if(row){row.kills++;row.earned+=gold;}
    const beneficiary=enemy.beneficiary??gateBuilder(g,enemy.slot)?.id??0;
    if(beneficiary>=8&&!goldWallet(g,beneficiary))refund(g,beneficiary-8,gold);
    else addGold(g,beneficiary,gold);
    events?.push({type:'death',x:enemy.x,y:enemy.y,flying:enemy.flying,boss:enemy.boss,gold});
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
  for(const bot of g.builders){
    if(!bot.bot||!bot.investNow&&g.tick%ticksPerSecond!==1)continue;
    delete bot.investNow;
    playBot(g,bot,command);
    parkBot(g,bot);
  }
  finishUpgrade(g,g,events,sounds);
  for(const b of g.buildings){
    finishUpgrade(g,b,events,sounds);
    const trainee=b.training?.[0];
    if(trainee&&trainee.endsAt<=g.tick){
      b.training.shift();
      const point=academySpawn(g,b);
      const worker={...point,id:g.nextId++,owner:trainee.owner,role:'worker',name:'Worker'};
      setGathering(worker,academyRally(g,b)??closestSource(g,point));
      (g.workers??=[]).push(worker);
      events?.push({type:'trained',recipient:trainee.owner});
    }
  }
  const auras=activeAuras(g.buildings);
  const auraRadius=auraRange(g);
  for(const tower of g.buildings)if(tower.cooldown>0)tower.cooldown-=fireRate(towerAuras(tower,auras,auraRadius));
  for(const builder of [...g.builders,...g.workers??[]]){
    if(builder.delivery){
      const {x,y}=builder.delivery,kind=builder.cargo?.kind;
      const site=g.buildings.find(b=>b.x===x&&b.y===y);
      if(!kind||!acceptsResource(site,kind))setGathering(builder,null);
      else if(deliverResources(g,builder,site,events))setGathering(builder,closestSource(g,builder,kind));
      continue;
    }
    if(builder.gather){
      gatherResources(g,builder,events);
      continue;
    }
    const site=builder.job!=null?g.buildings.find(b=>!b.ready&&key(b.x,b.y)===builder.job):null;
    if(builder.job!=null&&!site){
      nextConstruction(g,builder);
      continue;
    }
    if(builder.to){
      if(!advance(builder,builderSpeed(g)))continue;
      delete builder.to;
      if(site){
        site.startedAt=g.tick;
        site.buildRate=buildSpeed(g);
        continue;
      }
    }
    if(site){
      if(site.startedAt==null){
        site.startedAt=g.tick;
        site.buildRate=buildSpeed(g);
      }
      if(constructionTicks(site,g.tick)<buildTicks)continue;
      site.ready=true;
      if(builder.bot)builder.waiting=false;
      delete site.startedAt;
      delete site.workDone;
      delete site.buildRate;
      sounds?.push({name:'build',...center(site),lift:.75});
      events?.push({type:'buildComplete',recipient:site.owner??builder.id,name:buildingName(site.type)});
      nextConstruction(g,builder);
    }else if(builder.queue?.length){
      nextConstruction(g,builder);
    }
  }
  if(g.phase!=='battle')return;
  if(g.nextWaveTick!=null&&g.tick>=g.nextWaveTick&&!latestWaveSpawning(g)){
    beginWave(g);
    events?.push({type:'waveStart',wave:g.wave});
  }
  for(const stream of g.waves)if(stream.remaining&&stream.spawnIn--<=0)spawn(g,stream);
  if(g.nextWaveTick==null&&g.wave%checkpointSize!==0&&!latestWaveSpawning(g))scheduleWave(g);
  for(const enemy of g.enemies){
    if(enemy.hp<=0||(enemy.rootedUntil??0)>g.tick)continue;
    const stats=enemyStats(enemy);
    const speed=stats.speed*(1-frostSlow(enemy,g.tick));
    let arrived=false;
    const field=currentRoutes(g);
    if(enemy.flying&&!field.openTile(Math.round(enemy.x),Math.round(enemy.y))){
      // Old saves can have flyers inside a tower footprint or above a bank.
      Object.assign(enemy,nearest(enemy,field.openTile));
    }
    if(field.hasRoute(enemy))arrived=field.move(enemy,speed);
    else{
      const building=field.advanceBlocked(enemy,speed);
      if(building){
        removeBuilding(g,building);
        events?.push({type:'collapse',...center(building)});
      }
    }
    if(enemy.slow>0)enemy.slow--;
    if(arrived){
      const before=g.lives;
      enemy.arrived=true;
      if(!g.godMode)g.lives=Math.max(0,g.lives-stats.attackDamage);
      if(stats.attackDamage===bossCastleDamage&&g.lives<before)g.bossLeaked=true;
      const row=branch(g,g.waves.find(s=>s.id===enemy.waveId),enemy.slot);
      if(row){row.leaks++;row.livesLost+=before-g.lives;row.remainingHP+=enemy.hp;}
      events?.push({type:g.godMode?'escape':'lifeLost',x:enemy.x,y:enemy.y,flying:enemy.flying,livesLost:before-g.lives});
      if(!g.lives){g.phase='lost';break;}
    }
  }
  g.enemies=g.enemies.filter(e=>!e.arrived);
  if(g.phase==='lost'){
    for(const stream of g.waves)recordWave(g,stream,{partial:true});
    return;
  }
  fight(g,sounds,events,auras,auraRadius);
  const alive=new Set(g.enemies.map(enemy=>enemy.waveId));
  g.waves=g.waves.filter(stream=>{
    if(stream.remaining||alive.has(stream.id))return true;
    const gold=waveCompletionGold(g);
    const humans=activeSpawnSlots(g).map(slot=>gateBuilder(g,slot)).filter(player=>player&&!player.bot);
    const shares=humans.length>1?Object.fromEntries(humans.map(({id},index)=>[id,waveShare(gold,humans.length,index)])):null;
    if(shares)for(const {id} of humans)addGold(g,id,shares[id]);
    else addGold(g,humans[0]?.id??0,gold);
    recordWave(g,stream,{completionGold:gold});
    events?.push({type:'waveComplete',wave:stream.wave,gold,...(shares&&{shares})});
    return false;
  });
  if(!waveFieldClear(g)||g.shots.some(shot=>shot.type==='cannon'))return;
  if(g.wave%checkpointSize===0){
    delete g.nextWaveTick;
    g.checkpoint=g.wave;
    if(!g.bossLeaked)g.lives=maxCastleLives(g);
    delete g.bossLeaked;
    g.phase=g.wave>=waveCount?'won':'prepare';
    g.shots=[];
    for(const tower of g.buildings)tower.cooldown=0;
    if(g.phase==='prepare')events?.push({type:'checkpoint',wave:g.wave});
  }
}
