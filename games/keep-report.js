import {gateBuilder,legacyWaveHealth,legacyKillGold,ownsBuilding,playerGold,waveRules,waveShare} from '../public/keep/rules.js';

export function branch(g,stream,slot){
  if(!stream)return;
  const player=gateBuilder(g,slot);
  return (stream.results??={})[slot]??={
    slot,style:player?.bot?player.name:'Team',damage:{},openingGold:playerGold(g,player?.id??0),
    spawned:0,kills:0,leaks:0,livesLost:0,remainingHP:0,earned:0
  };
}

export function recordWave(g,stream,{partial=false,completionGold=0}={}){
  const {wave,id}=stream;
  const rows=Object.values(stream.results??{});
  const hp=stream.healthBudget==null?legacyWaveHealth(wave):waveShare(stream.healthBudget,stream.perGate,0);
  const reward=stream.goldBudget==null?legacyKillGold(wave):waveShare(stream.goldBudget,stream.perGate,0);
  for(const row of rows){
    const bot=g.builders.find(b=>b.bot&&b.spawnSlot===row.slot&&b.name===row.style);
    const player=bot??gateBuilder(g,row.slot);
    const towers=g.buildings.filter(b=>ownsBuilding(b,player?.id??0));
    row.gold=playerGold(g,player?.id??0);
    row.nextCost=bot?.nextCost;
    row.invested=towers.reduce((total,b)=>total+(b.paid??0)+(b.upgrade?.paid??0),0);
    row.defense={};
    for(const b of towers){
      const key=b.type+(b.ready?b.level:'Pending');
      row.defense[key]=(row.defense[key]??0)+1;
    }
    row.advice=!row.spawned?'No enemies':partial&&row.spawned>row.kills+row.leaks?'Interrupted':
      !row.leaks?'Clear':bot&&!row.nextCost?'At capacity - review damage and coverage':
      row.gold>=row.nextCost?'Check construction and coverage':
      row.remainingHP>row.leaks*hp*.4?'Large damage gap - compare HP and tower output':
      'Near miss - compare upgrade prices and income';
  }
  const {kind,style,boss,flying,immune}=waveRules(wave);
  const livesLost=rows.reduce((sum,r)=>sum+r.livesLost,0);
  const leaks=rows.reduce((sum,r)=>sum+r.leaks,0);
  (g.completed??=[]).push({wave,id,kind,style,boss,flying,immune,livesLost,leaks,hp,reward,
    goldPerGate:stream.goldBudget,hpPerGate:stream.healthBudget,
    tick:g.tick,partial,completionGold,godMode:g.godMode,infiniteGold:g.infiniteGold,rows});
}
