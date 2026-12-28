export const width=39, height=27, cx=19, cy=13;
export const gates=[[0,cy],[width-1,cy],[cx,0],[cx,height-1]];
export const plans={
  bolt:{name:'Ballista',cost:55,range:4.6,power:12,reload:6,art:1,info:'Fast single shots'},
  cannon:{name:'Cannon',cost:90,range:4,power:26,reload:17,art:1,info:'Blast nearby foes'},
  frost:{name:'Frostspire',cost:75,range:3.8,power:7,reload:9,art:2,info:'Slow enemies by half'},
  mine:{name:'Gold mine',cost:100,art:3,info:'+35 gold per level each wave'},
  forge:{name:'Forge',cost:130,art:4,info:'+15% damage per level for all towers'}
};
export const key=(x,y)=>y*width+x;
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export const upgradeCost=b=>Math.ceil(plans[b.type].cost*.7*b.level);
export const range=b=>plans[b.type].range+(b.level-1)*.4;
export function terrain(x,y){
  const dx=Math.abs(x-cx),dy=Math.abs(y-cy);
  if(dx<=1&&dy<=1)return 'keep';
  if(gates.some(([a,b])=>a===x&&b===y))return 'gate';
  if(Math.min(dx,dy)>2)return 'grass';
  if((dx>=10&&dx<=13)||(dy>=7&&dy<=9))return 'stone';
  return 'road';
}
export function ground(x,y){
  if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=width||y>=height)return false;
  return ['grass','road'].includes(terrain(x,y));
}
