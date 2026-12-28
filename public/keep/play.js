import {plans,upgradeCost} from './rules.js';
import {loadArt,draw,pan,zoom,cell,resetView,jump,iconFor,pickStructure} from './map.js';

const $=id=>document.getElementById(id);
let member=localStorage.getItem('wildkeep-key');
if(!member){
  member=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
  localStorage.setItem('wildkeep-key',member);
}
const socket=io('/wildkeep',{auth:{member}});
const profile=JSON.parse(localStorage.getItem('mikebox-profile')||'{}');
$('player').value=localStorage.getItem('wildkeep-name')||profile.name||'Builder';
let world,previous,received,hover,tab='Towers',selection={},toolsKey='',noticeTimer;
let resume=new URLSearchParams(location.search).get('world');
const invite=new URLSearchParams(location.search).get('invite');
if(invite)$('code').value=invite;

function notice(message){
  const output=document.querySelector('output');
  output.textContent=message;
  output.hidden=false;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>output.hidden=true,3000);
}
function order(op,data={},done){
  if(!socket.connected)return notice('Reconnecting…');
  socket.emit('order',{op,world:world?.id,...data},result=>{
    if(result.error)return notice(result.error);
    done?.(result);
  });
}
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
  });
}
socket.on('connect',()=>{
  list();
  if(resume)enter(resume);
});
setInterval(()=>{if(!world&&!document.hidden)list();},5000);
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
  world=previous=resume=null;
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
$('start').onclick=()=>order('wave');
$('plus').onclick=()=>zoom(1.35);
$('minus').onclick=()=>zoom(1/1.35);

function tools(){
  const g=world.game;
  const selected=selection.structure;
  const b=selected&&g.buildings.find(item=>item.x===selected.x&&item.y===selected.y);
  if(selected&&!b)selection={};
  const key=JSON.stringify([tab,selection.type,b?.x,b?.y,b?.level,b?.ready,g.phase]);
  if(toolsKey===key)return;
  toolsKey=key;
  const bar=$('tools');
  bar.replaceChildren();
  function button(text,click,active=false){
    const element=document.createElement('button');
    element.textContent=text;
    element.onclick=click;
    element.classList.toggle('active',active);
    bar.append(element);
    return element;
  }
  if(b){
    const pos={x:b.x,y:b.y};
    bar.append(plans[b.type].name+' · Lv '+b.level);
    if(b.ready){
      if(b.level<4)button('Upgrade · '+upgradeCost(b),()=>order('upgrade',pos)).classList.add('gold');
      button('Sell · '+Math.floor(plans[b.type].cost*.7),()=>order('sell',pos));
    }
    button('Close',clear);
    $('tip').textContent=b.ready?plans[b.type].info:'Builder on the way';
    return;
  }
  for(const name of ['Towers','Buildings']){
    button(name,()=>{tab=name;selection={};tools();},tab===name);
  }
  for(const [type,plan] of Object.entries(plans)){
    if(Boolean(plan.range)!==(tab==='Towers'))continue;
    const item=button('',()=>{
      selection=selection.type===type?{}:{type};
      tools();
    },selection.type===type);
    item.classList.add('plan');
    const icon=document.createElement('i');
    icon.style.backgroundImage='url('+iconFor(type)+')';
    const price=document.createElement('small');
    price.textContent='● '+plan.cost;
    item.append(icon,plan.name,price);
    item.title=plan.info;
  }
  $('tip').textContent=selection.type?plans[selection.type].info+' · Place on dirt or grass · Tap again to cancel':
    'Right-click or tap to move · WASD or drag to pan · Space for castle · Stone lanes stay clear';
}
function clear(){
  selection={};
  tools();
}
socket.on('world',message=>{
  previous=world?.id===message.id?world.game:null;
  world=message;
  received=performance.now();
  const {game:g,online}=world;
  $('home').hidden=true;
  $('game').hidden=false;
  $('name').textContent=world.name;
  $('team').textContent=online.length+' online';
  $('coins').textContent='● '+g.gold;
  $('lives').textContent='♥ '+g.lives;
  $('wave').textContent='Wave '+g.wave;
  $('start').hidden=!['prepare','rest'].includes(g.phase);
  $('start').textContent=g.phase==='rest'?'Next · '+Math.ceil(g.wait/10)+'s':'Start wave';
  $('lobby').hidden=!['lobby','lost'].includes(g.phase);
  $('heading').textContent=g.phase==='lost'?'Castle overrun':world.name;
  $('roster').textContent=g.builders.map(b=>b.name+(online.includes(b.id)?'':' (away)')).join(' · ');
  $('details').textContent=g.phase==='lost'?'Regroup with your buildings, 30 lives and 120 extra gold.':
    'Defend the castle together. Each enemy that gets through costs one life. Share the invite link to add builders anytime.';
  $('begin').textContent=g.phase==='lost'?'Retry wave '+g.wave:'Start game';
  tools();
});

const canvas=$('map');
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onwheel=e=>{
  e.preventDefault();
  zoom(e.deltaY<0?1.15:1/1.15);
};
let drag;
canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId);
  drag={x:e.clientX,y:e.clientY,moved:false};
};
canvas.onpointermove=e=>{
  hover=e;
  if(!drag)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!drag.moved&&Math.hypot(dx,dy)<5)return;
  pan(dx,dy);
  drag={x:e.clientX,y:e.clientY,moved:true};
};
canvas.onpointercancel=()=>drag=null;
canvas.onpointerleave=()=>hover=null;
canvas.onpointerup=e=>{
  const click=drag&&!drag.moved;
  drag=null;
  if(!world||!click||!$('lobby').hidden)return;
  const point=cell(e);
  if(e.button===2){
    clear();
    return order('move',cell(e,false));
  }
  if(selection.type)return order('build',{type:selection.type,...point},clear);
  const structure=pickStructure(e,world.game.buildings)||
    world.game.buildings.find(b=>b.x===point.x&&b.y===point.y);
  if(structure){
    selection={structure};
    return tools();
  }
  clear();
  order('move',cell(e,false));
};
const keys=new Set();
$('mini').onpointerdown=jump;
$('mini').onpointermove=e=>{if(e.buttons===1)jump(e);};
document.addEventListener('keydown',e=>{
  if(!world||$('share').open||!$('lobby').hidden||e.ctrlKey||e.altKey||e.metaKey)return;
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
  if(!world||$('share').open||!$('lobby').hidden)keys.clear();
  const speed=Math.min(80,now-lastTime)*.68;
  lastTime=now;
  pan((keys.has('KeyA')-keys.has('KeyD'))*speed,(keys.has('KeyW')-keys.has('KeyS'))*speed);
  if(world)draw(world,selection,hover,previous,Math.min(1,Math.max(0,(now-received)/100)));
  requestAnimationFrame(frame);
}
try{
  loadArt();
  requestAnimationFrame(frame);
}catch(error){
  console.error(error);
  notice('Wildkeep requires WebGL 2. Check hardware acceleration in your browser.');
}
