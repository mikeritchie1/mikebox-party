import {researchTier,researchRequirements,towerRequirement,activeSpawnSlots,ownsBuilding,
  hasBuilding,playerGold,playerColor,cssPlayerColor,buildingName,frostSlow,frostSlowStrength,towerCapacityMessage} from './rules.js';
import {cue,inWorld,setConstructionAudible} from './audio.js';
import {withinFoundation,buildable,isTower,overlaps,covers,center,terrain,cx,cy,waveCount,unitNames,plans,upgradeCost,maxLevel,towerStats,enemyStats,builderStats,waveRules,maxCastleLives,castleLifeCost,approachNames,maxBuilders,checkpointSize,ticksPerSecond,auraTypes,activeAuras,towerAuras,glaiveBounces,frostSlowRadius,towerLimit,towerLimitCost,usedTowerSlots,builderSpeed,builderSpeedCost,builderSpeedLevel,goldPrice,sellRefund} from './rules.js';
import {loadArt,draw,pan,zoom,cell,mapPoint,rotatedLayout,resetView,jump,pickTarget,pickPreview,pickResource,playBattleEffect,playImpact,clearBattleEffects,soundInView,flashOrderTarget,showMoveTarget} from './map.js';
import {resaleCost,resaleLevel,resalePercent,waveGoldLevel,waveGoldUpgradeCost,waveCompletionGold,sharedUpgrade,upgradeProgress} from './rules.js';
import {buildSpeed,buildSpeedCost,buildSpeedLevel,levelUpgradeTicks} from './rules.js';
import {auraDescription,auraEffectDescription,auraRange,auraRangeCost,auraRangeLevel,beamMultiplier,cannonBlastRadius,corrosionRadius,corrosionReduction,
  poisonInterval,poisonStats,rootDuration,towerReload} from './rules.js';
import {campaignEnemies} from './campaign.js';
import {phone,mobileFrame} from './mobile.js';
import {resourceAt,blinkCost,blinkCooldownTicks,blinkRemaining,unitCapacity,acceptsResource,resourceRemaining,cargoCapacity,cargoUpgradeCost,gatheringTicks,gatheringUpgradeCost,rootTargets,
  trainedCount,trainingCost,trainingTicks,workPoint} from './rules.js';

const $=id=>document.getElementById(id);
document.body.classList.toggle('phone-device',phone);
const footer=$('build-tools').closest('footer');
resetView();
let member=localStorage.getItem('wildkeep-key');
if(!member){
  member=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
  localStorage.setItem('wildkeep-key',member);
}
const socket=io('/wildkeep',{auth:{member}});
const profile=JSON.parse(localStorage.getItem('mikebox-profile')||'{}');
$('player').value=localStorage.getItem('wildkeep-name')||profile.name||'Builder';
const presence=io({auth:{wildkeepMember:member}});
let incoming;
function publishProfile(){
  presence.emit('presence-profile',{name:$('player').value||'Builder',avatar:profile.avatar,avatarImage:profile.avatarImage},()=>{});
}
presence.on('connect',publishProfile);
$('player').addEventListener('change',publishProfile);
presence.on('online-players',players=>{
  const roster=$('online-builders');
  roster.replaceChildren();
  if(!players.length)roster.textContent='No other players are online.';
  for(const player of players){
    const button=document.createElement('button');
    button.textContent=player.name;
    button.onclick=()=>order('invite',{id:player.id},()=>{
      button.disabled=true;
      button.textContent=player.name+' · Invited';
    });
    roster.append(button);
  }
});
presence.on('room-invitation',invite=>{
  incoming=invite;
  $('incoming-message').textContent=invite.name+' invited you to '+(invite.worldName||'a Mikebox game')+'.';
  $('incoming').showModal();
});
$('decline-world').onclick=()=>$('incoming').close();
$('accept-world').onclick=()=>{
  $('incoming').close();
  if(['siegefall','wildkeep'].includes(incoming.gameId)){selection={};enter(incoming.worldId);}
  else location.assign('/?room='+encodeURIComponent(incoming.code));
};
let world,previous,received,hover,tab='Towers',selection={},toolsKey='',noticeTimer;
let resume=new URLSearchParams(location.search).get('world');
const invite=new URLSearchParams(location.search).get('invite');
if(invite)$('code').value=invite;
let battlefieldReady=false;
if(!resume)showWorldPicker();

function showWorldPicker(){
  $('world-loading').hidden=true;
  $('home').hidden=false;
}
function showLoadError(message){
  $('world-status').textContent=message;
  $('loading-back').hidden=false;
}

function notice(message){
  const output=document.querySelector('output');
  output.textContent=message;
  output.hidden=false;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>output.hidden=true,3000);
}
function cueAt(name,point){
  const id=world.id;
  cue(name,()=>world?.id===id&&soundInView(point));
}
function order(op,data={},done,failed){
  if(!socket.connected){
    failed?.('Reconnecting…');
    return notice('Reconnecting…');
  }
  socket.emit('order',{op,world:world?.id,...data},result=>{
    if(result.error){
      failed?.(result.error);
      return notice(result.error);
    }
    done?.(result);
  });
}
let trade;
const tradeDialog=$('trade-gold'),tradeAmount=$('trade-amount'),tradeSend=$('trade-send');
function updateTrade(){
  if(!trade)return;
  const balance=playerGold(world.game,world.self);
  tradeAmount.max=balance;
  $('trade-balance').textContent='Available gold · '+balance;
  tradeSend.disabled=trade.sending||!tradeAmount.validity.valid;
}
function openTrade(building,player){
  trade={world:world.id,x:building.x,y:building.y,recipient:player.id,name:player.name};
  $('trade-title').textContent='Send gold to '+player.name;
  tradeAmount.value='';
  updateTrade();
  tradeDialog.showModal();
  tradeAmount.focus();
}
tradeAmount.oninput=updateTrade;
$('trade-cancel').onclick=()=>tradeDialog.close();
tradeDialog.onclose=()=>{if(!tradeDialog.open)trade=null;};
$('trade-form').onsubmit=e=>{
  e.preventDefault();
  if(!trade||trade.sending||!tradeAmount.reportValidity())return;
  const gift=trade,amount=tradeAmount.valueAsNumber;
  gift.sending=true;
  updateTrade();
  order('sendGold',{x:gift.x,y:gift.y,recipient:gift.recipient,amount},()=>{
    if(trade===gift)tradeDialog.close();
    notice('Sent '+amount+' gold to '+gift.name+'.');
  },()=>{
    if(trade!==gift)return;
    gift.sending=false;
    updateTrade();
  });
};
function list(){
  if(!socket.connected)return;
  order('list',{},({worlds})=>{
    $('worlds').replaceChildren();
    if(!worlds.length)$('worlds').textContent='Host a new world or join a friend below.';
    for(const entry of worlds){
      const button=document.createElement('button');
      button.textContent=entry.name;
      const stats=document.createElement('small');
      stats.textContent='Wave '+entry.wave+' · '+entry.online+' online';
      button.append(stats);
      button.onclick=()=>enter(entry.id);
      $('worlds').append(button);
    }
  });
}
function enter(id){
  const player=$('player').value.trim();
  localStorage.setItem('wildkeep-name',player);
  order(id?'join':'create',{id,player,name:$('title').value},result=>{
    resume=result.id;
    history.replaceState(null,'','?world='+resume);
  },error=>{
    if($('world-loading').hidden)return;
    if(location.pathname.startsWith('/siegefall'))showLoadError(error);
    else{showWorldPicker();list();}
  });
}
socket.on('connect',()=>{
  if(battlefieldReady&&!$('world-loading').hidden){
    $('world-status').textContent='Loading battlefield…';
    $('loading-back').hidden=true;
  }
  if(!$('home').hidden)list();
  if(resume&&battlefieldReady)enter(resume);
});
socket.on('connect_error',()=>{
  if(battlefieldReady&&!$('world-loading').hidden)showLoadError('Connecting to Siegefall…');
});
setInterval(()=>{if(!world&&!$('home').hidden&&!document.hidden)list();},5000);
socket.on('disconnect',()=>notice('Disconnected. Reconnecting…'));
socket.on('notice',notice);
$('new').onclick=()=>{
  $('create').hidden=false;
  $('library').hidden=true;
  $('title').focus();
};
$('back').onclick=()=>{
  $('create').hidden=true;
  $('library').hidden=false;
};
$('create').onsubmit=e=>{
  e.preventDefault();
  enter();
};
$('join').onsubmit=e=>{
  e.preventDefault();
  const code=$('code').value.trim();
  if(!code)return;
  const match=code.match(/(?:^|[?&](?:invite|world)=)([a-f0-9]{16})(?:$|[&#])/);
  if(!match)return notice('Check your invitation code.');
  enter(match[1]);
};
$('exit').onclick=()=>order('leave',{},()=>{
  if(world?.managed||location.pathname.startsWith('/siegefall'))return location.assign('/?game=siegefall');
  world=previous=resume=null;
  $('battle-log').replaceChildren();
  clearBattleEffects();
  inWorld(false);
  $('waves').close();
  history.replaceState(null,'',location.pathname);
  $('game').hidden=true;
  $('home').hidden=false;
  $('back').click();
  $('title').value=$('code').value='';
  selection={};
  tab='Towers';
  resetView();
  list();
});
$('invite').onclick=async()=>{
  const url=new URL(location.pathname,location.href);
  url.searchParams.set('invite',world.id);
  if(['localhost','127.0.0.1'].includes(location.hostname)){
    try{
      const network=await fetch('/api/network').then(r=>r.json());
      if(network.urls.length)url.host=new URL(network.urls[0]).host;
    }catch{}
  }
  $('link').value=url.href;
  $('share').showModal();
};
$('copy').onclick=async()=>{
  $('link').select();
  try{await navigator.clipboard.writeText($('link').value);}
  catch{if(!document.execCommand('copy'))return;}
  $('share').close();
  notice('Invite link copied');
};
$('close').onclick=()=>$('share').close();
$('begin').onclick=()=>order(world.game.phase==='lost'?'retry':'start');
const waveCards=new Map();
let wavePanelState;
function updateWavePanel(game){
  const battling=game.phase==='battle';
  const canTest=['prepare','won','lost'].includes(game.phase);
  const active=new Map(battling?game.waves.map(stream=>[stream.wave,stream]):[]);
  const gates=activeSpawnSlots(game).length;
  const state=JSON.stringify([game.phase,gates,[...active.values()].map(({wave,total})=>[wave,total])]);
  if(state===wavePanelState)return;
  wavePanelState=state;
  const status=$('wave-status');
  status.hidden=!active.size;
  status.textContent=[...active.keys()].map(wave=>'Wave '+wave+' · '+waveRules(wave).tags[0]).join(' / ');
  $('wave-help').textContent=canTest?'Choose a wave to play through the next boss.':
    battling?'Wave testing is available between battles.':'Start the game to test a wave.';
  for(const [wave,{button,label,traits}] of waveCards){
    const rules=waveRules(wave,gates);
    const stream=active.get(wave);
    const count=stream?.total??rules.count;
    label.textContent='Wave '+wave+' · '+count+(count===1?' foe':' foes')+(stream?' · Active':'');
    traits.textContent=[rules.perGate!=null&&rules.perGate+' per spawn point',...rules.tags].filter(Boolean).join(' / ');
    button.toggleAttribute('data-active',Boolean(stream));
    button.disabled=!canTest;
  }
}
$('wave').onclick=()=>{
  const list=$('wave-options');
  list.replaceChildren();
  waveCards.clear();
  wavePanelState=null;
  const {game}=world;
  const next=Math.min(waveCount,Math.max(1,game.phase==='prepare'?game.wave+1:game.wave));
  for(let first=1;first<=waveCount;first+=checkpointSize){
    const chapter=document.createElement('details');
    const summary=document.createElement('summary');
    const last=Math.min(waveCount,first+checkpointSize-1);
    summary.textContent=first+'–'+last+' · '+waveRules(first).theme;
    chapter.open=next>=first&&next<=last||game.phase==='battle'&&game.waves.some(({wave})=>wave>=first&&wave<=last);
    const cards=document.createElement('div');
    cards.className='wave-cards';
    for(let wave=first;wave<=last;wave++){
      const button=document.createElement('button');
      const icon=portrait(waveRules(wave).kind);
      icon.loading='lazy';
      const text=document.createElement('span');
      const label=document.createElement('span');
      const traits=document.createElement('small');
      text.append(label,traits);
      button.append(icon,text);
      button.onclick=()=>order('jumpWave',{wave},()=>{$('waves').close();clear();});
      cards.append(button);
      waveCards.set(wave,{button,label,traits});
    }
    chapter.append(summary,cards);
    list.append(chapter);
  }
  updateWavePanel(game);
  $('waves').showModal();
};
$('reports').onclick=()=>order('report',{},data=>{
  const results=$('results');
  results.textContent=data.reports.length?'':'Complete a wave to see results here.';
  for(const wave of data.reports.slice().reverse()){
    const details=document.createElement('details');
    details.open=!results.childElementCount;
    const title=document.createElement('summary');
    const lost=wave.livesLost;
    title.textContent='Wave '+wave.wave+' · '+wave.hp+' HP · '+lost+' lives lost'+(wave.partial?' · Interrupted':'');
    details.append(title);
    for(const row of wave.rows){
      const p=document.createElement('p');
      const lane=row.slot==null?'Legacy':approachNames[row.slot%4]+(row.slot<4?' A':' B');
      const damage=row.style==='Team'?'':Object.values(row.damage).reduce((sum,n)=>sum+n,0)+' bot damage \u00b7 ';
      p.textContent=row.style+' ('+lane+') · '+row.kills+'/'+row.spawned+' kills · '+row.leaks+' leaks · '+row.livesLost+
        ' lives lost · '+damage+'+'+row.earned+' gold · '+row.gold+' left · '+row.advice;
      details.append(p);
    }
    results.append(details);
  }
  $('download-report').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    a.download='siegefall-'+data.id+'.json';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  $('hud-options').close();
  $('report').showModal();
});
$('speed').onclick=()=>order('speed');
$('start').onclick=()=>order('wave');
$('god-mode').onclick=()=>order('godMode');
$('infinite-gold').onclick=()=>order('infiniteGold');
$('options').onclick=()=>$('hud-options').showModal();

const costLabel=(game,price)=>game.infiniteGold?'Free':price+' gold';

function capacityBlocks(type){
  return isTower(type)&&usedTowerSlots(world.game)>=towerLimit(world.game);
}

function buildButton(){
  const {spot,type}=selection;
  const button=$('confirm-build');
  const placing=Boolean(phone?type:spot);
  $('build-actions').hidden=!placing;
  $('hold-build').hidden=!phone||!placing;
  $('hold-build').setAttribute('aria-pressed',Boolean(selection.hold));
  $('hold-build').disabled=Boolean(selection.finishing);
  button.disabled=!spot;
  button.removeAttribute('aria-disabled');
  if(!spot)return;
  if(capacityBlocks(type)&&!selection.finishing){
    // Keep the control tappable so it can explain the capacity limit.
    button.setAttribute('aria-disabled','true');
    return;
  }
  const game=world.game;
  button.disabled=researchTier(game)<(researchRequirements[type]??0)||selection.finishing||!buildable({...spot,type},game)||game.buildings.some(b=>overlaps(b,spot))||
    !isTower(type)&&hasBuilding(game,type,world.self)||
    playerGold(game,world.self)<goldPrice(game,plans[type].cost)||
    (isTower(type)&&game.enemies.some(e=>withinFoundation(spot,e)));
}
function confirmBuild(){
  if(selection.spot&&!$('confirm-build').disabled)placePlan(selection.spot,Boolean(selection.hold),true);
}
function cancelPlacement(){
  selection={builder:world.self};
  tools();
  details();
}
function placePlan(spot,keepPlacing=false,confirming=false){
  const plan=selection;
  if(plan.finishing)return;
  if(capacityBlocks(plan.type))return notice(towerCapacityMessage);
  plan.finishing=confirming||!keepPlacing;
  buildButton();
  order('build',{type:plan.type,...spot},()=>{
    if(selection!==plan)return;
    if(!keepPlacing)return cancelPlacement();
    if(confirming){
      delete plan.spot;
      plan.finishing=false;
      buildButton();
    }
  },()=>{
    plan.finishing=false;
    if(selection===plan)buildButton();
  });
}
function toggleHold(){
  selection.hold=!selection.hold;
  buildButton();
}
function toggleBuilder(){
  if(!world)return;
  selection=selection.builder===world.self?{}:{builder:world.self};
  tools();
  details();
}
for(const [id,action] of [['confirm-build',confirmBuild],['cancel-build',cancelPlacement],['hold-build',toggleHold],['builder',toggleBuilder]]){
  const button=$(id);
  button.onclick=action;
  // A touch drag can suppress the synthetic click on the next tap.
  button.addEventListener('touchend',event=>{
    const touch=event.changedTouches[0];
    if(button.disabled||!button.contains(document.elementFromPoint(touch.clientX,touch.clientY)))return;
    event.preventDefault();
    cue('click');
    action();
  },{passive:false});
}
const buildTabs=[['Towers',$('tab-towers')],['Buildings',$('tab-buildings')]];
const paletteScroll={Towers:0,Buildings:0};
const palette=$('tools');
let hudSwipe;
// Translate touch movement into the palette's horizontal axis on rotated phones.
palette.addEventListener('pointerdown',event=>{
  if(event.pointerType!=='touch'||!rotatedLayout()||palette.scrollWidth<=palette.clientWidth)return;
  hudSwipe={id:event.pointerId,x:mapPoint(event).x,scroll:palette.scrollLeft};
});
palette.addEventListener('pointermove',event=>{
  if(hudSwipe?.id!==event.pointerId)return;
  const delta=mapPoint(event).x-hudSwipe.x;
  if(!hudSwipe.dragging){
    if(Math.abs(delta)<6)return;
    hudSwipe.dragging=true;
    palette.setPointerCapture(event.pointerId);
  }
  palette.scrollLeft=hudSwipe.scroll-delta;
});
palette.addEventListener('pointercancel',event=>{
  if(hudSwipe?.id===event.pointerId)hudSwipe=null;
});
// A swipe can suppress the browser's synthetic click on the next tap.
palette.addEventListener('touchend',event=>{
  const swipe=hudSwipe;
  hudSwipe=null;
  if(!swipe||swipe.dragging||event.touches.length)return;
  const plan=event.target.closest('.plan');
  const touch=event.changedTouches[0];
  if(!plan?.contains(document.elementFromPoint(touch.clientX,touch.clientY)))return;
  event.preventDefault();
  plan.click();
},{passive:false});
palette.addEventListener('wheel',event=>{
  if(!event.deltaY||event.deltaX||palette.scrollWidth<=palette.clientWidth)return;
  palette.scrollLeft+=event.deltaY;
  event.preventDefault();
},{passive:false});
for(const [name,control] of buildTabs){
  control.onclick=()=>{
    tab=name;
    tools();
  };
}

function towerPortrait(tower,level=tower.level){
  if(tower.aura)return 'upgrade-aura-'+tower.aura+(level>2?'-'+(level-1):'');
  return level>1?'upgrade-'+tower.type+'-'+level:tower.type;
}

const towerAbilities={
  cannon:{name:'Splash damage',description:'Fires at a fixed point and damages ground enemies within the blast radius.',cooldown:true},
  frost:{name:'Slow',cooldown:true},
  glaive:{name:'Ricochet',cooldown:true},
  sniper:{name:'Triple-damage critical hits'},
  poison:{name:'Poison',cooldown:true},
  flame:{name:'Flame cone',cooldown:true},
  beam:{name:'Escalating beam',cooldown:true},
  roots:{name:'Entanglement',icon:'ability-entanglement',cooldown:true},
  corrosion:{name:'Corrosion'}
};

function tools(){
  const g=world.game;
  $('builder').disabled=!['prepare','battle'].includes(g.phase);
  const selected=selection.structure;
  const b=selected&&g.buildings.find(item=>item.x===selected.x&&item.y===selected.y);
  if(selected&&!b)selection={};
  if(b)selection.structure=b;
  const readOnly=Boolean(b&&!ownsBuilding(b,world.self));
  const worker=g.workers?.find(unit=>unit.id===selection.worker);
  const ownWorker=worker?.owner===world.self?worker:null;
  const selectedBuilder=g.builders.find(unit=>unit.id===selection.builder);
  const ownBuilder=selectedBuilder?.id===world.self?selectedBuilder:null;
  if(selection.worker!=null&&!worker||selection.builder!=null&&!selectedBuilder)selection={};
  const builderAction=ownBuilder?'Deselect':'Select';
  $('builder-label').textContent=builderAction;
  $('builder').setAttribute('aria-pressed',Boolean(ownBuilder));
  $('builder').setAttribute('aria-label',builderAction+' builder');
  $('builder').title=builderAction+' builder';
  const castle=Boolean(selection.castle),inspecting=Boolean(b||worker)||castle;
  const showPalette=Boolean(ownBuilder);
  const activePanel=showPalette||inspecting;
  footer.classList.toggle('show-palette',showPalette);
  buildButton();
  const used=usedTowerSlots(g),capacity=towerLimit(g),atCapacity=used>=capacity;
  $('tower-count').textContent='Towers '+used+'/'+capacity;
  $('tower-count').classList.toggle('limit-reached',atCapacity);
  $('tower-count').hidden=!activePanel||phone&&!showPalette;
  $('build-tabs').hidden=!showPalette;
  for(const [name,control] of buildTabs)control.setAttribute('aria-pressed',tab===name);
  const lifeCost=castleLifeCost(g);
  const speedLevel=builderSpeedLevel(g);
  const pending=castle?g.upgrade:b?.upgrade;
  const bank=b?.type==='bank';
  const bankPrice=resaleCost(g),waveGoldPrice=waveGoldUpgradeCost(g),waveGoldTier=waveGoldLevel(g);
  const tier=researchTier(g);
  const research=b?.type==='research',researchPrice=auraRangeCost(g),researchLevel=auraRangeLevel(g);
  const affordable=price=>playerGold(g,world.self)>=goldPrice(g,price);
  const recipients=b?.type==='trade'?g.builders.filter(player=>player.id!==world.self):null;
  const resale=resalePercent(g);
  const bar=$('tools');
  const auras=b?.ready?Object.entries(towerAuras(b,activeAuras(g.buildings),auraRange(g))).filter(([,bonus])=>bonus):[];
  const key=JSON.stringify([world.id,tab,selection.type,b?.x,b?.y,b?.type,b?.level,b?.aura,b?.ready,b?.startedAt,g.phase,castle,readOnly,
    selection.builder,selection.worker,selection.blink,tier,g.blinkUnlocked,buildSpeedLevel(g),
    recipients?.map(player=>[player.id,player.name,player.spawnSlot]),
    b?.type==='academy'&&[trainedCount(g),unitCapacity(g),b.training?.[0]?.endsAt,affordable(trainingCost.worker),
      g.cargoLevel,g.gatheringLevel,affordable(cargoUpgradeCost(g)),affordable(gatheringUpgradeCost(g)),
      sharedUpgrade(g,'cargo')?.id,sharedUpgrade(g,'gathering')?.id],
    inspecting?null:Object.entries(plans).map(([type,plan])=>[affordable(plan.cost),!isTower(type)&&hasBuilding(g,type,world.self)]),
    pending?.id,castle&&lifeCost,castle&&affordable(lifeCost),b&&affordable(upgradeCost(b)),atCapacity,g.infiniteGold,
    auras,b&&resale,bank&&[affordable(bankPrice),sharedUpgrade(g,'resale')?.id,
      waveGoldTier,affordable(waveGoldPrice),sharedUpgrade(g,'waveGold')?.id],
    research&&[researchLevel,affordable(researchPrice),sharedUpgrade(g,'auraRange')?.id],
    b?.type==='works'&&[capacity,speedLevel,affordable(buildSpeedCost(g)),
      affordable(towerLimitCost(g)),affordable(builderSpeedCost(g)),
      affordable(blinkCost(g)),
      sharedUpgrade(g,'capacity')?.id,sharedUpgrade(g,'builderSpeed')?.id]]);
  function showProgress(){
    const blink=bar.querySelector('.blink-control');
    if(blink){
      const remaining=blinkRemaining(ownBuilder,g);
      blink.disabled=remaining>0||!['prepare','battle'].includes(g.phase);
      const progress=blink.nextElementSibling;
      progress.hidden=!remaining;
      progress.value=blinkCooldownTicks-remaining;
    }
    const training=bar.querySelector('progress.training-progress');
    if(training)training.value=trainingTicks-(b.training[0].endsAt-g.tick);
    const cooldown=bar.querySelector('progress.ability-cooldown');
    if(cooldown){
      const remaining=Math.max(0,b.cooldown??0);
      cooldown.hidden=remaining===0;
      cooldown.value=Math.max(0,1-remaining/towerReload(b));
      cooldown.parentElement.classList.toggle('is-casting',
        b.type==='roots'&&g.phase==='battle'&&remaining>0&&g.tick-b.firedAt<g.speed);
    }
    if(!pending)return;
    const card=bar.querySelector('.upgrade-card.is-upgrading');
    if(!card)return;
    const percent=Math.floor(upgradeProgress(pending,g.tick)*100+1e-6);
    card.style.setProperty('--progress',percent+'%');
    const status=card.querySelector('[role=progressbar]');
    status.textContent=percent+'%';
    status.setAttribute('aria-valuenow',percent);
  }
  if(toolsKey===key)return showProgress();
  toolsKey=key;
  if(bar.dataset.palette)paletteScroll[bar.dataset.palette]=bar.scrollLeft;
  delete bar.dataset.palette;
  bar.replaceChildren();
  if(!activePanel){
    $('tip').textContent='';
    return;
  }
  function button(text,click){
    const element=document.createElement('button');
    element.textContent=text;
    element.onclick=click;
    bar.append(element);
    return element;
  }
  function toolTitle(text){
    const title=document.createElement('strong');
    title.className='tool-target';
    title.textContent=text;
    bar.append(title);
  }
  function describe(text){
    $('tip').textContent=text;
  }
  const structureTip=readOnly?'Only the owner can manage this building.':b?.ready?plans[b.type].info:
    phone?'Select your builder, then tap this plot to build.':'Right-click this plot to build.';
  let inspectionTip=structureTip;
  function describeControl(control){
    control.onmouseenter=control.onfocus=()=>describe(control.title);
    control.onmouseleave=control.onblur=()=>describe(inspectionTip);
  }
  function abilityCard(container,icon,name,description,hasCooldown){
    const card=document.createElement('div');
    card.className='ability-card';
    const info=document.createElement('button');
    info.title=description;
    info.disabled=readOnly;
    info.onclick=()=>describe(description);
    describeControl(info);
    info.append(portrait(icon),name);
    card.append(info);
    if(hasCooldown){
      card.classList.add('has-cooldown');
      const cooldown=document.createElement('progress');
      cooldown.className='ability-cooldown';
      cooldown.setAttribute('aria-label',name+' cooldown');
      card.append(cooldown);
    }
    container.append(card);
  }
  function upgradeCard(kind,icon,name,price,description,action,aura){
    const upgrading=pending?.kind===kind&&pending.aura===aura;
    const shared=['capacity','builderSpeed','buildSpeed','resale','waveGold','auraRange','gathering','cargo'].includes(kind)&&sharedUpgrade(g,kind);
    const enabled=!readOnly&&!pending&&!shared&&['prepare','battle'].includes(g.phase)&&affordable(price);
    if(kind==='level'&&b&&!isTower(b.type)){
      const seconds=Math.ceil(levelUpgradeTicks(b)/buildSpeed(g))/ticksPerSecond;
      description='Upgrade time '+seconds+'s. '+description;
    }
    if(upgrading)description='Upgrading '+name+'. Cancel to get back '+pending.paid+' gold.';
    else if(shared)description='This upgrade is already in progress.';
    else if(!affordable(price))description='Not enough gold. '+description;
    const card=button('',()=>{
      describe(description);
      if(enabled)action();
    });
    card.className='upgrade-card';
    card.classList.toggle('is-upgrading',upgrading);
    card.classList.toggle('unaffordable',!upgrading&&!affordable(price));
    card.title=description;
    card.disabled=readOnly;
    card.setAttribute('aria-disabled',!enabled);
    describeControl(card);
    const cost=document.createElement('small');
    cost.textContent=costLabel(g,price);
    if(upgrading){
      cost.setAttribute('role','progressbar');
      cost.setAttribute('aria-label',name+' upgrade progress');
    }
    card.append(portrait(icon),name,cost);
  }
  function refundControl(icon,label,description,enabled,action){
    const control=button('',()=>{if(enabled)action();});
    control.className='refund-card';
    control.title=description;
    control.setAttribute('aria-label',label);
    control.disabled=!enabled;
    control.append(portrait(icon));
    describeControl(control);
  }
  function cancelUpgradeControl(pos){
    refundControl('upgrade-cancel','Cancel upgrade','Cancel upgrade and refund '+pending.paid+' gold',
      !readOnly,()=>order('cancelUpgrade',{...pos,id:pending.id}));
  }
  if(castle){
    const description='Adds one current and maximum life, including one more on checkpoint and retry refills.';
    toolTitle('Castle');
    upgradeCard('life','upgrade-life','Castle vitality',lifeCost,description,()=>order('upgradeCastle'));
    if(pending)cancelUpgradeControl({castle:true});
    inspectionTip=description;
    describe(inspectionTip);
    showProgress();
    return;
  }
  if(worker){
    toolTitle(worker.name);
    describe(ownWorker?'Right-click to move or gather · On touch, tap a destination.':'');
    return;
  }
  if(ownBuilder&&g.blinkUnlocked){
    const blink=button('',()=>{
      selection={builder:world.self,blink:!selection.blink};
      tools();
    });
    blink.className='plan blink-control';
    blink.setAttribute('aria-pressed',Boolean(selection.blink));
    blink.classList.toggle('active',Boolean(selection.blink));
    blink.append(portrait('blink'),'Blink');
    const progress=document.createElement('progress');
    progress.className='blink-progress';
    progress.max=blinkCooldownTicks;
    progress.setAttribute('aria-label','Blink cooldown');
    bar.append(progress);
  }
  if(b){
    const pos={x:b.x,y:b.y};
    const level=b.aura?b.level-1:b.level;
    toolTitle(buildingName(b.type,b.aura)+
      (maxLevel(b.type)===1||b.type==='aura'&&!b.aura?'':' · Lv '+level));
    if(b.ready){
      const ability=towerAbilities[b.type];
      if(ability){
        abilityCard(bar,ability.icon??towerPortrait(b),ability.name,ability.description??plans[b.type].info,ability.cooldown);
      }else if(b.aura){
        abilityCard(bar,towerPortrait(b),auraTypes[b.aura].name,
          'Grants nearby towers '+auraDescription(b.aura,b.level)+'.');
      }
      if(auras.length){
        const received=document.createElement('div');
        received.className='received-auras';
        received.setAttribute('role','group');
        received.setAttribute('aria-label','Auras received');
        const label=document.createElement('small');
        label.textContent='Auras received';
        received.append(label);
        for(const [aura,bonus] of auras){
          abilityCard(received,'upgrade-aura-'+aura,auraTypes[aura].name,auraEffectDescription(aura,bonus));
        }
        bar.append(received);
      }
      if(recipients){
        if(!recipients.length)toolTitle('No other builders in this world');
        for(const player of recipients){
          const recipient=button('',()=>openTrade(b,player));
          recipient.className='trade-player';
          recipient.style.setProperty('--player-color',cssPlayerColor(playerColor(player)));
          recipient.setAttribute('aria-haspopup','dialog');
          recipient.setAttribute('aria-label','Send gold to '+player.name);
          recipient.disabled=readOnly;
          recipient.append(portrait('builder'),player.name);
        }
      }else if(b.type==='works'){
        if(b.level<maxLevel(b.type)){
          const next=b.level+1;
          upgradeCard('level',towerPortrait(b,next),'Town Hall level '+next,upgradeCost(b),
            'Adds five tower slots.',()=>order('upgrade',pos));
        }
        upgradeCard('capacity','upgrade-capacity','Tower capacity',towerLimitCost(g),'Adds 10 tower slots to your world.',
          ()=>order('research',{...pos,tech:'capacity'}));
        const next=speedLevel+1;
        if(next<=3){
          upgradeCard('builderSpeed','upgrade-builder-speed-'+next,'Builder speed '+next,builderSpeedCost(g),
            'Increases builder and worker movement speed to '+(builderSpeed({...g,builderSpeedLevel:next})*ticksPerSecond).toFixed(1)+' tiles per second.',
            ()=>order('research',{...pos,tech:'builderSpeed'}));
        }
        const buildTier=buildSpeedLevel(g)+1;
        if(buildSpeedCost(g)!=null){
          const rate=buildSpeed({buildSpeedLevel:buildTier});
          upgradeCard('buildSpeed','upgrade-build-speed-'+buildTier,'Build speed '+buildTier,buildSpeedCost(g),
            'Speeds up construction and upgrades across your world to '+rate+'× normal speed.',
            ()=>order('research',{...pos,tech:'buildSpeed'}));
        }
        if(blinkCost(g)!=null)upgradeCard('blink','blink','Research Blink',blinkCost(g),
          'Unlocks instant teleportation for each player’s builder.',()=>order('research',{...pos,tech:'blink'}));
      }else if(b.type==='academy'){
        if(b.level<maxLevel(b.type)){
          const next=b.level+1;
          upgradeCard('level',towerPortrait(b,next),'Academy level '+next,upgradeCost(b),
            'Raises shared worker capacity to '+next*5+'.',()=>order('upgrade',pos));
        }
        if(gatheringUpgradeCost(g)!=null){
          const next=(g.gatheringLevel??0)+1;
          upgradeCard('gathering','upgrade-build-speed-'+next,'Gathering speed '+next,gatheringUpgradeCost(g),
            'Workers and builders gather one resource every '+gatheringTicks({gatheringLevel:next})/ticksPerSecond+'s.',
            ()=>order('research',{...pos,tech:'gathering'}));
        }
        if(cargoUpgradeCost(g)!=null){
          const next=(g.cargoLevel??0)+1;
          upgradeCard('cargo','upgrade-units','Carrying capacity '+cargoCapacity({cargoLevel:next}),cargoUpgradeCost(g),
            'Increases carrying capacity per unit to '+cargoCapacity({cargoLevel:next})+'.',
            ()=>order('research',{...pos,tech:'cargo'}));
        }
        toolTitle('Units '+trainedCount(g)+' / '+unitCapacity(g));
        const train=button('',()=>order('train',{...pos,role:'worker'}));
        train.className='plan';
        train.append(portrait('builder'),'Train Worker');
        const cost=document.createElement('small');
        cost.textContent=costLabel(g,trainingCost.worker);
        train.append(cost);
        train.disabled=readOnly||!affordable(trainingCost.worker)||trainedCount(g)>=unitCapacity(g)||!['prepare','battle'].includes(g.phase);
        if(b.training?.length){
          toolTitle('Training '+b.training[0].role+' · '+b.training.length+' queued');
          const progress=document.createElement('progress');
          progress.className='training-progress';
          progress.max=trainingTicks;
          progress.setAttribute('aria-label','Training progress');
          bar.append(progress);
        }
      }else if(research){
        if(b.level<maxLevel(b.type)){
          const next=b.level+1;
          const unlocks=Object.keys(researchRequirements).filter(type=>researchRequirements[type]===next).map(type=>buildingName(type));
          if(next===researchRequirements.aura)unlocks.push('aura range research');
          upgradeCard('level',towerPortrait(b,next),'Research Center level '+next,upgradeCost(b),
            'Unlocks '+unlocks.join(', ')+'.',()=>order('upgrade',pos));
        }
        if(b.level>=researchRequirements.aura&&researchPrice!=null){
          const next=auraRange({auraRangeLevel:researchLevel+1});
          upgradeCard('auraRange','upgrade-aura-range','Aura range · Lv '+(researchLevel+1),researchPrice,
            'Permanently increases all support aura radii to '+next+' tiles.',()=>order('research',{...pos,tech:'auraRange'}));
        }
      }else if(bank){
        if(waveGoldPrice!=null){
          const next=waveCompletionGold({waveGoldLevel:waveGoldTier+1});
          upgradeCard('waveGold','bank','Wave reward · Lv '+(waveGoldTier+1),waveGoldPrice,
            'Raises the shared reward to '+next+' gold per completed wave.',()=>order('upgradeWaveGold',pos));
        }
        if(bankPrice!=null){
          upgradeCard('resale','upgrade-sale','Sale refund · Lv '+(resaleLevel(g)+1),bankPrice,
            'Raises the shared sale refund from '+resale+'% to '+(resale+10)+'%.',()=>order('upgradeResale',pos));
        }
      }else if(b.level<maxLevel(b.type)){
        if(b.type==='aura'&&!b.aura){
          for(const [aura,effect] of Object.entries(auraTypes)){
            upgradeCard('level','upgrade-aura-'+aura,effect.name,upgradeCost(b),
              'Nearby towers gain '+auraDescription(aura,2)+'.',()=>order('upgrade',{...pos,aura}),aura);
          }
        }else if(b.aura){
          upgradeCard('level',towerPortrait(b,b.level+1),'Level '+b.level,upgradeCost(b),
            'Nearby towers gain '+auraDescription(b.aura,b.level+1)+'.',()=>order('upgrade',pos));
        }else{
          const next=b.level+1;
          const effects={
            cannon:'Increases damage and range, and widens the blast to '+cannonBlastRadius(next).toFixed(2)+' tiles.',
            frost:'Increases damage and range. Slows by '+Math.round(frostSlowStrength(next)*100)+'% within '+frostSlowRadius(next)+' tiles.',
            glaive:'Increases damage and range, and adds a ricochet.',
            forge:'Raises the tower damage bonus to '+next*10+'%.',
            poison:'Increases poison damage and extends the effect to '+poisonStats(next).duration/ticksPerSecond+' seconds.',
            roots:'Roots up to '+rootTargets(next)+' ground enemies for '+rootDuration(next)/ticksPerSecond+' seconds per cast.',
            corrosion:'Reduces enemy armor by '+Math.round(corrosionReduction(next)*100)+'% within '+corrosionRadius({...b,level:next}).toFixed(1)+' tiles.'
          };
          upgradeCard('level','upgrade-'+b.type+'-'+next,'Level '+next,upgradeCost(b),
            effects[b.type]??'Increases this tower’s damage and range.',()=>order('upgrade',pos));
        }
      }
    }
    const canManage=!readOnly&&['prepare','battle'].includes(g.phase);
    if(pending)cancelUpgradeControl(pos);
    else if(!b.ready){
      const refund=b.paid??plans[b.type].cost;
      refundControl('upgrade-cancel','Cancel construction','Cancel construction and refund '+refund+' gold',
        canManage,()=>order('cancelBuild',pos));
    }else{
      const refund=sellRefund(g,b);
      const description='Sell for '+refund+' gold ('+resale+'% of gold invested).'+
        (b.paid===0?' No gold was spent on this building.':b.botSlot!=null?' Bot funds return to the branch.':'');
      refundControl('upgrade-sale',description,description,canManage,()=>order('sell',pos));
    }
    describe(structureTip);
    showProgress();
    return;
  }
  const defaultTip=selection.type&&isTower(selection.type)&&atCapacity?towerCapacityMessage:
    selection.type?plans[selection.type].info+' · 2×2 on '+
    (isTower(selection.type)?'dirt paths':'raised grass')+(phone?' · Tap or drag to position':' · Shift-click to keep placing'):
    selection.blink?'Select a destination on the map.':
    phone?'Tap to move or gather':'Right-click to move · Left-drag or WASD to pan · Space for castle';
  for(const [type,plan] of Object.entries(plans)){
    if(isTower(type)!==(tab==='Towers'))continue;
    const requirement=tier<(researchRequirements[type]??0)?towerRequirement(type):'';
    const locked=Boolean(requirement);
    const shortOfGold=!affordable(plan.cost);
    const alreadyBuilt=!isTower(type)&&hasBuilding(g,type,world.self);
    const unavailableDescription=requirement||(alreadyBuilt?'You already have a '+plan.name+'.':
      shortOfGold?'Not enough gold. '+plan.info:'');
    const info=unavailableDescription||plan.info;
    const item=button('',()=>{
      if(unavailableDescription)return describe(unavailableDescription);
      selection=selection.type===type?{builder:world.self}:{builder:world.self,type,hold:selection.hold};
      if(selection.type)cue(buildingCue(type));
      tools();
      details();
      if(phone&&!selection.type)describe(info);
    });
    item.classList.add('plan');
    item.dataset.plan=type;
    item.classList.toggle('locked-plan',locked);
    item.classList.toggle('unaffordable',shortOfGold);
    item.disabled=alreadyBuilt;
    if(unavailableDescription){
      item.setAttribute('aria-disabled','true');
      if(locked)item.setAttribute('aria-label',plan.name+'. '+requirement);
    }
    if(!phone){
      item.onmouseenter=item.onfocus=()=>describe(info);
      item.onmouseleave=item.onblur=()=>describe(defaultTip);
    }
    item.classList.toggle('active',selection.type===type);
    const icon=portrait(type);
    const price=document.createElement('small');
    price.textContent=g.infiniteGold?'Free':'● '+plan.cost;
    item.append(icon,plan.name.replace(/ tower$/i,''),price);
    if(locked)price.textContent='Locked';
    else if(alreadyBuilt)price.textContent='Built';
    item.title=info;
  }
  bar.dataset.palette=tab;
  bar.scrollLeft=paletteScroll[tab];
  const hovered=phone?null:bar.querySelector('[data-plan]:hover');
  describe(hovered?.title||defaultTip);
  showProgress();
}
const buildingCue=type=>['bank','research','lumber','academy','trade'].includes(type)?'select':'select-'+type;
function portrait(type){
  const img=document.createElement('img');
  img.className='portrait';
  img.src='portraits/'+type+'.webp';
  img.alt='';
  return img;
}
const statChange=(value,base)=>value>base?'stat-boosted':value<base?'stat-reduced':'';
function details(){
  const panel=$('stats');
  if(selection.builder!=null){
    panel.hidden=true;
    return;
  }
  const game=world.game;
  const tower=game.buildings.find(b=>b.x===selection.structure?.x&&b.y===selection.structure?.y);
  const enemy=game.enemies.find(e=>e.id===selection.enemy);
  const builder=game.workers?.find(unit=>unit.id===selection.worker);
  const resource=selection.resource;
  const material=resource&&resourceAt(game,resource.x,resource.y);
  if(resource&&!material)selection={};
  const kind=material??tower?.type??(builder?'builder':selection.castle?'castle':enemy?.kind);
  const name=material?(material==='wood'?'Tree':'Gold deposit'):selection.castle?'Castle':
    tower?buildingName(tower.type,tower.aura):builder?.name??unitNames[enemy?.kind];
  panel.hidden=!kind;
  if(panel.hidden)return;
  let rows;
  if(material){
    rows=[[material==='wood'?'Wood remaining':'Gold remaining',resourceRemaining(game,resource.x,resource.y,material)]];
  }else if(selection.castle){
    rows=[['Lives remaining',game.lives+' / '+maxCastleLives(game)],['Next life upgrade',costLabel(game,castleLifeCost(game))]];
  }else if(tower&&plans[tower.type].range){
    const effects=towerAuras(tower,activeAuras(game.buildings),auraRange(game));
    const s=towerStats(tower,game.buildings,effects);
    const base=towerStats({...tower,upgrade:null},[]);
    rows=[['Level',tower.level],['Damage',s.damage+' '+s.damageType,statChange(s.damage,base.damage)],
      ['Attack speed',s.attacksPerSecond.toFixed(2)+'/s',statChange(s.attacksPerSecond,base.attacksPerSecond)],
      ['Range',s.range.toFixed(1),statChange(s.range,base.range)],
      ['Armor penetration',s.armorPenetration+'%',statChange(s.armorPenetration,base.armorPenetration)],
      ['Magic penetration',s.magicPenetration+'%',statChange(s.magicPenetration,base.magicPenetration)],
      ['Crit chance',s.critChance+'%',statChange(s.critChance,base.critChance)],
      ['Crit multiplier',s.critMultiplier+'×',statChange(s.critMultiplier,base.critMultiplier)]];
    if(tower.type==='poison')rows.push(['Poison',s.poisonDamage+' magic every '+poisonInterval/ticksPerSecond+'s',statChange(s.poisonDamage,base.poisonDamage)],
      ['Poison duration',poisonStats(tower.level).duration/ticksPerSecond+'s']);
    if(tower.type==='beam'){
      const multiplier=tower.targetId==null?1:beamMultiplier(game.tick-(tower.lockedAt??game.tick));
      rows.push(['Beam damage',multiplier+'×',statChange(multiplier,1)]);
    }
    if(tower.type==='roots')rows=[['Level',tower.level],['Range',s.range.toFixed(1)],
      ['Targets per cast',rootTargets(tower.level)],['Entanglement',rootDuration(tower.level)/ticksPerSecond+'s'],
      ['Time between casts',s.attacksPerSecond?(1/s.attacksPerSecond).toFixed(2)+'s':'Paused',
        statChange(s.attacksPerSecond,base.attacksPerSecond)]];
    if(tower.type==='glaive')rows.push(['Bounces',glaiveBounces(tower)]);
    if(tower.type==='cannon')rows.push(['Targets','Ground only'],['Blast radius',cannonBlastRadius(tower.level).toFixed(2)+' tiles']);
    if(tower.type==='frost'){
      rows.push(['Slow radius',frostSlowRadius(tower.level)+' tiles'],['Slow strength',Math.round(frostSlowStrength(tower.level)*100)+'%']);
    }
    if(Object.values(effects).some(Boolean)){
      rows.push(['Auras',Object.keys(effects).filter(key=>effects[key]).map(key=>auraTypes[key].name).join(', ')]);
    }
  }else if(tower?.type==='aura'){
    const aura=auraTypes[tower.aura];
    rows=[['Aura radius',auraRange(game)+' tiles',statChange(auraRange(game),auraRange({}))],['Effect',aura?auraDescription(tower.aura,tower.level):'Choose an upgrade']];
    if(aura)rows.unshift(['Level',tower.level-1]);
  }else if(tower?.type==='corrosion'){
    rows=[['Level',tower.level],['Aura radius',corrosionRadius(tower).toFixed(1)+' tiles'],
      ['Armor reduction',Math.round(corrosionReduction(tower.level)*100)+'%']];
  }else if(tower?.type==='forge'){
    rows=[['Level',tower.level+' / 3'],['Tower damage','+'+tower.level*10+'%']];
  }else if(tower?.type==='works'){
    rows=[['Town Hall level',tower.level+' / 3'],['Tower capacity',towerLimit(game)],['Builder speed level',builderSpeedLevel(game)],
      ['Builder speed',(builderSpeed(game)*ticksPerSecond).toFixed(1)+'/s'],
      ['Build speed',buildSpeed(game)+'× · '+buildSpeedLevel(game)+' / 3'],
      ['Unit capacity',unitCapacity(game)],['Blink',game.blinkUnlocked?'Unlocked':'Available to research']];
  }else if(tower?.type==='academy'){
    rows=[['Academy level',tower.level+' / 3'],['Trained and queued',trainedCount(game)+' / '+unitCapacity(game)],
      ['Training queue',tower.training?.length??0],['Gathering interval',gatheringTicks(game)/ticksPerSecond+'s'],
      ['Carrying capacity',cargoCapacity(game)],['Rally point',tower.rally?.kind==='wood'?'Tree':tower.rally?'Gold deposit':'Nearest resource']];
  }else if(tower?.type==='bank'){
    rows=[['Wave reward',waveCompletionGold(game)+' gold'],['Wave reward level',waveGoldLevel(game)+' / 4'],
      ['Refund level',resaleLevel(game)+' / 5'],['Sale refund',resalePercent(game)+'%']];
  }else if(tower?.type==='research'){
    rows=[['Research Center level',tower.level+' / 4']];
    if(tower.level>=researchRequirements.aura)rows.push(['Aura range level',auraRangeLevel(game)+' / 3'],['Aura radius',auraRange(game)+' tiles',statChange(auraRange(game),auraRange({}))]);
  }else if(tower){
    rows=[['Level',tower.level]];
  }else{
    const s=builder?builderStats:enemyStats(enemy);
    const rooted=enemy&&(enemy.rootedUntil??0)>game.tick;
    const speed=builder?builderSpeed(game):rooted?0:s.speed*(1-frostSlow(enemy,game.tick));
    rows=[['Health',builder?s.health+' / '+s.health:enemy.hp+' / '+enemy.max],
      ['Movement speed',(speed*ticksPerSecond).toFixed(2)+'/s',statChange(speed,s.speed)],
      ['Armor',s.armor+'%',statChange(s.armor,Math.round(enemy?.armor??s.armor))],['Magic resistance',s.magicResistance+'%']];
    if(builder)rows.splice(1,0,['Attack damage',s.attackDamage]);
    if(enemy?.flying||enemy?.immune)rows.push(['Traits',[enemy.flying&&'Flying',enemy.immune&&'Immune'].filter(Boolean).join(', ')]);
    const status=[enemy?.poison&&'Poisoned',(enemy?.rootedUntil??0)>game.tick&&'Entangled',enemy?.corroded&&'Corroded'].filter(Boolean);
    if(status.length)rows.push(['Effects',status.join(', ')]);
    if(builder?.cargo)rows.push(['Carrying',builder.cargo.amount+' '+builder.cargo.kind]);
  }
  const icon=tower&&maxLevel(kind)>1?towerPortrait(tower):kind;
  const signature=JSON.stringify([kind,name,rows,icon]);
  if(panel.dataset.content===signature)return;
  panel.dataset.content=signature;
  const list=document.createElement('dl');
  const heading=document.createElement('strong');
  heading.textContent=name;
  for(const [term,value,change] of rows){
    const label=document.createElement('dt'),stat=document.createElement('dd');
    label.textContent=term;
    stat.textContent=value;
    if(change)stat.className=change;
    list.append(label,stat);
  }
  const title=document.createElement('div');
  title.className='stats-title';
  if(!selection.castle&&!material)title.append(portrait(icon));
  title.append(heading);
  panel.replaceChildren(title,list);
}
function clear(){
  if(!world)return;
  selection={};
  tools();
  details();
}
function battleUpdate(event){
  playBattleEffect(event);
  if(event.type==='blink'){
    if(event.player===world.self){
      if(event.arrival)cue('blink');
    }else cueAt('blink',event);
  }
  if(event.type==='damage')return;
  if(event.type==='death')return cueAt('splat',event);
  if(event.type==='sale')return cueAt('sell',event);
  if(event.type==='escape')return cueAt('poof',event);
  if(event.type==='collapse')cueAt('cannon-hit',event);
  if(event.type==='lifeLost'){
    cueAt('poof',event);
    cue('life-lost');
  }
  if(event.type==='waveStart'){
    const {kind}=waveRules(event.wave);
    cue(Object.hasOwn(campaignEnemies,kind)?'select-'+kind:'wave-start');
  }
  if(event.type==='waveComplete')cue('wave-complete');
  const log=$('battle-log');
  const messages={
    lifeLost:event.livesLost>1?event.livesLost+' lives lost':'A life has been lost',
    waveStart:'Wave '+event.wave+' started',
    waveComplete:'Wave '+event.wave+' complete · +'+(event.shares?(event.shares[world.self]??0):event.gold)+' gold',
    checkpoint:'Checkpoint reached · Wave '+event.wave,
    upgradeComplete:'Upgrade completed · '+event.name,
    buildComplete:event.name+' completed'
  };
  if(!messages[event.type])return;
  const row=document.createElement('div');
  row.className=event.type;
  row.textContent=messages[event.type];
  log.append(row);
  while(log.children.length>3)log.firstElementChild.remove();
  setTimeout(()=>row.remove(),4700);
}
socket.on('world',message=>{
  if(!battlefieldReady)return;
  previous=world?.id===message.id?world.game:null;
  if(!previous)clearBattleEffects();
  world=message;
  if(tradeDialog.open&&trade?.world!==world.id)tradeDialog.close();
  else if(tradeDialog.open)updateTrade();
  $('invite').hidden=message.managed===true;
  const gifts=[];
  for(const event of message.events??[]){
    if(event.type==='goldReceived')gifts.push(event.name+' sent you '+event.amount+' gold.');
    else battleUpdate(event);
  }
  if(gifts.length)notice(gifts.join(' '));
  inWorld(true);
  for(const sound of message.sounds||[]){
    if(sound.name.endsWith('-hit'))playImpact(sound);
    cueAt(sound.name,sound);
  }
  received=performance.now();
  const {game:g,online}=world;
  $('home').hidden=true;
  $('world-loading').hidden=true;
  $('game').hidden=false;
  $('name').textContent=world.name;
  const builder=g.builders.find(unit=>unit.id===world.self);
  const lane=builder?.lane??world.self%approachNames.length;
  const branch=builder?.spawnSlot==null?'':' '+(builder.spawnSlot<approachNames.length?'A':'B');
  $('team').textContent=online.length+'/'+maxBuilders+' · '+approachNames[lane]+branch;
  $('coins').textContent=g.infiniteGold?'● ∞':'● '+playerGold(g,world.self);
  $('wood').textContent='● '+(g.wood??0);
  $('lives').textContent='♥ '+g.lives+'/'+maxCastleLives(g);
  $('god-mode').setAttribute('aria-pressed',g.godMode===true);
  $('infinite-gold').setAttribute('aria-pressed',g.infiniteGold===true);
  const nextWave=g.phase==='prepare';
  const wave=nextWave?waveRules(g.wave+1,activeSpawnSlots(g).length):g.lineup;
  const active=g.waves.map(s=>s.wave);
  const traits=wave&&(active.length>1?wave.tags[0]+' · '+active.length+' active':wave.tags.join(' / '));
  const waveLabel=g.phase==='won'?'Victory':(nextWave?'Next ':'Wave ')+(g.wave+(nextWave?1:0));
  const fullWaveLabel=g.phase==='won'?'Victory · '+waveCount+' waves':waveLabel+(traits?' · '+traits:'');
  $('wave').textContent=phone?waveLabel:fullWaveLabel;
  $('wave').title=active.length?'Active waves · '+active.join(', '):fullWaveLabel;
  $('wave').setAttribute('aria-label',fullWaveLabel);
  if($('waves').open)updateWavePanel(g);
  $('countdown').hidden=g.phase!=='battle'||g.nextWaveTick==null;
  if(!$('countdown').hidden)$('countdown').textContent='Next in '+Math.ceil((g.nextWaveTick-g.tick)/ticksPerSecond)+'s';
  const speed=$('speed');
  speed.hidden=['lobby','lost','won'].includes(g.phase);
  speed.textContent='▶▶ '+g.speed+'×';
  speed.title='World speed '+g.speed+'×. Switch everyone to '+(g.speed%3+1)+'×';
  speed.setAttribute('aria-label',speed.title);
  $('start').hidden=!nextWave;
  $('start').textContent=phone?'Start '+(g.wave+1):'Start wave '+(g.wave+1);
  $('start').setAttribute('aria-label','Start wave '+(g.wave+1));
  $('lobby').hidden=!['lobby','lost'].includes(g.phase);
  $('heading').textContent=g.phase==='lost'?'Castle overrun':world.name;
  $('roster').textContent=g.builders.map(b=>b.name+' ('+approachNames[b.id%approachNames.length]+
    (online.includes(b.id)?')':', away)')).join(' · ');
  $('audio-credits').hidden=g.phase==='lost';
  $('details').textContent=g.phase==='lost'?'Regroup with your buildings and '+maxCastleLives(g)+' lives.':
    'Defend the castle together. Each enemy that gets through costs one life. Share the invite link to add builders anytime.';
  $('begin').textContent=g.phase==='lost'?'Retry from wave '+(g.checkpoint+1):'Start game';
  tools();
  details();
});

const canvas=$('map');
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onwheel=e=>{
  e.preventDefault();
  zoom(e.deltaY<0?1.15:1/1.15);
};
const pointers=new Map();
let gestured=false;
let draggingPreview=null,dragOffset=null;
function offsetFromPreview(e){
  const point=cell(e);
  return {x:selection.spot.x-point.x,y:selection.spot.y-point.y};
}
function pinch(){
  const [a,b]=pointers.values();
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.hypot(a.x-b.x,a.y-b.y)};
}
canvas.onpointerdown=e=>{
  if(e.button===2){
    if(world&&$('lobby').hidden){
      if(selection.type)cancelPlacement();
      else unitOrder(e);
    }
    return;
  }
  if(e.button!==0)return;
  if(e.pointerType==='touch')hover=null;
  canvas.setPointerCapture(e.pointerId);
  if(!pointers.size){
    gestured=false;
    draggingPreview=e.pointerType==='touch'&&selection.spot&&pickPreview(e,selection.type)?e.pointerId:null;
    dragOffset=draggingPreview==null?null:offsetFromPreview(e);
  }else draggingPreview=null;
  pointers.set(e.pointerId,mapPoint(e));
  if(pointers.size>1)gestured=true;
};
canvas.onpointermove=e=>{
  if(e.pointerType!=='touch')hover=e;
  const point=pointers.get(e.pointerId);
  if(!point)return;
  const next=mapPoint(e);
  const dx=next.x-point.x,dy=next.y-point.y;
  if(pointers.size>1){
    const before=pinch();
    pointers.set(e.pointerId,next);
    const after=pinch();
    if(before.distance>0&&after.distance>0)zoom(after.distance/before.distance,before);
    pan(after.x-before.x,after.y-before.y);
    return;
  }
  if(!gestured&&Math.hypot(dx,dy)<5)return;
  gestured=true;
  pointers.set(e.pointerId,next);
  if(draggingPreview===e.pointerId&&selection.spot){
    const point=cell(e);
    selection.spot={x:point.x+dragOffset.x,y:point.y+dragOffset.y};
    buildButton();
  }else pan(dx,dy);
};
canvas.onpointercancel=e=>pointers.delete(e.pointerId);
canvas.onlostpointercapture=e=>pointers.delete(e.pointerId);
window.addEventListener('resize',()=>{
  pointers.clear();
  hudSwipe=null;
  draggingPreview=null;
  hover=null;
});
canvas.onpointerleave=()=>hover=null;
function unitOrder(event){
  const {id,game,self}=world;
  const selected=game.workers?.find(worker=>worker.id===selection.worker&&worker.owner===self);
  const mover=selected??game.builders.find(builder=>builder.id===self);
  const unit=selected?.id;
  const point=cell(event);
  const target=pickTarget(event,game)?.structure??game.buildings.find(b=>covers(b,point.x,point.y));
  const resource=!target&&(pickResource(event)??(resourceAt(game,point.x,point.y)?point:null));
  const academy=game.buildings.find(b=>b.type==='academy'&&b.ready&&ownsBuilding(b,self)&&
    b.x===selection.structure?.x&&b.y===selection.structure?.y);
  if(academy){
    cue('select');
    return order('academyRally',{x:academy.x,y:academy.y,target:resource||null});
  }
  const flash=(tile,size)=>()=>{
    if(world?.id===id)flashOrderTarget(tile,size);
  };
  if(selection.blink)cancelPlacement();
  cue('select');
  if(target){
    if(mover?.cargo&&acceptsResource(target,mover.cargo.kind))order('deposit',{x:target.x,y:target.y,unit},flash(target,2));
    else if(target.ready||selected)order('move',{...workPoint(target,mover),unit},flash(target,2));
    else if(!ownsBuilding(target,self))notice('Only the owner can build on this plot.');
    else order('resumeBuild',{x:target.x,y:target.y},flash(target,2));
  }else if(resource&&(selected||selection.builder===self)){
    order('gather',{...resource,unit},selected?undefined:flash(resource,1));
  }else{
    const ground=cell(event,false);
    order('move',{...ground,unit},()=>{
      if(world?.id===id)showMoveTarget(ground);
    });
  }
}
canvas.onpointerup=e=>{
  if(e.button!==0)return;
  const wasPreview=draggingPreview===e.pointerId;
  if(wasPreview)draggingPreview=null;
  const click=pointers.delete(e.pointerId)&&!gestured;
  if(!world||!click||!$('lobby').hidden)return;
  const point=cell(e);
  if(selection.blink){
    selection.blink=false;
    tools();
    cue('select');
    return order('blink',cell(e,false));
  }
  if(selection.type){
    cue('select');
    if(phone||e.pointerType==='touch'){
      if(selection.finishing)return;
      if(!wasPreview)selection.spot=point;
      buildButton();
      if(!wasPreview&&capacityBlocks(selection.type))notice(towerCapacityMessage);
      return;
    }
    return placePlan(point,e.shiftKey);
  }
  const structure=world.game.buildings.find(b=>covers(b,point.x,point.y));
  const target=pickTarget(e,world.game)??(structure?{structure}:null);
  const pickedResource=pickResource(e);
  const ownWorker=world.game.workers?.find(worker=>worker.id===selection.worker&&worker.owner===world.self);
  const commandingBuilder=selection.builder===world.self;
  const mover=ownWorker??(commandingBuilder&&world.game.builders.find(builder=>builder.id===world.self));
  const deposit=mover?.cargo&&acceptsResource(target?.structure,mover.cargo.kind);
  if(e.pointerType==='touch'&&(commandingBuilder||ownWorker)&&
    (!target||pickedResource||deposit||commandingBuilder&&target.structure&&!target.structure.ready))return unitOrder(e);
  const resource=pickedResource??(resourceAt(world.game,point.x,point.y)?point:null);
  selection=target||(resource?{resource}:terrain(point.x,point.y)==='keep'?{castle:true}:{});
  const enemy=world.game.enemies.find(unit=>unit.id===selection.enemy);
  if(selection.structure)cueAt(selection.structure.aura==='precision'?'precision':buildingCue(selection.structure.type),
    {...center(selection.structure),lift:.85});
  else if(enemy)cueAt('select-'+enemy.kind,enemy);
  else if(selection.castle)cueAt('select-castle',{x:cx,y:cy,lift:1.4});
  else cue('select');
  tools();
  details();
};
const keys=new Set();
const mini=$('mini');
let miniPointer;
mini.onpointerdown=e=>{
  if(e.button!==0)return;
  cue('select');
  if(phone&&!mini.classList.contains('expanded')){
    mini.classList.add('expanded');
    mini.setAttribute('aria-label','Pan to a location on the expanded world map');
    return;
  }
  miniPointer=e.pointerId;
  jump(e);
};
mini.onpointermove=e=>{if(e.buttons===1&&(!phone||miniPointer===e.pointerId))jump(e);};
for(const event of ['pointerup','pointercancel','lostpointercapture']){
  mini.addEventListener(event,()=>{miniPointer=null;});
}
document.addEventListener('pointerdown',e=>{
  if(e.target===mini||!mini.classList.contains('expanded'))return;
  mini.classList.remove('expanded');
  mini.setAttribute('aria-label','Expand the world map');
  miniPointer=null;
},true);
if(phone)mini.setAttribute('aria-label','Expand the world map');
document.addEventListener('keydown',e=>{
  if(!world||document.querySelector('dialog[open]')||!$('lobby').hidden||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.key==='Escape')clear();
  if(e.code==='Space'){
    e.preventDefault();
    resetView();
  }
  if(['KeyW','KeyA','KeyS','KeyD'].includes(e.code))keys.add(e.code);
});
document.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',()=>keys.clear());
let lastTime=0;
function frame(now){
  if(document.hidden||phone&&world&&!mobileFrame(now)){
    requestAnimationFrame(frame);
    return;
  }
  if(!world||document.querySelector('dialog[open]')||!$('lobby').hidden)keys.clear();
  const speed=Math.min(80,now-lastTime)*.94;
  lastTime=now;
  pan((keys.has('KeyA')-keys.has('KeyD'))*speed,(keys.has('KeyW')-keys.has('KeyS'))*speed);
  if(world)draw(world,selection,hover,previous,Math.min(1,Math.max(0,(now-received)/100)));
  setConstructionAudible(Boolean(socket.connected&&world&&['prepare','battle'].includes(world.game.phase)&&world.game.buildings.some(
    b=>!b.ready&&b.startedAt!=null&&soundInView({...center(b),lift:.75}))));
  requestAnimationFrame(frame);
}
try{
  loadArt();
  battlefieldReady=true;
  requestAnimationFrame(frame);
}catch(error){
  console.error(error);
  const message='Siegefall requires WebGL 2. Check hardware acceleration in your browser.';
  if(resume)showLoadError(message);
  else notice(message);
}
