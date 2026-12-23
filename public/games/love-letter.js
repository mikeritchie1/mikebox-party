window.LoveLetterGame=(()=>{
 let ctx=null,target=null,legacyCard=null,selected=null,activity=null,roundKey=null;
 const cardBack=()=>'<div class="card-back"></div>';
 const names=['','Guard','Priest','Baron','Handmaid','Prince','King','Countess','Princess'];
 const effects=['','Guess a character other than Guard.','Look at another player\'s card.','Compare cards; lower value is out.','Protected until your next turn.','Discard a hand and draw again.','Trade hands with another player.','Must play with King or Prince.','Discarding this knocks you out.'];
 const locations=[null,[0,0],[5,0],[7,0],[0,1],[2,1],[4,1],[5,1],[6,1]],tokenTargets=[1,3,5,10];
 function card(c,{playable=false,tabletop=false,inspectable=true}={}){
  const tag=tabletop?'div':'button',[col,row]=locations[c.value];
  const picker=tabletop?`data-ll-inspect="${c.id}" data-character="${c.value}" role="button" tabindex="0"`:`data-action="play" data-card="${c.id}"`;
  return `<${tag} class="playing-card ll-card ${playable?'playable':''} ${tabletop?'table-card':''}" ${tabletop?`data-visible-card="${c.id}"`:''} ${inspectable?`${picker} aria-pressed="${selected?.id===c.id}"`:'role="img"'} aria-label="${inspectable?'View ':''}${names[c.value]} (${c.value})"><span class="ll-card-face" style="background-position:${col/9*100}% ${row/6*100}%" aria-hidden="true"></span></${tag}>`;
 }
 function lobbyOptions(state,host){const index=tokenTargets.indexOf(state.options.targetScore??5);return `<div class="starting-hand ll-token-options"><span>Tokens to win</span><button data-ll-tokens="-1" aria-label="Decrease tokens to win" ${!host||index===0?'disabled':''}>&#8249;</button><output aria-label="Tokens to win">${tokenTargets[index]}</output><button data-ll-tokens="1" aria-label="Increase tokens to win" ${!host||index===tokenTargets.length-1?'disabled':''}>&#8250;</button></div>`;}
 function tokens(p){const index=ctx.state.players.findIndex(s=>s.id===p.id);return `<span class="ll-tokens ll-token-color-${index%8}" role="img" aria-label="${p.score} ${p.score===1?'token':'tokens'}" title="${p.score} ${p.score===1?'token':'tokens'}">${Array.from({length:p.score},()=>'<i aria-hidden="true"></i>').join('')}</span>`;}
 function playerAvatar(id){
  const players=ctx.state.players,index=players.findIndex(p=>p.id===id);
  return index<0?'':`<span class="ll-player-avatar" aria-hidden="true">${ctx.avatar(players[index],index)}</span>`;
 }
 function discards(p){
  const intervals=p.discards.length-1,step=Math.min(40,80/Math.max(1,intervals));
  return `<div class="ll-discards">${p.discards.map((c,i)=>`<div class="ll-discard-slot" style="--offset:${(i-intervals/2)*step}%">${card(c,{tabletop:true})}</div>`).join('')}</div>`;
 }
 function badge(icon,label){return `<span class="ll-player-badge ll-${icon}" role="img" aria-label="${label}" title="${label}">${ctx.icon(icon,16)}</span>`;}
 function opponent(p){
  const {state,esc}=ctx,seat=state.players.find(s=>s.id===p.id);
  const held=p.count?`<div class="opponent-cards" aria-label="${p.count} hidden character cards">${Array.from({length:p.count},()=>'<i aria-hidden="true"></i>').join('')}<span class="opponent-count">${p.count}</span></div>`:'';
  return `<article class="opponent ${p.id===state.game.actorId?'current-player':''} ${p.id===state.game.pendingPlay?.targetId?'ll-targeted':''} ${p.out?'ll-eliminated':''}" data-player-id="${p.id}">
   <div class="opponent-identity"><strong>${esc(p.name)}</strong><div class="ll-avatar-wrap">${ctx.avatar(seat,state.players.indexOf(seat))}${p.out?badge('skull','Eliminated'):p.protected?badge('shield','Protected'):''}${tokens(p)}${held}</div></div>
   <div class="ll-seat-cards">${discards(p)}</div>
   ${ctx.host&&!seat?.bot&&!seat?.connected?`<button class="icon-button" data-action="replace" data-id="${p.id}" aria-label="Replace ${esc(p.name)} with bot">${ctx.icon('bot',17)}</button>`:''}
  </article>`;
 }
 function visibleCard(g,id){
  return [...g.hand,...g.setAside,...g.players.flatMap(p=>p.discards)].find(c=>c.id===id);
 }
 function inspect(c){
  const pending=ctx.state.game.pendingPlay;
  if(pending&&(pending.stage!=='choose'||pending.playerId===ctx.state.selfId))return;
  legacyCard=null;target=null;selected=c;refresh();
  const preview=ctx.app.querySelector('.ll-preview');
  (preview?.querySelector('button')||preview)?.focus({preventScroll:true});
 }
 function refresh(){render(ctx);ctx.bindHandBrowsing();ctx.fit();}
 function cancelPreview(restoreFocus=false){
  const id=selected?.id||legacyCard;
  selected=null;legacyCard=null;target=null;refresh();
  if(restoreFocus&&id){
   const selector=CSS.escape(id);
   const trigger=id.startsWith('reference-')?'[data-ll-reference]':`[data-card="${selector}"],[data-ll-inspect="${selector}"]`;
   ctx.app.querySelector(trigger)?.focus({preventScroll:true});
  }
 }
 function choiceMoves(g){
  if(legacyCard)return g.legal.filter(a=>a.cardId===legacyCard);
  return g.pendingPlay?.stage==='choose'?g.legal:[];
 }
 function choices(moves){
  if(!moves.length)return '';
  const {esc,state}=ctx,playerName=id=>esc(state.game.players.find(p=>p.id===id).name);
  const content=target
   ? `${moves.filter(a=>a.targetId===target).map(a=>`<button data-ll-guess="${a.guess}"><span class="ll-choice-label">${a.guess} ${names[a.guess]}</span></button>`).join('')}<button data-ll-back><span class="ll-choice-label">Back</span></button>`
   : [...new Set(moves.map(a=>a.targetId))].map(id=>{
    const label=`${playerName(id)}${id===state.selfId?' (you)':''}`;
    return `<button data-ll-target="${id}" title="${label}">${playerAvatar(id)}<span class="ll-choice-label">${label}</span></button>`;
   }).join('');
  return `<div class="ll-choices" role="group" aria-label="${target?`Guess ${playerName(target)}’s card`:'Choose a player'}">${content}</div>`;
 }
 function preview(g){
  const moves=choiceMoves(g),pending=g.pendingPlay;
  const localCard=legacyCard?g.hand.find(c=>c.id===legacyCard):null;
  const inspecting=selected&&!localCard&&(!pending||pending.stage==='choose'&&pending.playerId!==ctx.state.selfId);
  const c=inspecting?selected:localCard||pending?.card;
  if(!c)return '';
  const canPlay=inspecting&&g.legal.some(a=>a.cardId===c.id);
  return `<aside class="ll-preview" tabindex="-1" aria-label="${inspecting?'Selected card':'Card being played'}" data-phase="${inspecting?'inspect':localCard?'choose':pending.stage}">
   ${card(c,{tabletop:true,inspectable:false})}
   ${canPlay?`<div class="ll-preview-actions"><button data-ll-discard="${c.id}">Play</button></div>`:choices(moves)}
  </aside>`;
 }
 function render(context){
  ctx=context;const {state,app,esc}=ctx,g=state.game,self=g.players.find(p=>p.id===state.selfId),watch=!self;
  const round=`${g.id}:${g.round}`;
  if(round!==roundKey){selected=null;target=null;legacyCard=null;roundKey=round;}
  if(selected&&!selected.id.startsWith('reference-')&&!visibleCard(g,selected.id))selected=null;
  if(activity!==g.activity){target=null;legacyCard=null;activity=g.activity;}
  const actor=g.players.find(p=>p.id===g.actorId),roundOver=g.phase==='round-over',last=g.lastPlay;
  const name=id=>g.players.find(p=>p.id===id)?.name;
  let lastText=last?`${name(last.playerId)} played ${names[last.card.value]}${last.targetId?` on ${name(last.targetId)}`:''}${last.guess!==null?`, guessing ${names[last.guess]}`:''}`:'';
  if(last?.eliminatedId){
   const winner=last.eliminatedId===last.playerId?last.targetId:last.playerId;
   if(winner===last.playerId&&winner!==last.eliminatedId)lastText=`${name(winner)} eliminated ${name(last.eliminatedId)} with ${names[last.card.value]}`;
   else if(winner&&winner!==last.eliminatedId)lastText+=`. ${name(winner)} eliminated ${name(last.eliminatedId)}`;
   else lastText=`${name(last.eliminatedId)} was eliminated by ${names[last.card.value]}`;
  }
  if(last?.blockedBy?.length)lastText+=` · Blocked by ${last.blockedBy.map(name).join(', ')}`;
  const outcome=last?.eliminatedId||last?.blockedBy?.length?`<small class="ll-result-action">${esc(lastText)}</small>`:'';
  const status=g.finished?'Game complete':roundOver?`${g.roundWinners.map(id=>g.players.find(p=>p.id===id).name).join(' & ')} won the round`:g.actorId===state.selfId?(g.pendingPlay?'Your turn':'You drew a card. Discard one to use its effect.'):`${actor?.name||'Someone'}'s turn`;
  const move=g.pendingPlay;
  const recipient=move?.targetId?(move.targetId===state.selfId?'You':g.players.find(p=>p.id===move.targetId)?.name):null;
  const subStatus=move?.stage==='effect'
   ? move.card.value===3?`${name(move.playerId)} and ${name(move.targetId)} compare cards`:`${name(move.playerId)} looks at ${name(move.targetId)}’s card`
   : recipient?`Target: ${recipient} · ${name(move.playerId)} played ${names[move.card.value]}${move.guess?` · Guess: ${names[move.guess]}`:''}`:move?`${name(move.playerId)} played ${names[move.card.value]}${move.stage==='choose'&&move.playerId!==state.selfId?' · Choosing a target':''}`:lastText;
  const opponents=g.players.filter(p=>p.id!==state.selfId),asideCount=g.setAside.length+g.reservedCount,columns=1+asideCount+opponents.length*1.8;
  const hand=watch?'':self.out
   ? `<div class="hand-section"><div class="hand"><span class="ll-hand-skull" role="img" aria-label="You have been eliminated">${ctx.icon('skull',128)}</span></div></div>`
   : ctx.renderCardHand(g.hand,c=>g.legal.some(a=>a.cardId===c.id),move?.targetId===state.selfId?'ll-targeted':'',card);
  app.innerHTML=`<section class="game-page ll-game ${g.finished?'game-finished':''} ${watch?'ll-spectating':''}" style="--ll-card-columns:${columns};--ll-opponent-column:${asideCount?3:2};--opponent-count:${Math.max(1,opponents.length)}"><i class="table-size-probe" aria-hidden="true"></i>
   <div class="ll-top-area" style="--ll-aside-width:${asideCount?`calc(var(--ll-card-w)*${asideCount} + ${(asideCount-1)*6}px)`:'0px'}">
    <div class="game-table"><div class="table-center"><div class="piles-group"><div class="pile-area deck-pile"><span class="pile-caption">Draw pile</span><div class="draw-pile">${g.deckCount?`<div class="card-back"><span class="pile-count">${g.deckCount}</span></div>`:'<div class="empty-pile"><span class="pile-count">0</span></div>'}</div></div></div><div class="battlefield ll-table ${asideCount?'has-aside':''}">${g.reservedCount?'<div class="setup-reserve card-back" aria-label="Reserved card"></div>':''}${g.setAside.map(c=>card(c,{tabletop:true})).join('')}</div></div></div>
    <div class="opponents player-roster">${opponents.map(opponent).join('')}</div>
   </div>
   <div class="game-status" role="status">${self?.protected?badge('shield','You are protected'):''}${esc(status)}${subStatus?`<small class="ll-last-action" title="${esc(subStatus)}">${esc(subStatus)}</small>`:''}</div>
   <aside class="game-actions">${ctx.reactionPicker()}<button class="rail-button" data-ll-reference>Cards</button></aside>
   ${hand}
   ${self?`<aside class="ll-self-strip" aria-label="Your played cards and tokens"><div class="ll-self-identity">${tokens(self)}</div>${discards(self)}</aside>`:''}${preview(g)}
   ${g.finished?ctx.resultWindow(`<h1>${g.winners.map(id=>esc(g.players.find(p=>p.id===id).name)).join(' & ')}<span>win${g.winners.length===1?'s':''}</span></h1>`):roundOver?ctx.resultWindow(`${g.roundWinners.length===1?ctx.avatar(state.players.find(p=>p.id===g.roundWinners[0]),state.players.findIndex(p=>p.id===g.roundWinners[0])):''}<h1>${g.roundWinners.map(id=>esc(g.players.find(p=>p.id===id).name)).join(' & ')}<span>won the round</span></h1>${outcome}`,'<button class="button result-restart" data-ll-next>Next round</button>'):''}
  </section>`;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  if((move?.stage==='target'||move?.stage==='effect')&&!reduced)positionTargetCard(move.targetId);
  if(move?.stage==='effect')showEffect(g,reduced);
 }
 async function send(move){if(!move)return;try{await ctx.request('move',move);}catch(error){ctx?.toast(error.message);} }
 function resolveCard(id){
  if(!ctx)return;const g=ctx.state.game,moves=g.legal.filter(a=>a.cardId===id);if(!moves.length)return;
  if(Object.hasOwn(g,'pendingPlay'))return send({type:'reveal-card',cardId:id});
  // A running server may serve newer browser files before its engine is restarted.
  selected=null;
  if(moves.length===1&&!moves[0].targetId)return send(moves[0]);
  legacyCard=id;target=null;refresh();
 }
 function selectCard(id){const c=ctx?.state.game.hand.find(c=>c.id===id);if(c)inspect(c);}
 document.addEventListener('keydown',event=>{
  if(ctx&&event.key==='Escape'&&(selected||legacyCard)){event.preventDefault();cancelPreview(true);return;}
  const element=event.target.closest('[data-ll-inspect]');if(element&&['Enter',' '].includes(event.key)){event.preventDefault();element.click();}
 });
 document.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(button?.dataset.llTokens){const index=tokenTargets.indexOf(state.options.targetScore??5),next=tokenTargets[Math.max(0,Math.min(tokenTargets.length-1,index+Number(button.dataset.llTokens)))];if(!button.disabled)request('set-options',{targetScore:next}).catch(error=>toast(error.message));return;}
  if(!ctx)return;
  const front=event.target.closest('[data-ll-inspect]');
  if(front){
   const id=front.dataset.llInspect;
   if(id.startsWith('reference-')){ctx.closeModal();inspect({id,value:Number(front.dataset.character)});}
   else{const c=visibleCard(ctx.state.game,id);if(c)inspect(c);}
   return;
  }
  if((selected||legacyCard)&&!event.target.closest('.ll-preview,.ll-game .hand [data-card]'))cancelPreview();
  if(!button||button.disabled)return;
  if(button.dataset.llDiscard){resolveCard(button.dataset.llDiscard);return;}
  if(button.hasAttribute('data-ll-back')){target=null;refresh();}
  if(button.dataset.llTarget){target=button.dataset.llTarget;const moves=choiceMoves(ctx.state.game).filter(a=>a.targetId===target);if(moves.length===1)send(moves[0]);else refresh();}
  if(button.dataset.llGuess!==undefined)send(choiceMoves(ctx.state.game).find(a=>a.targetId===target&&a.guess===Number(button.dataset.llGuess)));
  if(button.hasAttribute('data-ll-next'))send({type:'next-round'});
  if(button.hasAttribute('data-ll-reference'))ctx.openModal(help());
 });
 function seat(id){return ctx.app.querySelector(`[data-player-id="${CSS.escape(id)}"]`);}
 function opponentHand(id){
  return seat(id)?.querySelector('.opponent-cards i');
 }
 function drawOrigin(){
  const board=ctx?.rect(ctx.app.querySelector('.ll-game'));
  return board?{x:board.x+8,y:board.y+board.h/2-24,w:34,h:48}:null;
 }
 function positionTargetCard(id){
  const {app,rect,state}=ctx,node=app.querySelector('.ll-preview:is([data-phase="target"],[data-phase="effect"]) .ll-card');
  const from=rect(node),board=rect(app.querySelector('.ll-game'));
  const hit=id===state.selfId?app.querySelector('.hand .ll-card'):opponentHand(id);
  const to=rect(hit)||rect(app.querySelector('.ll-last-action'));
  if(!from||!to||!board)return;
  const width=Math.min(from.w,Math.max(42,to.w*.66),96),scale=width/from.w,height=from.h*scale;
  const x=Math.min(board.x+board.w-width/2-4,Math.max(board.x+width/2+4,to.x+to.w*.28));
  const y=Math.min(board.y+board.h-height/2-4,Math.max(board.y+height/2+4,to.y+to.h*.45));
  node.style.transform=`translate(${x-from.x-from.w/2}px,${y-from.y-from.h/2}px) scale(${scale})`;
 }
 function shownCard(g,id){
  return id===ctx.state.selfId?g.hand[0]:g.privateInfo?.playerId===id?g.privateInfo.cards[0]:null;
 }
 function showEffect(g,reduced){
  const move=g.pendingPlay,duel=move.card.value===3;
  if(!duel&&g.privateInfo?.kind!=='priest')return;
  const {app,rect,state,esc}=ctx,game=app.querySelector('.ll-game'),board=rect(game);
  if(!board)return;
  const ids=duel?[move.playerId,move.targetId]:[move.targetId];
  const width=Math.min(156,board.h*.38,board.w*.23),height=width*1.43;
  const center=board.w/2,top=(board.h-height)/2;
  const duration=g.timer?.duration??(duel?2100:2800);
  const elapsed=g.timer?Math.max(0,duration-(g.timer.endsAt-Date.now()-ctx.offset)):0;
  const scene=document.createElement('div');
  scene.className='ll-effect-scene';
  scene.dataset.effect=duel?'baron':'priest';
  scene.setAttribute('aria-live','polite');
  scene.setAttribute('aria-label',duel?'Baron comparison':'Privately revealed card');
  game.append(scene);
  const playMotion=(node,frames)=>{
   const animation=node.animate(frames,{duration,fill:'both'});
   animation.currentTime=Math.min(duration,elapsed);
   return animation;
  };
  ids.forEach((id,index)=>{
   const hand=id===state.selfId?app.querySelector('.hand .ll-card'):opponentHand(id);
   const source=rect(hand)||rect(seat(id)?.querySelector('.avatar'));
   const discard=rect(seat(id)?.querySelector('.ll-discards'));
   const side=index===0?-1:1;
   const x=duel?center+side*width*.83:Math.max(width/2+12,Math.min(board.w-width/2-12,discard?discard.x-board.x+discard.w/2:center));
   const face=shownCard(g,id),name=g.players.find(p=>p.id===id)?.name;
   const node=document.createElement('div');
   node.className='ll-effect-card';
   node.dataset.llEffectOwner=id;
   node.style.cssText=`left:${x-width/2}px;top:${top}px;width:${width}px;height:${height}px`;
   node.innerHTML=`${face?card(face,{tabletop:true,inspectable:false}):cardBack()}<span>${esc(name)}</span>`;
   scene.append(node);
   if(reduced||!source)return;
   hand?.classList.add('draw-arriving');
   const from=`translate(${source.x+source.w/2-board.x-x}px,${source.y+source.h/2-board.y-board.h/2}px) scale(${source.w/width},${source.h/height})`;
   const place={transform:'translate(0,0) scale(1)',opacity:1};
   const launch={transform:from,opacity:0};
   if(!duel){
    playMotion(node,[launch,{...place,offset:.16,easing:'ease-out'},{...place,offset:.82},launch]).finished.then(()=>hand?.classList.remove('draw-arriving'),()=>{});
    return;
   }
   const impact=`translate(${-side*width*.43}px,0) rotate(${side*9}deg)`;
   const settle=`translate(${-side*width*.14}px,0) rotate(${-side*4}deg)`;
   playMotion(node,[launch,{...place,offset:.22},{...place,offset:.62,easing:'ease-in'},{transform:impact,opacity:1,offset:.75},{transform:settle,opacity:1,offset:.87},{transform:settle,opacity:1}]);
  });
  if(duel&&!reduced){
   const flash=document.createElement('i');
   flash.className='ll-clash-flash';
   flash.setAttribute('aria-hidden','true');
   scene.append(flash);
   playMotion(flash,[{opacity:0,scale:.4},{opacity:0,scale:.4,offset:.73},{opacity:1,scale:1,offset:.75},{opacity:0,scale:1.6,offset:.91},{opacity:0}]);
  }
 }
 function capture(){
  if(!ctx)return null;
  const {app,rect,state}=ctx;
  const hands=new Map(state.game.players.map(p=>[
   p.id,rect(p.id===state.selfId?app.querySelector('.hand .ll-card'):opponentHand(p.id))
  ]));
  const effectCards=new Map([...app.querySelectorAll('[data-ll-effect-owner]')].map(node=>[node.dataset.llEffectOwner,rect(node)]));
  return {hands,effectCards,preview:rect(app.querySelector('.ll-preview:not([data-phase="inspect"]) .ll-card'))};
 }
 function animate(before,after,geometry,previousStatus,reducedMotion){
  if(!ctx||!after)return 0;
  const {app,rect,fly,state,sound}=ctx;
  const flyFace=(c,from,to,kind,delay=0,duration)=>fly(c,from,rect(to),kind,delay,to,card,duration);
  const tableCard=id=>app.querySelector(`.ll-discards [data-visible-card="${CSS.escape(id)}"]`);
  const newRound=(before?before.id!==after.id||before.round!==after.round:previousStatus==='lobby');
  if(newRound&&!reducedMotion){
   const from=rect(app.querySelector('.draw-pile'))||drawOrigin();
   after.setAside.forEach((c,i)=>flyFace(c,from,app.querySelector(`.ll-table [data-visible-card="${CSS.escape(c.id)}"]`),'set-aside',i*90));
   return after.setAside.length*90;
  }
  if(!before||before.id!==after.id)return 0;
  const prior=geometry.loveLetter,pending=after.pendingPlay,last=after.lastPlay;
  const handFrom=(id,cardId)=>geometry.hand.get(cardId)||prior?.hands.get(id);
  if(pending?.stage==='reveal'&&!before.pendingPlay){
   sound('play');
   if(!reducedMotion)flyFace(pending.card,handFrom(pending.playerId,pending.card.id)||drawOrigin(),app.querySelector('.ll-preview .ll-card'),'reveal');
  }
  if(pending?.stage==='target'&&before.pendingPlay?.stage!=='target'&&!reducedMotion){
   const to=app.querySelector('.ll-preview[data-phase="target"] .ll-card');
   flyFace(pending.card,prior?.preview||handFrom(pending.playerId,pending.card.id)||drawOrigin(),to,'target',0,Math.min(850,(after.timer?.duration||1100)*.82));
  }
  if(!last||last.id===before.lastPlay?.id)return 0;
  if(!before.pendingPlay)sound('play');
  if(last.eliminatedId)sound('knockout');
  if(reducedMotion)return 0;
  const roundDiscards=new Set(last.roundDiscards);
  const board=app.querySelector('.ll-game');
  board.classList.add('ll-resolving');
  if(roundDiscards.size)board.classList.add('ll-closing-round');
  flyFace(last.card,prior?.preview||handFrom(last.playerId,last.card.id),tableCard(last.card.id),'played-discard');
  for(const p of after.players){
   const old=before.players.find(old=>old.id===p.id);
   const newDiscards=p.discards.filter(c=>c.id!==last.card.id&&!old?.discards.some(d=>d.id===c.id));
   newDiscards.forEach((c,i)=>{
    const from=prior?.effectCards.get(p.id)||handFrom(p.id,c.id),to=tableCard(c.id);
    if(roundDiscards.has(c.id)){
     fly(c,from||rect(seat(p.id)?.querySelector('.avatar')),rect(to),'round-discard',120+i*90,to,p.id===state.selfId?card:cardBack);
    }else flyFace(c,from,to,'effect-discard',80+i*90);
   });
  }
  if(last.card.value===3&&!roundDiscards.size){
   for(const [id,from] of prior?.effectCards||[]){
    if(id===last.eliminatedId)continue;
    const face=shownCard(before,id);
    const to=id===state.selfId?app.querySelector(`.hand [data-card="${CSS.escape(face?.id||'')}"]`):opponentHand(id);
    fly(face,from,rect(to),'comparison-return',70,to,face?card:cardBack);
   }
  }
  if(last.targetId&&last.card.value===6){
   const incoming=id=>{
    if(id!==state.selfId)return opponentHand(id);
    const card=after.hand.find(c=>!after.draw?.cards.some(d=>d.cardId===c.id));
    return card&&app.querySelector(`.hand [data-card="${CSS.escape(card.id)}"]`);
   };
   for(const [fromId,toId,delay] of [[last.playerId,last.targetId,60],[last.targetId,last.playerId,150]]){
    const to=incoming(toId);
    const previousCard=fromId===state.selfId&&before.hand.find(c=>c.id!==last.card.id);
    fly(null,handFrom(fromId,previousCard?.id)||drawOrigin(),rect(to),'swap',delay,to,cardBack);
   }
  }
  if(last.eliminatedId===state.selfId)app.querySelector('.ll-hand-skull')?.classList.add('ll-knockout');
  else if(last.eliminatedId)seat(last.eliminatedId)?.querySelector('.ll-avatar-wrap')?.classList.add('ll-impact');
  const shieldAnchors=new Set();
  for(const id of last.blockedBy||[]){
   const avatar=id!==state.selfId&&seat(id)?.querySelector('.ll-avatar-wrap');
   shieldAnchors.add(rect(avatar)?avatar:app.querySelector('.game-status'));
  }
  for(const anchor of shieldAnchors){
   const shield=document.createElement('span');
   shield.className='ll-shield-burst';
   shield.setAttribute('aria-hidden','true');
   shield.innerHTML=ctx.icon('shield',32);
   anchor.append(shield);
   shield.addEventListener('animationend',()=>shield.remove(),{once:true});
  }
  return 490;
 }
 function help(){return `<h2 id="modal-title">Love Letter</h2><p>Classic Tempest edition &middot; 2&ndash;4 players &middot; 16 cards. Draw one, play one. Win a round by being the last player left or holding the highest card when the draw pile runs out. Tied ranks are decided by the total value of each player’s discarded cards. If both totals also tie, those players share the win.</p><div class="ll-reference">${names.slice(1).map((name,i)=>`<div>${card({id:`reference-${i}`,value:i+1},{tabletop:true})}<p><b>${i+1} ${name}:</b> ${effects[i+1]}</p></div>`).join('')}</div><p>Choose 1, 3, 5 or 10 affection tokens to win in the lobby; the default is 5. Each round win earns one token. The first player is chosen at random; round winners lead the next round. The host starts each new round. Drawing happens automatically at the start of your turn. Tap a card to enlarge it on the left. Tap away or press Escape to clear the selection. Privately revealed cards appear briefly and then disappear. Choose Play to use a highlighted hand card, or swipe up on it to play directly. Use Cards to read the character reference. One card stays face down as a reserve; with 2 players, three more are set aside face up. The Prince uses the reserve if the draw pile is empty. Handmaid protection ends at the start of your next turn.</p><p class="ll-credit">Love Letter by Seiji Kanai. Original card artwork &copy; 2012 Alderac Entertainment Group; Andrew Hepworth and Jeffrey Himmelman. <a href="https://world-of-board-games.com.sg/docs/Love-Letter.pdf" target="_blank" rel="noopener">This edition’s rulebook</a> &middot; <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=412185866" target="_blank" rel="noopener">Card scan source</a></p><button class="button dark full" data-action="close">Close</button>`;}
 return {render,selectCard,flickCard:resolveCard,animate,capture,drawOrigin,help,card,lobbyOptions,unmount(){ctx=null;target=null;legacyCard=null;selected=null;activity=null;roundKey=null;}};
})();
