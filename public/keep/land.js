import * as T from './three/three.module.js';
import {width,height,terrain,key,gates} from './rules.js';
import {group,box,gem,drum,cone} from './models.js';

export const elevation=(x,y)=>terrain(Math.round(x),Math.round(y))==='grass' ? .43 : 0;
const grass=[0x79af45,0x80b546,0x7db34b,0x86b849];
const earth=[0xdba764,0xd8a465,0xdfab67,0xd7a15c];
const leaves=[0x23634a,0x377847,0x58943f,0x94bc41];
const stone=[0x998e82,0xaaa18e,0xb2a897,0x938d85];

function tree(root,random){
  const h=.8+random()*.47;
  root.scale.setScalar(h);
  drum(root,0x714225,0,.47,0,.127,.94);
  if(random()<.54){
    for(let i=0;i<3;i++)cone(root,leaves[i],0,1+i*.48,0,.76-i*.14,1.25);
  }else{
    const autumn=random()<.17;
    const palette=autumn?[0xad5020,0xd57c27,0xf6b538]:leaves.slice(1);
    for(let i=0;i<5;i++)gem(root,palette[i%2],Math.sin(i*2)*.33,1.2+i*.085,Math.cos(i*2)*.36,.51);
    gem(root,palette[2],0,1.82,0,.55);
  }
}

// Batch scenery by primitive. Each tree is tied to its tile so building there clears it.
export function landscape(scene){
  const chunks=new Map(),foliage=new Map();
  let seed=991;
  const random=()=>((seed=seed*16807%2147483647)/2147483647);
  const pick=palette=>palette[Math.floor(random()*palette.length)];
  function collect(root,tile){
    const chunk=Math.floor(root.position.x/12)+32*Math.floor(root.position.z/12);
    if(!chunks.has(chunk))chunks.set(chunk,new Map());
    const batches=chunks.get(chunk);
    root.updateMatrixWorld();
    root.traverse(mesh=>{
      if(!mesh.isMesh)return;
      if(!batches.has(mesh.geometry))batches.set(mesh.geometry,[]);
      const batch=batches.get(mesh.geometry);
      if(tile!==undefined){
        if(!foliage.has(tile))foliage.set(tile,[]);
        foliage.get(tile).push({batch,index:batch.length});
      }
      batch.push({matrix:mesh.matrixWorld,color:mesh.material.color});
    });
  }
  for(let y=-4;y<height+4;y++)for(let x=-4;x<width+4;x++){
    const root=group(null,x,0,y);
    const type=terrain(x,y);
    if(type==='grass'){
      box(root,0x78694f,0,.115,0,1,.45,1);
      box(root,pick(grass),0,.366,0,1,.128,1);
      const plants=group(null,x,.43,y);
      const border=x<0||y<0||x>=width||y>=height;
      const banks=[[-1,0],[1,0],[0,-1],[0,1]].filter(([dx,dy])=>!elevation(x+dx,y+dy));
      for(const [dx,dy] of banks){
        for(const offset of [-.34,0,.34]){
          const size=.16+random()*.085;
          gem(root,pick(stone),dx*.47+dy*offset,.16,dy*.47+dx*offset,size,.23,size);
          gem(root,pick(grass),dx*.47+dy*offset,.37,dy*.47+dx*offset,size,.08,size);
        }
      }
      const forest=Math.sin(x*.51)+Math.cos(y*.49)+Math.sin((x+y)*.22);
      if(!banks.length&&(border||random()<(forest>.7 ? .42 : .048)))tree(plants,random);
      else if(random()<.38){
        for(let i=0;i<4;i++){
          const blade=cone(plants,i%2?0x569639:0xa9ce47,random()*.42-.2,.09,random()*.34-.15,.045,.16+random()*.18);
          blade.rotation.z=random()-.5;
        }
        if(random()<.25)gem(plants,random()<.5?0xffda48:0xfff1c0,0,.25,0,.073);
      }else if(random()<.085)gem(plants,pick(stone),0,.045,0,.23,.2,.19);
      collect(plants,border?undefined:key(x,y));
    }else if(type==='stone'||type==='keep'){
      box(root,0x71675c,0,-.12,0,1,.2,1);
      for(const dx of [-.25,.25])for(const dz of [-.25,.25]){
        box(root,pick(stone),dx,-.05,dz,.48,.1,.48);
      }
    }else{
      box(root,pick(earth),0,-.1,0,1,.2,1);
      if(random()<.5)gem(root,0xc38b52,random()-.5,0,random()-.5,.095,.017,.064);
    }
    collect(root);
  }
  const material=new T.MeshStandardMaterial({flatShading:true});
  for(const batches of chunks.values())for(const [geometry,batch] of batches){
    const mesh=new T.InstancedMesh(geometry,material,batch.length);
    batch.mesh=mesh;
    batch.forEach(({matrix,color},index)=>{
      mesh.setMatrixAt(index,matrix);
      mesh.setColorAt(index,color);
    });
    mesh.receiveShadow=mesh.castShadow=true;
    scene.add(mesh);
  }
  const portals=gates.map(([x,y])=>{
    const root=group(scene,x,0,y);
    const ring=drum(root,0x582134,0,.04,0,1.18,.08);
    ring.material=ring.material.clone();
    for(let i=0;i<8;i++){
      const post=group(root);
      post.rotation.y=i*Math.PI/4;
      box(post,0x483348,0,.25,1.12,.52,.5,.42);
      cone(post,0x902634,0,.76,1.12,.27,.58);
    }
    return ring;
  });
  let cleared=new Set();
  const hidden=new T.Matrix4().makeScale(0,0,0);
  function toggle(tile,hide){
    for(const {batch,index} of foliage.get(tile)||[]){
      batch.mesh.setMatrixAt(index,hide?hidden:batch[index].matrix);
      batch.mesh.instanceMatrix.needsUpdate=true;
    }
  }
  return game=>{
    const occupied=new Set(game.buildings.map(b=>key(b.x,b.y)));
    for(const builder of game.builders)occupied.add(key(Math.round(builder.x),Math.round(builder.y)));
    for(const tile of occupied)if(!cleared.has(tile))toggle(tile,true);
    for(const tile of cleared)if(!occupied.has(tile))toggle(tile,false);
    cleared=occupied;
    portals.forEach((ring,i)=>ring.material.emissive.setHex(i<game.wave+(game.phase==='battle'?0:1)?0xff3311:0x160916));
  };
}
