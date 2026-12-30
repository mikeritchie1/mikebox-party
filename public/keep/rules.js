import {campaignEnemies,campaignThemes} from './campaign.js';

export const width=211, height=203, cx=105, cy=101;
export const castleLives=30;
export const maxCastleLives=game=>game.maxLives??castleLives;
export const castleLifeCost=game=>120+60*(maxCastleLives(game)-castleLives);
export const startingGold=500;
export const startingTowerLimit=20;
export const towerCapacityMessage='Tower capacity reached. Increase capacity at the Town Hall.';
export const baseTowerLimit=game=>game.towerLimit??startingTowerLimit;
export const towerLimit=game=>baseTowerLimit(game)+5*game.buildings.reduce((bonus,b)=>
  b.ready&&b.type==='works'?Math.max(bonus,b.level-1):bonus,0);
export const towerLimitCost=game=>140+90*((baseTowerLimit(game)-startingTowerLimit)/10);
export const builderSpeedLevel=game=>game.builderSpeedLevel??1;
export const builderSpeedCost=game=>[130,210][builderSpeedLevel(game)-1];
export const builderSpeed=game=>[builderStats.speed,.78,1.08][builderSpeedLevel(game)-1];
export const buildSpeedLevel=game=>game.buildSpeedLevel??0;
export const buildSpeedCost=game=>[650,1200,2000][buildSpeedLevel(game)];
export const buildSpeed=game=>[1,1.5,2,3][buildSpeedLevel(game)];
export const resaleLevel=game=>game.resaleLevel??0;
export const resaleCost=game=>[400,650,950,1350,1850][resaleLevel(game)];
export const resalePercent=game=>50+10*resaleLevel(game);
export const waveGoldLevel=game=>game.waveGoldLevel??0;
export const waveGoldUpgradeCost=game=>[400,650,950,1350][waveGoldLevel(game)];
export const waveCompletionGold=game=>100*(1+waveGoldLevel(game));
export const auraRangeLevel=game=>game.auraRangeLevel??0;
export const auraRangeCost=game=>[250,550,1100][auraRangeLevel(game)];
export const auraRange=game=>plans.aura.auraRadius+[0,1.25,2.75,4.5][auraRangeLevel(game)];
export const goldPrice=(game,price)=>game.infiniteGold?0:price;
export const treeYield=20;
export const goldDepositYield=250;
export const cargoCapacity=game=>5+5*(game.cargoLevel??0);
export const cargoUpgradeCost=game=>[300,650][game.cargoLevel??0];
export const gatheringTicks=game=>[8,6,4][game.gatheringLevel??0];
export const gatheringUpgradeCost=game=>[350,750][game.gatheringLevel??0];
export const unitCapacity=game=>5*Math.max(1,Math.min(3,1+(game.unitCapacityLevel??0)),
  ...game.buildings.filter(b=>b.type==='academy'&&b.ready).map(b=>b.level));
export const blinkCost=game=>game.blinkUnlocked?undefined:350;
export const trainingCost={worker:50};
export const trainingTicks=40;
export const trainedCount=game=>(game.workers?.length??0)+game.buildings.reduce((sum,b)=>sum+(b.training?.length??0),0);
export const approachNames=['West','East','North','South'];
export const maxBuilders=8;
const approaches=[
  {side:-1,vertical:false},{side:1,vertical:false},{side:-1,vertical:true},{side:1,vertical:true}
];
function approachPoint({side,vertical},depth,offset){
  return [cx+side*(vertical?-offset:depth),cy+side*(vertical?depth:offset)];
}
export function approachFoundation(slot,depth,offset){
  const [x,y]=approachPoint(approaches[slot%approaches.length],depth+.5,offset+.5);
  return {x:Math.floor(x),y:Math.floor(y)};
}
export const buildingOwner=building=>building.owner??(building.botSlot==null?0:8+building.botSlot);
export const ownsBuilding=(building,id)=>buildingOwner(building)===id;
export const hasBuilding=(game,type,id)=>game.buildings.some(b=>b.type===type&&ownsBuilding(b,id));
export const goldWallet=(game,id)=>id===0?game:game.builders.find(builder=>builder.id===id);
export const playerGold=(game,id)=>goldWallet(game,id)?.gold??startingGold;
export const playerColors=[0x278bea,0xc74436,0x409434,0xffba32,0x9654de,0xf082c5,0xeee0aa,0x33c4b4];
export const playerColor=(player,slot)=>playerColors[(player?.spawnSlot??slot??player?.id??0)%playerColors.length];
export const cssPlayerColor=color=>'#'+color.toString(16).padStart(6,'0');
const approachEnd=({vertical})=>vertical?cy:cx;
const forkOffset=-24;
export const gates=[32,-32].flatMap(branch=>approaches.map(approach=>
  approachPoint(approach,approachEnd(approach)-2,forkOffset+branch)
));
const allSpawnSlots=gates.map((_,slot)=>slot);
export const activeSpawnSlots=game=>game.spawnSlots?.length?game.spawnSlots:allSpawnSlots;
export const gateBuilder=(game,slot)=>game.builders.find(builder=>
  game.gateOwners?builder.id===game.gateOwners[slot]:(builder.spawnSlot??builder.id)===slot);
export function builderStart(id){
  const [x,y]=approachPoint(approaches[id%approaches.length],7,id<approaches.length?-2:2);
  return {x,y};
}
export const plans={
  bolt:{name:'Ballista',cost:120,range:6,power:12,reload:6,damageType:'Physical',penetration:15,info:'Fast single shots'},
  cannon:{name:'Cannon',cost:200,range:5.2,power:32,reload:17,damageType:'Physical',penetration:5,info:'Ground only · Shells explode at the aim point'},
  frost:{name:'Frostspire',cost:350,range:5,power:7,reload:9,damageType:'Magic',penetration:12,info:'Slows nearby enemies on impact.'},
  glaive:{name:'Glaive tower',cost:600,range:6.2,power:28,reload:10,damageType:'Physical',penetration:10,critChance:10,
    info:'Throws a glaive that ricochets between nearby enemies.'},
  sniper:{name:'Sniper tower',cost:1000,range:18,power:155,reload:38,damageType:'Physical',penetration:30,critChance:5,critMultiplier:3,
    info:'Very long range, slow reload, and triple-damage critical hits.'},
  aura:{name:'Aura tower',cost:100,auraRadius:7.5,info:'Upgrade to choose a damage, speed, or precision aura.'},
  poison:{name:'Poison tower',cost:1500,range:7.6,power:14,reload:9,damageType:'Magic',penetration:8,
    info:'Low-impact darts apply a stronger poison that deals damage over time.'},
  flame:{name:'Flamethrower tower',cost:2250,range:6.6,power:13,reload:2,damageType:'Magic',penetration:6,
    info:'Scorches all enemies in a continuous cone of fire.'},
  beam:{name:'Beam tower',cost:3200,range:10,power:17,reload:2,damageType:'Magic',penetration:9,
    info:'Locks onto one enemy. Damage rises the longer the beam stays on it.'},
  roots:{name:'Entanglement tower',cost:4400,range:9,power:0,reload:34,damageType:'Magic',penetration:0,
    info:'Pins multiple ground enemies in place. Each boss can be rooted once.'},
  corrosion:{name:'Corrosion tower',cost:5600,auraRadius:9,
    info:'Weakens the armor of nearby enemies.'},
  works:{name:'Town Hall',cost:400,info:'Accepts wood and gold, and researches Blink and capacity upgrades.'},
  research:{name:'Research Center',cost:600,info:'Unlocks advanced towers. Each level unlocks more tower designs.'},
  forge:{name:'Forge',cost:800,info:'Increases tower damage by 10% per level.'},
  academy:{name:'Academy',cost:200,info:'Trains workers and researches gathering speed and carrying capacity.'},
  lumber:{name:'Lumber mill',cost:200,info:'Workers can drop off wood here.'},
  bank:{name:'Bank',cost:200,info:'Accepts gold from workers and researches wave rewards and sale refunds.'},
  trade:{name:'Trade Center',cost:650,info:'Send gold to another player.'}
};
export const auraTypes={
  damage:{name:'Damage aura',stat:'damage',bonuses:[.20,.30,.45],color:0x54baff},
  speed:{name:'Speed aura',stat:'attack speed',bonuses:[.25,.38,.55],color:0xffc059},
  precision:{name:'Precision aura',stat:'critical hit chance',bonuses:[10,17,25],color:0xf98cff}
};
export const auraBonus=(kind,level)=>auraTypes[kind].bonuses[level-2]??0;
export const auraEffectDescription=(kind,bonus)=>kind==='precision'?
  '+'+bonus+' percentage points critical hit chance':
  '+'+Math.round(bonus*100)+'% '+auraTypes[kind].stat;
export const auraDescription=(kind,level)=>auraEffectDescription(kind,auraBonus(kind,level));
export const poisonStats=level=>({power:[15,32,60][level-1],duration:[35,40,45][level-1]});
export const poisonInterval=5;
export const flameHalfAngle=Math.PI/7;
export const beamMultiplier=ticks=>1+Math.min(8,Math.floor(ticks/8));
export const rootDuration=level=>[18,24,30][level-1];
export const rootTargets=level=>level+1;
export const towerReload=tower=>plans[tower.type].reload;
export const corrosionReduction=level=>[.55,.7,.85][level-1];
export const corrosionRadius=tower=>plans.corrosion.auraRadius+(tower.level-1)*.4;
export const glaiveBounceRadius=3;
export const glaiveBounces=tower=>tower.level+1;
export const frostSlowRadius=level=>[1.1,1.45,2.55][level-1]??0;
export const frostSlowStrength=level=>[.3,.5,.65][level-1]??0;
export function frostSlow(enemy,tick){
  if(enemy.immune)return 0;
  const activeTier=(enemy.frostUntil?.findLastIndex(endsAt=>endsAt>tick)??-1)+1;
  return Math.max(frostSlowStrength(activeTier),enemy.slow>0?.5:0);
}
export const cannonBlastRadius=level=>[1.85,2.4,2.95][level-1]??1.85;
export const key=(x,y)=>y*width+x;
// A building is addressed by its north-west tile. Combat uses its center.
export const footprint=({x,y})=>[{x,y},{x:x+1,y},{x,y:y+1},{x:x+1,y:y+1}];
export const center=({x,y})=>({x:x+.5,y:y+.5});
export function workPoint({x,y},from,size=2){
  const clearance=size===1?.28:.35;
  const left=x-.5,right=x+size-.5,top=y-.5,bottom=y+size-.5;
  if(!from)return {x:x+.5,y:bottom+clearance<height?bottom+clearance:top-clearance};
  // Project the unit onto each edge and stand just outside the footprint.
  const across=Math.max(0,left,Math.min(right,from.x));
  const along=Math.max(0,top,Math.min(bottom,from.y));
  const sides=[
    {x:across,y:bottom+clearance},{x:across,y:top-clearance},
    {x:left-clearance,y:along},{x:right+clearance,y:along}
  ];
  let closest,shortest=Infinity;
  for(const point of sides){
    if(point.x<0||point.x>=width||point.y<0||point.y>=height)continue;
    const length=distance(from,point);
    if(length<shortest){
      closest=point;
      shortest=length;
    }
  }
  return closest;
}
export const covers=(b,x,y)=>x>=b.x&&x<=b.x+1&&y>=b.y&&y<=b.y+1;
export const isTower=type=>Boolean(plans[type]?.range||plans[type]?.auraRadius);
export function buildingName(type,aura){
  const name=auraTypes[aura]?.name??plans[type]?.name;
  return name&&isTower(type)&&!/ tower$/i.test(name)?name+' tower':name;
}
export const usedTowerSlots=game=>game.buildings.filter(b=>b.botSlot==null&&isTower(b.type)).length;
export const buildableTile=(type,x,y,game)=>foundationTile(type,x,y)&&(!game||!resourceAt(game,x,y));
export const buildable=(b,game)=>Object.hasOwn(plans,b.type)&&footprint(b).every(p=>
  buildableTile(b.type,p.x,p.y,game));
export const withinFoundation=(site,point,margin=.24,size=2)=>point.x>site.x-.5-margin&&point.x<site.x+size-.5+margin&&
  point.y>site.y-.5-margin&&point.y<site.y+size-.5+margin;
export const overlaps=(a,b)=>Math.abs(a.x-b.x)<2&&Math.abs(a.y-b.y)<2;
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const structureUpgradePrices={research:[0,1200,2500,4000],forge:[0,850,1500],works:[0,750,1250],academy:[0,450,950],aura:[0,1100,1650,2450]};
const towerUpgradeMultipliers=[0,2.1,3.35,7.1];
const structureUpgradeMultipliers=[0,1.25,1.9,2.6];
export const upgradeCost=b=>structureUpgradePrices[b.type]?.[b.level]??
  10*Math.round(plans[b.type].cost*(isTower(b.type)?towerUpgradeMultipliers:structureUpgradeMultipliers)[b.level]/10);
export const researchRequirements={glaive:1,sniper:2,aura:2,poison:2,flame:3,beam:3,roots:4,corrosion:4};
export function researchTier(game,slot){
  return game.buildings.reduce((tier,b)=>b.type==='research'&&b.ready&&b.botSlot===slot?Math.max(tier,b.level):tier,0);
}
export function towerRequirement(type){
  const tier=researchRequirements[type];
  return tier?'Requires a completed Research Center at level '+tier+' or higher.':'';
}
export const maxLevel=type=>['aura','research'].includes(type)?4:isTower(type)||['forge','works','academy'].includes(type)?3:1;
export function buildingInvestment(building){
  if(building.paid!=null)return building.paid;
  // Older saves can have a level without a record of the gold spent.
  let invested=plans[building.type].cost;
  for(let level=1;level<building.level;level++){
    invested+=upgradeCost({type:building.type,level});
  }
  return invested;
}
export const sellRefund=(game,b)=>Math.floor(buildingInvestment(b)*resalePercent(game)/100);
export const range=b=>plans[b.type].range+(b.level-1)*.4;
export const towerOperational=tower=>tower.ready&&!tower.upgrade;
export const activeAuras=buildings=>buildings.filter(b=>b.type==='aura'&&towerOperational(b)&&Object.hasOwn(auraTypes,b.aura));
export function towerAuras(tower,auras,radius=plans.aura.auraRadius){
  const effects={damage:0,speed:0,precision:0};
  if(!tower.ready||!plans[tower.type].range)return effects;
  const origin=center(tower);
  for(const aura of auras){
    if(distance(origin,center(aura))<=radius)effects[aura.aura]=Math.max(effects[aura.aura],auraBonus(aura.aura,aura.level));
  }
  return effects;
}
export const fireRate=effects=>1+effects.speed;
export function towerStats(tower,buildings,effects=towerAuras(tower,activeAuras(buildings))){
  const plan=plans[tower.type];
  const physical=plan.damageType==='Physical';
  let forgeLevel=0;
  for(const building of buildings){
    if(!building.ready||building.type!=='forge'||building.botSlot!==tower.botSlot)continue;
    forgeLevel=Math.max(forgeLevel,Math.min(building.level,3));
  }
  const forgeBonus=1+.1*forgeLevel;
  const tierDamage=[0,1,2.2,4.6][tower.level];
  const advancedBonus=researchRequirements[tower.type]&&tower.level===3?1.25:1;
  const damageBoost=forgeBonus*tierDamage*advancedBonus*(1+effects.damage);
  return {
    damageType:plan.damageType, damage:Math.round(plan.power*damageBoost),
    poisonDamage:tower.type==='poison'?Math.round(poisonStats(tower.level).power*forgeBonus*(1+effects.damage)):undefined,
    range:range(tower), attacksPerSecond:tower.upgrade?0:ticksPerSecond*fireRate(effects)/towerReload(tower),
    armorPenetration:physical?plan.penetration+5*(tower.level-1):0, magicPenetration:physical?0:plan.penetration,
    critChance:Math.min(100,(tower.critChance??plan.critChance??0)+effects.precision),
    critMultiplier:tower.critMultiplier??plan.critMultiplier??1.5
  };
}
export const buildTicks=30;
export const constructionTicks=(site,tick)=>Math.min(buildTicks,(site.workDone??0)+
  (site.startedAt==null?0:Math.max(0,tick-site.startedAt)*(site.buildRate??1)));
export const themes=['Pastures & wilds','Goblin clans','Ashlands',...campaignThemes];
// Order defines progression. Each creature has its own rig or equipment profile.
const roster=[
  ['sheep','Sheep'],['hen','Hen'],['pig','Pig'],['hare','Hare'],['goat','Mountain goat'],
  ['boar','Wild boar'],['hawk','Redtail hawk'],['wolf','Dire wolf'],['stag','Royal stag'],['bull','Ironhorn bull'],
  ['scout','Goblin scout'],['slinger','Goblin slinger'],['guard','Shield bearer'],['bat','Cave bat'],['sapper','Powder sapper'],
  ['shaman','Moss shaman'],['spearman','Thorn spearman'],['berserker','Axe berserker'],['knight','Blacksteel knight'],['king','Goblin king'],
  ['raven','Storm raven'],['imp','Ember imp'],['orc','Orc crusher'],['jackal','Dune jackal'],['cultist','Cinder priest'],
  ['troll','Basalt troll'],['reaper','Ash reaper'],['drake','Fire drake'],['infernal','Magma giant'],['demon','Lord of cinders'],
  ...Object.entries(campaignEnemies).map(([kind,unit])=>[kind,unit.name])
];
export const waveCount=roster.length;
export const checkpointSize=10;
export const waveGapSeconds=15;
export const ticksPerSecond=10;
export const blinkCooldownTicks=5*ticksPerSecond;
export const blinkRemaining=(builder,game)=>Math.max(0,(builder.blinkReadyAt??0)-game.tick);
export const upgradeTicks=5*ticksPerSecond;
const structureUpgradeSeconds=[5,20,45];
export const levelUpgradeTicks=building=>isTower(building.type)?upgradeTicks:
  (structureUpgradeSeconds[building.level-1]??structureUpgradeSeconds[0])*ticksPerSecond;
export const upgradeProgress=(project,tick)=>Math.max(0,Math.min(1,1-(project.endsAt-tick)/(project.duration??upgradeTicks)));
export const sharedUpgrade=(game,kind)=>game.buildings.find(b=>b.upgrade?.kind===kind)?.upgrade;
export const unitNames=Object.fromEntries(roster);
export function waveRules(wave,gateCount=1){
  const [kind,name]=roster[wave-1];
  const unit=campaignEnemies[kind];
  const theme=themes[Math.floor((wave-1)/10)];
  const final=wave===waveCount,boss=wave%checkpointSize===0;
  const flying=unit?.flying??wave%7===0;
  const immune=unit?unit.style==='Immune'||final:wave%10===5;
  const style=unit?.style==='Immune'?'Standard':unit?.style??['Standard','Standard','Swarm','Tank','Haste'][wave%5];
  const label=final?'Final boss':boss?'Boss':style==='Haste'?'Standard':style;
  const tags=[name,label,flying&&'Flying',immune&&'Immune'].filter(Boolean);
  const group=Math.floor((wave-1)/5)%3;
  const counts={Swarm:[30,36,40],Tank:[8,10,12]};
  const perGate=boss?1:(counts[style]?.[group]??[18,20,16][(wave-1)%3]);
  const count=perGate*gateCount;
  const spawnInterval=boss?6:6+Math.min(8,Math.max(0,Math.ceil((24-perGate)/2)));
  return {theme,kind,boss,final,flying,flyer:flying?kind:null,immune,style,tags,
    count,perGate,spawnInterval};
}
// Local adjustments for fast packs that bypass most of the maze.
const waveModifiers={19:.9,23:.85,24:.85,27:.85,69:.9,85:.9,94:.85,99:.92};
export function legacyWaveHealth(wave){
  const {style,boss,final,flying,immune}=waveRules(wave);
  const base=10+wave*2+wave**2*.12-Math.max(0,wave-25)**2*.065;
  const factor=final?8:boss?7:({Swarm:.75,Tank:1.9,Haste:1.05}[style]??1);
  return 10*Math.round(base*(waveModifiers[wave]??1)*factor*(flying ? (style==='Haste' ? .64 : .8) : 1)*(immune ? .9 : 1)/10);
}
export const legacyKillGold=wave=>wave===1?5:wave<6?7:10+8*Math.floor((wave-6)/10);
export const waveGoldBudget=wave=>90+12*(wave-1)+Math.floor((wave-1)**2/25);
export function waveHealthBudget(wave){
  const n=wave-1;
  return 180+30*n+Math.round(1.3*n*n-.85*Math.max(0,n-24)**2);
}
export const waveShare=(budget,count,index)=>Math.floor(budget/count)+Number(index<budget%count);
export const enemyMoveSpeed=.28;
export const bossCastleDamage=10;
export function enemyStats(enemy){
  return {
    attackDamage:enemy.boss||enemy.kind==='satan'?bossCastleDamage:1,
    speed:enemy.speed??(enemy.boss?enemyMoveSpeed*.86:enemyMoveSpeed),
    armor:Math.round((enemy.armor??0)*(1-(enemy.corroded??0))), magicResistance:enemy.magicResistance??0
  };
}
export const builderStats={health:100,attackDamage:0,speed:.52,armor:0,magicResistance:0};
// Four switchbacks lead inward. Each outer fork mirrors its two branches
// across the center of its shared lane.
const tiles=Array(width*height).fill('grass');
const plazaRadius=11;
for(const approach of approaches){
  const end=approachEnd(approach),split=78;
  function paint(points,widths,branch=false){
    for(let i=1;i<points.length;i++){
      const [a,b]=points[i-1],[u,v]=points[i],r=Math.floor(widths[i-1]/2);
      for(let d=a-r+(branch?0:1);d<=Math.min(branch?end:split,u+r);d++){
        for(let offset=Math.min(b,v)-r+(branch?0:1);offset<=Math.max(b,v)+r;offset++){
          const [x,y]=approachPoint(approach,d,offset);
          const inner=d>plazaRadius&&d<=plazaRadius+3;
          const bridge=!branch&&i===4&&Math.abs(offset)<=2;
          tiles[key(x,y)]=inner||bridge?'stone':'road';
        }
      }
    }
  }
  paint([[0,0],[40,0],[40,24],[65,24],[65,forkOffset],[split,forkOffset]],[10,8,20,12,14]);
  for(const branch of [-1,1]){
    const inner=forkOffset+branch*22,outer=forkOffset+branch*32;
    paint([[split,forkOffset],[split,inner],[90,inner],[90,outer],[end,outer]],[9,9,9,9],true);
  }
}
for(let y=cy-plazaRadius;y<=cy+plazaRadius;y++){
  for(let x=cx-plazaRadius;x<=cx+plazaRadius;x++)tiles[key(x,y)]='road';
}
for(const [x,y] of gates){
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)tiles[key(x+dx,y+dy)]='gate';
}
for(let y=cy-1;y<=cy+1;y++)for(let x=cx-1;x<=cx+1;x++)tiles[key(x,y)]='keep';
export function terrain(x,y){
  return x<0||x>=width||y<0||y>=height?'grass':tiles[key(x,y)];
}
export const elevation=(x,y)=>terrain(Math.round(x),Math.round(y))==='grass' ? .43 : 0;
const isMapTile=(x,y)=>Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<width&&y<height;
export function naturalResource(x,y){
  if(!isMapTile(x,y)||terrain(x,y)!=='grass'||[[-1,0],[1,0],[0,-1],[0,1]].some(([dx,dy])=>terrain(x+dx,y+dy)!=='grass'))return;
  const sx=Math.abs(x-cx),sy=Math.abs(y-cy);
  if((sx===12&&sy===12)||(sx%24===10&&sy%24===10))return 'gold';
  const forest=Math.sin(x*.51)+Math.cos(y*.49)+Math.sin((x+y)*.22);
  const roll=(Math.imul(x+433,92837111)^Math.imul(y+613,689287499))>>>0;
  if(roll%100<(forest>.7?38:7))return 'wood';
}
export function resourceRemaining(game,x,y,kind=naturalResource(x,y)){
  const tile=key(x,y);
  if(kind==='wood')return game.trees?.[tile]??treeYield;
  if(kind==='gold')return game.deposits?.[tile]??goldDepositYield;
  return 0;
}
export function resourceAt(game,x,y){
  const kind=naturalResource(x,y);
  if(kind&&resourceRemaining(game,x,y,kind)>0)return kind;
}
export function acceptsResource(building,kind){
  return building?.ready&&(building.type==='works'||kind==='wood'&&building.type==='lumber'||
    kind==='gold'&&building.type==='bank');
}
export function foundationTile(type,x,y){
  return isMapTile(x,y)&&terrain(x,y)===(isTower(type)?'road':'grass');
}
// Older saves could place either class on either level.
export function levelFoundation(site){
  const kind=terrain(site.x,site.y);
  return (kind==='road'||kind==='grass')&&footprint(site).every(({x,y})=>isMapTile(x,y)&&terrain(x,y)===kind);
}
