import * as T from './three/three.module.js';

import {masonry,towerStone,shingles,patina,timber,plank} from './surfaces.js';
import {auraTypes,isTower} from './rules.js';
import {campaignEnemies} from './campaign.js';
import {campaignModel} from './campaign-models.js';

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
const fadeMaterials=new WeakMap();
export function fadedMaterial(material){
  if(!fadeMaterials.has(material)){
    const faded=material.clone();
    faded.onBeforeCompile=material.onBeforeCompile;
    faded.customProgramCacheKey=material.customProgramCacheKey;
    faded.transparent=true;
    faded.depthWrite=false;
    faded.opacity*=.29;
    fadeMaterials.set(material,faded);
  }
  return fadeMaterials.get(material);
}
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
function part(parent,geometry,color,x,y,z,w,h,d,surface){
  const cloth=geometry===wingSkin||geometry===mantle||geometry===flag;
  const map=surface??(geometry===roof||[0xbd3e21,0xe45828,0x237369,0x2a8877].includes(color)?shingles:color===stone||color===0x615750?(geometry===pillar?towerStone:masonry):
    [wood,leather,oak,walnut].includes(color)?(w>h&&geometry!==bow?plank:timber):geometry===rock||geometry===leafCluster?masonry:patina);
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

function ballista(head,gun,level){
  const strings=[];
  const limbs=[oak,0x77523c,0x385469][level-1];
  // Twin oak runners, a recessed bolt track and a pinned rear winch.
  box(head,iron,0,.02,0,1.14,.105,.135);
  part(head,bow,limbs,0,0,0,1,1,1);
  part(head,bow,walnut,-.033,-.045,0,.96,.6,.97);
  if(level>=2){
    part(head,bow,level===2?0xb5ccdf:gold,-.187,.107,0,1,.94,.86);
    for(const side of [-1,1]){
      beam(head,iron,[-.248,.18,side*.636],[-.07,.073,side*.74],.054);
      jewel(head,level===2?0x30d795:0x38e5ff,-.244,.203,side*.636,.065,.104);
    }
  }
  if(level===3){
    part(head,bow,gold,.198,.106,0,1,.95,1.09);
    for(const side of [-1,1]){
      for(let i=0;i<3;i++){
        const wing=group(head,.2-i*.12,.177,side*(.61+i*.069));
        wing.rotation.z=.88;
        part(wing,feather,gold,0,0,0,.067,.32-i*.043,.083);
      }
    }
  }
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
    strings.push(beam(head,trim,[-.07,.125,side*.74],[-.426,.14,0],.022));
    drum(head,brass,-.07,.08,side*.74,.044,.132);
    beam(head,iron,[-.41,-.025,side*.17],[-.41,-.025,side*.236],.124);
    const gear=group(head,-.41,-.025,side*.247);
    for(let i=0;i<6;i++)box(gear,brass,0,0,0,.29,.036,.04).rotation.z=i*Math.PI/6;
    ring(gear,gold,0,0,0,.105);
    gem(gear,iron,0,0,0,.068,.068,.053);
    beam(gear,oak,[.085,0,0],[.085,0,side*.104],.022);
    box(gun,0xa93318,-.32,.154,side*.041,.153,.026,.064).rotation.y=side*.31;
    if(level>=2){
      box(head,slate,-.06,.055,side*.231,.79,.13,.1);
      drum(head,brass,-.38,.128,side*.231,.061,.034);
    }
    if(level===3){
      const brace=box(head,gold,.11,.097,side*.44,.52,.15,.08);
      brace.rotation.y=side*.34;
      jewel(gun,0x38e5ff,.59,.17,side*.044,.047,.055,.028);
    }
  }
  // The string snaps forward on release, then the winch draws it back.
  head.userData.strings=strings;
  beam(gun,oak,[-.43,.154,0],[.658,.154,0],.031);
  beam(gun,brass,[.55,.154,0],[.62,.154,0],.046);
  part(gun,arrowhead,iron,.695,.154,0,.173,.049,.107);
  part(gun,arrowhead,0xacb6ba,.702,.172,0,.165,.038,.049);
}

function turret(root,type,level){
  const cannon=type==='cannon';
  const banner={
    bolt:[blue,0x2a8a64,0x236aa5],
    cannon:[0x912921,0xb85330,0x671c39],
    frost:[blue,0x168c9c,0x634ba6]
  }[type][level-1];
  const metal=[iron,slate,brass][level-1];
  drum(root,slate,0,.065,0,.484,.13);
  drum(root,[stone,0x9da9ad,0x394456][level-1],0,.333,0,.374,.535);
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
      box(support,banner,0,.366,.383,.205,.307,.025);
      for(const side of [-1,1])box(support,brass,side*.098,.366,.401,.013,.315,.016);
      jewel(support,gold,0,.369,.409,.051,.09,.017);
    }
    box(support,iron,0,.617,.436,.068,.104,.115);
    gem(support,gold,0,.619,.498,.023);
    if(level>=2&&i%2===0){
      box(support,metal,0,.168,.435,.175,.14,.157);
      box(support,metal,0,.525,.414,.186,.11,.14);
    }
    if(level===3&&i%3===0){
      box(support,brass,0,.627,.487,.193,.17,.16);
      jewel(support,banner,0,.643,.577,.055,.098,.026);
    }
  }
  if(level>=2)drum(root,metal,0,.093,0,.535,.085);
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
  head.rotation.y=-.61;
  root.userData.head=head;
  if(type==='frost'){
    const crystalColor=[0x41baff,0x40e1cc,0xaa8eff][level-1];
    const glowColor=[0x38e5ff,0x7fffe9,0xd0b9ff][level-1];
    jewel(head,crystalColor,0,.519,0,.222+(level-1)*.018,.612+(level-1)*.025);
    jewel(head,glowColor,0,.543,0,.183,.607+(level-1)*.029).rotation.y=.36;
    ring(head,gold,0,.41,0,.39).rotation.x=1.17;
    ring(head,glowColor,0,.39,0,.36).rotation.x=2;
    for(let i=0;i<6;i++)jewel(head,glowColor,Math.cos(i)*.36,.7+.1*Math.sin(i*3),Math.sin(i)*.36,.038,.066);
    for(let i=0;i<4;i++){
      const prong=group(head);
      prong.rotation.y=i*Math.PI/2;
      jewel(prong,crystalColor,0,.1,.29,.115,.34).rotation.x=.33;
      gem(prong,gold,0,.02,.31,.091);
      if(level===2&&i%2===1)jewel(prong,crystalColor,0,.59,.357,.161,.512).rotation.x=.34;
    }
    if(level===3){
      for(let i=0;i<12;i++){
        const shard=group(head);
        shard.rotation.y=i*Math.PI/6;
        jewel(shard,i%2?crystalColor:glowColor,0,.487,.409,.122,i%2?.49:.34).rotation.x=.93;
      }
      ring(head,gold,0,.77,0,.47).rotation.x=.77;
      jewel(head,glowColor,0,1.22,0,.071,.16);
    }
    batchDetails(head);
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
      if(level>=2)drum(head,metal,0,.045,sign*.315,.151,.048).rotation.x=Math.PI/2;
      if(level===3)box(head,brass,-.087,.144,sign*.34,.375,.177,.104);
    }
    gun.rotation.z=.21;
    if(level===1){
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
      gun.userData.muzzleX=.68;
    }else{
      const bronze=level===2?0xb46b29:0x802b21;
      const length=level===2?1.037:1.17;
      gun.userData.muzzleX=.24+length/2;
      for(let i=0;i<level;i++){
        const tube=group(gun,.24,i===2?.425:.073,i===2?0:i===0?-.205:.205);
        part(tube,barrel,bronze,0,0,0,.197,length,.197).rotation.z=-Math.PI/2;
        gem(tube,iron,-length*.426,0,0,.162);
        for(const x of [-.36,.14,.41]){
          drum(tube,level===3?gold:slate,x*length,0,0,.2,.071).rotation.z=Math.PI/2;
        }
        ring(tube,gold,length/2,0,0,.179).rotation.y=Math.PI/2;
        drum(tube,0x0a101d,length*.42,0,0,.111,.024).rotation.z=Math.PI/2;
      }
    }
  }else{
    ballista(head,gun,level);
  }
  // Keep recoil independent of the rotating carriage during instancing.
  const strings=head.userData.strings||[];
  for(const string of strings){
    string.castShadow=string.receiveShadow=false;
    string.removeFromParent();
  }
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

export function foundation(){
  const root=group();
  box(root,0x615750,0,-.218,0,1.98,.49,1.98);
  box(root,0x918072,0,.037,0,1.87,.064,1.87);
  for(let i=0;i<4;i++){
    const edge=group(root);
    edge.rotation.y=i*Math.PI/2;
    for(let j=0;j<5;j++)box(edge,stone,-.731+j*.362,.065,.906,.353,.087,.156);
    box(edge,slate,.906,.081,.906,.178,.132,.178);
    drum(edge,brass,.906,.161,.906,.053,.044);
  }
  batchDetails(root);
  return root;
}

const dustMaterial=new T.MeshBasicMaterial({color:0xf3dfc4,transparent:true,opacity:.38,depthWrite:false});
export function scaffolding(){
  const root=group();
  for(let i=0;i<4;i++){
    const edge=group(root);
    edge.rotation.y=i*Math.PI/2;
    box(edge,wood,.845,.473,.845,.086,.91,.086);
    box(edge,oak,0,.363,.845,1.74,.102,.074);
    box(edge,walnut,0,.532,.845,1.74,.084,.057).rotation.z=.31;
    box(edge,brass,.845,.883,.845,.103,.084,.103);
  }
  batchDetails(root);
  addConstructionClouds(root);
  return root;
}
function addConstructionClouds(root){
  const dust=new T.InstancedMesh(leafCluster,dustMaterial,16);
  dust.frustumCulled=false;
  root.add(dust);
  root.userData.dust=dust;
}
export function constructionClouds(){
  const root=group();
  addConstructionClouds(root);
  return root;
}
const puff=new T.Object3D();
export function smoke(root,progress){
  const dust=root.userData.dust;
  dust.visible=progress>0;
  if(!dust.visible)return;
  for(let i=0;i<dust.count;i++){
    const t=(progress*3.4+i*.381)%1,a=i*1.73;
    const r=.71+.38*t;
    puff.position.set(Math.sin(a)*r+.28*t*t,.16+1.45*t,Math.cos(a)*r);
    puff.rotation.set(a,t*2,0);
    puff.scale.setScalar(.212*Math.sin(Math.PI*t));
    puff.updateMatrix();
    dust.setMatrixAt(i,puff.matrix);
  }
  dust.instanceMatrix.needsUpdate=true;
}

const glaiveShape=new T.Shape();
glaiveShape.moveTo(.05,-.09);
glaiveShape.quadraticCurveTo(.37,-.18,.57,.025);
glaiveShape.quadraticCurveTo(.39,.012,.29,.175);
glaiveShape.lineTo(.06,.16);
glaiveShape.closePath();
const glaiveEdge=new T.ExtrudeGeometry(glaiveShape,{depth:.035,bevelEnabled:true,bevelThickness:.016,bevelSize:.013,bevelSegments:1,curveSegments:8});
glaiveEdge.rotateX(-Math.PI/2);
export function glaiveBlade(parent){
  const blade=group(parent);
  for(let i=0;i<3;i++){
    const edge=group(blade);
    edge.rotation.y=i*Math.PI*2/3;
    part(edge,glaiveEdge,gold,0,0,0,1,1,1);
    box(edge,iron,.157,.039,0,.16,.028,.061);
  }
  drum(blade,brass,0,.017,0,.11,.073);
  gem(blade,0x38e5ff,0,.051,0,.056,.032);
  batchDetails(blade);
  return blade;
}
function lookout(head,level,cloth){
  const metal=level===3?gold:brass;
  for(const side of [-1,1]){
    const z=side*.395;
    beam(head,oak,[-.34,0,z],[.29,.27,z],.046);
    beam(head,walnut,[-.39,.26,z],[.31,.26,z],.058);
    for(const x of [-.36,.289]){
      drum(head,oak,x,.133,z,.066,.303);
      drum(head,metal,x,.279,z,.079,.079);
      gem(head,gold,x,.31,z,.047);
    }
    if(level===1)continue;
    drum(head,walnut,-.386,.651,z,.071,1.32);
    beam(head,oak,[-.383,.84,z],[-.042,1.263,z],.046);
    for(const height of [.44,1.16,1.29])drum(head,metal,-.386,height,z,.093,.081);
    const roofSide=group(head,-.383,1.57,0);
    roofSide.rotation.x=side*.54;
    for(let row=0;row<4;row++){
      part(roofSide,cube,cloth,0,.025-row*.014,side*(.094+row*.155),.579,.068,.223,shingles);
    }
    box(roofSide,metal,.294,.012,side*.329,.051,.083,.718);
    box(roofSide,metal,0,-.026,side*.659,.66,.091,.066);
    if(level===3){
      part(head,mantle,cloth,-.399,.801,z,.306,.68,.51).rotation.y=Math.PI/2;
      jewel(head,gold,-.364,.836,z,.042,.18,.107);
      part(head,horn,gold,-.157,1.202,side*.54,.079,.298,.086).rotation.x=side*.49;
      const pennant=group(head,.091,.026,side*.48);
      pennant.rotation.y=side<0?Math.PI:0;
      box(pennant,cloth,0,0,0,.309,.456,.039);
      jewel(pennant,gold,0,-.129,0,.17,.238,.029);
      jewel(pennant,cloth,0,-.105,.024,.15,.218,.022);
      jewel(pennant,gold,0,.019,.052,.052,.106,.031);
    }
  }
  if(level>=2){
    beam(head,metal,[-.702,1.602,0],[-.032,1.602,0],.054);
    jewel(head,level===3?0x38e5ff:gold,-.042,1.54,0,.072,.129);
  }
}

function mannedTower(root,type,level){
  const sniper=type==='sniper';
  const cloth=(sniper?[0x697442,0x1b7441,0x214fab]:[0x128f89,0x195ad9,0x792bc1])[level-1];
  const accent=level===3?gold:brass;
  drum(root,slate,0,.07,0,.56,.14);
  drum(root,stone,0,.20,0,.49,.19);
  drum(root,sniper?wood:stone,0,.43,0,.414,.53);
  drum(root,iron,0,.30,0,.471,.055);
  ring(root,accent,0,.142,0,.51).rotation.x=Math.PI/2;
  for(let i=0;i<8;i++){
    const brace=group(root);
    brace.rotation.y=i*Math.PI/4;
    if(i%2===0){
      box(brace,oak,0,.439,.42,.118,.48,.14).rotation.x=-.17;
      for(const y of [.305,.57]){
        box(brace,iron,0,y,.46,.17,.088,.146);
        gem(brace,accent,0,y,.539,.028);
      }
    }else{
      box(brace,cloth,0,.46,.416,.255,.27,.04);
      for(const side of [-1,1])box(brace,accent,side*.113,.46,.443,.013,.276,.022);
      jewel(brace,accent,0,.474,.459,.052,.081,.022);
    }
    if(level>=2){
      box(brace,iron,0,.665,.467,.163,.13,.16);
      box(brace,accent,0,.711,.503,.159,.038,.12);
    }
    if(level===3){
      box(brace,slate,0,.205,.515,.177,.13,.093);
      jewel(brace,accent,0,.218,.572,.038,.065,.026);
    }
  }
  drum(root,walnut,0,.731,0,.535,.104);
  for(let i=-3;i<=3;i++){
    const z=i*.126;
    box(root,i%2?oak:walnut,0,.79,z,2*Math.sqrt(.237-z*z),.039,.122);
  }
  ring(root,accent,0,.793,0,.527).rotation.x=Math.PI/2;
  for(let i=0;i<4;i++){
    const bay=group(root);
    bay.rotation.y=i*Math.PI/2;
    if(sniper){
      for(const side of [-1,1]){
        beam(bay,oak,[side*.273,.21,.382],[-side*.273,.671,.382],.046);
        drum(bay,walnut,side*.332,.426,.332,.083,.707);
        drum(bay,accent,side*.332,.717,.332,.096,.089);
      }
    }else{
      box(bay,cloth,0,.528,.476,.301,.379,.062);
      jewel(bay,accent,0,.451,.492,.167,.237,.022);
      jewel(bay,cloth,0,.454,.509,.137,.189,.022);
      jewel(bay,level===3?0xff9dfb:gold,0,.479,.529,.061,.094,.017);
    }
  }
  batchDetails(root);

  const head=group(root,0,.8,0);
  head.rotation.y=-.61;
  root.userData.head=head;
  if(sniper){
    lookout(head,level,cloth);
    batchDetails(head);
  }
  const operator=character(type,cloth,false,false,level);
  operator.position.x=-.078;
  operator.rotation.y=Math.PI/2;
  operator.scale.setScalar(.76+level*.035);
  const {body,arms,legs}=operator.userData;
  for(const limb of [...arms,...legs])limb.removeFromParent();
  batchDetails(body);
  body.add(...arms,...legs);
  for(const limb of [...arms,...legs])batchDetails(limb);
  arms[0].rotation.set(sniper?-1.27:-.72,0,.36);
  arms[1].rotation.set(-1.16,0,-.23);
  legs[0].rotation.x=.21;
  legs[1].rotation.x=-.21;
  head.add(operator);
  root.userData.operator=operator;
  const gun=group(head,0,.148,0);
  root.userData.gun=gun;
  if(sniper){
    box(gun,walnut,.03,.391,.015,.55,.12,.117);
    box(gun,iron,.273,.403,.015,.4,.11,.105);
    const muzzleX=.85+level*.08;
    gun.userData.muzzleX=muzzleX;
    const rifle=[slate,0xb3cedd,gold][level-1];
    drum(gun,rifle,.54+level*.04,.417,.015,.051+level*.012,.58+level*.08).rotation.z=Math.PI/2;
    drum(gun,level===3?gold:brass,muzzleX,.417,.015,.077,.135).rotation.z=Math.PI/2;
    drum(gun,iron,.369,.55,.015,.06,.29+level*.04).rotation.z=Math.PI/2;
    gem(gun,0x38e5ff,.535+level*.02,.55,.015,.049,.05,.05);
    for(const x of [.215,.465,.66]){
      ring(gun,accent,x,.417,.015,.056).rotation.y=Math.PI/2;
      gem(gun,brass,x,.438,.068,.02);
    }
    for(const x of [.28,.48]){
      box(gun,iron,x,.49,.015,.048,.11,.09);
      drum(gun,accent,x,.548,.015,.069,.035).rotation.z=Math.PI/2;
    }
    if(level>=2){
      box(gun,brass,.22,.379,0,.21,.101,.138);
      for(let i=0;i<4;i++)box(gun,slate,.34+i*.055,.393,.074,.029,.063,.023);
    }
    if(level===3){
      drum(gun,iron,muzzleX-.083,.417,.015,.116,.252).rotation.z=Math.PI/2;
      ring(gun,gold,muzzleX+.062,.417,.015,.113).rotation.y=Math.PI/2;
      for(const side of [-1,1]){
        beam(gun,gold,[.302,.427,side*.112],[.895,.427,side*.112],.039);
        jewel(gun,0x38e5ff,.523,.429,side*.143,.079,.075,.032);
      }
    }
    batchDetails(gun);
  }else{
    const blade=glaiveBlade(gun);
    blade.position.set(.29,.411,.2);
    blade.scale.setScalar(.67+level*.12);
    blade.rotation.set(.71,-.25,.12);
    if(level>=2){
      const satellites=group(root,0,1.451,0);
      root.userData.satellites=satellites;
      for(let i=0;i<level;i++){
        const pivot=group(satellites);
        pivot.rotation.y=i*2*Math.PI/level;
        const blade=glaiveBlade(pivot);
        blade.position.set(.657,0,0);
        blade.scale.setScalar(.386);
        blade.rotation.z=.51;
      }
    }
  }
}
function auraTower(root,aura,level){
  const color=auraTypes[aura]?.color??0xb399ee;
  const light=aura==='damage'?0x38e5ff:aura==='speed'?0xffdc7a:aura==='precision'?0xffa8fa:0xe9bdff;
  const tier=level-1;
  const metal=[brass,brass,0xbddbed,gold][tier];
  drum(root,slate,0,.09,0,.64,.18);
  drum(root,stone,0,.20,0,.55,.11);
  drum(root,0x494264,0,.34,0,.50,.22);
  drum(root,brass,0,.458,0,.53,.045);
  ring(root,gold,0,.193,0,.581).rotation.x=Math.PI/2;
  drum(root,tier===3?iron:stone,0,.665,0,.273,.43);
  drum(root,iron,0,.845,0,.329,.105);
  ring(root,brass,0,.891,0,.326).rotation.x=Math.PI/2;
  jewel(root,light,0,.92,0,.146,.21);
  for(let i=0;i<9;i++){
    const panel=group(root);
    panel.rotation.y=i*Math.PI*2/9;
    box(panel,tier===3?color:iron,0,.335,.493,.238,.139,.045);
    jewel(panel,color,0,.341,.527,.041,.061,.022);
    for(const side of [-1,1])gem(panel,brass,side*.086,.344,.527,.018);
  }
  for(let i=0;i<3;i++){
    const column=group(root);
    column.rotation.y=i*Math.PI*2/3;
    box(column,slate,0,.5,.42,.216,.40,.187).rotation.x=-.18;
    beam(column,brass,[0,.43,.504],[0,.74,.463],.027);
    gem(column,gold,0,.737,.466,.056);
    jewel(column,color,0,.77,.487,.082,.179,.069);
    if(aura&&aura!=='precision'&&tier===1){
      part(column,horn,gold,0,.69,.426,.116,.536,.122).rotation.x=-.32;
    }else if(aura==='damage'&&tier>=2){
      jewel(column,color,0,.927,.418,.158,.438,.14).rotation.x=.36;
      jewel(column,light,0,1.10,.381,.074,.24,.081).rotation.x=.36;
      ring(column,brass,0,.87,.442,.132).rotation.x=Math.PI/2;
    }else if(aura==='speed'&&tier>=2){
      part(column,horn,gold,0,.737,.49,.108,.467,.13).rotation.set(-.41,Math.PI/2,-.41);
      part(column,horn,light,0,.818,.463,.064,.29,.084).rotation.set(-.48,Math.PI/2,-.44);
    }else if(!aura){
      part(column,horn,0x695982,0,.706,.46,.102,.365,.113).rotation.y=-Math.PI/2;
      gem(column,brass,0,.947,.311,.051);
    }
  }
  if(tier>=2){
    ring(root,metal,0,.58,0,.535).rotation.x=Math.PI/2;
    for(const side of [-1,1]){
      if(aura==='speed'){
        for(let wing=0;wing<tier-1;wing++){
          for(let i=0;i<5;i++){
            const quill=group(root,side*.294,1.06+.231*wing,.085);
            quill.rotation.z=-side*(.51+i*.263);
            part(quill,feather,i%2?gold:0xffdc7a,0,.045,0,.094,.724-.056*i,.112);
          }
        }
      }else if(aura==='precision'){
        part(root,horn,metal,side*.428,.64,0,.128,.956,.159).rotation.set(0,side>0?Math.PI:0,side*.28);
        jewel(root,color,side*.548,.943,.137,.079,.166,.078);
      }else{
        jewel(root,color,side*.459,1.14,0,.155,.57,.148).rotation.z=-side*.32;
        ring(root,metal,side*.47,1.113,0,.162).rotation.x=Math.PI/2;
      }
    }
  }
  if(tier===3){
    for(let i=0;i<8;i++){
      const crown=group(root);
      crown.rotation.y=i*Math.PI/4;
      part(crown,horn,gold,0,.44,.464,.131,.481,.117).rotation.x=.47;
      jewel(crown,color,0,.58,.622,.091,.162,.052);
      if(aura==='damage')jewel(crown,light,0,1.18,.58,.099,.421).rotation.x=.54;
    }
  }
  batchDetails(root);
  const orbit=group(root,0,1.23+Math.max(0,tier-1)*.141,0);
  orbit.userData.height=orbit.position.y;
  orbit.scale.setScalar(tier===3?1.37:tier===2?1.17:1);
  root.userData.orbit=orbit;
  if(aura==='precision'){
    jewel(orbit,color,0,0,0,.203,.305,.203);
    ring(orbit,gold,0,0,0,.405).rotation.x=-.51;
    const sight=group(orbit);
    sight.rotation.x=-.51;
    for(let i=0;i<4;i++){
      const mark=group(sight);
      mark.rotation.z=i*Math.PI/2;
      jewel(mark,gold,0,.393,0,tier===3?.093:.054,tier===3?.238:.133,.051);
    }
  }else{
    gem(orbit,color,0,0,0,.26,.265,.26);
    ring(orbit,metal,0,0,0,.36).rotation.x=1.07;
    ring(orbit,light,0,0,0,.39).rotation.set(aura==='speed'?1.49:-.99,.35,0);
  }
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3;
    gem(orbit,gold,Math.cos(a)*.356,0,Math.sin(a)*.356,.035);
  }
  batchDetails(orbit);
  const runes=group(root,0,1.21,0);
  root.userData.runes=runes;
  for(let i=0;i<(aura?8:4);i++){
    const a=i*Math.PI/(aura?4:2);
    jewel(runes,light,.57*Math.sin(a),.126*Math.sin(a*2),.57*Math.cos(a),.035,.055,.031);
  }
  batchDetails(runes);
}

// Curved castings and living branches share geometry across all placements.
function casting(points,radius){
  const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
  return new T.TubeGeometry(path,16,radius,8);
}
const siphon=casting([[.31,.36,0],[.56,.39,0],[.61,.68,0],[.51,.78,0],[.38,.75,0]],.058);
const feed=casting([[-.26,.22,0],[-.46,.19,.04],[-.49,-.09,.1],[-.26,-.18,.12],[.14,-.1,.04],[.24,.01,0]],.038);
const vine=casting([[.62,.09,0],[.31,.25,.1],[.18,.58,.13],[.38,.93,0],[.42,1.19,-.14],[.28,1.41,-.2]],.101);
const rootWood=turned([[0,0],[.49,.05],[.34,.32],[.26,.51],[.21,.69],[.3,.83],[0,.89]],12);
const kettle=turned([[0,.21],[.32,.21],[.48,.39],[.5,.57],[.42,.78],[.51,.83],[.51,.9],[.42,.9],[.4,.76],[0,.74]]);
const flask=turned([[0,0],[.59,.04],[.94,.2],[1,.38],[.87,.59],[.37,.76],[.35,.96],[0,.96]]);
const boiler=turned([[0,0],[.84,0],[1,.17],[1,.74],[.9,.87],[.65,.96],[0,1]]);
const dragonJaw=sculpt([[0,0,0,0],[.05,.16,.15,0],[.19,.235,.205,.024],
  [.31,.2,.184,.018],[.43,.145,.109,-.02],[.55,.184,.127,-.02],[.59,.144,.102,-.02],[.59,0,0,0]]);
const finShape=new T.Shape();
finShape.moveTo(0,0);
finShape.quadraticCurveTo(.18,.31,.64,.44);
finShape.quadraticCurveTo(.39,.23,.55,-.04);
finShape.quadraticCurveTo(.35,.1,.31,-.18);
finShape.quadraticCurveTo(.2,-.04,0,-.22);
finShape.closePath();
const dragonFin=new T.ExtrudeGeometry(finShape,{depth:.03,bevelThickness:.009,bevelSize:.01,bevelSegments:1,curveSegments:6});

function decoratedPlinth(root,level,color){
  const casing=[walnut,slate,iron][level-1];
  const edge=[brass,0xb6d5e9,gold][level-1];
  drum(root,slate,0,.068,0,.61,.136);
  drum(root,stone,0,.176,0,.54,.117);
  drum(root,casing,0,.39,0,.44,.4);
  for(const h of [.23,.55]){
    drum(root,iron,0,h,0,.505,.074);
    ring(root,edge,0,h+.019,0,.505).rotation.x=Math.PI/2;
  }
  for(let i=0;i<10;i++){
    const panel=group(root);
    panel.rotation.y=i*Math.PI/5;
    box(panel,color,0,.387,.44,.241,.26,.033);
    box(panel,edge,.141,.39,.439,.043,.386,.067).rotation.x=-.18;
    jewel(panel,edge,0,.39,.471,.069,.106,.031);
    gem(panel,edge,0,.175,.539,.024);
    if(level>=2&&i%2===0){
      box(panel,casing,0,.18,.542,.21,.266,.136).rotation.x=-.32;
      jewel(panel,color,0,.2,.616,.068,.106,.039);
      if(level===3)part(panel,horn,gold,0,.26,.546,.086,.327,.098).rotation.x=.52;
    }
  }
}

function leafSpray(parent,color,x,y,z,size){
  const spray=group(parent,x,y,z);
  spray.scale.setScalar(size);
  for(let i=0;i<5;i++){
    const stem=group(spray);
    stem.rotation.y=(i-2)*.74;
    part(stem,feather,color,0,0,0,.102,.298-i%2*.061,.052).rotation.z=-1.21-i%2*.62;
  }
}

function elderTree(root,level){
  const leaf=[0x589a2b,0xed8c17,0xb81630][level-1];
  const light=[0xbbff44,0xffdc7a,0xff5128][level-1];
  const bark=[walnut,wood,0x452233][level-1];
  drum(root,slate,0,.067,0,.59,.134);
  part(root,rootWood,bark,0,.06,0,1,1,1);
  drum(root,level===3?0x8d1b29:level===2?blue:0x255d34,0,.32,0,.416,.393);
  for(const height of [.149,.493])drum(root,brass,0,height,0,.449,.055);
  for(let i=0;i<6;i++){
    const limb=group(root);
    limb.rotation.y=i*Math.PI/3;
    part(limb,vine,bark,0,0,0,1,1,1);
    part(limb,vine,oak,0,.017,0,.93,.99,.68);
    jewel(limb,gold,.411,.306,-.117,.048,.115,.069).rotation.y=.31;
    leafSpray(limb,leaf,.431,.174,.095,.71);
    part(limb,horn,level===3?gold:oak,.36,.94,-.012,.095,.42,.083).rotation.z=-.62;
    leafSpray(limb,leaf,.417,1.16,.021,1);
    leafSpray(limb,i%2?leaf:light,.378,1.24,-.115,.76);
    if(level>=2){
      part(limb,horn,level===3?gold:oak,.35,1.22,-.12,.081,.49,.081).rotation.z=-.39;
      leafSpray(limb,leaf,.521,1.426,-.124,1.08);
    }
    if(level===3)part(limb,horn,gold,.568,1.375,-.13,.092,.492,.106).rotation.z=-.09;
  }
  for(const side of [-1,1]){
    gem(root,iron,side*.111,.619,.228,.115,.075,.072);
    gem(root,light,side*.109,.611,.286,.078,.041,.041).rotation.z=side*.35;
  }
  batchDetails(root);
  const seed=group(root,0,1.29+.13*level,0);
  root.userData.seed=seed;
  jewel(seed,light,0,0,0,.188+.035*level,.29+.043*level);
  ring(seed,gold,0,0,0,.266+.036*level).rotation.x=1.1;
}

function acidVat(root,level){
  const acid=[0x28efc8,0x4cffe3,0x8eff9e][level-1];
  const rim=[brass,0xb6d5e9,gold][level-1];
  drum(root,slate,0,.084,0,.604,.168);
  drum(root,stone,0,.185,0,.527,.099);
  part(root,kettle,[0x965733,slate,iron][level-1],0,0,0,1,1,1);
  for(const [y,r] of [[.25,.393],[.475,.5],[.81,.48],[.893,.496]]){
    ring(root,rim,0,y,0,r).rotation.x=Math.PI/2;
  }
  for(let i=0;i<8;i++){
    const pipe=group(root);
    pipe.rotation.y=(i+1)*Math.PI/4;
    if(i%2===0){
      part(pipe,siphon,brass,0,0,0,1,1,1);
      for(const y of [.47,.59])drum(pipe,iron,.611,y,0,.079,.046);
      drum(pipe,acid,.611,.53,0,.061,.082);
      drum(pipe,brass,.536,.233,0,.084,.29);
      drum(pipe,iron,.536,.227,0,.099,.067);
    }else{
      gem(pipe,rim,.49,.56,0,.038);
      if(i!==5||level===1){
        box(pipe,iron,.475,.523,0,.07,.373,.216);
        jewel(pipe,rim,.519,.526,0,.053,.162,.105);
        jewel(pipe,acid,.554,.526,0,.038,.106,.069);
      }
      if(level===3)part(pipe,horn,gold,.47,.81,0,.086,.41,.08).rotation.z=-.48;
    }
  }
  if(level>=2){
    for(const x of level===2?[-.32,.32]:[-.34,0,.34]){
      const top=x===0?1.61:level===3?1.39:1.23;
      const stack=group(root,x,0,-.35);
      stack.rotation.z=-x*.39;
      drum(stack,iron,0,(top+.37)/2,0,.103,top-.37);
      for(const y of [.74,top-.17,top])drum(stack,rim,0,y,0,.129,.068);
      drum(stack,acid,0,top+.036,0,.091,.018);
      jewel(stack,acid,0,top+.123,0,.048,.105);
    }
    const skull=group(root,0,.658,.473);
    skull.scale.setScalar(level===3?1.18:.92);
    const bone=level===3?gold:trim;
    gem(skull,bone,0,0,0,.245,.235,.145);
    for(const side of [-1,1]){
      gem(skull,iron,side*.093,.01,.122,.075,.075,.041);
      gem(skull,acid,side*.094,.007,.156,.032);
      box(skull,bone,side*.059,-.181,.069,.091,.136,.076);
      if(level===3)part(skull,horn,gold,side*.173,.115,0,.069,.308,.079).rotation.z=-side*.41;
    }
    jewel(skull,iron,0,-.081,.145,.027,.055,.023);
  }
  gem(root,acid,0,.862,0,.439,.043,.439);
  batchDetails(root);
  const foam=group(root,0,.89,0);
  root.userData.foam=foam;
  for(let i=0;i<12;i++){
    const radius=.09+(i%4)*.062;
    gem(foam,i%3?acid:0xd3ffbd,radius*Math.cos(i*2.4),0,radius*Math.sin(i*2.4),.045+i%3*.026);
  }
}

function venomBattery(head,level){
  const acid=0xb4fe2c;
  for(let i=0;i<level;i++){
    const z=(i-(level-1)/2)*(level===2?.407:.358);
    const bottle=group(head,-.239,-.08,z);
    const size=level===1?.276:level===2?.212:.186;
    const height=i===1&&level===3?.91:.69;
    part(bottle,flask,acid,0,0,0,size,height,size);
    drum(bottle,walnut,0,height,0,size*.32,.113);
    for(const [y,r] of [[.16,.94],[.84,.43],[.954,.42]]){
      drum(bottle,brass,0,height*y,0,size*r,.059);
    }
    gem(bottle,0xf4ffab,.071,height*.54,size*.808,.033,.074,.033);
    ring(bottle,brass,0,height*.276,0,size*.986).rotation.x=Math.PI/2;
    const pipe=group(head,0,0,z);
    part(pipe,feed,brass,0,.08,0,1,1,1);
    const end=.72+.067*level;
    beam(pipe,iron,[.01,.032,0],[end,.032,0],.08);
    beam(pipe,acid,[.1,.089,0],[end-.074,.089,0],.035);
    for(const x of [.11,.29,end-.16,end]){
      drum(pipe,brass,x,.032,0,.103,.072).rotation.z=Math.PI/2;
    }
    drum(pipe,iron,end+.037,.032,0,.067,.012).rotation.z=Math.PI/2;
    if(level===3){
      part(pipe,horn,gold,end-.155,.101,0,.073,.252,.071).rotation.z=-1.15;
      jewel(pipe,acid,end-.11,.154,0,.04,.064);
    }
  }
}

function dragonFurnace(head,level){
  head.userData.muzzleX=[.69,.61,.87][level-1];
  for(const side of [-1,1]){
    const tank=group(head,-.28,-.27,side*.265);
    part(tank,boiler,0xb82917,0,0,0,.178,.693,.178);
    for(const y of [.102,.456,.605])drum(tank,brass,0,y,0,y>.5?.15:.188,.058);
    drum(tank,iron,0,.72,0,.074,.094);
    part(tank,feed,brass,.32,.255,0,1,1,1);
    if(level===3){
      const wing=group(head,-.134,.336,side*.259);
      wing.rotation.set(side*1.04,-side*1.81,0,'YXZ');
      part(wing,dragonFin,0xb31919,0,0,0,1,1,1);
      beam(wing,gold,[0,0,0],[.61,.44,.014],.036);
      beam(wing,brass,[.17,.12,0],[.31,-.17,0],.027);
    }
  }
  for(const z of level===2?[-.227,.227]:[0]){
    const dragon=group(head,.023,0,z);
    dragon.scale.setScalar([1.1,.96,1.39][level-1]);
    const metal=level===3?gold:brass;
    part(dragon,dragonJaw,metal,0,0,0,1,1,1).rotation.set(Math.PI/2,0,-Math.PI/2);
    gem(dragon,iron,.274,-.08,0,.31,.124,.191);
    beam(dragon,iron,[.427,0,0],[.603,0,0],.126);
    ring(dragon,metal,.601,0,0,.139).rotation.y=Math.PI/2;
    gem(dragon,0xff8124,.609,0,0,.06,.094,.094);
    for(const side of [-1,1]){
      const fin=group(dragon,.136,.102,side*.126);
      fin.rotation.x=side*.42;
      part(fin,horn,iron,0,0,0,.088,.342,.088).rotation.z=.96;
      gem(dragon,iron,.302,.134,side*.157,.111,.075,.079);
      gem(dragon,0xff8124,.326,.168,side*.194,.076,.048,.049);
      beam(dragon,metal,[.158,.226,side*.171],[.399,.167,side*.136],.038);
      gem(dragon,iron,.512,.109,side*.073,.042,.03,.032);
      for(let i=0;i<3;i++)cone(dragon,trim,.32+.078*i,-.063,side*.139,.035,.11).rotation.z=Math.PI;
    }
    for(let i=0;i<3;i++)jewel(dragon,0xca3016,.04+i*.084,.218,0,.062,.18-.032*i).rotation.z=.49;
    part(dragon,feather,0xff8124,.611,0,0,.085,.222,.081).rotation.z=-Math.PI/2;
    part(dragon,feather,0xffdc7a,.655,.029,0,.063,.144,.061).rotation.z=-1.26;
  }
}

function prismLance(head,level){
  head.userData.muzzleX=.81;
  const light=[0x38e5ff,0x558dff,0xc66aff][level-1];
  const edge=[brass,0xc3eaff,gold][level-1];
  gem(head,iron,-.19,0,0,.329,.292,.292);
  for(const x of [-.31,-.166]){
    ring(head,edge,x,0,0,.294).rotation.y=Math.PI/2;
  }
  jewel(head,light,-.229,.277,0,.094,.116,.078);
  jewel(head,light,.239,0,0,.205,.62,.205).rotation.z=-Math.PI/2;
  jewel(head,0xd5faff,.408,0,0,.107,.477,.107).rotation.z=-Math.PI/2;
  for(let i=0;i<level;i++){
    const x=.079+i*.224;
    const r=.393-i*.044;
    ring(head,edge,x,0,0,r).rotation.y=Math.PI/2;
    ring(head,light,x+.044,0,0,r*.91).rotation.y=Math.PI/2;
    for(let j=0;j<6;j++){
      const pivot=group(head,x,0,0);
      pivot.rotation.x=j*Math.PI/3;
      jewel(pivot,edge,0,r,0,.046,.092,.047);
    }
  }
  for(const side of [-1,1]){
    beam(head,edge,[-.23,-.08,side*.24],[.09,0,side*.391],.051);
    gem(head,light,-.19,0,side*.307,.143,.143,.053);
    ring(head,edge,-.19,0,side*.345,.151);
    if(level>=2){
      for(let j=0;j<level-1;j++){
        const fin=group(head,-.235,.04+j*.14,side*.233);
        fin.rotation.set(side*.33,-side*(2.19+j*.38),0);
        jewel(fin,light,.245,0,0,.102,.415,.136).rotation.z=-1.21;
        beam(fin,edge,[-.08,-.067,0],[.49,.122,0],.038);
      }
    }
  }
}

function effectTower(root,type,level){
  if(type==='roots')return elderTree(root,level);
  if(type==='corrosion')return acidVat(root,level);
  const paint={poison:[0x68298c,0x9127ba,0x3c1264],flame:[0xa82319,0xdf4017,0x7c1528],beam:[blue,0x1944aa,0x603cac]};
  decoratedPlinth(root,level,paint[type][level-1]);
  drum(root,slate,0,.656,0,.323,.159);
  drum(root,brass,0,.739,0,.355,.045);
  batchDetails(root);
  const head=group(root,0,1.023,0);
  root.userData.head=head;
  head.rotation.y=-.6;
  drum(head,iron,0,-.202,0,.318,.163);
  ring(head,brass,0,-.157,0,.318).rotation.x=Math.PI/2;
  if(type==='poison')venomBattery(head,level);
  if(type==='beam')prismLance(head,level);
  if(type==='flame')dragonFurnace(head,level);
  batchDetails(head);
}

export function building(type,level=1,aura){
  const root=group();
  if(type==='trade'){
    box(root,slate,0,.07,0,1.17,.14,1.08);
    box(root,walnut,0,.43,-.29,.92,.62,.18);
    for(const x of [-.45,.45])for(const z of [-.36,.36])box(root,oak,x,.49,z,.09,.86,.09);
    box(root,oak,0,.34,.28,.95,.10,.32);
    for(let i=0;i<7;i++){
      const stripe=box(root,i%2?0xf1d2a1:0x235b70,(i-3)*.159,.83,.25,.161,.057,.88);
      stripe.rotation.x=.24;
    }
    beam(root,trim,[-.55,.93,-.17],[.55,.93,-.17],.09);
    box(root,walnut,0,1.025,-.13,.4,.175,.078);
    drum(root,gold,0,1.02,-.082,.068,.026).rotation.x=Math.PI/2;
    for(const [x,z] of [[-.31,.38],[.3,.25]]){
      box(root,wood,x,.47,z,.22,.16,.167);
      box(root,brass,x,.49,z+.087,.07,.08,.025);
    }
    for(let i=0;i<4;i++)drum(root,gold,.04+i*.041,.405+i*.014,.38,.07,.035);
  }else if(type==='forge'){
    const roofColors=[[0xbd3e21,0xe45828],[0x294d72,0x437dae],[0x65275a,0x985082]][Math.min(level,3)-1];
    box(root,stone,0,.34,0,.82,.68,.79);
    for(const sign of [-1,1]){
      box(root,wood,sign*.361,.34,.396,.085,.69,.079);
      for(let i=0;i<5;i++){
        box(root,roofColors[i%2],sign*(.055+i*.108),.963-i*.066,0,.175,.098,1.02).rotation.z=-sign*.43;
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
    if(level>=2){
      box(root,slate,-.29,1.02,-.18,.26,.84,.27);
      box(root,brass,-.29,1.46,-.18,.33,.1,.34);
      gem(root,0xff8124,-.29,1.52,-.18,.09);
    }
    if(level>=3){
      arch(root,.21,.29,.58);
      box(root,gold,0,.64,.56,.63,.11,.1);
      drum(root,iron,0,1.19,-.2,.22,.56);
      gem(root,0xffa725,0,1.52,-.2,.15);
    }
  }else if(type==='works'){
    const roofColors=[[0x237369,0x2a8877],[0x28477c,0x466bad],[0x732841,0xa83d55]][level-1];
    box(root,slate,0,.06,0,1.04,.12,1.02);
    box(root,stone,0,.40,0,.87,.68,.82);
    box(root,walnut,0,.68,0,.96,.12,.90);
    for(const side of [-1,1]){
      for(const z of [-.41,.41])box(root,oak,side*.39,.42,z,.115,.68,.114);
      for(let i=0;i<5;i++){
        box(root,roofColors[i%2],side*(.062+i*.105),1.05-i*.079,0,.19,.09,1.03).rotation.z=-side*.59;
      }
      box(root,trim,side*.34,.48,.431,.203,.235,.055);
      box(root,0x234857,side*.34,.48,.46,.14,.178,.024);
      box(root,brass,side*.34,.48,.477,.016,.164,.018);
      drum(root,brass,side*.23,.28,.527,.049,.11);
      gem(root,0xffdc7a,side*.23,.334,.527,.037,.066);
    }
    arch(root,.19,.52,.444);
    box(root,walnut,0,.338,.446,.294,.456,.055);
    gem(root,brass,.103,.341,.48,.025);
    box(root,oak,0,1.085,0,.082,.081,1.11);
    box(root,wood,-.23,.94,-.14,.168,.49,.161);
    box(root,trim,-.23,1.19,-.16,.202,.085,.194);
    box(root,oak,.30,.208,.62,.399,.075,.242);
    for(const x of [.147,.455])box(root,wood,x,.116,.62,.055,.181,.066);
    box(root,0xdce5b8,.265,.252,.626,.226,.022,.144).rotation.y=-.19;
    beam(root,trim,[.179,.263,.565],[.156,.263,.69],.018);
    beam(root,trim,[.374,.263,.558],[.350,.263,.692],.018);
    if(level>=2){
      for(const x of [-.43,.43]){
        drum(root,stone,x,.56,-.32,.17,1.1);
        crown(root,roofColors[1],x,1.2,-.32,.28,.36,.28);
      }
    }
    if(level>=3){
      box(root,trim,0,1.1,-.2,.47,.59,.48);
      crown(root,roofColors[1],0,1.47,-.2,.4,.45,.4);
      jewel(root,gold,0,1.71,-.2,.105,.2);
    }
  }else if(type==='academy'){
    box(root,slate,0,.07,0,1.14,.14,1.08);
    box(root,stone,0,.45,0,.97,.67,.9);
    arch(root,.208,.28,.475);
    part(root,roof,0x635092,0,.78,0,.625,.53,.585,shingles);
    for(const side of [-1,1]){
      drum(root,stone,side*.449,.44,.44,.088,.69);
      drum(root,brass,side*.449,.78,.44,.119,.064);
      box(root,0x5445a1,side*.335,.526,.47,.164,.269,.033);
      jewel(root,gold,side*.335,.54,.50,.044,.094,.025);
      ring(root,brass,side*.371,.856,.399,.074);
    }
    jewel(root,0xb194ff,0,1.36,0,.081,.19);
    if(level>=2){
      for(const side of [-1,1]){
        const x=side*.48,h=level===3?1.15:.92;
        box(root,stone,x,h*.5,-.22,.30,h,.40);
        part(root,roof,0x635092,x,h,-.22,.25,.40,.30,shingles);
        jewel(root,gold,x,h+.43,-.22,.048,.105);
        box(root,level===3?blue:0x5445a1,x,h-.24,-.005,.16,.28,.02);
        jewel(root,gold,x,h-.24,.015,.044,.072,.025);
      }
    }
    if(level===3){
      drum(root,stone,0,1.25,-.08,.24,.60);
      part(root,roof,0x635092,0,1.55,-.08,.34,.53,.34,shingles);
      jewel(root,gold,0,2.09,-.08,.073,.20);
      arch(root,.26,.35,.49);
    }
  }else if(type==='lumber'){
    box(root,slate,0,.066,0,1.14,.132,1.08);
    box(root,walnut,-.14,.389,0,.79,.59,.87);
    part(root,roof,0x49754a,-.14,.682,0,.59,.444,.588,shingles);
    for(const z of [-.422,.425]){
      box(root,oak,-.481,.391,z,.108,.596,.107);
      box(root,oak,.205,.391,z,.109,.596,.107);
      beam(root,wood,[-.49,.17,z],[.194,.62,z],.035);
    }
    const wheel=group(root,.367,.384,.16);
    drum(wheel,slate,0,0,0,.254,.053).rotation.x=Math.PI/2;
    ring(wheel,brass,0,0,.034,.216);
    for(let i=0;i<12;i++){
      const tooth=group(wheel);
      tooth.rotation.z=i*Math.PI/6;
      box(tooth,trim,0,.252,0,.073,.061,.051).rotation.z=.38;
    }
    gem(wheel,brass,0,0,.048,.075,.075,.035);
    for(const [x,y] of [[.19,.19],[.39,.19],[.29,.34]]){
      drum(root,wood,x,y,.445,.098,.28).rotation.x=Math.PI/2;
      drum(root,trim,x,y,.594,.081,.019).rotation.x=Math.PI/2;
    }
  }else if(type==='bank'){
    box(root,slate,0,.06,0,1.08,.12,1.07);
    box(root,stone,0,.44,0,.94,.77,.86);
    box(root,trim,0,.85,0,1.06,.13,.99);
    box(root,slate,0,.95,0,.98,.1,.91);
    for(const x of [-.38,.38]){
      box(root,trim,x,.46,.48,.12,.77,.13);
      box(root,brass,x,.76,.49,.16,.10,.16);
    }
    box(root,iron,0,.38,.45,.43,.52,.11);
    drum(root,brass,0,.42,.52,.13,.036).rotation.x=Math.PI/2;
    drum(root,iron,0,.42,.548,.068,.028).rotation.x=Math.PI/2;
    box(root,brass,0,.42,.573,.014,.118,.026).rotation.z=.55;
    box(root,brass,0,.42,.573,.118,.014,.026).rotation.z=.55;
    drum(root,gold,0,.99,.43,.145,.053).rotation.x=Math.PI/2;
    box(root,brass,0,.99,.465,.042,.15,.017);
  }else if(type==='research'){
    box(root,slate,0,.06,0,1.04,.12,1.02);
    box(root,stone,0,.34,0,.91,.57,.85);
    box(root,trim,0,.65,0,.99,.12,.91);
    const roofColor=[0x394478,0x176f84,0x562c89,0x9b6025][level-1];
    crown(root,roofColor,0,.77,-.04,.68,.41,.62);
    for(const x of [-.32,.32]){
      box(root,slate,x,.41,.43,.2,.23,.055);
      box(root,0x7dc6cf,x,.41,.466,.13,.15,.025);
    }
    box(root,walnut,0,.27,.436,.224,.43,.056);
    gem(root,brass,.067,.27,.47,.025);
    beam(root,iron,[0,.91,-.04],[.24,1.24,.25],.037);
    beam(root,brass,[-.026,1.10,.04],[.26,1.26,.29],.087);
    gem(root,0x86e1e8,.27,1.27,.30,.06);
    if(level>=2){
      for(const x of [-.45,.45]){
        drum(root,slate,x,.31,-.23,.14,.6);
        crown(root,roofColor,x,.7,-.23,.24,.25,.24);
        gem(root,0x86e1e8,x,.87,-.23,.055);
      }
    }
    if(level>=3){
      drum(root,brass,0,1.03,-.14,.21,.44);
      ring(root,0x86e1e8,0,1.31,-.14,.22,.036).rotation.x=Math.PI/2;
      gem(root,0x7bc5ff,0,1.42,-.14,.16);
    }
    if(level>=4){
      for(const x of [-.38,.38]){
        drum(root,gold,x,.82,-.23,.09,.25);
        gem(root,0xc6aaff,x,1.03,-.23,.1);
      }
      ring(root,gold,0,1.5,-.14,.27,.039).rotation.x=Math.PI/2;
      gem(root,0xf3d5ff,0,1.72,-.14,.13);
    }
  }else if(type==='glaive'||type==='sniper')mannedTower(root,type,level);
  else if(type==='aura')auraTower(root,aura,level);
  else if(['poison','flame','beam','roots','corrosion'].includes(type))effectTower(root,type,level);
  else turret(root,type,level);
  if(!isTower(type))batchDetails(root);
  return root;
}

// Elliptical cross sections allow a tapered jaw, curved snout and arched back.
function sculpt(rows,sides=16){
  const positions=[],uv=[],faces=[];
  rows.forEach(([y,w,d,z],i)=>{
    for(let j=0;j<=sides;j++){
      const a=j*Math.PI*2/sides;
      positions.push(w*Math.sin(a),y,z+d*Math.cos(a));
      uv.push(j/sides,i/(rows.length-1));
      if(i&&j){
        const k=i*(sides+1)+j;
        faces.push(k-sides-2,k-sides-1,k,k-sides-2,k,k-1);
      }
    }
  });
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return geo;
}
const face=sculpt([[0,0,0,.09],[.04,.126,.11,.065],[.13,.196,.185,.033],
  [.24,.215,.204,0],[.33,.19,.18,-.014],[.405,.122,.126,-.02],[.43,0,0,0]]);
const cuirass=sculpt([[0,.19,.138,0],[.05,.204,.154,0],[.16,.173,.147,0],
  [.29,.229,.18,.02],[.36,.247,.16,.009],[.43,.139,.105,0],[.44,0,0,0]]);
const helm=turned([[0,0],[.94,0],[1,.08],[.94,.19],[.9,.52],[.74,.76],[.46,.93],[0,1]]);
const beard=sculpt([[0,0,0,.04],[.04,.083,.055,.021],[.153,.159,.114,0],[.245,.19,.09,-.024],[.28,0,0,0]]);
const beast=sculpt([[0,0,0,0],[.08,.127,.096,.022],[.28,.162,.133,.053],
  [.51,.14,.123,.039],[.71,.213,.208,0],[.88,.195,.198,-.024],[1,0,0,-.06]]);
const wingSkin=new T.PlaneGeometry(1,1,18,8);
const web=wingSkin.attributes.position;
for(let i=0;i<web.count;i++){
  const u=web.getX(i)+.5,v=web.getY(i)+.5;
  const span=.24+.51*Math.sin(u*Math.PI)-.16*u;
  web.setXYZ(i,u,.21*Math.sin(Math.PI*u)-.07*v,.18-.29*u*u-v*(span-.12*Math.abs(Math.sin(u*4*Math.PI))));
}
wingSkin.computeVertexNormals();
const wingBone=new T.TubeGeometry(new T.CatmullRomCurve3(
  Array.from({length:9},(_,i)=>new T.Vector3(i/8,.21*Math.sin(Math.PI*i/8),.18-.29*(i/8)**2))),12,.029,6);
const tail=new T.TubeGeometry(new T.CatmullRomCurve3([
  new T.Vector3(0,0,0),new T.Vector3(0,-.07,-.22),new T.Vector3(.11,-.05,-.51),
  new T.Vector3(.12,.084,-.69)]),16,.047,7);
const scaleMail=0x46536a;
const bodiceRobe=turned([[0,0],[1,0],[.97,.08],[.66,.89],[0,1]]);
function flyer(root,kind){
  const {body}=root.userData;
  const bat=kind==='bat',hawk=kind==='hawk',bird=hawk||kind==='raven',fire=kind==='drake';
  const hide=hawk?0x90502f:bat?0x452747:bird?0x1b254a:fire?0xa32b19:0x176452;
  const accent=hawk?0xe8b260:bat?0xab5272:bird?0x46569a:fire?0xf48724:0x74bc58;
  const size=bat ? .81:bird ? .94:fire?1.15:1;
  body.scale.setScalar(size);
  part(body,beast,hide,0,.375,-.41,1,1,.91).rotation.x=Math.PI/2;
  gem(body,accent,0,.255,.146,.149,.103,.26);
  part(body,face,hawk?trim:hide,0,.31,.381,1,1,1);
  if(fire){
    // Broad neck frill and plated crest distinguish drakes from lean wyverns.
    for(let i=-3;i<=3;i++){
      const a=i*.43;
      part(body,feather,i%2?accent:hide,0,.5,.28,.112,.448,.076).rotation.set(-.45,0,a,'ZXY');
    }
    for(let i=0;i<3;i++)jewel(body,brass,0,.712-i*.037,.421-i*.144,.099,.074,.113);
  }
  if(bird){
    if(hawk)for(const side of [-1,1]){
      part(body,feather,trim,side*.135,.605,.42,.086,.242,.054).rotation.x=-1.93;
      gem(body,leather,side*.099,.578,.562,.079,.018,.024).rotation.z=side*.26;
    }
    cone(body,brass,0,.472,.648,.109,.31).rotation.x=1.78;
    for(let i=-2;i<=2;i++)part(body,feather,hide,0,.353,-.27,.093,.48,.055).rotation.set(-1.55,0,i*.194,'ZXY');
  }else if(bat){
    gem(body,accent,0,.456,.585,.099,.069,.061);
  }else{
    part(body,muzzle,hide,0,.46,.484,.174,.324,.123).rotation.x=1.6;
    part(body,tail,hide,0,.35,-.34,1,1,1);
    jewel(body,accent,.12,.428,-1.02,.07,.14,.085).rotation.x=-1.19;
    for(let i=0;i<7;i++)cone(body,accent,0,.62-i*.027,.34-i*.136,.078,.238-i*.016).rotation.x=-.62;
  }
  for(const side of [-1,1]){
    gem(body,0xffdc7a,side*.115,.542,.56,.048,.032,.032);
    gem(body,0x261729,side*.115,.542,.589,.014,.023,.009);
    gem(body,accent,side*.134,.593,.548,.082,.029,.038).rotation.z=side*.29;
    if(!bat&&!bird){
      gem(body,pelt,side*.05,.502,.775,.021,.018,.027);
      for(let j=0;j<3;j++)jewel(body,accent,side*.168,.533-j*.04,.424-j*.065,.068,.093,.074);
    }
    if(bird){
      for(let j=0;j<4;j++)part(body,feather,accent,side*.082,.65,.36-j*.054,.049,.259,.043).rotation.x=-1.17;
    }
    if(!bird){
      part(body,horn,bat?accent:trim,side*.141,.581,.343,.086,bat ? .31:.27,.081)
        .rotation.set(-.45,side<0?Math.PI:0,-side*.32);
      cone(body,trim,side*.078,.39,bat ? .59:.715,.026,.114).rotation.x=Math.PI;
    }
    for(const dx of [-.035,.035])part(body,horn,brass,side*.123+dx,.264,.129,.031,.13,.034).rotation.x=2.56;
  }
  root.userData.wings=[-1,1].map(side=>{
    const wing=group(body,side*.145,.447,.157);
    wing.scale.x=side;
    if(bird){
      for(let i=0;i<10;i++){
        const plume=part(wing,feather,i%2?hide:accent,.075+.043*i,.05,.11-.035*i,.118,1-i*.055,.054);
        plume.rotation.set(0,i*.159,-1.52,'YXZ');
      }
      gem(wing,hide,.32,.065,-.072,.413,.105,.236);
    }else{
      part(wing,wingSkin,accent,0,0,0,1,1,1);
      part(wing,wingBone,hide,0,0,0,1,1,1);
      for(const u of [.25,.5,.75,1]){
        const h=.21*Math.sin(Math.PI*u),z=.18-.29*u*u;
        beam(wing,hide,[u,h,z],[u,h-.07,z-.24-.51*Math.sin(u*Math.PI)+.16*u],.017);
      }
      cone(wing,trim,.52,.233,.117,.036,.138);
      if(fire)for(let j=1;j<=3;j++)jewel(wing,brass,j*.25,.21*Math.sin(j*Math.PI/4),.18-.29*(j/4)**2,.067,.068,.07);
    }
    batchDetails(wing);
    return wing;
  });
  return root;
}

function wolf(root){
  const {body,legs}=root.userData;
  part(body,beast,fur,0,.372,-.52,1.2,1.04,1.12).rotation.x=1.55;
  part(body,face,pelt,0,.402,.404,1.16,1.04,1);
  part(body,muzzle,0xd1c2a4,0,.526,.502,.151,.278,.116).rotation.x=1.75;
  gem(body,pelt,0,.512,.777,.075,.055,.051);
  part(body,feather,fur,0,.401,-.425,.121,.544,.124).rotation.x=-1.18;
  part(body,feather,trim,0,.548,-.813,.064,.209,.061).rotation.x=-1.18;
  for(const side of [-1,1]){
    cone(body,fur,side*.142,.811,.331,.104,.304).rotation.z=-side*.21;
    cone(body,leather,side*.149,.813,.376,.07,.211).rotation.z=-side*.21;
    gem(body,0xffdc7a,side*.128,.655,.574,.042,.029,.028).rotation.z=side*.23;
    gem(body,pelt,side*.127,.655,.6,.012,.02,.01);
    gem(body,0x858398,side*.139,.709,.566,.093,.029,.041).rotation.z=side*.28;
    for(let j=0;j<3;j++)part(body,feather,j===2?trim:fur,side*.148,.642-j*.05,.518,.075,.184,.062)
      .rotation.set(-2.04,0,-side*.62);
    for(let j=0;j<3;j++)part(body,helm,j%2?brass:slate,side*.109,.55-j*.017,.077-j*.116,.135,.105,.145);
    cone(body,trim,side*.081,.436,.678,.022,.121).rotation.x=Math.PI;
    for(let i=0;i<5;i++){
      part(body,feather,i%2?fur:0x657087,side*.12,.65-i*.018,.34-i*.09,.123,.321,.111)
        .rotation.set(-1.92,0,-side*.33);
    }
    for(const z of [-.287,.24]){
      const leg=group(body,side*.134,.366,z);
      gem(leg,fur,0,-.061,0,.095,.16,.115);
      part(leg,boot,pelt,0,-.342,0,.059,.238,.071);
      gem(leg,pelt,0,-.321,.049,.077,.052,.105);
      legs.push(leg);
    }
  }
  drum(body,leather,0,.533,.312,.235,.089).rotation.x=.65;
  jewel(body,brass,0,.425,.502,.071,.112,.041);
  return root;
}

const hides={
  sheep:0xf2e6c8,hen:0xffe5aa,pig:0xf5a590,hare:0xb88654,goat:0xb6aba3,
  boar:0x683d2b,stag:0xb6652d,bull:0x432c2b,jackal:0x303345
};
function animal(root,kind){
  const {body,legs}=root.userData;
  const hide=hides[kind],hen=kind==='hen',hare=kind==='hare',bull=kind==='bull';
  const tall=kind==='stag'||kind==='goat',pig=kind==='pig'||kind==='boar';
  const height=hen ? .4:tall ? .6:hare ? .35:.456;
  const length=hen ? .31:hare ? .34:bull ? .59:.46;
  const faceColor=kind==='sheep'?0x473738:hide;
  const head=group(body,0,height+(hen ? .33:tall ? .36:.18),length*.86);
  gem(body,hide,0,height,0,bull ? .36:.272,bull ? .338:.261,length);
  if(tall||hen)gem(body,hide,0,height+.153,length*.67,.164,.293,.158).rotation.x=.34;
  gem(head,faceColor,0,0,0,hen ? .156:.214,hen ? .169:.22,.211);
  if(hen){
    cone(head,0xff9a20,0,-.023,.217,.074,.164).rotation.x=Math.PI/2;
    gem(head,0xb7211a,0,-.131,.132,.058,.099,.063);
    for(let i=0;i<3;i++){
      gem(head,0xd4271f,0,.163,i*.074-.075,.043,.089,.057);
      part(body,feather,0x275045,(i-1)*.071,height,-.18,.101,.396,.081).rotation.x=-.75;
    }
  }else{
    const snout=pig?0xdb806d:bull?0xa97155:kind==='jackal'?0x1c202a:trim;
    gem(head,snout,0,-.077,.177,pig||bull ? .156:.119,.091,kind==='jackal' ? .2:.108);
    if(!pig&&!bull)gem(head,pelt,0,-.048,kind==='jackal' ? .352:.261,.05,.035,.036);
    gem(body,hare?trim:hide,0,height+.062,-length,.094,hare ? .122:.066,.107);
  }
  if(kind==='sheep'){
    for(let i=0;i<24;i++){
      const a=i*2.4,h=i/24,r=Math.sqrt(1-h*h);
      gem(body,hide,.234*r*Math.cos(a),height+h*.229,.388*r*Math.sin(a),.121,.113,.133);
    }
    for(let i=-1;i<=1;i++)gem(head,hide,i*.102,.169,.046,.101);
  }
  if(kind==='goat')part(head,beard,0x554035,0,-.34,.114,.48,.77,.52);
  if(kind==='boar'||bull)for(let i=0;i<6;i++){
    part(body,feather,pelt,0,height+.21,.364-i*.12,.112,.243,.087).rotation.x=-.68;
  }
  for(const side of [-1,1]){
    const sx=side*(hen ? .107:.122);
    gem(head,pelt,sx,.033,hen ? .113:.172,.034,.047,.029);
    gem(head,trim,sx,.049,hen ? .138:.196,.011);
    if(hen){
      gem(body,0xcd7337,side*.231,height,.007,.078,.142,.234).rotation.x=.41;
    }else{
      const ear=group(head,side*.135,.132,0);
      ear.rotation.z=-side*(hare ? .228:kind==='jackal' ? .43:1.12);
      const h=hare ? .226:kind==='jackal' ? .174:.12;
      gem(ear,faceColor,0,h*.8,0,.071,h,.049);
      gem(ear,0xc37967,0,h*.82,.036,.042,h*.75,.02);
      if(pig||bull)gem(head,leather,side*.067,-.058,.274,.025,.033,.018);
    }
    if(kind==='stag'){
      const rack=group(head,side*.097,.169,-.023);
      rack.rotation.z=-side*.37;
      beam(rack,walnut,[0,0,0],[side*.146,.463,-.117],.033);
      for(let i=0;i<3;i++)beam(rack,trim,[side*i*.045,.14*i,-.035*i],
        [side*(.124+i*.04),.14*i+.18,.043],.019);
    }
    if(bull||kind==='goat'||kind==='boar'){
      const tusk=kind==='boar';
      const spike=part(head,horn,trim,side*(tusk ? .123:.148),tusk?-.136:.129,tusk ? .196:0,
        bull ? .116:.063,bull ? .387:.274,.077);
      spike.rotation.set(tusk ? .39:-.47,side<0?Math.PI:0,side*(bull ? .97:.28));
    }
    if(kind==='jackal'||bull){
      drum(head,brass,0,.152,0,.202,.067);
      jewel(head,bull?0xff5d21:0x38e5ff,0,.155,.202,.051,.074,.036);
      part(body,helm,slate,side*.237,height+.046,.23,.158,.229,.178);
      drum(body,gold,side*.237,height+.051,.23,.167,.034);
    }
    for(const z of hen?[0]:[-length*.55,length*.55]){
      const leg=group(body,side*.126,height-.105,z);
      const h=height-.105;
      if(!hen)gem(leg,hide,0,-.058,0,.083,h*.56,.104);
      drum(leg,hen?0xffac2b:faceColor,0,-h*.55,0,hen ? .032:.059,h*.82);
      gem(leg,hen?0xffac2b:hare?trim:pelt,0,-h+.044,.047,.073,.052,hare ? .153:.095);
      legs.push(leg);
    }
  }
  return root;
}

// Shared joints keep locomotion consistent across the two armed factions.
const uniforms={
  // coat, skin, headgear, weapon
  scout:[0x487137,0x99b84c,leather,'knife'],
  slinger:[0x99732d,0x80ac39,walnut,'sling'],
  guard:[0x203a68,0x699441,slate,'sword'],
  sapper:[0xb5391e,0x8baf42,iron,'bomb'],
  shaman:[0x275043,0x589957,0x315a48,'staff'],
  spearman:[0x95652a,0x92bc44,brass,'spear'],
  berserker:[0x922716,0x649340,leather,'axe'],
  knight:[0x41326e,0x739749,scaleMail,'lance'],
  king:[0x842137,0x51803b,brass,'scepter'],
  imp:[0x762633,0xdd5023,0x972619,'fork'],
  orc:[0x493429,0x498171,iron,'maul'],
  cultist:[0x491e6b,0x9181ac,0x602783,'staff'],
  troll:[0x403a57,0x729ca9,0x526b79,'club'],
  reaper:[0x271938,0xdbcdae,0x251f39,'scythe'],
  infernal:[0x312636,0xd6481b,0x412b32,'flame'],
  demon:[0x670f23,0xb82522,iron,'greatsword']
};

function equip(arm,weapon,kind){
  const grip=group(arm,arm.position.x>0 ? .045 : -.045,-.27,.154);
  grip.rotation.x=.29;
  if(weapon==='axe')grip.rotation.z=arm.position.x>0?-.65:.65;
  if(weapon==='bomb'||weapon==='flame'){
    const fire=weapon==='flame';
    gem(grip,fire?0xff8124:iron,0,.18,.068,.178);
    drum(grip,brass,0,.331,.068,.073,.079);
    jewel(grip,0xffdc7a,0,.411,.066,.043,.101);
    if(fire)for(let i=-1;i<=1;i++)cone(grip,0xff8124,i*.092,.356,.095,.097,.316).rotation.z=-i*.32;
    return;
  }
  if(weapon==='sling'){
    for(const s of [-1,1]){
      beam(grip,oak,[0,0,0],[s*.131,.291,0],.032);
      beam(grip,trim,[s*.131,.291,0],[0,.214,-.095],.014);
    }
    gem(grip,slate,0,.214,-.095,.071);
    return;
  }
  const long=['spear','staff','scythe','fork','lance','scepter'].includes(weapon);
  const h=long ? .828:.46;
  if(['knife','sword','greatsword'].includes(weapon)){
    const length=weapon==='knife' ? .24:weapon==='sword' ? .46:.673;
    grip.rotation.x=.91;
    beam(grip,wood,[0,-.146,0],[0,.161,0],.036);
    box(grip,brass,0,.13,0,.35,.054,.069);
    part(grip,arrowhead,weapon==='greatsword'?0xe75425:0xb9d2df,0,.14+length*.48,0,.092,length*.64,.046);
    jewel(grip,gold,0,.135,.049,.044,.074,.027);
    return;
  }
  beam(grip,walnut,[0,-.28,0],[0,h,0],.036);
  drum(grip,brass,0,h-.12,0,.057,.068);
  if(weapon==='axe'||weapon==='scythe'){
    for(const s of weapon==='axe'?[-1,1]:[1]){
      part(grip,horn,scaleMail,s*.084,h,0,.142,.298,.052).rotation.z=-s*1.61;
      box(grip,iron,s*.092,h,0,.244,.106,.058);
    }
  }else if(weapon==='maul'||weapon==='club'){
    if(weapon==='maul')box(grip,iron,0,h,0,.487,.257,.238);
    else gem(grip,wood,0,h,0,.135,.29,.135);
    for(const s of [-1,1]){
      if(weapon==='maul')box(grip,brass,s*.16,h,0,.053,.27,.25);
      else cone(grip,trim,s*.162,h,0,.054,.185).rotation.z=-s*1.22;
    }
  }else if(weapon==='staff'||weapon==='scepter'){
    ring(grip,gold,0,h+.079,0,.127);
    jewel(grip,kind==='shaman'?0x38e5ff:0xff8124,0,h+.093,0,.081,.168);
  }else{
    for(const s of weapon==='fork'?[-1,0,1]:[0]){
      cone(grip,weapon==='fork'?brass:0xacc3cb,s*.088,h+.092,0,.053,.34);
    }
    if(weapon==='fork')box(grip,brass,0,h-.046,0,.236,.05,.05);
    if(weapon==='lance')part(grip,flag,0xb5273a,0,h-.147,0,.381,.171,.234);
  }
}

const campaignHeights=new Map();
export function character(kind,color,flying,boss,level=1){
  const root=group(),body=group(root);
  const legs=[],arms=[];
  root.userData={body,legs,arms};
  if(Object.hasOwn(campaignEnemies,kind)){
    campaignModel(root,kind,{group,gem,box,cone,drum,chunk,crown,beam,batchDetails});
    if(!campaignHeights.has(kind))campaignHeights.set(kind,new T.Box3().setFromObject(root).max.y+.15);
    root.userData.labelHeight=campaignHeights.get(kind);
    return root;
  }
  if(flying)return flyer(root,kind);
  if(kind==='wolf')return wolf(root);
  if(Object.hasOwn(hides,kind))return animal(root,kind);
  const builder=kind==='builder',ogre=['orc','troll','infernal','demon','king','ogre'].includes(kind);
  const operator=kind==='glaive'||kind==='sniper';
  const [coat,skin,metal,weapon]=builder?[color,0xd79559,brass]:
    operator?[color,0xcd8e61,[leather,slate,brass][level-1]]:uniforms[kind]??uniforms.guard;
  if(kind==='imp')body.scale.setScalar(.82);
  if(ogre)body.scale.set(1.32,1.1,1.22);
  part(body,cuirass,coat,0,.273,0,1,1,1);
  part(body,mantle,coat,0,.465,-.19,.485,.53,.57).rotation.x=-.32;
  part(body,cuirass,builder?leather:scaleMail,0,.459,.009,1.015,.618,1.06);
  for(const side of [-1,1]){
    box(body,walnut,side*.098,.596,.175,.046,.321,.033).rotation.z=side*-.62;
    gem(body,brass,side*.136,.658,.191,.023);
  }
  drum(body,leather,0,.413,0,.217,.085).scale.z=.19;
  box(body,brass,0,.414,.195,.108,.088,.029);
  box(body,iron,0,.415,.213,.061,.043,.015);
  part(body,face,skin,0,.656,.022,1,1,1);
  gem(body,skin,0,.806,.235,.061,.058,.063);
  part(body,helm,builder?color:metal,0,.967,0,.257,.251,.246);
  drum(body,builder?leather:brass,0,.983,0,.262,.049);
  for(let i=0;i<10;i++){
    const angle=i*Math.PI/5;
    gem(body,gold,.261*Math.sin(angle),.984,.261*Math.cos(angle),.014);
  }
  if(['shaman','cultist','reaper'].includes(kind)){
    part(body,helm,coat,0,.894,-.065,.302,.427,.275);
    part(body,bodiceRobe,coat,0,.064,0,.31,.454,.241);
    jewel(body,kind==='shaman'?0x38e5ff:0xff8124,0,1.08,.241,.056,.099);
  }
  if(['sapper','scout'].includes(kind)){
    for(const s of [-1,1]){
      if(kind==='sapper'){
        ring(body,brass,s*.112,1.044,.236,.085);
        gem(body,0xf7a647,s*.112,1.044,.239,.071,.071,.035);
        drum(body,iron,s*.108,.61,-.246,.104,.477);
      }else part(body,feather,0x7ec447,s*.164,1.084,-.062,.079,.329,.053).rotation.x=-.7;
    }
  }
  if(['infernal','demon','imp'].includes(kind)){
    for(const s of [-1,1]){
      part(body,horn,kind==='demon'?gold:iron,s*.209,1.092,0,.104,kind==='demon' ? .57 : .29,.11)
        .rotation.set(-.35,s<0?Math.PI:0,-s*.38);
      if(kind!=='infernal'){
        const fin=group(body,s*.166,.79,-.148);
        fin.scale.set(s*(boss ? .75 : .455),.53,.68);
        fin.rotation.x=1.21;
        fin.rotation.z=s*.56;
        part(fin,wingSkin,coat,0,0,0,1,1,1);
        part(fin,wingBone,iron,0,0,0,1,1,1);
      }else for(let i=0;i<3;i++)jewel(body,0xff8124,s*.173,.479+i*.084,.158,.039,.076);
    }
  }
  if(builder){
    // Riveted hard hat, beard, rolled plans and framed tool pack.
    gem(body,brass,0,.957,.127,.272,.025,.208);
    part(body,helm,brass,0,.974,0,.043,.256,.251);
    part(body,beard,wood,0,.543,.16,1,1,1);
    for(let i=-2;i<=2;i++){
      part(body,feather,walnut,i*.047,.74,.231,.048,.2-.025*Math.abs(i),.045).rotation.x=2.85;
    }
    box(body,leather,0,.571,-.239,.364,.311,.187);
    box(body,oak,0,.606,-.334,.332,.073,.028);
    beam(body,trim,[-.222,.75,-.254],[.222,.75,-.254],.064);
    for(const s of [-1,1]){
      beam(body,leather,[s*.103,.75,-.254],[s*.137,.75,-.254],.07);
      box(body,brass,s*.107,.557,-.351,.038,.146,.027);
      gem(body,walnut,s*.071,.771,.267,.099,.039,.043).rotation.z=-s*.23;
      ring(body,brass,s*.094,1.081,.224,.079);
      gem(body,0x258b9c,s*.094,1.081,.226,.076,.073,.035);
      gem(body,0xb3fffc,s*.094-.021,1.107,.254,.022);
    }
  }else if(operator){
    const sniper=kind==='sniper';
    part(body,helm,coat,0,.935,-.039,.307,.37,.31);
    if(sniper){
      part(body,beard,wood,0,.568,.149,.89,.94,.89);
      gem(body,coat,0,1.006,.164,.312,.054,.221);
      for(const side of [-1,1]){
        const lens=group(body,side*.118,1.184,.189);
        lens.rotation.x=-.59;
        drum(lens,brass,0,0,0,.108,.083).rotation.x=Math.PI/2;
        gem(lens,iron,0,0,.046,.089,.089,.034);
        gem(lens,0x4dccef,0,0,.074,.068,.068,.025);
      }
    }else{
      part(body,helm,coat,0,1.015,-.038,.286,.31,.295);
      ring(body,gold,0,1.109,-.029,.268).rotation.x=1.4;
      part(body,horn,coat,0,1.167,-.09,.197,.425,.188).rotation.x=-.98;
      for(let i=-1;i<=1;i++){
        const tail=group(body,.126*i,.738,-.145);
        tail.rotation.set(.77,i*.39,i*.24);
        part(tail,mantle,coat,0,-.372,0,.266,.887,.71);
        part(tail,feather,gold,0,-.687,.021,.056,.219,.046).rotation.x=Math.PI;
      }
    }
    drum(body,sniper?leather:metal,0,.988,0,.278,.039);
    for(const side of [-1,1]){
      beam(body,leather,[side*.248,.97,.059],[side*.121,.79,.207],.025);
      if(sniper){
        ring(body,level===3?gold:brass,side*.09,.906,.249,.062);
        gem(body,0xb8894c,side*.09,.907,.246,.055,.055,.03);
        gem(body,trim,side*.083,.925,.275,.017,.014,.006);
      }else{
        box(body,coat,side*.083,.793,.218,.156,.105,.069).rotation.y=side*.33;
        gem(body,level>=2?gold:brass,side*.156,.82,.251,.026);
      }
      box(body,leather,side*.166,.387,.133,.105,.14,.082).rotation.z=side*.22;
      if(level>=2){
        jewel(body,sniper?trim:0x38e5ff,side*.097,.56,.181,.045,.085,.031);
        part(body,feather,level===3?gold:trim,side*.159,1.115,-.112,.036,.186,.03).rotation.x=-.57;
      }
      if(level===3){
        box(body,gold,side*.158,.66,.167,.12,.072,.08).rotation.z=-side*.37;
        for(let i=0;i<3;i++){
          part(body,feather,gold,side*.218,1+i*.055,.033,.102,.415-i*.065,.059)
            .rotation.set(-1.32+i*.235,0,-side*.68);
        }
      }
    }
    if(sniper)box(body,leather,0,.552,-.232,.31,.31,.138);
    else jewel(body,level===3?gold:brass,0,.968,.273,.048,.112,.032);
  }else{
    for(const s of [-1,1]){
      cone(body,skin,s*.249,.914,-.022,.102,.318).rotation.z=-s*1.19;
      cone(body,trim,s*.107,.764,.211,.033,.139);
      if(['troll','orc','king'].includes(kind))part(body,horn,trim,s*.184,1.07,0,.091,.346,.09).rotation.y=s<0?Math.PI:0;
    }
    if(['guard','berserker','knight','spearman'].includes(kind))for(let i=0;i<5;i++){
      part(body,feather,0xbb3420,0,1.171,.112-.06*i,.063,.223,.066).rotation.x=-.43-i*.19;
    }
    if(boss){
      drum(body,gold,0,1.126,0,.251,.092);
      for(let i=0;i<7;i++){
        const a=i*2*Math.PI/7;
        jewel(body,gold,.225*Math.sin(a),1.22,.225*Math.cos(a),.063,.186);
      }
      jewel(body,0xff8124,0,.596,.223,.088,.121,.052);
    }
  }
  for(const s of [-1,1]){
    gem(body,trim,s*.086,.872,.217,.044,.047,.025);
    gem(body,0x251921,s*.086,.872,.239,.025,.036,.016);
    gem(body,leather,s*.095,.923,.219,.079,.022,.025).rotation.z=s*.27;
    const leg=group(body,s*.109,.343,0);
    legs.push(leg);
    gem(leg,coat,0,-.094,0,.095,.148,.099);
    part(leg,boot,leather,0,-.342,.022,.094,.22,.125);
    drum(leg,brass,0,-.169,.019,.1,.031);
    gem(leg,iron,0,-.288,.094,.1,.064,.093);
    const arm=group(body,s*.253,.667,0);
    arms.push(arm);
    gem(arm,coat,0,-.086,0,.096,.146,.103);
    part(arm,helm,builder?color:metal,0,-.045,0,.145,.152,.151);
    drum(arm,brass,0,-.043,0,.149,.033);
    if(ogre)cone(arm,trim,s*.05,.123,0,.051,.191).rotation.z=-s*.44;
    gem(arm,skin,0,-.186,.047,.088,.132,.091);
    drum(arm,leather,0,-.211,.066,.101,.099).rotation.x=-.41;
    gem(arm,walnut,0,-.284,.121,.096);
    if(weapon&&(s===1||weapon==='axe'||weapon==='flame'))equip(arm,weapon,kind);
    if(s<0&&['guard','knight','king','orc'].includes(kind)){
      drum(arm,wood,-.08,-.151,.094,.225,.082).rotation.z=Math.PI/2;
      ring(arm,brass,-.128,-.151,.094,.21).rotation.y=Math.PI/2;
      gem(arm,metal,-.141,-.151,.094,.051,.084,.084);
    }
    if(s===1&&builder){
      const hammer=group(arm);
      root.userData.hammer=hammer;
      beam(hammer,oak,[.032,-.425,.017],[.032,.057,.354],.033);
      box(hammer,iron,.032,.047,.356,.352,.158,.149).rotation.x=.57;
      for(const i of [-1,1])box(hammer,brass,.032+i*.105,.047,.356,.034,.17,.16).rotation.x=.57;
      box(hammer,scaleMail,.223,.047,.356,.084,.185,.184).rotation.x=.57;
      const axe=group(arm);
      root.userData.axe=axe;
      beam(axe,oak,[.032,-.449,.011],[.032,.141,.416],.03);
      part(axe,glaiveEdge,slate,.021,.125,.395,.44,.51,.86).rotation.x=.59;
      beam(axe,brass,[.033,.089,.381],[.033,.145,.416],.047);
      axe.visible=false;
      const pick=group(arm);
      root.userData.pick=pick;
      beam(pick,oak,[.032,-.437,.011],[.032,.123,.403],.031);
      for(const side of [-1,1]){
        part(pick,horn,slate,.032,.118,.4,.065,.278,.065).rotation.z=side*1.36;
      }
      pick.visible=false;
    }
  }
  return root;
}

export function walk(model,phase,moving){
  const {body,legs,arms,wings,glide,tail,rotor,mantleWings}=model.userData;
  const stride=moving&&!wings?Math.sin(phase)*.65:0;
  body.position.y=glide?Math.sin(phase*.36)*.096:moving?Math.abs(stride)*.1:Math.sin(phase*.19)*.018;
  legs.forEach((leg,i)=>leg.rotation.x=[1,-1,-1,1][i%4]*stride);
  arms.forEach((arm,i)=>arm.rotation.x=(i?1:-1)*stride);
  wings?.forEach((wing,i)=>wing.rotation.z=(i?1:-1)*(Math.sin(phase*1.55)*.72+.14));
  mantleWings?.forEach((wing,i)=>wing.rotation.z=(i?1:-1)*(Math.sin(phase*.4)*.19+.20));
  if(tail)tail.rotation.y=Math.sin(phase*.52)*(moving ? .24 : .10);
  if(rotor)rotor.rotation.y=phase*2.1;
}
