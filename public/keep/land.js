import * as T from './three/three.module.js';
import {footprint,width,height,cx,cy,terrain,elevation,gates,naturalResource,activeSpawnSlots} from './rules.js';
import {terrainMaterial} from './surfaces.js';
import {group,box,gem,drum,cone,tile,chunk,branch,crown,surfaceOf,fadedMaterial} from './models.js';

const grass=[0x79ae39,0x7eb03b,0x7aac3b,0x7dac39];
const earth=[0xe6b478,0xe4b274,0xe9b878,0xe4b375];
const leaves=[0x124538,0x1c6748,0x419346,0x8cbd37];
const stone=[0x998e82,0xaaa18e,0xb2a897,0x938d85];
const borderSize=4;
const sceneryKey=(x,y)=>(y+borderSize)*(width+2*borderSize)+x+borderSize;

function tree(root,random){
  const h=.74+random()*.57;
  root.scale.setScalar(h);
  drum(root,0x714225,0,.47,0,.127,.94);
  if(random()<.54){
    for(let i=0;i<5;i++){
      const layer=branch(root,leaves[Math.min(3,i)],0,.94+i*.315,0,.8-i*.108,1.14);
      layer.rotation.y=i*2;
      for(let j=0;j<5;j++){
        const a=j*Math.PI*.4+i;
        const r=.46-i*.08;
        const twig=branch(root,leaves[Math.min(3,i+1)],Math.sin(a)*r,.78+i*.315,Math.cos(a)*r,r*.52,.68);
        twig.rotation.order='YXZ';
        twig.rotation.y=a;
        twig.rotation.x=-.57;
      }
    }
  }else{
    const autumn=random()<.28;
    const palette=autumn?[0xad5020,0xd57c27,0xf6b538]:leaves.slice(1);
    for(let i=0;i<14;i++){
      const r=.55-i*.026;
      const canopy=crown(root,palette[Math.floor(i/5)],Math.sin(i*2.4)*r,1.1+i*.068,Math.cos(i*2.4)*r,.41+random()*.12,.43,.46);
      canopy.rotation.y=i;
      for(let j=0;j<2;j++){
        crown(root,palette[Math.min(2,Math.floor(i/5)+1)],canopy.position.x+Math.sin(j*2)*.29,
          canopy.position.y+.25,canopy.position.z+Math.cos(j*2)*.29,.235,.17,.22);
      }
    }
  }
}

function parapet(parent,dx,dy,end){
  const rail=group(parent,dx*.26,0,dy*.26);
  rail.rotation.y=Math.atan2(dx,dy);
  box(rail,0x645b56,0,.13,0,1,.26,.34);
  box(rail,0xc3af89,0,.28,0,1,.09,.38);
  if(!end)return;
  box(rail,0x595962,0,.39,0,.39,.74,.39);
  box(rail,0xffd68c,0,.76,0,.46,.09,.46);
  box(rail,0x1c439e,0,.41,-.211,.22,.46,.038);
  chunk(rail,0xffd657,0,.45,-.237,.086,.132,.032);
  drum(rail,0x342c2e,0,.89,0,.125,.19);
  gem(rail,0xffad25,0,1.11,0,.125,.211);
  gem(rail,0xffef93,0,1.1,-.06,.081,.124);
}

// Batch scenery by primitive and retain the per-tile transforms for falling trees.
export function landscape(scene){
  const chunks=new Map(),foliage=new Map(),trees=new Map(),deposits=new Map();
  let seed=991;
  const random=()=>((seed=seed*16807%2147483647)/2147483647);
  const pick=palette=>palette[Math.floor(random()*palette.length)];
  function collect(root,tile){
    const column=Math.floor(root.position.x/12),row=Math.floor(root.position.z/12);
    const chunk=column+32*row;
    if(!chunks.has(chunk)){
      chunks.set(chunk,{x:column*12+5.5,y:row*12+5.5,root:group(),batches:new Map()});
    }
    const {batches}=chunks.get(chunk);
    root.updateMatrixWorld();
    root.traverse(mesh=>{
      if(!mesh.isMesh)return;
      if(!batches.has(mesh.geometry))batches.set(mesh.geometry,[]);
      const batch=batches.get(mesh.geometry);
      if(tile!==undefined){
        if(!foliage.has(tile))foliage.set(tile,[]);
        batch.removable=true;
        foliage.get(tile).push({batch,index:batch.length});
      }
      batch.push({matrix:mesh.matrixWorld,color:mesh.material.color});
    });
  }
  for(let y=-borderSize;y<height+borderSize;y++)for(let x=-borderSize;x<width+borderSize;x++){
    const root=group(null,x,0,y);
    const type=terrain(x,y);
    if(type==='grass'){
      tile(root,0x78694f,0,.115,0,1,.45,1);
      tile(root,pick(grass),0,.366,0,1,.128,1,'grass');
      const plants=group(null,x,.43,y);
      const tileKey=sceneryKey(x,y);
      const border=x<0||y<0||x>=width||y>=height;
      const banks=[[-1,0],[1,0],[0,-1],[0,1]].filter(([dx,dy])=>!elevation(x+dx,y+dy));
      for(const [dx,dy] of banks){
        if(terrain(x+dx,y+dy)==='stone'){
          const end=[-1,1].some(offset=>terrain(x+dx+dy*offset,y+dy+dx*offset)!=='stone');
          parapet(plants,dx,dy,end);
        }
        for(const offset of [-.34,0,.34]){
          const size=.137+random()*.159;
          chunk(root,pick(stone),dx*.47+dy*offset,.16,dy*.47+dx*offset,size,.19+random()*.16,size).rotation.y=random();
          chunk(root,pick(grass),dx*.47+dy*offset,.37,dy*.47+dx*offset,size,.05+random()*.09,size);
        }
      }
      const resource=naturalResource(x,y);
      if(resource==='gold'){
        for(let i=0;i<7;i++){
          const a=i*2.4;
          const ore=chunk(plants,0x706454,.38*Math.cos(a),.19,.34*Math.sin(a),.37,.3,.33);
          ore.rotation.y=a;
          chunk(plants,i%2?0xfab820:0xffdd69,ore.position.x,.35,ore.position.z,.19,.13,.17).rotation.y=a;
        }
        deposits.set(tileKey,new T.Box3(new T.Vector3(x-.67,.44,y-.62),new T.Vector3(x+.67,1,y+.62)));
      }else if(resource==='wood'||!banks.length&&border){
        tree(plants,random);
        const s=plants.scale.x;
        trees.set(tileKey,new T.Box3(
          new T.Vector3(x-.77*s,plants.position.y+.48*s,y-.77*s),
          new T.Vector3(x+.77*s,plants.position.y+2.76*s,y+.77*s)
        ));
      }
      else if(random()<.66){
        for(let i=0;i<4;i++){
          const blade=chunk(plants,i%2?0x569639:0xa9ce47,random()*.42-.2,.09,random()*.34-.15,.04,.09+random()*.1,.03);
          blade.rotation.z=random()-.5;
        }
        if(random()<.23){
          const bloom=pick([0xffda48,0xfff1c0,0xa184fd,0xff682d]);
          for(let i=0;i<4;i++)chunk(plants,bloom,random()*.44-.22,.22+random()*.09,random()*.44-.22,.061);
        }
      }else if(random()<.085)chunk(plants,pick(stone),0,.045,0,.23,.2,.19);
      collect(plants,!border||trees.has(tileKey)?tileKey:undefined);
    }else if(type==='stone'||type==='keep'){
      tile(root,0x71675c,0,-.12,0,1,.2,1);
      for(const dx of [-.25,.25])for(const dz of [-.25,.25]){
        box(root,pick(stone),dx,-.05,dz,.48,.1,.48);
      }
    }else{
      tile(root,pick(earth),0,-.1,0,1,.2,1,'path');
      for(let i=0;i<3;i++){
        const size=.022+random()*.06;
        chunk(root,pick([0xc38b52,0xf0cf95,0xb88959]),random()-.5,0,random()-.5,size,.018,size*.7);
      }
    }
    collect(root);
  }
  // Flush, weathered paving around the central keep. Leave the playable grid untouched.
  const courtyard=group(null,cx,0,cy);
  for(let row=0;row<3;row++){
    const count=32+row*6;
    for(let i=0;i<count;i++){
      const arc=group(courtyard);
      arc.rotation.y=(i+(row%2)*.5)*Math.PI*2/count;
      const radius=1.91+row*.345;
      const tint=row===2?0xc39761:pick([0xb89a74,0xbfa47f,0xcdae86]);
      box(arc,tint,0,-.013,radius,.35,.068,.332);
      if(row===2&&i%11===0){
        box(arc,0x8f663e,0,.024,radius,.23,.026,.23).rotation.y=Math.PI/4;
        box(arc,0xffdb7c,0,.038,radius,.14,.024,.14).rotation.y=Math.PI/4;
      }
    }
  }
  collect(courtyard);
  const materials=new Map();
  for(const {root,batches} of chunks.values())for(const [geometry,batch] of batches){
    const surface=surfaceOf(geometry);
    if(!materials.has(surface))materials.set(surface,terrainMaterial(surface));
    const mesh=new T.InstancedMesh(geometry,materials.get(surface),batch.length);
    batch.mesh=mesh;
    batch.forEach(({matrix,color},index)=>{
      mesh.setMatrixAt(index,matrix);
      mesh.setColorAt(index,color);
    });
    mesh.receiveShadow=mesh.castShadow=true;
    mesh.matrixAutoUpdate=false;
    root.add(mesh);
    // Only removable foliage needs a second copy of its transforms.
    if(batch.removable)batch.transforms=mesh.instanceMatrix.array.slice();
    batch.length=0;
  }
  const portals=gates.map(([x,y])=>{
    const root=group(scene,x,0,y);
    const ring=drum(root,0x582134,0,.04,0,1.18,.08);
    ring.material=ring.material.clone();
    for(let i=0;i<8;i++){
      const post=group(root);
      post.rotation.y=i*Math.PI/4;
      const tall=i%2===0;
      for(const side of [-1,1]){
        const rune=box(post,0xff8124,side*.105,.094,.71,.048,.025,.36);
        rune.rotation.y=side*.52;
      }
      box(post,0x30263e,0,.2,1.12,.79,.4,.48);
      box(post,0x57334c,0,.43,1.12,.66,.15,.4);
      box(post,0xf07e37,0,.5,1.12,.53,.04,.35);
      cone(post,0x702139,0,tall ? .92 : .7,1.12,.26,tall?1.04:.53);
      gem(post,0xff8124,0,.37,1.37,.086,.152,.059);
    }
    return ring;
  });
  let cleared=new Set();
  const faded=new Map();
  const falling=new Map();
  const hidden=new T.Matrix4().makeScale(0,0,0);
  const transform=new T.Matrix4();
  const pivot=new T.Matrix4(),rotation=new T.Matrix4(),origin=new T.Matrix4();
  const tint=new T.Color();
  function toggle(tile,hide){
    for(const {batch,index} of foliage.get(tile)||[]){
      if(hide)batch.mesh.setMatrixAt(index,hidden);
      else batch.mesh.instanceMatrix.array.set(batch.transforms.subarray(index*16,index*16+16),index*16);
      batch.mesh.instanceMatrix.needsUpdate=true;
    }
  }
  function translucentTree(tile){
    const batches=new Map();
    for(const {batch,index} of foliage.get(tile)){
      if(!batches.has(batch))batches.set(batch,[]);
      batches.get(batch).push(index);
    }
    return [...batches].map(([batch,indices])=>{
      const {geometry,material}=batch.mesh;
      const mesh=new T.InstancedMesh(geometry,fadedMaterial(material),indices.length);
      indices.forEach((index,i)=>{
        mesh.setMatrixAt(i,transform.fromArray(batch.transforms,index*16));
        batch.mesh.getColorAt(index,tint);
        mesh.setColorAt(i,tint);
      });
      scene.add(mesh);
      return mesh;
    });
  }
  return {
    setView(x,y,halfWidth,halfHeight){
      // Detach distant chunks so Three skips their world matrices too. Allow
      // half a chunk and a margin for trees, falling foliage and shadows.
      for(const chunk of chunks.values()){
        const nearby=Math.abs(chunk.x-x)<=halfWidth+10&&Math.abs(chunk.y-y)<=halfHeight+11;
        if(nearby&&!chunk.root.parent)scene.add(chunk.root);
        if(!nearby&&chunk.root.parent)scene.remove(chunk.root);
      }
      for(const ring of portals){
        const position=ring.parent.position;
        ring.parent.visible=Math.abs(position.x-x)<=halfWidth+3&&Math.abs(position.z-y)<=halfHeight+4;
      }
    },
    clearFalling(){
      for(const tile of falling.keys())if(!faded.has(tile))toggle(tile,false);
      falling.clear();
    },
    sync(game){
      const occupied=new Set(game.buildings.flatMap(footprint).map(p=>sceneryKey(p.x,p.y)));
      for(const stock of [game.trees,game.deposits]){
        for(const [id,remaining] of Object.entries(stock??{})){
          if(remaining!==0)continue;
          const x=Number(id)%width,y=Math.floor(Number(id)/width);
          occupied.add(sceneryKey(x,y));
        }
      }
      for(const tile of falling.keys())occupied.delete(tile);
      for(const tile of occupied)if(!cleared.has(tile)&&!faded.has(tile))toggle(tile,true);
      for(const tile of cleared)if(!occupied.has(tile)&&!faded.has(tile))toggle(tile,false);
      cleared=occupied;
      const open=game.waves.some(stream=>stream.remaining>0);
      const slots=activeSpawnSlots(game);
      portals.forEach((ring,index)=>ring.material.emissive.setHex(open&&slots.includes(index)?0xff3311:0x160916));
    },
    resourceTarget(ray,point){
      let closest,minimum=Infinity;
      const hit=new T.Vector3();
      for(let y=point.y-2;y<=point.y+5;y++)for(let x=point.x-1;x<=point.x+1;x++){
        const tile=sceneryKey(x,y);
        if(cleared.has(tile)||falling.has(tile)||!naturalResource(x,y))continue;
        const bounds=trees.get(tile)??deposits.get(tile);
        if(!bounds||!ray.intersectBox(bounds,hit))continue;
        const length=ray.origin.distanceToSquared(hit);
        if(length<minimum){
          minimum=length;
          closest={x,y};
        }
      }
      return closest;
    },
    fall(x,y){
      const tile=sceneryKey(x,y);
      if(trees.has(tile))falling.set(tile,{x,y,start:performance.now()});
    },
    animate(now){
      for(const [tile,{x,y,start}] of falling){
        const fraction=Math.min(1,(now-start)/650);
        const angle=fraction*fraction*Math.PI*.49;
        pivot.makeTranslation(x,.43,y);
        rotation.makeRotationZ(angle);
        origin.makeTranslation(-x,-.43,-y);
        pivot.multiply(rotation).multiply(origin);
        if(fraction===1){
          falling.delete(tile);
          cleared.add(tile);
          toggle(tile,true);
          continue;
        }
        for(const {batch,index} of foliage.get(tile)??[]){
          transform.fromArray(batch.transforms,index*16).premultiply(pivot);
          batch.mesh.setMatrixAt(index,transform);
          batch.mesh.instanceMatrix.needsUpdate=true;
        }
      }
    },
    fadeTrees(rays){
      const next=new Set();
      for(const ray of rays){
        const x=Math.round(ray.origin.x),y=Math.floor(ray.origin.z);
        for(let py=y-1;py<=y+4;py++){
          for(let px=x-1;px<=x+1;px++){
            const tile=sceneryKey(px,py),bounds=trees.get(tile);
            if(bounds&&!cleared.has(tile)&&!falling.has(tile)&&ray.intersectsBox(bounds))next.add(tile);
          }
        }
      }
      for(const [tile,meshes] of faded){
        if(next.has(tile))continue;
        for(const mesh of meshes){
          scene.remove(mesh);
          mesh.dispose();
        }
        faded.delete(tile);
        if(!cleared.has(tile))toggle(tile,false);
      }
      for(const tile of next){
        if(faded.has(tile))continue;
        toggle(tile,true);
        faded.set(tile,translucentTree(tile));
      }
    }
  };
}
