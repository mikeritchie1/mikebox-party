/* Drawing Game owns its screen; the platform supplies rooms, profiles and navigation. */
window.DrawingGame=(()=>{
  let ctx, key='', surface=null, strokes=[],redo=[],text='', brush=12,eraser=40,color='#202124',tool='brush',camera={x:2048,y:2048,zoom:1},pointers=new Map(),active=null,gesture=null,saveTimer,clockTimer,observer,deadline=0,locked=false,pending=false,cursorPoint=null,focused=false;
  let reading=false, draft=null;
  let frame=null, bookPending=false,wheel={time:0,delta:0,turned:false};
  const SIZE=4096, colors=['#202124','#ef4444','#f97316','#eab308','#22c55e','#06b6d4','#3b82f6','#a855f7'];
  const motions=new Set();
  function unmount(){focused=false;document.body.classList.remove('drawing-focus');const header=document.querySelector('.site-header');if(header)header.inert=false;clearTimeout(saveTimer);saveTimer=null;clearInterval(clockTimer);observer?.disconnect();key='';frame=null;surface=null;cursorPoint=null;active=null;gesture=null;pointers.clear();motions.forEach(animation=>animation.cancel());}
  function local(e,element=surface){
    const r=element.getBoundingClientRect();
    return ctx.sideways()?{x:e.clientY-r.top,y:r.right-e.clientX}:{x:e.clientX-r.left,y:e.clientY-r.top};
  }
  function boardRect(element){
    const r=ctx.rect(element);
    return r&&{left:r.x,top:r.y,width:r.w,height:r.h,bottom:r.y+r.h};
  }
  function world(p){return [Math.max(0,Math.min(SIZE,(p.x-surface.clientWidth/2)/camera.zoom+camera.x)),Math.max(0,Math.min(SIZE,(p.y-surface.clientHeight/2)/camera.zoom+camera.y))];}
  function paint(){
    if(!surface)return;
    const w=surface.clientWidth,h=surface.clientHeight,dpr=Math.min(devicePixelRatio||1,2);
    if(surface.width!==Math.round(w*dpr)||surface.height!==Math.round(h*dpr)){surface.width=Math.round(w*dpr);surface.height=Math.round(h*dpr);}
    const c=surface.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
    c.translate(w/2,h/2);c.scale(camera.zoom,camera.zoom);c.translate(-camera.x,-camera.y);
    // Transparent ink layer makes erasing work at every zoom level.
    c.save();c.beginPath();c.rect(0,0,SIZE,SIZE);c.clip();
    for(const s of strokes)drawStroke(c,s);
    c.restore();c.globalCompositeOperation='source-over';
    const zoom=ctx.app.querySelector('.drawing-zoom');if(zoom)zoom.textContent=Math.round(camera.zoom*100)+'%';
    updateCursor();
  }
  function updateCursor(){
    if(!surface)return;
    const active=editable();
    const painting=active&&tool!=='pan';
    surface.classList.toggle('is-brush',painting);surface.classList.toggle('is-pan',active&&tool==='pan');
    const ring=ctx.app.querySelector('.brush-cursor');if(!ring)return;
    ring.style.display=painting&&cursorPoint?'block':'none';
    if(!cursorPoint)return;
    const diameter=(tool==='eraser'?eraser:brush)*camera.zoom;
    const canvas=boardRect(surface),game=boardRect(ctx.app.querySelector('.drawing-game'));
    ring.style.width=ring.style.height=`${diameter}px`;ring.style.left=`${canvas.left-game.left+cursorPoint.x}px`;ring.style.top=`${canvas.top-game.top+cursorPoint.y}px`;
  }
  function drawStroke(c,s){
    c.globalCompositeOperation=s.tool==='eraser'?'destination-out':'source-over';c.strokeStyle=s.color;c.fillStyle=s.color;c.lineWidth=s.size;c.lineCap='round';c.lineJoin='round';
    c.beginPath();c.moveTo(...s.points[0]);for(const p of s.points.slice(1))c.lineTo(...p);
    if(s.points.length===1){c.arc(...s.points[0],s.size/2,0,Math.PI*2);c.fill();}else c.stroke();
  }
  function bounds(){
    if(!strokes.length)return null;
    // Measure actual remaining ink, including erasures, rather than the page size.
    const preview=document.createElement('canvas');preview.width=preview.height=512;
    const c=preview.getContext('2d',{willReadFrequently:true});c.scale(1/8,1/8);strokes.forEach(s=>drawStroke(c,s));
    const pixels=c.getImageData(0,0,512,512).data;let x0=512,y0=512,x1=0,y1=0,found=false;
    for(let y=0;y<512;y++)for(let x=0;x<512;x++)if(pixels[(y*512+x)*4+3]){found=true;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
    return found?{x:x0*8,y:y0*8,w:Math.max(80,(x1-x0+1)*8),h:Math.max(80,(y1-y0+1)*8)}:null;
  }
  function fit(){if(!surface)return;const b=bounds()||{x:SIZE/2-600,y:SIZE/2-400,w:1200,h:800};camera={x:b.x+b.w/2,y:b.y+b.h/2,zoom:Math.min(3,(surface.clientWidth-48)/(b.w+80),(surface.clientHeight-48)/(b.h+80))};camera.zoom=Math.max(.005,camera.zoom);paint();}
  function fitPhrase(){
    const phrase=ctx.app.querySelector('.revealed-phrase');if(!phrase)return;phrase.style.fontSize='';
    let size=parseFloat(getComputedStyle(phrase).fontSize);
    while(size>14&&(phrase.scrollHeight>phrase.clientHeight||phrase.scrollWidth>phrase.clientWidth)){size--;phrase.style.fontSize=`${size}px`;}
  }
  function zoomAt(factor,p={x:surface.clientWidth/2,y:surface.clientHeight/2}){
    const before=world(p),z=Math.min(5,Math.max(.04,camera.zoom*factor));camera.zoom=z;camera.x=before[0]-(p.x-surface.clientWidth/2)/z;camera.y=before[1]-(p.y-surface.clientHeight/2)/z;paint();
  }
  function editable(){return !reading&&!locked&&Date.now()+ctx.offset<deadline&&ctx.state.game.phase==='drawing';}
  function save(){
    clearTimeout(saveTimer);saveTimer=null;if(reading||locked||!['text','drawing'].includes(ctx.state.game.phase)||!ctx.state.selfId)return;
    const payload={round:ctx.state.game.round,...ctx.state.game.phase==='text'?{text}:{strokes}};
    ctx.request('game-draft',payload).catch(error=>{if(Date.now()+ctx.offset<deadline)ctx.toast(error.message);});
  }
  function scheduleSave(){if(!saveTimer)saveTimer=setTimeout(save,200);}
  function setFocus(value){
    if(value&&(!editable()||ctx.app.querySelector('.booklet-exchanging,.booklet-turning,.arriving')))return;
    active=null;gesture=null;pointers.clear();cursorPoint=null;focused=value;
    document.body.classList.toggle('drawing-focus',focused);
    ctx.app.querySelector('.drawing-game')?.classList.toggle('is-focused',focused);
    const header=document.querySelector('.site-header');if(header)header.inert=focused;
    const button=ctx.app.querySelector('[data-draw-focus]');if(button){button.textContent=focused?'Exit draw mode':'Draw mode';button.setAttribute('aria-pressed',String(focused));}
    if(!focused&&!locked&&frame?.round===ctx.state.game.round)save();
    requestAnimationFrame(()=>{fit();updateCursor();});
  }
  function bindCanvas(){
    surface.addEventListener('pointerleave',()=>{cursorPoint=null;updateCursor();});
    surface.addEventListener('pointerdown',e=>{
      if(!editable())return;
      e.preventDefault();surface.setPointerCapture(e.pointerId);pointers.set(e.pointerId,local(e));
      if(pointers.size===2){if(active){strokes.pop();active=null;}const p=[...pointers.values()];gesture={distance:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y),middle:{x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2}};paint();return;}
      if(pointers.size===1&&editable()&&tool!=='pan'){
        if(strokes.length>=1000||strokes.reduce((n,s)=>n+s.points.length,0)>=23900)return ctx.toast('This page is full.');
        active={tool,color,size:tool==='eraser'?eraser:brush,points:[world(local(e))]};strokes.push(active);redo=[];paint();
      }
    });
    surface.addEventListener('pointermove',e=>{
      cursorPoint=e.pointerType==='touch'?null:local(e);updateCursor();
      if(!pointers.has(e.pointerId))return;e.preventDefault();const previous=pointers.get(e.pointerId),p=local(e);pointers.set(e.pointerId,p);
      if(pointers.size>=2){const ps=[...pointers.values()],middle={x:(ps[0].x+ps[1].x)/2,y:(ps[0].y+ps[1].y)/2},distance=Math.hypot(ps[0].x-ps[1].x,ps[0].y-ps[1].y);
        if(gesture){camera.x-=(middle.x-gesture.middle.x)/camera.zoom;camera.y-=(middle.y-gesture.middle.y)/camera.zoom;zoomAt(distance/Math.max(1,gesture.distance),middle);}gesture={distance,middle};paint();return;}
      if(active&&editable()){const point=world(p),last=active.points.at(-1);if(Math.hypot(point[0]-last[0],point[1]-last[1])>1){if(strokes.reduce((n,s)=>n+s.points.length,0)<24000)active.points.push(point);paint();scheduleSave();}}
      else {camera.x-=(p.x-previous.x)/camera.zoom;camera.y-=(p.y-previous.y)/camera.zoom;paint();}
    });
    const end=e=>{pointers.delete(e.pointerId);if(pointers.size<2)gesture=null;if(active){active=null;save();}};
    surface.addEventListener('pointerup',end);surface.addEventListener('pointercancel',end);
    surface.addEventListener('wheel',e=>{if(!editable())return;e.preventDefault();zoomAt(e.deltaY<0?1.12:1/1.12,local(e));},{passive:false});
    observer=new ResizeObserver(()=>{if(focused)paint();else fit();});observer.observe(surface);
  }
  function toolIcon(name){const paths={brush:'M4 16 15 5l4 4L8 20H4v-4M14 6l4 4',eraser:'m4 14 9-10 7 7-9 10H7l-3-4v-3M10 8l7 7',pan:'M9 12V5a2 2 0 0 1 4 0v7-2a2 2 0 0 1 4 0v5l2-2 2 2-5 7H9l-6-8 2-2 4 4',undo:'M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12',redo:'m16 5 5 5-5 5m5-5H10a6 6 0 0 0 0 12'};return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"></path></svg>`;}
  function tools(){return `<div class="drawing-tools" aria-label="Drawing tools"><div class="drawing-tool-group"><button data-draw="brush" aria-label="Brush" aria-pressed="true">${toolIcon('brush')}</button><button data-draw="eraser" aria-label="Eraser">${toolIcon('eraser')}</button><button data-draw="pan" aria-label="Move page">${toolIcon('pan')}</button></div><div class="drawing-brush-settings"><input type="color" aria-label="Brush color" value="${color}"><label class="brush-size">Size <input type="range" aria-label="Brush size" min="1" max="120" value="${brush}"></label></div><div class="drawing-colors">${colors.map(c=>`<button data-color="${c}" style="--ink:${c}" aria-label="Color ${c}"></button>`).join('')}</div><div class="drawing-tool-group history-tools"><button data-draw="undo" aria-label="Undo">${toolIcon('undo')}</button><button data-draw="redo" aria-label="Redo">${toolIcon('redo')}</button></div><div class="drawing-navigation"><button data-draw="out" aria-label="Zoom out">&#8722;</button><output class="drawing-zoom"></output><button data-draw="in" aria-label="Zoom in">+</button><button data-draw="fit">Fit</button></div></div>`;}
  function paper(content,entry=''){
    const g=ctx.state.game,r=g.reveal,composing=['text','drawing'].includes(g.phase);
    const number=r?(r.cover?'Cover':`${r.pageIndex+1} / ${r.pageCount}`):composing?`${g.round+1} / ${g.totalRounds}`:'';
    const canTurn=canRevealControl();
    const back=r?canTurn&&r.pageIndex>=0:!g.submitted&&g.previous&&!reading;
    const next=r?canTurn:!g.submitted&&g.previous&&reading;
    const finish=canTurn&&r.pageIndex===r.pageCount-1;
    const button=(direction,label,action)=>`<button class="rail-button booklet-nav booklet-${direction}" ${r?'data-book':'data-turn'}="${action}">${label}</button>`;
    const owner=r?.ownerId || (composing && g.bookletOwners[ctx.state.selfId]);
    const binding=owner?` style="--book-color:${bookColor(owner)}"`:'';
    return `<div class="drawing-workspace has-booklet-nav">${back?button('back','Back','back'):''}<div class="drawing-page"${binding}><div class="drawing-page-content">${content}</div><footer class="drawing-page-footer"><span class="drawing-page-number">${number}</span></footer>${composing?'<div class="drawing-page-timer" role="timer" aria-label="Time remaining"><i></i></div>':''}</div>${next?button('next',finish?'Finish':'Next',finish?'finish-book':'next'):''}${entry}</div>`;
  }
  function bookColor(id){
    return ctx.seatColor(id);
  }
  function bookletAvatar(id){
    const seats=ctx.state.players,index=seats.findIndex(p=>p.id===id);
    return index<0?'':ctx.avatar(seats[index],index);
  }
  function volunteerBadge(id){
    return ctx.state.game.volunteerId===id?'<span class="drawing-volunteer-badge" role="img" aria-label="Volunteering">✋</span>':'';
  }
  function shownBadge(id){
    return ctx.state.game.shownIds.includes(id)?'<span class="drawing-ready-badge" role="img" aria-label="Booklet shown">✓</span>':'';
  }
  function cover(id){
    const owner=ctx.state.players.find(p=>p.id===id);
    return `<div class="book-cover" style="--book-color:${bookColor(id)}"><div class="cover-label"><span class="drawing-seat-avatar">${bookletAvatar(id)}${volunteerBadge(id)}${shownBadge(id)}</span><h2>${ctx.esc(owner.name)}'s booklet</h2></div></div>`;
  }
  function heldBooklet(owner,unready=false) {
    return `<div class="held-booklet held-cover">${cover(owner)}</div>${unready?'<button class="drawing-ready drawing-ready-position" id="drawing-ready" type="button" aria-pressed="true">Unready</button>':''}`;
  }
  function revealedPage(reveal,g){
    const owner=ctx.state.players.find(player=>player.id===reveal.ownerId);
    const name=ctx.esc(owner.name);
    if(reveal.cover||g.phase==='closing'||g.finished)return paper(cover(owner.id));
    const opening=reveal.pageIndex===0;
    const page=!reveal.page?'<div class="booklet-wait"><h2>Open booklet</h2></div>':reveal.page.kind==='drawing'
      ?'<canvas class="drawing-canvas" aria-label="Booklet drawing"></canvas>'
      :`<div class="revealed-phrase">${opening?`<span>${name}'s starting word or phrase</span>`:''}<strong>${ctx.esc(reveal.page.text)||'No phrase submitted'}</strong></div>`;
    return paper(`<header class="booklet-heading">${bookletAvatar(owner.id)}<h2>${name}'s booklet</h2><span>Booklet ${reveal.number} of ${g.totalRounds}</span></header><div class="booklet-page-body">${page}</div>`);
  }
  function waitingPage(g){
    if(g.phase==='returning')return paper('<div class="booklet-wait" role="status"><h2>Booklets are coming home</h2></div>');
    const self=ctx.state.selfId;
    const canChoose=ctx.host&&g.phase==='reveal-ready'&&g.players.some(p=>p.id!==self&&!g.shownIds.includes(p.id));
    return `${canChoose?'<p class="drawing-volunteer-prompt" role="status">Select someone to volunteer next</p>':''}
      ${self?heldBooklet(self):''}`;
  }
  function drawingView(game){
    if(game.bookletOwners)return game;
    // A server that is still running its previous build can publish a round without booklet metadata.
    const seats=game.players;
    const bookletOwners=Object.fromEntries(seats.map((seat,index)=>[seat.id,seats[(index-game.round+seats.length)%seats.length].id]));
    const reveal=game.reveal?{...game.reveal,number:game.reveal.bookIndex+1}:null;
    return {...game,bookletOwners,reveal,shownIds:seats.slice(0,game.reveal?.bookIndex??0).map(seat=>seat.id),phraseLimit:64};
  }
  function tick(){
    const remaining=Math.max(0,deadline-Date.now()-ctx.offset),seconds=Math.ceil(remaining/1000),timer=ctx.app.querySelector('.drawing-page-timer');
    if(timer){timer.hidden=locked||!ctx.state.game.timer;timer.setAttribute('aria-label',Number.isFinite(seconds)?`${seconds} seconds remaining`:'No time limit');timer.classList.toggle('urgent',seconds<=10);timer.querySelector('i').style.transform=`scaleX(${Math.min(1,remaining/(ctx.state.game.timer?.duration||1))})`;}
    const ready=ctx.app.querySelector('#drawing-ready');
    if(ready)ready.disabled=pending||seconds===0;
    if(seconds===0){const input=ctx.app.querySelector('#drawing-phrase');if(input)input.disabled=true;}
  }
  function motion(node,frames,options,cleanup=()=>{}){
    const animation=node.animate(frames,options);
    motions.add(animation);
    const done=()=>{motions.delete(animation);cleanup();};
    animation.finished.then(done,()=>motions.delete(animation));
  }
  function handoff(before,g,game){
    const area=boardRect(game);
    const stations=Object.fromEntries([...game.querySelectorAll('[data-booklet-station]')].map(station=>[station.dataset.bookletStation,station]));
    const received=Object.fromEntries(Object.entries(g.bookletOwners).map(([holder,owner])=>[owner,holder]));
    game.classList.add('booklets-in-transit');
    const flights=Object.entries(before.bookletOwners).flatMap(([holder,owner])=>{
      const start=boardRect(stations[holder]),end=boardRect(stations[received[owner]]);
      if(!start?.width||!end?.width||holder===received[owner])return [];
      const traveling=document.createElement('span');
      traveling.className='drawing-booklet drawing-booklet-flight';
      traveling.setAttribute('aria-hidden','true');
      traveling.dataset.owner=owner;
      traveling.style.cssText=`left:${start.left-area.left}px;top:${start.top-area.top}px;width:${start.width}px;height:${start.height}px;--book-color:${bookColor(owner)}`;
      game.append(traveling);
      return [{traveling,x:end.left-start.left,y:end.top-start.top}];
    });
    if(!flights.length){game.classList.remove('booklets-in-transit');return;}
    let remaining=flights.length;
    flights.forEach(({traveling,x,y},index)=>{
      const dip=x>0?66:32;
      motion(traveling,[
        {transform:'translate(0,0) rotate(0) scale(1)'},
        {transform:`translate(${x*.48}px,${y*.5+dip}px) rotate(${x>0?24:-20}deg) scale(1.42)`,offset:.5},
        {transform:`translate(${x}px,${y}px) rotate(0) scale(1)`}
      ],{duration:1000,delay:index*22,easing:'ease-in-out',fill:'both'},()=>{
        traveling.remove();
        if(!--remaining)game.classList.remove('booklets-in-transit');
      });
    });
  }
  function copyExchangeFace(page){
    const copy=page.cloneNode(true);
    copy.inert=true;
    copy.querySelectorAll('button').forEach(button=>button.remove());
    copy.setAttribute('aria-hidden','true');
    copy.removeAttribute('tabindex');
    for(const element of copy.querySelectorAll('[id]'))element.removeAttribute('id');
    copy.querySelector('.drawing-prompt')?.classList.remove('drawing-prompt');
    const canvas=page.querySelector('canvas');
    if(canvas?.width&&canvas.height){
      const ink=document.createElement('img');
      const width=canvas.parentElement.clientWidth,height=canvas.parentElement.clientHeight;
      ink.src=canvas.toDataURL();
      ink.style.cssText=`position:absolute;left:${canvas.offsetLeft/width*100}%;top:${canvas.offsetTop/height*100}%;width:${canvas.offsetWidth/width*100}%;height:${canvas.offsetHeight/height*100}%`;
      copy.querySelector('canvas').replaceWith(ink);
    }
    return copy;
  }
  function leaflet(game,front,rect,station,owner,incoming,finish){
    const area=boardRect(game);
    const dx=station.left+station.width/2-(rect.left+rect.width/2);
    const dy=station.top+station.height/2-(rect.top+rect.height/2);
    const carrier=document.createElement('div');
    carrier.className='booklet-exchange';
    carrier.dataset.exchange=incoming?'incoming':'outgoing';
    carrier.setAttribute('aria-hidden','true');carrier.inert=true;
    carrier.style.cssText=`left:${rect.left-area.left}px;top:${rect.top-area.top}px;width:${rect.width}px;height:${rect.height}px;--book-color:${bookColor(owner)}`;
    front.classList.add('booklet-exchange-front');
    const back=document.createElement('span');
    back.className='drawing-booklet booklet-exchange-back';
    carrier.append(front,back);
    game.append(carrier);

    const transform=(x,y,w,h,turn,tilt)=>`perspective(950px) translate(${x}px,${y}px) rotateZ(${tilt}deg) rotateY(${turn}deg) scale(${w},${h})`;
    const open={transform:transform(0,0,1,1,0,0)};
    const closed={transform:transform(dx,dy,station.width/rect.width,station.height/rect.height,incoming?180:-180,0)};
    const curved=incoming
      ?[{transform:transform(dx*.87+35,dy*.69,.19,.19,161,13),offset:.34},
        {transform:transform(dx*.21+17,dy*.23,.7,.7,58,4),offset:.76}]
      :[{transform:transform(dx*.22-42,dy*.13,.82,.82,-33,-5),offset:.25},
        {transform:transform(dx*.76-27,dy*.67,.23,.23,-145,-13),offset:.69}];
    motion(carrier,incoming?[closed,...curved,open]:[open,...curved,closed],{duration:1100,easing:'ease-in-out',fill:'both'},()=>{
      carrier.remove();finish();
    });
  }
  function exchangeBooklets(game,before,g,self,outgoing,arrived){
    const stations=[...game.querySelectorAll('[data-booklet-station]')];
    const sent=before.bookletOwners[self];
    const received=g.bookletOwners[self];
    const destination=boardRect(stations.find(node=>node.dataset.owner===sent));
    const sender=boardRect(stations.find(node=>before.bookletOwners[node.dataset.bookletStation]===received));
    const page=game.querySelector('.drawing-workspace > .drawing-page');
    if(!page||!destination?.width||!sender?.width)return arrived();

    const incoming=copyExchangeFace(page);
    if(g.phase==='returning')incoming.innerHTML=cover(received);
    const rect=boardRect(page);
    game.classList.add('booklet-exchanging');
    let remaining=2;
    const finished=()=>{if(!--remaining){game.classList.remove('booklet-exchanging');arrived();}};
    leaflet(game,outgoing.face,outgoing.rect,destination,sent,false,finished);
    leaflet(game,incoming,rect,sender,received,true,finished);
  }
  function bookletStation(game,owner){
    const station=[...game.querySelectorAll('[data-booklet-station]')].find(node=>node.dataset.bookletStation===owner);
    return boardRect(station);
  }
  function flyCover(game,owner,from,to,held,done){
    if(!from?.width||!to?.width){done();return;}
    const area=boardRect(game);
    const flight=document.createElement('div');
    flight.className=`booklet-cover-flight ${held?'held-cover':''}`;
    flight.inert=true;flight.setAttribute('aria-hidden','true');
    flight.innerHTML=cover(owner);game.append(flight);
    const pose=rect=>({left:`${rect.left-area.left}px`,top:`${rect.top-area.top}px`,width:`${rect.width}px`,height:`${rect.height}px`});
    motion(flight,[pose(from),pose(to)],{duration:640,easing:'cubic-bezier(.36,.05,.24,1)',fill:'both'},()=>{
      flight.remove();done();
    });
  }
  function openFromHand(game,page,owner,from,held,showCover){
    const jacket=document.createElement('div');
    jacket.className=`arrival-cover ${held?'held-cover':''}`;
    jacket.innerHTML=cover(owner);page.append(jacket);
    game.classList.add('booklet-opening');
    flyCover(game,owner,from,boardRect(page),held,()=>{
      game.classList.remove('booklet-opening');
      if(showCover){jacket.remove();return;}
      const sheet=copyExchangeFace(page);
      jacket.remove();flipPage(game,sheet,1);
    });
  }
  function closeToHand(game,page,leaf,owner,hand,expanded){
    if(hand)page.classList.add('held-cover');
    game.classList.add('booklet-closing');
    const close=()=>flipPage(game,leaf,-1,()=>{
      game.classList.add('booklet-landing');
      const target=hand?boardRect(hand):bookletStation(game,owner);
      flyCover(game,owner,boardRect(page),target,!!hand,()=>{
        page.closest('.drawing-workspace').remove();
        game.classList.remove('booklet-closing','booklet-landing');
      });
    });
    if(!expanded){close();return;}
    const rect=boardRect(page);
    mountSheet(game,leaf,rect,73);
    leaf.style.transformOrigin='top left';
    motion(leaf,[
      {transform:`translate(${expanded.left-rect.left}px,${expanded.top-rect.top}px) scale(${expanded.width/rect.width},${expanded.height/rect.height})`},
      {transform:'none'}
    ],{duration:240,easing:'ease-out'},()=>{
      leaf.style.removeProperty('transform-origin');close();
    });
  }
  function mountSheet(game,sheet,rect,zIndex){
    const area=boardRect(game);
    sheet.classList.add('turn-sheet');
    Object.assign(sheet.style,{left:rect.left-area.left+'px',top:rect.top-area.top+'px',width:rect.width+'px',height:rect.height+'px',zIndex});
    game.append(sheet);
  }
  // Keep the turning sheet outside the paper's clipping rectangle. Going
  // back puts the previous page down over the current one, spine first.
  function flipPage(game,old,direction,done=()=>{}){
    const page=game.querySelector('.drawing-workspace > .drawing-page');
    const leaf=direction>0?old:copyExchangeFace(page);
    const rect=boardRect(page);
    if(direction<0)mountSheet(game,old,rect,73);
    mountSheet(game,leaf,rect,74);
    leaf.dataset.flip=direction>0?'forward':'backward';
    game.classList.add('booklet-turning');
    const depth=Math.max(900,rect.width*2);
    const frames=[0,32,67,94].map((angle,i)=>({
      transform:`perspective(${depth}px) rotateY(-${angle}deg) skewY(${[0,-1,-2,0][i]}deg)`,
      filter:`brightness(${[1,.98,.83,.66][i]})`,
      boxShadow:`${i*8}px 5px ${8+i*9}px #351c1240`
    }));
    motion(leaf,direction>0?frames:frames.reverse(),{duration:560,easing:'ease-in-out'},()=>{
      old.remove();leaf.remove();game.classList.remove('booklet-turning');done();
    });
  }
  function render(context,localTurn=0){
    const g=drawingView(context.state.game),reveal=g.reveal;
    ctx={...context,state:{...context.state,game:g}};
    const composing=['text','drawing'].includes(g.phase)&&!!ctx.state.selfId;
    const fresh=frame?.id!==g.id||frame.round!==g.round;
    if(fresh){
      reading=!!g.previous;
      draft={text:g.draft?.text||'',strokes:structuredClone(g.draft?.strokes||[]),redo:[]};
    }
    if(g.submitted)reading=false;
    const nextKey=`${g.id}:${g.phase}:${g.round}:${reveal?.ownerId}:${reveal?.pageIndex}:${ctx.state.selfId}:${ctx.host}:${canRevealControl()}:${reading}:${!!g.submitted}`;
    locked=!!g.submitted||!ctx.state.selfId;deadline=g.timer?.endsAt??Infinity;
    if(key===nextKey&&ctx.app.querySelector('.drawing-game')){updateStatus();tick();return;}
    const before=frame?.id===g.id?frame:null;
    const changingRound=before&&before.round!==g.round;
    const closing=before?.phase==='reveal'&&g.phase==='closing';
    const ready=before&&!before.submitted&&g.submitted;
    const reopening=before?.submitted&&composing&&!g.submitted&&!changingRound;
    if(reopening&&g.phase==='text')draft.text=g.draft?.text||'';
    const direction=localTurn||(closing||ready?-1:before?.phase==='reveal'&&g.phase==='reveal'&&before.reveal.ownerId===reveal.ownerId?Math.sign(reveal.pageIndex-before.reveal.pageIndex):0);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const previousPage=ctx.app.querySelector('.drawing-workspace > .drawing-page');
    const expanded=focused&&ready&&!reduced?boardRect(previousPage):null;
    const leaf=direction&&!reduced&&previousPage?copyExchangeFace(previousPage):null;
    if(focused&&(ready||changingRound))setFocus(false);
    const previousHeld=ctx.app.querySelector('.held-booklet');
    const outgoingPage=before?.submitted?(ctx.app.querySelector('.booklet-cover-flight')||previousHeld||previousPage):previousPage;
    const outgoing=changingRound&&outgoingPage&&ctx.state.selfId&&!reduced?{face:copyExchangeFace(outgoingPage),rect:boardRect(outgoingPage)}:null;
    if(outgoing&&before.submitted){
      outgoing.face.classList.remove('held-booklet','booklet-cover-flight');
      outgoing.face.classList.add('drawing-page');
    }
    const held=boardRect(previousHeld);
    const pageFocus=direction&&reveal&&document.activeElement?.closest('.drawing-workspace,[data-book="finish-book"]')?document.activeElement.dataset.book||'page':null;
    unmount();key=nextKey;frame=g;tool='brush';pending=false;bookPending=false;
    const source=reveal?.page||g.previous;
    text=draft.text;redo=draft.redo;
    strokes=reading||reveal?structuredClone(source?.strokes||[]):draft.strokes;
    const spectator=!ctx.state.selfId;
    const owner=g.bookletOwners[ctx.state.selfId];
    let body;
    if(g.finished)body=ctx.resultWindow(ctx.resultPeople(g.players.map(p=>p.id),'Booklets complete!'));
    else if(g.phase==='closing'&&reveal.ownerId===ctx.state.selfId)body=(closing&&!reduced?revealedPage(reveal,g):'')+heldBooklet(reveal.ownerId);
    else if(reveal)body=revealedPage(reveal,g);
    else if(['returning','reveal-ready','volunteering'].includes(g.phase))body=waitingPage(g);
    else if(spectator){body='<div class="drawing-wait"><h2>Booklets in the making</h2></div>';}
    else if(locked)body=(ready&&!reduced?paper(cover(owner)):'')+heldBooklet(owner,true);
    else if(reading){
      body=paper(source.kind==='drawing'
        ?'<canvas class="drawing-canvas" aria-label="Drawing to describe"></canvas>'
        :`<div class="revealed-phrase"><strong>${ctx.esc(source.text)||'Anything you like'}</strong></div>`);
    }else{
      const draw=g.phase==='drawing';
      const readyButton=`<button class="drawing-ready ${draw?'drawing-ready-position':''}" id="drawing-ready" type="${draw?'button':'submit'}">Ready</button>`;
      body=draw?paper('<canvas class="drawing-canvas" aria-label="Drawing canvas" tabindex="0"></canvas>',readyButton)+tools()
        :paper(`<form class="drawing-word-form phrase-entry"><label for="drawing-phrase">${source?'What does this drawing show?':'Type a word or phrase'}</label><input id="drawing-phrase" aria-label="Word or phrase" maxlength="${g.phraseLimit}" autocomplete="off" value="${ctx.esc(text)}">${readyButton}</form>`);
    }
    let action='';
    if(composing&&!locked&&!reading&&g.phase==='drawing')action='<button class="rail-button" data-draw-focus aria-pressed="false">Draw mode</button>';
    if(!spectator&&['reveal-ready','volunteering'].includes(g.phase))action=`<button class="rail-button" data-book="start-book" ${g.phase!=='reveal-ready'||g.shownIds.includes(ctx.state.selfId)?'disabled':''}>Volunteer</button>`;
    const opponentCount=ctx.state.players.length-Number(Boolean(ctx.state.selfId));
    ctx.app.innerHTML=`<section class="drawing-game phase-${g.phase} ${g.previous?'has-previous':''}${reveal?' has-open-book':''}"><div class="drawing-opponents player-roster" style="--opponent-count:${opponentCount}"></div>${body}<span class="brush-cursor" aria-hidden="true"></span><aside class="drawing-actions">${ctx.reactionPicker()}${action}</aside></section>`;
    surface=ctx.app.querySelector('canvas');if(surface){bindCanvas();fit();}
    else if(ctx.app.querySelector('.revealed-phrase')){observer=new ResizeObserver(fitPhrase);observer.observe(ctx.app.querySelector('.drawing-page'));fitPhrase();}
    ctx.app.querySelector('[data-draw-focus]')?.addEventListener('click',()=>setFocus(!focused));
    const input=ctx.app.querySelector('#drawing-phrase');input?.addEventListener('input',()=>{text=input.value;scheduleSave();});
    ctx.app.querySelector('form')?.addEventListener('submit',e=>{e.preventDefault();submit();});
    ctx.app.querySelector('#drawing-ready[type="button"]')?.addEventListener('click',submit);
    ctx.app.querySelectorAll('[data-turn]').forEach(button=>button.onclick=()=>{
      if(pending||ctx.app.querySelector('.booklet-turning'))return;
      if(!reading){draft={text,strokes,redo};if(saveTimer)save();}
      reading=button.dataset.turn==='back';
      render(ctx,reading?-1:1);
    });
    ctx.app.querySelector('.drawing-opponents').addEventListener('click',event=>{
      const button=event.target.closest('[data-drawing-volunteer]');
      if(button)moveBook('start-book',button.dataset.drawingVolunteer);
    });
    bindBookControls(reveal);
    if(pageFocus){
      const action=pageFocus==='next'&&reveal.pageIndex===reveal.pageCount-1?'finish-book':pageFocus;
      const button=ctx.app.querySelector(`[data-book="${action}"]:not(:disabled)`);
      (button||ctx.app.querySelector('.drawing-page')).focus({preventScroll:true});
    }
    ctx.app.querySelectorAll('[data-draw]').forEach(b=>b.onclick=()=>{
      const a=b.dataset.draw;
      if(a==='fit')return fit();if(a==='in'||a==='out')return zoomAt(a==='in'?1.3:1/1.3);
      if(!editable())return;
      if(a==='undo'&&strokes.length)redo.push(strokes.pop());else if(a==='redo'&&redo.length)strokes.push(redo.pop());
      else if(['brush','eraser','pan'].includes(a)){tool=a;ctx.app.querySelectorAll('[data-draw]').forEach(v=>v.setAttribute('aria-pressed',String(v.dataset.draw===tool)));const slider=ctx.app.querySelector('[type=range]');slider.value=tool==='eraser'?eraser:brush;slider.setAttribute('aria-label',tool==='eraser'?'Eraser size':'Brush size');}
      paint();scheduleSave();
    });
    const colorInput=ctx.app.querySelector('[type=color]');colorInput?.addEventListener('input',e=>{color=e.target.value;});
    ctx.app.querySelectorAll('[data-color]').forEach(b=>b.onclick=()=>{color=b.dataset.color;colorInput.value=color;});
    ctx.app.querySelector('[type=range]')?.addEventListener('input',e=>{if(tool==='eraser')eraser=+e.target.value;else brush=+e.target.value;updateCursor();});
    updateStatus();tick();clockTimer=setInterval(tick,200);
    const game=ctx.app.querySelector('.drawing-game');
    const page=game.querySelector('.drawing-workspace > .drawing-page');
    if(before?.phase==='reveal-ready'&&g.phase==='volunteering')ctx.sound?.('volunteer');
    if(reduced)return;
    // The final submission can advance the server round in the same update.
    // Close the outgoing draft before starting either flight.
    function pass(arrived){
      const exchange=()=>{
        handoff(before,g,game);
        if(outgoing)exchangeBooklets(game,before,g,ctx.state.selfId,outgoing,arrived);
      };
      if(!outgoing||before.submitted)return exchange();
      const front=outgoing.face;
      outgoing.face=front.cloneNode(false);
      outgoing.face.innerHTML=cover(before.bookletOwners[ctx.state.selfId]);
      const rect=boardRect(page),area=boardRect(game);
      outgoing.rect=rect;
      for(const sheet of [front,outgoing.face]){
        sheet.classList.add('turn-sheet');
        Object.assign(sheet.style,{left:rect.left-area.left+'px',top:rect.top-area.top+'px',width:rect.width+'px',height:rect.height+'px'});
        game.append(sheet);
      }
      motion(outgoing.face,[{transform:'perspective(1500px) rotateY(-90deg)'},{transform:'none'}],{duration:480,easing:'ease-in-out'},()=>{
        front.remove();outgoing.face.remove();
        outgoing.face.classList.remove('turn-sheet');
        outgoing.face.removeAttribute('style');
        exchange();
      });
    }
    if(composing&&fresh&&!locked){
      const jacket=document.createElement('div');
      jacket.innerHTML=cover(owner);
      jacket.className='arrival-cover';
      page.append(jacket);
      game.classList.add('arriving');
      const open=()=>{
        const sheet=copyExchangeFace(page);
        jacket.remove();
        flipPage(game,sheet,1,()=>game.classList.remove('arriving'));
      };
      if(outgoing){
        ctx.sound?.('handoff');
        pass(open);
      }else motion(page,[{transform:'translateY(115vh) rotate(6deg)'},{transform:'none',offset:.68},{transform:'none'}],{duration:1150,easing:'ease-out'},open);
    }else if(changingRound){
      ctx.sound?.('handoff');
      pass(()=>{});
    }else if(reopening){
      openFromHand(game,page,owner,held,true,false);
    }else if(['reveal-ready','volunteering'].includes(before?.phase)&&g.phase==='reveal'){
      const fromHand=reveal.ownerId===ctx.state.selfId&&!!held;
      ctx.sound?.('handoff');
      openFromHand(game,page,reveal.ownerId,fromHand?held:bookletStation(game,reveal.ownerId),fromHand,reveal.cover);
    }else if((closing||ready)&&leaf){
      if(closing)ctx.sound?.('handoff');
      closeToHand(game,page,leaf,reveal?.ownerId||owner,game.querySelector('.held-booklet'),expanded);
    }else if(leaf){
      ctx.sound?.('page');
      flipPage(game,leaf,direction);
    }
  }
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&focused){event.preventDefault();setFocus(false);}});
  async function moveBook(type,ownerId){
    if(bookPending||ctx.app.querySelector('.booklet-turning,.booklet-opening'))return;
    const snapshot=key;
    bookPending=true;
    try{await ctx.request('move',{type,ownerId});}
    catch(error){ctx.toast(error.message);}
    finally{if(key===snapshot)bookPending=false;}
  }
  function bindBookControls(reveal){
    ctx.app.querySelectorAll('[data-book]').forEach(button=>{
      button.onclick=()=>moveBook(button.dataset.book,button.dataset.owner);
    });
    if(!canRevealControl())return;
    const page=ctx.app.querySelector('.drawing-page');
    let swipe=null;
    const turn=direction=>{
      if(direction>0&&reveal.pageIndex<reveal.pageCount-1)moveBook('next');
      if(direction<0&&reveal.pageIndex>=0)moveBook('back');
    };
    page.tabIndex=0;page.setAttribute('aria-label','Booklet page');
    page.addEventListener('keydown',event=>{
      if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
      event.preventDefault();
      turn(event.key==='ArrowRight'?1:-1);
    });
    page.addEventListener('pointerdown',event=>{
      if(event.target.closest('button'))return;
      swipe={id:event.pointerId,...local(event,page)};
      page.setPointerCapture(event.pointerId);
    });
    page.addEventListener('pointercancel',()=>{swipe=null;});
    page.addEventListener('pointerup',event=>{
      if(event.pointerId!==swipe?.id)return;
      const point=local(event,page),x=point.x-swipe.x,y=point.y-swipe.y;
      swipe=null;
      if(Math.abs(x)>=50&&Math.abs(x)>Math.abs(y)*1.5)turn(x<0?1:-1);
    });
    page.addEventListener('wheel',event=>{
      event.preventDefault();
      const now=performance.now();
      if(now-wheel.time>220)wheel={time:now,delta:0,turned:false};
      wheel.time=now;
      if(wheel.turned)return;
      const delta=Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX:event.deltaY;
      wheel.delta+=delta*(event.deltaMode===0?1:24);
      if(Math.abs(wheel.delta)<25)return;
      wheel.turned=true;
      turn(Math.sign(wheel.delta));
    },{passive:false});
  }
  function canRevealControl(){const reveal=ctx.state.game.reveal;if(!reveal||ctx.state.game.phase!=='reveal')return false;const owner=ctx.state.players.find(p=>p.id===reveal.ownerId);return ctx.state.selfId===reveal.ownerId||(ctx.host&&(owner?.bot||!owner?.connected));}
  async function submit(){
    if(pending||Date.now()+ctx.offset>=deadline||ctx.app.querySelector('.booklet-exchanging,.booklet-turning,.booklet-opening,.booklet-closing,.arriving'))return;
    const {round,phase,submitted}=ctx.state.game;
    if(!submitted&&phase==='text'&&!text.trim())return ctx.toast('Write a word or phrase first.');
    if(!submitted)draft={text,strokes,redo};
    pending=true;clearTimeout(saveTimer);saveTimer=null;const b=ctx.app.querySelector('#drawing-ready');if(b)b.disabled=true;
    const input=ctx.app.querySelector('#drawing-phrase');if(input)input.disabled=true;
    const move=submitted?{type:'unready',round}:{type:'submit',round,...phase==='text'?{text}:{strokes}};
    try{await ctx.request('move',move);if(!submitted)ctx.sound?.('ready');}
    catch(e){ctx.toast(e.message);}
    finally{if(b?.isConnected){pending=false;if(input)input.disabled=false;tick();}}
  }
  function updateStatus(){
    const g=ctx.state.game;
    if(locked&&focused)setFocus(false);

    const roster=ctx.app.querySelector('.drawing-opponents');
    if(roster){
      const players=ctx.state.players;
      const self=players.findIndex(p=>p.id===ctx.state.selfId);
      const opponents=self<0?[...players].reverse():[...players.slice(self+1),...players.slice(0,self)];
      const names=Object.fromEntries(players.map(p=>[p.id,p.name]));
      roster.innerHTML=opponents.map(p=>{
        const owner=g.bookletOwners[p.id],ready=g.readyIds.includes(p.id),shown=g.shownIds.includes(p.id);
        const station=p.id===g.reveal?.ownerId&&['reveal','closing'].includes(g.phase);
        const choose=ctx.host&&g.phase==='reveal-ready'&&!shown;
        const identity=`${ctx.avatar(p,players.indexOf(p))}${ready?'<span class="drawing-ready-badge" role="img" aria-label="Ready">✓</span>':''}${volunteerBadge(p.id)}${shownBadge(p.id)}`;
        return `<div class="opponent ${ready?'submitted':''} ${station?'is-presenting':''}" data-player-id="${ctx.esc(p.id)}">
          <div class="opponent-identity"><span class="drawing-seat-items">${choose?`<button class="drawing-seat-avatar drawing-choose-volunteer" data-drawing-volunteer="${ctx.esc(p.id)}" aria-label="Choose ${ctx.esc(p.name)} to present">${identity}</button>`:`<span class="drawing-seat-avatar">${identity}</span>`}<span class="drawing-booklet" data-booklet-station="${ctx.esc(p.id)}" data-owner="${ctx.esc(owner)}" role="img" aria-label="${ctx.esc(names[owner])}'s booklet${shown?', shown':''}" style="--book-color:${bookColor(owner)}"></span></span><strong>${ctx.esc(p.name)}</strong></div></div>`;
      }).join('');
    }
    const input=ctx.app.querySelector('#drawing-phrase');if(input)input.disabled=locked||pending;
    const focusButton=ctx.app.querySelector('[data-draw-focus]');if(focusButton)focusButton.disabled=locked;
    ctx.app.querySelector('.drawing-tools')?.classList.toggle('tools-locked',locked);
    updateCursor();
  }
  const turnChoices=[30,60,90,120,null],turnLabels=['30 seconds','1 minute','1.5 minutes','2 minutes','No time limit'];
  function lobbyOptions(state,host){const index=turnChoices.indexOf(state.options.turnSeconds);return `<div class="starting-hand drawing-turn-options"><span>Time per turn</span><button data-drawing-time="-1" aria-label="Previous turn duration" ${!host||index===0?'disabled':''}>&#8249;</button><output aria-label="Turn duration">${turnLabels[index<0?1:index]}</output><button data-drawing-time="1" aria-label="Next turn duration" ${!host||index===turnChoices.length-1?'disabled':''}>&#8250;</button></div>`;}
  document.addEventListener('click',async event=>{const button=event.target.closest('[data-drawing-time]');if(!button||button.disabled)return;const index=turnChoices.indexOf(state.options.turnSeconds),next=Math.max(0,Math.min(turnChoices.length-1,index+Number(button.dataset.drawingTime)));try{await request('set-options',{turnSeconds:turnChoices[next]});}catch(error){toast(error.message);}});
  function help(){return '<h2 id="modal-title">Drawing Game</h2><ul class="quick-rules"><li>Write your opening word or phrase with no time limit. Everyone clicks Ready to start.</li><li>Booklets pass left. Draw the phrase you receive. Later drawing and guessing turns use the lobby time limit, one minute by default.</li><li>Next, describe the drawing you receive. Only the previous page is visible.</li><li>Ready closes your booklet until everyone is done. Choose Unready to reopen your page before the round advances. Timeouts save your current page.</li><li>Draw right on the booklet or select Draw mode for a larger canvas. Exit draw mode to fit your drawing into the booklet. On phones, the tool sidebar opens in Draw mode.</li><li>Draw with one finger, and use two fingers to move and zoom. The hand tool also moves the page.</li><li>When booklets return, press Volunteer to show yours. The host can also choose a highlighted player. The presenter uses Back and Next or swipes to turn pages, then presses Finish on the final page.</li></ul><button class="button dark full" data-action="close">Close</button>';}
  return {render,unmount,help,lobbyOptions};
})();
