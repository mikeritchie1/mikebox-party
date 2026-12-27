/* Drawing Game owns its screen; the platform supplies rooms, profiles and navigation. */
window.DrawingGame=(()=>{
  let ctx, key='', surface=null, strokes=[],redo=[],text='', brush=12,eraser=40,color='#202124',tool='brush',camera={x:2048,y:2048,zoom:1},pointers=new Map(),active=null,gesture=null,saveTimer,clockTimer,observer,deadline=0,locked=false,pending=false,cursorPoint=null,focused=false;
  let reading=false, draft=null;
  let frame=null, bookPending=false,wheel={time:0,delta:0,turned:false};
  const SIZE=4096, colors=['#202124','#ef4444','#f97316','#eab308','#22c55e','#06b6d4','#3b82f6','#a855f7'];
  const sizePresets=[{name:'Small',brush:6,eraser:20},{name:'Medium',brush:12,eraser:40},{name:'Large',brush:28,eraser:80}];
  const motions=new Set();
  function unmount(){focused=false;document.body.classList.remove('drawing-focus');const header=document.querySelector('.site-header');if(header)header.inert=document.body.classList.contains('header-hidden');clearTimeout(saveTimer);saveTimer=null;clearInterval(clockTimer);observer?.disconnect();key='';frame=null;surface=null;cursorPoint=null;active=null;gesture=null;pointers.clear();motions.forEach(animation=>animation.cancel());}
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
    const active=focused&&editable();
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
    return found?{x:x0*8,y:y0*8,w:(x1-x0+1)*8,h:(y1-y0+1)*8}:null;
  }
  function fit(){
    if(!surface)return;
    const ink=bounds();
    const revealed=surface.matches('.booklet-page-body canvas');
    const b=ink||{x:SIZE/2-600,y:SIZE/2-400,w:1200,h:800};
    const width=surface.clientWidth,height=surface.clientHeight;
    const zoom=revealed
      ? Math.min(width*.92/b.w,height*.92/b.h,3)
      : Math.min((width-48)/(Math.max(80,b.w)+80),(height-48)/(Math.max(80,b.h)+80),3);
    camera={x:b.x+b.w/2,y:b.y+b.h/2,zoom:Math.max(.005,zoom)};
    paint();
  }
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
    if(value&&(!editable()||ctx.app.querySelector('.booklet-turning,.booklet-opening')))return;
    const closeReady=focused&&!value&&ctx.state.game.submitted&&ctx.state.game.phase==='drawing';
    if(closeReady)save();
    active=null;gesture=null;pointers.clear();cursorPoint=null;focused=value;
    if(closeReady){key='';render(ctx,-1);return;}
    document.body.classList.toggle('drawing-focus',focused);
    ctx.app.querySelector('.drawing-game')?.classList.toggle('is-focused',focused);
    const header=document.querySelector('.site-header');if(header)header.inert=focused||document.body.classList.contains('header-hidden');
    const button=ctx.app.querySelector('[data-draw-focus]');if(button){button.textContent=focused?'Exit Draw Mode':'Draw Mode';button.setAttribute('aria-pressed',String(focused));}
    const ready=ctx.app.querySelector('#drawing-ready');
    if(ready&&ctx.state.game.phase==='drawing'&&!locked)(focused?ctx.app.querySelector('.drawing-actions'):ctx.app.querySelector('.drawing-workspace')).append(ready);
    if(!focused&&!locked&&frame?.round===ctx.state.game.round)save();
    requestAnimationFrame(()=>{fit();updateCursor();});
  }
  function bindCanvas(){
    const page=surface.closest('.drawing-page');
    let tap=null;
    page.addEventListener('pointerdown',e=>{
      if(focused||!editable()||e.button!==0)return;
      if(!e.isPrimary){tap=null;return;}
      tap={id:e.pointerId,x:e.clientX,y:e.clientY};
      page.setPointerCapture(e.pointerId);
    });
    page.addEventListener('pointermove',e=>{
      if(tap?.id===e.pointerId&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>8)tap=null;
    });
    page.addEventListener('pointercancel',()=>{tap=null;});
    page.addEventListener('pointerup',e=>{
      const enter=tap?.id===e.pointerId&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<=8;
      tap=null;
      if(enter&&!focused)setFocus(true);
    });
    surface.addEventListener('keydown',e=>{
      if(!focused&&editable()&&['Enter',' '].includes(e.key)){e.preventDefault();setFocus(true);}
    });
    surface.addEventListener('pointerleave',()=>{cursorPoint=null;updateCursor();});
    surface.addEventListener('pointerdown',e=>{
      if(!focused||!editable())return;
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
    surface.addEventListener('wheel',e=>{if(!focused||!editable())return;e.preventDefault();zoomAt(e.deltaY<0?1.12:1/1.12,local(e));},{passive:false});
    observer=new ResizeObserver(()=>{if(focused)paint();else fit();});observer.observe(surface);
  }
  function toolIcon(name){const paths={brush:'M4 16 15 5l4 4L8 20H4v-4M14 6l4 4',eraser:'m4 14 9-10 7 7-9 10H7l-3-4v-3M10 8l7 7',pan:'M9 12V5a2 2 0 0 1 4 0v7-2a2 2 0 0 1 4 0v5l2-2 2 2-5 7H9l-6-8 2-2 4 4',undo:'M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12',redo:'m16 5 5 5-5 5m5-5H10a6 6 0 0 0 0 12'};return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"></path></svg>`;}
  function updateSizeButtons(){
    const kind=tool==='eraser'?'eraser':'brush';
    const group=ctx.app.querySelector('.drawing-brush-settings');
    group?.setAttribute('aria-label',kind==='eraser'?'Eraser size':'Brush size');
    ctx.app.querySelectorAll('[data-draw-size]').forEach(button=>{
      const preset=sizePresets[Number(button.dataset.drawSize)];
      button.setAttribute('aria-label',`${preset.name} ${kind}`);
      button.setAttribute('aria-pressed',String(preset[kind]===(kind==='eraser'?eraser:brush)));
    });
  }
  function tools(){return `<div class="drawing-tools" aria-label="Drawing tools"><div class="drawing-tool-group"><button data-draw="brush" aria-label="Brush" aria-pressed="true">${toolIcon('brush')}</button><button data-draw="eraser" aria-label="Eraser">${toolIcon('eraser')}</button><button data-draw="pan" aria-label="Move page">${toolIcon('pan')}</button></div><div class="drawing-brush-settings" role="group" aria-label="Brush size">${sizePresets.map((preset,index)=>`<button type="button" data-draw-size="${index}" aria-label="${preset.name} brush" aria-pressed="${brush===preset.brush}" style="--size-preview:${[3,7,12][index]}px">${preset.name}</button>`).join('')}</div><div class="drawing-colors">${colors.map(c=>`<button data-color="${c}" style="--ink:${c}" aria-label="Color ${c}" aria-pressed="${c===color}"></button>`).join('')}</div><div class="drawing-tool-group history-tools"><button data-draw="undo" aria-label="Undo">${toolIcon('undo')}</button><label class="drawing-color-picker"><span>Color</span><input type="color" aria-label="Brush color" value="${color}"></label><button data-draw="redo" aria-label="Redo">${toolIcon('redo')}</button></div><div class="drawing-navigation"><button data-draw="out" aria-label="Zoom out">&#8722;</button><output class="drawing-zoom"></output><button data-draw="in" aria-label="Zoom in">+</button><button data-draw="fit">Fit</button></div></div>`;}
  function paper(content,entry='',footer=''){
    const g=ctx.state.game,r=g.reveal,composing=['text','drawing'].includes(g.phase);
    const number=r?(r.cover?'Cover':`${r.pageIndex+1} / ${r.pageCount}`):composing?`${g.round+1} / ${g.totalRounds}`:'';
    const canTurn=canRevealControl();
    const back=r?canTurn&&r.pageIndex>=0:!g.submitted&&g.previous&&!reading;
    const next=r?canTurn:!g.submitted&&g.previous&&reading;
    const finish=canTurn&&r.pageIndex===r.pageCount-1;
    const button=(direction,label,action)=>`<button class="rail-button booklet-nav booklet-${direction}" ${r?'data-book':'data-turn'}="${action}">${label}</button>`;
    const owner=r?.ownerId || (composing && g.bookletOwners[ctx.state.selfId]);
    const binding=owner?` data-book-owner="${ctx.esc(owner)}" style="--book-color:${bookColor(owner)}"`:'';
    return `<div class="drawing-workspace has-booklet-nav">${back?button('back','Back','back'):''}<div class="drawing-page"${binding}><div class="drawing-page-content">${content}</div><footer class="drawing-page-footer">${footer}<span class="drawing-page-number">${number}</span></footer>${composing?'<div class="drawing-page-timer" role="timer" aria-label="Time remaining" hidden><i></i></div>':''}</div>${next?button('next',finish?'Finish':'Next',finish?'finish-book':'next'):''}${entry}</div>`;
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
  function greenTick(label){
    return `<span class="drawing-ready-badge" role="img" aria-label="${label}">✓</span>`;
  }
  function shownBadge(id){
    return !ctx.state.game.finished&&ctx.state.game.shownIds.includes(id)?greenTick('Booklet shown'):'';
  }
  function queueBadge(id){
    const position=(ctx.state.game.volunteerQueue||[]).indexOf(id)+1;
    return position?`<span class="drawing-queue-badge" role="img" aria-label="Queue position ${position}">${position}</span>`:'';
  }
  function volunteerButton(position=''){
    const {selfId,game:g}=ctx.state;
    if(!selfId||selfId===(g.reveal?.ownerId||g.volunteerId))return '';
    return `<button class="rail-button ${position}" data-book="start-book" aria-label="Volunteer">Volunteer</button>`;
  }
  function cover(id){
    const owner=ctx.state.players.find(p=>p.id===id);
    const mark=ctx.state.game.submitted?greenTick('Ready'):shownBadge(id);
    return `<div class="book-cover" data-book-owner="${ctx.esc(id)}" style="--book-color:${bookColor(id)}"><div class="cover-label"><span class="drawing-seat-avatar">${bookletAvatar(id)}${mark}${volunteerBadge(id)}</span><h2>${ctx.esc(owner.name)}'s booklet</h2></div></div>`;
  }
  function heldBooklet(owner,action='') {
    const g=ctx.state.game;
    const timer=g.timer&&['text','drawing'].includes(g.phase)?'<div class="drawing-page-timer held-booklet-timer" role="timer" aria-label="Time remaining" hidden><i></i></div>':'';
    return `<div class="held-booklet held-cover">${cover(owner)}${timer}</div>${action}`;
  }
  function likeTally(count){
    return `<span class="drawing-like-tally" aria-label="${count} ${count===1?'like':'likes'}"><span aria-hidden="true">&#128077;</span> ${count}</span>`;
  }
  function revealedPage(reveal,g){
    const owner=ctx.state.players.find(player=>player.id===reveal.ownerId);
    const name=ctx.esc(owner.name);
    if(reveal.cover||g.phase==='closing')return paper(cover(owner.id));
    const opening=reveal.pageIndex===0;
    const page=!reveal.page?'<div class="booklet-wait"><h2>Open booklet</h2></div>':reveal.page.kind==='drawing'
      ?'<canvas class="drawing-canvas" aria-label="Booklet drawing"></canvas>'
      :`<div class="revealed-phrase">${opening?`<span>${name}'s starting word or phrase</span>`:''}<strong>${ctx.esc(reveal.page.text)||'No phrase submitted'}</strong></div>`;
    const likes=opening?'':`<span class="booklet-likes" role="status"></span>`;
    const footer=reveal.canLike?'<button type="button" class="rail-button booklet-like" aria-label="Like page" aria-pressed="false">&#128077;</button>':'';
    return paper(`<header class="booklet-heading">${bookletAvatar(owner.id)}<h2>${name}'s booklet</h2>${likes}</header><div class="booklet-page-body">${page}</div>`,'',footer);
  }
  function waitingPage(g){
    const self=ctx.state.selfId;
    if(!self){
      return g.phase==='reveal-ready'&&!g.finished?'<p class="drawing-volunteer-prompt" role="status">Waiting for someone to volunteer next</p>':'';
    }
    const volunteer=['reveal-ready','volunteering'].includes(g.phase)?volunteerButton('held-booklet-action'):'';
    return heldBooklet(g.bookletOwners[self],volunteer);
  }
  function drawingView(game){
    if(game.bookletOwners)return game;
    // A server that is still running its previous build can publish a round without booklet metadata.
    const seats=game.players;
    const bookletOwners=Object.fromEntries(seats.map((seat,index)=>[seat.id,seats[(index-game.round+seats.length)%seats.length].id]));
    return {...game,bookletOwners,shownIds:seats.slice(0,game.reveal?.bookIndex??0).map(seat=>seat.id),phraseLimit:64};
  }
  function tick(){
    const remaining=Math.max(0,deadline-Date.now()-ctx.offset),seconds=Math.ceil(remaining/1000),timers=ctx.app.querySelectorAll('.drawing-page-timer');
    for(const timer of timers){timer.hidden=!ctx.state.game.timer||!['text','drawing'].includes(ctx.state.game.phase);timer.setAttribute('aria-label',Number.isFinite(seconds)?`${seconds} seconds remaining`:'No time limit');timer.classList.toggle('urgent',seconds<=10);timer.querySelector('i').style.transform=`scaleX(${Math.min(1,remaining/(ctx.state.game.timer?.duration||1))})`;}
    const ready=ctx.app.querySelector('#drawing-ready');
    if(ready)ready.disabled=pending||seconds===0||ctx.state.game.phase==='settling'||(ctx.state.game.phase==='text'&&!ctx.state.game.submitted&&!text.trim());
    if(seconds===0){const input=ctx.app.querySelector('#drawing-phrase');if(input)input.disabled=true;}
  }
  function motion(node,frames,options,cleanup=()=>{}){
    const animation=node.animate(frames,options);
    motions.add(animation);
    const done=()=>{motions.delete(animation);cleanup();};
    animation.finished.then(done,()=>motions.delete(animation));
  }
  function moveResultPanel(panel,from){
    const to=boardRect(panel);
    if(!to?.width||!to.height)return;
    const dx=from.left+from.width/2-to.left-to.width/2,dy=from.top+from.height/2-to.top-to.height/2;
    motion(panel,[
      {transform:`translate(${dx}px,${dy}px) scale(${from.width/to.width},${from.height/to.height})`},
      {transform:'none'}
    ],{duration:640,easing:'cubic-bezier(.36,.05,.24,1)'});
  }
  function handoff(before,g,game,previousHeld){
    const area=boardRect(game);
    const self=ctx.state.selfId,hand=boardRect(game.querySelector('.held-booklet'));
    const stations=Object.fromEntries([...game.querySelectorAll('[data-booklet-station]')].map(station=>[station.dataset.bookletStation,station]));
    const received=Object.fromEntries(Object.entries(g.bookletOwners).map(([holder,owner])=>[owner,holder]));
    const flights=Object.entries(before.bookletOwners).flatMap(([holder,owner])=>{
      const recipient=received[owner];
      const incoming=recipient===self,outgoing=holder===self;
      const start=outgoing?previousHeld:boardRect(stations[holder]),end=incoming?hand:boardRect(stations[recipient]);
      return start?.width&&end?.width&&holder!==recipient?[{owner,start,end,incoming,outgoing}]:[];
    });
    if(!flights.length)return;
    game.classList.add('booklet-exchanging');
    let remaining=flights.length;
    const arrive=()=>{if(!--remaining)game.classList.remove('booklet-exchanging');};
    for(const {owner,start,end,incoming,outgoing} of flights){
      if(incoming||outgoing){
        flyCover(game,owner,start,end,true,arrive,incoming?'incoming':'outgoing');
        continue;
      }
      const traveling=document.createElement('span');
      traveling.className='drawing-booklet drawing-booklet-flight';
      traveling.setAttribute('aria-hidden','true');
      traveling.dataset.owner=owner;
      traveling.style.cssText=`left:${start.left-area.left}px;top:${start.top-area.top}px;width:${start.width}px;height:${start.height}px;--book-color:${bookColor(owner)}`;
      game.append(traveling);
      const x=end.left-start.left,y=end.top-start.top;
      motion(traveling,[
        {transform:'translate(0,0) rotate(0) scale(1)'},
        {transform:`translate(${x*.48}px,${y*.5+32}px) rotate(${x>0?24:-20}deg) scale(1.42)`,offset:.5},
        {transform:`translate(${x}px,${y}px) rotate(0) scale(1)`}
      ],{duration:820,easing:'ease-in-out',fill:'both'},()=>{traveling.remove();arrive();});
    }
  }
  function copyExchangeFace(page){
    const copy=page.cloneNode(true);
    copy.inert=true;
    // Keep the form's Ready button on the inert sheet so its layout stays fixed during the flip.
    copy.querySelectorAll('button:not(.drawing-ready)').forEach(button=>button.remove());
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
  function bookletStation(game,owner){
    const station=[...game.querySelectorAll('[data-booklet-station]')].find(node=>node.dataset.bookletStation===owner);
    return boardRect(station);
  }
  function flyCover(game,owner,from,to,held,done,exchange){
    if(!from?.width||!to?.width){done();return;}
    const area=boardRect(game);
    const flight=document.createElement('div');
    flight.className=`booklet-cover-flight ${held?'held-cover':''}`;
    if(exchange){flight.classList.add('booklet-exchange');flight.dataset.exchange=exchange;}
    flight.inert=true;flight.setAttribute('aria-hidden','true');
    flight.innerHTML=cover(owner);game.append(flight);
    const pose=rect=>({left:`${rect.left-area.left}px`,top:`${rect.top-area.top}px`,width:`${rect.width}px`,height:`${rect.height}px`});
    const frames=[pose(from),pose(to)];
    if(exchange)frames.splice(1,0,pose({
      left:(from.left+to.left)/2+(exchange==='incoming'?42:-42),
      top:(from.top+to.top)/2,
      width:(from.width+to.width)/2,
      height:(from.height+to.height)/2
    }));
    motion(flight,frames,{duration:exchange?820:640,delay:exchange==='incoming'?100:0,easing:'cubic-bezier(.36,.05,.24,1)',fill:'both'},()=>{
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
    const before=frame?.id===g.id?frame:null;
    const startsRound=composing&&['opening','passing'].includes(before?.phase);
    const fresh=!before||before.round!==g.round||startsRound;
    if(fresh){
      reading=!!g.previous;
      draft={text:g.draft?.text||'',strokes:structuredClone(g.draft?.strokes||[]),redo:[]};
    }
    if(g.submitted)reading=false;
    const nextKey=`${g.id}:${g.phase}:${g.submitted?'held':g.phase}:${g.round}:${g.volunteerId}:${reveal?.ownerId}:${reveal?.pageIndex}:${ctx.state.selfId}:${ctx.state.isHost}:${reading}`;
    const keepFocus=focused&&composing&&g.phase==='drawing'&&before?.round===g.round;
    locked=(!!g.submitted&&!keepFocus)||!ctx.state.selfId;deadline=g.timer?.endsAt??Infinity;
    if(key===nextKey&&ctx.app.querySelector('.drawing-game')){frame=g;updateStatus();tick();return;}
    const changingRound=before&&before.round!==g.round;
    const closing=before?.phase==='reveal'&&g.phase==='closing';
    const ready=!keepFocus&&before&&((!before.submitted&&g.submitted)||(localTurn===-1&&g.submitted&&g.phase==='drawing'));
    const reopening=!keepFocus&&before?.submitted&&composing&&!g.submitted&&!changingRound;
    if(reopening&&g.phase==='text')draft.text=g.draft?.text||'';
    const direction=localTurn||(closing||ready?-1:before?.phase==='reveal'&&g.phase==='reveal'&&before.reveal.ownerId===reveal.ownerId?Math.sign(reveal.pageIndex-before.reveal.pageIndex):0);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const showResult=g.finished&&ctx.state.isHost;
    const resultDocked=showResult&&!!ctx.state.selfId&&!!reveal;
    const previousResult=ctx.app.querySelector('.drawing-game .game-result-content');
    const resultFrom=!reduced&&showResult&&previousResult&&previousResult.closest('.drawing-game').classList.contains('result-docked')!==resultDocked
      ?boardRect(previousResult):null;
    const previousPage=ctx.app.querySelector('.drawing-workspace > .drawing-page');
    const expanded=focused&&ready&&!reduced?boardRect(previousPage):null;
    const leaf=direction&&!reduced&&previousPage?copyExchangeFace(previousPage):null;
    if(focused&&(ready||changingRound))setFocus(false);
    const held=boardRect(ctx.app.querySelector('.held-booklet'));
    const pageFocus=direction&&reveal&&document.activeElement?.closest('.drawing-workspace,[data-book="finish-book"]')?document.activeElement.dataset.book||'page':null;
    unmount();key=nextKey;frame=g;tool='brush';pending=false;bookPending=false;
    const source=reveal?.page||g.previous;
    text=draft.text;redo=draft.redo;
    strokes=reading||reveal?structuredClone(source?.strokes||[]):draft.strokes;
    const spectator=!ctx.state.selfId;
    const owner=g.bookletOwners[ctx.state.selfId];
    let body;
    if(g.phase==='closing')body=(closing&&!reduced?revealedPage(reveal,g):'')+(reveal.ownerId===ctx.state.selfId?heldBooklet(reveal.ownerId):'');
    else if(reveal)body=revealedPage(reveal,g);
    else if(['opening','passing','returning','reveal-ready','volunteering'].includes(g.phase))body=waitingPage(g);
    else if(spectator){body='<div class="drawing-wait"><h2>Booklets in the making</h2></div>';}
    else if(locked){
      const readySign='<button class="drawing-ready drawing-unready held-booklet-action" id="drawing-ready" type="button">Unready</button>';
      body=(ready&&!reduced?paper(cover(owner)):'')+heldBooklet(owner,readySign);
    }
    else if(reading){
      body=paper(source.kind==='drawing'
        ?'<canvas class="drawing-canvas" aria-label="Drawing to describe"></canvas>'
        :`<div class="revealed-phrase"><strong>${ctx.esc(source.text)||'Anything you like'}</strong></div>`);
    }else{
      const draw=g.phase==='drawing';
      const readyButton=`<button class="drawing-ready ${g.submitted?'drawing-unready ':''}${draw?'booklet-nav booklet-next':''}" id="drawing-ready" type="${draw?'button':'submit'}" ${!draw&&!g.submitted&&!text.trim()?'disabled':''}>${g.submitted?'Unready':'Ready'}</button>`;
      body=draw?paper('<div class="drawing-task">Click on page to draw</div><canvas class="drawing-canvas" aria-label="Drawing canvas" tabindex="0"></canvas>',readyButton)+tools()
        :paper(`<form class="drawing-word-form phrase-entry"><label for="drawing-phrase">${source?'What does this drawing show?':'Type a word or phrase'}</label><input id="drawing-phrase" aria-label="Word or phrase" maxlength="${g.phraseLimit}" autocomplete="off" value="${ctx.esc(text)}">${readyButton}</form>`);
    }
    let action='';
    if(composing&&!locked&&!reading&&g.phase==='drawing')action='<button class="rail-button" data-draw-focus aria-pressed="false">Draw Mode</button>';
    if(reveal)action=volunteerButton();
    const opponentCount=ctx.state.players.length-Number(Boolean(ctx.state.selfId));
    const rowSize=spectator?Math.ceil(opponentCount/2):opponentCount;
    const roster=(bottom=false)=>`<div class="drawing-opponents player-roster ${bottom?'opponents-bottom':''}" style="--opponent-count:${rowSize}"></div>`;
    const result=showResult?ctx.resultWindow('<h1>Game complete</h1>'):'';
    ctx.app.innerHTML=`<section class="drawing-game phase-${g.phase} ${spectator?'drawing-spectating':''} ${g.previous?'has-previous':''}${reveal?' has-open-book':''}${resultDocked?' result-docked':''}">${roster()}${body}${spectator?roster(true):''}${result}<span class="brush-cursor" aria-hidden="true"></span>${spectator?'':`<aside class="drawing-actions">${ctx.reactionPicker()}${action}</aside>`}</section>`;
    surface=ctx.app.querySelector('canvas');if(surface){bindCanvas();fit();}
    else if(ctx.app.querySelector('.revealed-phrase')){observer=new ResizeObserver(fitPhrase);observer.observe(ctx.app.querySelector('.drawing-page'));fitPhrase();}
    ctx.app.querySelector('[data-draw-focus]')?.addEventListener('click',()=>setFocus(!focused));
    const input=ctx.app.querySelector('#drawing-phrase');input?.addEventListener('input',()=>{text=input.value;tick();scheduleSave();});
    ctx.app.querySelector('form')?.addEventListener('submit',e=>{e.preventDefault();submit();});
    ctx.app.querySelector('#drawing-ready[type="button"]')?.addEventListener('click',submit);
    ctx.app.querySelectorAll('[data-turn]').forEach(button=>button.onclick=()=>{
      if(pending||ctx.app.querySelector('.booklet-turning'))return;
      if(!reading){draft={text,strokes,redo};if(saveTimer)save();}
      reading=button.dataset.turn==='back';
      render(ctx,reading?-1:1);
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
      else if(['brush','eraser','pan'].includes(a)){tool=a;ctx.app.querySelectorAll('[data-draw]').forEach(v=>v.setAttribute('aria-pressed',String(v.dataset.draw===tool)));updateSizeButtons();}
      paint();scheduleSave();
    });
    const colorInput=ctx.app.querySelector('.drawing-color-picker input');
    function setColor(value){
      color=value;
      colorInput.value=value;
      ctx.app.querySelectorAll('[data-color]').forEach(button=>{
        button.setAttribute('aria-pressed',String(button.dataset.color===value));
      });
    }
    colorInput?.addEventListener('input',()=>setColor(colorInput.value));
    colorInput?.addEventListener('change',()=>setColor(colorInput.value));
    ctx.app.querySelectorAll('[data-color]').forEach(button=>button.onclick=()=>setColor(button.dataset.color));
    ctx.app.querySelectorAll('[data-draw-size]').forEach(button=>button.onclick=()=>{
      const preset=sizePresets[Number(button.dataset.drawSize)];
      if(tool==='eraser')eraser=preset.eraser;else brush=preset.brush;
      updateSizeButtons();updateCursor();
    });
    updateSizeButtons();
    if(keepFocus)setFocus(true);
    updateStatus();tick();clockTimer=setInterval(tick,200);
    const game=ctx.app.querySelector('.drawing-game');
    const page=game.querySelector('.drawing-workspace > .drawing-page');
    if(before&&before.phase!=='volunteering'&&g.phase==='volunteering')ctx.sound?.('volunteer');
    if(reduced)return;
    if(resultFrom&&g.finished)moveResultPanel(game.querySelector('.game-result-content'),resultFrom);
    if(changingRound&&['passing','returning'].includes(g.phase)){
      ctx.sound?.('handoff');
      handoff(before,g,game,held);
    }else if(startsRound||reopening){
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
  async function moveBook(type){
    if(bookPending||(type!=='start-book'&&ctx.app.querySelector('.booklet-turning,.booklet-opening')))return;
    const snapshot=key;
    bookPending=true;
    try{await ctx.request('move',{type});}
    catch(error){ctx.toast(error.message);}
    finally{if(key===snapshot)bookPending=false;}
  }
  function bindBookControls(reveal){
    const like=ctx.app.querySelector('.booklet-like');
    if(like)like.onclick=async()=>{
      if(like.hasAttribute('aria-busy')||ctx.app.querySelector('.booklet-turning,.booklet-opening'))return;
      const {ownerId,pageIndex,liked}=ctx.state.game.reveal;
      like.setAttribute('aria-busy','true');
      try{await ctx.request('move',{type:'like-page',ownerId,pageIndex,liked:!liked});}
      catch(error){ctx.toast(error.message);}
      finally{like.removeAttribute('aria-busy');}
    };
    ctx.app.querySelectorAll('[data-book]').forEach(button=>{
      button.onclick=()=>moveBook(button.dataset.book);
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
  function canRevealControl(){return ctx.state.game.phase==='reveal'&&ctx.state.game.reveal?.ownerId===ctx.state.selfId;}
  async function submit(){
    const {round,phase,submitted}=ctx.state.game;
    if(!['text','drawing'].includes(phase)||pending||Date.now()+ctx.offset>=deadline||ctx.app.querySelector('.booklet-turning,.booklet-opening,.booklet-closing'))return;
    if(!submitted&&phase==='text'&&!text.trim())return;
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

    const rosters=[...ctx.app.querySelectorAll('.drawing-opponents')];
    if(rosters.length){
      const players=ctx.state.players;
      const self=players.findIndex(p=>p.id===ctx.state.selfId);
      const opponents=self<0?players:[...players.slice(self+1),...players.slice(0,self)];
      const rowSize=self<0?Math.ceil(opponents.length/2):opponents.length;
      const names=Object.fromEntries(players.map(p=>[p.id,p.name]));
      const playerSeat=p=>{
        const owner=g.bookletOwners[p.id],ready=g.readyIds.includes(p.id),shown=g.shownIds.includes(p.id);
        const station=p.id===g.reveal?.ownerId&&['reveal','closing'].includes(g.phase);
        const identity=`${ctx.avatar(p,players.indexOf(p))}${ready?greenTick('Ready'):shownBadge(p.id)}${volunteerBadge(p.id)}${queueBadge(p.id)}`;
        return `<div class="opponent ${ready?'submitted':''} ${station?'is-presenting':''}" data-player-id="${ctx.esc(p.id)}">
          <div class="opponent-identity"><span class="drawing-seat-items"><span class="drawing-seat-avatar">${identity}</span><span class="drawing-booklet" data-booklet-station="${ctx.esc(p.id)}" data-owner="${ctx.esc(owner)}" role="img" aria-label="${ctx.esc(names[owner])}'s booklet${shown?', shown':''}" style="--book-color:${bookColor(owner)}"></span>${g.likes?likeTally(g.likes[p.id]):''}</span><strong>${ctx.esc(p.name)}</strong></div></div>`;
      };
      rosters.forEach((roster,index)=>{roster.innerHTML=opponents.slice(index*rowSize,(index+1)*rowSize).map(playerSeat).join('');});
    }
    const like=ctx.app.querySelector('.booklet-like');
    if(like)like.setAttribute('aria-pressed',String(g.reveal.liked));
    const likes=ctx.app.querySelector('.drawing-workspace .booklet-likes');
    const count=g.reveal?.likeCount||0;
    if(likes&&likes.dataset.count!==String(count)){
      likes.dataset.count=count;
      likes.setAttribute('aria-label',`${count} ${count===1?'like':'likes'}`);
      likes.innerHTML='<span aria-hidden="true">&#128077;</span>'.repeat(count);
    }
    const volunteer=ctx.app.querySelector('[data-book="start-book"]');
    if(volunteer){
      const self=ctx.state.selfId;
      volunteer.disabled=(!g.finished&&g.shownIds.includes(self))||!!g.volunteerQueue?.includes(self);
      volunteer.innerHTML=`Volunteer${queueBadge(self)}`;
    }
    const input=ctx.app.querySelector('#drawing-phrase');if(input)input.disabled=locked||pending;
    const focusButton=ctx.app.querySelector('[data-draw-focus]');if(focusButton)focusButton.disabled=locked;
    ctx.app.querySelector('.drawing-tools')?.classList.toggle('tools-locked',locked);
    updateCursor();
  }
  const turnChoices=[null,30,60,90,120],turnLabels=['No time limit','30 seconds','1 minute','1.5 minutes','2 minutes'];
  function lobbyOptions(state,host){const index=turnChoices.indexOf(state.options.turnSeconds);return `<div class="starting-hand drawing-turn-options"><span>Time per turn</span><button data-drawing-time="-1" aria-label="Previous turn duration" ${!host||index===0?'disabled':''}>&#8249;</button><output aria-label="Turn duration">${turnLabels[index<0?2:index]}</output><button data-drawing-time="1" aria-label="Next turn duration" ${!host||index===turnChoices.length-1?'disabled':''}>&#8250;</button></div>`;}
  document.addEventListener('click',async event=>{const button=event.target.closest('[data-drawing-time]');if(!button||button.disabled)return;const index=turnChoices.indexOf(state.options.turnSeconds),next=Math.max(0,Math.min(turnChoices.length-1,index+Number(button.dataset.drawingTime)));try{await request('set-options',{turnSeconds:turnChoices[next]});}catch(error){toast(error.message);}});
  function help(){return '<h2 id="modal-title">Drawing Game</h2><ul class="quick-rules"><li>Write your opening word or phrase with no time limit. Everyone clicks Ready to start.</li><li>Booklets pass left. Draw the phrase you receive. Later drawing and guessing turns use the lobby time limit, one minute by default.</li><li>Next, describe the drawing you receive. Only the previous page is visible.</li><li>Ready closes your booklet unless you are in Draw Mode, where you can keep drawing while waiting. Exit Draw Mode while ready to put the book down. Choose Unready to reopen your page before the round advances. Timeouts save your current page.</li><li>Tap the drawing page or select Draw Mode to draw. The booklet shows a preview until you enter Draw Mode. Exit Draw Mode to fit your drawing into the booklet. On phones, the tool sidebar opens in Draw Mode.</li><li>Draw with one finger, and use two fingers to move and zoom. The hand tool also moves the page.</li><li>Press Volunteer to share your booklet. If someone is presenting, the most recent volunteer goes next. Only the presenter turns the pages. During the first showing, like drawings and guesses made by other players. Likes determine the final standings. Bots present automatically after the people have shared. Once everyone has shared, you can volunteer again.</li></ul><button class="button dark full" data-action="close">Close</button>';}
  return {render,unmount,help,lobbyOptions,likeTally};
})();
