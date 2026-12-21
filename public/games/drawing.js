/* Drawing Game owns its screen; the platform supplies rooms, profiles and navigation. */
window.DrawingGame=(()=>{
  let ctx, key='', surface=null, strokes=[],redo=[],text='', brush=12,eraser=40,color='#202124',tool='brush',camera={x:2048,y:2048,zoom:1},pointers=new Map(),active=null,gesture=null,saveTimer,clockTimer,observer,deadline=0,locked=false,pending=false,cursorPoint=null;
  const SIZE=4096, colors=['#202124','#ef4444','#f97316','#eab308','#22c55e','#06b6d4','#3b82f6','#a855f7'];
  function unmount(){clearTimeout(saveTimer);saveTimer=null;clearInterval(clockTimer);observer?.disconnect();key='';surface=null;cursorPoint=null;pointers.clear();}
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
    c.strokeStyle='#cbd5e1';c.lineWidth=1/camera.zoom;c.strokeRect(0,0,SIZE,SIZE);
    const zoom=ctx.app.querySelector('.drawing-zoom');if(zoom)zoom.textContent=Math.round(camera.zoom*100)+'%';
    updateCursor();
  }
  function updateCursor(){
    if(!surface)return;
    const painting=editable()&&tool!=='pan';surface.classList.toggle('is-brush',painting);surface.classList.toggle('is-pan',!painting);
    const ring=ctx.app.querySelector('.brush-cursor');if(!ring)return;
    ring.style.display=painting&&cursorPoint?'block':'none';
    if(!cursorPoint)return;
    const diameter=(tool==='eraser'?eraser:brush)*camera.zoom;
    ring.style.width=ring.style.height=`${diameter}px`;ring.style.left=`${surface.offsetLeft+cursorPoint.x}px`;ring.style.top=`${surface.offsetTop+cursorPoint.y}px`;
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
  function fit(){if(!surface)return;const b=bounds()||{x:SIZE/2-600,y:SIZE/2-400,w:1200,h:800};camera={x:b.x+b.w/2,y:b.y+b.h/2,zoom:Math.min(3,(surface.clientWidth-48)/(b.w+80),(surface.clientHeight-48)/(b.h+80))};camera.zoom=Math.max(.04,camera.zoom);paint();}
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
  function bindCanvas(){
    surface.addEventListener('pointerleave',()=>{cursorPoint=null;updateCursor();});
    surface.addEventListener('pointerdown',e=>{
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
    surface.addEventListener('wheel',e=>{e.preventDefault();zoomAt(e.deltaY<0?1.12:1/1.12,local(e));},{passive:false});
    observer=new ResizeObserver(()=>paint());observer.observe(surface);
  }
  function tools(){return `<div class="drawing-tools" aria-label="Drawing tools"><button data-draw="brush" aria-label="Brush" aria-pressed="true">✎</button><button data-draw="eraser" aria-label="Eraser">▱</button><button data-draw="pan" aria-label="Move page">✋</button><input type="color" aria-label="Brush color" value="${color}"><label class="brush-size">Size <input type="range" aria-label="Brush size" min="1" max="120" value="${brush}"></label><div class="drawing-colors">${colors.map(c=>`<button data-color="${c}" style="--ink:${c}" aria-label="Color ${c}"></button>`).join('')}</div><button data-draw="undo" aria-label="Undo">↶</button><button data-draw="redo" aria-label="Redo">↷</button></div>`;}
  function tick(){
    const seconds=Math.max(0,Math.ceil((deadline-Date.now()-ctx.offset)/1000)),timer=ctx.app.querySelector('.drawing-timer');if(timer){timer.textContent=`${seconds}s`;timer.classList.toggle('urgent',seconds<=10);}
    if(seconds===0){const input=ctx.app.querySelector('#drawing-phrase');if(input)input.disabled=true;}
  }
  function render(context){
    ctx=context;const g=ctx.state.game, reveal=g.reveal;
    const nextKey=`${g.id}:${g.phase}:${g.round}:${reveal?.bookIndex}:${reveal?.pageIndex}:${ctx.state.selfId}`;
    locked=!!g.submitted||!ctx.state.selfId;deadline=g.timer?.endsAt||0;
    if(key===nextKey&&ctx.app.querySelector('.drawing-game')){updateStatus();tick();return;}
    unmount();key=nextKey;redo=[];tool='brush';pending=false;
    const source=reveal?.page||g.previous;
    text=g.draft?.text||'';strokes=structuredClone((g.phase==='drawing'&&!locked?g.draft?.strokes:g.phase==='drawing'&&g.submitted?g.draft?.strokes:source?.strokes)||[]);
    const spectator=!ctx.state.selfId;
    let body;
    if(g.finished){body=`<div class="drawing-finished"><h1>That's a wrap!</h1>${ctx.host?'<div><button class="button" data-action="restart">Restart</button><button class="button" data-action="rematch">Go to lobby</button></div>':''}</div>`;}
    else if(g.phase==='reveal'){
      const owner=ctx.state.players.find(p=>p.id===reveal.ownerId),canControl=ctx.state.selfId===reveal.ownerId||(ctx.host&&!owner?.connected);
      body=`<div class="drawing-prompt">${ctx.avatar(owner,ctx.state.players.indexOf(owner))}<strong>${ctx.esc(owner.name)}'s booklet</strong><span>${reveal.pageIndex+1}/${reveal.pageCount}</span></div>${source.kind==='drawing'?'<canvas class="drawing-canvas" aria-label="Booklet drawing"></canvas>':`<div class="revealed-phrase">${ctx.esc(source.text)||'…'}</div>`}<div class="reveal-controls">${canControl?`<button data-book="back" ${reveal.pageIndex===0?'disabled':''}>Back</button><button data-book="${reveal.pageIndex===reveal.pageCount-1?'finish-book':'next'}">${reveal.pageIndex===reveal.pageCount-1?'Finish':'Next'}</button>`:`<span>${ctx.esc(owner.name)} is turning the pages</span>`}</div>`;
    }else if(spectator){body='<div class="drawing-wait"><span class="drawing-wait-icon">✎</span><h2>Booklets in the making</h2><p class="drawing-progress"></p></div>';}
    else if(g.phase==='drawing')body=`<div class="drawing-prompt"><span>Draw</span><strong>${ctx.esc(source?.text)||'Anything you like'}</strong></div><canvas class="drawing-canvas" aria-label="Drawing canvas"></canvas>${tools()}<div class="drawing-navigation"><button data-draw="out" aria-label="Zoom out">−</button><output class="drawing-zoom"></output><button data-draw="in" aria-label="Zoom in">+</button><button data-draw="fit">Fit</button></div><div class="drawing-submit"><span class="drawing-progress"></span><button id="drawing-ready">Ready</button></div>`;
    else body=`<div class="drawing-prompt"><strong>${source?'What does this drawing show?':'Type a word or phrase'}</strong></div>${source?'<canvas class="drawing-canvas" aria-label="Drawing to describe"></canvas><div class="drawing-navigation"><button data-draw="out" aria-label="Zoom out">−</button><button data-draw="in" aria-label="Zoom in">+</button><button data-draw="fit">Fit</button></div>':'<div class="word-splash" aria-hidden="true">✎</div>'}<form class="drawing-word-form"><input id="drawing-phrase" aria-label="Word or phrase" maxlength="160" placeholder="Word or phrase…" autocomplete="off" value="${ctx.esc(text)}" ${locked?'disabled':''}><button id="drawing-ready" type="submit">Ready</button><span class="drawing-progress"></span></form>`;
    ctx.app.innerHTML=`<section class="drawing-game phase-${g.phase}"><div class="drawing-opponents" style="--opponent-count:${Math.max(1,ctx.state.players.length-(ctx.state.selfId?1:0))}"></div><div class="drawing-round">${g.phase==='reveal'||g.finished?'':`<span>Page ${g.round+1}/${g.totalRounds}</span><span class="drawing-timer"></span>`}</div>${body}<span class="brush-cursor" aria-hidden="true"></span><aside class="drawing-actions">${ctx.reactionPicker()}</aside></section>`;
    surface=ctx.app.querySelector('canvas');if(surface){bindCanvas();fit();}
    const input=ctx.app.querySelector('#drawing-phrase');input?.addEventListener('input',()=>{text=input.value;scheduleSave();});
    ctx.app.querySelector('form')?.addEventListener('submit',e=>{e.preventDefault();submit();});
    if(g.phase==='drawing')ctx.app.querySelector('#drawing-ready')?.addEventListener('click',submit);
    ctx.app.querySelectorAll('[data-book]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await ctx.request('move',{type:b.dataset.book});}catch(e){ctx.toast(e.message);b.disabled=false;}});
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
  }
  async function submit(){
    if(locked||pending||Date.now()+ctx.offset>=deadline)return;
    if(ctx.state.game.phase==='text'&&!text.trim())return ctx.toast('Write a word or phrase first.');
    pending=true;clearTimeout(saveTimer);saveTimer=null;const b=ctx.app.querySelector('#drawing-ready');if(b)b.disabled=true;
    try{await ctx.request('move',{type:'submit',round:ctx.state.game.round,...ctx.state.game.phase==='text'?{text}:{strokes}});}catch(e){ctx.toast(e.message);pending=false;if(b)b.disabled=false;}
  }
  function updateStatus(){
    const g=ctx.state.game;
    ctx.app.querySelectorAll('.drawing-progress').forEach(el=>el.textContent=`${g.readyIds.length}/${g.totalRounds} ready`);
    const roster=ctx.app.querySelector('.drawing-opponents');
    if(roster)roster.innerHTML=ctx.state.players.filter(p=>p.id!==ctx.state.selfId).map(p=>`<div class="opponent ${g.readyIds.includes(p.id)?'submitted':''}" data-player-id="${p.id}"><div class="opponent-identity"><strong>${ctx.esc(p.name)}</strong>${ctx.avatar(p,ctx.state.players.indexOf(p))}</div><span class="drawing-seat-ready">${['text','drawing'].includes(g.phase)?g.readyIds.includes(p.id)?'Ready ✓':'':''}</span></div>`).join('');
    const b=ctx.app.querySelector('#drawing-ready');if(b){b.disabled=locked||pending;b.textContent=locked?'Ready ✓':'Ready';}
    const input=ctx.app.querySelector('#drawing-phrase');if(input)input.disabled=locked;
    ctx.app.querySelector('.drawing-tools')?.classList.toggle('tools-locked',locked);
    updateCursor();
  }
  function help(){return '<h2 id="modal-title">Drawing Game</h2><ul class="quick-rules"><li>Write a word or phrase in 30 seconds.</li><li>Booklets pass left. Draw the phrase you receive in 60 seconds.</li><li>Next, describe the drawing you receive. Only the previous page is visible.</li><li>Ready moves on when everyone is done. Timeouts save your current page.</li><li>Draw with one finger; use two fingers to move and zoom. The hand tool also moves the page.</li><li>When booklets return, each owner reveals their pages to everyone.</li></ul><button class="button dark full" data-action="close">Close</button>';}
  return {render,unmount,help};
})();
