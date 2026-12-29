import {writeFileSync} from 'node:fs';
import {waveCount,ticksPerSecond} from '../public/keep/rules.js';
import {newGame,configureWaveGates,step,command} from '../games/keep.js';
import {seatBots,styles} from '../games/keep-bots.js';

function run(style,seed,slot=0){
  const g=newGame();
  const initialSeed=seed;
  configureWaveGates(g,[slot]);
  seatBots(g,[{slot,style,bot:true,name:styles[style].name}]);
  g.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  command(g,8+slot,{op:'start'});
  while(g.phase!=='won'&&g.phase!=='lost'){
    if(g.phase==='prepare'){
      for(let i=0;i<30*ticksPerSecond;i++)step(g);
      command(g,8+slot,{op:'wave'});
    }
    step(g);
    if(g.tick>100000)throw Error('Simulation stalled');
  }
  return {style:styles[style].name,seed:initialSeed,slot,phase:g.phase,waves:g.completed};
}
const all=process.argv[3]==='all';
const slot=all?0:Number(process.argv[3]??0),seed=Number(process.argv[4]??42);
if(!Number.isInteger(slot)||slot<0||slot>7||!Number.isInteger(seed))throw Error('Expected a branch from 0 to 7 and an integer seed.');
const requestedRank=process.argv[5]===undefined?null:Number(process.argv[5]);
const selectedStyles=styles.map((profile,index)=>({profile,index})).filter(({profile})=>requestedRank==null||profile.rank===requestedRank);
if(!selectedStyles.length)throw Error('Expected a rank from 1 to 7.');
const runs=Array.from({length:all?8:1},(_,i)=>selectedStyles.map(({index})=>run(index,seed+i,slot+i))).flat();
const results=runs.map(run=>{
  const leaks=run.waves.filter(w=>w.rows[0].leaks).sort((a,b)=>a.wave-b.wave);
  return {slot:run.slot,style:run.style,result:run.phase,waves:run.waves.length,firstLeak:leaks[0]?.wave??'-',
    leaks:leaks.reduce((n,w)=>n+w.rows[0].leaks,0)};
});
const summary=selectedStyles.map(({profile})=>profile).sort((a,b)=>a.rank-b.rank).map(({name,rank})=>{
  const group=results.filter(r=>r.style===name);
  const first=group.map(r=>r.firstLeak).filter(Number.isInteger);
  const sortedWaves=group.map(r=>r.waves).sort((a,b)=>a-b);
  const mid=Math.floor(sortedWaves.length/2);
  const medianWave=sortedWaves.length%2?sortedWaves[mid]:(sortedWaves[mid-1]+sortedWaves[mid])/2;
  return {rank,style:name,games:group.length,wins:group.filter(r=>r.result==='won').length,medianWave,
    firstLeak:first.length?Math.min(...first):'-',leaks:group.reduce((n,r)=>n+r.leaks,0)};
});
console.table(summary);
const review=[];
for(let wave=1;wave<=waveCount;wave++){
  const rows=runs.map(run=>run.waves.find(w=>w.wave===wave)?.rows[0]).filter(Boolean);
  const failed=rows.filter(r=>r.leaks);
  if(failed.length<Math.ceil(rows.length*.7)||rows.length<3)continue;
  const short=failed.filter(r=>r.gold<r.nextCost).length;
  review.push({wave,leaking:failed.length,tested:rows.length,shortOfGold:short,
    check:short>failed.length/2?'Upgrade timing and income':'HP, speed and tower coverage'});
}
console.table(review);
writeFileSync(process.argv[2]??'siege-balance.json',JSON.stringify({seed,summary,review,results,runs},null,2));
