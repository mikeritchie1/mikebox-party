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
      const v=176+Math.floor(random()*79);
      ctx.fillStyle='rgb('+v+','+v+','+Math.min(255,v+26)+')';
      ctx.beginPath();
      ctx.roundRect(x+1,y+3,20.4,size/6-3,5);
      ctx.fill();
      const shade=ctx.createLinearGradient(0,y,0,y+size/6);
      shade.addColorStop(0,'#10163288');
      shade.addColorStop(1,'#ffffff12');
      ctx.fillStyle=shade;
      ctx.fill();
      ctx.fillStyle='#ffffff85';
      ctx.fillRect(x+1,y+size/6-8,20,6);
    }
  }
});

const loader=new T.TextureLoader();
const [grass,path,leaves,stone]=await Promise.all(['grass','path','leaves','stone'].map(async name=>{
  const map=await loader.loadAsync(new URL(name+'.webp',import.meta.url).href);
  map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.MirroredRepeatWrapping;
  map.anisotropy=4;
  return map;
}));
export const masonry=stone;
export const towerStone=stone.clone();
towerStone.repeat.set(3,1);
export const timber=texture(256,(ctx,size)=>{
  ctx.fillStyle='#ffefda';
  ctx.fillRect(0,0,size,size);
  for(let i=0;i<130;i++){
    const x=random()*size,offset=random()*15;
    ctx.strokeStyle=i%3?'#622c132e':'#ffffff99';
    ctx.lineWidth=random()*4;
    ctx.beginPath();
    ctx.moveTo(x,0);
    ctx.bezierCurveTo(x-offset,90,x+offset,160,x,size);
    ctx.stroke();
  }
});
export const patina=texture(256,(ctx,size)=>{
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,size,size);
  ctx.globalAlpha=.35;
  ctx.drawImage(grain.image,0,0,size,size);
});

export function terrainMaterial(surface){
  const foliage=surface==='leaves';
  const paint={grass,path,leaves,stone}[surface]||patina;
  const material=new T.MeshStandardMaterial({roughness:1});
  material.customProgramCacheKey=()=>surface;
  material.onBeforeCompile=shader=>{
    shader.uniforms.grain={value:grain};
    shader.uniforms.paint={value:paint};
    shader.vertexShader='varying vec3 vLand;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvLand=(instanceMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader='varying vec3 vLand; uniform sampler2D grain,paint;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 uvLand = vLand.xz + vec2(.38,.62)*vLand.y;
      float noise = texture2D(grain,uvLand*.087).r;
      vec2 warp = texture2D(grain,uvLand*.25).rg - .35;
      vec3 brush = texture2D(paint,uvLand * ${foliage?'.68':'.28'} + warp*.27).rgb;
      ${foliage?
        'diffuseColor.rgb *= .42 + 1.85*brush.g;':
        surface==='grass'||surface==='path'?
        'diffuseColor.rgb = mix(diffuseColor.rgb,brush,.72);':
        'diffuseColor.rgb *= .45 + brush;'}
      diffuseColor.rgb *= .69 + noise * .96;
      diffuseColor.rgb *= mix(vec3(.70,.86,1.),vec3(1.12,1.04,.92),smoothstep(.18,.56,noise));
    `);
  };
  return material;
}
