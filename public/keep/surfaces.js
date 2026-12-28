import * as T from './three/three.module.js';

import {width,height,terrain} from './rules.js';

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

// All surface maps are deterministic and generated locally at startup.
function strokes(base,colors,count,length){
  return texture(512,(ctx,size)=>{
    ctx.fillStyle=base;
    ctx.fillRect(0,0,size,size);
    for(let i=0;i<count;i++){
      const x=random()*size,y=random()*size,r=(.25+random())*length;
      ctx.fillStyle=colors[i%colors.length];
      ctx.beginPath();
      ctx.ellipse(x,y,r,r*(.13+random()*.35),random()*1.4-1.1,0,2*Math.PI);
      ctx.fill();
    }
    ctx.globalAlpha=.32;
    ctx.globalCompositeOperation='overlay';
    ctx.drawImage(grain.image,0,0);
  });
}
const grass=strokes('#557721',['#d7ea6080','#26490970','#9aca42a0'],12000,7);
const path=strokes('#c88c54',['#84543930','#ffe0a43c','#ffdbad42'],6500,9);
const leaves=strokes('#557933',['#f6fca0ab','#18291fb0','#99bc34aa'],4600,13);
const stone=strokes('#beb8ac',['#87787048','#fff1d651','#59494434'],6300,8);
export const masonry=texture(512,(ctx,size)=>{
  ctx.fillStyle='#584940';
  ctx.fillRect(0,0,size,size);
  for(let j=0;j<8;j++)for(let i=-1;i<5;i++){
    const x=(i+(j%2)*.5)*size/5,y=j*64;
    const shade=ctx.createLinearGradient(x,y,x+10,y+64);
    shade.addColorStop(0,'#fff6db');
    shade.addColorStop(.12,'#e7dfcf');
    shade.addColorStop(.82,'#b6b0ab');
    shade.addColorStop(1,'#7a726d');
    ctx.fillStyle=shade;
    ctx.beginPath();
    ctx.roundRect(x+1,y+1,100,61,4+random()*11);
    ctx.fill();
    ctx.fillStyle='rgba(60,43,32,'+random()*.23+')';
    ctx.fill();
  }
  ctx.globalCompositeOperation='overlay';
  ctx.globalAlpha=.58;
  ctx.drawImage(grain.image,0,0);
});
export const towerStone=masonry.clone();
towerStone.repeat.set(3,1);
export const timber=texture(256,(ctx,size)=>{
  ctx.fillStyle='#ffdfac';
  ctx.fillRect(0,0,size,size);
  for(let i=0;i<190;i++){
    const x=random()*size;
    ctx.strokeStyle=i%3?'#6d36164d':'#fff0c07f';
    ctx.lineWidth=random()*3;
    ctx.beginPath();
    for(let y=0;y<=size;y+=3){
      const knot=Math.exp(-((y-95)**2)/620-(x-92)**2/950);
      ctx.lineTo(x+4*Math.sin(.05*y+x*.07)+Math.sign(x-92)*19*knot,y);
    }
    ctx.stroke();
  }
});
export const plank=timber.clone();
plank.center.set(.5,.5);
plank.rotation=Math.PI/2;
export const patina=texture(256,(ctx,size)=>{
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,size,size);
  ctx.globalAlpha=.35;
  ctx.drawImage(grain.image,0,0,size,size);
});

// Blur the height step along grass banks, keeping the shade continuous across tiles.
const banks=new Uint8Array(width*height);
for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  banks[y*width+x]=terrain(x,y)==='grass'?255:0;
}
const bankMap=new T.DataTexture(banks,width,height,T.RedFormat);
bankMap.magFilter=bankMap.minFilter=T.LinearFilter;
bankMap.needsUpdate=true;

export function terrainMaterial(surface){
  const foliage=surface==='leaves';
  const paint={grass,path,leaves,stone}[surface]||patina;
  const material=new T.MeshStandardMaterial({roughness:1});
  material.customProgramCacheKey=()=>surface;
  material.onBeforeCompile=shader=>{
    shader.uniforms.grain={value:grain};
    shader.uniforms.banks={value:bankMap};
    shader.uniforms.paint={value:paint};
    shader.vertexShader='varying vec3 vLand;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvLand=(instanceMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader='varying vec3 vLand; uniform sampler2D grain,paint,banks;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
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
      diffuseColor.rgb *= .63 + noise * .85;
      ${surface==='path'?`
        vec2 size=vec2(${width}.,${height}.);
        vec2 uv=(uvLand+.5+warp*.13)/size;
        vec2 stepUV=.63/size;
        float edge=texture2D(banks,uv).r*1.2
          + texture2D(banks,uv+vec2(stepUV.x,0.)).r
          + texture2D(banks,uv-vec2(stepUV.x,0.)).r
          + texture2D(banks,uv+vec2(0.,stepUV.y)).r
          + texture2D(banks,uv-vec2(0.,stepUV.y)).r;
        diffuseColor.rgb *= mix(vec3(1.),vec3(.41,.34,.30),min(edge*.67,1.));
      `:''}
      diffuseColor.rgb *= mix(vec3(.70,.86,1.),vec3(1.12,1.04,.92),smoothstep(.18,.56,noise));
    `);
  };
  return material;
}
