import {width,height,cx,cy,gates,plans,terrain,ground,range} from './rules.js';

const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d');
const meadow=new Image(),pieces=new Image(),road=new Image();
road.src='road.webp';
meadow.src='meadow.webp';
pieces.src='pieces.webp';
const land=document.createElement('canvas');
const tile=56;
land.width=width*tile;
land.height=height*tile;
const view={zoom:1,x:0,y:0};
let scale,left,top;

export function zoom(factor){
  view.zoom=Math.max(1,Math.min(5,view.zoom*factor));
  if(view.zoom===1)view.x=view.y=0;
}
export function pan(dx,dy){
  view.x+=dx;
  view.y+=dy;
}
export function cell(event){
  const rect=canvas.getBoundingClientRect();
  return {x:Math.floor((event.clientX-rect.left-left)/scale),y:Math.floor((event.clientY-rect.top-top)/scale)};
}
function paintLand(){
  const c=land.getContext('2d');
  c.drawImage(meadow,0,0,land.width,land.height);
  c.scale(tile,tile);
  let seed=38;
  const random=()=>((seed=seed*16807%2147483647)/2147483647);
  // Blend the grassy lip of each bank into the meadow.
  const strip=document.createElement('canvas');
  strip.width=road.width;
  strip.height=road.height;
  const surface=strip.getContext('2d');
  surface.drawImage(road,0,0);
  const fade=surface.createLinearGradient(0,0,0,strip.height);
  for(const offset of [0,.1,.9,1])fade.addColorStop(offset,offset===0||offset===1?'transparent':'black');
  surface.globalCompositeOperation='destination-in';
  surface.fillStyle=fade;
  surface.fillRect(0,0,strip.width,strip.height);
  c.translate(cx+.5,cy+.5);
  for(let side=0;side<4;side++){
    const length=side%2?cy+.5:cx+.5;
    c.save();
    c.beginPath();
    c.moveTo(0,0);
    c.lineTo(4,-4);
    c.lineTo(length,-4);
    c.lineTo(length,4);
    c.lineTo(4,4);
    c.closePath();
    c.clip();
    c.drawImage(strip,0,-3.75,20,7.5);
    c.restore();
    c.rotate(Math.PI/2);
  }
  c.translate(-cx-.5,-cy-.5);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const type=terrain(x,y);
    if(type==='stone'||type==='keep'){
      c.fillStyle='#534f47';
      c.fillRect(x,y,1,1);
      for(let j=0;j<3;j++)for(let i=0;i<2;i++){
        c.fillStyle=['#b0a997','#928e85','#a6a399'][Math.floor(random()*3)];
        c.beginPath();
        c.roundRect(x+i/2+.01,y+j/3+.01,.48,.3,.05);
        c.fill();
        c.fillStyle='#ffffff55';
        c.fillRect(x+i/2+.05,y+j/3+.02,.4,.027);
      }
    }

  }
}

function disc(x,y,r,fill,stroke){
  ctx.beginPath();
  ctx.arc(x,y,r,0,Math.PI*2);
  ctx.fillStyle=fill;
  ctx.fill();
  if(stroke){
    ctx.strokeStyle=stroke;
    ctx.lineWidth=.055;
    ctx.stroke();
  }
}
function sprite(index,x,y,size){
  const w=pieces.width/3,h=pieces.height/3;
  ctx.beginPath();
  ctx.ellipse(x,y+size*.22,size*.39,size*.15,0,0,Math.PI*2);
  ctx.fillStyle='#2a1b1360';
  ctx.fill();
  ctx.drawImage(pieces,index%3*w+2,Math.floor(index/3)*h+2,w-4,h-4,x-size/2,y-size*.62,size,size);
}
function label(text,x,y,color='#fff4c6'){
  ctx.font='bold '+Math.max(.37,11/scale)+'px system-ui';
  ctx.textAlign='center';
  ctx.strokeStyle='#132328';
  ctx.lineWidth=.095;
  ctx.strokeText(text,x,y);
  ctx.fillStyle=color;
  ctx.fillText(text,x,y);
}
function structure(b){
  const {x,y,type,angle=0}=b;
  ctx.save();
  if(!b.ready)ctx.globalAlpha=.55;
  sprite(plans[type].art,x,y,1.23);
  if(type==='bolt'||type==='cannon'){
    ctx.translate(x,y-.36);
    ctx.rotate(angle);
    ctx.fillStyle='#272131';
    ctx.fillRect(-.28,-.17,1,.34);
    if(type==='cannon'){
      ctx.fillStyle='#677489';
      ctx.fillRect(-.21,-.13,.91,.12);
      ctx.fillStyle='#d19a47';
      ctx.fillRect(.56,-.2,.09,.4);
      disc(-.12,0,.24,'#43495b','#f9c158');
    }else{
      ctx.strokeStyle='#643821';
      ctx.lineWidth=.14;
      ctx.beginPath();
      ctx.moveTo(.05,-.51);
      ctx.quadraticCurveTo(.63,0,.05,.51);
      ctx.stroke();
      ctx.fillStyle='#ffcf70';
      ctx.fillRect(-.23,-.06,1,.12);
      ctx.fillStyle='#eaf2ff';
      ctx.fillRect(.65,-.09,.18,.18);
    }
  }
  ctx.restore();
  if(b.level>1)label('★'.repeat(b.level-1),x,y+.45,'#ffde51');
}

const colors=['#57ddff','#ff8b6e','#b6ff75','#ffd24b','#c299ff','#ff88e3','#fafafa','#53ffba'];
export async function loadArt(){
  await Promise.all([meadow.decode(),pieces.decode(),road.decode()]);
  paintLand();
}
export function draw(world,selection,hover,previous,fraction){
  const {game:g,online,self}=world;
  const w=canvas.clientWidth,h=canvas.clientHeight,ratio=Math.min(devicePixelRatio,2);
  if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
    canvas.width=Math.round(w*ratio);
    canvas.height=Math.round(h*ratio);
  }
  scale=Math.min(w/width,h/height)*view.zoom;
  const overflowX=Math.max(0,(width*scale-w)/2),overflowY=Math.max(0,(height*scale-h)/2);
  view.x=Math.max(-overflowX,Math.min(overflowX,view.x));
  view.y=Math.max(-overflowY,Math.min(overflowY,view.y));
  left=(w-width*scale)/2+view.x;
  top=(h-height*scale)/2+view.y;
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,w,h);
  ctx.save();
  ctx.translate(left,top);
  ctx.scale(scale,scale);
  ctx.drawImage(land,0,0,width,height);
  ctx.translate(.5,.5);
  const time=performance.now()/1000;
  for(const [i,[x,y]] of gates.entries()){
    const active=i<Math.min(4,g.wave+(g.phase==='battle'?0:1));
    disc(x,y,.71,'#352932','#aca49a');
    disc(x,y,.48+.07*Math.sin(time*4),active?'#941f20':'#262329',active?'#ffaf62':'#6d6260');
    if(active)disc(x,y,.27,'#ff673a');
  }
  if(selection.type){
    ctx.lineWidth=.023;
    ctx.strokeStyle='#45372555';
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      if(ground(x,y))ctx.strokeRect(x-.5,y-.5,1,1);
    }
  }
  const focus=selection.structure||(selection.type&&hover?{...hover,type:selection.type,level:1}:null);
  if(focus){
    if(plans[focus.type].range)disc(focus.x,focus.y,range(focus),'#90eaff28','#cefffa');
    const valid=ground(focus.x,focus.y)&&!g.buildings.some(b=>b.x===focus.x&&b.y===focus.y);
    ctx.fillStyle=selection.structure||valid?'#d4ff85aa':'#ed432faa';
    ctx.fillRect(focus.x-.5,focus.y-.5,1,1);
    if(selection.type)structure(focus);
  }
  sprite(0,cx,cy,3.75);
  for(const b of g.buildings)structure(b);
  function interpolate(item,collection){
    const old=previous?.[collection].find(p=>p.id===item.id);
    return old?{x:old.x+(item.x-old.x)*fraction,y:old.y+(item.y-old.y)*fraction}:item;
  }
  for(const e of g.enemies){
    const {x,y}=interpolate(e,'enemies');
    disc(x,y,.36,'#3b201b55',e.slow>0?'#60fcff':'#cf4a28');
    sprite({goblin:6,ogre:7,wolf:8}[e.kind],x,y+.045*Math.sin(time*16+e.id),e.kind==='ogre'?1.4:1);
    ctx.fillStyle='#46251d';
    ctx.fillRect(x-.42,y-.78,.84,.11);
    ctx.fillStyle='#fd634b';
    ctx.fillRect(x-.42,y-.78,.84*e.hp/e.max,.11);
  }
  for(const b of g.builders){
    if(!online.includes(b.id)&&b.job==null)continue;
    const {x,y}=interpolate(b,'builders');
    const color=colors[b.id];
    if(b.to)disc(b.to.x,b.to.y,.32,'#16253844',color);
    disc(x,y+.18,.42,'#11292966',color);
    sprite(5,x,y,b.id===self?1.35:1.16);
    label(b.id===self?'You':b.name,x,y-.9,color);
  }
  for(const shot of g.shots){
    const {x,y}=interpolate(shot,'shots');
    const color=shot.type==='frost'?'#77edff':shot.type==='bolt'?'#ffdd74':'#ff7735';
    disc(x,y,.24,color+'72');
    disc(x,y,.13,'white',color);
  }
  ctx.restore();
}
