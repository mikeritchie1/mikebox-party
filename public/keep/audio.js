import {plans,unitNames} from './rules.js';

const levels={
  bolt:.62,'bolt-hit':.28,cannon:.31,'cannon-hit':.32,
  frost:.79,'frost-hit':.21,sell:.65,build:.3,click:.18,select:.16,
  glaive:.5,'glaive-hit':.33,sniper:.51,'sniper-hit':.35,
  poison:.64,'poison-hit':.34,flame:.42,beam:.46,roots:.62,corrosion:.32,precision:.58,
  splat:.46,poof:.4,'wave-start':.5,'wave-complete':.55,'life-lost':.5
};
for(const kind of [...Object.keys(plans),...Object.keys(unitNames),'castle'])levels['select-'+kind]=.48;
const music=new Audio('./audio/valley.mp3');
music.loop=true;
music.volume=.64;
const buffers=new Map(),last=new Map();
let context,bus,playing=false;
const enabled={music:localStorage.getItem('keep-music')!=='off',effects:localStorage.getItem('keep-effects')!=='off'};

function unlock(){
  if(!context&&window.AudioContext){
    context=new AudioContext();
    bus=context.createGain();
    const limiter=context.createDynamicsCompressor();
    bus.connect(limiter).connect(context.destination);
  }
  if(context?.state==='suspended')context.resume().catch(()=>{});
  updateMusic();
}
function updateMusic(){
  if(playing&&enabled.music&&!document.hidden){
    if(music.paused)music.play().catch(()=>{});
  }else music.pause();
}
export function inWorld(active){
  if(playing===active)return;
  playing=active;
  updateMusic();
}
export async function cue(name,audible=()=>true){
  if(!context||!enabled.effects||document.hidden||!Object.hasOwn(levels,name)||!audible())return;
  const now=performance.now();
  if(now-(last.get(name)??-Infinity)<(name==='splat'?125:95))return;
  last.set(name,now);
  if(!buffers.has(name)){
    buffers.set(name,fetch('./audio/'+name+'.mp3').then(response=>{
      if(!response.ok)throw new Error('Sound unavailable');
      return response.arrayBuffer();
    }).then(bytes=>context.decodeAudioData(bytes)).catch(()=>{
      buffers.delete(name);
      return null;
    }));
  }
  const buffer=await buffers.get(name);
  if(!buffer||!enabled.effects||document.hidden||!audible()||performance.now()-now>700)return;
  const source=context.createBufferSource(),gain=context.createGain();
  source.buffer=buffer;
  gain.gain.value=levels[name];
  source.playbackRate.value=.94+Math.random()*.12;
  source.connect(gain).connect(bus);
  source.start();
}
for(const name of Object.keys(enabled)){
  const button=document.getElementById(name);
  function refresh(){
    button.setAttribute('aria-pressed',enabled[name]);
    button.textContent=(name==='music'?'Music':'Sound')+(enabled[name]?' on':' off');
    if(bus)bus.gain.value=enabled.effects?1:0;
    updateMusic();
  }
  button.onclick=()=>{
    enabled[name]=!enabled[name];
    localStorage.setItem('keep-'+name,enabled[name]?'on':'off');
    refresh();
  };
  refresh();
}
document.addEventListener('visibilitychange',updateMusic);
document.addEventListener('pointerdown',unlock,true);
document.addEventListener('keydown',unlock,true);
document.addEventListener('click',e=>{if(e.target.closest('button'))cue('click');},true);
