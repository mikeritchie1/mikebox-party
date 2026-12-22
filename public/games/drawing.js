/* Drawing Game owns its screen; the platform supplies rooms, profiles and navigation. */
window.DrawingGame=(()=>{
  let ctx, key='', surface=null, strokes=[],redo=[],text='', brush=12,eraser=40,color='#202124',tool='brush',camera={x:2048,y:2048,zoom:1},pointers=new Map(),active=null,gesture=null,saveTimer,clockTimer,observer,deadline=0,locked=false,pending=false,cursorPoint=null,focused=false;
  let frame=null, bookPending=false,wheel={time:0,delta:0,turned:false};
  const SIZE=4096, colors=['#202124','#ef4444','#f97316','#eab308','#22c55e','#06b6d4','#3b82f6','#a855f7'];
  const bindings=['#62507d','#9f5d43','#426b65','#806128','#5a7096','#8e505f','#62754c','#6a6278'];
  const motions=new Set();
  function unmount(){focused=false;document.body.classList.remove('drawing-focus');const header=document.querySelector('.site-header');if(header)header.inert=false;clearTimeout(saveTimer);saveTimer=null;clearInterval(clockTimer);observer?.disconnect();key='';frame=null;surface=null;cursorPoint=null;active=null;gesture=null;pointers.clear();motions.forEach(animation=>animation.cancel());}
  function local(e){const r=surface.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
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
    const painting=focused&&editable()&&tool!=='pan';surface.classList.toggle('is-brush',painting);surface.classList.toggle('is-pan',focused&&!painting);surface.classList.toggle('is-preview',!focused&&editable());
    const ring=ctx.app.querySelector('.brush-cursor');if(!ring)return;
    ring.style.display=painting&&cursorPoint?'block':'none';
    if(!cursorPoint)return;
    const diameter=(tool==='eraser'?eraser:brush)*camera.zoom;
    ring.style.width=ring.style.height=`${diameter}px`;ring.style.left=`${surface.getBoundingClientRect().left-ctx.app.querySelector('.drawing-game').getBoundingClientRect().left+cursorPoint.x}px`;ring.style.top=`${surface.getBoundingClientRect().top-ctx.app.querySelector('.drawing-game').getBoundingClientRect().top+cursorPoint.y}px`;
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
  function editable(){return !locked&&Date.now()+ctx.offset<deadline&&ctx.state.game.phase==='drawing';}
  function save(){
    clearTimeout(saveTimer);saveTimer=null;if(locked||!['text','drawing'].includes(ctx.state.game.phase)||!ctx.state.selfId)return;
    const payload={round:ctx.state.game.round,...ctx.state.game.phase==='text'?{text}:{strokes}};
    ctx.request('game-draft',payload).catch(error=>{if(Date.now()+ctx.offset<deadline)ctx.toast(error.message);});
  }
  function scheduleSave(){if(!saveTimer)saveTimer=setTimeout(save,200);}
  function setFocus(value){
    if(value&&!editable())return;
    active=null;gesture=null;pointers.clear();cursorPoint=null;focused=value;
    document.body.classList.toggle('drawing-focus',focused);
    ctx.app.querySelector('.drawing-game')?.classList.toggle('is-focused',focused);
    const header=document.querySelector('.site-header');if(header)header.inert=focused;
    const button=ctx.app.querySelector('[data-draw-focus]');if(button){button.textContent=focused?'Back':'Draw mode';button.setAttribute('aria-pressed',String(focused));}
    if(!focused)save();
    requestAnimationFrame(()=>{fit();updateCursor();});
  }
  function bindCanvas(){
    surface.addEventListener('pointerleave',()=>{cursorPoint=null;updateCursor();});
    surface.addEventListener('pointerdown',e=>{
      if(!focused){if(editable()){e.preventDefault();setFocus(true);}return;}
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
    surface.addEventListener('wheel',e=>{if(!focused)return;e.preventDefault();zoomAt(e.deltaY<0?1.12:1/1.12,local(e));},{passive:false});
    observer=new ResizeObserver(()=>{if(focused)paint();else fit();});observer.observe(surface);
  }
  function toolIcon(name){const paths={brush:'M4 16 15 5l4 4L8 20H4v-4M14 6l4 4',eraser:'m4 14 9-10 7 7-9 10H7l-3-4v-3M10 8l7 7',pan:'M9 12V5a2 2 0 0 1 4 0v7-2a2 2 0 0 1 4 0v5l2-2 2 2-5 7H9l-6-8 2-2 4 4',undo:'M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12',redo:'m16 5 5 5-5 5m5-5H10a6 6 0 0 0 0 12'};return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"></path></svg>`;}
  function tools(){return `<div class="drawing-tools" aria-label="Drawing tools"><div class="drawing-tool-group"><button data-draw="brush" aria-label="Brush" aria-pressed="true">${toolIcon('brush')}</button><button data-draw="eraser" aria-label="Eraser">${toolIcon('eraser')}</button><button data-draw="pan" aria-label="Move page">${toolIcon('pan')}</button></div><div class="drawing-brush-settings"><input type="color" aria-label="Brush color" value="${color}"><label class="brush-size">Size <input type="range" aria-label="Brush size" min="1" max="120" value="${brush}"></label></div><div class="drawing-colors">${colors.map(c=>`<button data-color="${c}" style="--ink:${c}" aria-label="Color ${c}"></button>`).join('')}</div><div class="drawing-tool-group history-tools"><button data-draw="undo" aria-label="Undo">${toolIcon('undo')}</button><button data-draw="redo" aria-label="Redo">${toolIcon('redo')}</button></div><div class="drawing-navigation"><button data-draw="out" aria-label="Zoom out">&#8722;</button><output class="drawing-zoom"></output><button data-draw="in" aria-label="Zoom in">+</button><button data-draw="fit">Fit</button></div></div>`;}
  function paper(content,entry=''){
    const g=ctx.state.game,r=g.reveal,composing=['text','drawing'].includes(g.phase);
    const number=r?`${r.pageIndex+1} / ${r.pageCount}`:composing?`${g.round+1} / ${g.totalRounds}`:'';
    const last=r?.pageIndex===r?.pageCount-1;
    const controls=canRevealControl()?`<nav class="reveal-controls" aria-label="Booklet pages"><button data-book="back" ${r.pageIndex===0?'disabled':''}>Back</button><button data-book="${last?'finish-book':'next'}">${last?'Finish showing':'Next'}</button></nav>`:'';
    return `<div class="drawing-workspace"><div class="drawing-page"><div class="drawing-page-content">${content}</div><footer class="drawing-page-footer">${entry}${controls}<span class="drawing-page-number">${number}</span></footer>${composing?'<div class="drawing-page-timer" role="timer" aria-label="Time remaining"><i></i></div>':''}</div></div>`;
  }
  function bookColor(id){
    return bindings[ctx.state.game.players.findIndex(player=>player.id===id)]||bindings[0];
  }
  function revealedPage(reveal,g){
    const owner=ctx.state.players.find(player=>player.id===reveal.ownerId);
    const name=ctx.esc(owner.name);
    const opening=reveal.pageIndex===0;
    const page=reveal.page.kind==='drawing'
      ?'<canvas class="drawing-canvas" aria-label="Booklet drawing"></canvas>'
      :`<div class="revealed-phrase">${opening?`<span>${name}'s starting word or phrase</span>`:''}<strong>${ctx.esc(reveal.page.text)||'No phrase submitted'}</strong></div>`;
    return paper(`<header class="booklet-heading"><h2>${name}'s booklet</h2><span>Booklet ${reveal.number} of ${g.totalRounds}</span></header><div class="booklet-page-body">${page}</div>`);
  }
  function waitingPage(g){
    if(g.phase==='returning')return paper('<div class="booklet-wait" role="status"><h2>Booklets are coming home</h2></div>');
    const self=ctx.state.selfId;
    const showOwn=self&&!g.shownIds.includes(self)?'<button data-book="start-book">Show my booklet</button>':'';
    const fallback=guestBooklets(g);
    return paper(`<div class="booklet-wait"><h2>Booklets are back</h2><p>Anyone can volunteer to go next.</p>
      <div class="booklet-presenters">${showOwn}${fallback.map(p=>`<button data-book="start-book" data-owner="${ctx.esc(p.id)}">Show ${ctx.esc(p.name)}'s booklet</button>`).join('')}</div>
    </div>`);
  }
  function guestBooklets(g){
    return ctx.host?ctx.state.players.filter(p=>p.id!==ctx.state.selfId&&(p.bot||!p.connected)&&!g.shownIds.includes(p.id)):[];
  }
  function tick(){
    const remaining=Math.max(0,deadline-Date.now()-ctx.offset),seconds=Math.ceil(remaining/1000),timer=ctx.app.querySelector('.drawing-page-timer');
    if(timer){timer.hidden=locked||!ctx.state.game.timer;timer.setAttribute('aria-label',Number.isFinite(seconds)?`${seconds} seconds remaining`:'No time limit');timer.classList.toggle('urgent',seconds<=10);timer.querySelector('i').style.transform=`scaleX(${Math.min(1,remaining/(ctx.state.game.timer?.duration||1))})`;}
    if(Number.isFinite(deadline)&&seconds===0){const input=ctx.app.querySelector('#drawing-phrase');if(input)input.disabled=true;}
  }
  function motion(node,frames,options,cleanup=()=>{}){
    const animation=node.animate(frames,options);
    motions.add(animation);
    const done=()=>{motions.delete(animation);cleanup();};
    animation.finished.then(done,done);
  }
  function copyPageContent(){
    const content=ctx.app.querySelector('.drawing-page-content');
    if(!content)return null;
    const copy=content.cloneNode(true),canvas=content.querySelector('canvas');
    if(canvas)copy.querySelector('canvas').getContext('2d').drawImage(canvas,0,0);
    copy.classList.add('booklet-flipping-leaf');copy.setAttribute('aria-hidden','true');copy.inert=true;
    return copy;
  }
  function handoff(before,g,game){
    const area=game.getBoundingClientRect();
    const stations=Object.fromEntries([...game.querySelectorAll('[data-booklet-station]')].map(station=>[station.dataset.bookletStation,station]));
    const received=Object.fromEntries(Object.entries(g.bookletOwners).map(([holder,owner])=>[owner,holder]));
    game.classList.add('booklets-in-transit');
    const flights=Object.entries(before.bookletOwners).flatMap(([holder,owner])=>{
      const start=stations[holder]?.getBoundingClientRect(),end=stations[received[owner]]?.getBoundingClientRect();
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
    flights.forEach(({traveling,x,y})=>{
      const dip=x>0?54:26;
      motion(traveling,[
        {transform:'translate(0,0) rotate(0) scale(1)'},
        {transform:`translate(${x*.48}px,${y*.5+dip}px) rotate(${x>0?20:-18}deg) scale(1.28)`,offset:.5},
        {transform:`translate(${x}px,${y}px) rotate(0) scale(1)`}
      ],{duration:680,easing:'ease-in-out'},()=>{
        traveling.remove();
        if(!--remaining)game.classList.remove('booklets-in-transit');
      });
    });
  }
  function showBookMotion(game,owner,returning){
    const page=game.querySelector('.drawing-page');
    const station=[...game.querySelectorAll('[data-booklet-station]')].find(node=>node.dataset.bookletStation===owner);
    const from=station?.getBoundingClientRect(),to=page?.getBoundingClientRect();
    if(!from?.width||!to?.width)return;
    const x=(from.left+from.width/2)-(to.left+to.width/2),y=(from.top+from.height/2)-(to.top+to.height/2);
    const small={opacity:.45,transform:`translate(${x}px,${y}px) rotate(-12deg) scale(${from.width/to.width},${from.height/to.height})`};
    const open={opacity:1,transform:'none'};
    game.classList.add(returning?'booklet-landing':'booklet-opening');
    motion(page,returning?[open,{...small,opacity:0}]:[small,open],{duration:returning?610:630,easing:'cubic-bezier(.26,.74,.3,1)',fill:returning?'forwards':'none'},()=>{
      game.classList.remove('booklet-opening','booklet-landing');
      if(returning)game.classList.add('booklet-returned');
    });
  }
  function flipPage(game,leaf,direction){
    const page=game.querySelector('.drawing-page');
    leaf.dataset.flip=direction>0?'forward':'backward';
    page.append(leaf);
    const hinge=direction>0?'left center':'right center';
    leaf.style.transformOrigin=hinge;
    motion(leaf,[
      {transform:'perspective(1050px) rotateY(0deg)',opacity:1},
      {transform:`perspective(1050px) rotateY(${direction*-88}deg)`,opacity:1,offset:.7},
      {transform:`perspective(1050px) rotateY(${direction*-125}deg)`,opacity:0}
    ],{duration:430,easing:'ease-in-out'},()=>leaf.remove());
  }
  function render(context){
    ctx=context;const g=ctx.state.game, reveal=g.reveal;
    const controls=g.phase==='reveal-ready'?guestBooklets(g).map(p=>p.id).join(','):canRevealControl();
    const nextKey=`${g.id}:${g.phase}:${g.round}:${reveal?.ownerId}:${reveal?.pageIndex}:${ctx.state.selfId}:${controls}`;
    locked=!!g.submitted||!ctx.state.selfId;deadline=g.timer?.endsAt??Infinity;
    if(key===nextKey&&ctx.app.querySelector('.drawing-game')){updateStatus();tick();return;}
    const before=frame?.id===g.id?frame:null;
    const direction=before?.phase==='reveal'&&g.phase==='reveal'&&before.reveal.ownerId===reveal.ownerId?Math.sign(reveal.pageIndex-before.reveal.pageIndex):0;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const leaf=direction&&!reduced?copyPageContent():null;
    const pageFocus=direction&&document.activeElement?.closest('.drawing-page')?document.activeElement.dataset.book||'page':null;
    unmount();key=nextKey;frame=g;redo=[];tool='brush';pending=false;bookPending=false;
    const source=reveal?.page||g.previous;
    text=g.draft?.text||'';strokes=structuredClone((g.phase==='drawing'&&!locked?g.draft?.strokes:g.phase==='drawing'&&g.submitted?g.draft?.strokes:source?.strokes)||[]);
    const spectator=!ctx.state.selfId;
    let body,actions='';
    if(g.finished)body=revealedPage(reveal,g)+ctx.resultWindow('<h1>Booklets complete!</h1>');
    else if(reveal)body=revealedPage(reveal,g);
    else if(g.phase==='returning'||g.phase==='reveal-ready')body=waitingPage(g);
    else if(spectator){body='<div class="drawing-wait"><h2>Booklets in the making</h2></div>';}
    else if(g.phase==='drawing'){
      body=paper(`<div class="drawing-task drawing-prompt"><strong>Draw: ${ctx.esc(source?.text)||'Anything you like'}</strong></div><canvas class="drawing-canvas" aria-label="Drawing canvas" tabindex="0"></canvas>`)+tools();
      actions='<button class="rail-button" data-draw-focus aria-pressed="false">Draw mode</button><button class="rail-button" id="drawing-ready">Ready</button>';
    }else{
      const entry=`<form class="drawing-word-form ${source?'has-drawing':'phrase-entry'}"><label for="drawing-phrase">${source?'Your word or phrase':'Type a word or phrase'}</label><input id="drawing-phrase" aria-label="Word or phrase" maxlength="${g.phraseLimit}" autocomplete="off" value="${ctx.esc(text)}" ${locked?'disabled':''}></form>`;
      body=source?paper('<div class="drawing-task drawing-prompt"><strong>What does this drawing show?</strong></div><canvas class="drawing-canvas" aria-label="Drawing to describe"></canvas>',entry):paper(entry);
      actions='<button class="rail-button" id="drawing-ready">Ready</button>';
    }
    ctx.app.innerHTML=`<section class="drawing-game phase-${g.phase} ${g.previous?'has-previous':''}${reveal?' has-open-book':''}"><div class="drawing-opponents player-roster" style="--opponent-count:${ctx.state.players.length}"></div>${body}<span class="brush-cursor" aria-hidden="true"></span><aside class="drawing-actions">${ctx.reactionPicker()}${actions}</aside></section>`;
    surface=ctx.app.querySelector('canvas');if(surface){bindCanvas();fit();}
    else if(ctx.app.querySelector('.revealed-phrase')){observer=new ResizeObserver(fitPhrase);observer.observe(ctx.app.querySelector('.drawing-page'));fitPhrase();}
    ctx.app.querySelector('[data-draw-focus]')?.addEventListener('click',()=>setFocus(!focused));
    surface?.addEventListener('keydown',event=>{if(event.key==='Enter'&&editable())setFocus(true);});
    const input=ctx.app.querySelector('#drawing-phrase');input?.addEventListener('input',()=>{text=input.value;scheduleSave();});
    ctx.app.querySelector('form')?.addEventListener('submit',e=>{e.preventDefault();submit();});
    ctx.app.querySelector('#drawing-ready')?.addEventListener('click',submit);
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
    if(before&&before.round!==g.round){
      ctx.sound?.('handoff');
      if(!reduced)handoff(before,g,game);
    }else if(before&&((before.phase==='reveal-ready'&&g.phase==='reveal')||(before.phase==='reveal'&&g.phase==='closing'))){
      ctx.sound?.('handoff');
      if(!reduced)showBookMotion(game,reveal.ownerId,g.phase==='closing');
    }else if(direction){
      ctx.sound?.('page');
      if(leaf)flipPage(game,leaf,direction);
    }
  }
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&focused){event.preventDefault();setFocus(false);}});
  async function moveBook(type,ownerId){
    if(bookPending)return;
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
      if(direction<0&&reveal.pageIndex>0)moveBook('back');
    };
    page.tabIndex=0;page.setAttribute('aria-label','Booklet page');
    page.addEventListener('keydown',event=>{
      if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
      event.preventDefault();
      turn(event.key==='ArrowRight'?1:-1);
    });
    page.addEventListener('pointerdown',event=>{
      if(event.target.closest('button'))return;
      swipe={id:event.pointerId,x:event.clientX,y:event.clientY};
      page.setPointerCapture(event.pointerId);
    });
    page.addEventListener('pointercancel',()=>{swipe=null;});
    page.addEventListener('pointerup',event=>{
      if(event.pointerId!==swipe?.id)return;
      const x=event.clientX-swipe.x,y=event.clientY-swipe.y;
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
    if(locked||pending||Date.now()+ctx.offset>=deadline)return;
    if(ctx.state.game.phase==='text'&&!text.trim())return ctx.toast('Write a word or phrase first.');
    pending=true;clearTimeout(saveTimer);saveTimer=null;const b=ctx.app.querySelector('#drawing-ready');if(b)b.disabled=true;
    try{await ctx.request('move',{type:'submit',round:ctx.state.game.round,...ctx.state.game.phase==='text'?{text}:{strokes}});ctx.sound?.('ready');}catch(e){ctx.toast(e.message);pending=false;if(b)b.disabled=false;}
  }
  function updateStatus(){
    const g=ctx.state.game;
    if(locked&&focused)setFocus(false);

    const roster=ctx.app.querySelector('.drawing-opponents');
    if(roster){
      const players=ctx.state.players;
      const names=Object.fromEntries(players.map(p=>[p.id,p.name]));
      roster.innerHTML=[...players].reverse().map(p=>{
        const owner=g.bookletOwners[p.id],ready=g.readyIds.includes(p.id),shown=g.shownIds.includes(p.id);
        const station=p.id===g.reveal?.ownerId&&['reveal','closing'].includes(g.phase);
        return `<div class="opponent ${ready?'submitted':''} ${station?'is-presenting':''}" data-player-id="${ctx.esc(p.id)}">
          <div class="opponent-identity"><span class="drawing-seat-items">${ctx.avatar(p,players.indexOf(p))}<span class="drawing-booklet" data-booklet-station="${ctx.esc(p.id)}" data-owner="${ctx.esc(owner)}" role="img" aria-label="${ctx.esc(names[owner])}'s booklet${shown?', shown':''}" style="--book-color:${bookColor(owner)}"></span></span><strong>${ctx.esc(p.name)}${p.id===ctx.state.selfId?' (you)':''}</strong></div>
          <span class="drawing-seat-ready">${ready?'<span role="img" aria-label="Ready">✓</span>':''}</span></div>`;
      }).join('');
    }
    const b=ctx.app.querySelector('#drawing-ready');if(b){b.disabled=locked||pending;b.textContent=locked?'✓':'Ready';b.setAttribute('aria-label','Ready');}
    const input=ctx.app.querySelector('#drawing-phrase');if(input)input.disabled=locked;
    const focusButton=ctx.app.querySelector('[data-draw-focus]');if(focusButton)focusButton.disabled=locked;
    ctx.app.querySelector('.drawing-tools')?.classList.toggle('tools-locked',locked);
    updateCursor();
  }
  const turnChoices=[30,60,90,120,null],turnLabels=['30 seconds','1 minute','1.5 minutes','2 minutes','No time limit'];
  function lobbyOptions(state,host){const index=turnChoices.indexOf(state.options.turnSeconds);return `<div class="starting-hand drawing-turn-options"><span>Time per turn</span><button data-drawing-time="-1" aria-label="Previous turn duration" ${!host||index===0?'disabled':''}>&#8249;</button><output aria-label="Turn duration">${turnLabels[index<0?1:index]}</output><button data-drawing-time="1" aria-label="Next turn duration" ${!host||index===turnChoices.length-1?'disabled':''}>&#8250;</button></div>`;}
  document.addEventListener('click',async event=>{const button=event.target.closest('[data-drawing-time]');if(!button||button.disabled)return;const index=turnChoices.indexOf(state.options.turnSeconds),next=Math.max(0,Math.min(turnChoices.length-1,index+Number(button.dataset.drawingTime)));try{await request('set-options',{turnSeconds:turnChoices[next]});}catch(error){toast(error.message);}});
  function help(){return '<h2 id="modal-title">Drawing Game</h2><ul class="quick-rules"><li>Write your opening word or phrase with no time limit. Everyone clicks Ready to start.</li><li>Booklets pass left. Draw the phrase you receive. Later drawing and guessing turns use the lobby time limit, one minute by default.</li><li>Next, describe the drawing you receive. Only the previous page is visible.</li><li>Ready moves on when everyone is done. Timeouts save your current page.</li><li>Click the page or Draw mode for a distraction-free canvas. Back fits your drawing into the booklet. On phones, the tools sit on the left.</li><li>Draw with one finger, and use two fingers to move and zoom. The hand tool also moves the page.</li><li>When booklets return, press Show my booklet whenever the table is free. Use Back and Next or swipe to turn pages.</li></ul><button class="button dark full" data-action="close">Close</button>';}
  return {render,unmount,help,lobbyOptions};
})();
