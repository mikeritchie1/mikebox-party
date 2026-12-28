import * as T from './three/three.module.js';

const cube=new T.BoxGeometry();
const pillar=new T.CylinderGeometry(1,1,1,12);
const point=new T.ConeGeometry(1,1,8);
const round=new T.DodecahedronGeometry(1);
const materials=new Map();
const slate=0x374059,stone=0xa19888,trim=0xe1d1aa,blue=0x2252aa,gold=0xffb42c;
const wood=0x804023,iron=0x21283a,leather=0x552b23;

export function group(parent,x=0,y=0,z=0){
  const node=new T.Group();
  node.position.set(x,y,z);
  parent?.add(node);
  return node;
}
function part(parent,geometry,color,x,y,z,w,h,d){
  if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,flatShading:true}));
  const mesh=new T.Mesh(geometry,materials.get(color));
  mesh.position.set(x,y,z);
  mesh.scale.set(w,h,d);
  mesh.castShadow=mesh.receiveShadow=true;
  parent.add(mesh);
  return mesh;
}
export const box=(p,c,x,y,z,w,h,d)=>part(p,cube,c,x,y,z,w,h,d);
export const gem=(p,c,x,y,z,w,h=w,d=w)=>part(p,round,c,x,y,z,w,h,d);
export const drum=(p,c,x,y,z,r,h)=>part(p,pillar,c,x,y,z,r,h,r);
export const cone=(p,c,x,y,z,r,h)=>part(p,point,c,x,y,z,r,h,r);

function spire(parent,x,z,h,r){
  const turret=group(parent,x,0,z);
  drum(turret,stone,0,h/2,0,r,h);
  for(const y of [.13,h-.18,h])drum(turret,trim,0,y,0,r*1.12,.12);
  for(let i=0;i<6;i++){
    const wall=group(turret);
    wall.rotation.y=i*Math.PI/3;
    box(wall,iron,0,h-.44,r,.1,.27,.025);
  }
  cone(turret,slate,0,h+.39,0,r*1.36,.85);
  cone(turret,blue,0,h+.54,0,r*1.32,1);
  gem(turret,gold,0,h+1.06,0,.08);
}
export function castle(){
  const root=group();
  box(root,slate,0,.12,0,3.12,.24,3.12);
  box(root,stone,0,.67,0,2.65,1.15,2.65);
  for(let side=0;side<4;side++){
    const wall=group(root);
    wall.rotation.y=side*Math.PI/2;
    box(wall,trim,0,1.24,1.27,2.6,.13,.28);
    for(let i=-2;i<=2;i++)box(wall,trim,i*.38,1.39,1.28,.22,.2,.26);
    box(wall,leather,0,.52,1.35,.65,1,.09);
    for(const sign of [-1,1]){
      box(wall,trim,.39*sign,.55,1.39,.13,1.1,.16);
      box(wall,blue,.76*sign,.83,1.37,.25,.72,.04);
      gem(wall,gold,.76*sign,.9,1.41,.095,.15,.04);
    }
    box(wall,trim,0,1.06,1.39,.83,.14,.16);
    spire(wall,1.14,1.14,1.63,.38);
  }
  spire(root,0,0,2.24,.73);
  drum(root,gold,0,3.6,0,.03,.72);
  box(root,blue,.35,3.78,0,.7,.35,.05);
  box(root,gold,.33,3.78,.03,.09,.28,.02);
  return root;
}

function turret(root,type){
  drum(root,slate,0,.1,0,.49,.2);
  drum(root,stone,0,.43,0,.37,.65);
  for(let i=0;i<8;i++){
    const buttress=group(root);
    buttress.rotation.y=i*Math.PI/4;
    box(buttress,i%2?trim:slate,0,.4,.36,.14,.48,.09);
    box(buttress,trim,0,.84,.38,.17,.15,.11);
  }
  drum(root,slate,0,.71,0,.47,.12);
  drum(root,trim,0,.79,0,.45,.08);
  drum(root,gold,0,.86,0,.29,.07);
  const head=group(root,0,1,0);
  root.userData.head=head;
  if(type==='frost'){
    gem(head,0x38e5ff,0,.39,0,.265,.61,.265);
    for(let i=0;i<4;i++){
      const prong=group(head);
      prong.rotation.y=i*Math.PI/2;
      cone(prong,0x51a6ec,0,.1,.29,.115,.62).rotation.x=.33;
    }
    return;
  }
  const gun=group(head);
  root.userData.gun=gun;
  if(type==='cannon'){
    for(const sign of [-1,1]){
      box(head,wood,0,0,sign*.2,.45,.27,.11);
      drum(head,gold,0,.05,sign*.27,.08,.04).rotation.x=Math.PI/2;
    }
    gun.rotation.z=.12;
    gem(gun,iron,-.19,.08,0,.19);
    drum(gun,slate,.18,.08,0,.172,.8).rotation.z=Math.PI/2;
    for(const x of [-.12,.41,.56])drum(gun,gold,x,.08,0,.19,.06).rotation.z=Math.PI/2;
    drum(gun,0x0a101d,.6,.08,0,.125,.03).rotation.z=Math.PI/2;
  }else{
    box(head,leather,0,-.04,0,.85,.19,.22);
    for(const sign of [-1,1]){
      box(head,wood,.14,.08,sign*.29,.09,.12,.67).rotation.y=-sign*.52;
      box(head,trim,-.165,.08,sign*.28,.025,.025,.62).rotation.y=sign*.46;
      gem(head,gold,0,.08,sign*.57,.07);
    }
    box(gun,gold,.09,.13,0,1.1,.06,.06);
    cone(gun,iron,.63,.13,0,.112,.29).rotation.z=-Math.PI/2;
  }
}
export function building(type){
  const root=group();
  if(type==='mine'){
    for(let i=0;i<9;i++)gem(root,i%2?slate:stone,Math.sin(i*2)*.26,.27+i*.05,Math.cos(i*2)*.23,.32);
    box(root,iron,0,.3,.37,.44,.53,.16);
    for(const sign of [-1,1])box(root,wood,sign*.25,.28,.45,.1,.56,.12);
    box(root,wood,0,.59,.45,.68,.13,.12);
    for(let i=0;i<6;i++)gem(root,gold,Math.sin(i*2)*.23,.75+i*.05,Math.cos(i*2)*.2,.13);
  }else if(type==='forge'){
    box(root,stone,0,.34,0,.82,.68,.79);
    for(const sign of [-1,1])box(root,0xb13c23,sign*.25,.79,0,.64,.14,.96).rotation.z=-sign*.56;
    box(root,slate,.23,.97,-.16,.22,.67,.23);
    box(root,trim,.23,1.3,-.16,.29,.1,.29);
    box(root,iron,0,.24,.41,.42,.48,.08);
    gem(root,0xff8124,0,.16,.46,.17,.21,.08);
  }else turret(root,type);
  return root;
}

export function character(kind,color){
  const root=group(),body=group(root);
  const legs=[],arms=[];
  root.userData={body,legs,arms};
  if(kind==='wolf'){
    gem(body,slate,0,.36,0,.25,.25,.5);
    gem(body,iron,0,.54,.36,.255);
    box(body,stone,0,.48,.55,.22,.14,.2);
    gem(body,iron,0,.43,-.5,.11,.11,.29).rotation.x=.56;
    for(const sign of [-1,1]){
      cone(body,slate,sign*.14,.77,.33,.1,.23);
      gem(body,gold,sign*.105,.58,.56,.04);
      for(const z of [-.25,.25]){
        const leg=group(body,sign*.135,.33,z);
        box(leg,iron,0,-.16,0,.115,.32,.115);
        legs.push(leg);
      }
    }
    return root;
  }
  const builder=kind==='builder',ogre=kind==='ogre';
  const skin=builder?0xefad69:ogre?0xc9573a:0x78b436;
  const tunic=builder?color:ogre?iron:0x9e3027;
  gem(body,tunic,0,.44,0,.245,.31,.2);
  drum(body,leather,0,.38,0,.24,.09);
  box(body,gold,0,.38,.23,.09,.08,.03);
  gem(body,skin,0,.79,0,.25,.26,.235);
  if(builder){
    gem(body,color,0,.89,-.045,.3,.28,.28);
    gem(body,wood,0,.69,.12,.215,.15,.156);
    box(body,leather,0,.53,-.215,.32,.34,.14);
  }else{
    drum(body,ogre?slate:leather,0,.93,0,.24,.085);
    cone(body,ogre?gold:0xbf342b,0,1.02,0,.09,.22);
  }
  for(const sign of [-1,1]){
    gem(body,iron,.095*sign,.813,.216,.035,.046,.035);
    if(!builder)cone(body,skin,.267*sign,.85,0,.103,.29).rotation.z=-sign*1.05;
    const leg=group(body,sign*.11,.32,0);
    legs.push(leg);
    box(leg,leather,0,-.14,0,.14,.26,.14);
    box(leg,iron,0,-.25,.04,.17,.13,.24);
    const arm=group(body,sign*.245,.59,0);
    arms.push(arm);
    gem(arm,ogre?slate:tunic,0,0,0,.125);
    gem(arm,skin,0,-.155,.04,.092,.162,.1);
    if(sign===1){
      drum(arm,wood,.05,-.18,.17,.034,.54).rotation.x=.65;
      if(builder)box(arm,slate,.05,.05,.35,.32,.16,.16);
      else cone(arm,trim,.05,.13,.41,.086,.39).rotation.x=.65;
    }
  }
  if(ogre)root.scale.setScalar(1.44);
  return root;
}

export function walk(model,phase,moving){
  const {body,legs,arms}=model.userData;
  const stride=moving?Math.sin(phase)*.65:0;
  body.position.y=Math.abs(stride)*.1;
  legs.forEach((leg,i)=>leg.rotation.x=[1,-1,-1,1][i]*stride);
  arms.forEach((arm,i)=>arm.rotation.x=(i?1:-1)*stride);
}
