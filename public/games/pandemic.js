/* Original UI/artwork for an unofficial implementation of the base-game mechanics. */
window.PandemicGame=(()=>{
  let ctx=null,data=null,loading=null,gameId=null,city='atlanta',view={x:0,y:0,w:1280,h:650},moves=[],busy=false,resizeObserver,forecastOrder=[],forecastKey='',selectedCard=null,rolePreview=false,ignoreClick=0;
  const colors={blue:'#58a6ff',yellow:'#f4cd53',black:'#b8c2ca',red:'#ff707d'};
  const names={drive:'Drive / ferry','direct-flight':'Direct flight','charter-flight':'Charter flight','shuttle-flight':'Shuttle flight',dispatch:'Meet another pawn','operations-flight':'Operations flight',treat:'Treat disease',build:'Build station',cure:'Discover cure','share-give':'Give a city card','share-take':'Request a city card','recover-event':'Recover an event'};
  const load=()=>loading||=(fetch('/games/pandemic/data.json').then(r=>{if(!r.ok)throw new Error('Could not load the map.');return r.json();}).then(value=>{data=value;return value;}));
  const C=id=>data.cities.find(c=>c.id===id),R=id=>data.roles.find(r=>r.id===id),E=id=>data.events.find(e=>e.id===id);
  const atlasLocation=card=>card.kind==='city'&&card.color==='blue'?data.blueAtlas?.locations[card.id]:null;
  const player=id=>ctx.state.game.players.find(p=>p.id===id),seat=id=>ctx.state.players.find(p=>p.id===id),esc=value=>ctx.esc(value);
  function unmount(){resizeObserver?.disconnect();ctx=null;gameId=null;selectedCard=null;rolePreview=false;}
  function tileArt(){return '<div class="pandemic-art" aria-hidden="true"><img src="/games/pandemic/world.svg" alt=""><span class="pandemic-art-orbit"></span><span class="pandemic-art-mark">✚</span><i></i><i></i><i></i></div>';}
  function lobbyOptions(state,host){return `<label class="pandemic-difficulty">Difficulty<select id="pandemic-difficulty" ${!host?'disabled':''}><option value="4" ${state.options.difficulty===4?'selected':''}>Introductory · 4 epidemics</option><option value="5" ${state.options.difficulty===5?'selected':''}>Standard · 5 epidemics</option><option value="6" ${state.options.difficulty===6?'selected':''}>Heroic · 6 epidemics</option></select></label><label><input id="pandemic-open-hands" type="checkbox" ${state.options.openHands?'checked':''} ${!host?'disabled':''}>Open hands</label>`;}
  function atlasFace(card,location){
    const country=data.blueAtlas.countries[location.country];
    // Use the same equirectangular plot as the template, in its native 1060 × 1484 coordinates.
    const x=Math.round(72+940*(location.longitude+180)/360);
    const y=Math.round(445+600*(83-location.latitude)/145);
    const edge=17;
    const guides=`M 72 ${y+edge} H ${x-edge} V ${y-edge} H ${x+edge} M 1012 ${y-edge} H ${x+edge} V ${y+edge} H ${x-edge}`;
    return `<span class="pandemic-atlas-heading${card.name.length>11?' atlas-heading-long':''}"><strong>${esc(card.name)}</strong><span>${esc(country.name)}</span></span>
      <img class="pandemic-atlas-flag" src="/games/pandemic/flags/${location.country}.png" alt="" draggable="false">
      <svg class="pandemic-atlas-marker" viewBox="0 0 1060 1484" preserveAspectRatio="none" aria-hidden="true">
        <path d="${guides}"/><circle cx="${x}" cy="${y}" r="6"/>
      </svg>
      <span class="pandemic-atlas-stats">
        <span><small>Population</small><b>${country.population.toLocaleString('en-US')}</b></span>
        <span><small>People / km²</small><b>${country.density.toLocaleString('en-US')}</b></span>
      </span>`;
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
  function infectionCard(city){
    const width=400,height=230,x=Math.max(0,Math.min(1280-width,city.x-width/2)),y=Math.max(0,Math.min(650-height,city.y-height/2));
    return `<article class="pandemic-infection-card"><header>Infection <span style="--disease:${colors[city.color]}"></span></header><svg viewBox="${x} ${y} ${width} ${height}" role="img" aria-label="Map around ${esc(city.name)}"><image href="/games/pandemic/world.svg" width="1280" height="650"/><circle cx="${city.x}" cy="${city.y}" r="8" fill="${colors[city.color]}" stroke="white" stroke-width="3"/></svg><strong>${esc(city.name)}</strong></article>`;
  }
  function epidemicCard(){
    return `<article class="pandemic-epidemic-card"><header>Epidemic</header><ol><li><strong>1 - Increase</strong><span>Move the infection rate marker forward 1 space.</span></li><li><strong>2 - Infect</strong><span>Draw the bottom card from the Infection Deck and put 3 cubes on that city. Discard that card.</span></li><li><strong>3 - Intensify</strong><span>Shuffle the cards in the Infection Discard Pile and put them on top of the Infection Deck.</span></li></ol></article>`;
  }
  function cardMarkup(card,{button=true,index=0,stored=false}={}){
    const location=atlasLocation(card);
    const body=`<span class="pandemic-card-kind">${stored?'Stored event':card.kind==='event'?'Event':card.kind==='epidemic'?'Epidemic':card.color}</span><strong>${esc(card.name)}</strong><span class="pandemic-card-art" aria-hidden="true">${card.kind==='event'?'✦':card.kind==='epidemic'?'☣':'◎'}</span>${card.kind==='city'?`<small>${card.population.toLocaleString()}</small>`:''}`;
    const face=card.kind==='event'?eventFace(card):location?atlasFace(card,location):body;
    const classes=`pandemic-card ${card.kind}${location?' pandemic-atlas-card':''}`;
    return button?`<button class="${classes}" data-p-action="card" data-card-id="${card.id}" style="--disease:${colors[card.color]||'#89e4d4'};--card-index:${index}" aria-label="${esc(card.name)} card">${face}</button>`:`<div class="${classes}" style="--disease:${colors[card.color]||'#89e4d4'}">${face}</div>`;
  }
  function phaseText(){
    const g=ctx.state.game,actor=player(g.actorId),name=g.actorId===ctx.state.selfId?'You':actor.name;
    if(g.finished)return g.won?'All four cures discovered':g.reason;
    if(g.forecast)return `${player(g.forecast.ownerId).name} is checking the forecast`;
    if(g.pendingConsent)return `${player(g.pendingConsent.ownerId).name}: agreement requested`;
    if(g.phase==='discard')return `${player(g.overflowId).name}: discard to seven cards`;
    return {actions:`${name} · ${g.actionsLeft} action${g.actionsLeft===1?'':'s'} left`,draw:`${name} · draw two cards`,'epidemic-intensify':'Epidemic · events may be played before intensifying','epidemic-next':'Resolve the second epidemic',infection:`${name} · ${g.infectionsRemaining} infection${g.infectionsRemaining===1?'':'s'} remaining`}[g.phase]||'';
  }
  function nextLabel(){return {draw:'Draw 2 cards','epidemic-intensify':'Intensify','epidemic-next':'Next epidemic',infection:ctx.state.game.quietNight?'Continue':'Infect city'}[ctx.state.game.phase]||'Continue';}
  function render(context){
    ctx=context;if(!data){ctx.app.innerHTML='<div class="loading">Preparing the world map…</div>';load().then(()=>{if(ctx)render(ctx);}).catch(error=>ctx?.toast(error.message));return;}
    const g=ctx.state.game,self=player(ctx.state.selfId),role=self&&R(self.role),newGame=gameId!==g.id;
    if(newGame){gameId=g.id;city=self?.city||'atlanta';view={x:0,y:0,w:1280,h:650};forecastKey='';selectedCard=null;rolePreview=false;}
    if(selectedCard&&!g.hand.some(card=>card.id===selectedCard)&&self?.storedEvent?.id!==selectedCard)selectedCard=null;
    const selected=C(city),others=ctx.state.players.filter(p=>p.id!==ctx.state.selfId),canStep=g.legal.some(a=>a.type==='continue');
    ctx.app.innerHTML=`<section class="pandemic-page ${!self?'pandemic-spectating':ctx.handOnly?'pandemic-hand-mode':'pandemic-board'} ${g.finished?'pandemic-finished':''}">
      <div class="pandemic-opponents" style="--opponent-count:${Math.max(1,others.length)}">${others.map(p=>{const gp=player(p.id),r=R(gp.role);return `<div class="pandemic-opponent ${g.actorId===p.id&&!g.finished?'active':''}" data-player-id="${p.id}"><button class="pandemic-player-info" data-p-action="player" data-id="${p.id}"><strong>${esc(p.name)}</strong>${ctx.avatar(p,ctx.state.players.indexOf(p))}<span class="pandemic-role-tag" style="--pawn:${r.color}">${r.name}</span><small>${C(gp.city).name}</small></button><div class="pandemic-opponent-hand" aria-label="${gp.count} cards"><span class="pandemic-opponent-count" aria-hidden="true">${gp.count}</span>${Array.from({length:gp.count},()=>'<span class="pandemic-opponent-card"></span>').join('')}</div>${ctx.host&&!p.connected&&!p.bot?`<button data-action="replace" data-id="${p.id}" class="pandemic-replace">Replace with bot</button>`:''}</div>`;}).join('')}</div>
      <div class="pandemic-metrics"><div class="pandemic-cures">${Object.keys(colors).map(color=>`<button data-p-action="disease" data-color="${color}" class="pandemic-cure ${g.cures[color]?'cured':''}" style="--disease:${colors[color]}" aria-label="${color}: ${g.eradicated[color]?'eradicated':g.cures[color]?'cured':'uncured'}, ${g.supply[color]} cubes remaining"><span class="pandemic-vial ${g.cures[color]?'found':''} ${g.eradicated[color]?'eradicated':''}" aria-hidden="true"><i></i></span><small>${g.eradicated[color]?'Eradicated':g.cures[color]?'Cured':'Uncured'}</small></button>`).join('')}</div><span class="pandemic-track ${g.outbreaks>=6?'danger':''}"><b>${g.outbreaks}/8</b><small>Outbreaks</small></span><span class="pandemic-track"><b>${g.infectionRate}</b><small>Infection rate</small></span>${g.quietNight?'<span class="pandemic-quiet" title="The next infection step is skipped">☾</span>':''}</div>
      <div class="pandemic-board-decks">${[['Player',g.playerDeckCount,'player'],['Infection',g.infectionDeckCount,'infection']].map(([name,count,kind])=>`<button data-p-action="decks" class="pandemic-deck-count" aria-label="${name} deck, ${count} cards"><span class="pandemic-card-back ${kind}" aria-hidden="true"><i></i></span><span class="pile-count">${count}</span></button>`).join('')}</div>
      <div class="pandemic-map-frame">${mapMarkup(g)}<div class="pandemic-map-tools"><button data-p-action="zoom-out" aria-label="Zoom map out">−</button><button data-p-action="fit" aria-label="Fit world map">◎</button><button data-p-action="zoom-in" aria-label="Zoom map in">+</button></div></div>
      <aside class="pandemic-city"><strong style="--disease:${colors[selected.color]}">${esc(selected.name)}</strong><div class="pandemic-city-cubes">${Object.keys(colors).filter(c=>g.cubes[city][c]).map(c=>`<span style="--disease:${colors[c]}">■ ${g.cubes[city][c]}</span>`).join('')||'<span>Clear</span>'}</div><small>${g.stations.includes(city)?'⌂ Research station':''}</small><button data-p-action="city-moves" ${g.legal.some(a=>a.city===city&&a.pawnId===self?.id&&a.type!=='event')?'':'disabled'}>Travel here</button>${self?.city===city?'<button data-p-action="actions">Actions here</button>':''}</aside>
      <aside class="pandemic-actions"><button data-p-action="actions" aria-label="Game actions">✚</button><button data-p-action="decks" aria-label="View decks and discards">▤</button>${ctx.reactionPicker()}</aside>
      <div class="pandemic-turn ${g.actorId===ctx.state.selfId?'your-turn':''}" role="status"><span class="pandemic-status-text">${esc(phaseText())}<small>${esc(g.log[0]||'')}</small></span>${!g.finished&&!g.pendingConsent&&!g.forecast?canStep?`<button data-p-action="continue">${nextLabel()}</button>`:g.legal.some(a=>a.type==='end-turn')?'<button data-p-action="end-turn">End actions</button>':'':''}</div>
      ${self?`<footer class="pandemic-hand-area"><button class="pandemic-own-role" data-p-action="role" aria-label="View ${esc(role.name)} character card">${roleCard(role)}</button><div class="pandemic-hand" aria-label="Your Pandemic cards">${g.hand.map((card,index)=>cardMarkup(card,{index})).join('')}${self.storedEvent?cardMarkup(self.storedEvent,{index:g.hand.length,stored:true}):''}</div></footer>`:''}
      ${g.phase==='epidemic-intensify'?`<aside class="pandemic-epidemic-display" aria-label="Epidemic card">${epidemicCard()}</aside>`:''}${rolePreview&&self?`<aside class="pandemic-card-preview pandemic-role-preview" aria-label="Selected character card">${roleCard(role)}</aside>`:selectedCard?cardPreview(selectedCard):''}${pendingMarkup(g)}${forecastMarkup(g)}${g.finished?`<div class="pandemic-result"><h1>${g.won?'Humanity wins!':'The outbreak won'}</h1><p>${esc(g.reason)}</p>${ctx.host?'<div><button data-action="restart">Restart</button><button data-action="rematch">Go to lobby</button></div>':''}</div>`:''}
    </section>`;
    bindMap();resizeObserver?.disconnect();resizeObserver=new ResizeObserver(fitHand);resizeObserver.observe(ctx.app.querySelector('.pandemic-page'));fitHand();
  }
  function fitHand(){
    const hand=ctx?.app.querySelector('.pandemic-hand');if(!hand)return;const cards=hand.querySelectorAll('.pandemic-card');if(!cards.length)return;
    const w=cards[0].offsetWidth,step=cards.length>1?Math.max(8,Math.min(w+9,(hand.clientWidth-w-12)/(cards.length-1))):w;
    hand.style.setProperty('--pandemic-hand-step',`${step}px`);
  }
  function mapMarkup(g){
    const edges=[];for(const c of data.cities)for(const id of c.neighbors)if(c.id<id){const to=C(id);if(Math.abs(c.x-to.x)>700){const y=(c.y+to.y)/2;edges.push(`<path class="sea-route" d="M${c.x},${c.y}L${c.x<to.x?0:1280},${y}M${c.x<to.x?1280:0},${y}L${to.x},${to.y}"/>`);}else edges.push(`<path d="M${c.x},${c.y}L${to.x},${to.y}"/>`);}
    return `<svg class="pandemic-map" viewBox="${view.x} ${view.y} ${view.w} ${view.h}" aria-label="World map with 48 cities" role="group"><image href="/games/pandemic/world.svg" width="1280" height="650"/><g class="pandemic-routes">${edges.join('')}</g>${data.cities.map(c=>{
      const occupants=g.players.filter(p=>p.city===c.id),cubes=Object.keys(colors).flatMap(color=>Array.from({length:g.cubes[c.id][color]},()=>color));
      return `<g class="pandemic-city-node ${c.id===city?'selected':''}" transform="translate(${c.x} ${c.y})" role="button" tabindex="0" data-p-action="city" data-city="${c.id}" aria-label="${c.name}, ${cubes.length} disease cubes"><circle class="city-hit" r="22"/><circle class="city-ring" r="12"/><circle class="city-dot" r="7" fill="${colors[c.color]}"/><text y="-17" text-anchor="${c.x>1190?'end':c.x<130?'start':'middle'}">${c.name}</text>${g.stations.includes(c.id)?'<path class="research-station" d="M-19 10v-12l-7-6-7 6v12h14m-9-1V3h4v6"/>':''}<g class="city-cubes">${cubes.map((color,i)=>`<rect x="${(i%6)*7-17}" y="${17+Math.floor(i/6)*8}" width="6" height="6" rx="1" fill="${colors[color]}"/>`).join('')}</g>${occupants.map((p,i)=>`<g class="map-pawn" transform="translate(${i*17-(occupants.length-1)*8.5} -37)"><path d="M-6 8-4 0a5 5 0 1 1 8 0l2 8Z" fill="${R(p.role).color}"/><title>${esc(p.name)} · ${R(p.role).name}</title></g>`).join('')}</g>`;
    }).join('')}</svg>`;
  }
  function updateView(){const svg=ctx?.app.querySelector('.pandemic-map');svg?.setAttribute('viewBox',`${view.x} ${view.y} ${view.w} ${view.h}`);}
  function zoom(factor,point){
    const svg=ctx?.app.querySelector('.pandemic-map');if(!svg)return;
    const old=point?new DOMPoint(point.x,point.y).matrixTransform(svg.getScreenCTM().inverse()):null;
    const w=Math.max(260,Math.min(1600,view.w/factor)),ratio=w/view.w;
    view={x:view.x+(view.w-w)/2,y:view.y+(view.h-view.h*ratio)/2,w,h:view.h*ratio};updateView();
    if(old){const next=new DOMPoint(point.x,point.y).matrixTransform(svg.getScreenCTM().inverse());view.x+=old.x-next.x;view.y+=old.y-next.y;updateView();}
  }
  function bindMap(){
    const svg=ctx.app.querySelector('svg.pandemic-map'),points=new Map();let anchor=null,start=null,moved=false,pinch=0;
    const world=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    svg.addEventListener('pointerdown',e=>{points.set(e.pointerId,e);start=e;anchor=world(e);moved=false;if(points.size===2){const ps=[...points.values()];pinch=Math.hypot(ps[0].clientX-ps[1].clientX,ps[0].clientY-ps[1].clientY);}});
    svg.addEventListener('pointermove',e=>{
      if(!points.has(e.pointerId))return;points.set(e.pointerId,e);
      if(points.size===2){const ps=[...points.values()],distance=Math.hypot(ps[0].clientX-ps[1].clientX,ps[0].clientY-ps[1].clientY);zoom(distance/Math.max(1,pinch),{x:(ps[0].clientX+ps[1].clientX)/2,y:(ps[0].clientY+ps[1].clientY)/2});pinch=distance;moved=true;return;}
      if(!moved&&Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)<7)return;
      moved=true;svg.setPointerCapture(e.pointerId);const p=world(e);view.x+=anchor.x-p.x;view.y+=anchor.y-p.y;updateView();e.preventDefault();
    });
    const end=e=>{points.delete(e.pointerId);if(moved)ignoreClick=Date.now()+350;if(points.size===1){start=[...points.values()][0];anchor=world(start);}};
    svg.addEventListener('pointerup',end);svg.addEventListener('pointercancel',end);
    svg.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY<0?1.15:1/1.15,{x:e.clientX,y:e.clientY});},{passive:false});
    svg.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)&&e.target.matches('[data-city]')){e.preventDefault();city=e.target.dataset.city;render(ctx);}});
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
  function actionList(title,list){
    moves=list;ctx.openModal(`<h2 id="modal-title">${esc(title)}</h2>${list.length>12?'<input id="pandemic-action-search" aria-label="Filter actions" placeholder="City or player name">':''}<div class="pandemic-action-list">${list.map((a,i)=>`<button data-p-action="execute" data-index="${i}">${esc(label(a))}</button>`).join('')||'<p>No available actions.</p>'}</div>`);
  }
  function actionMenu(){
    const legal=ctx.state.game.legal;
    const descriptions={drive:'Move to a connected city.','direct-flight':'Discard the destination city card to fly there.','charter-flight':'Discard your current city card to fly to any city.','shuttle-flight':'Move between cities with research stations.',build:'Discard the current city card to build a research station.',treat:'Remove a disease cube from your city. If cured, remove all cubes of that color.','share-give':'Give a city card to a player in your city.','share-take':'Request a city card from a player in your city.',cure:'At a research station, discard five city cards of the same color to discover a cure.'};
    const standard=Object.keys(descriptions);
    const extra=Object.keys(names).filter(type=>!standard.includes(type)&&legal.some(a=>a.type===type));
    ctx.openModal(`<h2 id="modal-title">Actions</h2><div class="pandemic-reference-card">${standard.map(type=>`<button data-p-action="action-group" data-type="${type}" ${legal.some(a=>a.type===type)?'':'disabled'}><strong>${names[type]}</strong><span>${descriptions[type]}</span></button>`).join('')}</div><div class="pandemic-action-list">${extra.map(type=>`<button data-p-action="action-group" data-type="${type}">${names[type]}</button>`).join('')}${legal.some(a=>a.type==='discard')?'<button data-p-action="action-group" data-type="discard">Discard a card</button>':''}${legal.some(a=>a.type==='end-turn')?'<button data-p-action="end-turn">End actions</button>':''}${legal.some(a=>a.type==='continue')?`<button data-p-action="continue">${nextLabel()}</button>`:''}</div>`);
  }
  function curePicker(color){
    const g=ctx.state.game,p=player(ctx.state.selfId),n=p.role==='scientist'?4:5,cards=g.hand.filter(c=>c.color===color);
    ctx.openModal(`<h2 id="modal-title">Cure ${color}</h2><p>Choose ${n} city cards.</p><div class="pandemic-cure-picker">${cards.map(c=>`<label><input type="checkbox" data-cure-card="${c.id}">${esc(c.name)}</label>`).join('')}</div><button class="button dark" data-p-action="cure-confirm" data-color="${color}">Discover cure</button>`);
  }
  function cardPreview(id){
    const g=ctx.state.game,p=player(ctx.state.selfId),card=g.hand.find(c=>c.id===id)||(p?.storedEvent?.id===id?p.storedEvent:null);
    if(!card)return '';
    return `<aside class="pandemic-card-preview" aria-label="Selected card">${cardMarkup(card,{button:false})}<div class="pandemic-preview-actions">${card.kind==='event'?`<button data-p-action="event-options" data-card-id="${id}">Play event</button>`:''}${g.legal.some(a=>a.type==='direct-flight'&&a.cardId===id)?`<button data-p-action="card-moves" data-card-id="${id}">Use for travel</button>`:''}${g.legal.some(a=>a.type==='discard'&&a.cardId===id)?`<button data-p-action="discard" data-card-id="${id}">Discard</button>`:''}</div></aside>`;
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
    const g=ctx.state.game,cityExample=C('atlanta');
    const cityCard={...cityExample,kind:'city'};
    ctx.openModal(`<h2 id="modal-title">Decks</h2><div class="pandemic-deck-details pandemic-deck-gallery">
      <section><h3>Location cards</h3><div class="pandemic-gallery-examples"><figure>${cardMarkup(cityCard,{button:false})}<figcaption>Player city card</figcaption></figure><figure>${infectionCard(C(g.infectionDiscard.at(-1)?.id)||cityExample)}<figcaption>Infection city card</figcaption></figure><figure>${epidemicCard()}<figcaption>Epidemic card</figcaption></figure></div></section>
      <section><h3>Character cards</h3><div class="pandemic-gallery-roles">${data.roles.map(role=>roleCard(role)).join('')}</div></section>
      <section><h3>Event cards</h3><div class="pandemic-gallery-events">${data.events.map(event=>`<figure>${cardMarkup(event,{button:false})}<figcaption>${esc(event.name)}</figcaption></figure>`).join('')}</div></section>
      <section class="pandemic-deck-summary"><h3>Decks and discards</h3><p>Player deck: ${g.playerDeckCount} cards. Discarded: ${g.playerDiscard.map(c=>esc(c.name)).join(', ')||'None'}.</p><p>Infection deck: ${g.infectionDeckCount} cards. Discarded: ${g.infectionDiscard.map(c=>esc(c.name)).join(', ')||'None'}.</p><p>Infection rate: ${g.infectionRate}. Epidemics: ${g.infectionRateIndex}/${g.options.difficulty}.</p><p>Research stations: ${g.stations.map(id=>C(id).name).join(', ')} (${g.stations.length}/6).</p><p>Removed infection cards: ${g.removedInfections.map(id=>C(id).name).join(', ')||'None'}.</p><h3>Recent turns</h3><p>${g.log.map(esc).join('<br>')}</p></section>
    </div>`);
  }
  async function send(move){
    if(busy||!move)return;busy=true;
    try{selectedCard=null;if(move.city&&move.pawnId===ctx.state.selfId)city=move.city;await ctx.request('move',move);ctx?.sound(move.type==='discard'?'discard':move.type==='continue'?'deal':'play');ctx?.closeModal();}catch(error){ctx?.toast(error.message);}finally{busy=false;}
  }
  document.addEventListener('click',event=>{
    if(!ctx||ctx.state.gameId!=='pandemic')return;
    const button=event.target.closest('[data-p-action]');if(!button||button.disabled)return;
    const action=button.dataset.pAction,g=ctx.state.game,legal=g.legal;
    if(action==='city'){if(Date.now()<ignoreClick)return;city=button.dataset.city;return render(ctx);}
    if(action==='zoom-in'||action==='zoom-out')return zoom(action==='zoom-in'?1.35:1/1.35);
    if(action==='fit'){view={x:0,y:0,w:1280,h:650};return updateView();}
    if(action==='actions')return actionMenu();if(action==='decks')return decks();
    if(action==='role'){selectedCard=null;rolePreview=!rolePreview;ctx.sound('page');return render(ctx);}
    if(action==='city-moves')return actionList(C(city).name,legal.filter(a=>a.city===city&&a.pawnId===ctx.state.selfId&&a.type!=='event'));
    if(action==='player'){
      const p=player(button.dataset.id),r=R(p.role);return ctx.openModal(`<h2 id="modal-title">${esc(p.name)} · ${r.name}</h2>${roleCard(r)}<p>${C(p.city).name}</p>${p.hand?`<div class="pandemic-public-hand">${p.hand.map(c=>cardMarkup(c,{button:false})).join('')}</div>`:'<p>Private hand</p>'}`);
    }
    if(action==='disease'){const color=button.dataset.color;return ctx.openModal(`<h2 id="modal-title">${color[0].toUpperCase()+color.slice(1)} disease</h2><p>${g.eradicated[color]?'Eradicated: no new cubes will be added.':g.cures[color]?'Cured: one treatment removes this color from a city.':'Not cured yet.'}</p><p>${g.supply[color]} cubes in supply · ${24-g.supply[color]} on the map</p>`);}
    if(action==='card'){rolePreview=false;selectedCard=selectedCard===button.dataset.cardId?null:button.dataset.cardId;ctx.sound('page');return render(ctx);}
    if(action==='close-card'){selectedCard=null;rolePreview=false;return render(ctx);}
    if(action==='action-group'){
      if(button.dataset.type==='cure')return ctx.openModal(`<h2 id="modal-title">Discover a cure</h2><div class="pandemic-action-list">${[...new Set(legal.filter(a=>a.type==='cure').map(a=>a.color))].map(color=>`<button data-p-action="cure-color" data-color="${color}">${color}</button>`).join('')}</div>`);
      return actionList(names[button.dataset.type]||'Discard',legal.filter(a=>a.type===button.dataset.type));
    }
    if(action==='cure-color')return curePicker(button.dataset.color);
    if(action==='cure-confirm')return send({type:'cure',color:button.dataset.color,cardIds:[...document.querySelectorAll('[data-cure-card]:checked')].map(el=>el.dataset.cureCard)});
    if(action==='execute')return send(moves[+button.dataset.index]);
    if(action==='event-options'){
      if(button.dataset.cardId==='airlift')return ctx.openModal(`<h2 id="modal-title">Airlift · choose a player</h2><div class="pandemic-action-list">${g.players.map(p=>`<button data-p-action="airlift-player" data-id="${p.id}">${esc(p.name)} · ${C(p.city).name}</button>`).join('')}</div>`);
      const list=legal.filter(a=>a.type==='event'&&a.cardId===button.dataset.cardId);if(list.length===1)return send(list[0]);return actionList(E(button.dataset.cardId).name,list);
    }
    if(action==='airlift-player')return actionList('Airlift destination',legal.filter(a=>a.type==='event'&&a.cardId==='airlift'&&a.pawnId===button.dataset.id));
    if(action==='card-moves')return actionList('Travel',legal.filter(a=>a.cardId===button.dataset.cardId&&a.city&&a.type!=='event'));
    if(['continue','end-turn','decline','cancel-request'].includes(action))return send({type:action});
    if(action==='discard')return send({type:'discard',cardId:button.dataset.cardId});
    if(action==='accept')return send({type:'accept',...(button.dataset.cardId?{cardId:button.dataset.cardId}:{})});
    if(action==='forecast-up'||action==='forecast-down'){
      const i=+button.dataset.index,j=action==='forecast-up'?i-1:i+1;[forecastOrder[i],forecastOrder[j]]=[forecastOrder[j],forecastOrder[i]];return render(ctx);
    }
    if(action==='forecast-confirm')return send({type:'forecast-order',order:[...forecastOrder]});
  });
  document.addEventListener('keydown',event=>{if(ctx&&event.key==='Escape'&&(selectedCard||rolePreview)){selectedCard=null;rolePreview=false;render(ctx);}});
  document.addEventListener('input',event=>{if(event.target.id==='pandemic-action-search'){const q=event.target.value.toLowerCase(),selector='.pandemic-action-list button';document.querySelectorAll(selector).forEach(b=>b.hidden=!b.textContent.toLowerCase().includes(q));}});
  function help(){return `<h2 id="modal-title">Pandemic</h2><ul class="quick-rules"><li>Work together to discover all four cures. Eight outbreaks, exhausted cubes or an empty player deck cause a team loss.</li><li>Use up to four actions: move, treat, build a station, share a city card or discover a cure.</li><li>Drive along routes. Direct flights spend the destination card; charter flights spend your current city card. Shuttle between stations.</li><li>At a station, spend five city cards of one color for its cure; Scientists need four. A cured color treats completely in one action.</li><li>Share a matching city card with someone in your city, with their agreement. Researchers may give any city card.</li><li>After actions, draw two player cards, resolve epidemics, discard to seven, then infect cities. Use Continue to resolve each step.</li><li>Events cost no action and can be used on other turns. Epidemic intensification and each infection have separate event windows.</li><li>Select a city to inspect it. Drag to move the map; pinch, wheel or use +/- to zoom. Actions lists every legal move, including role abilities.</li></ul><p class="pandemic-credits">Unofficial implementation with original graphics and wording. Pandemic was designed by Matt Leacock; Pandemic and Z-Man Games are trademarks of their respective owners. Not affiliated with or sponsored by the publisher. <a href="https://cdn.svc.asmodee.net/production-zman/uploads/2024/09/Pandemic_Rulebook.pdf" target="_blank" rel="noopener">Official base-game rulebook</a>. Geography: public-domain Natural Earth data.</p><button class="button dark full" data-action="close">Close</button>`;}
  return {render,unmount,tileArt,lobbyOptions,help};
})();
