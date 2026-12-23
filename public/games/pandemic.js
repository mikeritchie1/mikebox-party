/* Original UI/artwork for an unofficial implementation of the base-game mechanics. */
window.PandemicGame=(()=>{
  let ctx=null,data=null,loading=null,gameId=null,city='atlanta',moves=[],busy=false,resizeObserver,forecastOrder=[],forecastKey='',selectedCard=null,travelSelecting=false,rolePreview=false;
  let inspectedCard=null,mapAction=null,actionPanel=null,expandedHandId=null;
  let renderedGame=null,setupClock=null,setupTimer=null,lastSetupStep=null;
  const colors={blue:'#58a6ff',yellow:'#f4cd53',black:'#b8c2ca',red:'#ff707d'};
  const atlasColors={blue:'#337eaa',yellow:'#c79922',black:'#414953',red:'#ba434c'};
  const names={drive:'Drive / ferry','direct-flight':'Direct flight','charter-flight':'Charter flight','shuttle-flight':'Shuttle flight',dispatch:'Meet another pawn','operations-flight':'Operations flight',treat:'Treat disease',build:'Build station',cure:'Discover cure','share-give':'Give a city card','share-take':'Request a city card','recover-event':'Recover an event'};
  const load=()=>loading||=(fetch('/games/pandemic/data.json').then(r=>{if(!r.ok)throw new Error('Could not load the map.');return r.json();}).then(value=>{data=value;return value;}));
  const C=id=>data.cities.find(c=>c.id===id),R=id=>data.roles.find(r=>r.id===id),E=id=>data.events.find(e=>e.id===id);
  const atlasLocation=card=>card.kind==='city'?data.atlas.locations[card.id]:null;
  const player=id=>ctx.state.game.players.find(p=>p.id===id),seat=id=>ctx.state.players.find(p=>p.id===id),esc=value=>ctx.esc(value);
  function unmount(){clearTimeout(setupTimer);setupClock=null;renderedGame=null;lastSetupStep=null;resizeObserver?.disconnect();ctx=null;gameId=null;selectedCard=null;travelSelecting=false;rolePreview=false;inspectedCard=null;mapAction=null;actionPanel=null;expandedHandId=null;}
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
    const levels=[3,4,6],labels=['Easy','Medium','Hard'],index=levels.indexOf(state.options.difficulty);
    return `<div class="starting-hand pandemic-difficulty"><span>Difficulty</span>
      <button data-action="pandemic-difficulty" data-difficulty="${levels[index-1]}" aria-label="Easier difficulty" ${!host||index<=0?'disabled':''}>&#8249;</button>
      <output aria-label="Difficulty">${labels[index]} &middot; ${levels[index]} epidemics</output>
      <button data-action="pandemic-difficulty" data-difficulty="${levels[index+1]}" aria-label="Harder difficulty" ${!host||index>=levels.length-1?'disabled':''}>&#8250;</button>
    </div><div class="visibility-options">
      <label><input id="pandemic-shared-hands" type="checkbox" ${state.options.openHands?'checked':''} ${!host?'disabled':''}>See each other&#8217;s cards</label>
      <label><input id="pandemic-private-hands" type="checkbox" ${!state.options.openHands?'checked':''} ${!host?'disabled':''}>Only see your own cards</label>
    </div>`;
  }
  function atlasFace(card,location){
    const country=data.atlas.countries[location.country];
    const heading=card.name.length>14?' atlas-heading-wide':card.name.length>11?' atlas-heading-long':'';
    return `<span class="pandemic-atlas-heading${heading}"><strong>${esc(card.name)}</strong><span>${esc(country.name)}</span></span>
      <img class="pandemic-atlas-flag" src="/games/pandemic/flags/${location.country}.png" alt="" draggable="false">
      <svg class="pandemic-atlas-symbol" viewBox="0 0 80 80" aria-hidden="true"><use href="/games/pandemic/diseases.svg#${card.color}"/></svg>
      <span class="pandemic-atlas-map">${atlasMap(card.id)}</span>
      <span class="pandemic-atlas-stats">
        <span><small>Population</small><b>${country.population.toLocaleString('en-US')}</b></span>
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
    const {x:cx,y:cy}=pin(city.id),width=235,height=318,x=cx-width/2,y=cy-height/2;
    return `<svg viewBox="${x} ${y} ${width} ${height}" role="img" aria-label="Map around ${esc(city.name)}"><image href="/games/pandemic/world.svg" width="1280" height="650"/><circle cx="${cx}" cy="${cy}" r="8" fill="${colors[city.color]}" stroke="white" stroke-width="3"/></svg>`;
  }
  function infectionCard(city){
    return `<article class="pandemic-infection-card"><header>Infection <span style="--disease:${colors[city.color]}"></span></header>${infectionMap(city)}<strong>${esc(city.name)}</strong></article>`;
  }
  function epidemicCard(){
    return `<article class="pandemic-epidemic-card"><header>Epidemic</header><ol><li><strong>1 - Increase</strong><span>Move the infection rate marker forward 1 space.</span></li><li><strong>2 - Infect</strong><span>Draw the bottom card from the Infection Deck and put 3 cubes on that city. Discard that card.</span></li><li><strong>3 - Intensify</strong><span>Shuffle the cards in the Infection Discard Pile and put them on top of the Infection Deck.</span></li></ol></article>`;
  }
  function cardMarkup(card,{button=true,index=0,stored=false,thumbnail=false,inspect=thumbnail}={}){
    const location=atlasLocation(card);
    const body=`<span class="pandemic-card-kind">${stored?'Stored event':card.kind==='event'?'Event':card.kind==='epidemic'?'Epidemic':card.color}</span><strong>${esc(card.name)}</strong><span class="pandemic-card-art" aria-hidden="true">${card.kind==='event'?'✦':card.kind==='epidemic'?'☣':'◎'}</span>${card.kind==='city'?`<small>${card.population.toLocaleString()}</small>`:''}`;
    const face=card.kind==='event'?eventFace(card):location?atlasFace(card,location):body;
    const classes=`pandemic-card ${thumbnail?'pandemic-opponent-card face-up':''} ${card.kind}${location?` pandemic-atlas-card atlas-${card.color}`:''}`;
    return button?`<button class="${classes}" data-p-action="${inspect?'inspect-card':'card'}" data-card-id="${card.id}" style="--disease:${colors[card.color]||'#89e4d4'};--card-index:${index}" aria-label="${inspect?'Zoom in on ':''}${esc(card.name)} card">${face}</button>`:`<div class="${classes}" style="--disease:${colors[card.color]||'#89e4d4'}">${face}</div>`;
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
    return `<button data-p-action="disease" data-color="${color}" data-metric="${color}" class="pandemic-cure ${g.cures[color]?'cured':''}" style="--disease:${colors[color]}" aria-label="${color}: ${status}, ${count} cubes remaining"><span class="pandemic-supply-pieces" aria-hidden="true"><span class="pandemic-vial ${g.cures[color]?'found':''} ${g.eradicated[color]?'eradicated':''}"><i></i></span><span class="pandemic-cube-grid">${Array.from({length:24},(_,i)=>`<i data-piece="supply-${color}-${i}" class="pandemic-supply-cube ${i<count?'in-supply':''}"></i>`).join('')}</span></span><small>${count}</small></button>`;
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
        <div class="pandemic-station-grid" aria-hidden="true">${Array.from({length:6},(_,i)=>`<svg data-piece="station-supply-${i}" viewBox="0 0 16 16" class="${i<stationsLeft?'in-supply':''}"><path d="M2 7 8 2l6 5h-2v7H9v-4H7v4H4V7z"/></svg>`).join('')}</div>
        <small>Research stations left <strong>${stationsLeft}</strong></small>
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
    return `<div class="pandemic-discard ${kind} ${card?'has-card':''}" data-pile="${kind}-discard" data-top="${card?.id||''}" style="--disease:${colors[card?.color]||'#84d9c5'}">
      ${card?`${face}<small class="pandemic-discard-count" aria-hidden="true">${cards.length}</small>`:'<span>Empty</span>'}
      ${card?`<button data-p-action="inspect-discard" data-kind="${kind}" data-card-id="${card.id}" aria-label="${name} discard, ${esc(card.name)} on top, ${cards.length} cards"></button>`:''}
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
    const {steps,scale,elapsed}=game.setup;
    if(setupClock?.id!==game.id)setupClock={id:game.id,start:performance.now()-elapsed};
    const time=(performance.now()-setupClock.start)/scale;
    let start=0;
    for(const [index,step] of steps.entries()){
      const end=start+step.duration;
      if(time<end||index===steps.length-1){
        if(time<end&&index<steps.length-1)setupTimer=setTimeout(()=>ctx&&render(ctx),Math.max(1,(end-time)*scale));
        return {...step,index,elapsed:time-start,scale};
      }
      start=end;
    }
  }
  function setupBoard(game,frame){
    const cubes=Object.fromEntries(data.cities.map(({id})=>[id,{blue:0,yellow:0,black:0,red:0}]));
    const supply={blue:24,yellow:24,black:24,red:24};
    const discards=[];
    const completed=game.setup.steps.slice(0,frame.index+1);
    for(const step of completed){
      if(step.kind==='infection-cubes'){
        const color=C(step.city).color;
        cubes[step.city][color]=step.cubes;
        supply[color]-=step.cubes;
      }
      if(step.kind==='infection-discard')discards.push(game.infectionDiscard.find(card=>card.id===step.city));
    }
    const revealed=discards.length+(frame.kind==='infection-reveal'||frame.kind==='infection-cubes'?1:0);
    const stock=game.setup.pileSizes.reduce((sum,n)=>sum+n,0);
    const stacked=frame.kind==='first-player'?game.playerDeckCount:frame.kind==='stack'?
      game.setup.pileSizes.slice(0,frame.pile).reduce((sum,n)=>sum+n+1,0):0;
    const playerDeckCount=['prepare','deal'].includes(frame.kind)?stock+game.players.reduce((sum,p)=>sum+p.count,0):
      ['pawns','station','outbreak-marker','infection-marker','infection-reveal','infection-cubes','infection-discard','epidemics'].includes(frame.kind)?stock:stacked;
    const preparing=frame.kind==='prepare',showPawns=!['prepare','deal'].includes(frame.kind);
    return {...game,cubes,supply,showPawns,
      showOutbreakMarker:completed.some(step=>step.kind==='outbreak-marker'),
      showInfectionMarker:completed.some(step=>step.kind==='infection-marker'),
      hand:preparing?[]:game.hand,
      players:preparing?game.players.map(p=>({...p,count:0,hand:p.hand?[]:undefined})):game.players,
      stations:!showPawns||frame.kind==='pawns'?[]:game.stations,
      infectionDiscard:discards,infectionDeckCount:48-revealed,playerDeckCount};
  }
  function setupStatus(game,frame){
    const place=frame.city&&C(frame.city).name;
    const first=game.players.find(p=>p.id===game.actorId);
    const highest=game.options.openHands&&first.hand.filter(card=>card.kind==='city').sort((a,b)=>b.population-a.population)[0];
    switch(frame.kind){
      case 'prepare':return ['Set up Pandemic','The table is empty. The starting hands come first.'];
      case 'pawns':return ['Place the pawns','Everyone starts in Atlanta.'];
      case 'deal':return ['Deal starting hands','One card per player, clockwise.'];
      case 'station':return ['Set up Atlanta','Place the starting research station.'];
      case 'outbreak-marker':return ['Place the outbreak token','Start at 0 outbreaks.'];
      case 'infection-marker':return ['Place the infection rate token','Start on the first circle, at an infection rate of 2.'];
      case 'infection-reveal':return [`Draw an infection card`,place];
      case 'infection-cubes':return [`Infect ${place}`,`Place ${frame.cubes} ${C(frame.city).color} ${frame.cubes===1?'cube':'cubes'}.`];
      case 'infection-discard':return ['Discard the infection card',place];
      case 'epidemics':return [`${game.options.difficulty} Epidemic cards`,'One for each player-card pile.'];
      case 'split':return [`Deal the player cards into ${game.options.difficulty} piles`,'Divide the remaining blue-backed cards as evenly as possible.'];
      case 'shuffle':return [`Shuffle an Epidemic into pile ${frame.pile+1}`,'Keep the other piles separate.'];
      case 'stack':return [`Stack pile ${frame.pile+1} of ${game.options.difficulty}`,'Stack the shuffled piles to form the player deck.'];
      case 'first-player':return [`${first.name} starts`,highest?`${highest.name} has the highest population at ${highest.population.toLocaleString()}.`:'They hold the city card with the highest population.'];
    }
  }
  const setupChecklist=[
    ['Prepare board',['prepare']],
    ['Deal hands',['deal']],
    ['Place pawns',['pawns']],
    ['Place station',['station']],
    ['Set tracks',['outbreak-marker','infection-marker']],
    ['Seed cities',['infection-reveal','infection-cubes','infection-discard']],
    ['Build deck',['epidemics','split','shuffle','stack']],
    ['First player',['first-player']]
  ];
  function checklistMarkup(game,g,frame){
    const guidance=mapAction||travelSelecting?'Select a highlighted destination on the map.':phaseText();
    const phase=g.turnPhase||g.phase;
    const actor=player(g.actorId);
    let rows,current,title,detail;
    if(frame){
      rows=setupChecklist.map(([label,kinds])=>({
        label,
        progress:kinds.includes('infection-discard')?`${g.infectionDiscard.length}/9`:''
      }));
      current=setupChecklist.findIndex(([,kinds])=>kinds.includes(frame.kind));
      [title,detail]=setupStatus(game,frame);
    }else{
      current=phase==='actions'?0:phase==='infection'?2:1;
      const drawn=g.cardsDrawn??(current===2||phase.startsWith('epidemic-')?2:0);
      rows=[
        {label:'Take actions',progress:`${g.actionsTaken??4-g.actionsLeft}/4`},
        {label:'Draw cards',progress:`${drawn}/2`},
        {label:g.quietNight?'Skip infections':'Infect cities',progress:g.quietNight?'':`${current===2?g.infectionRate-g.infectionsRemaining:0}/${g.infectionRate}`}
      ];
      title=guidance;
      detail=g.log[0];
    }
    return `<aside class="pandemic-checklist" aria-label="${frame?'Setup checklist':'Turn checklist'}">
      <header><span>${frame?'Setup phase':'Play phase'}</span>${frame?'':`<strong>${g.actorId===ctx.state.selfId?'Your turn':`${esc(actor.name)}&#8217;s turn`}</strong>`}</header>
      <ol>${rows.map(({label,progress},i)=>{
        const complete=i<current||(g.finished&&i===1&&g.cardsDrawn===2);
        const active=i===current&&!g.finished;
        return `<li data-state="${complete?'complete':active?'current':'pending'}" ${active?'aria-current="step"':''}><span>${esc(label)}</span>${progress?`<b>${progress}</b>`:''}</li>`;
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
  }
  function fitSetupCard(page){
    const card=page.querySelector('[data-setup-focus]');
    if(!card)return;
    const area=ctx.rect(page),deck=relativeRect(page.querySelector('[data-pile="infection"]'),area);
    if(!deck)return;
    const pair=relativeRect(page.querySelector('[data-pile-pair="infection"]'),area);
    const left=ctx.handOnly?deck.x-deck.w/2:pair.x-pair.w/2-deck.w-8;
    const top=ctx.handOnly?deck.y-deck.h*1.5-8:deck.y-deck.h/2;
    Object.assign(card.style,{width:`${deck.w}px`,height:`${deck.h}px`,left:`${Math.max(0,left)}px`,top:`${Math.max(0,top)}px`});
  }
  function setupMarkup(game,frame){
    if(!frame)return '';
    const deckStage=['epidemics','split','shuffle','stack'].includes(frame.kind);
    return `${frame.kind==='infection-reveal'||frame.kind==='infection-cubes'?`<div class="pandemic-setup-infection" data-setup-focus>${infectionCard(C(frame.city))}</div>`:''}
      ${deckStage?`<aside class="pandemic-setup-deck">
        <div class="pandemic-setup-epidemics">${game.setup.pileSizes.map((_,i)=>`<div data-setup-epidemic="${i}" class="${frame.kind==='stack'||(frame.kind==='shuffle'&&i<frame.pile)?'used':''}">${epidemicCard()}</div>`).join('')}</div>
        ${frame.kind==='epidemics'?'':`<div class="pandemic-setup-stacks"><div class="pandemic-setup-blue ${frame.kind==='split'?'':'used'}" data-setup-blue aria-label="Remaining player cards"><span class="pandemic-card-back player"></span><strong>${frame.kind==='split'?game.setup.pileSizes.reduce((sum,n)=>sum+n,0):0}</strong></div>
        <div class="pandemic-setup-piles">${game.setup.pileSizes.map((count,i)=>`<div data-setup-pile="${i}" class="${frame.kind==='stack'&&i<frame.pile?'used':''}">
          <span class="pandemic-card-back player"></span><small>${frame.kind==='shuffle'&&i<frame.pile||frame.kind==='stack'?count+1:count} cards</small></div>`).join('')}</div></div>`}
      </aside>`:''}`;
  }
  function animateSetup(page,frame,game,before,cards,pieces){
    const {scale}=frame,area=ctx.rect(page),duration=ms=>ms*scale;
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
      const el=document.createElement('div');
      el.className='p-flight pandemic-setup-flight';
      el.setAttribute('aria-hidden','true');
      el.innerHTML=html;
      const width=Math.max(start.w,end.w);
      el.style.width=`${width}px`;
      page.append(el);
      const pose=r=>`translate(${r.x-width/2}px,${r.y-width*.7}px) scale(${r.w/width},${r.h/(width*1.4)})`;
      const animation=el.animate([{transform:pose(start)},{transform:pose(end)}],
        {duration:duration(ms),delay:duration(delay),easing:'ease-in-out',fill:'forwards'});
      if(discard){
        el.dataset.discard='infection';
        el.dataset.cardId=discard;
        el.previousDiscard=before?.infectionDiscard||[];
        syncDiscards(page);
      }
      animation.onfinish=animation.oncancel=()=>{
        const current=el.parentElement;
        el.remove();
        if(discard&&current?.isConnected)syncDiscards(current);
        if(current?.isConnected)onLand?.();
      };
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
      animateArrivals(page,deal,'deal',frame.interval*scale,360*scale,order=>setDrawCount(game.playerDeckCount-order-1),frame.elapsed*scale);
    }
    if(frame.kind==='infection-reveal'){
      const focus=page.querySelector('[data-setup-focus]');
      focus.animate([{visibility:'hidden'},{visibility:'hidden'}],{duration:duration(580)});
      fly(infectionCard(C(frame.city)),point('[data-pile="infection"]'),point('[data-setup-focus]'),580);
    }
    if(frame.kind==='infection-discard'){
      fly(infectionCard(C(frame.city)),cards?.setupFocus,point('[data-pile="infection-discard"]'),560,0,frame.city);
    }
    if(frame.kind==='pawns'||frame.kind==='station'||frame.kind==='infection-cubes'){
      const prior=setupBoard(game,{...game.setup.steps[frame.index-1],index:frame.index-1});
      animatePieces(page,before?.id===game.id?before:prior,game,pieces||piecePositions(page),scale,frame.interval);
    }
    if(frame.kind==='split'){
      const stock=point('[data-setup-blue]');
      const stockSize=game.setup.pileSizes.reduce((sum,n)=>sum+n,0);
      let dealt=0;
      game.setup.pileSizes.forEach((count,i)=>{
        const pile=page.querySelector(`[data-setup-pile="${i}"]`);
        const end=relativeRect(pile.querySelector('.pandemic-card-back'),area);
        pile.querySelector('small').textContent='0 cards';
        pile.animate([{visibility:'hidden'},{visibility:'hidden'}],{duration:duration(dealt*frame.interval+165)});
        for(let card=0;card<count;card++){
          const index=dealt++;
          fly(back,stock,end,165,index*frame.interval,null,()=>{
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
        {duration:duration(570),delay:duration(570)});
    }
    if(frame.kind==='stack'){
      const pile=page.querySelector(`[data-setup-pile="${frame.pile}"]`);
      const start=relativeRect(pile.querySelector('.pandemic-card-back'),area);
      pile.classList.add('used');
      fly(back,start,point('[data-pile="player"]'),570,0,null,()=>setDrawCount(game.playerDeckCount+game.setup.pileSizes[frame.pile]+1));
    }
  }
  function expandedHandMarkup(g){
    const player=g.players.find(p=>p.id===expandedHandId);
    if(!player?.hand)return '';
    return `<aside id="pandemic-expanded-hand" class="pandemic-expanded-hand" data-hand-owner="${player.id}" aria-label="${esc(player.name)}&#8217;s hand">${player.hand.length?
      player.hand.map(card=>cardMarkup(card,{inspect:true})).join(''):'<span>No cards</span>'}</aside>`;
  }
  function fitExpandedHand(page,hand){
    if(!hand)return;
    const area=ctx.rect(page);
    const seat=page.querySelector(`[data-player-id="${CSS.escape(hand.dataset.handOwner)}"]`);
    const origin=relativeRect(seat?.querySelector('.pandemic-opponent-hand'),area)||relativeRect(seat,area);
    if(!origin)return;
    const right=origin.x>area.w/2;
    const edge=right?origin.x-origin.w/2-8:origin.x+origin.w/2+8;
    const available=Math.max(1,right?edge-8:area.w-edge-8);
    const count=Math.max(1,hand.querySelectorAll('.pandemic-card').length),gap=5;
    const preferred=Math.min(152,area.h*.45);
    const cardWidth=Math.min(available,Math.max(Math.min(78,preferred),(available-gap*(count-1))/count),preferred);
    const width=Math.min(available,count*cardWidth+(count-1)*gap);
    const height=cardWidth*1.4;
    const top=Math.max(4,Math.min(origin.y-height/2,area.h-height-4));
    Object.assign(hand.style,{left:`${right?edge-width:edge}px`,top:`${top}px`,width:`${width}px`});
    hand.style.setProperty('--expanded-card-width',`${cardWidth}px`);
  }
  function moveExpandedHand(page,hand,closing){
    const area=ctx.rect(page),seat=page.querySelector(`[data-player-id="${CSS.escape(hand.dataset.handOwner)}"]`);
    const mini=seat?.querySelector('.pandemic-opponent-hand');
    const fallback=relativeRect(mini,area)||relativeRect(seat,area);
    const cards=[...hand.querySelectorAll('.pandemic-card')];
    if(!fallback||!cards.length){if(closing)hand.remove();return;}
    const overflow=hand.scrollWidth>hand.clientWidth+1;
    if(!overflow)hand.classList.add('unclipped');
    const animations=cards.map(card=>{
      const from=relativeRect(mini?.querySelector(`[data-card-id="${CSS.escape(card.dataset.cardId)}"]`),area)||fallback;
      const to=relativeRect(card,area);
      const compact=`translate(${from.x-to.x}px,${from.y-to.y}px) scale(${from.w/to.w},${from.h/to.h})`;
      const frames=[{transform:compact,opacity:0},{transform:'none',opacity:1}];
      return card.animate(closing?frames.reverse():frames,{duration:closing?220:300,easing:'ease-out',fill:'both'});
    });
    Promise.allSettled(animations.map(animation=>animation.finished)).then(()=>{
      if(closing)hand.remove();
      else {hand.classList.remove('unclipped');animations.forEach(animation=>animation.cancel());}
    });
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
  function fitDeckPiles(page){
    if(ctx.handOnly)return;
    const area=ctx.rect(page);
    const regularWidth=ctx.rect(page.querySelector('.pandemic-own-role'))?.w||Math.min(132,area.h*.2);
    const metrics=relativeRect(page.querySelector('.pandemic-metrics'),area);
    for(const pair of page.querySelectorAll('[data-pile-pair]')){
      const anchor=relativeRect(page.querySelector(`[data-pile-anchor="${pair.dataset.pilePair}"]`),area);
      if(!anchor)continue;
      const bottom=anchor.y+anchor.h/2;
      let top=anchor.y-anchor.h/2;
      if(pair.dataset.pilePair==='infection'&&metrics&&top<metrics.y+metrics.h/2){
        top=Math.max(top,Math.min(bottom-12,metrics.y+metrics.h/2+4));
      }
      const width=Math.min(regularWidth,(bottom-top)/1.4,(anchor.w-6)/2);
      Object.assign(pair.style,{left:`${anchor.x}px`,top:`${(top+bottom)/2}px`});
      pair.style.setProperty('--deck-w',`${width}px`);
    }
  }
  function opponentMarkup(g,seat,showTurn){
    const gp=g.players.find(p=>p.id===seat.id),role=R(gp.role);
    return `<div class="pandemic-opponent ${showTurn&&g.actorId===seat.id&&!g.finished?'active':''}" data-player-id="${seat.id}">
      <button class="pandemic-player-info" data-p-action="player" data-id="${seat.id}" ${gp.hand?`aria-expanded="${expandedHandId===seat.id}"`:''} data-piece="pawn-seat-${seat.id}">
        <strong>${esc(seat.name)}</strong>${ctx.avatar(seat,ctx.state.players.indexOf(seat))}
        <span class="pandemic-role-tag" style="--pawn:${role.color}">${role.name}</span><small>${C(gp.city).name}</small>
      </button>
      <div class="pandemic-opponent-hand" style="--mini-gaps:${Math.max(1,gp.count-1)}" aria-label="${gp.count} cards">
        <span class="pandemic-opponent-count" aria-hidden="true">${gp.count}</span>${gp.hand?gp.hand.map(card=>cardMarkup(card,{thumbnail:true})).join(''):Array.from({length:gp.count},()=>'<span class="pandemic-opponent-card"></span>').join('')}
      </div>
      ${ctx.host&&!seat.connected&&!seat.bot?`<button data-action="replace" data-id="${seat.id}" class="pandemic-replace">Replace with bot</button>`:''}
    </div>`;
  }
  function sideRails(g,others,showTurn,actions){
    const seat=index=>others[index]?opponentMarkup(g,others[index],showTurn):'<div class="pandemic-empty-seat" aria-hidden="true"></div>';
    return `<div class="pandemic-opponents ${g.options.openHands?'open-hands':''}">
      <div class="pandemic-side-rail left">${seat(0)}${seat(3)}</div>
      <div class="pandemic-side-rail right">${seat(1)}${seat(2)}${actions}</div>
    </div>`;
  }
  function render(context){
    const before=renderedGame;
    ctx=context;if(!data){ctx.app.innerHTML='<div class="loading">Preparing the world map…</div>';load().then(()=>{if(ctx)render(ctx);}).catch(error=>ctx?.toast(error.message));return;}
    const game=ctx.state.game,frame=setupFrame(game),g=frame?setupBoard(game,frame):game;
    const self=g.players.find(p=>p.id===ctx.state.selfId),role=self&&R(self.role),newGame=gameId!==g.id;
    const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const setupChanged=frame&&(newGame||lastSetupStep!==frame.index);
    const moving=!newGame&&before&&!before.setup&&!frame&&before.activity!==g.activity&&!reduceMotion;
    const from=(moving||setupChanged)&&!newGame&&before&&!reduceMotion?cardPositions(before):null;
    const piecesBefore=(moving||setupChanged)&&!newGame&&before&&!reduceMotion?piecePositions(ctx.app.querySelector('.pandemic-page')):null;
    if(newGame){gameId=g.id;city=self?.city||'atlanta';forecastKey='';selectedCard=null;travelSelecting=false;rolePreview=false;inspectedCard=null;mapAction=null;actionPanel=null;expandedHandId=null;}
    if(frame||ctx.handOnly||!g.players.some(p=>p.id===expandedHandId&&p.hand))expandedHandId=null;
    const previousHand=ctx.app.querySelector('#pandemic-expanded-hand');
    const handScroll=previousHand?.scrollLeft||0;
    const closingHands=[...ctx.app.querySelectorAll('.pandemic-expanded-hand.closing')];
    if(selectedCard&&!g.hand.some(card=>card.id===selectedCard)&&self?.storedEvent?.id!==selectedCard){selectedCard=null;travelSelecting=false;}
    if(travelSelecting&&!cardFlights(g,selectedCard).length)travelSelecting=false;
    if(mapAction&&!mapMoves(g).length)mapAction=null;
    if(inspectedCard&&!inspectedFace(g))inspectedCard=null;
    if(before?.id===g.id&&before.activity!==g.activity)actionPanel=null;
    const seats=ctx.state.players,selfIndex=seats.findIndex(p=>p.id===ctx.state.selfId);
    const others=selfIndex<0?seats:[...seats.slice(selfIndex+1),...seats.slice(0,selfIndex)];
    const canStep=g.legal.some(a=>a.type==='continue'),showTurn=!frame||frame.kind==='first-player',ownTurn=!!self&&showTurn&&g.actorId===self.id&&!g.finished;
    const needsAction=ownTurn&&g.phase==='actions'&&g.actionsLeft>0&&!g.pendingConsent&&!g.forecast&&!selectedCard&&!rolePreview&&!inspectedCard&&!actionPanel&&!mapAction;
    const flights=[...ctx.app.querySelectorAll('.p-flight,.pandemic-piece-flight')];
    const metricChanges=moving?changedMetrics(before,g):[];
    const focusedMetrics=!newGame&&!ctx.handOnly&&!setupChanged&&!reduceMotion&&!metricChanges.length
      ? [...ctx.app.querySelectorAll('.pandemic-metric-focus')] : [];
    const turnControl=mapAction||travelSelecting?'<button data-p-action="cancel-travel">Cancel</button>':
      !g.finished&&!g.pendingConsent&&!g.forecast&&canStep?`<button data-p-action="continue">${nextLabel()}</button>`:'';
    const status=turnControl?`<div class="pandemic-turn">${turnControl}</div>`:'';
    const actions=`<aside class="pandemic-actions"><button data-p-action="actions" class="${needsAction?'pandemic-action-ready':''}" aria-label="Game actions">Action</button><button data-p-action="decks">Deck</button>${ctx.reactionPicker()}</aside>`;
    renderedGame=g;lastSetupStep=frame?.index;
    ctx.app.innerHTML=`<section class="pandemic-page ${!self?'pandemic-spectating':ctx.handOnly?'pandemic-hand-mode':'pandemic-board'} ${g.finished?'pandemic-finished':''} ${frame?'pandemic-setting-up':''} ${travelSelecting||mapAction?'pandemic-travel-mode':''} ${travelSelecting&&selectedCard?'pandemic-card-travel-mode':''}">
      ${ctx.handOnly?actions:sideRails(g,others,showTurn,actions)}
      ${metricsMarkup(g)}
      ${deckPiles(g)}
      <div class="pandemic-map-frame">${mapMarkup(g)}${!ctx.handOnly?status:''}</div>
      ${checklistMarkup(game,g,frame)}
      ${ctx.handOnly?status:''}
      ${expandedHandMarkup(g)}
      ${self?`<footer class="pandemic-hand-area ${ownTurn?'active':''}"><div class="pandemic-hand" aria-label="Your Pandemic cards">${g.hand.map((card,index)=>cardMarkup(card,{index})).join('')}${self.storedEvent?cardMarkup(self.storedEvent,{index:g.hand.length,stored:true}):''}</div><button class="pandemic-own-role" data-piece="pawn-seat-${self.id}" data-p-action="role" aria-label="View ${esc(role.name)} character card">${roleCard(role)}</button></footer>`:''}
      ${!frame&&g.phase==='epidemic-intensify'?`<aside class="pandemic-epidemic-display" aria-label="Epidemic card">${epidemicCard()}</aside>`:''}${inspectedCard?cardPreview(inspectedCard.id):rolePreview&&self?`<aside class="pandemic-card-preview pandemic-role-preview" aria-label="Selected character card">${roleCard(role)}</aside>`:selectedCard?cardPreview(selectedCard):''}${pendingMarkup(g)}${forecastMarkup(g)}${g.finished?ctx.resultWindow(`<h1>${g.won?'Humanity wins!':'The outbreak wins'}</h1>`):''}
      ${actionPanel?`<aside class="pandemic-inline-panel" aria-label="Game action options"><button class="pandemic-panel-close" data-p-action="close-panel" aria-label="Close action options">&#215;</button>${actionPanel}</aside>`:''}
      ${setupMarkup(game,frame)}
      ${ctx.state.supportsSetup?'':setupServerNotice()}
    </section>`;
    const page=ctx.app.querySelector('.pandemic-page');
    if(!newGame)page.append(...flights.filter(flight=>frame||!flight.classList.contains('pandemic-setup-flight')));
    page.append(...focusedMetrics);
    syncMetricFocus(page);
    syncDiscards(page);
    bindMap();
    const expandedHand=page.querySelector('#pandemic-expanded-hand');
    const fitBoard=()=>{fitHand();fitDeckPiles(page);fitExpandedHand(page,expandedHand);fitChecklist(page);fitSetupCard(page);};
    fitBoard();
    if(!newGame&&!reduceMotion&&!ctx.handOnly){
      page.append(...closingHands);
      if(previousHand&&previousHand.dataset.handOwner!==expandedHandId){
        previousHand.removeAttribute('id');
        previousHand.classList.add('closing');
        previousHand.inert=true;
        previousHand.setAttribute('aria-hidden','true');
        page.append(previousHand);
        previousHand.scrollLeft=handScroll;
        moveExpandedHand(page,previousHand,true);
      }
      if(expandedHand&&previousHand?.dataset.handOwner!==expandedHandId)moveExpandedHand(page,expandedHand,false);
    }
    if(expandedHand&&previousHand?.dataset.handOwner===expandedHandId)expandedHand.scrollLeft=handScroll;
    resizeObserver?.disconnect();
    resizeObserver=new ResizeObserver(fitBoard);
    resizeObserver.observe(page);
    resizeObserver.observe(page.querySelector('.pandemic-map'));
    syncArrivals(page);
    if(frame){
      for(const child of page.children){
        if(!child.matches('.pandemic-checklist,.pandemic-setup-deck,.pandemic-setup-infection'))child.inert=true;
      }
      if(setupChanged&&!reduceMotion)animateSetup(page,frame,g,before,from,piecesBefore);
    }else if(moving){
      animateChanges(before,g,from);
      animatePieces(page,before,g,piecesBefore,1,45,metricChanges);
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
    fitHand();
    for(const hand of page.querySelectorAll('.pandemic-opponent-hand')){
      const count=hand.querySelectorAll('.pandemic-opponent-card:not(.p-arriving)').length;
      hand.style.setProperty('--mini-gaps',Math.max(1,count-1));
      hand.querySelector('.pandemic-opponent-count').textContent=count;
      hand.setAttribute('aria-label',`${count} cards`);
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
  }
  function relativeRect(element,area){
    const r=ctx.rect(element);
    return r?{x:r.x-area.x+r.w/2,y:r.y-area.y+r.h/2,w:r.w,h:r.h}:null;
  }
  function animateArrivals(page,arrivals,kind,interval=300,duration=interval,onLand,elapsed=0){
    if(!arrivals.length)return;
    const area=ctx.rect(page),start=relativeRect(page.querySelector('[data-pile="player"]'),area);
    if(!start)return;
    const targets=arrivals.map(({player,index},order)=>{
      const card=player.hand?.[index];
      return {player,index,card,order,target:arrivalCard(page,player.id,index,card?.id)};
    }).filter(({order})=>order*interval+duration>elapsed);
    for(const {target} of targets)target?.classList.add('p-arriving');
    // Measure each landing with only the cards dealt up to that point in the hand.
    targets.forEach(({player,index,card,target,order})=>{
      if(!target)return;
      target.classList.remove('p-arriving');
      fitHand();
      const end=relativeRect(target,area);
      if(!end)return;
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
      animation.onfinish=animation.oncancel=()=>{
        const currentPage=flight.parentElement;
        if(!currentPage?.isConnected)return;
        const hand=arrivalHand(currentPage,player.id),handArea=ctx.rect(currentPage);
        const existing=[...(hand?.querySelectorAll(':is(.pandemic-card,.pandemic-opponent-card):not(.p-arriving)')||[])];
        const before=existing.map(item=>relativeRect(item,handArea));
        flight.remove();
        syncArrivals(currentPage);
        onLand?.(order);
        existing.forEach((item,i)=>{
          const after=relativeRect(item,handArea);
          if(before[i]&&after&&(before[i].x!==after.x||before[i].y!==after.y)){
            item.animate([{translate:`${before[i].x-after.x}px ${before[i].y-after.y}px`},{translate:'0px 0px'}],{duration:180,easing:'ease-out'});
          }
        });
      };
    });
    syncArrivals(page);
  }
  // Work only with the receiving client's public view. Hidden hands contribute
  // counts and a destination, never the identity of a privately drawn card.
  function cardPositions(g){
    const area=ctx.rect(ctx.app.querySelector('.pandemic-page'));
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
    return {area,center,piles,hands,cards,setupFocus:point('[data-setup-focus]')};
  }
  function animateChanges(old,g,from){
    const page=ctx.app.querySelector('.pandemic-page'),to=cardPositions(g);
    const width=Math.min(156,to.area.h*.34);
    const previousActor=old.players.find(p=>p.id===old.actorId),actor=g.players.find(p=>p.id===old.actorId);
    const drawn=old.phase==='draw'?Array.from({length:Math.max(0,actor.count-previousActor.count)},(_,i)=>({
      player:actor,index:previousActor.count+i
    })):[];
    animateArrivals(page,drawn,'draw',65,260);
    const drawnIds=new Set(drawn.map(({player,index})=>player.hand?.[index]?.id));
    let sequence=0;
    function fly(html,start,end,kind,discard,cardId){
      const el=document.createElement('div');
      el.className='p-flight';el.dataset.motion=kind;el.inert=true;
      el.setAttribute('aria-hidden','true');el.innerHTML=html;
      el.style.width=width+'px';page.append(el);
      const pose=(r,angle,scale)=>`translate(${r.x-width/2}px,${r.y-width*.7}px) rotate(${angle}deg) scale(${scale})`;
      const midpoint={x:to.area.w*.5+(sequence%3-1)*width*.55,y:to.area.h*.43};
      const direct=kind==='play';
      const frames=direct?[
        {transform:pose(start,0,Math.min(1,(start.w||40)/width))},
        {transform:pose(end,0,Math.min(1,(end.w||30)/width))}
      ]:[
        {transform:pose(start,-8,Math.min(1,(start.w||40)/width)),opacity:.2},
        {transform:pose(midpoint,3,1),opacity:1,offset:.4},
        {transform:pose(midpoint,0,1),opacity:1,offset:.62},
        {transform:pose(end,0,Math.min(1,(end.w||30)/width)),opacity:.15}
      ];
      const animation=el.animate(frames,{duration:direct?620:860,delay:sequence++*105,easing:'ease-in-out',fill:'both'});
      if(discard){
        el.dataset.discard=discard;
        el.dataset.cardId=cardId;
        el.previousDiscard=old[`${discard}Discard`];
        syncDiscards(page);
      }
      animation.onfinish=animation.oncancel=()=>{
        const current=el.parentElement;
        el.remove();
        if(discard&&current?.isConnected)syncDiscards(current);
      };
    }
    const hiddenLoss=old.players.find(p=>!p.hand&&player(p.id).count<p.count);
    const hiddenGains=g.players.filter(p=>!p.hand&&old.players.find(q=>q.id===p.id).count<p.count);
    for(const [id,dest] of to.cards){
      const src=from.cards.get(id);
      if(src?.zone===dest.zone||drawnIds.has(id))continue;
      const start=src?.rect||from.hands[hiddenLoss?.id]||from.piles.player;
      const discard=dest.zone==='discard';
      const motion=discard?'play':dest.zone==='removed'?'remove':src||hiddenLoss?'transfer':'draw';
      fly(dest.card.kind==='epidemic'?epidemicCard():cardMarkup(dest.card,{button:false}),start,dest.rect,motion,discard?'player':null,id);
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
      for(let i=0;i<Math.min(4,old.infectionDiscard.length);i++)fly('<span class="pandemic-card-back infection"></span>',from.piles['infection-discard'],to.piles.infection,'intensify');
    }
    for(const id of g.removedInfections.slice(old.removedInfections.length)){
      fly(infectionCard(C(id)),from.piles['infection-discard'],{...to.center,y:-width},'remove');
    }
    if(!!old.forecast!==!!g.forecast){
      const peek=g.forecast||old.forecast;
      for(const card of peek.cards||[])fly(infectionCard(C(card.id)),g.forecast?from.piles.infection:from.center,g.forecast?to.center:to.piles.infection,'forecast');
    }
  }
  function piecePositions(page){
    const area=ctx.rect(page);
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
  function focusMetrics(page,old,g,area,changed){
    if(!changed.length||page.classList.contains('pandemic-hand-mode'))return;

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
    const zoom=Math.min(3.2,(area.w-28)/width,(area.h-36)/(height+22));
    const centerY=area.h/2;
    const from=new Map(),to=new Map();
    let left=(area.w-width*zoom)/2;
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
    return {from,to,approach,play(lastLanding,scale){
      const rest=Math.max(lastLanding,approach+350)+(g.setup?55:150);
      const duration=rest+retreat;
      for(const {panel,before,after,pose} of panels){
        before.animate([{visibility:'hidden'}],{delay:approach*scale,duration:0,fill:'forwards'});
        after.animate([{visibility:'visible'}],{delay:approach*scale,duration:0,fill:'forwards'});
        const motion=panel.animate([
          {transform:'none',easing:'ease-out'},
          {transform:pose,offset:approach/duration},
          {transform:pose,offset:rest/duration,easing:'ease-in'},
          {transform:'none'}
        ],{duration:duration*scale});
        motion.onfinish=()=>{
          const current=panel.parentElement;
          panel.remove();
          if(current?.isConnected)syncMetricFocus(current);
        };
      }
    }};
  }
  function animatePieces(page,old,g,from,scale=1,cubeInterval=45,changes=changedMetrics(old,g)){
    const area=ctx.rect(page),to=piecePositions(page),focus=focusMetrics(page,old,g,area,changes);
    let sequence=0,lastLanding=0;
    function move(kind,source,target,color,delay=0){
      const focusOrigin=focus?.from.get(source),focusDestination=focus?.to.get(target);
      const previous=focusOrigin||from.get(source),end=focusDestination||to.get(target);
      if(!previous||!end||(previous.x===end.x&&previous.y===end.y))return;
      const focused=focusOrigin||focusDestination||(focus&&kind==='station');
      if(focused)delay+=focus.approach;
      const ongoing=page.querySelector(`.pandemic-piece-flight[data-target="${source}"]`);
      const origin=focusOrigin||relativeRect(ongoing,area)||previous;
      const start=source.startsWith('pawn-seat-')?{...origin,w:end.w,h:end.h}:origin;
      if(ongoing){
        ongoing.remove();
        ongoing.getAnimations().forEach(animation=>animation.cancel());
        if(!focused)delay=0;
      }
      const flight=document.createElement('div');
      flight.className=`pandemic-piece-flight ${kind}`;
      flight.dataset.target=target;
      flight.style.setProperty('--piece-color',color);
      flight.setAttribute('aria-hidden','true');
      if(kind==='station')flight.innerHTML='<svg viewBox="0 0 16 16"><path d="M2 7 8 2l6 5h-2v7H9v-4H7v4H4V7z"/></svg>';
      if(kind==='pawn')flight.innerHTML='<svg viewBox="-6 -7 12 15"><path d="M-6 8-4 0a5 5 0 1 1 8 0l2 8Z"/></svg>';
      const size=Math.max(12,start.w,end.w);
      flight.style.width=flight.style.height=`${size}px`;
      page.append(flight);
      const pose=(r,w,h)=>`translate(${r.x-size/2}px,${r.y-size/2}px) scale(${w/size},${h/size})`;
      const middle={x:(start.x+end.x)/2,y:(start.y+end.y)/2};
      if(focusOrigin)flight.style.visibility='hidden';
      const animation=flight.animate([
        {transform:pose(start,start.w,start.h),visibility:'visible'},
        {transform:pose(middle,size,size),visibility:'visible'},
        {transform:pose(end,end.w,end.h),visibility:'visible'}
      ],{duration:520*scale,delay:delay*scale,easing:'ease-in-out',fill:focusOrigin?'forwards':'both'});
      if(focused)lastLanding=Math.max(lastLanding,delay+520);
      const finish=()=>{
        const currentPage=flight.parentElement;
        flight.remove();
        if(currentPage?.isConnected&&!currentPage.querySelector(`.pandemic-piece-flight[data-target="${target}"]`)){
          arrivalPieces(currentPage,target).forEach(piece=>piece.classList.remove('p-piece-arriving'));
        }
      };
      animation.onfinish=()=>{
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
          move('cube',`supply-${color}-${--used[color]}`,`cube-${id}-${color}-${i}`,colors[color],sequence++*cubeInterval);
        }
        for(let i=after;i<before;i++){
          move('cube',`cube-${id}-${color}-${i}`,`supply-${color}-${--returned[color]}`,colors[color],sequence++*cubeInterval);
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
      g.players.forEach((p,i)=>{
        const placing=old.showPawns===false&&g.showPawns;
        move('pawn',placing?`pawn-seat-${p.id}`:`pawn-${p.id}`,`pawn-${p.id}`,R(p.role).color,placing?i*560:0);
      });
      if(old.outbreaks!==g.outbreaks)move('marker','outbreak','outbreak',g.outbreaks>=6?'#ff8989':'#f8cf94');
      if(old.infectionRateIndex!==g.infectionRateIndex)move('marker','infection-rate','infection-rate','#85df79');
    }
    syncPieceArrivals(page);
    focus?.play(lastLanding,scale);
  }
  function fitHand(){
    const hand=ctx?.app.querySelector('.pandemic-hand');
    if(!hand)return;
    const cards=hand.querySelectorAll('.pandemic-card:not(.p-arriving)');
    if(!cards.length)return;
    const width=parseFloat(getComputedStyle(cards[0]).width);
    const step=cards.length>1?Math.max(0,Math.min(width+9,(hand.clientWidth-width-1)/(cards.length-1))):width;
    hand.style.setProperty('--pandemic-hand-step',`${step}px`);
  }
  function cardFlights(g,id){
    return g.legal.filter(a=>a.cardId===id&&a.pawnId===ctx.state.selfId&&['direct-flight','charter-flight','operations-flight'].includes(a.type));
  }
  function travelDestinations(g){
    const destinations=new Map();
    for(const move of cardFlights(g,selectedCard)){
      if(!destinations.has(move.city)||destinations.get(move.city).type==='operations-flight'){
        destinations.set(move.city,move);
      }
    }
    return destinations;
  }
  function mapMoves(g){
    return g.legal.filter(move=>move.type===mapAction?.type&&move.city&&
      (!mapAction.cardId||move.cardId===mapAction.cardId)&&(!mapAction.pawnId||move.pawnId===mapAction.pawnId));
  }
  function selectOnMap(type,cardId,pawnId){
    actionPanel=null;selectedCard=null;rolePreview=false;inspectedCard=null;travelSelecting=false;
    mapAction={type,cardId,pawnId};
    return ctx.handOnly?ctx.showBoard():render(ctx);
  }
  function inspectedFace(g){
    if(inspectedCard.kind)return g[`${inspectedCard.kind}Discard`].find(card=>card.id===inspectedCard.id);
    return g.players.find(p=>p.id===inspectedCard.ownerId)?.hand?.find(card=>card.id===inspectedCard.id);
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
  function mapRoutes(points){
    const width=1280, edgeLabelWidth=120, routes=[];
    for(const from of data.cities){
      for(const id of from.neighbors){
        if(from.id>=id)continue;
        const to=C(id), a=points.get(from.id), b=points.get(id);
        if(Math.abs(a.x-b.x)<=width/2){
          routes.push(`<path d="M${a.x},${a.y}L${b.x},${b.y}"/>`);
          continue;
        }
        const [left,right]=a.x<b.x?[a,b]:[b,a];
        const [leftCity,rightCity]=a.x<b.x?[from,to]:[to,from];
        // Interpolate where the shortest route crosses the shared map edge.
        const y=left.y+(right.y-left.y)*left.x/(left.x+width-right.x);
        routes.push(`<g class="pandemic-wrap-route" role="img" aria-label="${esc(leftCity.name)} to ${esc(rightCity.name)} across the Pacific">
          <path class="sea-route" d="M${left.x},${left.y}L${edgeLabelWidth},${y}H0M${width},${y}H${width-edgeLabelWidth}L${right.x},${right.y}"/>
          <text x="8" y="${y-5}">To ${esc(rightCity.name)}</text>
          <text x="8" y="${y+12}">From ${esc(leftCity.name)}</text>
          <text x="${width-8}" y="${y-5}" text-anchor="end">To ${esc(leftCity.name)}</text>
          <text x="${width-8}" y="${y+12}" text-anchor="end">From ${esc(rightCity.name)}</text>
        </g>`);
      }
    }
    return routes.join('');
  }
  function mapMarkup(g){
    const destinations=mapAction?new Set(mapMoves(g).map(move=>move.city)):travelSelecting?travelDestinations(g):null;
    const points=new Map(data.cities.map(({id})=>{
      const position=boardPositions[id];
      return [id,position?{x:position[0],y:position[1]}:pin(id)];
    }));
    // The shorter phone map has more clear space just west of its East Asian cities.
    const infectionSpace=document.body.classList.contains('phone-device')
      ? 'x="880" y="98" width="145" height="137"' : 'x="838" y="61" width="263" height="120"';
    return `<svg class="pandemic-map" viewBox="0 0 1280 650" preserveAspectRatio="none" aria-label="World map with 48 cities" role="group"><image href="/games/pandemic/world.svg" width="1280" height="650"/><rect data-checklist-anchor x="18" y="448" width="316" height="196" fill="none" pointer-events="none" aria-hidden="true"/><rect data-pile-anchor="infection" ${infectionSpace} fill="none" pointer-events="none" aria-hidden="true"/><rect data-pile-anchor="player" x="775" y="416" width="245" height="184" fill="none" pointer-events="none" aria-hidden="true"/><g class="pandemic-routes">${mapRoutes(points)}</g>${data.cities.map(c=>{
      const {x,y}=points.get(c.id),eligible=destinations?.has(c.id);
      const [labelX,labelY,anchor='middle']=labelPositions[c.id]||[0,-18];
      const occupants=g.showPawns===false?[]:g.players.filter(p=>p.city===c.id),cubes=Object.keys(colors).flatMap(color=>Array.from({length:g.cubes[c.id][color]},(_,index)=>({color,index})));
      const cubeRowSize=6;
      const cubeMarkup=cubes.map(({color,index},i)=>{
        const row=Math.floor(i/cubeRowSize),count=Math.min(cubeRowSize,cubes.length-row*cubeRowSize);
        const x=(i%cubeRowSize-(count-1)/2)*7-3;
        return `<rect data-piece="cube-${c.id}-${color}-${index}" x="${x}" y="${17+row*8}" width="6" height="6" rx="1" fill="${colors[color]}"/>`;
      }).join('');
      return `<g class="pandemic-city-node ${c.id===city?'selected':''} ${eligible?'travel-destination':''}" transform="translate(${x} ${y})" ${destinations&&!eligible?'aria-hidden="true"':'role="button" tabindex="0"'} data-p-action="city" data-city="${c.id}" aria-label="${c.name}, ${cubes.length} disease cubes"><circle class="city-hit" r="22"/><circle class="city-ring" r="12"/><circle class="city-dot" r="7" fill="${colors[c.color]}"/><text class="pandemic-city-name" x="${labelX}" y="${labelY}" text-anchor="${anchor}">${esc(c.name)}</text>${g.stations.includes(c.id)?`<path data-piece="station-${c.id}" class="research-station" d="M-19 10v-12l-7-6-7 6v12h14m-9-1V3h4v6"/>`:''}<g class="city-cubes">${cubeMarkup}</g>${occupants.map((p,i)=>`<g class="map-pawn" data-pawn="${p.id}" transform="translate(${i*17-(occupants.length-1)*8.5} -37)"><path data-piece="pawn-${p.id}" d="M-6 8-4 0a5 5 0 1 1 8 0l2 8Z" fill="${R(p.role).color}"/><title>${esc(p.name)} · ${R(p.role).name}</title></g>`).join('')}</g>`;
    }).join('')}</svg>`;
  }
  function bindMap(){
    const svg=ctx.app.querySelector('svg.pandemic-map');
    svg.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)&&e.target.matches('[data-city]')){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));}});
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
    const who=a.pawnId&&a.pawnId!==ctx.state.selfId?`${player(a.pawnId).name} → `:'';
    if(a.type==='event')return a.cardId==='airlift'?`${player(a.pawnId).name} → ${C(a.city).name}`:a.cardId==='government-grant'?`${C(a.city).name}${a.replaceStationId?` · move station from ${C(a.replaceStationId).name}`:''}`:a.city?C(a.city).name:E(a.cardId).name;
    if(a.type==='share-give')return `${C(a.cardId).name} → ${player(a.playerId).name}`;
    if(a.type==='share-take')return `Request from ${player(a.playerId).name}`;
    if(a.type==='discard'||a.type==='recover-event')return (C(a.cardId)||E(a.cardId)).name;
    return `${names[a.type]||a.type}${a.city?` · ${who}${C(a.city).name}`:''}${a.color?` · ${a.color}`:''}${a.replaceStationId?` · relocate ${C(a.replaceStationId).name}`:''}${a.cardId?` · discard ${(C(a.cardId)||E(a.cardId)).name}`:''}`;
  }
  function showActionPanel(html){
    inspectedCard=null;selectedCard=null;rolePreview=false;actionPanel=html;render(ctx);
  }
  function actionList(title,list){
    moves=list;showActionPanel(`<h2>${esc(title)}</h2>${list.length>12?'<input id="pandemic-action-search" aria-label="Filter actions" placeholder="City or player name">':''}<div class="pandemic-action-list">${list.map((a,i)=>`<button data-p-action="execute" data-index="${i}">${esc(label(a))}</button>`).join('')||'<p>No available actions.</p>'}</div>`);
  }
  function actionMenu(){
    const legal=ctx.state.game.legal;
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
    showActionPanel(`<h2>Actions</h2><div class="pandemic-reference-card">${groups.map(([type,title,description])=>`<button data-p-action="action-group" data-type="${type}" ${legal.some(a=>type==='share'?a.type.startsWith('share-'):a.type===type)?'':'disabled'}><strong>${title}</strong><span>${description}</span></button>`).join('')}</div>
      <div class="pandemic-action-list">${extra.map(type=>`<button data-p-action="action-group" data-type="${type}">${names[type]||'Discard a card'}</button>`).join('')}${legal.some(a=>a.type==='end-turn')?'<button data-p-action="end-turn">End actions</button>':''}${legal.some(a=>a.type==='continue')?`<button data-p-action="continue">${nextLabel()}</button>`:''}</div>`);
  }
  function curePicker(color){
    const g=ctx.state.game,p=player(ctx.state.selfId),n=p.role==='scientist'?4:5,cards=g.hand.filter(c=>c.color===color);
    showActionPanel(`<h2>Cure ${color}</h2><p>Choose ${n} city cards.</p><div class="pandemic-cure-picker">${cards.map(c=>`<label><input type="checkbox" data-cure-card="${c.id}">${esc(c.name)}</label>`).join('')}</div><button class="button dark" data-p-action="cure-confirm" data-color="${color}">Discover cure</button>`);
  }
  function cardPreview(id){
    const g=ctx.state.game,p=player(ctx.state.selfId),card=inspectedCard?inspectedFace(g):g.hand.find(c=>c.id===id)||(p?.storedEvent?.id===id?p.storedEvent:null);
    if(!card)return '';
    if(inspectedCard)return `<aside class="pandemic-card-preview" aria-label="Selected card">${inspectedCard.kind?discardFace(inspectedCard.kind,card):cardMarkup(card,{button:false})}</aside>`;
    const travel=travelSelecting
      ? `<div class="pandemic-travel-destinations" aria-label="Travel destinations">${[...travelDestinations(g).keys()].sort((a,b)=>C(a).name.localeCompare(C(b).name)).map(city=>`<button data-p-action="travel-destination" data-city="${city}">${esc(C(city).name)}</button>`).join('')}</div>`
      : cardFlights(g,id).length?`<button data-p-action="card-moves" style="--travel-color:${colors[card.color]}">Use for travel</button>`:'';
    return `<aside class="pandemic-card-preview" aria-label="Selected card">${cardMarkup(card,{button:false})}<div class="pandemic-preview-actions">${g.legal.some(a=>a.type==='event'&&a.cardId===id)?`<button data-p-action="event-options" data-card-id="${id}">Play event</button>`:''}${travel}${g.legal.some(a=>a.type==='discard'&&a.cardId===id)?`<button data-p-action="discard" data-card-id="${id}">Discard</button>`:''}</div></aside>`;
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
    const g=ctx.state.game,cityExample=C(city),infectionExample=C(g.infectionDiscard.at(-1)?.id)||cityExample;
    const cityCard={...cityExample,kind:'city'};
    ctx.openModal(`<h2 id="modal-title">Decks</h2><div class="pandemic-deck-details pandemic-deck-gallery">
      <section><h3>Location cards</h3><div class="pandemic-gallery-examples"><figure>${cardMarkup(cityCard,{button:false})}<figcaption>${esc(cityExample.name)}</figcaption></figure><figure>${infectionCard(infectionExample)}<figcaption>${esc(infectionExample.name)}</figcaption></figure><figure>${epidemicCard()}</figure></div></section>
      <section><h3>Player discard &middot; ${g.playerDiscard.length}</h3><div class="p-discard-list">${g.playerDiscard.slice().reverse().map(c=>cardMarkup(c,{button:false})).join('')}</div></section>
      <section><h3>Infection discard &middot; ${g.infectionDiscard.length}</h3><div class="p-discard-list">${g.infectionDiscard.slice().reverse().map(c=>infectionCard(C(c.id))).join('')}</div></section>
      <section><h3>Character cards</h3><div class="pandemic-gallery-roles">${data.roles.map(role=>roleCard(role)).join('')}</div></section>
      <section><h3>Event cards</h3><div class="pandemic-gallery-events">${data.events.map(event=>`<figure>${cardMarkup(event,{button:false})}</figure>`).join('')}</div></section>

    </div>`);
  }
  async function send(move){
    if(busy||!move)return;busy=true;
    try{selectedCard=null;travelSelecting=false;inspectedCard=null;mapAction=null;actionPanel=null;expandedHandId=null;if(move.city&&move.pawnId===ctx.state.selfId)city=move.city;await ctx.request('move',move);ctx?.sound(move.type==='discard'?'discard':move.type==='continue'?'deal':'play');ctx?.closeModal();}catch(error){if(ctx){render(ctx);ctx.toast(error.message);}}finally{busy=false;}
  }
  document.addEventListener('click',event=>{
    if(!ctx||ctx.state.gameId!=='pandemic')return;
    const destination=event.target.closest('[data-p-action=city],[data-p-action=travel-destination]');
    if(mapAction&&destination){
      const matches=mapMoves(ctx.state.game).filter(move=>move.city===destination.dataset.city);
      if(matches.length===1)return send(matches[0]);
      if(matches.length>1){mapAction=null;return actionList(`Move to ${C(destination.dataset.city).name}`,matches);}
      return;
    }
    if(travelSelecting&&destination)return send(travelDestinations(ctx.state.game).get(destination.dataset.city));
    const dismissHand=expandedHandId&&!event.target.closest('.pandemic-expanded-hand,.pandemic-card-preview,[data-p-action=player]');
    const dismissCard=(selectedCard||rolePreview||inspectedCard)&&!event.target.closest('.pandemic-card-preview,[data-p-action=card],[data-p-action=role],[data-p-action=inspect-card],[data-p-action=inspect-discard]');
    if(dismissHand||dismissCard){
      if(dismissHand)expandedHandId=null;
      if(dismissCard){selectedCard=null;travelSelecting=false;rolePreview=false;inspectedCard=null;}
      render(ctx);
    }
    const button=event.target.closest('[data-p-action]');if(!button||button.disabled)return;
    const action=button.dataset.pAction,g=ctx.state.game,legal=g.legal;
    if(action==='city'){
      city=button.dataset.city;render(ctx);
      const c=C(city);
      return showActionPanel(`<h2>${esc(c.name)}</h2><p>${g.stations.includes(city)?'Research station &middot; ':''}${Object.entries(g.cubes[city]).filter(([,n])=>n).map(([color,n])=>n+' '+color).join(', ')||'No cubes'}</p>${infectionCard(c)}`);
    }
    if(action==='cancel-travel'){mapAction=null;travelSelecting=false;return render(ctx);}
    if(action==='close-panel'){actionPanel=null;return render(ctx);}
    if(action==='actions'){mapAction=null;inspectedCard=null;return actionMenu();}if(action==='decks')return decks();
    if(action==='role'){selectedCard=null;inspectedCard=null;actionPanel=null;mapAction=null;travelSelecting=false;rolePreview=!rolePreview;ctx.sound('page');return render(ctx);}

    if(action==='inspect-card'){
      const owner=player(button.closest('[data-hand-owner]')?.dataset.handOwner||button.closest('[data-player-id]')?.dataset.playerId);
      const card=owner?.hand?.find(card=>card.id===button.dataset.cardId);
      if(card){
        ctx.sound('page');
        inspectedCard={ownerId:owner.id,id:card.id};selectedCard=null;rolePreview=false;actionPanel=null;mapAction=null;travelSelecting=false;
        return render(ctx);
      }
      return;
    }
    if(action==='player'){
      const p=player(button.dataset.id),r=R(p.role);
      if(p.hand){
        expandedHandId=expandedHandId===p.id?null:p.id;
        selectedCard=null;inspectedCard=null;rolePreview=false;actionPanel=null;mapAction=null;travelSelecting=false;
        ctx.sound('page');
        render(ctx);
        if(event.detail===0){
          const target=ctx.app.querySelector('#pandemic-expanded-hand button')||
            ctx.app.querySelector(`[data-player-id="${CSS.escape(p.id)}"] .pandemic-player-info`);
          target?.focus({preventScroll:true});
        }
        return;
      }
      return showActionPanel(`<h2>${esc(p.name)} · ${r.name}</h2>${roleCard(r)}<p>${C(p.city).name}</p><p>Private hand</p>`);
    }
    if(action==='disease'){const color=button.dataset.color;return showActionPanel(`<h2>${color[0].toUpperCase()+color.slice(1)} disease</h2><p>${g.eradicated[color]?'Eradicated: no new cubes will be added.':g.cures[color]?'Cured: one treatment removes this color from a city.':'Not cured yet.'}</p><p>${g.supply[color]} cubes in supply · ${24-g.supply[color]} on the map</p>`);}
    if(action==='card'){travelSelecting=false;inspectedCard=null;actionPanel=null;mapAction=null;rolePreview=false;selectedCard=selectedCard===button.dataset.cardId?null:button.dataset.cardId;ctx.sound('page');return render(ctx);}
    if(action==='inspect-discard'){
      const {kind,cardId}=button.dataset;
      inspectedCard=inspectedCard?.kind===kind&&inspectedCard.id===cardId?null:{kind,id:cardId};
      selectedCard=null;rolePreview=false;actionPanel=null;mapAction=null;travelSelecting=false;
      if(inspectedCard)ctx.sound('page');
      return render(ctx);
    }
    if(action==='action-group'){
      if(['drive','direct-flight','charter-flight','shuttle-flight','dispatch','operations-flight'].includes(button.dataset.type)){
        return selectOnMap(button.dataset.type);
      }
      if(button.dataset.type==='share')return actionList('Share knowledge',legal.filter(a=>a.type.startsWith('share-')));
      if(button.dataset.type==='cure')return showActionPanel(`<h2>Discover a cure</h2><div class="pandemic-action-list">${[...new Set(legal.filter(a=>a.type==='cure').map(a=>a.color))].map(color=>`<button data-p-action="cure-color" data-color="${color}">${color}</button>`).join('')}</div>`);
      return actionList(names[button.dataset.type]||'Discard',legal.filter(a=>a.type===button.dataset.type));
    }
    if(action==='cure-color')return curePicker(button.dataset.color);
    if(action==='cure-confirm')return send({type:'cure',color:button.dataset.color,cardIds:[...document.querySelectorAll('[data-cure-card]:checked')].map(el=>el.dataset.cureCard)});
    if(action==='execute')return send(moves[+button.dataset.index]);
    if(action==='event-options'){
      if(button.dataset.cardId==='airlift')return showActionPanel(`<h2>Airlift · choose a player</h2><div class="pandemic-action-list">${g.players.map(p=>`<button data-p-action="airlift-player" data-id="${p.id}">${esc(p.name)} · ${C(p.city).name}</button>`).join('')}</div>`);
      const list=legal.filter(a=>a.type==='event'&&a.cardId===button.dataset.cardId);if(list.length===1)return send(list[0]);return actionList(E(button.dataset.cardId).name,list);
    }
    if(action==='airlift-player')return selectOnMap('event','airlift',button.dataset.id);
    if(action==='card-moves'){
      travelSelecting=true;
      return ctx.handOnly?ctx.showBoard():render(ctx);
    }
    if(['continue','end-turn','decline','cancel-request'].includes(action))return send({type:action});
    if(action==='discard')return send({type:'discard',cardId:button.dataset.cardId});
    if(action==='accept')return send({type:'accept',...(button.dataset.cardId?{cardId:button.dataset.cardId}:{})});
    if(action==='forecast-up'||action==='forecast-down'){
      const i=+button.dataset.index,j=action==='forecast-up'?i-1:i+1;[forecastOrder[i],forecastOrder[j]]=[forecastOrder[j],forecastOrder[i]];return render(ctx);
    }
    if(action==='forecast-confirm')return send({type:'forecast-order',order:[...forecastOrder]});
  });
  document.addEventListener('keydown',event=>{if(ctx&&event.key==='Escape'&&(selectedCard||rolePreview||inspectedCard||mapAction||actionPanel||expandedHandId)){if(!inspectedCard)expandedHandId=null;selectedCard=null;travelSelecting=false;rolePreview=false;inspectedCard=null;mapAction=null;actionPanel=null;render(ctx);}});
  document.addEventListener('input',event=>{if(event.target.id==='pandemic-action-search'){const q=event.target.value.toLowerCase(),selector='.pandemic-action-list button';document.querySelectorAll(selector).forEach(b=>b.hidden=!b.textContent.toLowerCase().includes(q));}});
  function help(){return `<h2 id="modal-title">Pandemic</h2><ul class="quick-rules"><li>Work together to discover all four cures. Eight outbreaks, exhausted cubes or an empty player deck cause a team loss.</li><li>Use up to four actions: move, treat, build a station, share a city card or discover a cure.</li><li>Drive along routes. Direct flights spend the destination card; charter flights spend your current city card. Shuttle between stations.</li><li>At a station, spend five city cards of one color for its cure; Scientists need four. A cured color treats completely in one action.</li><li>Share a matching city card with someone in your city, with their agreement. Researchers may give any city card.</li><li>After actions, draw two player cards, resolve epidemics, discard to seven, then infect cities. Use Continue to resolve each step.</li><li>Events cost no action and can be used on other turns. Epidemic intensification and each infection have separate event windows.</li><li>Select a city on the map to inspect it. Actions lists every legal move, including role abilities.</li></ul><p class="pandemic-credits">Unofficial implementation with original graphics and wording. Pandemic was designed by Matt Leacock; Pandemic and Z-Man Games are trademarks of their respective owners. Not affiliated with or sponsored by the publisher. <a href="https://cdn.svc.asmodee.net/production-zman/uploads/2024/09/Pandemic_Rulebook.pdf" target="_blank" rel="noopener">Official base-game rulebook</a>. Geography: public-domain Natural Earth data.</p><button class="button dark full" data-action="close">Close</button>`;}
  return {setupServerNotice,render,unmount,tileArt,lobbyOptions,help};
})();
