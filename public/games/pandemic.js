/* Original UI/artwork for an unofficial implementation of the base-game mechanics. */
window.PandemicGame=(()=>{
  let ctx=null,data=null,loading=null,gameId=null,moves=[],busy=false,resizeObserver,forecastOrder=[],forecastKey='',rolePreview=false;
  let inspectedCard=null,actionPanel=null,tableZoom=null,driveCity=null;
  let renderedGame=null,setupClock=null,setupTimer=null,lastSetupStep=null,roleEntry=null;
  const pendingBoardUpdates=[];
  let boardMotion=null;
  let camera={x:0,y:0,zoom:1};
  function bindBoardCamera(shell,page){
    const points=new Map();
    const reset=shell.querySelector('[data-p-action="reset-view"]');
    let resetFrame,gestureStart,dragged=false;
    const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
    const paint=()=>{
      const space=1-camera.zoom;
      camera.x=space>0?page.clientWidth*space/2:clamp(camera.x,page.clientWidth*space,0);
      camera.y=space>0?page.clientHeight*space/2:clamp(camera.y,page.clientHeight*space,0);
      page.style.transform=`translate3d(${camera.x}px,${camera.y}px,0) scale(${camera.zoom})`;
      page.style.setProperty('--pandemic-view-left',`${(14-camera.x)/camera.zoom}px`);
      page.style.setProperty('--pandemic-center-y',`${(page.clientHeight/2-camera.y)/camera.zoom}px`);
      page.style.setProperty('--pandemic-view-scale',camera.zoom);
      reset.hidden=camera.zoom===1&&camera.x===0&&camera.y===0;
    };
    const local=event=>{
      const box=shell.getBoundingClientRect();
      return ctx.sideways()?{x:event.clientY-box.top,y:box.right-event.clientX}
        :{x:event.clientX-box.left,y:event.clientY-box.top};
    };
    const measure=()=>{
      const [a,b]=points.values();
      return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.hypot(a.x-b.x,a.y-b.y)}
        :{...a,distance:0};
    };
    page.addEventListener('pointerdown',event=>{
      if(event.pointerType!=='touch'||points.size===2||event.target.closest('button,[role="button"]:not([data-city]),.pandemic-hand-area,.pandemic-checklist,.pandemic-card-preview,.game-result'))return;
      cancelAnimationFrame(resetFrame);
      const point=local(event);
      if(!points.size){gestureStart=point;dragged=false;}
      else dragged=true;
      points.set(event.pointerId,point);
    });
    page.addEventListener('pointermove',event=>{
      if(!points.has(event.pointerId))return;
      const before=measure();
      points.set(event.pointerId,local(event));
      const after=measure();
      if(Math.hypot(after.x-gestureStart.x,after.y-gestureStart.y)>8)dragged=true;
      const zoom=before.distance>0?clamp(camera.zoom*after.distance/before.distance,.84,4):camera.zoom;
      camera.x=after.x-(before.x-camera.x)*zoom/camera.zoom;
      camera.y=after.y-(before.y-camera.y)*zoom/camera.zoom;
      camera.zoom=zoom;
      paint();
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture']){
      page.addEventListener(type,event=>points.delete(event.pointerId));
    }
    page.addEventListener('click',event=>{
      if(dragged&&event.pointerType==='touch'&&event.target.closest('[data-city]'))event.stopPropagation();
    },true);
    reset.addEventListener('click',event=>{
      event.stopPropagation();
      cancelAnimationFrame(resetFrame);
      const start=performance.now(),from={...camera};
      const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:210;
      const animate=now=>{
        if(!page.isConnected)return;
        const progress=duration?clamp((now-start)/duration,0,1):1;
        const remaining=(1-progress)**3;
        camera={x:from.x*remaining,y:from.y*remaining,zoom:1+(from.zoom-1)*remaining};
        paint();
        if(progress<1)resetFrame=requestAnimationFrame(animate);
      };
      resetFrame=requestAnimationFrame(animate);
    });
    paint();
    return paint;
  }
  function boardRect(page){
    const area=ctx.rect(page);
    const zoom=page.parentElement.classList.contains('pandemic-phone-board')?camera.zoom:1;
    return {...area,w:area.w/zoom,h:area.h/zoom,zoom};
  }
  function bindPreviewDrag(page){
    const preview=page.querySelector('.pandemic-card-preview');
    if(!preview)return;
    let drag,x=0,y=0;
    preview.addEventListener('dragstart',event=>event.preventDefault());
    preview.addEventListener('pointerdown',event=>{
      if(event.button!==0||drag)return;
      drag={id:event.pointerId,sx:event.clientX,sy:event.clientY,x,y};
      preview.setPointerCapture(event.pointerId);
    });
    preview.addEventListener('pointermove',event=>{
      if(drag?.id!==event.pointerId)return;
      const zoom=boardRect(page).zoom,dx=event.clientX-drag.sx,dy=event.clientY-drag.sy;
      x=drag.x+(ctx.sideways()?dy:dx)/zoom;
      y=drag.y+(ctx.sideways()?-dx:dy)/zoom;
      preview.style.translate=`${x}px ${y}px`;
    });
    preview.addEventListener('lostpointercapture',()=>{drag=null;});
  }
  const colors={blue:'#58a6ff',yellow:'#f4cd53',black:'#b8c2ca',red:'#ff707d'};
  const atlasColors={blue:'#337eaa',yellow:'#c79922',black:'#414953',red:'#ba434c'};
  const names={drive:'Drive / ferry','direct-flight':'Direct flight','charter-flight':'Charter flight','shuttle-flight':'Shuttle flight',dispatch:'Meet another pawn','operations-flight':'Operations flight',treat:'Treat disease',build:'Build station',cure:'Discover cure','share-give':'Give a city card','share-take':'Request a city card','recover-event':'Recover an event'};
  const stationIcon='<path d="M2 7 8 2l6 5h-2v7H9v-4H7v4H4V7z"/>';
  const starterReveal=.50;
  const load=()=>loading||=(fetch('/games/pandemic/data.json').then(r=>{if(!r.ok)throw new Error('Could not load the map.');return r.json();}).then(value=>{data=value;return value;}));
  const C=id=>data.cities.find(c=>c.id===id),R=id=>data.roles.find(r=>r.id===id),E=id=>data.events.find(e=>e.id===id);
  const atlasLocation=card=>card.kind==='city'?data.atlas.locations[card.id]:null;
  const player=id=>ctx.state.game.players.find(p=>p.id===id),esc=value=>ctx.esc(value);
  function unmount(){clearTimeout(setupTimer);clearBoardUpdates();setupClock=null;renderedGame=null;lastSetupStep=null;roleEntry=null;resizeObserver?.disconnect();ctx=null;gameId=null;rolePreview=false;inspectedCard=null;actionPanel=null;tableZoom=null;driveCity=null;}
  function clearBoardUpdates(){
    pendingBoardUpdates.length=0;
    boardMotion=null;
  }
  function showNextBoardUpdate(){
    while(!boardMotion&&pendingBoardUpdates.length)render(pendingBoardUpdates.shift());
  }
  function waitForBoardMotion(page){
    const motions=[...page.querySelectorAll('.p-flight,.pandemic-piece-flight,.pandemic-metric-focus')].flatMap(piece=>piece.getAnimations());
    if(!motions.length)return;
    const completion=Promise.allSettled(motions.map(motion=>motion.finished));
    boardMotion=completion;
    completion.then(()=>{
      if(boardMotion!==completion)return;
      boardMotion=null;
      showNextBoardUpdate();
    });
  }
  function receive(context){
    if(!context.showBoard||context.showBoard!==ctx?.showBoard||context.state.game.id!==gameId||matchMedia('(prefers-reduced-motion: reduce)').matches){
      clearBoardUpdates();
      render(context);
      return;
    }
    if(pendingBoardUpdates.at(-1)?.state.game.activity===context.state.game.activity)pendingBoardUpdates.pop();
    pendingBoardUpdates.push(context);
    showNextBoardUpdate();
  }
  function tileArt(){return '<div class="pandemic-art" aria-hidden="true"><img src="/games/pandemic/world.svg" alt=""><span class="pandemic-art-orbit"></span><span class="pandemic-art-mark">✚</span><i></i><i></i><i></i></div>';}
  function setupServerNotice(){
    const updated=new URL('/?game=pandemic',location.href);
    const local=updated.protocol==='http:'&&updated.port==='3000';
    updated.port='3001';
    return `<div class="pandemic-server-notice" role="status">This server is running an older version of Pandemic and skips the opening setup.
      ${local?`<a href="${updated.href}">Open the updated Pandemic server</a>`:'Start a new room on a server with the Pandemic setup update.'}</div>`;
  }
  function lobbyOptions(state,host){
    if(!state.supportsSetup)return setupServerNotice();
    load().catch(()=>{loading=null;});
    const levels=[4,5,6],labels=['Easy','Medium','Hard'],index=levels.indexOf(state.options.difficulty);
    return `<div class="starting-hand pandemic-difficulty"><span>Difficulty</span>
      <button data-action="pandemic-difficulty" data-difficulty="${levels[index-1]}" aria-label="Easier difficulty" ${!host||index<=0?'disabled':''}>&#8249;</button>
      <output aria-label="Difficulty">${labels[index]} &middot; ${levels[index]} epidemics</output>
      <button data-action="pandemic-difficulty" data-difficulty="${levels[index+1]}" aria-label="Harder difficulty" ${!host||index>=levels.length-1?'disabled':''}>&#8250;</button>
    </div><div class="visibility-options">
      <label><input id="pandemic-shared-hands" type="checkbox" ${state.options.openHands?'checked':''} ${!host?'disabled':''}>See each other&#8217;s cards</label>
      <label><input id="pandemic-private-hands" type="checkbox" ${!state.options.openHands?'checked':''} ${!host?'disabled':''}>Only see your own cards</label>
    </div>`;
  }
  function atlasFace(card,location,startingCard){
    const country=data.atlas.countries[location.country];
    const heading=card.name.length>14?' atlas-heading-wide':card.name.length>11?' atlas-heading-long':'';
    return `<span class="pandemic-atlas-heading${heading}"><strong>${esc(card.name)}</strong><span>${esc(country.name)}</span></span>
      <img class="pandemic-atlas-flag" src="/games/pandemic/flags/${location.country}.png" alt="" draggable="false">
      <svg class="pandemic-atlas-symbol" viewBox="0 0 80 80" aria-hidden="true"><use href="/games/pandemic/diseases.svg#${card.color}"/></svg>
      <span class="pandemic-atlas-map">${atlasMap(card.id)}</span>
      <span class="pandemic-atlas-stats">
        <span><small>${startingCard?'City population':'Population'}</small><b class="pandemic-population">${(startingCard?card.population:country.population).toLocaleString('en-US')}</b></span>
        <span><small>People / km²</small><b>${country.density.toLocaleString('en-US')}</b></span>
      </span>`;
  }
  // Match world.svg's Miller projection for both the board and card maps.
  function pin(id){
    const {longitude,latitude}=data.atlas.locations[id];
    return {x:640+longitude*1280/360,y:380-800/Math.PI*Math.asinh(Math.tan(latitude*Math.PI/225))};
  }
  function atlasMap(activeId){
    const dots=[...data.cities.filter(c=>c.id!==activeId),C(activeId)].map(c=>{
      const {x,y}=pin(c.id),active=c.id===activeId;
      return `<circle data-city-dot="${c.id}" class="${active?'pandemic-atlas-current':''}" cx="${x}" cy="${y}" r="${active?20:6}" fill="${atlasColors[c.color]}" stroke="white" stroke-width="${active?6:1}"/>`;
    });
    return `<svg class="pandemic-atlas-marker" viewBox="0 0 1280 650" aria-hidden="true"><image href="/games/pandemic/world.svg" width="1280" height="650"/>${dots.join('')}</svg>`;
  }
  const eventText={
    airlift:"Move any 1 pawn to any city. Get permission before moving another player's pawn.",
    'government-grant':'Add 1 research station to any city. (No City card needed.)',
    'one-quiet-night':'Skip the next Infect Cities step. (Do not flip over any Infection cards.)',
    'resilient-population':'Remove any 1 card in the Infection Discard Pile from the game. You may play this between the Infect and Intensify steps of an Epidemic.',
    forecast:'Draw, look at, and rearrange the top 6 cards of the Infection Deck. Put them back on top.'
  };
  function eventFace(card){
    return `<span class="pandemic-event-header"><small>Event</small><strong>${esc(card.name)}</strong></span><span class="pandemic-event-timing">Play any time. Not an action.</span><img class="pandemic-event-art" src="/games/pandemic/event-${card.id}.png" alt=""><span class="pandemic-event-rules">${esc(eventText[card.id])}</span>`;
  }
  function infectionMap(city){
    const {x:cx,y:cy}=pin(city.id),width=318,height=235,x=cx-width/2,y=cy-height/2;
    return `<svg class="pandemic-infection-map" viewBox="${x} ${y} ${width} ${height}" role="img" aria-label="Map around ${esc(city.name)}"><image href="/games/pandemic/world.svg" width="1280" height="650"/><circle cx="${cx}" cy="${cy}" r="8" fill="var(--disease)" stroke="white" stroke-width="3"/></svg>`;
  }
  function infectionCard(city){
    return `<article class="pandemic-infection-card" style="--disease:${colors[city.color]}"><header>Infection <span class="pandemic-infection-symbol" aria-label="${city.color} disease"><svg viewBox="0 0 80 80" aria-hidden="true"><use href="/games/pandemic/diseases.svg#${city.color}"/></svg></span></header>${infectionMap(city)}<strong>${esc(city.name)}</strong></article>`;
  }
  function epidemicCard(){
    return `<article class="pandemic-epidemic-card"><header>Epidemic</header><ol><li><strong>1 - Increase</strong><span>Move the infection rate marker forward 1 space.</span></li><li><strong>2 - Infect</strong><span>Draw the bottom card from the Infection Deck and put 3 cubes on that city. Discard that card.</span></li><li><strong>3 - Intensify</strong><span>Shuffle the cards in the Infection Discard Pile and put them on top of the Infection Deck.</span></li></ol></article>`;
  }
  function inspectAttrs(source,id,name,ownerId='',native=false){
    const selected=inspectedCard?.source===source&&inspectedCard.id===id&&inspectedCard.ownerId===ownerId;
    return `data-p-action="inspect-card" data-inspect-source="${source}" data-inspect-id="${id}" data-inspect-owner="${ownerId}" ${native?'':'role="button" tabindex="0"'} aria-label="${source==='own'?'':'Zoom in on '}${esc(name)} card" aria-pressed="${selected}"`;
  }
  function cardMarkup(card,{button=true,index=0,stored=false,thumbnail=false,source=button?'own':'',ownerId='',startingCard=false}={}){
    const location=atlasLocation(card);
    const body=`<span class="pandemic-card-kind">${stored?'Stored event':card.kind==='event'?'Event':card.kind==='epidemic'?'Epidemic':card.color}</span><strong>${esc(card.name)}</strong><span class="pandemic-card-art" aria-hidden="true">${card.kind==='event'?'✦':card.kind==='epidemic'?'☣':'◎'}</span>${card.kind==='city'?`<small>${card.population.toLocaleString()}</small>`:''}`;
    const face=card.kind==='event'?eventFace(card):location?atlasFace(card,location,startingCard):body;
    const classes=`pandemic-card ${thumbnail?'pandemic-opponent-card face-up':''} ${card.kind}${location?` pandemic-atlas-card atlas-${card.color}`:''}`;
    const tag=button?'button':thumbnail?'span':'div';
    return `<${tag} class="${classes}" style="--disease:${colors[card.color]||'#89e4d4'};--card-index:${index}"${source||thumbnail?` data-card-id="${card.id}"`:''} ${source?inspectAttrs(source,card.id,card.name,ownerId,button):''}>${face}</${tag}>`;
  }
  function phaseText(){
    const g=ctx.state.game,actor=player(g.actorId),name=g.actorId===ctx.state.selfId?'You':actor.name;
    if(g.finished)return g.won?'All four cures discovered':g.reason;
    if(g.forecast)return `${player(g.forecast.ownerId).name} is checking the forecast`;
    if(g.pendingConsent)return `Waiting for ${player(g.pendingConsent.ownerId).name} to respond.`;
    if(g.phase==='discard')return `${player(g.overflowId).name} must discard down to seven cards.`;
    const you=g.actorId===ctx.state.selfId;
    return {actions:`${name} ${you?'have':'has'} ${g.actionsLeft} action${g.actionsLeft===1?'':'s'} left.`,
      draw:`${name} ${you?'draw':'draws'} two cards.`,
      'epidemic-intensify':'You may play events before intensifying the epidemic.',
      'epidemic-next':'Resolve the second epidemic.',
      infection:g.quietNight?'One Quiet Night skips this infection step.':`${name} ${you?'have':'has'} ${g.infectionsRemaining} infection${g.infectionsRemaining===1?'':'s'} remaining.`}[g.phase]||'';
  }
  function nextLabel(){return {draw:'Draw 2 cards','epidemic-intensify':'Intensify','epidemic-next':'Next epidemic',infection:ctx.state.game.quietNight?'Continue':'Infect city'}[ctx.state.game.phase]||'Continue';}
  function diseaseSupply(g,color){
    const count=g.supply[color],status=g.eradicated[color]?'Eradicated':g.cures[color]?'Cured':'Uncured';
    return `<div role="img" data-metric="${color}" class="pandemic-cure ${g.cures[color]?'cured':''}" style="--disease:${colors[color]}" aria-label="${color}: ${status}, ${count} cubes remaining"><span class="pandemic-supply-pieces" aria-hidden="true"><span class="pandemic-vial ${g.cures[color]?'found':''} ${g.eradicated[color]?'eradicated':''}"><i></i></span><span class="pandemic-cube-grid">${Array.from({length:24},(_,i)=>`<i data-piece="supply-${color}-${i}" class="pandemic-supply-cube ${i<count?'in-supply':''}"></i>`).join('')}</span></span><small>${count}</small></div>`;
  }
  function outbreakTrack(count,showMarker){
    const steps=Array.from({length:9},(_,i)=>({x:10+i*19,y:i%2?25:11}));
    const active=steps[count];
    return `<div data-metric="outbreak" class="pandemic-track outbreak-track ${count>=6?'danger':''}" role="img" aria-label="${showMarker?`${count} of 8 outbreaks`:'Outbreak track'}">
      <svg viewBox="0 0 172 36" aria-hidden="true">
        <polyline points="${steps.map(({x,y})=>`${x},${y}`).join(' ')}"/>
        ${steps.slice(0,-1).map(({x,y})=>`<circle class="outbreak-step" cx="${x}" cy="${y}" r="5"/>`).join('')}
        ${showMarker?`<circle data-piece="outbreak" class="outbreak-marker" cx="${active.x}" cy="${active.y}" r="8"/>`:''}
        <text x="${steps[8].x}" y="${steps[8].y}" dy=".35em" text-anchor="middle">&#9760;</text>
      </svg>
      <small>Outbreaks <strong>${count}/8</strong></small>
    </div>`;
  }
  function metricsMarkup(g){
    const rates=[2,2,2,3,3,4,4],stationsLeft=6-g.stations.length;
    const showInfectionMarker=g.showInfectionMarker!==false;
    return `<div class="pandemic-metrics">
      <div class="pandemic-cures">${Object.keys(colors).map(color=>diseaseSupply(g,color)).join('')}</div>
      ${outbreakTrack(g.outbreaks,g.showOutbreakMarker!==false)}
      <div data-metric="infection" class="pandemic-track infection-track" role="img" aria-label="${showInfectionMarker?`Infection rate ${rates[g.infectionRateIndex]}, step ${g.infectionRateIndex+1} of 7`:'Infection rate track'}">
        <div class="rate-steps" aria-hidden="true">${rates.map((rate,i)=>`<span><i>${showInfectionMarker&&i===g.infectionRateIndex?'<b data-piece="infection-rate" class="infection-marker"></b>':''}</i><strong>${rate}</strong></span>`).join('')}</div>
        <small>Infection rate</small>
      </div>
      <div data-metric="stations" class="pandemic-track station-track" role="img" aria-label="${stationsLeft} research stations remaining">
        <div class="pandemic-station-grid" aria-hidden="true">${Array.from({length:6},(_,i)=>`<svg data-piece="station-supply-${i}" viewBox="0 0 16 16" class="${i<stationsLeft?'in-supply':''}">${stationIcon}</svg>`).join('')}</div>
        <small>Research stations</small>
      </div>
      ${g.quietNight?'<span class="pandemic-quiet" title="The next infection step is skipped">&#9789;</span>':''}
    </div>`;
  }
  function discardFace(kind,card){
    return kind==='infection'?infectionCard(C(card.id)):card.kind==='epidemic'?epidemicCard():cardMarkup(card,{button:false});
  }
  function discardTop(kind,cards){
    const card=cards.at(-1),name=kind==='infection'?'Infection':'Player';
    const face=card&&discardFace(kind,card);
    return `<div class="pandemic-discard ${kind} ${card?'has-card':''}" data-pile="${kind}-discard" data-top="${card?.id||''}" style="--disease:${colors[card?.color]||'#84d9c5'}" ${card?inspectAttrs(kind+'-discard',card.id,card.name):`aria-label="${name} discard, empty"`}>
      ${card?`${face}<small class="pandemic-discard-count" aria-hidden="true">${cards.length}</small>`:'<span>Empty</span>'}
    </div>`;
  }
  function syncDiscards(page){
    for(const kind of ['player','infection']){
      const cards=renderedGame[`${kind}Discard`],top=cards.at(-1);
      const flight=[...page.querySelectorAll(`.p-flight[data-discard="${kind}"]`)].find(el=>el.dataset.cardId===top?.id);
      const visible=flight?flight.previousDiscard:cards;
      const button=page.querySelector(`[data-pile="${kind}-discard"]`);
      if(button.dataset.top!==(visible.at(-1)?.id||'')){
        button.outerHTML=discardTop(kind,visible);
        page.querySelector(`[data-pile="${kind}-discard"]`).inert=!!renderedGame.setup;
      }
    }
  }
  function setupFrame(game){
    clearTimeout(setupTimer);
    if(!game.setup){setupClock=null;return null;}
    const {steps,scale,elapsed,paused}=game.setup;
    if(setupClock?.id!==game.id||setupClock.scale!==scale||setupClock.paused!==paused){
      setupClock={id:game.id,scale,paused,start:performance.now()-elapsed};
    }
    const time=(paused?elapsed:performance.now()-setupClock.start)/scale;
    let start=0;
    for(const [index,step] of steps.entries()){
      const end=start+step.duration;
      if(time<end||index===steps.length-1){
        if(!paused&&time<end&&index<steps.length-1)setupTimer=setTimeout(()=>ctx&&render(ctx),Math.max(1,(end-time)*scale));
        if(!paused&&step.kind==='first-player'&&time<start+step.duration*starterReveal){
          setupTimer=setTimeout(()=>ctx&&render(ctx),Math.max(1,(start+step.duration*starterReveal-time)*scale));
        }
        return {...step,index,elapsed:time-start,scale};
      }
      start=end;
    }
  }
  function setupBoard(game,frame={kind:'prepare',index:-1}){
    const cubes=Object.fromEntries(data.cities.map(({id})=>[id,{blue:0,yellow:0,black:0,red:0}]));
    const supply={blue:24,yellow:24,black:24,red:24};
    const discards=[];
    const completed=game.setup?.steps.slice(0,frame.index+1)||[];
    for(const step of completed){
      if(step.kind==='infection-cubes'){
        const color=C(step.city).color;
        cubes[step.city][color]=step.cubes;
        supply[color]-=step.cubes;
      }
      if(step.kind==='infection-reveal')discards.push(game.infectionDiscard.find(card=>card.id===step.city));
    }
    const stock=game.setup?.pileSizes.reduce((sum,n)=>sum+n,0)??game.playerDeckCount-game.options.difficulty;
    const stacked=frame.kind==='first-player'?game.playerDeckCount:frame.kind==='stack'?
      game.setup.pileSizes.slice(0,frame.pile).reduce((sum,n)=>sum+n+1,0):0;
    const playerDeckCount=['prepare','deal'].includes(frame.kind)?stock+game.players.reduce((sum,p)=>sum+p.count,0):
      ['pawns','station','outbreak-marker','infection-marker','infection-reveal','infection-cubes','epidemics'].includes(frame.kind)?stock:stacked;
    const preparing=frame.kind==='prepare',showPawns=!['prepare','deal'].includes(frame.kind);
    return {...game,cubes,supply,showPawns,
      showOutbreakMarker:completed.some(step=>step.kind==='outbreak-marker'),
      showInfectionMarker:completed.some(step=>step.kind==='infection-marker'),
      hand:preparing?[]:game.hand,
      players:preparing?game.players.map(p=>({...p,count:0,hand:p.hand?[]:undefined})):game.players,
      stations:!showPawns||frame.kind==='pawns'?[]:game.stations,
      infectionDiscard:discards,infectionDeckCount:48-discards.length,playerDeckCount};
  }
  function setupStatus(game,frame){
    const place=frame.city&&C(frame.city).name;
    const first=game.players.find(p=>p.id===game.actorId);
    const highest=game.setup?.startingCards?.[game.players.indexOf(first)];
    switch(frame.kind){
      case 'prepare':return ['Set up Pandemic','The table is empty. The starting hands come first.'];
      case 'pawns':return ['Place the pawns','Everyone starts in Atlanta.'];
      case 'deal':return ['Deal starting hands','One card per player, clockwise.'];
      case 'station':return ['Set up Atlanta','Place the starting research station.'];
      case 'outbreak-marker':return ['Place the outbreak token','Start at 0 outbreaks.'];
      case 'infection-marker':return ['Place the infection rate token','Start on the first circle, at an infection rate of 2.'];
      case 'infection-reveal':return [`Draw an infection card`,place];
      case 'infection-cubes':return [`Infect ${place}`,`Place ${frame.cubes} ${C(frame.city).color} ${frame.cubes===1?'cube':'cubes'}.`];
      case 'epidemics':return [`${game.options.difficulty} Epidemic cards`,'One for each player-card pile.'];
      case 'split':return [`Deal the player cards into ${game.options.difficulty} piles`,'Divide the remaining blue-backed cards as evenly as possible.'];
      case 'shuffle':return [`Shuffle an Epidemic into pile ${frame.pile+1}`,'Keep the other piles separate.'];
      case 'stack':return [`Stack pile ${frame.pile+1} of ${game.options.difficulty}`,'Stack the shuffled piles to form the player deck.'];
      case 'first-player':return frame.elapsed<frame.duration*starterReveal?['Compare city populations','Each player shows their highest-population city.']:[
        `${first.name} starts`,highest?`${highest.name} has the highest population at ${highest.population.toLocaleString()}.`:'They hold the city card with the highest population.'
      ];
    }
  }
  function starterMarkup(game){
    const cards=game.setup?.startingCards;
    if(!cards)return '';
    return `<section class="pandemic-starter" aria-label="Starting player reveal">
      ${ctx.state.players.map((seat,index)=>`<div class="pandemic-starter-seat" data-starter-id="${esc(seat.id)}" data-starter-winner="${seat.id===game.actorId}">
        <div class="pandemic-starter-avatar">${ctx.avatar(seat,index)}<strong>${esc(seat.name)}</strong></div>
        <div class="pandemic-starter-card">${cards[index]?cardMarkup(cards[index],{button:false,startingCard:true}):'<span>No city card</span>'}</div>
      </div>`).join('')}
    </section>`;
  }
  function animateStarter(page,game,frame,reduceMotion){
    const layer=page.querySelector('.pandemic-starter');
    if(!layer)return;
    const area=boardRect(page);
    const timing={duration:frame.duration*frame.scale,delay:-frame.elapsed*frame.scale,fill:'both'};
    for(const [index,candidate] of [...layer.children].entries()){
      const id=candidate.dataset.starterId,card=game.setup.startingCards[index];
      const seat=page.querySelector(`[data-player-id="${CSS.escape(id)}"]`);
      const identity=seat?.querySelector('.avatar')||(id===ctx.state.selfId?document.querySelector('.dashboard-profile .profile-avatar'):null);
      const sourceCard=card&&(arrivalCard(page,id,0,card.id)||arrivalHand(page,id));
      for(const [node,source] of [[candidate.firstElementChild,identity],[candidate.lastElementChild,sourceCard]]){
        const start=relativeRect(source,area),end=relativeRect(node,area);
        const pose=start&&end?`translate(${start.x-end.x}px,${start.y-end.y}px) scale(${Math.max(.12,start.w/end.w)},${Math.max(.12,start.h/end.h)})`:'scale(.65)';
        node.animate([
          {transform:reduceMotion?'none':pose,opacity:0,offset:0},
          {transform:'none',opacity:1,offset:.22,easing:'ease-in-out'},
          {transform:'none',opacity:1,offset:.72,easing:'ease-in-out'},
          {transform:reduceMotion?'none':pose,opacity:0,offset:.91},
          {transform:reduceMotion?'none':pose,opacity:0,offset:1}
        ],timing);
      }
      const winner=id===game.actorId,face=candidate.querySelector('.pandemic-starter-card');
      const emphasis=winner?{boxShadow:'0 0 27px 8px #ffe289bb'}:{filter:'brightness(.45)'};
      face.animate([{}, {offset:starterReveal}, {...emphasis,offset:.58}, {...emphasis,offset:.72}, {offset:.91}, {}],timing);
      if(winner)candidate.querySelector('.pandemic-population')?.animate([
        {offset:0},{offset:starterReveal},
        {transform:reduceMotion?'none':'scale(1.26)',background:'#ffe289',color:'#182b38',offset:.58},
        {transform:reduceMotion?'none':'scale(1.26)',background:'#ffe289',color:'#182b38',offset:.72},{offset:.91},{offset:1}
      ],timing);
    }
  }
  const setupChecklist=[
    ['Prepare board',['prepare']],
    ['Deal hands',['deal']],
    ['Place pawns',['pawns']],
    ['Place station',['station']],
    ['Set tracks',['outbreak-marker','infection-marker']],
    ['Seed cities',['infection-reveal','infection-cubes']],
    ['Build deck',['epidemics','split','shuffle','stack']],
    ['First player',['first-player']]
  ];
  function checklistMarkup(game,g,frame){
    const guidance=phaseText();
    const phase=g.turnPhase||g.phase;
    const actor=player(g.actorId);
    let rows,current,title,detail;
    if(frame){
      rows=setupChecklist.map(([label,kinds])=>({
        label,
        progress:kinds.includes('infection-reveal')?`${g.infectionDiscard.length}/9`:''
      }));
      current=setupChecklist.findIndex(([,kinds])=>kinds.includes(frame.kind));
      [title,detail]=setupStatus(game,frame);
    }else{
      current=phase==='actions'?0:phase==='infection'?2:1;
      const drawn=g.cardsDrawn??(current===2||phase.startsWith('epidemic-')?2:0);
      rows=[
        {label:'Take actions',progress:`${g.actionsTaken??4-g.actionsLeft}/4`,history:g.turnActions},
        {label:'Draw cards',progress:`${drawn}/2`},
        {label:g.quietNight?'Skip infections':'Infect cities',progress:g.quietNight?'':`${current===2?g.infectionRate-g.infectionsRemaining:0}/${g.infectionRate}`}
      ];
      title=guidance;
      detail=g.log[0];
    }
    return `<aside class="pandemic-checklist" aria-label="${frame?'Setup checklist':'Turn checklist'}">
      <header><span>${frame?'Setup phase':'Play phase'}</span>${frame?'':`<strong>${g.actorId===ctx.state.selfId?'Your turn':`${esc(actor.name)}&#8217;s turn`}</strong>`}</header>
      <ol>${rows.map(({label,progress,history},i)=>{
        const complete=i<current||(g.finished&&i===1&&g.cardsDrawn===2);
        const active=i===current&&!g.finished;
        return `<li data-state="${complete?'complete':active?'current':'pending'}" ${active?'aria-current="step"':''}><span>${esc(label)}</span>${progress?`<b>${progress}</b>`:''}
          ${history?.length?`<ul class="pandemic-action-history" aria-label="Actions taken">${history.map(action=>`<li>${esc(action)}</li>`).join('')}</ul>`:''}</li>`;
      }).join('')}</ol>
      <div class="pandemic-checklist-detail" role="status" title="${esc([title,detail].filter(Boolean).join(' '))}"><strong>${esc(title||'')}</strong><small>${esc(detail||'')}</small></div>
    </aside>`;
  }
  function fitChecklist(page){
    const panel=page.querySelector('.pandemic-checklist');
    const gap=ctx.rect(page.querySelector('[data-checklist-anchor]'));
    if(!panel||!gap)return;
    const area=ctx.rect(page);
    const compact=gap.h<=115;
    // On short boards, use the empty margin to the left without moving closer to the cities.
    const right=gap.x-area.x+gap.w;
    const width=compact?Math.min(Math.max(228,gap.w),right-4):gap.w;
    const height=compact?Math.max(width<190?65:54,gap.h):gap.h;
    const top=`${gap.y-area.y+gap.h-height}px`;
    Object.assign(panel.style,{left:`${right-width}px`,top,width:`${width}px`,height:`${height}px`});
    page.style.setProperty('--pandemic-checklist-top',top);
    if(page.classList.contains('pandemic-board'))page.style.setProperty('--checklist-edge',`${right}px`);
  }
  function setupMarkup(game,frame){
    if(!frame||!['epidemics','split','shuffle','stack'].includes(frame.kind))return '';
    return `<aside class="pandemic-setup-deck" data-setup-step="${frame.kind}">
        <div class="pandemic-setup-epidemics">${game.setup.pileSizes.map((_,i)=>`<div data-setup-epidemic="${i}" class="${frame.kind==='stack'||(frame.kind==='shuffle'&&i<frame.pile)?'used':''}">${epidemicCard()}</div>`).join('')}</div>
        <div class="pandemic-setup-stacks"><div class="pandemic-setup-blue ${['epidemics','split'].includes(frame.kind)?'':'used'}" data-setup-blue aria-label="Remaining player cards"><span class="pandemic-card-back player"></span><strong>${game.setup.pileSizes.reduce((sum,n)=>sum+n,0)}</strong></div>
        <div class="pandemic-setup-piles">${game.setup.pileSizes.map((count,i)=>`<div data-setup-pile="${i}" class="${frame.kind==='stack'&&i<frame.pile?'used':''}">
          <span class="pandemic-card-back player"></span><small>${frame.kind==='shuffle'&&i<frame.pile||frame.kind==='stack'?count+1:count} cards</small></div>`).join('')}</div></div>
      </aside>`;
  }
  function animateSetup(page,frame,game,pieces){
    const {scale}=frame,area=boardRect(page),duration=ms=>ms*scale;
    if(frame.kind==='epidemics'){
      const row=page.querySelector('.pandemic-setup-epidemics');
      const stacks=page.querySelector('.pandemic-setup-stacks');
      const gap=parseFloat(getComputedStyle(stacks.parentElement).rowGap);
      const offset=(stacks.offsetHeight+gap)/2;
      const pose=matchMedia('(prefers-reduced-motion: reduce)').matches?'none':`translateY(${offset}px)`;
      const timing={duration:duration(frame.duration),delay:-duration(frame.elapsed),fill:'both'};
      row.animate([
        {opacity:0,transform:pose},{opacity:1,transform:pose,offset:.24},
        {opacity:1,transform:pose,offset:.42,easing:'ease-in-out'},
        {opacity:1,transform:'none',offset:.72},{opacity:1,transform:'none'}
      ],timing);
      stacks.animate([{opacity:0},{opacity:0,offset:.72},{opacity:1,offset:.94},{opacity:1}],timing);
      return;
    }
    const markerId={ 'outbreak-marker':'outbreak', 'infection-marker':'infection-rate' }[frame.kind];
    if(markerId){
      page.querySelector(`[data-piece="${markerId}"]`)?.animate([
        {transform:'scale(0)',opacity:0},
        {transform:'scale(1.35)',opacity:1,offset:.52},
        {transform:'scale(.87)',offset:.78},
        {transform:'scale(1)',opacity:1}
      ],{duration:duration(780),delay:-duration(frame.elapsed),easing:'ease-in-out'});
      return;
    }
    const point=selector=>relativeRect(page.querySelector(selector),area);
    function fly(html,start,end,ms,delay=0,discard,onLand){
      if(!start||!end)return;
      if(delay+ms<=frame.elapsed){onLand?.();return;}
      const el=document.createElement('div');
      el.className='p-flight pandemic-setup-flight';
      el.setAttribute('aria-hidden','true');
      el.innerHTML=html;
      const width=discard?Math.max(start.w,Math.min(200,area.h*.45)):Math.max(start.w,end.w),height=width*(discard?5/7:7/5);
      Object.assign(el.style,{width:`${width}px`,height:`${height}px`});
      page.append(el);
      const pose=r=>cardFlightPose(r,width,height);
      const timing={duration:duration(ms),delay:duration(delay-frame.elapsed),easing:'ease-in-out',fill:'forwards'};
      const animation=discard?revealFlight(el,start,end,screenCenter(page,area),width,height,timing,true)
        :el.animate([{transform:pose(start),visibility:'visible'},{transform:pose(end),visibility:'visible'}],timing);
      if(discard){
        el.dataset.motion='infection';
        el.dataset.discard='infection';
        el.dataset.cardId=discard;
        el.previousDiscard=game.infectionDiscard.slice(0,-1);
        syncDiscards(page);
      }
      const finish=()=>{
        const current=el.parentElement;
        el.remove();
        if(discard&&current?.isConnected)syncDiscards(current);
        if(current?.isConnected)onLand?.();
      };
      animation.onfinish=()=>{
        if(discard&&el.isConnected)ctx?.sound('discard');
        finish();
      };
      animation.oncancel=finish;
    }
    const back='<span class="pandemic-card-back player"></span>';
    function setDrawCount(count){
      const pile=ctx.app.querySelector('[data-pile="player"]');
      if(!pile||lastSetupStep!==frame.index)return;
      pile.querySelector('.pile-count').textContent=count;
      pile.setAttribute('aria-label',`Player deck, ${count} cards`);
    }
    if(frame.kind==='deal'){
      const deal=[];
      for(let i=0;i<game.players[0].count;i++)for(const p of game.players)deal.push({player:p,index:i});
      animateArrivals(page,deal,'deal',frame.interval*scale,frame.interval*scale,order=>setDrawCount(game.playerDeckCount-order-1),frame.elapsed*scale);
    }
    if(frame.kind==='infection-reveal'){
      fly(infectionCard(C(frame.city)),point('[data-pile="infection"]'),point('[data-pile="infection-discard"]'),cardMotionDuration(580),0,frame.city);
    }
    if(frame.kind==='pawns'||frame.kind==='station'||frame.kind==='infection-cubes'){
      const prior=setupBoard(game,{...game.setup.steps[frame.index-1],index:frame.index-1});
      animatePieces(page,prior,game,pieces||piecePositions(page),{scale,elapsed:frame.elapsed});
    }
    if(frame.kind==='split'){
      const stock=point('[data-setup-blue]');
      const stockSize=game.setup.pileSizes.reduce((sum,n)=>sum+n,0);
      let dealt=0;
      game.setup.pileSizes.forEach((count,i)=>{
        const pile=page.querySelector(`[data-setup-pile="${i}"]`);
        const end=relativeRect(pile.querySelector('.pandemic-card-back'),area);
        pile.querySelector('small').textContent='0 cards';
        const flightTime=frame.interval*3;
        pile.animate([{visibility:'hidden'},{visibility:'hidden'}],{duration:duration(dealt*frame.interval+flightTime),delay:-duration(frame.elapsed)});
        for(let card=0;card<count;card++){
          const index=dealt++;
          fly(back,stock,end,flightTime,index*frame.interval,null,()=>{
            if(lastSetupStep!==frame.index)return;
            const label=ctx.app.querySelector(`[data-setup-pile="${i}"] small`);
            const remaining=ctx.app.querySelector('[data-setup-blue] strong');
            if(label)label.textContent=`${card+1} cards`;
            if(remaining)remaining.textContent=stockSize-index-1;
          });
        }
      });
    }
    if(frame.kind==='shuffle'){
      const epidemic=page.querySelector(`[data-setup-epidemic="${frame.pile}"]`);
      const pile=page.querySelector(`[data-setup-pile="${frame.pile}"] .pandemic-card-back`);
      const start=relativeRect(epidemic,area),end=relativeRect(pile,area);
      epidemic.classList.add('used');
      fly(epidemicCard(),start,end,570);
      pile.animate([{transform:'none'},{transform:'translateX(-7px) rotate(-9deg)'},{transform:'translateX(7px) rotate(9deg)'},{transform:'none'}],
        {duration:duration(570),delay:duration(570-frame.elapsed)});
    }
    if(frame.kind==='stack'){
      const pile=page.querySelector(`[data-setup-pile="${frame.pile}"]`);
      const start=relativeRect(pile.querySelector('.pandemic-card-back'),area);
      pile.classList.add('used');
      fly(back,start,point('[data-pile="player"]'),570,0,null,()=>setDrawCount(game.playerDeckCount+game.setup.pileSizes[frame.pile]+1));
    }
  }
  function showTableZoom(source,contents,label,isHand,keyboard){
    if(tableZoom?.source===source){closeTableZoom(keyboard);return;}
    if(tableZoom&&!tableZoom.closing){
      tableZoom.source.removeAttribute('data-zoom-source');
      tableZoom.source.setAttribute('aria-pressed','false');
      tableZoom.layer.remove();
    }
    const page=ctx.app.querySelector('.pandemic-page');
    const host=page.closest('.pandemic-phone-board')||page;
    const layer=document.createElement('div');
    layer.className='pandemic-table-zoom';
    layer.innerHTML=`<aside class="pandemic-table-zoom-panel ${isHand?'pandemic-expanded-hand':'pandemic-table-card'}" aria-label="${esc(label)}" tabindex="0">${contents}</aside>`;
    host.append(layer);
    const panel=layer.firstElementChild,from=ctx.rect(source),to=ctx.rect(panel);
    const pose=`translate(${from.x+(from.w-to.w)/2-to.x}px,${from.y+(from.h-to.h)/2-to.y}px) scale(${from.w/to.w},${from.h/to.h})`;
    const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?1:290;
    const animation=panel.animate([{transform:pose},{transform:'none'}],{duration,easing:'ease-in-out',fill:'both'});
    source.dataset.zoomSource='';
    source.setAttribute('aria-pressed','true');
    tableZoom={source,layer,animation,pose,closing:false};
    if(keyboard)panel.focus({preventScroll:true});
  }
  function closeTableZoom(focus=false){
    if(!tableZoom||tableZoom.closing)return;
    const zoom=tableZoom;
    zoom.closing=true;
    zoom.layer.inert=true;
    const panel=zoom.layer.firstElementChild;
    const start=getComputedStyle(panel).transform;
    const box=ctx.rect(zoom.layer);
    Object.assign(zoom.layer.style,{inset:'auto',top:`${box.y}px`,left:`${box.x}px`,width:`${box.w}px`,height:`${box.h}px`});
    ctx.app.parentElement.append(zoom.layer);
    zoom.animation.cancel();
    zoom.animation=panel.animate([{transform:start},{transform:zoom.pose}],{
      duration:matchMedia('(prefers-reduced-motion: reduce)').matches?1:290,easing:'ease-in-out',fill:'forwards'
    });
    zoom.animation.id='table-zoom-return';
    zoom.animation.onfinish=()=>{
      zoom.source.removeAttribute('data-zoom-source');
      zoom.source.setAttribute('aria-pressed','false');
      zoom.layer.remove();
      if(tableZoom===zoom)tableZoom=null;
      if(focus)zoom.source.focus({preventScroll:true});
    };
  }
  function handZoomAttrs(seat,enabled){
    return enabled?`data-p-action="view-hand" data-id="${esc(seat.id)}" role="button" tabindex="0" aria-label="View ${esc(seat.name)}&#8217;s hand" aria-pressed="false"`:'';
  }
  function deckPiles(g){
    return ['infection','player'].map(kind=>{
      const name=kind==='infection'?'Infection':'Player';
      const count=g[`${kind}DeckCount`];
      return `<div class="pandemic-pile-pair" data-pile-pair="${kind}" role="group" aria-label="${name} piles">
        <div class="pandemic-deck-count" role="img" data-pile="${kind}" aria-label="${name} deck, ${count} cards">
          <span class="pandemic-card-back ${kind}" aria-hidden="true"><i></i></span><span class="pile-count">${count}</span>
        </div>
        ${discardTop(kind,g[`${kind}Discard`])}
      </div>`;
    }).join('');
  }
  function fitDeckPiles(page,mobilePlayerBoard){
    const area=boardRect(page);
    const metrics=relativeRect(page.querySelector('.pandemic-metrics'),area);
    const hand=mobilePlayerBoard?relativeRect(page.querySelector('.pandemic-hand-area'),area):null;
    const playerPair=page.querySelector('[data-pile-pair="player"]');
    let shortEdge=Infinity;
    let playerCenter;
    for(const pair of page.querySelectorAll('[data-pile-pair]')){
      const anchor=relativeRect(page.querySelector(`[data-pile-anchor="${pair.dataset.pilePair}"]`),area);
      if(!anchor)continue;
      const landscape=pair.dataset.pilePair==='infection';
      const bottom=hand&&!landscape?Math.min(anchor.y+anchor.h/2,hand.y-hand.h/2-4):anchor.y+anchor.h/2;
      let top=anchor.y-anchor.h/2;
      if(landscape&&metrics&&top<metrics.y+metrics.h/2){
        top=Math.max(top,Math.min(bottom-12,metrics.y+metrics.h/2+4));
      }
      shortEdge=Math.min(shortEdge,(bottom-top-4)/(landscape?1:1.4),(anchor.w-14)/(landscape?2.8:2));
      const center=(top+bottom)/2;
      if(!landscape)playerCenter=center;
      Object.assign(pair.style,{left:`${anchor.x}px`,top:`${center}px`});
    }
    if(Number.isFinite(shortEdge)){
      const width=Math.max(1,shortEdge);
      page.style.setProperty('--deck-w',`${width}px`);
      if(hand&&playerCenter!==undefined){
        const overlap=Math.min(18,width*.32);
        const center=Math.max(playerCenter,hand.y-hand.h/2+overlap-width*.7);
        playerPair.style.top=`${center}px`;
      }
    }
  }
  function opponentMarkup(g,seat,showTurn){
    const gp=g.players.find(p=>p.id===seat.id),role=R(gp.role);
    const hand=g.options.openHands?gp.hand:null;
    return `<div class="pandemic-opponent ${showTurn&&g.actorId===seat.id&&!g.finished?'active':''}" data-player-id="${seat.id}">
      <div class="pandemic-player-info" data-piece="pawn-seat-${seat.id}">
        <strong>${esc(seat.name)}</strong>${ctx.avatar(seat,ctx.state.players.indexOf(seat))}
        <span class="pandemic-role-tag" style="--pawn:${role.color}">${role.name}</span><small>${C(gp.city).name}</small>
      </div>
      <div class="pandemic-opponent-hand" style="--mini-gaps:${Math.max(1,gp.count-1)}" ${handZoomAttrs(seat,!!hand)} ${hand?'':`aria-label="${gp.count} cards"`}>
        <span class="pandemic-opponent-count" aria-hidden="true">${gp.count}</span>${hand?hand.map(card=>cardMarkup(card,{thumbnail:true,button:false})).join(''):Array.from({length:gp.count},()=>'<span class="pandemic-opponent-card"></span>').join('')}
      </div>
    </div>`;
  }
  function sideRails(g,others,showTurn){
    const seat=index=>others[index]?opponentMarkup(g,others[index],showTurn):'<div class="pandemic-empty-seat" aria-hidden="true"></div>';
    return `<div class="pandemic-opponents ${g.options.openHands?'open-hands':''}">
      <div class="pandemic-side-rail left">${seat(0)}${seat(3)}</div>
      <div class="pandemic-side-rail right">${seat(1)}${seat(2)}</div>
    </div>`;
  }
  function handRoster(g,others){
    return `<div class="pandemic-hand-roster ${g.options.openHands?'open-hands':''}" role="group" aria-label="${g.options.openHands?'Shared hands':'Other players’ hands'}">${others.map(seat=>{
      const gp=g.players.find(p=>p.id===seat.id);
      return `<div class="pandemic-hand-seat ${!ctx.state.opening&&g.actorId===seat.id?'active':''}" data-player-id="${seat.id}">
        <span class="pandemic-hand-identity">${ctx.avatar(seat,ctx.state.players.indexOf(seat))}<strong>${esc(seat.name)}</strong></span>
        <span class="pandemic-opponent-hand" ${handZoomAttrs(seat,!!gp.hand)} ${gp.hand?'':`aria-label="${gp.count} cards"`}><span class="pandemic-opponent-count">${gp.count}</span>${gp.hand?gp.hand.map(card=>cardMarkup(card,{thumbnail:true,button:false})).join(''):Array.from({length:Math.min(gp.count,7)},()=>'<i class="pandemic-card-back player" aria-hidden="true"></i>').join('')}</span>
      </div>`;
    }).join('')}</div>`;
  }
  function playerHandArea(g,self,role,ownTurn){
    return `<footer class="pandemic-hand-area ${ownTurn?'active':''}">
      <div class="pandemic-hand" aria-label="Your Pandemic cards">${g.hand.map((card,index)=>cardMarkup(card,{index})).join('')}${self.storedEvent?cardMarkup(self.storedEvent,{index:g.hand.length,stored:true}):''}</div><button class="pandemic-own-role" data-piece="own-role" data-p-action="role" aria-pressed="${rolePreview}" aria-label="View ${esc(role.name)} character card">${roleCard(role)}</button></footer>`;
  }
  function render(context){
    const before=renderedGame;
    const {showBoard}=context,viewChanged=ctx?.showBoard!==showBoard;
    ctx=context;if(!data){ctx.app.innerHTML='<div class="loading">Preparing the world map…</div>';load().then(()=>{if(ctx)render(ctx);}).catch(error=>ctx?.toast(error.message));return;}
    const game=ctx.state.game,frame=setupFrame(game),intro=ctx.state.opening?.phase==='waiting';
    const g=frame||intro?setupBoard(game,frame||undefined):game;
    const self=g.players.find(p=>p.id===ctx.state.selfId),role=self&&R(self.role),newGame=gameId!==g.id;
    const mobilePlayerBoard=showBoard&&!!self&&document.body.classList.contains('phone-device');
    const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const setupTimingChanged=!!frame&&(before?.setup?.scale!==game.setup.scale||before?.setup?.paused!==game.setup.paused);
    const setupChanged=frame&&(newGame||viewChanged||lastSetupStep!==frame.index||setupTimingChanged||game.setup.paused);
    const moving=showBoard&&!viewChanged&&!newGame&&before&&!before.setup&&!frame&&before.activity!==g.activity&&!reduceMotion;
    const from=moving?cardPositions(before):null;
    const staged=g.stagedCard, newStage=staged&&staged.id!==before?.stagedCard?.id;
    const oldPage=ctx.app.querySelector('.pandemic-page');
    const stageSource=newStage&&oldPage?relativeRect(
      arrivalCard(oldPage,staged.playerId,0,staged.card.id)||arrivalHand(oldPage,staged.playerId)||oldPage.querySelector('.pandemic-player-info'),
      boardRect(oldPage)
    ):null;
    const handChanging=self&&!viewChanged&&!newGame&&before&&!frame&&before.activity!==g.activity&&!reduceMotion;
    const previousPage=ctx.app.querySelector('.pandemic-page');
    const oldHand=handChanging?ownHandPositions(previousPage):null;
    const piecesBefore=(moving||setupChanged)&&!viewChanged&&!newGame&&before&&!reduceMotion?piecePositions(ctx.app.querySelector('.pandemic-page')):null;
    if(newGame){gameId=g.id;forecastKey='';rolePreview=false;inspectedCard=null;actionPanel=null;roleEntry=null;}
    if(viewChanged){rolePreview=false;inspectedCard=null;}
    const card=inspectedCard&&inspectionCard(g,inspectedCard);
    if(!card)inspectedCard=null;
    if(!tableZoom?.closing)tableZoom=null;
    if(before?.id===g.id&&before.activity!==g.activity&&actionPanel!=='menu')actionPanel=null;
    const others=ctx.state.players.filter(seat=>seat.id!==self?.id);
    const canStep=!['draw','infection'].includes(g.phase)&&g.legal.some(a=>a.type==='continue'),showTurn=!intro&&(!frame||(frame.kind==='first-player'&&frame.elapsed>=frame.duration*starterReveal)),ownTurn=!!self&&showTurn&&g.actorId===self.id&&!g.finished;
    const needsAction=ownTurn&&!frame&&!ctx.state.paused&&g.phase==='actions'&&g.actionsLeft>0&&!g.pendingConsent&&!g.forecast&&!rolePreview&&!inspectedCard;
    const flights=[...ctx.app.querySelectorAll('.p-flight,.pandemic-piece-flight')];
    const metricChanges=moving?changedMetrics(before,g):[];
    const focusedMetrics=!newGame&&!viewChanged&&showBoard&&!setupChanged&&!reduceMotion&&!metricChanges.length
      ? [...ctx.app.querySelectorAll('.pandemic-metric-focus')] : [];
    const turnControl=!g.finished&&!g.pendingConsent&&!g.forecast&&canStep?`<button data-p-action="continue">${nextLabel()}</button>`:'';
    const driveMoves=self&&ownTurn?g.legal.filter(move=>move.type==='drive'&&move.pawnId===self.id):[];
    const charterMoves=showBoard&&self&&staged?.playerId===self.id?charterDestinations(g,staged.card.id):[];
    if(newGame||viewChanged||before?.activity!==g.activity||!driveMoves.some(move=>move.city===driveCity))driveCity=null;
    const stagedMoves=staged?.playerId===self?.id&&staged?.card.kind==='city'?cardMoves(g,staged.card.id):[];
    const directFlights=stagedMoves.filter(move=>move.type==='direct-flight');
    const shareMoves=stagedMoves.filter(move=>move.type.startsWith('share-'));
    const cardControls=directFlights.length||shareMoves.length;
    const directFlight=showBoard?directFlights.find(move=>move.pawnId===self?.id):null;
    const otherCardMoves=stagedMoves.some(move=>move.type!=='direct-flight'&&!move.type.startsWith('share-')
      &&(!charterMoves.length||move.type!=='charter-flight'||move.pawnId!==self.id));
    const driveControl=driveCity?`<button data-p-action="confirm-drive" aria-label="Drive to ${esc(C(driveCity).name)}">Drive</button>`:'';
    const destinationControl=directFlight?`<span>Fly to ${esc(C(directFlight.city).name)}</span><button data-p-action="close-panel">Cancel</button>`:charterMoves.length?'<span>Choose a city</span><button data-p-action="close-panel">Cancel</button>':'';
    const status=turnControl||driveControl||destinationControl?`<div class="pandemic-turn">${turnControl||destinationControl||driveControl}</div>`:'';
    const play=inspectedCard?.source==='own'&&cardMoves(g,card.id).length;
    const actions=`<aside class="pandemic-actions ${frame?'pandemic-setup-actions':''}">${mobilePlayerBoard?'<button data-p-action="reset-view" aria-label="Reset board view" hidden>↺</button>':''}<button data-p-action="actions" data-action-ready="${needsAction}" class="${needsAction&&!actionPanel?'pandemic-action-ready':''}" aria-label="Game actions" aria-describedby="pandemic-actions-left" aria-controls="pandemic-actions-panel" aria-expanded="${actionPanel==='menu'}">Actions<small id="pandemic-actions-left">${actionsLeft(g)} left</small></button><button data-p-action="decks">Deck</button>${ctx.reactionPicker()}${cardControls?`<button data-p-action="card-direct" ${directFlights.length?'':'disabled'}>Direct flight</button><button data-p-action="card-share" ${shareMoves.length?'':'disabled'}>Share knowledge</button>${otherCardMoves?'<button data-p-action="card-other">Other card actions</button>':''}`:''}${play?`<button class="pandemic-action-ready" data-p-action="play-card" data-card-id="${card.id}">Play</button>`:''}</aside>`;
    const speed=game.setup?.speed,paused=game.setup?.paused;
    const setupControl=speed?`<aside class="pandemic-setup-controls"><button class="pandemic-setup-speed" data-p-action="setup-speed" aria-label="Setup speed ×${speed}. Change speed for everyone"><span aria-hidden="true">${'▸'.repeat(speed)}</span> ×${speed}</button><button data-p-action="setup-pause" aria-label="${paused?'Resume':'Pause'} setup" title="${paused?'Resume':'Pause'} setup"><span aria-hidden="true">${paused?'&#9654;':'&#10074;&#10074;'}</span></button></aside>`:'';
    renderedGame=g;lastSetupStep=frame?.index;
    const hand=self?playerHandArea(g,self,role,ownTurn):'';
    if(newGame||viewChanged)camera={x:0,y:0,zoom:1};
    const openMenu=actionPanel==='menu'&&ctx.app.querySelector('#pandemic-actions-panel');
    if(openMenu)openMenu.previousElementSibling?.remove();
    else ctx.app.replaceChildren();
    ctx.app.insertAdjacentHTML('afterbegin',`<section class="pandemic-page ${self?(showBoard?'pandemic-board':'pandemic-hand-mode'):'pandemic-spectating'} ${g.finished?'pandemic-finished':''} ${frame?'pandemic-setting-up':''}" ${charterMoves.length?'data-charter-map':''}>
      ${showBoard?`
        ${sideRails(g,others,showTurn)}${metricsMarkup(g)}${deckPiles(g)}
        <div class="pandemic-map-frame">${mapMarkup(g,mobilePlayerBoard,ownTurn?self.city:null,driveMoves,charterMoves,directFlight)}${status}</div>${setupMarkup(game,frame)}${checklistMarkup(game,g,frame)}
        ${hand}`:`${status}<div class="pandemic-player-content">${handRoster(g,others)}${hand}</div>`}
      ${!frame&&g.phase==='epidemic-intensify'?`<aside class="pandemic-epidemic-display" ${inspectAttrs('epidemic','epidemic','Epidemic')}>${epidemicCard()}</aside>`:''}
      ${inspectedCard?inspectedPreview(card):self&&rolePreview?`<aside class="pandemic-card-preview pandemic-role-preview" aria-label="Selected character card">${roleCard(role)}</aside>`:''}
      ${staged?`<aside class="pandemic-staged-card" aria-label="Playing ${esc(staged.card.name)}">${cardMarkup(staged.card,{button:false})}</aside>`:''}
      ${frame?.kind==='first-player'?starterMarkup(game):''}
      ${self?`
        ${mobilePlayerBoard?'':actions}
        ${pendingMarkup(g)}${forecastMarkup(g)}
        ${actionPanel&&actionPanel!=='menu'?`<aside class="pandemic-inline-panel" aria-label="Game action options"><button class="pandemic-panel-close" data-p-action="close-panel" aria-label="Close action options">&#215;</button>${actionPanel}</aside>`:''}`:''}
      ${g.finished?ctx.resultWindow(ctx.resultPeople(g.players.map(p=>p.id),g.won?'Humanity wins!':'The outbreak wins'),self?undefined:''):''}
      ${self&&!ctx.state.supportsSetup?setupServerNotice():''}
      ${mobilePlayerBoard?'':setupControl}
    </section>`);
    const page=ctx.app.querySelector('.pandemic-page');
    if(tableZoom?.closing){
      const {pile,id}=tableZoom.source.dataset;
      const source=pile?page.querySelector(`[data-pile="${CSS.escape(pile)}"]`)
        :page.querySelector(`[data-p-action="view-hand"][data-id="${CSS.escape(id||'')}"]`);
      if(source){
        tableZoom.source=source;
        source.dataset.zoomSource='';
        source.setAttribute('aria-pressed','true');
      }
    }
    bindPreviewDrag(page);
    let paintCamera;
    if(mobilePlayerBoard){
      const shell=document.createElement('div');
      shell.className='pandemic-phone-board';
      page.before(shell);
      shell.append(page);
      shell.insertAdjacentHTML('beforeend',actions);
      shell.insertAdjacentHTML('beforeend',setupControl);
      paintCamera=bindBoardCamera(shell,page);
    }
    if(!newGame&&!viewChanged&&!setupTimingChanged&&(!frame||!setupChanged)){
      page.append(...flights.filter(flight=>frame||!flight.classList.contains('pandemic-setup-flight')));
    }
    if(self&&actionPanel==='menu')syncActionMenu();
    page.append(...focusedMetrics);
    syncMetricFocus(page);
    if(showBoard)syncDiscards(page);
    const fitBoard=()=>{
      paintCamera?.();
      if(showBoard&&!mobilePlayerBoard)fitChecklist(page);
      if(self)fitPlayerHand(page,showBoard);
      if(showBoard)fitDeckPiles(page,mobilePlayerBoard);
    };
    fitBoard();
    if(frame?.kind==='first-player')animateStarter(page,game,frame,reduceMotion);
    if(staged){
      arrivalCard(page,staged.playerId,0,staged.card.id)?.classList.add('pandemic-card-staged');
      if(newStage){
        ctx.sound('play');
        if(!reduceMotion){
          const node=page.querySelector('.pandemic-staged-card'),area=boardRect(page),end=relativeRect(node,area);
          const origin=stageSource||{...end,y:area.h+end.h/2,w:end.w/2,h:end.h/2};
          node.animate([
            {transform:`translate(${origin.x-end.x}px,${origin.y-end.y}px) scale(${origin.w/end.w},${origin.h/end.h})`},
            {transform:'none'}
          ],{duration:420,easing:'ease-out'});
        }
      }
    }
    const ownRole=page.querySelector('.pandemic-own-role');
    if(ownRole&&!intro&&roleEntry===null){
      roleEntry=performance.now();
      if(frame?.kind==='prepare')ctx.sound('page');
      else roleEntry=-Infinity;
    }
    const entryElapsed=frame?.kind==='prepare'?frame.elapsed*frame.scale:performance.now()-roleEntry;
    if(ownRole&&!reduceMotion&&roleEntry!==null&&entryElapsed<440){
      const area=boardRect(page),position=relativeRect(ownRole,area);
      if(position)ownRole.animate([{translate:`0 ${area.h-position.y+position.h/2+4}px`},{translate:'0 0'}],{
        duration:440,delay:-entryElapsed,easing:'cubic-bezier(.2,.75,.3,1)'
      });
    }
    if(oldHand){
      for(const [id,{node,x,y}] of ownHandPositions(page)){
        const old=oldHand.get(id);
        if(old&&(Math.abs(old.x-x)>1||Math.abs(old.y-y)>1)){
          node.animate([{translate:`${old.x-x}px ${old.y-y}px`},{translate:'0 0'}],{
            duration:cardMotionDuration(180),easing:'ease-out'
          }).id='card-reflow';
        }
      }
      if(!showBoard){
        const arrivals=self.hand.flatMap((card,index)=>oldHand.has(card.id)?[]:[{player:self,index}]);
        animateArrivals(page,arrivals,'draw',240,440);
      }
    }
    if(self&&!frame)ctx.bindHandBrowsing({
      handSelector:'.pandemic-hand',cardSelector:'.pandemic-card',touchTap:true,canFlick:()=>false
    });
    resizeObserver?.disconnect();
    resizeObserver=new ResizeObserver(fitBoard);
    resizeObserver.observe(page);
    if(showBoard)resizeObserver.observe(page.querySelector('.pandemic-map'));
    syncArrivals(page);
    if(frame){
      for(const child of page.children){
        if(!child.matches('.pandemic-checklist,.pandemic-setup-deck,.pandemic-setup-controls,.pandemic-actions'))child.inert=true;
      }
      if(showBoard&&!reduceMotion&&(setupChanged||frame.kind==='epidemics'))animateSetup(page,frame,g,piecesBefore);
      if(!showBoard&&setupChanged&&!reduceMotion&&frame.kind==='deal'){
        const interval=frame.interval*frame.scale;
        animateArrivals(page,self.hand.map((_,index)=>({player:self,index})),'deal',interval*g.players.length,interval,null,frame.elapsed*frame.scale-g.players.indexOf(self)*interval);
      }
      if(paused){
        for(const animation of page.getAnimations({subtree:true})){
          animation.pause();
          animation.currentTime=0;
        }
      }
    }else if(moving){
      const cardsEnd=animateChanges(before,g,from);
      animatePieces(page,before,g,piecesBefore,{startAt:cardsEnd,changes:metricChanges});
      waitForBoardMotion(page);
    }
    if(before&&!newGame&&!viewChanged&&(!showBoard||reduceMotion)){
      const setupReveal=frame?.kind==='infection-reveal'&&before.infectionDiscard.length!==g.infectionDiscard.length;
      const turnDiscard=!frame&&!before.setup&&['infectionDiscard','playerDiscard'].some(pile=>
        g[pile].some(card=>!before[pile].some(old=>old.id===card.id)));
      if(setupReveal||turnDiscard)ctx.sound('discard');
    }
  }
  function arrivalHand(page,id){
    return page.querySelector(id===ctx.state.selfId?'.pandemic-hand':`[data-player-id="${id}"] .pandemic-opponent-hand`);
  }
  function arrivalCard(page,id,index,cardId){
    const hand=arrivalHand(page,id);
    return cardId?hand?.querySelector(`[data-card-id="${cardId}"]`):hand?.querySelectorAll('.pandemic-opponent-card')[index];
  }
  function syncArrivals(page){
    page.querySelectorAll('.p-arriving').forEach(card=>card.classList.remove('p-arriving'));
    for(const flight of page.querySelectorAll('.p-flight[data-recipient]')){
      const {recipient,slot,cardId}=flight.dataset;
      arrivalCard(page,recipient,slot,cardId)?.classList.add('p-arriving');
    }
    syncPieceArrivals(page);
    for(const hand of page.querySelectorAll('.pandemic-opponent-hand')){
      const count=hand.querySelectorAll('.pandemic-opponent-card:not(.p-arriving)').length;
      hand.style.setProperty('--mini-gaps',Math.max(1,count-1));
      hand.querySelector('.pandemic-opponent-count').textContent=count;
      if(!hand.hasAttribute('data-p-action'))hand.setAttribute('aria-label',`${count} cards`);
    }
  }
  function arrivalPieces(page,target){
    return page.querySelectorAll(`[data-piece="${target}"],.pandemic-focus-after [data-focus-piece="${target}"]`);
  }
  function syncPieceArrivals(page){
    page.querySelectorAll('.p-piece-arriving').forEach(piece=>piece.classList.remove('p-piece-arriving'));
    for(const flight of page.querySelectorAll('.pandemic-piece-flight[data-target]')){
      arrivalPieces(page,flight.dataset.target).forEach(piece=>piece.classList.add('p-piece-arriving'));
    }
    syncCityCubeCounts(page);
  }
  function syncCityCubeCounts(page){
    for(const label of page.querySelectorAll('.city-cube-count')){
      const count=label.parentElement.querySelectorAll('.city-cubes rect:not(.p-piece-arriving)').length;
      const text=count?String(count):'';
      if(label.textContent!==text)label.textContent=text;
    }
  }
  function relativeRect(element,area){
    const r=ctx.rect(element);
    const zoom=area.zoom||1;
    return r?{x:(r.x-area.x+r.w/2)/zoom,y:(r.y-area.y+r.h/2)/zoom,w:r.w/zoom,h:r.h/zoom}:null;
  }
  function ownHandPositions(page){
    const area=boardRect(page);
    return new Map([...page.querySelectorAll('.pandemic-hand [data-card-id]')].map(node=>[
      node.dataset.cardId,{node,...relativeRect(node,area)}
    ]));
  }
  function animateArrivals(page,arrivals,kind,interval=300,duration=interval,onLand,elapsed=0){
    if(!arrivals.length)return;
    const area=boardRect(page),pileStart=relativeRect(page.querySelector('[data-pile="player"]'),area);
    const targets=arrivals.map(({player,index},order)=>{
      const card=player.hand?.[index];
      return {player,index,card,order,target:arrivalCard(page,player.id,index,card?.id)};
    }).filter(({order})=>order*interval+duration>elapsed);
    for(const {target} of targets)target?.classList.add('p-arriving');
    // Measure each landing with only the cards dealt up to that point in the hand.
    targets.forEach(({player,index,card,target,order})=>{
      if(!target)return;
      target.classList.remove('p-arriving');
      const end=relativeRect(target,area);
      if(!end)return;
      const start=pileStart||{...end,y:area.h+end.h/2};
      const face=card;
      const flight=document.createElement('div'),width=Math.max(start.w,end.w);
      flight.className='p-flight';flight.inert=true;
      Object.assign(flight.dataset,{motion:kind==='draw'&&!face?'private':kind,recipient:player.id,slot:index});
      if(card)flight.dataset.cardId=card.id;
      flight.setAttribute('aria-hidden','true');
      flight.innerHTML=face?cardMarkup(face,{button:false}):'<span class="pandemic-card-back player"></span>';
      flight.style.width=width+'px';
      page.append(flight);
      const pose=r=>`translate(${r.x-width/2}px,${r.y-width*.7}px) scale(${r.w/width},${r.h/(width*1.4)})`;
      const animation=flight.animate([{transform:pose(start),visibility:'visible'},{transform:pose(end),visibility:'visible'}],{
        duration,delay:order*interval-elapsed,easing:'ease-in-out',fill:'forwards'
      });
      const land=()=>{
        const currentPage=flight.parentElement;
        if(!currentPage?.isConnected)return;
        flight.remove();
        syncArrivals(currentPage);
        onLand?.(order);
      };
      animation.onfinish=()=>{
        if(flight.isConnected)ctx?.sound('deal');
        land();
      };
      animation.oncancel=land;
    });
    syncArrivals(page);
  }
  // Work only with the receiving client's public view. Hidden hands contribute
  // counts and a destination, never the identity of a privately drawn card.
  function cardPositions(g){
    const area=boardRect(ctx.app.querySelector('.pandemic-page'));
    const center={x:area.w/2,y:area.h/2,w:0,h:0};
    const point=selector=>relativeRect(ctx.app.querySelector(selector),area);
    const piles={},cards=new Map(),hands={};
    for(const key of ['player','infection','player-discard','infection-discard']){
      piles[key]=point(`[data-pile="${key}"]`)||center;
    }
    for(const p of g.players){
      const mine=p.id===ctx.state.selfId;
      hands[p.id]=point(mine?'.pandemic-hand':`[data-player-id="${p.id}"] .pandemic-opponent-hand`)||center;
      for(const card of [...(p.hand||[]),p.storedEvent].filter(Boolean)){
        const loc=relativeRect(arrivalCard(ctx.app,p.id,0,card.id),area);
        cards.set(card.id,{card,zone:p.id,rect:loc||hands[p.id]});
      }
    }
    for(const card of g.playerDiscard){
      cards.set(card.id,{card,zone:'discard',rect:piles['player-discard']});
    }
    for(const card of g.removedPlayerCards){
      cards.set(card.id,{card,zone:'removed',rect:{...center,y:-area.h*.3}});
    }
    if(g.stagedCard){
      const {card,playerId}=g.stagedCard,rect=point('.pandemic-staged-card');
      if(rect)cards.set(card.id,{card,zone:playerId,rect});
    }
    return {area,center,piles,hands,cards};
  }
  function cardFlightPose(rect,width,height){
    return `translate(${rect.x-width/2}px,${rect.y-height/2}px) scale(${rect.w/width},${rect.h/height})`;
  }
  function screenCenter(page,area){
    const mobile=page.parentElement.classList.contains('pandemic-phone-board');
    return {x:(area.w/2-(mobile?camera.x:0))/area.zoom,y:(area.h/2-(mobile?camera.y:0))/area.zoom,zoom:area.zoom};
  }
  function revealFlight(el,start,end,center,width,height,timing,landscape){
    const axis=Math.abs(center.x-start.x)>=Math.abs(center.y-start.y)?'Y':'X';
    const direction=(axis==='Y'?center.x-start.x:start.y-center.y)>=0?1:-1;
    const html=el.innerHTML;
    el.dataset.flip='draw';
    el.innerHTML=`<div class="pandemic-flight-flip"><div class="pandemic-flight-front">${html}</div><div class="pandemic-flight-back"><span class="pandemic-card-back ${landscape?'infection':'player'}"></span></div></div>`;
    const flip=el.firstElementChild;
    flip.style.setProperty('--pandemic-flip-back',`rotate${axis}(180deg)`);
    const flipDuration=timing.duration*.32;
    const turn=flip.animate([{transform:`rotate${axis}(${180*direction}deg)`},{transform:`rotate${axis}(0deg)`}],{
      duration:flipDuration,delay:timing.delay,fill:'both',easing:'ease-in-out'
    });
    if(timing.delay+flipDuration>0)turn.onfinish=()=>{if(el.isConnected)ctx?.sound('deal');};
    const display=cardFlightPose({...center,w:width*1.42/center.zoom,h:height*1.42/center.zoom},width,height);
    return el.animate([
      {transform:cardFlightPose(start,width,height),offset:0},
      {transform:display,offset:.32},{transform:display,offset:.67},
      {transform:cardFlightPose(end,width,height),offset:1}
    ].map(frame=>({...frame,visibility:'visible'})),timing);
  }
  function animateChanges(old,g,from){
    const page=ctx.app.querySelector('.pandemic-page'),to=cardPositions(g);
    const width=Math.min(156,to.area.h*.34);
    const previousActor=old.players.find(p=>p.id===old.actorId),actor=g.players.find(p=>p.id===old.actorId);
    const drawn=old.phase==='draw'?Array.from({length:Math.max(0,actor.count-previousActor.count)},(_,i)=>({
      player:actor,index:previousActor.count+i
    })):[];
    const drawDuration=cardMotionDuration(260);
    animateArrivals(page,drawn,'draw',drawDuration,drawDuration);
    for(const [id,dest] of to.cards){
      const source=from.cards.get(id);
      if(!source||source.zone!==dest.zone||dest.zone===ctx.state.selfId||!g.players.some(p=>p.id===dest.zone))continue;
      const node=arrivalCard(page,dest.zone,0,id),dx=source.rect.x-dest.rect.x,dy=source.rect.y-dest.rect.y;
      if(node&&(Math.abs(dx)>1||Math.abs(dy)>1))node.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'none'}],{duration:cardMotionDuration(240),easing:'ease-out'}).id='card-reflow';
    }
    const drawnIds=new Set(drawn.map(({player,index})=>player.hand?.[index]?.id));
    let nextStart=drawn.length*drawDuration;
    function fly(html,start,end,kind,discard,cardId,landscape=discard==='infection',recipient){
      const el=document.createElement('div');
      el.className='p-flight';el.dataset.motion=kind;el.inert=true;
      el.setAttribute('aria-hidden','true');el.innerHTML=html;
      const height=width*(landscape?5/7:7/5);
      Object.assign(el.style,{width:`${width}px`,height:`${height}px`});
      page.append(el);
      const pose=(r,angle,scale)=>`translate(${r.x-width/2}px,${r.y-height/2}px) rotate(${angle}deg) scale(${scale})`;
      const midpoint={x:to.area.w*.5,y:to.area.h*.43};
      const direct=!!discard;
      const reveal=kind==='infection'||(kind==='remove'&&old.phase==='draw'&&html.includes('pandemic-epidemic-card'));
      const frames=direct?[
        {transform:landscape?cardFlightPose(start,width,height):pose(start,0,Math.min(1,(start.w||40)/width))},
        {transform:cardFlightPose(end,width,height)}
      ]:[
        {transform:pose(start,-8,Math.min(1,(start.w||40)/width)),opacity:.2},
        {transform:pose(midpoint,3,1),opacity:1,offset:.4},
        {transform:pose(midpoint,0,1),opacity:1,offset:.62},
        {transform:pose(end,0,Math.min(1,(end.w||30)/width)),opacity:.15}
      ];
      const duration=reveal?1500:cardMotionDuration(direct?520:440);
      const timing={duration,delay:nextStart,easing:'ease-in-out',fill:'forwards'};
      const animation=reveal?revealFlight(el,start,end,screenCenter(page,to.area),width,height,timing,landscape)
        :el.animate(frames.map(frame=>({...frame,visibility:'visible'})),timing);
      nextStart+=duration;
      if(recipient){
        el.dataset.recipient=recipient;
        el.dataset.cardId=cardId;
        syncArrivals(page);
      }
      if(discard){
        el.dataset.discard=discard;
        el.dataset.cardId=cardId;
        el.previousDiscard=old[`${discard}Discard`];
        syncDiscards(page);
      }
      const finish=()=>{
        const current=el.parentElement;
        el.remove();
        if(discard&&current?.isConnected)syncDiscards(current);
        if(recipient&&current?.isConnected)syncArrivals(current);
      };
      animation.onfinish=()=>{
        if(discard&&el.isConnected)ctx?.sound('discard');
        finish();
      };
      animation.oncancel=finish;
    }
    const hiddenLoss=old.players.find(p=>!p.hand&&player(p.id).count<p.count);
    const hiddenGains=g.players.filter(p=>!p.hand&&old.players.find(q=>q.id===p.id).count<p.count);
    for(const [id,dest] of to.cards){
      const src=from.cards.get(id);
      if(src?.zone===dest.zone||drawnIds.has(id))continue;
      const start=src?.rect||from.hands[hiddenLoss?.id]||from.piles.player;
      const discard=dest.zone==='discard';
      const motion=discard?'play':dest.zone==='removed'?'remove':src||hiddenLoss?'transfer':'draw';
      fly(dest.card.kind==='epidemic'?epidemicCard():cardMarkup(dest.card,{button:false}),start,dest.rect,motion,discard?'player':null,id,false,dest.zone===ctx.state.selfId?dest.zone:null);
    }
    for(const hiddenGain of hiddenGains){
      if(drawn.length&&hiddenGain.id===actor.id)continue;
      const count=hiddenGain.count-old.players.find(p=>p.id===hiddenGain.id).count;
      const shared=[...from.cards.values()].find(src=>!to.cards.has(src.card.id));
      for(let i=0;i<count;i++)fly(shared?cardMarkup(shared.card,{button:false}):'<span class="pandemic-card-back player"></span>',
        shared?.rect||from.hands[hiddenLoss?.id]||from.piles.player,to.hands[hiddenGain.id],shared||hiddenLoss?'transfer':'private');
    }
    for(const card of g.infectionDiscard){
      if(!old.infectionDiscard.some(c=>c.id===card.id)){
        fly(infectionCard(C(card.id)),from.piles.infection,to.piles['infection-discard'],'infection','infection',card.id);
      }
    }
    if(old.infectionDiscard.length&&!g.infectionDiscard.length&&g.infectionDeckCount>old.infectionDeckCount){
      fly('<span class="pandemic-card-back infection"></span>',from.piles['infection-discard'],to.piles.infection,'intensify',null,null,true);
    }
    for(const id of g.removedInfections.slice(old.removedInfections.length)){
      fly(infectionCard(C(id)),from.piles['infection-discard'],{...to.center,y:-width},'remove',null,null,true);
    }
    if(!!old.forecast!==!!g.forecast){
      const peek=g.forecast||old.forecast;
      for(const card of peek.cards||[])fly(infectionCard(C(card.id)),g.forecast?from.piles.infection:from.center,g.forecast?to.center:to.piles.infection,'forecast',null,null,true);
    }
    return nextStart;
  }
  function piecePositions(page){
    const area=boardRect(page);
    return new Map([...page.querySelectorAll('[data-piece]')].map(piece=>[piece.dataset.piece,relativeRect(piece,area)]));
  }
  function syncMetricFocus(page){
    const active=new Set([...page.querySelectorAll('[data-focus-metric]')].map(panel=>panel.dataset.focusMetric));
    for(const metric of page.querySelectorAll('.pandemic-metrics [data-metric]')){
      metric.classList.toggle('pandemic-metric-in-focus',active.has(metric.dataset.metric));
    }
    if(!active.size){
      const landed=page.querySelectorAll('.pandemic-piece-flight[data-focus-landing]');
      landed.forEach(flight=>flight.remove());
      if(landed.length)syncPieceArrivals(page);
    }
  }
  function changedMetrics(old,g){
    if(!old)return [];
    const changed=Object.keys(colors).filter(color=>old.supply[color]!==g.supply[color]||
      old.cures[color]!==g.cures[color]||old.eradicated[color]!==g.eradicated[color]);
    if(old.outbreaks!==g.outbreaks)changed.unshift('outbreak');
    if(old.infectionRateIndex!==g.infectionRateIndex)changed.unshift('infection');
    if(old.stations.length!==g.stations.length||old.stations.some(id=>!g.stations.includes(id)))changed.push('stations');
    return changed;
  }
  function metricPlacement(page,old,g,area,width,height,maxZoom){
    if(!Number.isFinite(maxZoom)||maxZoom<=0)return null;
    const fromStations=new Set(old.stations);
    const targets=data.cities.filter(({id})=>
      (g.stations.includes(id)&&!fromStations.has(id))||
      Object.keys(colors).some(color=>g.cubes[id][color]>old.cubes[id][color])
    );
    const clearance=14,centerY=area.h/2;
    const obstacles=targets.flatMap(({id})=>[...page.querySelectorAll(
      `[data-city="${id}"] :is(.city-ring,.pandemic-city-name,.city-cubes rect,.research-station)`
    )].map(node=>relativeRect(node,area)).filter(Boolean)).map(({x,y,w,h})=>({
      left:x-w/2-clearance,right:x+w/2+clearance,top:y-h/2-clearance,bottom:y+h/2+clearance
    }));
    for(let zoom=maxZoom;zoom>=Math.min(.7,maxZoom);zoom*=.8){
      const span=width*zoom,centered=(area.w-span)/2;
      const conflicts=obstacles.filter(box=>box.top<centerY+height*zoom/2&&box.bottom>centerY-(height/2+18)*zoom);
      const positions=[centered,...conflicts.flatMap(box=>[box.right,box.left-span])]
        .filter(left=>left>=14&&left+span<=area.w-14&&conflicts.every(box=>left>=box.right||left+span<=box.left));
      if(positions.length)return {left:positions.reduce((best,left)=>
        Math.abs(left-centered)<Math.abs(best-centered)?left:best),centerY,zoom};
    }
    return null;
  }
  function focusMetrics(page,old,g,area,changed){
    if(!changed.length||page.matches('.pandemic-hand-mode, .phone-device .pandemic-board'))return;

    const previous=document.createElement('template');
    previous.innerHTML=metricsMarkup(old);
    const items=changed.map(key=>{
      const metric=page.querySelector(`.pandemic-metrics [data-metric="${key}"]`);
      return {key,metric,rect:relativeRect(metric,area)};
    }).filter(({rect})=>rect);
    if(!items.length)return;

    const gap=12;
    const width=items.reduce((sum,{rect})=>sum+rect.w,0)+gap*(items.length-1);
    const height=Math.max(...items.map(({rect})=>rect.h));
    const maxZoom=Math.min(3.2,(area.w-28)/width,(area.h-36)/(height+22));
    const placement=metricPlacement(page,old,g,area,width,height,maxZoom);
    if(!placement)return;
    const {zoom,centerY}=placement;
    const from=new Map(),to=new Map();
    let left=placement.left;
    const panels=items.map(({key,metric,rect})=>{
      const panel=document.createElement('div');
      panel.className='pandemic-metric-focus';
      panel.dataset.focusMetric=key;
      panel.inert=true;
      panel.setAttribute('aria-hidden','true');
      Object.assign(panel.style,{left:`${rect.x-rect.w/2}px`,top:`${rect.y-rect.h/2}px`,width:`${rect.w}px`,height:`${rect.h}px`});
      const centerX=left+rect.w*zoom/2;
      left+=(rect.w+gap)*zoom;
      const before=previous.content.querySelector(`[data-metric="${key}"]`);
      const after=metric.cloneNode(true);
      before.classList.add('pandemic-focus-before');
      after.classList.add('pandemic-focus-after');
      panel.append(before,after);
      page.append(panel);
      for(const [copy,positions,state] of [[before,from,old],[after,to,g]]){
        for(const piece of copy.querySelectorAll('[data-piece]')){
          const pos=relativeRect(piece,area);
          const id=piece.dataset.piece;
          if(pos)positions.set(id,{x:centerX+(pos.x-rect.x)*zoom,y:centerY+(pos.y-rect.y)*zoom,w:pos.w*zoom,h:pos.h*zoom});
          piece.dataset.focusPiece=id;
          delete piece.dataset.piece;
          piece.classList.remove('p-piece-arriving');
        }
        if(colors[key]){
          const caption=document.createElement('span');
          caption.className='pandemic-focus-caption';
          const status=state.eradicated[key]?'Eradicated':state.cures[key]?'Cured':'Uncured';
          caption.textContent=`${key[0].toUpperCase()}${key.slice(1)} (${status})`;
          copy.append(caption);
        }
      }
      return {panel,before,after,pose:`translate(${centerX-rect.x}px,${centerY-rect.y}px) scale(${zoom})`};
    });
    syncMetricFocus(page);

    const approach=g.setup?250:360;
    const retreat=g.setup?200:320;
    return {from,to,approach,play(lastLanding,scale,startAt,elapsed){
      const rest=Math.max(lastLanding,approach+350)+(g.setup?55:150);
      const duration=rest+retreat;
      for(const {panel,before,after,pose} of panels){
        const delay=(startAt-elapsed)*scale;
        before.animate([{visibility:'hidden'}],{delay:delay+approach*scale,duration:0,fill:'forwards'});
        after.animate([{visibility:'visible'}],{delay:delay+approach*scale,duration:0,fill:'forwards'});
        const motion=panel.animate([
          {transform:'none',easing:'ease-out'},
          {transform:pose,offset:approach/duration},
          {transform:pose,offset:rest/duration,easing:'ease-in'},
          {transform:'none'}
        ],{duration:duration*scale,delay});
        motion.onfinish=()=>{
          const current=panel.parentElement;
          panel.remove();
          if(current?.isConnected)syncMetricFocus(current);
        };
      }
    }};
  }
  function animatePieces(page,old,g,from,{scale=1,elapsed=0,startAt=0,changes=changedMetrics(old,g)}={}){
    const area=boardRect(page),to=piecePositions(page),focus=focusMetrics(page,old,g,area,changes);
    let nextStart=startAt+(focus?.approach||0);
    function move(kind,source,target,color){
      const focusOrigin=focus?.from.get(source),focusDestination=focus?.to.get(target);
      const previous=focusOrigin||from.get(source),end=focusDestination||to.get(target);
      if(!previous||!end||(previous.x===end.x&&previous.y===end.y))return;
      const focused=focusOrigin||focusDestination||(focus&&kind==='station');
      const duration=520,delay=nextStart-elapsed;
      nextStart+=duration;
      if(delay+duration<=0)return;
      const start=source.startsWith('pawn-seat-')?{...previous,w:end.w,h:end.h}:previous;
      const flight=document.createElement('div');
      flight.className=`pandemic-piece-flight ${kind}`;
      flight.dataset.target=target;
      flight.style.setProperty('--piece-color',color);
      flight.setAttribute('aria-hidden','true');
      if(kind==='station')flight.innerHTML=`<svg class="research-station" viewBox="0 0 16 16">${stationIcon}</svg>`;
      if(kind==='pawn')flight.innerHTML='<svg viewBox="-6 -7 12 15"><path d="M-6 8-4 0a5 5 0 1 1 8 0l2 8Z"/></svg>';
      const size=Math.max(12,start.w,end.w);
      flight.style.width=flight.style.height=`${size}px`;
      page.append(flight);
      const pose=(r,w,h)=>`translate(${r.x-size/2}px,${r.y-size/2}px) scale(${w/size},${h/size})`;
      const middle={x:(start.x+end.x)/2,y:(start.y+end.y)/2};
      const animation=flight.animate([
        {transform:pose(start,start.w,start.h),visibility:'visible'},
        {transform:pose(middle,size,size),visibility:'visible'},
        {transform:pose(end,end.w,end.h),visibility:'visible'}
      ],{duration:duration*scale,delay:delay*scale,easing:'ease-in-out',fill:'forwards'});
      const finish=()=>{
        const currentPage=flight.parentElement;
        flight.remove();
        if(currentPage?.isConnected&&!currentPage.querySelector(`.pandemic-piece-flight[data-target="${target}"]`)){
          arrivalPieces(currentPage,target).forEach(piece=>piece.classList.remove('p-piece-arriving'));
          if(kind==='cube')syncCityCubeCounts(currentPage);
        }
      };
      animation.onfinish=()=>{
        if(flight.isConnected&&['pawn','cube','station'].includes(kind))ctx?.sound('piece');
        // Keep pieces visible at their destinations if the enlarged tracker covers the map tile.
        if(focused&&!focusDestination&&flight.parentElement?.querySelector('.pandemic-metric-focus')){
          flight.dataset.focusLanding='';
        }else finish();
      };
      animation.oncancel=finish;
    }
    const used=Object.fromEntries(Object.keys(colors).map(color=>[color,old?.supply[color]??24]));
    const returned={...g.supply};
    for(const {id} of data.cities){
      for(const color of Object.keys(colors)){
        const before=old?.cubes[id][color]??0,after=g.cubes[id][color];
        for(let i=before;i<after;i++){
          move('cube',`supply-${color}-${--used[color]}`,`cube-${id}-${color}-${i}`,colors[color]);
        }
        for(let i=after;i<before;i++){
          move('cube',`cube-${id}-${color}-${i}`,`supply-${color}-${--returned[color]}`,colors[color]);
        }
        for(let i=0;i<Math.min(before,after);i++){
          const key=`cube-${id}-${color}-${i}`;
          move('cube',key,key,colors[color]);
        }
      }
    }
    const previousStations=old?.stations||[],removed=previousStations.filter(id=>!g.stations.includes(id));
    g.stations.filter(id=>!previousStations.includes(id)).forEach((id,index)=>{
      const source=removed[index]?`station-${removed[index]}`:`station-supply-${5-previousStations.length-index}`;
      move('station',source,`station-${id}`,'#f4e5c6');
    });
    if(old){
      g.players.forEach(p=>{
        const placing=old.showPawns===false&&g.showPawns;
        const seat=`pawn-seat-${p.id}`;
        move('pawn',placing?(from.has(seat)?seat:'own-role'):`pawn-${p.id}`,`pawn-${p.id}`,R(p.role).color);
      });
      if(old.outbreaks!==g.outbreaks)move('marker','outbreak','outbreak',g.outbreaks>=6?'#ff8989':'#f8cf94');
      if(old.infectionRateIndex!==g.infectionRateIndex)move('marker','infection-rate','infection-rate','#85df79');
    }
    syncPieceArrivals(page);
    focus?.play(nextStart-startAt,scale,startAt,elapsed);
  }
  function fitPlayerHand(page,showBoard){
    const area=page.querySelector('.pandemic-hand-area');
    const hand=area?.querySelector('.pandemic-hand');
    const count=hand?.children.length||0;
    if(!area)return;
    if(!showBoard){
      const columns=Math.min(count,3)+1;
      const width=Math.max(1,Math.floor(Math.min(230,(area.clientHeight-12)/1.4,(area.clientWidth-12*(columns-1))/columns)));
      area.style.setProperty('--hand-w',`${width}px`);
    }
    if(hand&&count>1){
      const width=hand.firstElementChild.offsetWidth;
      const step=Math.max(0,Math.min(width+9,(hand.clientWidth-width-1)/(count-1)));
      hand.style.setProperty('--pandemic-hand-step',`${step}px`);
    }
  }
  // Spread out the busiest routes on the board's land shapes. Other cities use their geographic pins.
  const boardPositions = {
    'san-francisco': [203, 231], 'los-angeles': [230, 266],
    chicago: [306, 207], montreal: [368, 184], 'new-york': [387, 221],
    washington: [356, 242], atlanta: [318, 261],
    london: [632, 165], madrid: [617, 234], paris: [642, 199], essen: [675, 169],
    milan: [683, 216], algiers: [657, 253], 'st-petersburg': [746, 132], moscow: [778, 164],
    istanbul: [747, 225], baghdad: [794, 255], tehran: [837, 244], riyadh: [808, 297],
    karachi: [866, 280], mumbai: [899, 307], delhi: [916, 265], chennai: [923, 341],
    kolkata: [950, 296], beijing: [1044, 214], seoul: [1090, 216], tokyo: [1143, 228],
    shanghai: [1064, 251], 'hong-kong': [1030, 293], taipei: [1072, 291],
    osaka: [1112, 252], bangkok: [987, 321], 'ho-chi-minh-city': [1025, 338], manila: [1078, 332],
  };
  // Move crowded names independently so their circles stay close to the pin.
  const labelPositions = {
    'new-york': [24, -18], washington: [15, 20, 'start'],
    'los-angeles': [24, -18], 'mexico-city': [-15, -6, 'end'], miami: [15, -6, 'start'],
    madrid: [-12, -18], paris: [-15, -5, 'end'], milan: [24, -18], algiers: [-15, 9, 'end'],
    istanbul: [6, -18], cairo: [-35, -18], moscow: [12, -18],
    'buenos-aires': [15, -6, 'start'],
    tehran: [6, -18], riyadh: [20, -20], karachi: [12, -22], mumbai: [-15, 9, 'end'],
    delhi: [6, -18], chennai: [-15, 4, 'end'], kolkata: [6, -18],
    shanghai: [-15, -7, 'end'], 'hong-kong': [-9, -23], taipei: [15, 4, 'start'],
    osaka: [15, 14, 'start'], bangkok: [15, -1, 'start'], 'ho-chi-minh-city': [15, 19, 'start'],
    manila: [24, -16], jakarta: [-6, -18],
  };
  function mapRoutes(points,origin,highlighted,charter){
    const width=1280, edgeLabelWidth=120, routes=[];
    for(const from of data.cities){
      for(const id of from.neighbors){
        if(from.id>=id)continue;
        const to=C(id), a=points.get(from.id), b=points.get(id);
        const active=charter||(from.id===origin&&highlighted.has(id))||(id===origin&&highlighted.has(from.id))?' pandemic-route-active':'';
        if(Math.abs(a.x-b.x)<=width/2){
          routes.push(`<path class="${active}" d="M${a.x},${a.y}L${b.x},${b.y}"/>`);
          continue;
        }
        const [left,right]=a.x<b.x?[a,b]:[b,a];
        const [leftCity,rightCity]=a.x<b.x?[from,to]:[to,from];
        // Interpolate where the shortest route crosses the shared map edge.
        const y=left.y+(right.y-left.y)*left.x/(left.x+width-right.x);
        routes.push(`<g class="pandemic-wrap-route" role="img" aria-label="${esc(leftCity.name)} to ${esc(rightCity.name)} across the Pacific">
          <path class="sea-route${active}" d="M${left.x},${left.y}L${edgeLabelWidth},${y}H0M${width},${y}H${width-edgeLabelWidth}L${right.x},${right.y}"/>
          <text x="8" y="${y-5}">To ${esc(rightCity.name)}</text>
          <text x="8" y="${y+12}">From ${esc(leftCity.name)}</text>
          <text x="${width-8}" y="${y-5}" text-anchor="end">To ${esc(leftCity.name)}</text>
          <text x="${width-8}" y="${y+12}" text-anchor="end">From ${esc(rightCity.name)}</text>
        </g>`);
      }
    }
    return routes.join('');
  }
  function mapMarkup(g,mobilePlayerBoard,origin,driveMoves,charterMoves,directFlight){
    const charter=charterMoves.length>0;
    const reachable=new Set((directFlight?[directFlight]:charter?charterMoves:driveMoves).map(move=>move.city));
    const highlighted=!directFlight&&!charter&&driveCity?new Set([driveCity]):reachable;
    const destinationAction=directFlight?'card-direct':charter?'select-charter':'select-drive';
    const pawns=[];
    const points=new Map(data.cities.map(({id})=>{
      const position=boardPositions[id];
      return [id,position?{x:position[0],y:position[1]}:pin(id)];
    }));
    const from=points.get(origin),to=points.get(directFlight?.city);
    const flightRoute=from&&to?`<defs><marker id="pandemic-flight-arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10z"/></marker></defs><path class="pandemic-flight-route" d="M${from.x} ${from.y} Q${(from.x+to.x)/2} ${Math.min(from.y,to.y)-65} ${to.x} ${to.y-12}" marker-end="url(#pandemic-flight-arrow)"/>`:'';
    // The shorter phone map has more clear space just west of its East Asian cities.
    const infectionSpace=mobilePlayerBoard?'x="860" y="88" width="280" height="95"':
      document.body.classList.contains('phone-device')?'x="880" y="98" width="280" height="137"':'x="838" y="61" width="363" height="120"';
    const playerSpace=mobilePlayerBoard
      ? 'x="765" y="400" width="245" height="115"' : 'x="805" y="416" width="245" height="184"';
    return `<svg class="pandemic-map" viewBox="0 0 1280 650" preserveAspectRatio="none" aria-label="World map with 48 cities" role="group"><image href="/games/pandemic/world.svg" width="1280" height="650"/><rect data-checklist-anchor x="18" y="448" width="316" height="196" fill="none" pointer-events="none" aria-hidden="true"/><rect data-pile-anchor="infection" ${infectionSpace} fill="none" pointer-events="none" aria-hidden="true"/><rect data-pile-anchor="player" ${playerSpace} fill="none" pointer-events="none" aria-hidden="true"/><g class="pandemic-routes">${mapRoutes(points,origin,directFlight?new Set():highlighted,charter)}</g>${flightRoute}${data.cities.map(c=>{
      const {x,y}=points.get(c.id);
      const [labelX,labelY,anchor='middle']=labelPositions[c.id]||[0,-18];
      const occupants=g.showPawns===false?[]:g.players.filter(p=>p.city===c.id),cubes=Object.keys(colors).flatMap(color=>Array.from({length:g.cubes[c.id][color]},(_,index)=>({color,index})));
      const cubeRowSize=6;
      const cubeMarkup=cubes.map(({color,index},i)=>{
        const row=Math.floor(i/cubeRowSize),count=Math.min(cubeRowSize,cubes.length-row*cubeRowSize);
        const x=(i%cubeRowSize-(count-1)/2)*7-3;
        return `<rect data-piece="cube-${c.id}-${color}-${index}" x="${x}" y="${17+row*8}" width="6" height="6" rx="1" fill="${colors[color]}"/>`;
      }).join('');
      const cubeCount=cubes.length?`<text class="city-cube-count" text-anchor="middle" dominant-baseline="central" aria-hidden="true">${cubes.length}</text>`:'';
      pawns.push(`<g data-pawn-city="${c.id}" transform="translate(${x} ${y})">${occupants.map((p,i)=>`<g class="map-pawn" data-pawn="${p.id}" transform="translate(${i*17-(occupants.length-1)*8.5} -37)"><path data-piece="pawn-${p.id}" d="M-6 8-4 0a5 5 0 1 1 8 0l2 8Z" fill="${R(p.role).color}"/><title>${esc(p.name)} · ${R(p.role).name}</title></g>`).join('')}</g>`);
      return `<g class="pandemic-city-node${c.id===origin?' pandemic-city-current':''}${highlighted.has(c.id)?' pandemic-city-reachable':''}${directFlight?.city===c.id?' pandemic-city-flight':''}" transform="translate(${x} ${y})" data-city="${c.id}" ${reachable.has(c.id)?`role="button" tabindex="0" data-p-action="${destinationAction}" aria-label="${directFlight?`Direct flight to ${c.name}`:`Select ${c.name} for ${charter?'Charter flight':'Drive'}`}" aria-pressed="${driveCity===c.id}"`:`role="img" aria-label="${c.name}, ${cubes.length} disease cubes${c.id===origin?', your city':''}"`}><circle class="city-hit" r="22"/><circle class="city-ring" r="12"/><circle class="city-dot" r="7" fill="${colors[c.color]}"/>${cubeCount}<text class="pandemic-city-name" x="${labelX}" y="${labelY}" text-anchor="${anchor}">${esc(c.name)}</text>${g.stations.includes(c.id)?`<svg data-piece="station-${c.id}" class="research-station" x="-35" y="-10" width="18" height="18" viewBox="0 0 16 16">${stationIcon}</svg>`:''}<g class="city-cubes">${cubeMarkup}</g></g>`;
    }).join('')}<g class="pandemic-pawns">${pawns.join('')}</g></svg>`;
  }
  function pendingMarkup(g){
    const p=g.pendingConsent;if(!p)return '';
    const owner=p.ownerId===ctx.state.selfId,requester=p.requesterId===ctx.state.selfId;
    return `<div class="pandemic-pending"><strong>${esc(player(p.requesterId).name)}</strong><span>${p.type==='share-take'?'requests a city card':p.type==='share-give'?`offers ${p.card?.name}`:`wants to move your pawn to ${C(p.city)?.name}`}</span>${owner?`<div>${g.legal.filter(a=>a.type==='accept').map(a=>`<button data-p-action="accept" ${a.cardId?`data-card-id="${a.cardId}"`:''}>${a.cardId?`Share ${C(a.cardId).name}`:'Accept'}</button>`).join('')}<button data-p-action="decline">Decline</button></div>`:requester?'<button data-p-action="cancel-request">Cancel</button>':'<small>Waiting for agreement</small>'}</div>`;
  }
  function forecastMarkup(g){
    if(g.forecast?.ownerId!==ctx.state.selfId)return '';
    const key=`${g.id}:${g.forecast.cards.map(c=>c.id).join(',')}`;if(key!==forecastKey){forecastKey=key;forecastOrder=g.forecast.cards.map(c=>c.id);}
    return `<div class="pandemic-forecast"><strong>Forecast · top card first</strong><ol>${forecastOrder.map((id,i)=>`<li><span style="--disease:${colors[C(id).color]}">${C(id).name}</span><button data-p-action="forecast-up" data-index="${i}" aria-label="Move ${C(id).name} up" ${i===0?'disabled':''}>↑</button><button data-p-action="forecast-down" data-index="${i}" aria-label="Move ${C(id).name} down" ${i===forecastOrder.length-1?'disabled':''}>↓</button></li>`).join('')}</ol><button data-p-action="forecast-confirm">Confirm order</button></div>`;
  }
  function label(a){
    if(a.type==='choose-share-player')return 'Share knowledge';
    if(a.type==='choose-pawn')return 'Choose a player to move';
    const who=a.pawnId&&a.pawnId!==ctx.state.selfId?`${player(a.pawnId).name} → `:'';
    if(a.type==='event')return a.cardId==='airlift'?`${player(a.pawnId).name} → ${C(a.city).name}`:a.cardId==='government-grant'?`${C(a.city).name}${a.replaceStationId?` · move station from ${C(a.replaceStationId).name}`:''}`:a.city?C(a.city).name:E(a.cardId).name;
    if(a.type==='share-give')return `${C(a.cardId).name} → ${player(a.playerId).name}`;
    if(a.type==='share-take')return `Request from ${player(a.playerId).name}`;
    if(a.type==='accept'&&a.cardId)return `Share ${C(a.cardId).name}`;
    if(a.type==='grant-city')return C(a.city).name;
    if(a.type==='discard'||a.type==='recover-event')return (C(a.cardId)||E(a.cardId)).name;
    return `${names[a.type]||a.type}${a.city?` · ${who}${C(a.city).name}`:''}${a.color?` · ${a.color}`:''}${a.replaceStationId?` · relocate ${C(a.replaceStationId).name}`:''}${a.cardId?` · discard ${(C(a.cardId)||E(a.cardId)).name}`:''}`;
  }
  function showActionPanel(html){
    inspectedCard=null;rolePreview=false;actionPanel=html;render(ctx);
  }
  function actionList(title,list,cureCard){
    moves=list;
    showActionPanel(`<h2>${esc(title)}</h2>${list.length>12?'<input id="pandemic-action-search" aria-label="Filter actions" placeholder="City or player name">':''}<div class="pandemic-action-list">${list.map((a,i)=>`<button data-p-action="execute" data-index="${i}">${esc(label(a))}</button>`).join('')||'<p>No available actions.</p>'}
      ${cureCard?`<button data-p-action="cure-color" data-color="${cureCard.color}" data-card-id="${cureCard.id}">Discover the ${cureCard.color} cure</button>`:''}</div>`);
  }
  function cardMoves(g,id){
    return g.legal.filter(move=>move.cardId===id||move.cardIds?.includes(id));
  }
  function charterDestinations(g,cardId){
    return g.legal.filter(move=>move.type==='charter-flight'&&move.cardId===cardId&&move.pawnId===ctx.state.selfId);
  }
  function stageCard(cardId){
    const {id:gameId,activity}=ctx.state.game;
    return ctx.request('pandemic-stage-card',{gameId,activity,cardId});
  }
  async function playCard(id){
    if(busy)return;
    const g=ctx.state.game,card=g.hand.find(card=>card.id===id)||player(ctx.state.selfId)?.storedEvent;
    if(card?.id!==id)return;
    const legal=cardMoves(g,id),choices=legal.filter(move=>move.type!=='cure');
    const cure=legal.some(move=>move.type==='cure');
    if(!choices.length){
      if(!cure)return ctx.toast('This card has no available play right now.');
    }
    inspectedCard=null;rolePreview=false;busy=true;
    try{await stageCard(id);}catch(error){ctx?.toast(error.message);return;}finally{busy=false;}
    if(ctx?.state.game.id!==g.id||ctx.state.game.activity!==g.activity)return;
    if(card.kind==='city'&&choices.some(move=>move.type==='direct-flight'||move.type.startsWith('share-')))return;
    if(!choices.length)return curePicker(card.color,id);
    const charters=ctx.showBoard?charterDestinations(g,id):[];
    if(charters.length&&!cure&&choices.length===charters.length)return;
    if(choices.length===1&&!cure&&!choices[0].permissionFrom&&!choices[0].city){
      setTimeout(()=>{
        if(ctx?.state.game.id===g.id&&ctx.state.game.activity===g.activity&&ctx.state.game.stagedCard?.card.id===id)send(choices[0]);
      },460);
      return;
    }
    if(id==='airlift'&&choices.some(move=>move.type==='event')){
      const targets=choices.filter(move=>move.type==='event');
      inspectedCard=null;rolePreview=false;actionPanel=null;render(ctx);
      return ctx.choosePlayers(targets.map(move=>move.pawnId),
        playerId=>actionList('Airlift destinations',ctx.state.game.legal.filter(move=>move.type==='event'&&move.cardId==='airlift'&&move.pawnId===playerId)),
        {extra:choices.some(move=>move.type==='discard')?'<button data-p-action="discard" data-card-id="airlift">Discard Airlift</button>':''});
    }
    if(id==='government-grant'&&choices.some(move=>move.replaceStationId)){
      const cities=[...new Set(choices.filter(move=>move.type==='event').map(move=>move.city))];
      return actionList('Government Grant · choose a city',[
        ...cities.map(city=>({type:'grant-city',city})),...choices.filter(move=>move.type!=='event')
      ]);
    }
    const title=id==='resilient-population'?'Resilient Population · choose an infection card':
      id==='government-grant'?'Government Grant · choose a city':`Play ${card.name}`;
    const sharing=choices.filter(move=>move.type.startsWith('share-'));
    if(sharing.length===choices.length&&!cure)return chooseSharePlayer(sharing);
    const pawnMoves=choices.filter(move=>move.pawnId);
    const choosePawn=pawnMoves.some(move=>move.pawnId!==ctx.state.selfId);
    if(choosePawn&&pawnMoves.length===choices.length&&!cure)return chooseMovingPlayer(title,pawnMoves);
    const options=choices.filter(move=>!charters.includes(move)&&!move.type.startsWith('share-')&&!(choosePawn&&move.pawnId));
    if(sharing.length)options.push({type:'choose-share-player',choices:sharing});
    if(choosePawn)options.push({type:'choose-pawn',title,choices:pawnMoves});
    return actionList(title,options,cure?card:null);
  }
  function chooseMovingPlayer(title,choices){
    inspectedCard=null;rolePreview=false;actionPanel=null;render(ctx);
    ctx.choosePlayers(choices.map(move=>move.pawnId),id=>actionList(title,choices.filter(move=>move.pawnId===id)));
  }
  function chooseSharePlayer(choices){
    if(!choices.length)return actionList('Share knowledge',[]);
    actionPanel=null;render(ctx);
    ctx.choosePlayers(choices.map(move=>move.playerId),id=>{
      const available=choices.filter(move=>move.playerId===id);
      if(available.length===1)return send(available[0]);
      return actionList('Share knowledge',available);
    });
  }
  function actionsLeft(g){
    return g.actorId===ctx.state.selfId&&!g.finished?g.actionsLeft:0;
  }
  function syncActionMenu(entering=false){
    const g=renderedGame;
    const available=!g.setup&&!ctx.state.opening&&!ctx.state.paused;
    const legal=available?g.legal:[];
    const replacements=ctx.host?ctx.state.players.filter(seat=>!seat.connected&&!seat.bot):[];
    const groups=[
      ['drive','Drive / ferry','Move along one route.'],
      ['direct-flight','Direct flight','Discard the destination card.'],
      ['charter-flight','Charter flight','Discard your city card to fly anywhere.'],
      ['shuttle-flight','Shuttle flight','Fly between stations.'],
      ['build','Build station','Use your city card or Operations Expert ability.'],
      ['treat','Treat disease','Remove a cube, or all of that color if cured or a Medic.'],
      ['share','Share knowledge','Give or request a card in your city.'],
      ['cure','Discover cure','At a station, use five matching cards. Scientists need four.']
    ];
    const extra=['dispatch','operations-flight','recover-event','discard'].filter(type=>legal.some(a=>a.type===type));
    let panel=ctx.app.querySelector('#pandemic-actions-panel');
    if(!panel){
      ctx.app.insertAdjacentHTML('beforeend',`<aside id="pandemic-actions-panel" class="pandemic-inline-panel pandemic-actions-panel ${entering?'entering':''}" aria-label="Game action options">
        <button class="pandemic-panel-close" data-p-action="close-panel" aria-label="Close action options">&#215;</button>
        <h2>Actions<small></small></h2><div class="pandemic-menu-options"></div>
      </aside>`);
      panel=ctx.app.lastElementChild;
    }
    panel.querySelector('h2 small').textContent=`${actionsLeft(g)} left`;
    const options=`
      <div class="pandemic-reference-card">${groups.map(([type,title,description])=>`<button data-p-action="action-group" data-type="${type}" ${legal.some(a=>type==='share'?a.type.startsWith('share-'):a.type===type)?'':'disabled'}><strong>${title}</strong><span>${description}</span></button>`).join('')}</div>
      <div class="pandemic-action-list">${extra.map(type=>`<button data-p-action="action-group" data-type="${type}">${names[type]||'Discard a card'}</button>`).join('')}${!['draw','infection'].includes(g.phase)&&legal.some(a=>a.type==='continue')?`<button data-p-action="continue">${nextLabel()}</button>`:''}${replacements.map(seat=>`<button data-action="replace" data-id="${seat.id}" ${available?'':'disabled'}>Replace ${esc(seat.name)} with bot</button>`).join('')}<button data-p-action="end-turn" ${legal.some(a=>a.type==='end-turn')?'':'disabled'}>End actions</button></div>`;
    if(panel.menuOptions!==options){
      panel.querySelector('.pandemic-menu-options').innerHTML=options;
      panel.menuOptions=options;
    }
  }
  function toggleActionMenu(){
    const button=ctx.app.querySelector('[data-p-action="actions"]');
    if(actionPanel==='menu'){
      actionPanel=null;
      ctx.app.querySelector('#pandemic-actions-panel')?.remove();
      button.classList.toggle('pandemic-action-ready',button.dataset.actionReady==='true');
      button.setAttribute('aria-expanded','false');
      return;
    }
    if(actionPanel||inspectedCard||rolePreview){
      actionPanel=null;inspectedCard=null;rolePreview=false;
      render(ctx);
      return toggleActionMenu();
    }
    actionPanel='menu';
    button.classList.remove('pandemic-action-ready');
    button.setAttribute('aria-expanded','true');
    syncActionMenu(true);
  }
  function curePicker(color,firstCardId){
    const g=ctx.state.game,p=player(ctx.state.selfId),n=p.role==='scientist'?4:5,cards=g.hand.filter(c=>c.color===color);
    showActionPanel(`<h2>Cure ${color}</h2><p>Choose ${n} city cards.</p><div class="pandemic-cure-picker">${cards.map(c=>`<label><input type="checkbox" data-cure-card="${c.id}" ${c.id===firstCardId?'checked':''}>${esc(c.name)}</label>`).join('')}</div><button class="button dark" data-p-action="cure-confirm" data-color="${color}">Discover cure</button>`);
  }
  function inspectionCard(g,{source,id,ownerId}){
    if(source==='epidemic')return g.phase==='epidemic-intensify'?{kind:'epidemic'}:null;
    if(source==='infection-discard'||source==='player-discard'){
      const top=g[source==='infection-discard'?'infectionDiscard':'playerDiscard'].at(-1);
      return top?.id===id?top:null;
    }
    if(source==='own'){
      const self=g.players.find(p=>p.id===ctx.state.selfId);
      return g.hand.find(card=>card.id===id)||(self?.storedEvent?.id===id?self.storedEvent:null);
    }
    return g.players.find(p=>p.id===ownerId)?.hand?.find(card=>card.id===id);
  }
  function inspectedPreview(card){
    const face=inspectedCard.source==='infection-discard'?infectionCard(C(card.id)):
      card.kind==='epidemic'?epidemicCard():cardMarkup(card,{button:false});
    return `<aside class="pandemic-card-preview" aria-label="Selected card">${face}</aside>`;
  }
  const roleRules={
    medic:['Remove all cubes of one color when doing Treat Disease.','Automatically remove cubes of cured diseases from the city you are in (and prevent them from being placed there).'],
    researcher:['You may give any 1 of your City cards when you Share Knowledge. It need not match your city. A player who Shares Knowledge with you on their turn can also take any 1 of your City cards.'],
    'quarantine-specialist':['Prevent disease cube placements (and outbreaks) in the city you are in and all cities connected to it.'],
    'operations-expert':['As an action, build a research station in the city you are in (no City card needed).','Once per turn as an action, move from a research station to any city by discarding any City card.'],
    dispatcher:["As an action, move another player's pawn as if it were yours.","As an action, move any pawn to a city with another pawn.","Get permission before moving another player's pawn."],
    'contingency-planner':['As an action, take any discarded Event card and store it on this card.','When you play the stored Event card, remove it from the game.','Limit: 1 Event card on this card, which is not part of your hand.'],
    scientist:['You need only 4 cards of the same color to do the Discover a Cure action.']
  };
  function roleCard(role){return `<article class="pandemic-character-card" style="--role-color:${role.color}"><header>${esc(role.name)}</header><img src="/games/pandemic/role-${role.id}.png" alt=""><ul>${roleRules[role.id].map(rule=>`<li>${esc(rule)}</li>`).join('')}</ul></article>`;}
  function decks(){
    const g=renderedGame,cityExample=C(player(ctx.state.selfId)?.city||'atlanta'),infectionExample=C(g.infectionDiscard.at(-1)?.id)||cityExample;
    const thumbnail=(name,face)=>`<button class="pandemic-gallery-tile" type="button" aria-label="Preview ${esc(name)} card" aria-pressed="false">${face}</button>`;
    const cityTile=city=>thumbnail(city.name,cardMarkup({...city,kind:'city'},{button:false}));
    const infectionTile=city=>thumbnail(`${city.name} infection`,infectionCard(city));
    const group=(title,tiles,classes='')=>`<section><h3>${title}</h3><div class="pandemic-gallery-grid ${classes}">${tiles.join('')}</div></section>`;
    const cities=[...data.cities].sort((a,b)=>a.name.localeCompare(b.name));
    ctx.openModal(`<h2 id="modal-title" class="sr-only">Card gallery</h2>
      <div class="pandemic-gallery-layout">
        <aside class="pandemic-gallery-preview" aria-label="Selected card" aria-live="polite"><span>Select a card</span></aside>
        <div class="pandemic-deck-gallery" aria-label="Cards" tabindex="0">
          ${group('Card types',[cityTile(cityExample),infectionTile(infectionExample),thumbnail('Epidemic',epidemicCard())],'pandemic-gallery-examples')}
          ${group(`Player discard &middot; ${g.playerDiscard.length}`,g.playerDiscard.slice().reverse().map(c=>thumbnail(c.name,c.kind==='epidemic'?epidemicCard():cardMarkup(c,{button:false}))),'p-discard-list')}
          ${group(`Infection discard &middot; ${g.infectionDiscard.length}`,g.infectionDiscard.slice().reverse().map(c=>infectionTile(C(c.id))),'p-discard-list')}
          ${group('Character cards',data.roles.map(role=>thumbnail(role.name,roleCard(role))),'pandemic-gallery-roles')}
          ${group('Event cards',data.events.map(event=>thumbnail(event.name,cardMarkup(event,{button:false}))),'pandemic-gallery-events')}
          ${group('City cards',cities.map(cityTile),'pandemic-gallery-cities')}
          ${group('Infection cards',cities.map(infectionTile),'pandemic-gallery-infections')}
        </div>
      </div>`);
    const gallery=document.querySelector('.pandemic-deck-gallery');
    const preview=gallery.previousElementSibling;
    gallery.addEventListener('click',event=>{
      const tile=event.target.closest('.pandemic-gallery-tile');
      if(!tile)return;
      gallery.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
      tile.setAttribute('aria-pressed','true');
      const face=tile.firstElementChild.cloneNode(true);
      face.querySelector('.pandemic-infection-map')?.setAttribute('preserveAspectRatio','xMidYMid slice');
      preview.replaceChildren(face);
    });
  }
  async function send(move){
    if(busy||!move)return;busy=true;
    const staged=ctx.state.game.stagedCard?.playerId===ctx.state.selfId;
    try{inspectedCard=null;actionPanel=null;driveCity=null;await ctx.request('move',move);if(!staged&&!move.pawnId)ctx?.sound(move.type==='discard'?'discard':move.type==='continue'?'deal':'play');ctx?.closeModal();}catch(error){if(ctx){render(ctx);ctx.toast(error.message);}}finally{busy=false;}
  }
  document.addEventListener('click',event=>{
    if(!ctx||ctx.state.gameId!=='pandemic')return;
    const button=event.target.closest('[data-p-action]');
    const action=button?.dataset.pAction;
    const isPlayer=!!ctx.state.selfId;
    if(tableZoom?.layer.contains(event.target))return;
    if(tableZoom&&tableZoom.source!==button)closeTableZoom();
    if(ctx.state.game.stagedCard?.playerId===ctx.state.selfId&&
       (['actions','decks','role','select-drive'].includes(action)||button?.dataset.inspectSource==='own')){
      stageCard(null).catch(error=>ctx?.toast(error.message));
    }
    if(action==='view-hand'){
      const owner=player(button.dataset.id);
      if(!ctx.state.game.options.openHands||!owner?.hand)return;
      showTableZoom(button,owner.hand.map(card=>cardMarkup(card,{button:false})).join('')||'<span>No cards</span>',`${owner.name}’s hand`,true,event.detail===0);
      return;
    }
    if(action==='setup-speed'||action==='setup-pause'){
      ctx.request(`pandemic-${action}`,{gameId:ctx.state.game.id}).catch(error=>ctx?.toast(error.message));
      return;
    }
    if(action==='inspect-card'){
      const {inspectSource:source,inspectId:id,inspectOwner:ownerId}=button.dataset;
      const selection={source,id,ownerId};
      const card=inspectionCard(renderedGame,selection);
      if(!card)return;
      if(source.endsWith('-discard')){
        showTableZoom(button,discardFace(source.split('-')[0],card),card.name,false,event.detail===0);
        return;
      }
      inspectedCard=selection;rolePreview=false;actionPanel=null;
      render(ctx);
      if(event.detail===0)ctx.app.querySelector('[data-inspect-source][aria-pressed="true"]')?.focus({preventScroll:true});
      return;
    }
    if(action==='play-card'&&isPlayer)return playCard(button.dataset.cardId);
    const dismissCard=(rolePreview||inspectedCard)&&!event.target.closest('.pandemic-card-preview,[data-p-action=role]');
    if(dismissCard){
      rolePreview=false;inspectedCard=null;
      render(ctx);
    }
    if(!isPlayer||!button||button.disabled)return;
    ctx.clearPlayerPicker();
    const g=ctx.state.game,legal=g.legal;
    if(['card-direct','card-share','card-other'].includes(action)){
      const staged=g.stagedCard;
      if(staged?.playerId!==ctx.state.selfId)return;
      const card=staged.card,available=cardMoves(g,card.id);
      if(action==='card-share')return chooseSharePlayer(available.filter(move=>move.type.startsWith('share-')));
      if(action==='card-direct'){
        const flights=available.filter(move=>move.type==='direct-flight');
        const own=flights.find(move=>move.pawnId===ctx.state.selfId);
        if(button.dataset.city)return send(own?.city===button.dataset.city?own:null);
        if(flights.length===1)return send(flights[0]);
        return chooseMovingPlayer('Direct flight',flights);
      }
      const other=available.filter(move=>move.type!=='direct-flight'&&move.type!=='cure'&&!move.type.startsWith('share-'));
      return actionList(card.name,other,available.some(move=>move.type==='cure')?card:null);
    }
    if(action==='select-charter'){
      const staged=g.stagedCard;
      if(staged?.playerId===ctx.state.selfId)return send(charterDestinations(g,staged.card.id).find(move=>move.city===button.dataset.city));
      return;
    }
    if(action==='select-drive'||action==='confirm-drive'){
      const city=action==='select-drive'?button.dataset.city:driveCity;
      const move=legal.find(option=>option.type==='drive'&&option.pawnId===ctx.state.selfId&&option.city===city);
      if(!move)return;
      if(action==='confirm-drive')return send(move);
      driveCity=driveCity===city?null:city;
      actionPanel=null;
      render(ctx);
      if(event.detail===0)ctx.app.querySelector(driveCity?'[data-p-action="confirm-drive"]':`[data-city="${city}"]`)?.focus({preventScroll:true});
      return;
    }
    if(action==='close-panel'){
      if(actionPanel==='menu'){
        toggleActionMenu();
        if(event.detail===0)ctx.app.querySelector('[data-p-action="actions"]')?.focus();
        return;
      }
      actionPanel=null;
      if(g.stagedCard?.playerId===ctx.state.selfId)stageCard(null).catch(error=>ctx?.toast(error.message));
      return render(ctx);
    }
    if(action==='actions')return toggleActionMenu();
    if(action==='decks')return decks();
    if(action==='role'){inspectedCard=null;actionPanel=null;rolePreview=!rolePreview;ctx.sound('page');return render(ctx);}

    if(action==='action-group'){
      if(button.dataset.type==='share')return chooseSharePlayer(legal.filter(a=>a.type.startsWith('share-')));
      if(button.dataset.type==='cure')return showActionPanel(`<h2>Discover a cure</h2><div class="pandemic-action-list">${[...new Set(legal.filter(a=>a.type==='cure').map(a=>a.color))].map(color=>`<button data-p-action="cure-color" data-color="${color}">${color}</button>`).join('')}</div>`);
      const title=names[button.dataset.type]||'Discard',choices=legal.filter(a=>a.type===button.dataset.type);
      if(choices.some(move=>move.pawnId&&move.pawnId!==ctx.state.selfId))return chooseMovingPlayer(title,choices);
      return actionList(title,choices);
    }
    if(action==='cure-color')return curePicker(button.dataset.color,button.dataset.cardId);
    if(action==='cure-confirm')return send({type:'cure',color:button.dataset.color,cardIds:[...document.querySelectorAll('[data-cure-card]:checked')].map(el=>el.dataset.cureCard)});
    if(action==='execute'){
      const move=moves[+button.dataset.index];
      if(move?.type==='choose-share-player')return chooseSharePlayer(move.choices);
      if(move?.type==='choose-pawn')return chooseMovingPlayer(move.title,move.choices);
      if(move?.type==='grant-city')return actionList('Choose a station to move',legal.filter(a=>a.type==='event'&&a.cardId==='government-grant'&&a.city===move.city));
      return send(move);
    }
    if(['continue','end-turn','decline','cancel-request'].includes(action))return send({type:action});
    if(action==='discard')return send({type:'discard',cardId:button.dataset.cardId});
    if(action==='accept')return send({type:'accept',...(button.dataset.cardId?{cardId:button.dataset.cardId}:{})});
    if(action==='forecast-up'||action==='forecast-down'){
      const i=+button.dataset.index,j=action==='forecast-up'?i-1:i+1;[forecastOrder[i],forecastOrder[j]]=[forecastOrder[j],forecastOrder[i]];return render(ctx);
    }
    if(action==='forecast-confirm')return send({type:'forecast-order',order:[...forecastOrder]});
  });
  document.addEventListener('keydown',event=>{
    if(!ctx)return;
    if(event.key==='Escape'&&document.querySelector('dialog[open]'))return;
    if(event.key==='Escape'&&tableZoom){closeTableZoom(true);return;}
    if(event.key==='Escape'&&actionPanel==='menu'){
      toggleActionMenu();
      ctx.app.querySelector('[data-p-action="actions"]')?.focus();
      return;
    }
    if(event.key==='Escape'&&ctx.state.game.stagedCard?.playerId===ctx.state.selfId)stageCard(null).catch(error=>ctx?.toast(error.message));
    if(event.key==='Escape'&&(rolePreview||inspectedCard||actionPanel||driveCity)){
      rolePreview=false;inspectedCard=null;actionPanel=null;driveCity=null;render(ctx);
      return;
    }
    const card=event.target.closest('[role="button"][data-p-action]');
    if(card&&['Enter',' '].includes(event.key)){event.preventDefault();card.dispatchEvent(new MouseEvent('click',{bubbles:true}));}
  });
  document.addEventListener('input',event=>{if(event.target.id==='pandemic-action-search'){const q=event.target.value.toLowerCase(),selector='.pandemic-action-list button';document.querySelectorAll(selector).forEach(b=>b.hidden=!b.textContent.toLowerCase().includes(q));}});
  function help(){return `<h2 id="modal-title">Pandemic</h2><ul class="quick-rules"><li>Work together to discover all four cures. Eight outbreaks, exhausted cubes or an empty player deck cause a team loss.</li><li>Use up to four actions: move, treat, build a station, share a city card or discover a cure.</li><li>Drive along routes. Direct flights spend the destination card; charter flights spend your current city card. Shuttle between stations.</li><li>At a station, spend five city cards of one color for its cure; Scientists need four. A cured color treats completely in one action.</li><li>Share a matching city card with someone in your city, with their agreement. Researchers may give any city card.</li><li>After actions, the game draws two player cards and infects cities automatically. Resolve epidemics and discard down to seven when prompted.</li><li>Events cost no action and can be used on other turns. Epidemic intensification and each infection have separate event windows.</li><li>Players can switch between Show board and Hand only in the top bar. Spectators see the board. Tap a face-up card to read it. Select a card from your own hand, then choose Play on the right to use it. Choose any required targets on your device.</li></ul><p class="pandemic-credits">Unofficial implementation with original graphics and wording. Pandemic was designed by Matt Leacock; Pandemic and Z-Man Games are trademarks of their respective owners. Not affiliated with or sponsored by the publisher. <a href="https://cdn.svc.asmodee.net/production-zman/uploads/2024/09/Pandemic_Rulebook.pdf" target="_blank" rel="noopener">Official base-game rulebook</a>. Geography: public-domain Natural Earth data.</p><button class="button dark full" data-action="close">Close</button>`;}
  return {setupServerNotice,render:receive,unmount,tileArt,lobbyOptions,help};
})();
