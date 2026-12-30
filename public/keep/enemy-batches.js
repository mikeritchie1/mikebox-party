import * as T from './three/three.module.js';

// Keep the animated rigs for movement and picking. Only draw the shared meshes.
export function batchEnemies(scene,raycaster){
  const batches=new Map();
  const sphere=new T.SphereGeometry(1,12,8);
  const transform=new T.Matrix4();
  raycaster.layers.enable(1);

  function register(unit){
    unit.updateMatrixWorld();
    unit.traverse(part=>{
      if(!part.isMesh)return;
      part.castShadow=false;
      // Mirrored wings need their own face winding.
      if(part.matrixWorld.determinant()<0||part.material.transparent)return;
      const geometry=part.geometry.type==='SphereGeometry'?sphere:part.geometry;
      const key=geometry.id+':'+part.material.id;
      if(!batches.has(key)){
        batches.set(key,{geometry,material:part.material,parts:new Set(),count:0});
      }
      const batch=batches.get(key);
      batch.parts.add(part);
      batch.count+=part.isInstancedMesh?part.count:1;
      part.layers.set(1);
      part.userData.enemyBatch=batch;
    });
  }

  function remove(part){
    const batch=part.userData.enemyBatch;
    if(!batch)return;
    batch.parts.delete(part);
    batch.count-=part.isInstancedMesh?part.count:1;
  }

  // Three updates the world matrices before this callback, including the joints.
  scene.onBeforeRender=()=>{
    for(const [key,batch] of batches){
      let mesh=batch.mesh;
      if(mesh&&(!batch.count||mesh.instanceMatrix.count<batch.count)){
        mesh.removeFromParent();
        mesh.dispose();
        mesh=null;
      }
      if(!batch.count){
        batches.delete(key);
        continue;
      }
      if(!mesh){
        const capacity=T.MathUtils.ceilPowerOfTwo(Math.max(8,batch.count));
        mesh=new T.InstancedMesh(batch.geometry,batch.material,capacity);
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        mesh.receiveShadow=true;
        mesh.frustumCulled=false;
        scene.add(mesh);
        batch.mesh=mesh;
      }
      let index=0;
      for(const part of batch.parts){
        if(part.isInstancedMesh){
          for(let i=0;i<part.count;i++){
            part.getMatrixAt(i,transform);
            mesh.setMatrixAt(index++,transform.premultiply(part.matrixWorld));
          }
        }else mesh.setMatrixAt(index++,part.matrixWorld);
      }
      mesh.count=index;
      mesh.instanceMatrix.needsUpdate=true;
    }
  };
  return {register,remove};
}
