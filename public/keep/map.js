import * as T from './three/three.module.js';
import {withinFoundation,buildTicks,constructionTicks,towerOperational,footprint,buildableTile,isTower,covers,center,width,height,cx,cy,gates,plans,terrain,elevation,range,key,auraTypes,activeAuras,towerAuras,fireRate,towerLimit,usedTowerSlots} from './rules.js';
import {foundation,scaffolding,constructionClouds,smoke,castle,building,drawBow,character,walk,group,gem,box,drum,fadedMaterial,glaiveBlade} from './models.js';
import {landscape} from './land.js';
import {phone,resolutionCap} from './mobile.js';
import {batchEnemies} from './enemy-batches.js';
import {upgradeProgress,auraRange,beamMultiplier,corrosionRadius,flameHalfAngle,
  hasBuilding,ownsBuilding,buildingOwner,playerColor,cssPlayerColor,frostSlow} from './rules.js';

const canvas=document.querySelector('#map');
const hud=document.querySelector('#overlay').getContext('2d');
const mini=document.querySelector('#mini').getContext('2d');
const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,160);
const sun=new T.DirectionalLight(0xffe2b7,2.68);
const sky=new T.HemisphereLight(0xd4e2ff,0xdeb897,1.51);
const portraitPhone=matchMedia('(orientation:portrait) and (max-width:1100px)');
export const rotatedLayout=()=>portraitPhone.matches&&document.body.classList.contains('phone-device');
// Show the wider approaches on desktop while keeping touch targets large on phones.
const initialView=()=>({x:cx,y:cy,zoom:(rotatedLayout()?innerHeight:innerWidth)>=900 ? .57 : 1});
const view=initialView();
const angle=Math.PI*.303,sin=Math.sin(angle),cos=Math.cos(angle);
const miniBuilderPortrait=new Image();
miniBuilderPortrait.src='portraits/builder.webp';
const objects=new Map();
const structureId=b=>b.type+':'+key(b.x,b.y)+':'+(b.aura??'')+':'+b.level;
const raycaster=new T.Raycaster();
const enemyBatches=phone?batchEnemies(scene,raycaster):null;
let keep,obscured=new Set();
function fade(model,active){
  model.traverse(part=>{
    if(!part.material)return;
    if(!active){
      part.material=part.userData.originalMaterial;
      part.castShadow=part.userData.originalCastShadow;
      delete part.userData.originalMaterial;
      delete part.userData.originalCastShadow;
      return;
    }
    const material=part.material;
    part.userData.originalMaterial=material;
    part.userData.originalCastShadow=part.castShadow;
    part.castShadow=false;
    part.material=fadedMaterial(material);
  });
}
const glowMaterials=new Map();
function glow(parent,color,size,y){
  if(!glowMaterials.has(color)){
    const surface=document.createElement('canvas');
    surface.width=surface.height=64;
    const brush=surface.getContext('2d');
    const gradient=brush.createRadialGradient(32,32,0,32,32,32);
    gradient.addColorStop(0,'#fff');
    gradient.addColorStop(.3,'#ffffff70');
    gradient.addColorStop(1,'#ffffff00');
    brush.fillStyle=gradient;
    brush.fillRect(0,0,64,64);
    glowMaterials.set(color,new T.SpriteMaterial({color,map:new T.CanvasTexture(surface),
      depthWrite:false,blending:T.AdditiveBlending}));
  }
  const halo=new T.Sprite(glowMaterials.get(color));
  halo.position.y=y;
  halo.scale.setScalar(size);
  halo.raycast=()=>{};
  parent.add(halo);
  return halo;
}
const shadowPlane=new T.PlaneGeometry(1,1);
let contact;
function groundShadow(parent,size){
  if(!contact){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=96;
    const ctx=canvas.getContext('2d');
    const falloff=ctx.createRadialGradient(48,48,0,48,48,48);
    falloff.addColorStop(0,'#261329b0');
    falloff.addColorStop(.55,'#31182b70');
    falloff.addColorStop(1,'#321b3000');
    ctx.fillStyle=falloff;
    ctx.fillRect(0,0,96,96);
    contact=new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false});
  }
  const shadow=new T.Mesh(shadowPlane,contact);
  shadow.rotation.x=-Math.PI/2;
  shadow.scale.setScalar(size);
  shadow.position.y=.037;
  shadow.raycast=()=>{};
  parent.add(shadow);
  return parent;
}
const smokeShape=new T.IcosahedronGeometry(1,phone?1:2);
const effects=[];
const floatingText=[];
const impacts=[];
let orderTarget;
let moveTarget;
const impactColors={'bolt-hit':0xffd091,'cannon-hit':0xff7e3a,'frost-hit':0x8ffaff,'glaive-hit':0xffca64,'sniper-hit':0xffecab,
  'poison-hit':0x99f04b};
const strikeLines=new T.BufferGeometry().setFromPoints(Array.from({length:16},(_,i)=>{
  const a=Math.floor(i/2)*Math.PI/4,r=i%2?.6:.22;
  return new T.Vector3(Math.cos(a)*r,.22*Math.sin(a*2)*r,Math.sin(a)*r);
}));
const strikeMaterials=new Map();
const impactRing=new T.RingGeometry(.87,1,48);
const frostRippleMaterial=new T.MeshBasicMaterial({
  color:0x89efff,transparent:true,opacity:.72,depthWrite:false,blending:T.AdditiveBlending
});
const impactPools=new Map();
function removeImpact(impact){
  const {root,fire,smoke,pool}=impact;
  if(pool.length<8){
    scene.remove(root);
    pool.push(impact);
    return;
  }
  release(root);
  if(fire)fire.material.dispose();
  if(smoke)smoke.material.dispose();
}
function createImpact(color,blast,slow,pool){
  if(!strikeMaterials.has(color))strikeMaterials.set(color,new T.LineBasicMaterial({
    color,transparent:true,opacity:.8,depthWrite:false,blending:T.AdditiveBlending
  }));
  const root=group();
  const spark=new T.LineSegments(strikeLines,strikeMaterials.get(color));
  root.add(spark);
  const flash=glow(root,color,.8,0);
  let ripple,fire,smoke;
  if(blast){
    fire=particles(effectMaterial(0xff7321,.84),phone?9:14);
    smoke=particles(effectMaterial(0x554238,.58),phone?7:13);
    smoke.material.blending=T.NormalBlending;
    root.add(smoke,fire);
  }else if(slow){
    ripple=new T.Mesh(impactRing,frostRippleMaterial);
    ripple.rotation.x=-Math.PI/2;
    root.add(ripple);
  }
  return {root,spark,flash,ripple,fire,smoke,pool};
}
export function playImpact(sound){
  if(document.hidden||!Object.hasOwn(impactColors,sound.name))return;
  const {x,y,blastRadius,slowRadius}=sound;
  const radius=blastRadius??slowRadius;
  const ground=blastRadius?elevation(x,y):0;
  const height=ground+(sound.flying?flightHeight:0)+.48;
  if(!inView(x,y,height,radius??.8))return;
  const start=performance.now();
  const key=sound.name+(blastRadius?'-blast':slowRadius?'-slow':'');
  if(!impactPools.has(key))impactPools.set(key,[]);
  const pool=impactPools.get(key);
  if(phone&&impacts.some(hit=>hit.pool===pool&&start-hit.start<90&&
    Math.abs(hit.root.position.y-height)<.5&&(hit.root.position.x-x)**2+(hit.root.position.z-y)**2<.36))return;
  if(impacts.length>=(phone?24:64))removeImpact(impacts.shift());
  const impact=pool.pop()??createImpact(impactColors[sound.name],blastRadius,slowRadius,pool);
  impact.root.position.set(x,height,y);
  impact.spark.rotation.set(.68,Math.random()*Math.PI,0);
  if(impact.ripple)impact.ripple.position.y=(sound.flying?-flightHeight:0)-.45;
  impact.radius=radius;
  impact.start=start;
  scene.add(impact.root);
  impacts.push(impact);
}
function animateImpacts(now){
  for(let i=impacts.length-1;i>=0;i--){
    const impact=impacts[i];
    const {spark,flash,ripple,radius,fire,smoke,start}=impact,elapsed=now-start;
    const duration=fire?560:ripple?420:210;
    if(elapsed>=duration||!effectInView(impact.root,radius??.8)){
      removeImpact(impact);
      impacts.splice(i,1);
      continue;
    }
    const t=Math.min(1,elapsed/210);
    spark.visible=t<1;
    flash.visible=t<1;
    spark.scale.setScalar((fire?radius*1.4:1)*(.4+t*1.25)*(1-t));
    flash.scale.setScalar((fire?radius*1.9:.85)*(1-t)**2);
    if(fire)animateBlast(fire,smoke,radius,elapsed/duration);
    if(ripple){
      const expansion=elapsed/duration;
      ripple.scale.setScalar(radius*(1-(1-expansion)**2));
    }
  }
}
const blastPose=new T.Object3D();
function animateBlast(fire,smoke,radius,phase){
  const spread=1-(1-phase)**3;
  fire.material.opacity=.84*Math.max(0,1-phase*1.8);
  smoke.material.opacity=.58*Math.sin(Math.PI*phase)**.8;
  for(const cloud of [fire,smoke]){
    cloud.visible=cloud.material.opacity>.001;
    if(!cloud.visible)continue;
    const burning=cloud===fire;
    for(let i=0;i<cloud.count;i++){
      const angle=i*2.4+(burning?0:.55);
      const reach=radius*(.22+.47*(i*7%13)/12)*spread;
      const size=radius*(.11+.13*(i%4)/3)*(burning?.38+spread:.35+phase);
      const rise=radius*spread*(.13+.17*(i%5)/4);
      blastPose.position.set(Math.cos(angle)*reach,rise-.32,Math.sin(angle)*reach);
      blastPose.scale.set(size,size*1.25,size);
      blastPose.updateMatrix();
      cloud.setMatrixAt(i,blastPose.matrix);
    }
    cloud.instanceMatrix.needsUpdate=true;
  }
}
const bloodBursts=[];
const dropShape=new T.IcosahedronGeometry(1,0);
const dropMaterial=new T.MeshStandardMaterial({color:0x991b26,roughness:.52});
const splashPlane=new T.PlaneGeometry(1,1);
const dropPose=new T.Object3D();
let splashTexture;
const flightHeight=2.35;
function bloodTexture(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const brush=canvas.getContext('2d');
  brush.fillStyle='#771222';
  brush.beginPath();
  for(let i=0;i<=36;i++){
    const a=i*Math.PI/18,r=26+6*Math.sin(i*2.17)+4*Math.cos(i*1.14);
    brush.lineTo(64+Math.cos(a)*r,64+Math.sin(a)*r);
  }
  brush.fill();
  for(let i=0;i<25;i++){
    const a=i*2.4,r=25+(i*13)%32;
    brush.beginPath();
    brush.ellipse(64+r*Math.cos(a),64+r*Math.sin(a),1.5+(i*11)%6,1+(i*7)%3,a,0,2*Math.PI);
    brush.fill();
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return map;
}
const bloodPool=[];
function createBlood(){
  splashTexture??=bloodTexture();
  const root=group();
  const stain=new T.Mesh(splashPlane,new T.MeshBasicMaterial({map:splashTexture,
    transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
  stain.position.y=.015;
  root.add(stain);
  const drops=particles(dropMaterial,phone?9:18,dropShape);
  root.add(drops);
  return {root,stain,drops,jets:Array.from({length:drops.count},()=>({}))};
}
function addBlood({x,y,flying,boss}){
  const start=performance.now();
  if(phone&&!boss&&bloodBursts.some(burst=>start-burst.start<180&&
    (burst.root.position.x-x)**2+(burst.root.position.z-y)**2<.49))return;
  if(bloodBursts.length>=(phone?32:96))removeBlood(bloodBursts.shift());
  const burst=bloodPool.pop()??createBlood();
  const {root,stain,jets}=burst;
  const size=boss?1.35:1;
  root.position.set(x,elevation(x,y),y);
  stain.rotation.set(-Math.PI/2,0,Math.random()*Math.PI*2);
  stain.scale.setScalar(1.6*size);
  for(let i=0;i<jets.length;i++){
    const a=i*2.4,spread=(.55+Math.random()*1.25)*size;
    jets[i].x=Math.cos(a)*spread;
    jets[i].y=Math.sin(a)*spread;
    jets[i].up=.9+Math.random()*2;
    jets[i].r=(.035+Math.random()*.065)*size;
  }
  burst.start=start;
  burst.height=(flying?flightHeight:0)+.45;
  scene.add(root);
  bloodBursts.push(burst);
}
function removeBlood(burst){
  const {root,stain,drops}=burst;
  scene.remove(root);
  if(bloodPool.length<16){
    bloodPool.push(burst);
    return;
  }
  stain.material.dispose();
  drops.dispose();
}
function animateBlood(now){
  for(let i=bloodBursts.length-1;i>=0;i--){
    const burst=bloodBursts[i];
    const {stain,drops,jets,height}=burst;
    const elapsed=(now-burst.start)/1000;
    if(elapsed>=5||!effectInView(burst.root,elapsed<1.1?height+1.5:1)){
      removeBlood(burst);
      bloodBursts.splice(i,1);
      continue;
    }
    const land=height>1?.65:.27;
    stain.visible=elapsed>land;
    stain.material.opacity=.82*T.MathUtils.smoothstep(elapsed,land,land+.28)*
      (1-T.MathUtils.smoothstep(elapsed,2.7,5));
    drops.visible=elapsed<1.1;
    if(!drops.visible)continue;
    jets.forEach((jet,j)=>{
      const y=height+jet.up*elapsed-6.8*elapsed**2;
      dropPose.position.set(jet.x*elapsed,y,jet.y*elapsed);
      dropPose.scale.setScalar(y>0?jet.r*(1-.45*elapsed):0);
      dropPose.updateMatrix();
      drops.setMatrixAt(j,dropPose.matrix);
    });
    drops.instanceMatrix.needsUpdate=true;
  }
}
export function playBattleEffect(event){
  if(document.hidden)return;
  if(event.x!=null&&!inView(event.x,event.y,event.flying?flightHeight:1,3))return;
  if(event.type==='treeFall')return updateLand?.fall(event.x,event.y);
  if(event.type==='delivery')return addFloatingText(event);
  if(event.type==='damage'||event.type==='sale')return addFloatingText(event);
  if(event.type==='death'){
    addFloatingText(event);
    return addBlood(event);
  }
  if(event.type!=='collapse'&&event.type!=='lifeLost'&&event.type!=='escape'&&event.type!=='blink')return;
  const collapse=event.type==='collapse';
  const root=group(scene,event.x,event.flying?flightHeight:elevation(event.x,event.y),event.y);
  if(collapse)root.position.y=Math.max(...footprint({x:event.x-.5,y:event.y-.5}).map(p=>elevation(p.x,p.y)));
  const cloud=new T.MeshStandardMaterial({color:collapse?0x956d55:0xbfb0ff,transparent:true,depthWrite:false});
  const flash=glow(root,event.type==='blink'?0x29fff0:collapse?0xff7519:0x9698ff,1,collapse?1.25:.8);
  const puffs=Array.from({length:collapse?12:6},(_,i)=>{
    const mesh=new T.Mesh(smokeShape,cloud);
    root.add(mesh);
    return mesh;
  });
  const sparks=new T.BufferGeometry();
  const points=[];
  for(let i=0;i<7;i++){
    const angle=i*2.4;
    let last=new T.Vector3(0,.8,0);
    for(let j=1;j<=4;j++){
      const r=j*.23;
      const next=new T.Vector3(Math.cos(angle+j%2*.35)*r,.8+Math.sin(i+j)*j*.26,Math.sin(angle+j%2*.35)*r);
      points.push(last,next);
      last=next;
    }
  }
  sparks.setFromPoints(points);
  const light=new T.LineBasicMaterial({color:collapse?0xffb850:0xe0d6ff,transparent:true,depthWrite:false});
  const bolts=new T.LineSegments(sparks,light);
  root.add(bolts);
  effects.push({root,flash,puffs,cloud,bolts,start:performance.now(),collapse});
  if(effects.length>36)disposeEffect(effects.shift());
}
function disposeEffect(effect){
  scene.remove(effect.root);
  effect.cloud.dispose();
  effect.bolts.geometry.dispose();
  effect.bolts.material.dispose();
}
export function clearBattleEffects(){
  updateLand?.clearFalling();
  for(const effect of effects)disposeEffect(effect);
  effects.length=0;
  for(const burst of bloodBursts)removeBlood(burst);
  bloodBursts.length=0;
  for(const impact of impacts)removeImpact(impact);
  impacts.length=0;
  floatingText.length=0;
  orderTarget=null;
  moveTarget=null;
}
export function flashOrderTarget({x,y},size){
  orderTarget={x,y,size,start:performance.now()};
}
export function showMoveTarget({x,y}){
  moveTarget={x,y,start:performance.now()};
}
function animateEffects(now){
  for(let i=effects.length-1;i>=0;i--){
    const effect=effects[i];
    const {collapse,root,cloud,bolts,puffs,flash}=effect;
    const t=(now-effect.start)/(collapse?1050:630);
    if(t>=1||!effectInView(root,3)){
      disposeEffect(effect);
      effects.splice(i,1);
      continue;
    }
    flash.scale.setScalar((collapse?5:2.8)*Math.max(.001,1-t*4));
    bolts.material.opacity=Math.max(0,1-t*3.4);
    bolts.scale.setScalar(.65+t*(collapse?2.5:1));
    cloud.opacity=(1-t)**1.4*(collapse ? .96 : .71);
    puffs.forEach((mesh,j)=>{
      const a=j*2.4,r=(collapse?1.2:.52)*(.6+t);
      mesh.position.set(r*Math.cos(a),.2+(collapse?1.3:.6)*(j%3+t*2),r*Math.sin(a));
      mesh.scale.setScalar((collapse ? .59 : .25)*(.92+1.46*t));
    });
    root.visible=true;
  }
}
function release(model){
  scene.remove(model);
  model.traverse(part=>{
    enemyBatches?.remove(part);
    if(part.isInstancedMesh)part.dispose();
  });
}
const overview=document.createElement('canvas');
let scale=50,renderer,updateLand,lastGame,auras=[];
let screenWidth=0,screenHeight=0,animationTime=0,lastFrame=0;

export function resetView(){
  Object.assign(view,initialView());
}
export function zoom(factor,anchor){
  const next=T.MathUtils.clamp(view.zoom*factor,.36,2.65);
  if(anchor){
    const shift=(1-view.zoom/next)/(baseScale()*view.zoom);
    view.x+=(anchor.x-screenWidth/2)*shift;
    view.y+=(anchor.y-screenHeight/2)*shift/sin;
  }
  view.zoom=next;
}
const baseScale=()=>Math.max(screenWidth/21,screenHeight/11,30);
export function pan(dx,dy){
  const current=baseScale()*view.zoom;
  view.x-=dx/current;
  view.y-=dy/(current*sin);
}
export function jump(event){
  const {x,y}=localPoint(mini.canvas,event);
  view.x=x/mini.canvas.clientWidth*width;
  view.y=y/mini.canvas.clientHeight*height;
}
function localPoint(element,event){
  const rect=element.getBoundingClientRect();
  if(rotatedLayout())return {x:event.clientY-rect.top-element.clientLeft,y:rect.right-event.clientX-element.clientTop};
  return {x:event.clientX-rect.left-element.clientLeft,y:event.clientY-rect.top-element.clientTop};
}
export function mapPoint(event){
  return localPoint(canvas,event);
}
export function cell(event,snap=true){
  const point=mapPoint(event);
  const exactX=view.x+(point.x-screenWidth/2)/scale;
  const x=Math.round(exactX);
  const flat=view.y+(point.y-screenHeight/2)/(scale*sin);
  const raised=Math.round(flat+.43*cos/sin);
  const exactY=flat+elevation(x,raised)*cos/sin;
  return snap?{x,y:Math.round(exactY)}:{
    x:T.MathUtils.clamp(exactX,0,width-1),y:T.MathUtils.clamp(exactY,0,height-1)
  };
}
export function pickPreview(event,type){
  const preview=objects.get('preview'+type);
  if(!preview?.visible)return false;
  pointRay(event);
  return raycaster.intersectObject(preview).length>0;
}
function pointRay(event){
  const {x,y}=mapPoint(event);
  raycaster.setFromCamera({
    x:2*x/screenWidth-1,
    y:1-2*y/screenHeight
  },camera);
}
export function pickTarget(event,game){
  if(!screenWidth||!screenHeight)return;
  pointRay(event);
  const models=new Map([[keep,{castle:true}]]);
  for(const b of game.buildings){
    models.set(objects.get(structureId(b)),{structure:b});
    if(!b.ready)models.set(objects.get('site'+key(b.x,b.y)),{structure:b});
  }
  for(const enemy of game.enemies)models.set(objects.get(enemy.kind+enemy.id),{enemy:enemy.id});
  for(const builder of game.builders)models.set(objects.get('builder'+builder.id),{builder:builder.id});
  for(const worker of game.workers??[])models.set(objects.get('worker'+worker.id),{worker:worker.id});
  const hits=raycaster.intersectObjects([...models.keys()].filter(model=>model?.visible));
  let fadedTarget;
  for(const hit of hits){
    let node=hit.object;
    while(node?.visible&&node.parent!==scene)node=node.parent;
    if(!node?.visible)continue;
    if(!obscured.has(node))return models.get(node);
    fadedTarget??=models.get(node);
  }
  const point=mapPoint(event);
  let closest=fadedTarget;
  let best=(event.pointerType==='touch'?22:13)**2;
  for(const enemy of game.enemies){
    const model=objects.get(enemy.kind+enemy.id);
    if(!model?.visible)continue;
    const {x,y:lift,z}=model.position;
    const top=sy(z,lift+(model.userData.labelHeight??1.46)*model.scale.y);
    const bottom=sy(z,lift);
    const dx=point.x-sx(x);
    const dy=point.y-T.MathUtils.clamp(point.y,top,bottom);
    const distance=dx*dx+dy*dy;
    if(distance>=best)continue;
    best=distance;
    closest={enemy:enemy.id};
  }
  return closest;
}
export function pickResource(event){
  if(!updateLand)return;
  pointRay(event);
  return updateLand.resourceTarget(raycaster.ray,cell(event));
}
function lighting(){
  scene.add(sun,sky,sun.target);
  const rim=new T.DirectionalLight(0xffdfb2,1.04);
  rim.position.set(4,3,-7);
  scene.add(rim);
  sun.castShadow=true;
  const resolution=phone?1024:2048;
  sun.shadow.mapSize.set(resolution,resolution);
  sun.shadow.normalBias=.026;
  sun.shadow.bias=-.00025;
  sun.position.set(-8,16,8);
}
export function loadArt(){
  renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
  lighting();
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.autoUpdate=!phone;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  scene.background=new T.Color(0x385c53);
  updateLand=landscape(scene);
  keep=groundShadow(castle(),6.3);
  for(const x of [-.57,.57])glow(keep,0xff9629,.92,.9).position.set(x,.9,1.65);
  keep.position.set(cx,0,cy);
  scene.add(keep);
  mini.canvas.width=overview.width=width;
  mini.canvas.height=overview.height=height;
  const map=overview.getContext('2d');
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    map.fillStyle={grass:'#385936',road:'#d3ac6a',stone:'#b3ada2',keep:'#fff',gate:'#f24'}[terrain(x,y)];
    map.fillRect(x,y,1,1);
  }
}

let lastShadowUpdate=-Infinity;
function positionCamera(){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const ratio=Math.min(devicePixelRatio,resolutionCap());
  const resized=w!==screenWidth||h!==screenHeight;
  if(resized||renderer.getPixelRatio()!==ratio)renderer.setDrawingBufferSize(w,h,ratio);
  if(resized){
    screenWidth=w;
    screenHeight=h;
    hud.canvas.width=w;
    hud.canvas.height=h;
  }
  scale=baseScale()*view.zoom;
  const halfX=w/(scale*2),halfY=h/(scale*2);
  view.x=T.MathUtils.clamp(view.x,halfX-1,width-halfX);
  view.y=T.MathUtils.clamp(view.y,halfY/sin-1,height-halfY/sin);
  if(!resized&&halfX===camera.right&&sun.target.position.x===view.x&&sun.target.position.z===view.y)return false;
  updateLand.setView(view.x,view.y,halfX,halfY/sin);
  keep.visible=Math.abs(view.x-cx)<=halfX+5&&Math.abs(view.y-cy)<=halfY/sin+8;
  Object.assign(camera,{left:-halfX,right:halfX,top:halfY,bottom:-halfY});
  camera.position.set(view.x,60*sin,view.y+60*cos);
  camera.lookAt(view.x,0,view.y);
  camera.updateProjectionMatrix();
  sun.position.set(view.x-12,24,view.y+9);
  sun.target.position.set(view.x,0,view.y);
  const extent=Math.max(halfX,halfY/sin)+5;
  Object.assign(sun.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent});
  sun.shadow.camera.updateProjectionMatrix();
  return true;
}
const sx=x=>screenWidth/2+(x-view.x)*scale;
const sy=(y,h=0)=>screenHeight/2+((y-view.y)*sin-h*cos)*scale;
function inView(x,y,height,margin){
  return Math.abs(x-view.x)<=camera.right+margin&&Math.abs((y-view.y)*sin-height*cos)<=camera.top+margin;
}
function effectInView(root,margin){
  const {x,y,z}=root.position;
  return inView(x,z,y,margin);
}
export function soundInView({x,y,flying,lift=.45}){
  const px=sx(x),py=sy(y,(flying?flightHeight:elevation(x,y))+lift);
  return px>=0&&px<screenWidth&&py>=0&&py<screenHeight;
}
function circle(x,y,h,r,color){
  hud.beginPath();
  hud.ellipse(sx(x),sy(y,h),r*scale,r*scale*sin,0,0,Math.PI*2);
  hud.strokeStyle=color;
  hud.lineWidth=2;
  hud.stroke();
}
function label(text,x,y,h,color){
  hud.font='bold 12px system-ui';
  hud.textAlign='center';
  hud.strokeStyle='#162532';
  hud.lineWidth=3;
  hud.strokeText(text,sx(x),sy(y,h));
  hud.fillStyle=color;
  hud.fillText(text,sx(x),sy(y,h));
}
function upgradeBar(project,tick,x,y,h){
  const left=sx(x)-24,top=sy(y,h);
  hud.fillStyle='#182333';
  hud.fillRect(left,top,48,7);
  hud.fillStyle='#ffcc6e';
  hud.fillRect(left+1,top+1,46*upgradeProgress(project,tick),5);
}
const towerScale=1.62;
const baseHeight=site=>Math.max(...footprint(site).map(p=>elevation(p.x,p.y)));
const popupHeight={bolt:2.48,cannon:2.93,frost:3.82,glaive:3.39,sniper:4.21,roots:3.72,poison:3.15,
  aura:3.96,corrosion:3.19,flame:3.12,beam:2.85};
function addFloatingText(event){
  const {x,y}=event;
  const damage=event.type==='damage';
  const text=damage?String(event.amount):event.type==='delivery'?'+'+event.amount+' '+event.kind:'+'+event.gold;
  const h=damage?
    baseHeight({x:x-.5,y:y-.5})+(popupHeight[event.tower]??2.6):
    (event.flying?flightHeight:elevation(x,y))+.92;
  const px=sx(x),py=sy(y,h);
  if(screenWidth&&(px<-36||px>screenWidth+36||py<-24||py>screenHeight+42))return;
  const start=performance.now();
  if(event.tower==='flame'||event.tower==='beam'){
    const current=floatingText.find(item=>item.x===x&&item.y===y&&item.tower===event.tower&&start-item.start<300);
    if(current){
      current.text=String(Number(current.text)+event.amount);
      return;
    }
  }
  const nearby=floatingText.filter(item=>item.x===x&&item.y===y&&start-item.start<260).length;
  const lane=nearby%6;
  const offset=lane%3===0?0:lane%3===1?-15:15;
  const lift=Math.floor(lane/3)*13;
  const color=damage?(event.critical?'#ff575b':'#fff'):event.kind==='wood'?'#9bf177':'#ffd369';
  floatingText.push({x,y,h,text,color,start,offset,lift,critical:event.critical,tower:event.tower});
  if(floatingText.length>128)floatingText.shift();
}
function drawFloatingText(now){
  for(let i=floatingText.length-1;i>=0;i--){
    if(now-floatingText[i].start>=900)floatingText.splice(i,1);
  }
  if(!floatingText.length)return;
  hud.save();
  hud.textAlign='center';
  hud.lineJoin='round';
  hud.strokeStyle='#191323';
  hud.lineWidth=3;
  for(const {x,y,h,text,color,start,offset,lift,critical} of floatingText){
    const t=Math.max(0,(now-start)/900);
    const px=sx(x)+offset,py=sy(y,h)-lift-36*(1-(1-t)**2);
    if(px<-48||px>screenWidth+48||py<-24||py>screenHeight+24)continue;
    hud.globalAlpha=Math.min(1,(1-t)*2.8);
    hud.font=critical?'bold 17px system-ui':'bold 14px system-ui';
    hud.strokeText(text,px,py);
    hud.fillStyle=color;
    hud.fillText(text,px,py);
  }
  hud.restore();
}
function positionStructure(model,site){
  const {x,y}=center(site);
  const base=baseHeight(site);
  model.position.set(x,base+.077,y);
  model.scale.setScalar(towerScale);
  return base;
}
let placementGame;
const occupiedPlots=new Set(),enemyPlots=new Set();
function indexPlacement(game){
  if(placementGame===game)return;
  placementGame=game;
  occupiedPlots.clear();
  enemyPlots.clear();
  for(const building of game.buildings){
    for(const {x,y} of footprint(building))occupiedPlots.add(key(x,y));
  }
  for(const enemy of game.enemies){
    const x=Math.round(enemy.x),y=Math.round(enemy.y);
    for(let py=Math.max(0,y-1);py<=Math.min(height-1,y+1);py++){
      for(let px=Math.max(0,x-1);px<=Math.min(width-1,x+1);px++){
        if(withinFoundation({x:px,y:py},enemy,undefined,1))enemyPlots.add(key(px,py));
      }
    }
  }
}
function blockedPlot(x,y,tower){
  const id=key(x,y);
  return occupiedPlots.has(id)||tower&&enemyPlots.has(id);
}
const placementColors=[
  {fill:'#73ff702e',edge:'#8af5807a'},
  {fill:'#ff424447',edge:'#ff666c90'},
  {fill:'#ffb84932',edge:'#ffcf7888'}
];
function drawPlacementGrid(game,type,focus){
  indexPlacement(game);
  const radiusX=Math.ceil(camera.right)+1,radiusY=Math.ceil(camera.top/sin)+2;
  const paths=placementColors.map(()=>new Path2D());
  for(let y=Math.max(0,Math.floor(view.y)-radiusY);y<=Math.min(height-1,Math.floor(view.y)+radiusY);y++){
    for(let x=Math.max(0,Math.floor(view.x)-radiusX);x<=Math.min(width-1,Math.floor(view.x)+radiusX);x++){
      if(focus&&covers(focus,x,y))continue;
      const ground=terrain(x,y);
      const state=occupiedPlots.has(key(x,y))?1:buildableTile(type,x,y,game)?0:ground!=='grass'?2:1;
      paths[state].rect(sx(x-.5),sy(y-.5,elevation(x,y)),scale,scale*sin);
    }
  }
  hud.lineWidth=1;
  for(const [index,{fill,edge}] of placementColors.entries()){
    hud.fillStyle=fill;
    hud.fill(paths[index]);
    hud.strokeStyle=edge;
    hud.stroke(paths[index]);
  }
}
function plotOutline(site,color,size=2){
  const lift=size===1?elevation(site.x,site.y):baseHeight(site);
  const left=sx(site.x-.5),top=sy(site.y-.5,lift);
  hud.lineWidth=2;
  hud.strokeStyle=color;
  hud.strokeRect(left,top,size*scale,size*scale*sin);
}
function placementOutline(site,cells){
  for(const free of [true,false]){
    hud.beginPath();
    for(const tile of cells){
      if(tile.free!==free)continue;
      hud.rect(tile.left,tile.top,tile.right-tile.left,tile.bottom-tile.top);
    }
    hud.fillStyle=free?'#a9ff5533':'#ff403d44';
    hud.fill();
  }
  for(const tile of cells){
    const {x,y,left,right,top,bottom,free}=tile;
    hud.beginPath();
    if(y===site.y){hud.moveTo(left,top);hud.lineTo(right,top);}
    if(y===site.y+1){hud.moveTo(left,bottom);hud.lineTo(right,bottom);}
    if(x===site.x){hud.moveTo(left,top);hud.lineTo(left,bottom);}
    if(x===site.x+1){hud.moveTo(right,top);hud.lineTo(right,bottom);}
    hud.lineWidth=2;
    hud.strokeStyle=free?'#b5ff62':'#ff5c54';
    hud.stroke();
  }
}
function drawOrderTarget(now){
  if(!orderTarget)return;
  const pulse=(now-orderTarget.start)/360;
  if(pulse>=3){
    orderTarget=null;
    return;
  }
  hud.save();
  hud.globalAlpha=Math.max(0,1-(pulse%1)/.75);
  plotOutline(orderTarget,'#b5ff62',orderTarget.size);
  hud.restore();
}
function drawMoveTarget(now){
  if(!moveTarget)return;
  const t=(now-moveTarget.start)/680;
  if(t>=1){
    moveTarget=null;
    return;
  }
  const {x,y}=moveTarget;
  const ground=builderHeight(x,y);
  const size=T.MathUtils.clamp(scale*.27,8,17);
  hud.save();
  hud.fillStyle='#a6ff6b';
  hud.strokeStyle='#203d19';
  hud.lineWidth=1.5;
  hud.lineJoin='round';
  hud.globalAlpha=Math.min(1,(1-t)*8);
  const spread=.82;
  for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]){
    const offset=spread*(1-t);
    const lift=.94*Math.sin(Math.PI*t);
    const vx=-dx*spread,vy=-dy*spread*sin-.94*Math.PI*Math.cos(Math.PI*t)*cos;
    hud.save();
    hud.translate(sx(x+dx*offset),sy(y+dy*offset,ground+lift));
    hud.rotate(Math.atan2(vy,vx));
    hud.beginPath();
    hud.moveTo(0,0);
    hud.lineTo(-size*.52,-size*.42);
    hud.lineTo(-size*.52,-size*.16);
    hud.lineTo(-size,-size*.16);
    hud.lineTo(-size,size*.16);
    hud.lineTo(-size*.52,size*.16);
    hud.lineTo(-size*.52,size*.42);
    hud.closePath();
    hud.fill();
    hud.stroke();
    hud.restore();
  }
  hud.restore();
}
function drawOverview(game,self){
  mini.drawImage(overview,0,0);
  const open=game.waves.some(stream=>stream.remaining>0);
  gates.forEach(([x,y])=>{
    mini.fillStyle=open?'#ff663b':'#18191b';
    mini.fillRect(x-2,y-2,5,5);
  });
  const builders=new Map(game.builders.map(builder=>[builder.id,builder]));
  for(const building of game.buildings){
    mini.fillStyle=ownsBuilding(building,self)?'#fff':
      cssPlayerColor(playerColor(builders.get(buildingOwner(building)),building.botSlot??buildingOwner(building)));
    mini.fillRect(building.x-.5,building.y-.5,2.4,2.4);
  }
  for(const builder of game.builders){
    if(builder.id===self)continue;
    mini.fillStyle=cssPlayerColor(playerColor(builder));
    mini.fillRect(builder.x-1,builder.y-1,2.4,2.4);
  }
  for(const [items,color] of [[game.enemies,'#ff312d'],[game.workers??[],'#90ed79']]){
    mini.fillStyle=color;
    for(const item of items)mini.fillRect(item.x-1,item.y-1,2.4,2.4);
  }
  mini.strokeStyle='#fff';
  mini.strokeRect(view.x+camera.left,view.y-camera.top/sin,camera.right*2,camera.top*2/sin);
  const builder=builders.get(self);
  if(builder){
    const {x,y}=builder;
    const radius=Math.max(6,6*width/(mini.canvas.clientWidth||80));
    mini.save();
    mini.beginPath();
    mini.arc(x,y,radius,0,Math.PI*2);
    mini.fillStyle='#253240';
    mini.fill();
    mini.stroke();
    if(miniBuilderPortrait.complete&&miniBuilderPortrait.naturalWidth){
      mini.clip();
      mini.drawImage(miniBuilderPortrait,x-radius,y-radius,radius*2,radius*2);
    }
    mini.restore();
  }
}
function projectile(type){
  const root=group();
  if(type==='bolt'){
    box(root,0xffdc7a,0,0,0,.59,.045,.045);
    for(const side of [-1,1])box(root,0xf43a24,-.21,0,side*.04,.19,.032,.066).rotation.y=side*.35;
    gem(root,0xffffff,.27,0,0,.12,.07,.07);
  }else if(type==='glaive'){
    root.userData.blade=glaiveBlade(root);
    root.userData.blade.scale.setScalar(.57);
    glow(root,0xffbf53,.62,.02);
  }else if(type==='sniper'){
    box(root,0xffd679,-.22,0,0,.82,.032,.032);
    gem(root,0xfffac9,.18,0,0,.163,.042,.042);
    glow(root,0xffbc5f,.51,0).position.x=.1;
  }else if(type==='poison'){
    box(root,0xb7ef49,0,0,0,.63,.045,.045);
    gem(root,0xdcff83,.26,0,0,.12,.078,.078);
    glow(root,0x83e630,.61,.02);
  }else{
    gem(root,type==='cannon'?0x302c36:0x53eeff,0,0,0,.14);
    gem(root,type==='cannon'?0xff7321:0x96ffff,-.18,0,0,.16,.07,.07);
    glow(root,type==='cannon'?0xff7620:0x52dfff,.83,0).position.x=-.2;
    for(let i=1;i<=4;i++){
      gem(root,type==='cannon'?0xff8124:0x38e5ff,-.18-i*.09,0,0,.067-i*.012);
    }
  }
  return root;
}
const auraShapes={
  damage:[new T.RingGeometry(1.02,1.17,48),new T.RingGeometry(1.06,1.12,48)],
  speed:[new T.RingGeometry(1.15,1.29,12,1,0,Math.PI*.39),new T.RingGeometry(1.19,1.25,12,1,0,Math.PI*.39)],
  precision:[new T.RingGeometry(1.27,1.46,4,1,0,Math.PI*.27),new T.RingGeometry(1.33,1.42,4,1,0,Math.PI*.27)]
};
const auraMaterials=Object.fromEntries(Object.entries(auraTypes).map(([name,{color}])=>[name,[
  new T.MeshBasicMaterial({color,transparent:true,opacity:.36,depthWrite:false,blending:T.AdditiveBlending}),
  new T.MeshBasicMaterial({color,transparent:true,opacity:.88,depthWrite:false,toneMapped:false})
]]));
function auraMarker(type){
  const marker=group();
  const count=type==='damage'?1:4;
  for(let i=0;i<count;i++){
    auraShapes[type].forEach((geometry,index)=>{
      const mesh=new T.Mesh(geometry,auraMaterials[type][index]);
      mesh.rotation.set(-Math.PI/2,0,i*Math.PI/2);
      mesh.renderOrder=index;
      mesh.raycast=()=>{};
      marker.add(mesh);
    });
  }
  return marker;
}
const effectMaterial=(color,opacity)=>new T.MeshBasicMaterial({
  color,transparent:true,opacity,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending
});
const flameMaterials=[effectMaterial(0xff3f11,.29),effectMaterial(0xff6917,.42),effectMaterial(0xffb640,.48)];
for(const material of flameMaterials)material.blending=T.NormalBlending;
const beamMaterials=[0x43d5ff,0x558dff,0xc66aff].map(color=>[effectMaterial(color,.49),effectMaterial(0xe1fcff,.85)]);
const poisonMaterial=effectMaterial(0x90e748,.35);
const particlePose=new T.Object3D();
const beamGeometry=new T.CylinderGeometry(1,1,1,8);
const corrosionBubbleShape=new T.SphereGeometry(1,8,6);
const corrosionBubbleMaterial=effectMaterial(0x79f263,.64);
function beamEffect(level){
  const root=group();
  for(const material of beamMaterials[level-1]){
    const beam=new T.Mesh(beamGeometry,material);
    beam.rotation.z=Math.PI/2;
    root.add(beam);
  }
  return root;
}
function flameEffect(){
  const root=group();
  for(const material of flameMaterials)root.add(particles(material,phone?8:11));
  return root;
}
function particles(material,count,geometry=smokeShape){
  const mesh=new T.InstancedMesh(geometry,material,count);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled=false;
  return mesh;
}
function drawTowerAttack(tower,head,game,fraction,time){
  if((tower.type!=='beam'&&tower.type!=='flame')||tower.targetId==null)return;
  const target=enemiesById.get(tower.targetId);
  if(!target)return;
  const from=head.localToWorld(new T.Vector3(head.userData.muzzleX,0,0));
  if(tower.type==='flame'){
    const reach=range(tower)-head.userData.muzzleX*towerScale;
    const fire=object('flame'+key(tower.x,tower.y),flameEffect);
    fire.position.copy(from);
    fire.rotation.y=head.rotation.y;
    fire.children.forEach((batch,color)=>{
      for(let particle=0;particle<batch.count;particle++){
        const i=3*particle+color;
        const travel=(time*2.8+i*.618034)%1;
        const spread=Math.tan(flameHalfAngle)*travel*reach;
        const jet=tower.level===2?(i%2?1:-1)*.227*towerScale*(1-travel):0;
        const z=jet+Math.sin(i*19.7+travel)*spread*.86;
        const size=(.06+spread*.24)*(.8+.26*Math.sin(i*7));
        particlePose.position.set(reach*travel,(target.flying?1.42:-.81)*travel+Math.cos(i*8.4)*size,z);
        particlePose.scale.set(size*2.6,size,size);
        particlePose.updateMatrix();
        batch.setMatrixAt(particle,particlePose.matrix);
      }
      batch.instanceMatrix.needsUpdate=true;
    });
  }else{
    const end=movingPosition(target,previousItems.enemies.get(target.id),fraction);
    const to=new T.Vector3(end.x,(target.flying?flightHeight:0)+(target.boss ? .85 : .55),end.y);
    const delta=to.clone().sub(from);
    const beam=object('beam'+structureId(tower),()=>beamEffect(tower.level));
    beam.position.copy(from).lerp(to,.5);
    beam.quaternion.setFromUnitVectors(beamAxis,delta.clone().normalize());
    const width=.028+.012*beamMultiplier(game.tick-tower.lockedAt);
    beam.scale.set(delta.length(),width,width);
    beam.children[1].scale.set(.38,1,.38);
  }
}
const beamAxis=new T.Vector3(1,0,0);
function rootsEffect(){
  const root=group();
  for(let i=0;i<7;i++){
    const stem=group(root);
    stem.rotation.y=i*2*Math.PI/7;
    stem.scale.y=i%2?.83:1;
    box(stem,0x925322,.51,.24,0,.20,.69,.18).rotation.z=-.49;
    box(stem,0xcf8a41,.39,.66,0,.16,.42,.15).rotation.z=.68;
    gem(stem,0xa8de51,.29,.82,0,.16,.16,.14);
    gem(stem,0x75ab36,.47,.61,.09,.19,.075,.16);
  }
  return root;
}
function object(id,create){
  if(!objects.has(id)){
    const model=create();
    scene.add(model);
    objects.set(id,model);
  }
  const model=objects.get(id);
  model.visible=true;
  return model;
}
function movingPosition(item,previous,fraction){
  if(!previous)return item;
  return {x:T.MathUtils.lerp(previous.x,item.x,fraction),y:T.MathUtils.lerp(previous.y,item.y,fraction)};
}
function builderHeight(x,y){
  const a=Math.floor(x),b=Math.floor(y);
  const north=T.MathUtils.lerp(elevation(a,b),elevation(a+1,b),x-a);
  const south=T.MathUtils.lerp(elevation(a,b+1),elevation(a+1,b+1),x-a);
  return T.MathUtils.lerp(north,south,y-b);
}
const towardCamera=new T.Vector3(0,sin,cos);
const bounds=new T.Box3();
const coverRay=new T.Raycaster(new T.Vector3(),towardCamera.clone().negate(),0,12);
function blocksBuilder(model,ray){
  if(!ray.intersectsBox(bounds))return false;
  coverRay.ray.origin.copy(ray.origin).addScaledVector(ray.direction,coverRay.far);
  return coverRay.intersectObject(model).some(({object})=>{
    if(object===model.userData.dust)return false;
    while(object!==model){
      if(!object.visible)return false;
      object=object.parent;
    }
    return true;
  });
}
function fadeBlockers(builders,structures){
  const next=new Set();
  for(const model of structures){
    const {x,z}=model.position;
    const nearby=builders.filter(ray=>Math.abs(ray.origin.x-x)<4&&Math.abs(ray.origin.z-z)<7);
    if(!nearby.length)continue;
    bounds.setFromObject(model);
    if(nearby.some(ray=>blocksBuilder(model,ray)))next.add(model);
  }
  for(const model of obscured)if(!next.has(model))fade(model,false);
  for(const model of next)if(!obscured.has(model))fade(model,true);
  obscured=next;
}
const enemiesById=new Map(),previousBuildings=new Map();
const previousItems={builders:new Map(),workers:new Map(),enemies:new Map(),shots:new Map()};
function indexUnits(game,previous){
  enemiesById.clear();
  for(const enemy of game.enemies)enemiesById.set(enemy.id,enemy);
  previousBuildings.clear();
  for(const b of previous?.buildings??[])previousBuildings.set(key(b.x,b.y),b);
  for(const [collection,index] of Object.entries(previousItems)){
    index.clear();
    for(const item of previous?.[collection]??[])index.set(item.id,item);
  }
}
export function draw(world,selection,pointer,previous,fraction){
  const {game,online,self}=world;
  const moved=positionCamera();
  const updated=lastGame!==game;
  if(updated){
    indexUnits(game,previous);
    updateLand.sync(game);
    auras=activeAuras(game.buildings);
    lastGame=game;
  }
  hud.clearRect(0,0,screenWidth,screenHeight);
  for(const model of objects.values())model.visible=false;
  const frameTime=performance.now();
  animateEffects(frameTime);
  animateBlood(frameTime);
  animateImpacts(frameTime);
  const now=frameTime/1000;
  animationTime+=Math.min(.1,now-lastFrame)*game.speed;
  lastFrame=now;
  const time=animationTime;
  // Only simulation ticks drive mechanical animations. Camera input and
  // same-tick socket updates must never replay an earlier part of a shot.
  const tick=T.MathUtils.lerp(previous?.tick??game.tick,game.tick,fraction);
  const auraRadius=auraRange(game);
  // Avoid constructing articulated meshes for distant streams on the larger map.
  const nearby=p=>Math.abs(p.x-view.x)<=camera.right+4&&Math.abs(p.y-view.y)<=camera.top/sin+6;
  const hover=selection.spot??(pointer&&cell(pointer));
  const focus=selection.structure||(selection.type&&hover?{...hover,type:selection.type,level:1}:null);
  if(selection.castle)circle(cx,cy,.025,1.9,'#ffec98');
  if(selection.resource)plotOutline(selection.resource,'#ffec98',1);
  const rally=selection.structure?.type==='academy'&&selection.structure.rally;
  if(rally)plotOutline(rally,'#b5ff62',1);
  if(game.upgrade)upgradeBar(game.upgrade,tick,cx,cy,4.1);
  const structures=[keep],builderRays=[];
  if(selection.type)drawPlacementGrid(game,selection.type,focus);
  if(focus){
    const {type}=focus;
    const {x,y}=center(focus);
    const ally=selection.structure&&!ownsBuilding(focus,self);
    const selectionColor=ally?'#fff':'#b5ff62';
    if(plans[type].range)circle(x,y,baseHeight(focus),range(focus),selectionColor);
    if(type==='aura')circle(x,y,baseHeight(focus),auraRadius,selectionColor);
    if(type==='corrosion')circle(x,y,baseHeight(focus),corrosionRadius(focus),selectionColor);
    if(selection.structure)plotOutline(focus,selectionColor);
    else{
      const tower=isTower(type);
      const cells=footprint(focus).map(tile=>{
        const ground=buildableTile(type,tile.x,tile.y,game);
        const free=ground&&!blockedPlot(tile.x,tile.y,tower);
        const lift=elevation(tile.x,tile.y);
        return {...tile,ground,free,left:sx(tile.x-.5),right:sx(tile.x+.5),
          top:sy(tile.y-.5,lift),bottom:sy(tile.y+.5,lift)};
      });
      placementOutline(focus,cells);
      const free=cells.every(tile=>tile.free)&&(tower||!hasBuilding(game,type,self))&&
        (!tower||usedTowerSlots(game)<towerLimit(game));
      if(free||selection.spot&&cells.every(tile=>tile.ground)){
        const preview=object('preview'+type,()=>building(type));
        positionStructure(preview,focus);
      }
    }
  }
  drawOrderTarget(frameTime);
  drawMoveTarget(frameTime);
  for(const b of game.buildings){
    if(!nearby(b))continue;
    const siteKey=key(b.x,b.y);
    const pos=center(b);
    const base=baseHeight(b);
    object('plot'+siteKey,foundation).position.set(pos.x,base,pos.y);
    const progress=b.ready?1:constructionTicks(b,tick)/buildTicks;
    if(!b.ready){
      const frame=object('site'+siteKey,scaffolding);
      structures.push(frame);
      frame.position.set(pos.x,base,pos.y);
      smoke(frame,progress);
      if(progress||b.startedAt!=null)label(Math.floor(progress*100)+'%',pos.x,pos.y,base+1.21+progress*1.74,'#ffdd8c');
      if(!progress)continue;
    }
    const model=object(structureId(b),()=>{
      const structure=groundShadow(building(b.type,b.level,b.aura),1.64);
      if(b.type==='roots')glow(structure.userData.seed,[0xbaff2d,0xffaa24,0xff3625][b.level-1],1.16,.08);
      if(b.type==='beam')glow(structure.userData.head,[0x36eaff,0x458cff,0xbb50ff][b.level-1],1.08,0).position.x=.58;
      if(b.type==='corrosion')glow(structure,0x26ffb2,1.2,1.04);
      if(b.type==='poison')glow(structure.userData.head,0xb7ed19,.88,.31).position.x=-.225;
      if(b.type==='flame')glow(structure.userData.head,0xff7319,.72,0).position.x=b.level===3?.94:.743;
      if(b.type==='frost')glow(structure,[0x40dfff,0x63ffd7,0xa484ff][b.level-1],1.5,1.4);
      if(b.type==='forge')glow(structure,0xff8124,.91,.28).position.z=.57;
      if(b.type==='cannon')structure.userData.flash=glow(structure.userData.gun,0xffb526,1,.09);
      if(b.type==='sniper')structure.userData.flash=glow(structure.userData.gun,0xffd386,.7,.417);
      if(b.type==='aura')glow(structure.userData.orbit,auraTypes[b.aura]?.color??0xb399ee,1.3,0);
      return structure;
    });
    positionStructure(model,b);
    structures.push(model);
    if(!b.ready)model.position.y-=(1-progress)*towerScale*({bolt:1.25,cannon:1.4,frost:2.1,forge:1.5}[b.type]??1.5);
    const towerEffects=towerAuras(b,auras,auraRadius);
    for(const type of Object.keys(auraTypes)){
      if(!towerEffects[type])continue;
      const marker=object(type+'Aura'+siteKey,()=>auraMarker(type));
      marker.position.set(pos.x,base+.028,pos.y);
      if(type==='speed')marker.rotation.y=time*2.7;
      else marker.scale.setScalar(1+.025*Math.sin(time*3));
    }
    const {head,gun,orbit,runes,operator,seed,foam,satellites}=model.userData;
    if(seed){
      seed.rotation.y=time;
      seed.scale.setScalar(1+.055*Math.sin(time*3)+.24*Math.max(0,1-(tick-(b.firedAt??-10))/4));
    }
    if(foam){
      for(const [i,bubble] of foam.children.entries()){
        const rise=(time*1.37+i*.383)%1;
        bubble.position.y=rise*rise*.34;
        bubble.scale.setScalar((.046+i%3*.029)*Math.sin(Math.PI*rise));
      }
    }
    if(satellites){
      satellites.rotation.y=time*1.68;
      for(const pivot of satellites.children)pivot.children[0].rotation.y=time*5;
    }
    if(orbit){
      orbit.rotation.y=b.aura==='precision'?.21*Math.sin(time):time*(b.aura==='speed'?2.7:.75);
      orbit.position.y=orbit.userData.height+.07*Math.sin(time*2.6);
    }
    if(runes){
      runes.rotation.y=-time*(b.aura==='speed'?3.1:1.1);
      runes.position.y=1.21+.1*Math.sin(time*3.3);
      runes.scale.setScalar(1+.055*Math.sin(time*4));
    }
    if(head){
      const old=previousBuildings.get(siteKey);
      const angle=b.angle??.61;
      const turn=(old?.angle??angle)-angle;
      head.rotation.y=b.type==='frost'?time:-angle-Math.atan2(Math.sin(turn),Math.cos(turn))*(1-fraction);
      if(towerOperational(b)&&game.phase==='battle')drawTowerAttack(b,head,game,fraction,time);
      if(gun){
        const elapsed=b.cooldown>0&&b.firedAt!=null?Math.max(0,tick-b.firedAt):plans[b.type].reload;
        gun.position.x=-.16*Math.max(0,1-elapsed/3);
        if(b.type==='bolt'){
          const drawTime=Math.min(plans.bolt.reload,elapsed*fireRate(towerEffects));
          drawBow(head,drawTime,plans.bolt.reload);
          gun.visible=drawTime>=plans.bolt.reload-1;
        }
        if(b.type==='glaive')gun.visible=elapsed>=3;
        if(operator&&b.type==='glaive'){
          operator.userData.arms[1].rotation.x=-1.16-.59*Math.max(0,1-elapsed/3);
        }
        if(model.userData.flash){
          model.userData.flash.position.x=gun.userData.muzzleX;
          model.userData.flash.scale.setScalar(Math.max(0,1.15-elapsed*.72));
        }
      }
    }
    if(b.upgrade){
      const clouds=object('upgradeClouds'+siteKey,constructionClouds);
      clouds.position.set(pos.x,base,pos.y);
      smoke(clouds,Math.max(.001,upgradeProgress(b.upgrade,tick)));
      upgradeBar(b.upgrade,tick,pos.x,pos.y,base+Math.max(2.65,popupHeight[b.type]??0));
    }
  }
  for(const collection of ['builders','workers','enemies','shots']){
    for(const item of game[collection]??[]){
      if(!nearby(item))continue;
      const old=previousItems[collection].get(item.id);
      const rooted=collection==='enemies'&&(item.rootedUntil??0)>game.tick;
      const {x,y}=rooted||item.blinkSequence!==old?.blinkSequence?item:movingPosition(item,old,fraction);
      if(collection==='enemies'&&!inView(x,y,(item.flying?flightHeight:0)+.8,item.boss?2.8:1.6))continue;
      if(collection==='shots'){
        if(!inView(x,y,1.5,2))continue;
        const model=object('shot'+item.id,()=>projectile(item.type));
        const target=item.aim??enemiesById.get(item.target);
        const distance=target?Math.hypot(target.x-x,target.y-y):0;
        const from=item.origin??item;
        const travel=Math.hypot(x-from.x,y-from.y);
        const progress=travel/Math.max(.1,travel+distance);
        const ricochet=item.originFlying!=null;
        const siteHeight=baseHeight({x:Math.floor(from.x),y:Math.floor(from.y)});
        const initial=ricochet?(item.originFlying?flightHeight+.5:.44):
          .077+siteHeight+towerScale*(item.type==='glaive'||item.type==='sniper'?1.22:1.08);
        const destination=item.aim?elevation(item.aim.x,item.aim.y)+.44:target?.flying?flightHeight+.5:.44;
        model.position.set(x,T.MathUtils.lerp(initial,destination,progress)+Math.sin(progress*Math.PI)*.25,y);
        if(target)model.rotation.y=-Math.atan2(target.y-y,target.x-x);
        if(model.userData.blade)model.userData.blade.rotation.y=time*25;
        continue;
      }
      const worker=collection==='workers';
      const builder=collection==='builders'||worker;
      if(builder&&!worker&&!online.includes(item.id)&&item.job==null&&!item.gather)continue;
      const kind=builder?'builder':item.kind;
      const model=object((worker?'worker':kind)+item.id,()=>{
        const unit=character(kind,item.role==='worker'?0x528145:playerColor(item),item.flying,item.boss);
        unit.scale.setScalar(item.boss?1.12:builder ? .82 : item.flying ? .85 : .72);
        if(!builder)enemyBatches?.register(unit);
        return item.flying?unit:groundShadow(unit,1.05);
      });
      const h=builder?builderHeight(x,y):item.flying?flightHeight+.1*Math.sin(time*6+item.id):0;
      model.position.set(x,h,y);
      const dx=item.x-(old?.x??x),dy=item.y-(old?.y??y);
      const moving=!rooted&&(fraction<1||!!item.to)&&Math.hypot(dx,dy)>.001;
      if(moving){
        const facing=Math.atan2(dx,dy);
        const delta=facing-model.rotation.y;
        const elapsed=time-(model.userData.lastMove??time-1);
        model.rotation.y+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-19*elapsed));
        model.userData.lastMove=time;
      }
      walk(model,time*(kind==='wolf'?19:12)+item.id,moving);
      if(builder){
        for(const offset of [.38,.75])builderRays.push(new T.Ray(new T.Vector3(x,h+offset,y),towardCamera));
        if(item.job!=null&&!item.to){
          model.rotation.y=Math.atan2(item.job%width+.5-x,Math.floor(item.job/width)+.5-y);
          model.userData.arms[1].rotation.x=-1.14+.74*Math.sin(time*10);
        }
        if(item.gather&&!item.to){
          model.rotation.y=Math.atan2(item.gather.x-x,item.gather.y-y);
          model.userData.arms[1].rotation.x=-.91+.87*Math.sin(time*9);
        }
        const {hammer,axe,pick}=model.userData;
        hammer.visible=!item.gather;
        axe.visible=item.gather?.kind==='wood';
        pick.visible=item.gather?.kind==='gold';
        if(item.cargo){
          const cargo=object(collection+'-cargo-'+item.id+'-'+item.cargo.kind,()=>{
            const load=group();
            if(item.cargo.kind==='wood'){
              for(const [x,y] of [[-.12,0],[.12,0],[0,.16]]){
                drum(load,0x845028,x,y,0,.09,.48).rotation.x=Math.PI/2;
                drum(load,0xe8bb73,x,y,.247,.083,.019).rotation.x=Math.PI/2;
              }
            }else{
              gem(load,0xa17437,0,.04,0,.258,.247,.207);
              for(const x of [-.12,.04,.14])gem(load,0xffd45d,x,.16,.083,.087,.075,.085);
            }
            return load;
          });
          cargo.rotation.y=model.rotation.y;
          cargo.position.set(x-.27*Math.sin(model.rotation.y),h+.56,y-.27*Math.cos(model.rotation.y));
          cargo.scale.setScalar(.68+.064*item.cargo.amount);
        }
        const selected=item.id===(worker?selection.worker:selection.builder);
        if(selected)circle(x,y,h,.53,(worker?item.owner:item.id)===self?'#b5ff62':'#fff');
        label(!worker&&item.id===self?'You':item.name,x,y,h+1.28,'#fff6c8');
      }else{
        if(item.corroded){
          const bubbles=object('corroded'+item.id,()=>particles(corrosionBubbleMaterial,phone?5:8,corrosionBubbleShape));
          bubbles.position.set(x,h,y);
          for(let i=0;i<bubbles.count;i++){
            const age=(time*1.37+i*.383+item.id*.037)%1;
            const angle=i*2.4+age*.9,radius=.20+(i%4)*.085;
            particlePose.position.set(radius*Math.cos(angle),.15+age*age*.95,radius*Math.sin(angle));
            particlePose.scale.setScalar((.045+i%3*.025)*Math.sin(Math.PI*age));
            particlePose.updateMatrix();
            bubbles.setMatrixAt(i,particlePose.matrix);
          }
          bubbles.instanceMatrix.needsUpdate=true;
        }
        if(item.poison){
          const clouds=object('poisoned'+item.id,()=>particles(poisonMaterial,phone?3:5));
          clouds.position.set(x,h+.2,y);
          for(let i=0;i<clouds.count;i++){
            const a=time*2.1+i*Math.PI*2/clouds.count;
            const t=(time+i*.22)%1;
            particlePose.position.set(.39*Math.cos(a),t*.92,.39*Math.sin(a));
            particlePose.scale.setScalar(.12+.16*t);
            particlePose.updateMatrix();
            clouds.setMatrixAt(i,particlePose.matrix);
          }
          clouds.instanceMatrix.needsUpdate=true;
        }
        if(rooted){
          const roots=object('rooted'+item.id,rootsEffect);
          roots.position.set(x,elevation(x,y),y);
          const age=game.tick-(item.rootedAt??game.tick-3)+fraction*game.speed;
          const growth=T.MathUtils.smoothstep(age,0,3);
          const spread=1.6*Math.sqrt(growth);
          roots.scale.set(model.scale.x*spread,model.scale.y*1.65*growth,model.scale.z*spread);
        }
        if(item.id===selection.enemy)circle(x,y,h,.6,'#ff5c54');
        const top=sy(y,h+(model.userData.labelHeight??1.46)*model.scale.y);
        hud.fillStyle='#372022';
        hud.fillRect(sx(x)-scale*.37,top,scale*.74,4);
        hud.fillStyle=rooted?'#e5ff79':frostSlow(item,game.tick)>0?'#a8eaff':item.poison?'#91e64d':'#fd5340';
        hud.fillRect(sx(x)-scale*.37,top,scale*.74*item.hp/item.max,4);
      }
    }
  }
  updateLand.fadeTrees(builderRays);
  updateLand.animate(frameTime);
  fadeBlockers(builderRays,structures);
  drawFloatingText(frameTime);
  for(const [id,model] of objects){
    if(!model.visible){
      release(model);
      objects.delete(id);
    }
  }
  if(phone&&(moved||frameTime-lastShadowUpdate>=100)){
    renderer.shadowMap.needsUpdate=true;
    lastShadowUpdate=frameTime;
  }
  renderer.render(scene,camera);
  if(updated||moved||!phone)drawOverview(game,self);
}
