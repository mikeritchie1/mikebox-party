export const width=211, height=203, cx=105, cy=101;
export const castleLives=30;
export const maxCastleLives=game=>game.maxLives??castleLives;
export const castleLifeCost=game=>120+60*(maxCastleLives(game)-castleLives);
export const startingGold=660;
export const startingTowerLimit=20;
export const towerLimit=game=>game.towerLimit??startingTowerLimit;
export const towerLimitCost=game=>140+90*((towerLimit(game)-startingTowerLimit)/10);
export const builderSpeedLevel=game=>game.builderSpeedLevel??1;
export const builderSpeedCost=game=>[130,210][builderSpeedLevel(game)-1];
export const builderSpeed=game=>[builderStats.speed,.78,1.08][builderSpeedLevel(game)-1];
export const resaleLevel=game=>game.resaleLevel??0;
export const resaleCost=game=>[400,650,950,1350,1850][resaleLevel(game)];
export const resalePercent=game=>50+10*resaleLevel(game);
export const goldPrice=(game,price)=>game.infiniteGold?0:price;
export const approachNames=['West','East','North','South'];
export const maxBuilders=8;
const approaches=[
  {side:-1,vertical:false},{side:1,vertical:false},{side:-1,vertical:true},{side:1,vertical:true}
];
function approachPoint({side,vertical},depth,offset){
  return [cx+side*(vertical?-offset:depth),cy+side*(vertical?depth:offset)];
}
const approachEnd=({vertical})=>vertical?cy:cx;
const forkOffset=-24;
export const gates=[32,-32].flatMap(branch=>approaches.map(approach=>
  approachPoint(approach,approachEnd(approach)-2,forkOffset+branch)
));
export function builderStart(id){
  const [x,y]=approachPoint(approaches[id%approaches.length],7,id<approaches.length?-2:2);
  return {x,y};
}
export const plans={
  bolt:{name:'Ballista',cost:55,range:4.6,power:12,reload:6,damageType:'Physical',penetration:15,info:'Fast single shots'},
  cannon:{name:'Cannon',cost:90,range:4,power:26,reload:17,damageType:'Physical',penetration:5,info:'Blast nearby foes'},
  frost:{name:'Frostspire',cost:75,range:3.8,power:7,reload:9,damageType:'Magic',penetration:12,info:'Slows enemies by half. Upgrades widen the slow.'},
  glaive:{name:'Glaive tower',cost:95,range:4.3,power:13,reload:13,damageType:'Physical',penetration:10,critChance:10,
    info:'Ricochets to nearby enemies. Each upgrade adds a bounce.'},
  sniper:{name:'Sniper tower',cost:150,range:13.5,power:78,reload:48,damageType:'Physical',penetration:30,critChance:5,critMultiplier:3,
    info:'Very long range, slow reload, and triple-damage critical hits.'},
  aura:{name:'Aura tower',cost:120,auraRadius:7.5,info:'Upgrade to choose a damage or attack-speed aura.'},
  mine:{name:'Gold mine',cost:100,info:'+1 gold per level for each enemy defeated'},
  forge:{name:'Forge',cost:130,info:'+15% damage per level. Levels 2–4 add 5% crit chance each.'},
  works:{name:'Town Hall',cost:120,info:'Upgrade tower capacity and builder movement speed.'},
  research:{name:'Research Center',cost:110,info:'Research upgrades will be available here in a future update.'},
  bank:{name:'Bank',cost:180,info:'Upgrade the gold refund you receive when selling buildings.'}
};
export const auraTypes={
  damage:{name:'Damage aura',bonus:.20,color:0x54baff},
  speed:{name:'Speed aura',bonus:.25,color:0xffc059}
};
export const glaiveBounceRadius=3;
export const glaiveBounces=tower=>tower.level+1;
export const frostSlowRadius=level=>[0,1.45,2.55][level-1]??0;
export const key=(x,y)=>y*width+x;
// A building is addressed by its north-west tile. Combat uses its center.
export const footprint=({x,y})=>[{x,y},{x:x+1,y},{x,y:y+1},{x:x+1,y:y+1}];
export const center=({x,y})=>({x:x+.5,y:y+.5});
export const covers=(b,x,y)=>x>=b.x&&x<=b.x+1&&y>=b.y&&y<=b.y+1;
export const isTower=type=>Boolean(plans[type].range||plans[type].auraRadius);
export const usedTowerSlots=game=>game.buildings.filter(b=>isTower(b.type)).length;
export const buildable=b=>Object.hasOwn(plans,b.type)&&footprint(b).every(p=>foundationTile(b.type,p.x,p.y));
export const withinFoundation=(site,point,margin=.24)=>point.x>site.x-.5-margin&&point.x<site.x+1.5+margin&&
  point.y>site.y-.5-margin&&point.y<site.y+1.5+margin;
export const overlaps=(a,b)=>Math.abs(a.x-b.x)<2&&Math.abs(a.y-b.y)<2;
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export const upgradeCost=b=>Math.ceil(plans[b.type].cost*.7*b.level);
export const maxLevel=type=>type==='aura'?2:plans[type].range?3:type==='mine'||type==='forge'?4:1;
export const sellRefund=(game,b)=>Math.floor((b.paid??plans[b.type].cost)*resalePercent(game)/100);
export const range=b=>plans[b.type].range+(b.level-1)*.4;
export const activeAuras=buildings=>buildings.filter(b=>b.type==='aura'&&b.ready&&Object.hasOwn(auraTypes,b.aura));
export function towerAuras(tower,auras){
  const effects={damage:false,speed:false};
  if(!tower.ready||!plans[tower.type].range)return effects;
  const origin=center(tower);
  for(const aura of auras){
    if(distance(origin,center(aura))<=plans.aura.auraRadius)effects[aura.aura]=true;
  }
  return effects;
}
export const fireRate=effects=>effects.speed?1+auraTypes.speed.bonus:1;
export function towerStats(tower,buildings,effects=towerAuras(tower,activeAuras(buildings))){
  const plan=plans[tower.type];
  const physical=plan.damageType==='Physical';
  let forgeBonus=1,extraCrit=0;
  for(const building of buildings){
    if(!building.ready||building.type!=='forge')continue;
    forgeBonus+=.15*building.level;
    extraCrit+=5*Math.max(0,building.level-1);
  }
  return {
    damageType:plan.damageType, damage:Math.round(plan.power*forgeBonus*(1+.75*(tower.level-1))*(effects.damage?1+auraTypes.damage.bonus:1)),
    range:range(tower), attacksPerSecond:ticksPerSecond*fireRate(effects)/plan.reload,
    armorPenetration:physical?plan.penetration:0, magicPenetration:physical?0:plan.penetration,
    critChance:Math.min(100,(tower.critChance??plan.critChance??0)+extraCrit),
    critMultiplier:tower.critMultiplier??plan.critMultiplier??1.5
  };
}
export const buildTicks=30;
export const themes=['Pastures & wilds','Goblin clans','Ashlands'];
// Order defines progression. Each creature has its own rig or equipment profile.
const roster=[
  ['sheep','Sheep'],['hen','Hen'],['pig','Pig'],['hare','Hare'],['goat','Mountain goat'],
  ['boar','Wild boar'],['hawk','Redtail hawk'],['wolf','Dire wolf'],['stag','Royal stag'],['bull','Ironhorn bull'],
  ['scout','Goblin scout'],['slinger','Goblin slinger'],['guard','Shield bearer'],['bat','Cave bat'],['sapper','Powder sapper'],
  ['shaman','Moss shaman'],['spearman','Thorn spearman'],['berserker','Axe berserker'],['knight','Blacksteel knight'],['king','Goblin king'],
  ['raven','Storm raven'],['imp','Ember imp'],['orc','Orc crusher'],['jackal','Dune jackal'],['cultist','Cinder priest'],
  ['troll','Basalt troll'],['reaper','Ash reaper'],['drake','Fire drake'],['infernal','Magma giant'],['demon','Lord of cinders']
];
export const waveCount=roster.length;
export const checkpointSize=10;
export const waveGapSeconds=15;
export const ticksPerSecond=10;
export const upgradeTicks=5*ticksPerSecond;
export const upgradeProgress=(project,tick)=>Math.max(0,Math.min(1,1-(project.endsAt-tick)/upgradeTicks));
export const sharedUpgrade=(game,kind)=>game.buildings.find(b=>b.upgrade?.kind===kind)?.upgrade;
export const unitNames=Object.fromEntries(roster);
export function waveRules(wave){
  const [kind,name]=roster[wave-1];
  const theme=themes[Math.floor((wave-1)/10)];
  const boss=wave%checkpointSize===0, flying=wave%7===0, immune=wave%10===5;
  const style=['Standard','Standard','Swarm','Tank','Haste'][wave%5];
  const tags=[name,boss?'Boss':style,flying&&'Flying',immune&&'Immune'].filter(Boolean);
  const perGate=boss?1:9+Math.ceil(wave*.82)+({Swarm:4,Tank:-2}[style]??0);
  return {theme,kind,boss,flying,flyer:flying?kind:null,immune,style,tags,perGate,
    count:perGate*gates.length,spawnInterval:Math.max(3,6-Math.floor((wave-1)/8))};
}
export function enemyStats(enemy){
  return {
    attackDamage:1,
    speed:enemy.speed??({wolf:.36,hare:.35,bat:.32,hawk:.34,raven:.3,drake:.25,troll:.21,imp:.31,jackal:.34}[enemy.kind]??.28),
    armor:enemy.armor??0, magicResistance:enemy.magicResistance??0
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
export function foundationTile(type,x,y){
  return isMapTile(x,y)&&terrain(x,y)===(isTower(type)?'road':'grass');
}
// Older saves could place either class on either level.
export function levelFoundation(site){
  const kind=terrain(site.x,site.y);
  return (kind==='road'||kind==='grass')&&footprint(site).every(({x,y})=>isMapTile(x,y)&&terrain(x,y)===kind);
}
