import {readFileSync} from 'node:fs';

// Read only the compact output in a balance review. Inspect raw rows for outliers.
const data=JSON.parse(readFileSync(process.argv[2],'utf8'));
const reports=data.reports??data.runs?.flatMap(run=>run.waves);
if(!reports)throw Error('Choose a Siegefall download or simulation file.');
const waves=new Map();
let skipped=0;
for(const report of reports){
  if(report.godMode||report.infiniteGold){skipped++;continue;}
  for(const row of report.rows){
    if(!row.spawned||row.spawned!==row.kills+row.leaks)continue;
    const {wave}=report;
    if(!waves.has(wave))waves.set(wave,{wave,branches:0,leaking:0,lives:0,short:0,escapedHP:0,leaks:0});
    const w=waves.get(wave);
    w.branches++;
    if(!row.leaks)continue;
    w.leaking++;
    w.lives+=row.livesLost;
    w.leaks+=row.leaks;
    w.short+=Number(row.gold<row.nextCost);
    w.escapedHP+=row.remainingHP/report.hp;
  }
}
if(data.summary)console.table(data.summary);
const risk=w=>w.leaking/w.branches;
const top=[...waves.values()].filter(w=>w.leaks).sort((a,b)=>risk(b)-risk(a)||b.lives-a.lives).slice(0,10);
console.log(waves.size,'waves reviewed,',skipped,'assisted reports excluded');
if(top.length)console.table(top.map(w=>({
  wave:w.wave,leaking:w.leaking+'/'+w.branches,lives:w.lives,
  shortOfGold:w.short,meanHPLeft:Math.round(100*w.escapedHP/w.leaks)+'%',
  check:w.short>w.leaking/2?'Upgrade timing and income':w.escapedHP>w.leaks*.4?'HP and coverage':'Speed and damage'
})));
