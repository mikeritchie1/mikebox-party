import * as T from './three/three.module.js';

import {masonry,towerStone,shingles,patina,timber,plank} from './surfaces.js';

const block=new T.BoxGeometry();
const turf=block.clone(),road=block.clone();
const cube=new T.BoxGeometry(1,1,1,3,3,3);
const vertex=new T.Vector3(),core=new T.Vector3();
for(let i=0;i<cube.attributes.position.count;i++){
  vertex.fromBufferAttribute(cube.attributes.position,i);
  core.copy(vertex).clampScalar(-.42,.42);
  const normal=vertex.sub(core).normalize();
  cube.attributes.normal.setXYZ(i,normal.x,normal.y,normal.z);
  core.addScaledVector(normal,.08);
  cube.attributes.position.setXYZ(i,core.x,core.y,core.z);
}
const roof=new T.LatheGeometry([[0,0],[1,0],[1,.07],[.83,.18],[.46,.52],[.16,1],[0,1]].map(p=>new T.Vector2(...p)),32);
const hoop=new T.TorusGeometry(1,.057,6,32);
const crystal=turned([[0,-1],[.85,-.48],[1,.3],[0,1]],7).toNonIndexed();
crystal.computeVertexNormals();
// Sweep a tapered, recurved stave. Keep the lengthwise UVs aligned to the grain.
function bowLimb(){
  const vertices=[],uv=[],indices=[];
  const profile=[[-1,-.65],[-.7,-1],[.7,-1],[1,-.65],[1,.65],[.7,1],[-.7,1],[-1,.65]];
  for(let i=0;i<=40;i++){
    const t=(i-20)/20;
    const x=.33-.62*t*t+.22*t**6;
    const radius=.075-.044*t*t;
    for(let j=0;j<8;j++){
      const [dx,dy]=profile[j];
      vertices.push(x+dx*radius,.074+dy*radius,t*.74);
      uv.push(j/8,(t+1)/2);
      if(i){
        const a=i*8+j,b=i*8+(j+1)%8;
        indices.push(a-8,b-8,a,b-8,b,a);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.computeVertexNormals();
  return geometry;
}
const bow=bowLimb();
const arrowhead=new T.OctahedronGeometry(1);
const feather=turned([[0,0],[.88,.22],[1,.48],[.75,.78],[0,1]],10);
const rock=new T.IcosahedronGeometry(1,0);
const leafCluster=new T.IcosahedronGeometry(1,1);
for(let i=0;i<leafCluster.attributes.position.count;i++){
  const position=leafCluster.attributes.position;
  vertex.fromBufferAttribute(position,i);
  const bulge=1+.145*Math.cos(9*vertex.x)*Math.sin(13*vertex.z+4*vertex.y);
  vertex.multiplyScalar(bulge);
  position.setXYZ(i,vertex.x,vertex.y,vertex.z);
}
function turned(points,sides=24){
  return new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(r,y)),sides);
}
const bough=turned([[0,-.48],[.96,-.43],[.74,-.27],[.43,.01],[.19,.33],[0,.57]],14);
const bodice=turned([[0,0],[.85,0],[1,.06],[.8,.32],[.96,.65],[1,.8],[.78,.92],[.42,1],[0,1]]);
const boot=turned([[0,0],[.93,0],[1,.16],[.82,.48],[.76,.85],[.91,.88],[.91,1],[0,1]],12);
const muzzle=turned([[0,0],[.8,.02],[1,.2],[.86,.6],[.59,.94],[.42,1],[0,1]]);
const horn=turned([[0,0],[1,0],[.91,.24],[.7,.52],[.42,.78],[0,1]],12);
const barrel=turned([[0,-.5],[.78,-.48],[1,-.39],[1,-.28],[.8,.3],[.96,.39],[.96,.5],[.58,.5],[.55,.17],[0,.17]]);
const mantle=new T.PlaneGeometry(1,1,16,8);
const flag=mantle.clone();
for(const shape of [horn,mantle,flag]){
  const p=shape.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(shape===horn)p.setXYZ(i,x+y*y*.98,y,z);
    if(shape===mantle)p.setXYZ(i,x*(1-y*.38),y,.08*Math.cos(22*x)-.34*y*y);
    if(shape===flag){
      const t=x+.5;
      p.setXYZ(i,t,y*(1-.6*t)+.11*Math.sin(6*t),.12*Math.sin(7*t));
    }
  }
  shape.computeVertexNormals();
}
export function surfaceOf(geometry){
  if(geometry===turf)return 'grass';
  if(geometry===road)return 'path';
  if(geometry===leafCluster||geometry===bough)return 'leaves';
  if(geometry===rock||geometry===cube)return 'stone';
  return 'detail';
}
for(let i=0;i<bough.attributes.position.count;i++){
  const attr=bough.attributes.position;
  const t=Math.atan2(attr.getX(i),attr.getZ(i));
  const wave=Math.sin(t*5+attr.getY(i)*2);
  attr.setXYZ(i,attr.getX(i)*(1+.17*wave),attr.getY(i)+.09*wave,attr.getZ(i)*(1+.17*wave));
}
bough.computeVertexNormals();
const pillar=new T.CylinderGeometry(1,1,1,24);
const point=new T.ConeGeometry(1,1,16);
const round=new T.SphereGeometry(1,18,12);
const materials=new Map();
const slate=0x33415b,stone=0xd0c2ac,trim=0xffe4b4,blue=0x1f58bf,gold=0xffbd45;
const fur=0x414a5b,pelt=0x282836;
const oak=0xc58241,walnut=0x96532b,brass=0xd89b4a;
const wood=0x804023,iron=0x21283a,leather=0x552b23;

export function group(parent,x=0,y=0,z=0){
  const node=new T.Group();
  node.position.set(x,y,z);
  parent?.add(node);
  return node;
}
function part(parent,geometry,color,x,y,z,w,h,d){
  const cloth=geometry===mantle||geometry===flag;
  const map=geometry===roof||[0xbd3e21,0xe45828].includes(color)?shingles:color===stone||color===0x615750?(geometry===pillar?towerStone:masonry):
    [wood,leather,oak,walnut].includes(color)?(w>h&&geometry!==bow?plank:timber):geometry===rock||geometry===leafCluster?masonry:patina;
  const id=map.id+'-'+color+'-'+cloth;
  if(!materials.has(id)){
    const metal=[gold,iron,slate,brass].includes(color);
    const material=new T.MeshStandardMaterial({color,roughness:metal ? .32 : .82,metalness:metal ? .32 : 0});
    material.map=material.bumpMap=map;
    if(metal){
      // Broad sky reflections, a dark horizon and a warm edge catchlight.
      material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          float band = reflect(-normalize(vViewPosition),normal).y;
          float shine = smoothstep(.32,.53,band)*(1.-smoothstep(.53,.85,band));
          float edge = pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
          outgoingLight *= .71 + .48*smoothstep(-.12,.04,band);
          outgoingLight += (vec3(.12,.142,.18)+diffuseColor.rgb*.56)*shine
                         + vec3(.32,.25,.16)*edge;
          #include <opaque_fragment>
        `);
      };
    }
    material.bumpScale=map===patina ? .013 : .042;
    if(cloth)material.side=T.DoubleSide;
    if(map===masonry||map===towerStone)material.color.multiplyScalar(1.38);
    else material.color.multiplyScalar(1.18);
    if([0x38e5ff,0xff8124,0xffdc7a].includes(color)){
      material.emissive.setHex(color);
      material.emissiveIntensity=.65;
    }
    materials.set(id,material);
  }
  const mesh=new T.Mesh(geometry,materials.get(id));
  mesh.position.set(x,y,z);
  mesh.scale.set(w,h,d);
  mesh.castShadow=mesh.receiveShadow=true;
  parent.add(mesh);
  return mesh;
}
export const tile=(p,c,x,y,z,w,h,d,surface)=>part(p,surface==='grass'?turf:surface==='path'?road:block,c,x,y,z,w,h,d);
export const branch=(p,c,x,y,z,r,h)=>part(p,bough,c,x,y,z,r,h,r);
export const chunk=(p,c,x,y,z,w,h=w,d=w)=>part(p,rock,c,x,y,z,w,h,d);
export const crown=(p,c,x,y,z,w,h,d)=>part(p,leafCluster,c,x,y,z,w,h,d);
const ring=(p,c,x,y,z,r)=>part(p,hoop,c,x,y,z,r,r,r);
const jewel=(p,c,x,y,z,w,h,d=w)=>part(p,crystal,c,x,y,z,w,h,d);
export const box=(p,c,x,y,z,w,h,d)=>part(p,cube,c,x,y,z,w,h,d);
export const gem=(p,c,x,y,z,w,h=w,d=w)=>part(p,round,c,x,y,z,w,h,d);
export const drum=(p,c,x,y,z,r,h)=>part(p,pillar,c,x,y,z,r,h,r);
export const cone=(p,c,x,y,z,r,h)=>part(p,point,c,x,y,z,r,h,r);

// Keep moving joints independent, but render repeated architectural details together.
function batchDetails(root){
  const batches=new Map();
  root.updateMatrixWorld();
  const inverse=root.matrixWorld.clone().invert();
  root.traverse(mesh=>{
    if(!mesh.isMesh||mesh.isInstancedMesh)return;
    const id=mesh.geometry.id+'-'+mesh.material.id;
    if(!batches.has(id))batches.set(id,[]);
    batches.get(id).push(mesh);
  });
  for(const parts of batches.values()){
    if(parts.length<2)continue;
    const batch=new T.InstancedMesh(parts[0].geometry,parts[0].material,parts.length);
    batch.castShadow=batch.receiveShadow=true;
    parts.forEach((part,index)=>{
      batch.setMatrixAt(index,part.matrixWorld.premultiply(inverse));
      part.removeFromParent();
    });
    root.add(batch);
  }
}

function spire(parent,x,z,h,r){
  const turret=group(parent,x,0,z);
  drum(turret,stone,0,h/2,0,r,h);
  for(let i=0;i<8;i++){
    const pier=group(turret);
    pier.rotation.y=(i+.5)*Math.PI/4;
    box(pier,stone,0,h*.45,r,.092,h*.87,.105);
    box(pier,brass,0,h-.22,r,.116,.066,.131);
    box(pier,slate,0,.276,r,.137,.17,.152);
  }
  for(const y of [.13,h-.18,h]){
    drum(turret,slate,0,y-.045,0,r*1.135,.087);
    drum(turret,trim,0,y,0,r*1.14,.082);
    ring(turret,brass,0,y+.032,0,r*1.125).rotation.x=Math.PI/2;
  }
  for(let i=0;i<8;i++){
    const wall=group(turret);
    wall.rotation.y=i*Math.PI/4;
    box(wall,slate,0,h-.46,r,.135,.31,.038);
    gem(wall,slate,0,h-.305,r,.068,.073,.02);
    box(wall,0xffdc7a,0,h-.43,r+.021,.05,.21,.025);
    box(wall,trim,0,h-.64,r,.18,.055,.08);
    box(wall,trim,0,h+.08,r*.97,.14,.14,.15);
  }
  const height=r*2.24+.2;
  // Swept eaves and gilded seams following the bell-shaped roof.
  const radius=r*1.37;
  drum(turret,brass,0,h+.112,0,radius,.055);
  part(turret,roof,0x2255b4,0,h+.13,0,radius,height,radius);
  for(let i=0;i<8;i++){
    const rib=group(turret,0,h+.13,0);
    rib.rotation.y=(i+.5)*Math.PI/4;
    const path=[[1,.067],[.83,.18],[.46,.52],[.16,1]];
    for(let j=1;j<path.length;j++){
      const [a,b]=path[j-1],[c,d]=path[j];
      beam(rib,brass,[0,b*height,a*radius],[0,d*height,c*radius],.012);
    }
    if(i%2===0){
      box(rib,slate,0,.203*height,radius*.825,.14,.17,.144);
      box(rib,0xffdc7a,0,.208*height,radius*.825+.074,.065,.106,.022);
      cone(rib,0x172e54,0,.203*height+.153,radius*.825,.131,.17);
      drum(rib,brass,0,.203*height+.079,radius*.825,.133,.024);
    }
  }
  drum(turret,gold,0,h+height+.12,0,radius*.175,.073);
  cone(turret,brass,0,h+height+.239,0,radius*.166,.222);
  gem(turret,gold,0,h+height+.346,0,.045);
}
function arch(parent,r,y,z){
  for(let i=-4;i<=4;i++){
    const a=i*Math.PI/9;
    box(parent,i?trim:gold,Math.sin(a)*r,y+Math.cos(a)*r,z,r*.32,i ? .14 : .21,.15).rotation.z=-a;
  }
}
export function castle(){
  const root=group();
  drum(root,stone,0,.092,0,1.81,.184);
  drum(root,slate,0,.168,0,1.742,.056);
  box(root,stone,0,.68,0,2.68,1.16,2.68);
  box(root,0x615750,0,1.27,0,2.6,.05,2.6);
  ring(root,gold,0,1.285,0,.762).rotation.x=Math.PI/2;
  for(let side=0;side<4;side++){
    const wall=group(root);
    wall.rotation.y=side*Math.PI/2;
    box(wall,slate,0,1.19,1.27,2.6,.15,.32);
    box(wall,trim,0,1.28,1.27,2.6,.1,.32);
    for(let i=-2;i<=2;i++)box(wall,trim,i*.38,1.43,1.28,.22,.22,.26);
    box(wall,leather,0,.43,1.36,.71,.68,.09);
    gem(wall,leather,0,.77,1.36,.355,.36,.05);
    arch(wall,.414,.75,1.427);
    for(let i=-2;i<=2;i++)box(wall,wood,i*.132,.48,1.414,.119,.73,.038);
    for(const sign of [-1,1]){
      box(wall,trim,.414*sign,.48,1.415,.135,.71,.16);
      box(wall,iron,0,.48+sign*.19,1.45,.69,.064,.044);
      ring(wall,gold,.11*sign,.49,1.48,.057);
      box(wall,blue,.735*sign,.92,1.46,.27,.66,.045);
      jewel(wall,gold,.735*sign,.96,1.496,.1,.16,.032);
      box(wall,gold,.735*sign,1.257,1.46,.36,.055,.08);
      drum(wall,iron,.57*sign,.49,1.57,.041,.52);
      drum(wall,brass,.57*sign,.71,1.57,.11,.104);
      gem(wall,0xff8124,.57*sign,.84,1.57,.086,.165);
      gem(wall,0xffdc7a,.57*sign,.845,1.624,.06,.128);
    }
    for(let i=0;i<3;i++)box(wall,stone,0,.128-i*.048,1.54+i*.145,.99,.09,.2);
    spire(wall,1.06,1.06,side===1||side===2?2.01:1.49,.406);
    box(wall,blue,0,1.505,1.48,.446,.53,.055);
    box(wall,blue,0,1.26,1.48,.31,.31,.049).rotation.z=Math.PI/4;
    for(const s of [-1,1]){
      box(wall,brass,.109*s,1.153,1.518,.31,.026,.024).rotation.z=s*Math.PI/4;
    }
    for(const side of [-1,1]){
      box(wall,brass,side*.208,1.505,1.516,.024,.53,.024);
      box(wall,gold,side*.116,1.504,1.53,.047,.175,.026).rotation.z=-side*.49;
    }
    box(wall,gold,0,1.775,1.51,.54,.042,.052);
    jewel(wall,gold,0,1.52,1.54,.074,.187,.023);
    box(wall,gold,0,1.475,1.55,.257,.035,.025);
  }
  spire(root,0,0,2.34,.71);
  drum(root,gold,0,4.51,0,.027,1.05);
  part(root,flag,blue,0,4.75,0,1.06,.62,1);
  part(root,flag,gold,0,4.75,.012,1.06,.11,1);
  jewel(root,gold,0,5.06,0,.066,.13);
  batchDetails(root);
  return root;
}

function beam(parent,color,start,end,radius){
  const a=new T.Vector3(...start),b=new T.Vector3(...end);
  const center=a.clone().lerp(b,.5);
  const rod=drum(parent,color,center.x,center.y,center.z,radius,a.distanceTo(b));
  rod.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.sub(a).normalize());
  return rod;
}

function ballista(head,gun){
  const strings=[];
  // Twin oak runners, a recessed bolt track and a pinned rear winch.
  box(head,iron,0,.02,0,1.14,.105,.135);
  part(head,bow,oak,0,0,0,1,1,1);
  part(head,bow,walnut,-.033,-.045,0,.96,.6,.97);
  for(const side of [-1,1]){
    box(head,oak,-.015,.036,side*.095,1.15,.15,.094);
    box(head,walnut,-.08,-.038,side*.145,.71,.102,.043);
    for(const x of [-.51,-.26,.318,.486]){
      box(head,iron,x,.04,side*.097,.058,.165,.106);
      drum(head,brass,x,.129,side*.097,.023,.018);
    }
    for(const t of [.28,.61,.91]){
      const x=.33-.62*t*t+.22*t**6;
      const cuff=box(head,brass,x,.074,side*t*.74,.169-.086*t*t,.168-.08*t*t,.046);
      cuff.rotation.y=side*Math.atan((-1.24*t+1.32*t**5)/.74);
      gem(head,gold,x,.165-.044*t*t,side*t*.74,.017);
    }
    strings.push(beam(head,trim,[-.07,.125,side*.74],[-.426,.14,0],.013));
    drum(head,brass,-.07,.08,side*.74,.044,.132);
    beam(head,iron,[-.41,-.025,side*.17],[-.41,-.025,side*.236],.124);
    const gear=group(head,-.41,-.025,side*.247);
    for(let i=0;i<6;i++)box(gear,brass,0,0,0,.29,.036,.04).rotation.z=i*Math.PI/6;
    ring(gear,gold,0,0,0,.105);
    gem(gear,iron,0,0,0,.068,.068,.053);
    beam(gear,oak,[.085,0,0],[.085,0,side*.104],.022);
    box(gun,0xa93318,-.32,.154,side*.041,.153,.026,.064).rotation.y=side*.31;
  }
  // The string snaps forward on release, then the winch draws it back.
  head.userData.strings=strings;
  beam(gun,oak,[-.43,.154,0],[.658,.154,0],.031);
  beam(gun,brass,[.55,.154,0],[.62,.154,0],.046);
  part(gun,arrowhead,iron,.695,.154,0,.173,.049,.107);
  part(gun,arrowhead,0xacb6ba,.702,.172,0,.165,.038,.049);
}

function turret(root,type){
  const cannon=type==='cannon';
  drum(root,slate,0,.065,0,.484,.13);
  drum(root,stone,0,.333,0,.374,.535);
  for(const h of [.138,.554]){
    drum(root,iron,0,h,0,.423,.075);
    drum(root,brass,0,h+.027,0,.438,.021);
  }
  for(let i=0;i<12;i++){
    const support=group(root);
    support.rotation.y=i*Math.PI/6;
    if(i%2){
      box(support,walnut,0,.346,.391,.099,.51,.113).rotation.x=-.19;
      for(const y of [.147,.54]){
        box(support,iron,0,y,.46-y*.19,.126,.087,.135);
        gem(support,brass,0,y,.529-y*.19,.024);
      }
    }else{
      box(support,cannon?0x912921:blue,0,.366,.383,.205,.307,.025);
      for(const side of [-1,1])box(support,brass,side*.098,.366,.401,.013,.315,.016);
      jewel(support,gold,0,.369,.409,.051,.09,.017);
    }
    box(support,iron,0,.617,.436,.068,.104,.115);
    gem(support,gold,0,.619,.498,.023);
  }
  drum(root,walnut,0,.618,0,.481,.1);
  for(let i=-3;i<=3;i++){
    const z=i*.122;
    box(root,i%2?oak:walnut,0,.682,z,2*Math.sqrt(.202-z*z),.036,.117);
  }
  ring(root,brass,0,.679,0,.464).rotation.x=Math.PI/2;
  drum(root,iron,0,.729,0,.234,.081);
  drum(root,brass,0,.771,0,.198,.047);
  batchDetails(root);
  const head=group(root,0,.89,0);
  head.rotation.y=.55;
  root.userData.head=head;
  if(type==='frost'){
    jewel(head,0x41baff,0,.519,0,.222,.612);
    jewel(head,0x38e5ff,0,.543,0,.183,.607).rotation.y=.36;
    ring(head,gold,0,.41,0,.39).rotation.x=1.17;
    ring(head,0x38e5ff,0,.39,0,.36).rotation.x=2;
    for(let i=0;i<6;i++)jewel(head,0x38e5ff,Math.cos(i)*.36,.7+.1*Math.sin(i*3),Math.sin(i)*.36,.038,.066);
    for(let i=0;i<4;i++){
      const prong=group(head);
      prong.rotation.y=i*Math.PI/2;
      jewel(prong,0x51a6ec,0,.1,.29,.115,.34).rotation.x=.33;
      gem(prong,gold,0,.02,.31,.091);
    }
    return;
  }
  const gun=group(head);
  root.userData.gun=gun;
  if(type==='cannon'){
    for(const sign of [-1,1]){
      box(head,wood,0,0,sign*.2,.45,.27,.11);
      ring(head,iron,0,.03,sign*.27,.195);
      for(let j=0;j<4;j++)box(head,wood,0,.03,sign*.27,.396,.042,.05).rotation.z=j*Math.PI/4;
      drum(head,gold,0,.05,sign*.31,.071,.06).rotation.x=Math.PI/2;
    }
    gun.rotation.z=.21;
    gem(gun,iron,-.19,.08,0,.19);
    part(gun,barrel,slate,.205,.08,0,.213,.94,.213).rotation.z=-Math.PI/2;
    ring(gun,gold,.19,.08,0,.193).rotation.y=Math.PI/2;
    gem(gun,gold,-.18,.3,0,.052);
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5;
      gem(gun,brass,-.12,.08+.188*Math.cos(a),.188*Math.sin(a),.021);
    }
    ring(gun,brass,.675,.08,0,.196).rotation.y=Math.PI/2;
    for(const x of [-.12,.41,.59])drum(gun,brass,x,.08,0,x===.41 ? .198 : .218,.042).rotation.z=Math.PI/2;
    drum(gun,0x0a101d,.42,.08,0,.125,.03).rotation.z=Math.PI/2;
  }else{
    ballista(head,gun);
  }
  // Keep recoil independent of the rotating carriage during instancing.
  const strings=head.userData.strings||[];
  for(const string of strings)string.removeFromParent();
  gun.removeFromParent();
  batchDetails(head);
  batchDetails(gun);
  head.add(gun,...strings);
}
export function drawBow(head,elapsed,reload){
  const pull=elapsed<.5?1-2*elapsed:Math.min(1,(elapsed-.5)/(reload-1));
  const dx=.192-.618*pull+.07;
  head.userData.strings.forEach((string,i)=>{
    const z=i ? .74 : -.74;
    string.position.set(-.07+dx/2,.139,z/2);
    string.rotation.set(Math.PI/2,0,Math.atan2(dx*Math.sign(z),.74));
    string.scale.y=Math.hypot(dx,z);
  });
}

export function building(type){
  const root=group();
  if(type==='mine'){
    for(let i=0;i<9;i++)crown(root,i%2?0x524c53:0x998673,Math.sin(i*2)*.26,.27+i*.05,Math.cos(i*2)*.23,.32,.35,.32);
    box(root,iron,0,.3,.37,.44,.53,.16);
    for(const sign of [-1,1])box(root,wood,sign*.25,.28,.45,.1,.56,.12);
    box(root,wood,0,.59,.45,.68,.13,.12);
    for(let i=0;i<7;i++)jewel(root,gold,Math.sin(i*2)*.23,.75+i*.05,Math.cos(i*2)*.2,.11,.23).rotation.z=i*.65;
    for(const sign of [-1,1]){
      box(root,slate,sign*.13,.04,.59,.045,.064,.46);
      box(root,wood,sign*.17,.445,.46,.07,.29,.09).rotation.z=sign*.77;
      gem(root,0xffdc7a,sign*.265,.4,.54,.05,.085);
    }
    for(let i=0;i<3;i++)box(root,wood,0,.025,.52+i*.14,.39,.043,.069);
    const cart=group(root,0,.157,.669);
    box(cart,walnut,0,0,0,.286,.153,.223);
    for(const sign of [-1,1]){
      box(cart,iron,0,sign*.068,0,.301,.026,.246);
      for(const z of [-.072,.072])drum(cart,iron,sign*.143,-.077,z,.051,.034).rotation.z=Math.PI/2;
    }
    for(let i=0;i<5;i++)chunk(cart,gold,.091*Math.sin(i*2),.097,.062*Math.cos(i*2),.058);
  }else if(type==='forge'){
    box(root,stone,0,.34,0,.82,.68,.79);
    for(const sign of [-1,1]){
      box(root,wood,sign*.361,.34,.396,.085,.69,.079);
      for(let i=0;i<5;i++){
        box(root,i%2?0xbd3e21:0xe45828,sign*(.055+i*.108),.963-i*.066,0,.175,.098,1.02).rotation.z=-sign*.43;
      }
    }
    box(root,wood,0,1.03,0,.094,.115,1.07);
    arch(root,.252,.31,.468);
    box(root,slate,.23,.97,-.16,.22,.67,.23);
    box(root,trim,.23,1.3,-.16,.29,.1,.29);
    box(root,iron,0,.24,.41,.42,.48,.08);
    gem(root,0xff8124,0,.18,.46,.17,.21,.08);
    for(let i=0;i<4;i++)box(root,iron,i*.09-.136,.17,.54,.024,.33,.03);
    gem(root,0xff8124,.23,1.36,-.16,.1,.056);
  }else turret(root,type);
  if(!root.userData.head)batchDetails(root);
  return root;
}

export function character(kind,color,flying,boss){
  const root=group(),body=group(root);
  const legs=[],arms=[];
  root.userData={body,legs,arms};
  if(flying){
    root.userData.wings=[-1,1].map(side=>{
      const wing=group(body,side*.2,.57,-.12);
      for(let i=0;i<6;i++){
        const plume=part(wing,feather,i%2?0x9676dd:0xc1a5ff,side*.06,.012*i,.09-i*.05,.089,.69-i*.048,.041);
        plume.rotation.order='YXZ';
        plume.rotation.y=side*(.15+i*.154);
        plume.rotation.z=-side*Math.PI/2;
      }
      return wing;
    });
  }
  if(kind==='wolf'){
    gem(body,fur,0,.36,0,.25,.25,.5);
    gem(body,pelt,0,.54,.36,.255);
    part(body,muzzle,0xc6c2b0,0,.49,.405,.15,.26,.112).rotation.x=Math.PI/2;
    gem(body,pelt,0,.43,-.5,.11,.11,.29).rotation.x=.56;
    gem(body,0xc6c2b0,0,.43,.39,.19,.17,.22);
    gem(body,iron,0,.512,.658,.09,.072,.056);
    for(let i=0;i<6;i++)cone(body,0x52617a,0,.67-i*.024,.17-i*.106,.121,.23).rotation.x=-.82;
    for(const sign of [-1,1]){
      cone(body,trim,sign*.078,.425,.624,.026,.125).rotation.x=Math.PI;
      cone(body,fur,sign*.14,.77,.33,.1,.23);
      gem(body,gold,sign*.105,.58,.56,.04);
      for(const z of [-.25,.25]){
        const leg=group(body,sign*.135,.33,z);
        part(leg,boot,pelt,0,-.33,0,.072,.33,.084);
        legs.push(leg);
      }
    }
    return root;
  }
  const builder=kind==='builder',ogre=kind==='ogre';
  const skin=builder?0xefad69:ogre?0xc9573a:0x78b436;
  const tunic=builder?color:ogre?iron:0x9e3027;
  part(body,bodice,tunic,0,.203,0,.258,.475,.207);
  drum(body,leather,0,.38,0,.24,.09);
  box(body,gold,0,.38,.23,.09,.08,.03);
  gem(body,skin,0,.79,0,.25,.26,.235);
  drum(body,gold,0,.314,0,.225,.029);
  part(body,mantle,ogre?0xb42d20:tunic,0,.409,-.221,.5,.52,.55).rotation.x=-.28;
  gem(body,skin,0,.756,.243,.066,.064,.074);
  if(builder){
    gem(body,color,0,.89,-.045,.3,.28,.28);
    gem(body,gold,0,1.165,-.045,.046,.029);
    for(let i=0;i<3;i++){
      const seam=ring(body,leather,0,.89,-.045,.29);
      seam.scale.set(.297,.278,.064);
      seam.rotation.y=i*Math.PI/3;
    }
    gem(body,wood,0,.69,.12,.215,.15,.156);
    box(body,leather,0,.53,-.232,.32,.34,.16);
    for(const sign of [-1,1]){
      box(body,gold,sign*.11,.53,-.319,.039,.31,.024);
      gem(body,wood,sign*.077,.694,.259,.094,.044,.04).rotation.z=-sign*.29;
    }
    drum(body,leather,0,.965,-.025,.285,.095);
    for(const sign of [-1,1]){
      ring(body,gold,sign*.106,.965,.241,.086);
      gem(body,0x57c4d3,sign*.106,.965,.233,.084,.083,.033);
    }
  }else{
    drum(body,ogre?slate:leather,0,.93,0,.24,.085);
    gem(body,ogre?slate:0x9f2527,0,.98,-.03,.254,.135,.237);
    for(const sign of [-1,1]){
      cone(body,trim,sign*.128,.684,.217,.039,.176);
      if(ogre)part(body,horn,trim,sign*.203,.96,0,.096,.322,.096).rotation.y=sign<0?Math.PI:0;
    }
    if(!ogre)cone(body,0xff7043,0,1.17,-.082,.097,.35).rotation.x=-.45;
  }
  for(const sign of [-1,1]){
    gem(body,trim,.095*sign,.813,.216,.047,.055,.026);
    gem(body,iron,.095*sign,.813,.238,.026,.039,.022);
    box(body,leather,.095*sign,.87,.218,.112,.029,.032).rotation.z=sign*.26;
    if(!builder)cone(body,skin,.267*sign,.85,0,.103,.29).rotation.z=-sign*1.05;
    const leg=group(body,sign*.11,.32,0);
    legs.push(leg);
    box(leg,leather,0,-.14,0,.14,.26,.14);
    part(leg,boot,iron,0,-.32,.035,.098,.185,.135);
    const arm=group(body,sign*.245,.59,0);
    arms.push(arm);
    gem(arm,ogre?slate:tunic,0,0,0,.125);
    drum(arm,gold,0,-.05,0,.122,.034);
    gem(arm,skin,0,-.155,.04,.092,.162,.1);
    drum(arm,leather,0,-.204,.041,.102,.085);
    if(sign<0&&!builder){
      drum(arm,iron,-.08,-.11,.073,.224,.081).rotation.z=Math.PI/2;
      ring(arm,gold,-.13,-.11,.073,.195).rotation.y=Math.PI/2;
      gem(arm,gold,-.149,-.11,.073,.049,.08,.08);
    }
    if(sign===1){
      drum(arm,wood,.05,-.18,.17,.034,.54).rotation.x=.65;
      if(builder){
        box(arm,slate,.05,.05,.35,.32,.16,.16);
        box(arm,gold,.05,.05,.35,.065,.18,.18);
      }
      else cone(arm,trim,.05,.13,.41,.086,.39).rotation.x=.65;
    }
  }
  if(boss){
    for(let i=0;i<5;i++){
      const a=i*Math.PI*2/5;
      cone(body,gold,Math.sin(a)*.18,1.1,Math.cos(a)*.18,.057,.23);
    }
    jewel(body,0xff8124,0,.55,.23,.095,.135);
  }
  return root;
}

export function walk(model,phase,moving){
  const {body,legs,arms,wings}=model.userData;
  const stride=moving&&!wings?Math.sin(phase)*.65:0;
  body.position.y=moving?Math.abs(stride)*.1:Math.sin(phase*.19)*.018;
  legs.forEach((leg,i)=>leg.rotation.x=[1,-1,-1,1][i]*stride);
  arms.forEach((arm,i)=>arm.rotation.x=(i?1:-1)*stride);
  wings?.forEach((wing,i)=>wing.rotation.z=(i?1:-1)*(Math.sin(phase*1.55)*.72+.14));
}
