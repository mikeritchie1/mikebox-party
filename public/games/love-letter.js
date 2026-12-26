window.LoveLetterGame=(()=>{
 let ctx=null,target=null,legacyCard=null,selected=null,activity=null,roundKey=null,award=null;
 const cardBack=()=>'<div class="card-back"></div>';
 const names=['','Guard','Priest','Baron','Handmaid','Prince','King','Countess','Princess'];
 const effects=['','Guess a character other than Guard.','Look at another player\'s card.','Compare cards; lower value is out.','Protected until your next turn.','Discard a hand and draw again.','Trade hands with another player.','Must play with King or Prince.','Discarding this knocks you out.'];
 const locations=[null,[0,0],[5,0],[7,0],[0,1],[2,1],[4,1],[5,1],[6,1]],tokenTargets=[1,3,5,10];
 function card(c,{playable=false,tabletop=false,inspectable=true,viewLabel=inspectable}={}){
  const tag=tabletop?'div':'button',[col,row]=locations[c.value];
  const picker=tabletop?`data-ll-inspect="${c.id}" data-character="${c.value}" role="button" tabindex="0"`:`data-action="play" data-card="${c.id}"`;
  return `<${tag} class="playing-card ll-card ${playable?'playable':''} ${tabletop?'table-card':''}" ${tabletop?`data-visible-card="${c.id}"`:''} ${inspectable?`${picker} aria-pressed="${selected?.id===c.id}"`:'role="img"'} aria-label="${viewLabel?'View ':''}${names[c.value]} (${c.value})"><span class="ll-card-face" style="background-position:${col/9*100}% ${row/6*100}%" aria-hidden="true"></span></${tag}>`;
 }
 function lobbyOptions(state,host){const index=tokenTargets.indexOf(state.options.targetScore??5);return `<div class="starting-hand ll-token-options"><span>Tokens to win</span><button data-ll-tokens="-1" aria-label="Decrease tokens to win" ${!host||index===0?'disabled':''}>&#8249;</button><output aria-label="Tokens to win">${tokenTargets[index]}</output><button data-ll-tokens="1" aria-label="Increase tokens to win" ${!host||index===tokenTargets.length-1?'disabled':''}>&#8250;</button></div>`;}
 function tokens(p){const index=ctx.state.players.findIndex(s=>s.id===p.id);return `<span class="ll-tokens ll-token-color-${index%8}" role="img" aria-label="${p.score} ${p.score===1?'token':'tokens'}" title="${p.score} ${p.score===1?'token':'tokens'}">${Array.from({length:p.score},()=>'<i aria-hidden="true"></i>').join('')}</span>`;}
 function discards(p){
  const intervals=p.discards.length-1,step=Math.min(40,80/Math.max(1,intervals));
  return `<div class="ll-discards">${p.discards.map((c,i)=>`<div class="ll-discard-slot" style="--offset:${(i-intervals/2)*step}%">${card(c,{tabletop:true})}</div>`).join('')}</div>`;
 }
 function protectedPlayer(g,p){
  const move=g.pendingPlay;
  return !!p&&(p.protected||(move?.card.value===4&&move.stage==='effect'&&move.playerId===p.id));
 }
 function shieldBadge(g,p,label,drawIcon,serverNow){
  if(!protectedPlayer(g,p))return '';
  const appearing=!p.protected;
  const elapsed=appearing&&g.timer?Math.max(0,g.timer.duration-(g.timer.endsAt-serverNow)):0;
  return `<span class="ll-player-badge ll-shield ${appearing?'ll-shield-appearing':''}" style="animation-delay:-${elapsed}ms" role="img" aria-label="${label}" title="${label}">${drawIcon('shield',23)}</span>`;
 }
 function opponent(p){
  const {state,esc}=ctx,seat=state.players.find(s=>s.id===p.id);
  const targeted=p.id===state.game.pendingPlay?.targetId;
  const matched=targeted&&state.game.pendingPlay.matchedCard;
  const held=p.count?`<div class="opponent-cards" ${matched?'':`aria-label="${p.count} hidden character cards"`}>${matched?card(matched,{tabletop:true,viewLabel:false}):Array.from({length:p.count},()=>'<i aria-hidden="true"></i>').join('')+`<span class="opponent-count">${p.count}</span>`}</div>`:'';
  return `<article class="opponent ${!state.opening&&p.id===state.game.actorId?'current-player':''} ${targeted?'ll-targeted':''} ${p.out?'ll-eliminated':''}" data-player-id="${p.id}">
   <div class="opponent-identity"><strong>${esc(p.name)}</strong><div class="ll-avatar-wrap">${ctx.avatar(seat,state.players.indexOf(seat))}${shieldBadge(state.game,p,'Protected',ctx.icon,state.serverNow)}${tokens(p)}${held}</div></div>
   <div class="ll-seat-cards">${discards(p)}</div>
   ${ctx.host&&!seat?.bot&&!seat?.connected?`<button class="icon-button" data-action="replace" data-id="${p.id}" aria-label="Replace ${esc(p.name)} with bot">${ctx.icon('bot',17)}</button>`:''}
  </article>`;
 }
 function visibleCard(g,id){
  return [...g.hand,...g.setAside,...g.players.flatMap(p=>p.discards),...(g.privateInfo?.cards||[]),g.pendingPlay?.card,g.pendingPlay?.matchedCard,revealedGuess(g)].find(c=>c?.id===id);
 }
 function inspect(c){
  selected=c;syncCardSelection(ctx.state.game.hand.some(card=>card.id===c.id)&&ctx.state.game.legal.some(move=>move.cardId===c.id)?[c.id]:[]);refresh();
  const preview=ctx.app.querySelector('.ll-preview');
  (preview?.querySelector('button')||preview)?.focus({preventScroll:true});
 }
 function refresh(){render(ctx);ctx.bindHandBrowsing();ctx.fit();}
 function cancelPreview(restoreFocus=false){
  const id=selected?.id||legacyCard;
  selected=null;syncCardSelection([]);
  if(legacyCard){ctx.clearPlayerPicker();legacyCard=null;target=null;}
  refresh();
  if(restoreFocus&&id){
   const selector=CSS.escape(id);
   const trigger=id.startsWith('reference-')?'[data-ll-reference]':`[data-card="${selector}"],[data-ll-inspect="${selector}"]`;
   ctx.app.querySelector(trigger)?.focus({preventScroll:true});
  }
 }
 function choiceMoves(g){
  if(legacyCard)return g.legal.filter(a=>a.cardId===legacyCard);
  return ['choose','guess'].includes(g.pendingPlay?.stage)?g.legal:[];
 }
 function guessMoves(g){
  const targetId=g.pendingPlay?.targetId||target;
  return choiceMoves(g).filter(move=>move.targetId===targetId&&move.guess!==undefined);
 }
 function revealedGuess(g){
  const value=g.pendingPlay?.guess;
  return value?{id:`played-guess-${value}`,value}:null;
 }
 function playScene(g){
  const pending=g.pendingPlay,played=pending?.card||g.hand.find(c=>c.id===legacyCard);
  if(!played)return '';
  const guess=revealedGuess(g),choices=guessMoves(g);
  const verdict=pending?.stage==='verdict';
  const lineup=g.privateInfo?.kind==='baron'?'ll-baron-line':pending?.stage==='effect'&&pending.card.value===2?'ll-priest-line':'';
  const guessRow=choices.length||(guess&&pending.playerId===ctx.state.selfId);
  return `<section class="ll-play-scene ${lineup} ${guessRow?'ll-guess-row':''}" aria-label="Played cards" data-phase="${pending?.stage||'choose'}">
    <div class="ll-played-cards">${card(played,{tabletop:true,viewLabel:false})}${guess?card(guess,{tabletop:true,viewLabel:false}):''}
      ${verdict?`<strong class="ll-verdict ${pending.matchedCard?'ll-correct':'ll-wrong'}" role="status">${pending.matchedCard?'Correct':'Wrong'}</strong>`:''}
    </div>
    ${choices.length?`<div class="ll-choices" role="group" aria-label="Guess a character">${choices.map(({guess:value})=>`<div data-ll-guess="${value}">${card({id:`guess-${value}`,value},{tabletop:true})}</div>`).join('')}</div>`:''}
  </section>`;
 }
 function preview(){
  return selected?`<aside class="ll-preview" tabindex="-1" aria-label="Selected card" data-phase="inspect">${card(selected,{tabletop:true,inspectable:false})}</aside>`:'';
 }
 function fitStatus(page){
  const hand=ctx.rect(page.querySelector('.hand')),board=ctx.rect(page);
  if(hand&&board)page.style.setProperty('--ll-info-bottom',`${board.y+board.h-hand.y+14}px`);
 }
 function render(context){
  ctx=context;const {state,app,esc}=ctx,g=state.game,self=g.players.find(p=>p.id===state.selfId),watch=!self;
  const round=`${g.id}:${g.round}`;
  if(round!==roundKey){selected=null;target=null;legacyCard=null;roundKey=round;clearAward();}
  if(activity!==g.activity){target=null;legacyCard=null;activity=g.activity;}
  const guesses=guessMoves(g);
  if(selected&&!selected.id.startsWith('reference-')&&!visibleCard(g,selected.id)&&!guesses.some(move=>`guess-${move.guess}`===selected.id))selected=null;
  const play=!state.opening&&selected&&g.hand.some(c=>c.id===selected.id)&&g.legal.some(a=>a.cardId===selected.id);
  const confirm=guesses.find(move=>`guess-${move.guess}`===selected?.id);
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
  if(last?.guess)lastText+=last.eliminatedId?' · Correct guess':' · Incorrect guess';
  const move=g.pendingPlay;
  const choosingGuess=guesses.length||move?.stage==='guess';
  const status=state.opening?'Dealing cards':g.finished?'Game complete':roundOver?`${g.roundWinners.map(name).join(' & ')} won the round`:g.presentation==='deal'?'Dealing cards':g.presentation==='settle'?'Finishing the play':choosingGuess
   ?g.actorId===state.selfId?'Choose a character to guess':`Waiting for ${name(move.playerId)} to guess`
   :g.actorId===state.selfId?(move?'Your turn':'You drew a card. Discard one to use its effect.'):`${actor?.name||'Someone'}'s turn`;
  const recipient=move?.targetId?(move.targetId===state.selfId?'You':g.players.find(p=>p.id===move.targetId)?.name):null;
  const subStatus=move?.stage==='effect'
   ? move.card.value===3?`${name(move.playerId)} and ${name(move.targetId)} compare cards`:move.card.value===6?`${name(move.playerId)} and ${name(move.targetId)} trade cards`:move.card.value===4?`${name(move.playerId)} gains protection`:`${name(move.playerId)} looks at ${name(move.targetId)}’s card`
   : recipient?`Target: ${recipient} · ${name(move.playerId)} played ${names[move.card.value]}${move.guess?` · Guess: ${names[move.guess]}`:''}`:move?`${name(move.playerId)} played ${names[move.card.value]}${move.stage==='choose'&&move.playerId!==state.selfId?' · Choosing a target':''}`:lastText;
  const opponents=g.players.filter(p=>p.id!==state.selfId),columns=1+g.setAside.length*.52+opponents.length;
  const hand=watch?'':self.out
   ? `<div class="hand-section"><div class="hand"><span class="ll-hand-skull" role="img" aria-label="You have been eliminated">${ctx.icon('skull',128)}</span></div></div>`
   : ctx.renderCardHand(g.hand,c=>g.legal.some(a=>a.cardId===c.id),`${move?.targetId===state.selfId?'ll-targeted':''} ${protectedPlayer(g,self)?'ll-protected':''}`,card);
  app.innerHTML=`<section class="game-page ll-game ${g.finished?'game-finished':''} ${watch?'ll-spectating':''} ${move||legacyCard?'ll-playing':''} ${award?'ll-awarding':''}" data-opening="${state.opening?.phase||''}" style="--ll-card-columns:${columns};--ll-opponent-column:${g.setAside.length?3:2};--opponent-count:${Math.max(1,opponents.length)}"><i class="table-size-probe" aria-hidden="true"></i>
   <div class="ll-top-area" style="--ll-aside-width:${g.setAside.length?'calc(var(--ll-public-w)*3 + 12px)':'0px'}">
    <div class="game-table"><div class="table-center"><div class="piles-group"><div class="pile-area deck-pile"><span class="pile-caption">Draw pile</span><div class="draw-pile">${g.deckCount?`<div class="card-back"><span class="pile-count">${g.deckCount}</span></div>`:'<div class="empty-pile"><span class="pile-count">0</span></div>'}</div></div></div><div class="battlefield ll-table ${g.setAside.length?'has-aside':''}">${g.setAside.map(c=>card(c,{tabletop:true})).join('')}</div></div></div>
    <div class="opponents player-roster">${opponents.map(opponent).join('')}</div>
   </div>
   <div class="game-status" role="status">${shieldBadge(g,self,'You are protected',ctx.icon,state.serverNow)}${esc(status)}${self?.score?` <small class="ll-own-score">· ${self.score} ${self.score===1?'token':'tokens'}</small>`:''}${subStatus?`<small class="ll-last-action" title="${esc(subStatus)}">${esc(subStatus)}</small>`:''}</div>
   <aside class="game-actions">${ctx.reactionPicker()}<button class="rail-button" data-ll-reference>Cards</button>${confirm?'<button class="rail-button" data-ll-confirm>Select</button>':''}${play?`<button class="rail-button" data-ll-discard="${selected.id}">Play</button>`:''}</aside>
   ${hand}
   ${self?`<aside class="ll-self-strip ${play?'ll-discard-target':''}" ${play?'role="button" tabindex="0" aria-label="Play selected card to your discard pile"':'aria-label="Your played cards"'}>${discards(self)}</aside>`:''}${playScene(g)}${preview()}
   ${g.finished?ctx.resultWindow(ctx.resultPeople(g.winners,g.winners.length===1?'wins':'win')):roundOver?ctx.resultWindow(ctx.resultPeople(g.roundWinners,'won the round'),'<button class="button result-restart" data-ll-next>Next round</button><button class="button result-restart" data-action="restart">Restart</button><button class="button result-lobby" data-action="rematch">Go to lobby</button>'):''}
  </section>`;
  fitStatus(app.querySelector('.ll-game'));
  ctx.syncFlights();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(move?.stage==='effect')showEffect(g,reduced);
  if(award)hideAwardDestinations();
  if(!target&&move?.stage!=='guess'){
   const moves=choiceMoves(g).filter(a=>a.targetId);
   if(moves.length)ctx.choosePlayers(moves.map(a=>a.targetId),id=>{
    const choices=choiceMoves(ctx.state.game).filter(a=>a.targetId===id);
    if(choices.length===1)return send(choices[0]);
    if(!legacyCard)return send({type:'select-target',targetId:id});
    target=id;
    refresh();
   },{required:!legacyCard});
  }
 }
 async function send(move){if(!move)return;try{await ctx.request('move',move);}catch(error){ctx?.toast(error.message);} }
 function resolveCard(id){
  if(!ctx)return;const g=ctx.state.game,moves=g.legal.filter(a=>a.cardId===id);if(!moves.length)return;
  selected=null;syncCardSelection([]);
  if(Object.hasOwn(g,'pendingPlay'))return send({type:'reveal-card',cardId:id});
  // A running server may serve newer browser files before its engine is restarted.
  if(moves.length===1&&!moves[0].targetId)return send(moves[0]);
  legacyCard=id;target=null;refresh();
 }
 function selectCard(id){const c=ctx?.state.game.hand.find(c=>c.id===id);if(c)inspect(c);}
 document.addEventListener('keydown',event=>{
  if(ctx&&['Enter',' '].includes(event.key)&&event.target.closest?.('.ll-discard-target')){event.preventDefault();event.target.click();return;}
  if(ctx&&event.key==='Escape'&&(selected||legacyCard)){event.preventDefault();cancelPreview(true);return;}
  const element=event.target.closest('[data-ll-inspect]');if(element&&['Enter',' '].includes(event.key)){event.preventDefault();element.click();}
 });
 document.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(button?.dataset.llTokens){const index=tokenTargets.indexOf(state.options.targetScore??5),next=tokenTargets[Math.max(0,Math.min(tokenTargets.length-1,index+Number(button.dataset.llTokens)))];if(!button.disabled)request('set-options',{...state.options,targetScore:next}).catch(error=>toast(error.message));return;}
  if(!ctx)return;
  if(selected&&event.target.closest('.ll-discard-target')){resolveCard(selected.id);return;}
  const front=event.target.closest('[data-ll-inspect]');
  if(front){
   const id=front.dataset.llInspect;
   if(front.closest('[data-ll-guess]'))inspect({id,value:Number(front.dataset.character)});
   else if(id.startsWith('reference-')){ctx.closeModal();inspect({id,value:Number(front.dataset.character)});}
   else{const c=visibleCard(ctx.state.game,id);if(c)inspect(c);}
   return;
  }
  if(button?.dataset.llDiscard){resolveCard(button.dataset.llDiscard);return;}
  if(button?.hasAttribute('data-ll-confirm')){
   const move=guessMoves(ctx.state.game).find(move=>`guess-${move.guess}`===selected?.id);
   return send(move);
  }
  if(selected&&!event.target.closest('.ll-preview,.ll-game .hand [data-card]')){selected=null;syncCardSelection([]);refresh();}
  if(!button||button.disabled)return;
  if(button.hasAttribute('data-ll-next'))send({type:'next-round'});
  if(button.hasAttribute('data-ll-reference'))ctx.openModal(help());
 });
 function seat(id){return ctx.app.querySelector(`[data-player-id="${CSS.escape(id)}"]`);}
 function opponentHand(id){
  return seat(id)?.querySelector('.opponent-cards :is(i,.ll-card)');
 }
 function drawOrigin(){
  const board=ctx?.rect(ctx.app.querySelector('.ll-game'));
  return board?{x:board.x+8,y:board.y+board.h/2-24,w:34,h:48}:null;
 }
 function shownCard(g,id){
  return id===ctx.state.selfId?g.hand[0]:g.privateInfo?.playerId===id?g.privateInfo.cards[0]:null;
 }
 function showEffect(g,reduced){
  const move=g.pendingPlay,duel=move.card.value===3,swap=move.card.value===6,priest=move.card.value===2;
  if(!priest&&!swap&&!(duel&&g.privateInfo))return;
  const {app,rect,state,esc}=ctx,game=app.querySelector('.ll-game'),board=rect(game);
  const played=rect(game.querySelector('.ll-played-cards > .ll-card'));
  if(!board||!played)return;
  const ids=duel?[state.selfId,g.privateInfo.playerId]:swap?[move.playerId,move.targetId]:[move.targetId];
  const width=played.w,height=played.h;
  const center=played.x+width/2-board.x;
  const duration=g.timer?.duration??(swap?2700:duel?4200:5200);
  const elapsed=g.timer?Math.max(0,duration-(g.timer.endsAt-Date.now()-ctx.offset)):0;
  const comparison=duel?shownCard(g,ids[0]).value-shownCard(g,ids[1]).value:0;
  const scene=document.createElement('div');
  scene.className='ll-effect-scene';
  scene.dataset.effect=swap?'king':duel?'baron':'priest';
  scene.setAttribute('aria-live','polite');
  scene.setAttribute('aria-label',swap?'Cards being exchanged':duel?'Private Baron comparison':g.privateInfo?'Privately revealed card':'Card being inspected');
  game.append(scene);
  const playMotion=(node,frames)=>{
   const animation=node.animate(frames,{duration,fill:'both'});
   animation.currentTime=Math.min(duration,elapsed);
   return animation;
  };
  if(duel){
   const versus=document.createElement('span');
   versus.className='ll-versus';
   versus.textContent='VS';
   Object.assign(versus.style,{left:`${center+width*1.5+28}px`,top:`${played.y-board.y+height/2}px`});
   scene.append(versus);
   if(!reduced)playMotion(versus,[{opacity:0},{opacity:0,offset:.20},{opacity:1,offset:.28},{opacity:1}]);
  }
  ids.forEach((id,index)=>{
   const hand=id===state.selfId?app.querySelector('.hand .ll-card'):opponentHand(id);
   const source=rect(hand)||rect(seat(id)?.querySelector('.avatar'));
   if(!source)return;
   const side=index===0?-1:1;
   const x=swap?center+side*(width+16):center+width+14+index*(width+28);
   const top=played.y-board.y;
   const face=swap?null:priest?g.privateInfo?.cards[0]||(!reduced&&id===state.selfId?g.hand[0]:null):shownCard(g,id);
   const name=g.players.find(p=>p.id===id)?.name;
   const node=document.createElement('div');
   node.className=`ll-effect-card ${swap?'':id===state.selfId?'ll-friendly':'ll-rival'}`;
   node.dataset.llEffectOwner=id;
   node.style.cssText=`left:${x-width/2}px;top:${top}px;width:${width}px;height:${height}px`;
   node.innerHTML=`${face?card(face,{tabletop:true,viewLabel:false}):cardBack()}<span class="ll-effect-name">${esc(name)}</span>`;
   if(duel){
    const verdict=document.createElement('strong'),outcome=comparison*(index===0?1:-1);
    verdict.className=`ll-verdict ${outcome<0?'ll-wrong':''}`;
    verdict.textContent=outcome===0?'Tie':outcome>0?'Winner':'Loser';
    node.append(verdict);
    if(!reduced)playMotion(verdict,[{opacity:0,visibility:'hidden'},{opacity:0,visibility:'hidden',offset:.71},{opacity:1,visibility:'visible',offset:.77},{opacity:1,visibility:'visible'}]);
   }
   scene.append(node);
   hand?.classList.add('draw-arriving');
   if(reduced)return;
   const from=`translate(${source.x+source.w/2-board.x-x}px,${source.y+source.h/2-board.y-top-height/2}px) scale(${source.w/width},${source.h/height})`;
   const place={transform:'none'};
   const launch={transform:from};
   if(swap){
    playMotion(node,[launch,{...place,offset:.55},place]);
    return;
   }
   if(!duel){
    playMotion(node,[launch,{...place,offset:.27,easing:'ease-out'},{...place,offset:.73},launch]).finished.then(()=>hand?.classList.remove('draw-arriving'),()=>{});
    if(face){
     const faceNode=node.querySelector('.ll-card-face');
     faceNode.parentElement.classList.add('ll-flipping');
     const privateFace=!!g.privateInfo;
     const start=privateFace?180:0,end=privateFace?0:180;
     const front=privateFace?1:0,back=1-front;
     playMotion(faceNode,[{opacity:back},{opacity:back,offset:.135},{opacity:front,offset:.136},{opacity:front,offset:.865},{opacity:back,offset:.866},{opacity:back}]);
     playMotion(faceNode.parentElement,[{transform:`rotateY(${start}deg)`},{transform:`rotateY(${end}deg)`,offset:.27},{transform:`rotateY(${end}deg)`,offset:.73},{transform:`rotateY(${start}deg)`}]);
    }
    return;
   }
   const impact=`translate(${-side*15}px,0) rotate(${side*7}deg)`;
   playMotion(node,[launch,{...place,offset:.22},{...place,offset:.56,easing:'ease-in'},{transform:impact,offset:.65},{...place,offset:.75},place]);
  });
  if(duel&&!reduced){
   const flash=document.createElement('i');
   flash.className='ll-clash-flash';
   Object.assign(flash.style,{left:`${center+width*1.5+28}px`,top:`${played.y-board.y+height/2}px`});
   flash.setAttribute('aria-hidden','true');
   scene.append(flash);
   playMotion(flash,[{opacity:0,scale:.4},{opacity:0,scale:.4,offset:.63},{opacity:1,scale:1,offset:.65},{opacity:0,scale:1.6,offset:.78},{opacity:0}]);
  }
 }
 function capture(){
  if(!ctx)return null;
  const {app,rect,state}=ctx;
  const hands=new Map(state.game.players.map(p=>[
   p.id,rect(p.id===state.selfId?app.querySelector('.hand .ll-card'):opponentHand(p.id))
  ]));
  const effectCards=new Map([...app.querySelectorAll('[data-ll-effect-owner]')].map(node=>[node.dataset.llEffectOwner,rect(node)]));
  return {hands,effectCards,played:rect(app.querySelector('.ll-played-cards > .ll-card')),
   guess:rect(app.querySelector('.ll-played-cards > .ll-card + .ll-card'))};
 }
 function awardTarget(id){
  return id===ctx.state.selfId?ctx.app.querySelector('.ll-own-score'):seat(id)?.querySelector('.ll-tokens i:last-child');
 }
 function hideAwardDestinations(){
  for(const id of award.ids){
   if(id!==ctx.state.selfId)awardTarget(id)?.classList.add('ll-token-pending');
  }
 }
 function clearAward(){
  if(!award)return;
  clearTimeout(award.timer);
  award.tokens.forEach(node=>node.remove());
  award=null;
 }
 function awardRound(g,delay){
  if(!g.roundWinners.length||award)return;
  const {app,rect,state}=ctx,board=app.querySelector('.ll-game');
  const bounds=rect(board);
  if(!bounds)return;
  award={ids:g.roundWinners,tokens:[],timer:null};
  board.classList.add('ll-awarding');
  hideAwardDestinations();
  g.roundWinners.forEach((id,index)=>{
   const dest=rect(awardTarget(id))||rect(seat(id)?.querySelector('.avatar'));
   if(!dest)return;
   const token=document.createElement('i');
   token.className=`ll-token-flight ll-token-color-${state.players.findIndex(p=>p.id===id)%8}`;
   token.setAttribute('aria-hidden','true');
   const size=Math.min(76,bounds.h*.20);
   const left=bounds.x+bounds.w/2-size/2,top=bounds.y+bounds.h/2-size/2;
   Object.assign(token.style,{width:`${size}px`,height:`${size}px`,left:`${left}px`,top:`${top}px`});
   app.parentElement.append(token);
   award.tokens.push(token);
   const x=dest.x+dest.w/2-left-size/2,y=dest.y+dest.h/2-top-size/2;
   token.animate([
    {transform:'scale(.25)',opacity:0},
    {transform:'scale(1.08)',opacity:1,offset:.20},
    {transform:'scale(1)',opacity:1,offset:.40},
    {transform:`translate(${x}px,${y}px) scale(${Math.min(dest.w,dest.h,12)/size})`,opacity:1}
   ],{duration:820,delay:delay+index*140,fill:'both',easing:'ease-in-out'});
  });
  award.timer=setTimeout(()=>{
   clearAward();
   ctx?.app.querySelector('.ll-awarding')?.classList.remove('ll-awarding');
   ctx?.app.querySelectorAll('.ll-token-pending').forEach(node=>node.classList.remove('ll-token-pending'));
  },delay+820+(g.roundWinners.length-1)*140);
 }
 function animate(before,after,geometry,previousStatus,reducedMotion){
  if(!ctx||!after)return 0;
  const {app,rect,fly,state,sound}=ctx;
  const flyFace=(c,from,to,kind,delay=0,duration=780)=>fly(c,from,rect(to),kind,delay,to,card,duration);
  const tableCard=id=>app.querySelector(`.ll-discards [data-visible-card="${CSS.escape(id)}"]`);
  const newRound=(before?before.id!==after.id||before.round!==after.round:previousStatus==='lobby');
  if(newRound&&!reducedMotion){
   const from=rect(app.querySelector('.draw-pile'))||drawOrigin();
   if(!app.querySelector('.ll-table').getClientRects().length)return 0;
   after.setAside.forEach((c,i)=>flyFace(c,from,app.querySelector(`.ll-table [data-visible-card="${CSS.escape(c.id)}"]`),'set-aside',i*260));
   return after.setAside.length?1490:0;
  }
  if(!before||before.id!==after.id)return 0;
  const prior=geometry.loveLetter,pending=after.pendingPlay,last=after.lastPlay;
  const handFrom=(id,cardId)=>geometry.hand.get(cardId)||prior?.hands.get(id);
  if(pending?.targetId&&pending.targetId!==before.pendingPlay?.targetId&&!reducedMotion){
   const node=opponentHand(pending.targetId),from=prior?.hands.get(pending.targetId),to=rect(node);
   if(from&&to){
    const x=from.x+from.w/2-to.x-to.w/2,y=from.y+from.h/2-to.y-to.h/2;
    node.animate([{transform:`translate(${x}px,${y}px) scale(${from.w/to.w},${from.h/to.h})`},{transform:'none'}],{duration:300,easing:'ease-out'});
   }
  }
  if(pending?.stage==='reveal'&&!before.pendingPlay){
   sound('play');
   if(!reducedMotion){
    const to=app.querySelector('.ll-played-cards > .ll-card'),from=handFrom(pending.playerId,pending.card.id)||drawOrigin();
    const end=rect(to),flight=flyFace(pending.card,from,to,'reveal',0,900);
    if(flight&&pending.playerId!==state.selfId){
     const x=from.x+from.w/2-end.x-end.w/2,y=from.y+from.h/2-end.y-end.h/2;
     const scaleX=from.w/end.w,scaleY=from.h/end.h;
     const pose=(progress,angle)=>`perspective(650px) translate(${x*(1-progress)}px,${y*(1-progress)}px) scale(${scaleX+(1-scaleX)*progress},${scaleY+(1-scaleY)*progress}) rotateY(${angle}deg)`;
     flight.node.classList.add('ll-flipping');
     flight.animation.effect.setKeyframes([{transform:pose(0,180)},{transform:pose(.45,90),offset:.45},{transform:pose(1,0)}]);
     flight.node.querySelector('.ll-card-face').animate([
      {opacity:0},{opacity:0,offset:.449},{opacity:1,offset:.45},{opacity:1}
     ],flight.animation.effect.getTiming());
    }
   }
  }
  if(pending&&before.pendingPlay?.card.id===pending.card.id&&!reducedMotion){
   const playedCard=app.querySelector('.ll-played-cards > .ll-card'),to=rect(playedCard),from=prior?.played;
   if(to&&from&&(Math.abs(from.x-to.x)>1||Math.abs(from.y-to.y)>1)){
    playedCard.animate([{transform:`translate(${from.x-to.x}px,${from.y-to.y}px)`},{transform:'none'}],{duration:640,easing:'ease-out'});
   }
  }
  if(pending?.guess&&!before.pendingPlay?.guess&&!reducedMotion){
   const to=app.querySelector('.ll-played-cards > .ll-card + .ll-card'),end=rect(to);
   const played=rect(app.querySelector('.ll-played-cards > .ll-card'));
   if(end&&played){
    to.dataset.flightKind='guess';
    const slide=to.animate([{transform:`translateX(${played.x-end.x}px)`},{transform:'none'}],{duration:880,easing:'ease-in-out'});
    slide.finished.then(()=>delete to.dataset.flightKind,()=>{});
   }
  }
  if(pending?.matchedCard&&!before.pendingPlay?.matchedCard&&!reducedMotion){
   const revealed=opponentHand(pending.targetId);
   if(revealed){
    revealed.classList.add('ll-flipping');
    revealed.animate([{transform:'rotateY(180deg)'},{transform:'rotateY(0deg)'}],{duration:780,easing:'ease-in-out'});
    revealed.querySelector('.ll-card-face').animate([{opacity:0},{opacity:0,offset:.49},{opacity:1,offset:.50},{opacity:1}],{duration:780});
   }
  }
  if(!last||last.id===before.lastPlay?.id)return 0;
  if(!before.pendingPlay)sound('play');
  if(last.eliminatedId)sound('knockout');
  if(reducedMotion)return 0;
  const roundDiscards=new Set(last.roundDiscards);
  const swap=last.targetId&&last.card.value===6;
  if(after.roundWinners.length)awardRound(after,roundDiscards.size&&(swap||last.card.value===3)?2470:1550);
  if(before.pendingPlay?.guess&&prior?.guess){
   const guess=revealedGuess(before);
   const flight=fly(guess,prior.guess,prior.guess,'guess-dismiss',0,null,card,200);
   flight?.node.classList.add('ll-guess-flight');
   flight?.animation.effect.setKeyframes([{opacity:1},{opacity:0,transform:'scale(.85)'}]);
  }
  flyFace(last.card,prior?.played||handFrom(last.playerId,last.card.id),tableCard(last.card.id),'played-discard');
  const exchanged=id=>id===last.playerId?last.targetId:last.playerId;
  for(const p of after.players){
   const old=before.players.find(old=>old.id===p.id);
   const newDiscards=p.discards.filter(c=>c.id!==last.card.id&&!old?.discards.some(d=>d.id===c.id));
   newDiscards.forEach((c,i)=>{
    const from=prior?.effectCards.get(swap?exchanged(p.id):p.id)||handFrom(p.id,c.id),to=tableCard(c.id);
    if(roundDiscards.has(c.id)){
     const fromHand=prior?.hands.get(p.id);
     const returns=from&&fromHand&&prior?.effectCards.has(p.id)&&(swap||last.card.value===3);
     if(returns){
      const own=p.id===state.selfId,face=!swap&&own;
      fly(c,from,fromHand,swap?'swap':'comparison-return',0,null,face?card:cardBack,720);
     }
     fly(c,(returns?fromHand:from)||rect(seat(p.id)?.querySelector('.avatar')),rect(to),'round-discard',(returns?1080:120)+i*140,to,p.id===state.selfId?card:cardBack,780);
    }else flyFace(c,from,to,'effect-discard',100+i*140);
   });
  }
  if(last.card.value===3&&!roundDiscards.size){
   for(const [id,from] of prior?.effectCards||[]){
    if(id===last.eliminatedId)continue;
    const face=shownCard(before,id);
    const to=id===state.selfId?app.querySelector(`.hand [data-card="${CSS.escape(face?.id||'')}"]`):opponentHand(id);
    fly(face,from,rect(to),'comparison-return',80,to,face?card:cardBack,780);
   }
  }
  if(swap&&!roundDiscards.size){
   const incoming=id=>{
    if(id!==state.selfId)return opponentHand(id);
    const card=after.hand.find(c=>!after.draw?.cards.some(d=>d.cardId===c.id));
    return card&&app.querySelector(`.hand [data-card="${CSS.escape(card.id)}"]`);
   };
   for(const [fromId,toId,delay] of [[last.playerId,last.targetId,60],[last.targetId,last.playerId,150]]){
    const to=incoming(toId);
    const previousCard=fromId===state.selfId&&before.hand.find(c=>c.id!==last.card.id);
    const received=toId===state.selfId&&after.hand.find(c=>c.id===to?.dataset.card);
    const flight=fly(received,prior?.effectCards.get(fromId)||handFrom(fromId,previousCard?.id)||drawOrigin(),rect(to),'swap',delay,to,received?card:cardBack,850);
    if(received&&flight){
     flight.node.classList.add('ll-flipping');
     flight.node.querySelector('.ll-card-face').animate([
      {opacity:0},{opacity:0,offset:.80},{opacity:1}
     ],flight.animation.effect.getTiming());
    }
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
  return swap?1480:1400;
 }
 function help(){return `<h2 id="modal-title">Love Letter</h2><p>Classic Tempest edition &middot; 2&ndash;4 players &middot; 16 cards. Draw one, play one. Win a round by being the last player left or holding the highest card when the draw pile runs out. Tied ranks are decided by the total value of each player’s discarded cards. If both totals also tie, those players share the win.</p><div class="ll-reference">${names.slice(1).map((name,i)=>`<div>${card({id:`reference-${i}`,value:i+1},{tabletop:true})}<p><b>${i+1} ${name}:</b> ${effects[i+1]}</p></div>`).join('')}</div><p>Choose 1, 3, 5 or 10 affection tokens to win in the lobby; the default is 5. Each round win earns one token. The first player is chosen at random; round winners lead the next round. The host starts each new round. Drawing happens automatically at the start of your turn. Tap a card to enlarge it on the left. Tap away or press Escape to clear the selection. Privately revealed cards appear briefly and then disappear. Choose Play on the right to use a highlighted hand card. Use Cards to read the character reference. One card stays face down as a reserve; with 2 players, three more are set aside face up. The Prince uses the reserve if the draw pile is empty. Handmaid protection ends at the start of your next turn.</p><p class="ll-credit">Love Letter by Seiji Kanai. Original card artwork &copy; 2012 Alderac Entertainment Group; Andrew Hepworth and Jeffrey Himmelman. <a href="https://world-of-board-games.com.sg/docs/Love-Letter.pdf" target="_blank" rel="noopener">This edition’s rulebook</a> &middot; <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=412185866" target="_blank" rel="noopener">Card scan source</a></p><button class="button dark full" data-action="close">Close</button>`;}
 return {render,selectCard,animate,capture,drawOrigin,help,card,lobbyOptions,fitStatus,shieldBadge,unmount(){clearAward();ctx=null;target=null;legacyCard=null;selected=null;activity=null;roundKey=null;}};
})();
