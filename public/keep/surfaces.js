import * as T from './three/three.module.js';

// Seamless grain at several scales gives the landscape a continuous painted surface.
function texture(size,paint){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  paint(canvas.getContext('2d'),size);
  const result=new T.CanvasTexture(canvas);
  result.wrapS=result.wrapT=T.RepeatWrapping;
  result.colorSpace=T.SRGBColorSpace;
  result.anisotropy=4;
  return result;
}
let seed=721;
function random(){
  seed=seed*16807%2147483647;
  return seed/2147483647;
}
const grain=texture(512,(ctx,size)=>{
  ctx.fillStyle='white';
  ctx.fillRect(0,0,size,size);
  for(const n of [4,8,16,32,64,128,256,512]){
    const layer=document.createElement('canvas');
    layer.width=layer.height=n+2;
    const brush=layer.getContext('2d');
    for(let x=1;x<=n;x++)for(let y=1;y<=n;y++){
      const v=Math.floor(random()*255);
      brush.fillStyle='rgb('+v+','+v+','+v+')';
      brush.fillRect(x,y,1,1);
    }
    brush.drawImage(layer,n,1,1,n,0,1,1,n);
    brush.drawImage(layer,1,1,1,n,n+1,1,1,n);
    brush.drawImage(layer,0,n,n+2,1,0,0,n+2,1);
    brush.drawImage(layer,0,1,n+2,1,0,n+1,n+2,1);
    ctx.globalAlpha=n<64 ? .22 : .13;
    ctx.drawImage(layer,-size/n,-size/n,size+size*2/n,size+size*2/n);
  }
});

export const shingles=texture(512,(ctx,size)=>{
  ctx.fillStyle='#637499';
  ctx.fillRect(0,0,size,size);
  for(let row=0;row<6;row++){
    for(let col=-1;col<24;col++){
      const x=(col+(row%2)*.5)*size/24,y=row*size/6;
      const v=214+Math.floor(random()*42);
      ctx.fillStyle='rgb('+v+','+v+',255)';
      ctx.beginPath();
      ctx.roundRect(x+1,y+3,20.4,size/6-3,5);
      ctx.fill();
      ctx.fillStyle='#ffffff5c';
      ctx.fillRect(x+1,y+size/6-8,20,6);
    }
  }
});

export const masonry=texture(512,(ctx,size)=>{
  ctx.fillStyle='#786962';
  ctx.fillRect(0,0,size,size);
  for(let row=0;row<7;row++)for(let col=-1;col<9;col++){
    const x=col*64+(row%2)*32,y=row*size/7;
    const v=210+Math.floor(random()*42);
    ctx.fillStyle='rgb('+v+','+v+','+(v-5)+')';
    ctx.beginPath();
    ctx.roundRect(x+1,y+2,62,69,6);
    ctx.fill();
    ctx.fillStyle='#fff6';
    ctx.fillRect(x+6,y+3,52,4);
    ctx.fillStyle='#51352240';
    ctx.fillRect(x+6,y+64,52,6);
  }
});

export function terrainMaterial(){
  const material=new T.MeshStandardMaterial({roughness:1});
  material.onBeforeCompile=shader=>{
    shader.uniforms.grain={value:grain};
    shader.vertexShader='varying vec3 vLand;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvLand=(instanceMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader='varying vec3 vLand; uniform sampler2D grain;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 uvLand = vLand.xz + vec2(.38,.62)*vLand.y;
      float noise = texture2D(grain,uvLand*.087).r;
      float detail = texture2D(grain,uvLand*.42).r;
      diffuseColor.rgb *= .49 + noise * 1.02 + detail * .65;
      diffuseColor.rgb *= mix(vec3(.72,.83,.90),vec3(1.13,1.06,.92),smoothstep(.20,.55,noise));
    `);
  };
  return material;
}
