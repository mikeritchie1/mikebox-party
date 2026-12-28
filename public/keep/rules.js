export const width=111, height=99, cx=55, cy=49;
export const gates=[[0,cy-5],[width-1,cy+5],[cx+5,0],[cx-5,height-1]];
export const plans={
  bolt:{name:'Ballista',cost:55,range:4.6,power:12,reload:6,info:'Fast single shots'},
  cannon:{name:'Cannon',cost:90,range:4,power:26,reload:17,info:'Blast nearby foes'},
  frost:{name:'Frostspire',cost:75,range:3.8,power:7,reload:9,info:'Slow enemies by half'},
  mine:{name:'Gold mine',cost:100,info:'+35 gold per level each wave'},
  forge:{name:'Forge',cost:130,info:'+15% damage per level for all towers'}
};
export const key=(x,y)=>y*width+x;
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export const upgradeCost=b=>Math.ceil(plans[b.type].cost*.7*b.level);
export const range=b=>plans[b.type].range+(b.level-1)*.4;
// The original 39 by 27 valley fits inside the straight approaches.
const tiles=Array(width*height).fill('grass');
for(const side of [-1,1]){
  for(const vertical of [false,true]){
    const end=vertical?cy:cx;
    const first=vertical?18:24;
    const points=[[0,0],[first,0],[first,10],[first+10,10],[first+10,-9],
      [end-10,-9],[end-10,5],[end,5]];
    for(let i=1;i<points.length;i++){
      const [a,b]=points[i-1], [u,v]=points[i];
      for(let d=Math.min(a,u)-2;d<=Math.max(a,u)+2;d++){
        for(let offset=Math.min(b,v)-2;offset<=Math.max(b,v)+2;offset++){
          const x=cx+side*(vertical?-offset:d),y=cy+side*(vertical?d:offset);
          if(x<0||y<0||x>=width||y>=height)continue;
          const inner=vertical?d>=7&&d<=9:d>=10&&d<=13;
          const bridge=d>=first+8&&d<=first+12&&Math.abs(offset)<=3;
          tiles[key(x,y)]=inner||bridge?'stone':'road';
        }
      }
    }
  }
}
for(const [x,y] of gates)tiles[key(x,y)]='gate';
for(let y=cy-1;y<=cy+1;y++)for(let x=cx-1;x<=cx+1;x++)tiles[key(x,y)]='keep';
export function terrain(x,y){
  return x<0||x>=width||y<0||y>=height?'grass':tiles[key(x,y)];
}
export function ground(x,y){
  if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=width||y>=height)return false;
  return ['grass','road'].includes(terrain(x,y));
}
