export const width=211, height=203, cx=105, cy=101;
export const castleLives=30;
export const gates=[[0,cy-8],[width-1,cy+8],[cx+8,0],[cx-8,height-1]];
export const plans={
  bolt:{name:'Ballista',cost:55,range:4.6,power:12,reload:6,damageType:'Physical',penetration:15,info:'Fast single shots'},
  cannon:{name:'Cannon',cost:90,range:4,power:26,reload:17,damageType:'Physical',penetration:5,info:'Blast nearby foes'},
  frost:{name:'Frostspire',cost:75,range:3.8,power:7,reload:9,damageType:'Magic',penetration:12,info:'Slow enemies by half'},
  mine:{name:'Gold mine',cost:100,info:'+35 gold per level each wave'},
  forge:{name:'Forge',cost:130,info:'+15% damage per level. Levels 2–4 add 5% crit chance each.'}
};
export const key=(x,y)=>y*width+x;
// A building is addressed by its north-west tile. Combat uses its center.
export const footprint=({x,y})=>[{x,y},{x:x+1,y},{x,y:y+1},{x:x+1,y:y+1}];
export const center=({x,y})=>({x:x+.5,y:y+.5});
export const covers=(b,x,y)=>x>=b.x&&x<=b.x+1&&y>=b.y&&y<=b.y+1;
export const buildable=b=>{
  const level=elevation(b.x,b.y);
  return footprint(b).every(p=>ground(p.x,p.y)&&elevation(p.x,p.y)===level);
};
export const withinFoundation=(site,point,margin=.24)=>point.x>site.x-.5-margin&&point.x<site.x+1.5+margin&&
  point.y>site.y-.5-margin&&point.y<site.y+1.5+margin;
export const overlaps=(a,b)=>Math.abs(a.x-b.x)<2&&Math.abs(a.y-b.y)<2;
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export const upgradeCost=b=>Math.ceil(plans[b.type].cost*.7*b.level);
export const range=b=>plans[b.type].range+(b.level-1)*.4;
export function towerStats(tower, buildings){
  const plan=plans[tower.type];
  const physical=plan.damageType==='Physical';
  let forgeBonus=1,extraCrit=0;
  for(const building of buildings){
    if(!building.ready||building.type!=='forge')continue;
    forgeBonus+=.15*building.level;
    extraCrit+=5*Math.max(0,building.level-1);
  }
  return {
    damageType:plan.damageType, damage:Math.round(plan.power*forgeBonus*(1+.75*(tower.level-1))),
    range:range(tower), attacksPerSecond:10/plan.reload,
    armorPenetration:physical?plan.penetration:0, magicPenetration:physical?0:plan.penetration,
    critChance:Math.min(100,(tower.critChance??0)+extraCrit), critMultiplier:tower.critMultiplier??1.5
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
export const unitNames=Object.fromEntries(roster);
export function waveRules(wave){
  const [kind,name]=roster[wave-1];
  const theme=themes[Math.floor((wave-1)/10)];
  const boss=wave%10===0, flying=wave%7===0, immune=wave%10===5;
  const style=['Standard','Standard','Swarm','Tank','Haste'][wave%5];
  const tags=[name,boss?'Boss':style,flying&&'Flying',immune&&'Immune'].filter(Boolean);
  return {theme,kind,boss,flying,flyer:flying?kind:null,immune,style,tags,count:boss?1:8+wave*2+({Swarm:8,Tank:-4}[style]??0)};
}
export function enemyStats(enemy){
  return {
    attackDamage:1,
    speed:enemy.speed??({wolf:.36,hare:.35,bat:.32,hawk:.34,raven:.3,drake:.25,troll:.21,imp:.31,jackal:.34}[enemy.kind]??.28),
    armor:enemy.armor??0, magicResistance:enemy.magicResistance??0
  };
}
export const builderStats={health:100,attackDamage:0,speed:.52,armor:0,magicResistance:0};
// Rotate the same switchbacks into all four quadrants. Bends overlap their
// neighbours at the ends only, leaving grass between parallel stretches.
const tiles=Array(width*height).fill('grass');
const plazaRadius=11;
for(const side of [-1,1]){
  for(const vertical of [false,true]){
    const end=vertical?cy:cx;
    const first=40,second=65,last=end-15;
    const points=[[0,0],[first,0],[first,24],[second,24],[second,-24],
      [last,-24],[last,8],[end,8]];
    const widths=[10,8,20,12,14,8,16];
    for(let i=1;i<points.length;i++){
      const [a,b]=points[i-1], [u,v]=points[i];
      const r=widths[i-1]/2;
      for(let d=a-r+1;d<=Math.min(end,u+r);d++){
        for(let offset=Math.min(b,v)-r+1;offset<=Math.max(b,v)+r;offset++){
          const x=cx+side*(vertical?-offset:d),y=cy+side*(vertical?d:offset);
          const inner=d>plazaRadius&&d<=plazaRadius+3;
          const bridge=i===4&&offset>=-2&&offset<=2;
          tiles[key(x,y)]=inner||bridge?'stone':'road';
        }
      }
    }
  }
}
for(let y=cy-plazaRadius;y<=cy+plazaRadius;y++){
  for(let x=cx-plazaRadius;x<=cx+plazaRadius;x++)tiles[key(x,y)]='road';
}
for(const [x,y] of gates)tiles[key(x,y)]='gate';
for(let y=cy-1;y<=cy+1;y++)for(let x=cx-1;x<=cx+1;x++)tiles[key(x,y)]='keep';
export function terrain(x,y){
  return x<0||x>=width||y<0||y>=height?'grass':tiles[key(x,y)];
}
export const elevation=(x,y)=>terrain(Math.round(x),Math.round(y))==='grass' ? .43 : 0;
export function ground(x,y){
  if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=width||y>=height)return false;
  return ['grass','road'].includes(terrain(x,y));
}
