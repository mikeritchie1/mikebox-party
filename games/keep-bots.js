import {cx,cy,builderStart,startingGold,startingTowerLimit,buildable,overlaps,withinFoundation,
  plans,upgradeCost,maxLevel} from '../public/keep/rules.js';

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
    const offset=style===0?[0,7,3,5][col]:
      style===1?[3,6,1,8][Math.floor(index/5)]:
      style===2?col*2+1:zig?8-col*2:col*2;
    const along=(outer?31:16)+(style===1?3*(index%5):3*row);
    const a=sign*along-(sign<0?1:0),b=offset-4-Number([0,3].includes(slot%4));
    points.push(slot%4<2?{x:cx+a,y:cy+b}:{x:cx+b,y:cy+a});
  }
  return points;
}

export function playBot(g,bot,command){
  const {style,spawnSlot:slot}=bot,profile=styles[style];
  const owned=g.buildings.filter(b=>b.botSlot===slot);
  const target=owned.filter(b=>b.ready&&!b.upgrade&&b.level<maxLevel(b.type))
    .sort((a,b)=>profile.priority.indexOf(a.type)-profile.priority.indexOf(b.type))[0];
  const type=profile.order[owned.length%profile.order.length];
  const upgrade=target&&owned.length>=profile.width;
  const cost=upgrade?upgradeCost(target):plans[type].cost;
  bot.nextCost=!upgrade&&owned.length>=startingTowerLimit?undefined:cost;
  bot.waiting=true;
  if(bot.gold<cost)return;
  let action;
  if(upgrade)action={op:'upgrade',x:target.x,y:target.y};
  else{
    if(bot.job!=null||owned.length>=startingTowerLimit)return;
    const spot=sites(slot,style,bot.outer).find(p=>buildable({...p,type},g)&&!g.buildings.some(b=>overlaps(b,p))&&
      !g.enemies.some(e=>!e.flying&&withinFoundation(p,e)));
    if(!spot)return;
    action={op:'build',type,...spot};
  }
  command(g,bot.id,action);
  bot.waiting=false;
}
