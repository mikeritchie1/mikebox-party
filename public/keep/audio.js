// Combat cues arrive with the frame that produced them, including same-tick kills.
const levels={
  bolt:.62,'bolt-hit':.28,cannon:.31,'cannon-hit':.32,
  frost:.79,'frost-hit':.21,sell:.65,death:.3,build:.3,click:.18,select:.16,
  yes:.52,command:.52,double:.52,ready:.52
};
const music=new Audio('./audio/valley.mp3');
music.loop=true;
music.volume=.64;
const buffers=new Map(),last=new Map();
let context,bus,voice,playing=false;
const enabled={music:localStorage.getItem('keep-music')!=='off',effects:localStorage.getItem('keep-effects')!=='off'};

function unlock(){
  if(!context&&window.AudioContext){
    context=new AudioContext();
    bus=context.createGain();
    const limiter=context.createDynamicsCompressor();
    bus.connect(limiter).connect(context.destination);
    for(const name of Object.keys(levels)){
      buffers.set(name,fetch('./audio/'+name+'.mp3').then(r=>r.arrayBuffer())
        .then(bytes=>context.decodeAudioData(bytes)).catch(()=>null));
    }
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
export async function cue(name,spoken=false){
  if(!context||!enabled.effects||document.hidden||!buffers.has(name))return;
  const now=performance.now();
  if(now-(last.get(name)??-Infinity)<(name==='death'?270:95))return;
  last.set(name,now);
  const buffer=await buffers.get(name);
  if(!buffer||!enabled.effects||performance.now()-now>700)return;
  const source=context.createBufferSource(),gain=context.createGain();
  source.buffer=buffer;
  gain.gain.value=levels[name];
  if(spoken){
    voice?.stop();
    voice=source;
  }else source.playbackRate.value=.94+Math.random()*.12;
  source.connect(gain).connect(bus);
  source.start();
}
const replies=['yes','command','double','ready'];
let reply=0;
export function acknowledge(){
  cue(replies[reply++%replies.length],true);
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
