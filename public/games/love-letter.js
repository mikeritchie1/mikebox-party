window.LoveLetterGame=(()=>{
 let ctx=null,target=null,legacyCard=null,selected=null,activity=null,roundKey=null;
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
 function skull(label){return `<span class="ll-skull" role="img" aria-label="${label}">${ctx.icon('skull',16)}</span>`;}
 function opponent(p){
  const {state,esc}=ctx,seat=state.players.find(s=>s.id===p.id);
  const held=p.revealedHand?.length
   ? `<div class="ll-revealed">${p.revealedHand.map(c=>card(c,{tabletop:true})).join('')}</div>`
   : p.count?`<div class="opponent-cards" aria-label="${p.count} hidden character cards">${Array.from({length:p.count},()=>'<i aria-hidden="true"></i>').join('')}<span class="opponent-count">${p.count}</span></div>`:'';
  return `<article class="opponent ${p.id===state.game.actorId?'current-player':''} ${p.id===state.game.pendingPlay?.targetId?'ll-targeted':''} ${p.out?'ll-eliminated':''}" data-player-id="${p.id}">
   <div class="opponent-identity"><strong>${esc(p.name)}</strong><div class="ll-avatar-wrap">${ctx.avatar(seat,state.players.indexOf(seat))}${p.out?skull('Eliminated'):''}${tokens(p)}${held}</div></div>
   <div class="ll-seat-cards">${discards(p)}</div>
   ${p.protected&&!p.out?'<span class="ll-player-state">Protected</span>':''}
   ${ctx.host&&!seat?.bot&&!seat?.connected?`<button class="icon-button" data-action="replace" data-id="${p.id}" aria-label="Replace ${esc(p.name)} with bot">${ctx.icon('bot',17)}</button>`:''}
  </article>`;
 }
 function visibleCard(g,id){
  return [...g.hand,...g.setAside,...g.players.flatMap(p=>[...p.discards,...p.revealedHand||[]])].find(c=>c.id===id);
 }
 function inspect(c){
  const pending=ctx.state.game.pendingPlay;
  if(pending?.playerId===ctx.state.selfId)return;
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
   const trigger=id.startsWith('seen-')?'[data-ll-seen]':id.startsWith('reference-')?'[data-ll-reference]':`[data-card="${selector}"],[data-ll-inspect="${selector}"]`;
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
   ? `${moves.filter(a=>a.targetId===target).map(a=>`<button data-ll-guess="${a.guess}">${a.guess} ${names[a.guess]}</button>`).join('')}<button data-ll-back>Back</button>`
   : `${[...new Set(moves.map(a=>a.targetId))].map(id=>`<button data-ll-target="${id}">${playerAvatar(id)}${playerName(id)}${id===state.selfId?' (you)':''}</button>`).join('')}`;
  return `<div class="ll-choices" role="group" aria-label="${target?`Guess ${playerName(target)}’s card`:'Choose a player'}">${content}</div>`;
 }
 function preview(g){
  const moves=choiceMoves(g),pending=g.pendingPlay;
  const localCard=legacyCard?g.hand.find(c=>c.id===legacyCard):null;
  const inspecting=selected&&!localCard&&pending?.playerId!==ctx.state.selfId;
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
  const seenCard=!g.pendingPlay&&g.privateInfo?.cards[0];
  if(selected&&!selected.id.startsWith('reference-')&&
   selected.id!==`seen-${seenCard?.id}`&&!visibleCard(g,selected.id))selected=null;
  if(activity!==g.activity){target=null;legacyCard=null;activity=g.activity;}
  const actor=g.players.find(p=>p.id===g.actorId),roundOver=g.phase==='round-over',last=g.lastPlay;
  const lastText=last?`${g.players.find(p=>p.id===last.playerId)?.name} played ${names[last.card.value]}${last.targetId?` on ${g.players.find(p=>p.id===last.targetId)?.name}`:''}${last.guess!==null?`, guessing ${names[last.guess]}`:''}`:'';
  const status=g.finished?'Game complete':roundOver?`${g.roundWinners.map(id=>g.players.find(p=>p.id===id).name).join(' & ')} won the round`:g.actorId===state.selfId?(g.pendingPlay?'Your turn':'You drew a card. Discard one to use its effect.'):`${actor?.name||'Someone'}'s turn`;
  const move=g.pendingPlay;
  const recipient=move?.targetId?(move.targetId===state.selfId?'You':g.players.find(p=>p.id===move.targetId)?.name):null;
  const subStatus=recipient?`Target: ${recipient}${move.guess?` · Guess: ${names[move.guess]}`:''}`:move?.stage==='choose'&&move.playerId!==state.selfId?'Choosing a target':move?'':lastText;
  const opponents=g.players.filter(p=>p.id!==state.selfId),columns=1+g.setAside.length+opponents.length*1.8;
  app.innerHTML=`<section class="game-page ll-game ${g.finished?'game-finished':''} ${watch?'ll-spectating':''}" style="--ll-card-columns:${columns};--ll-opponent-column:${g.setAside.length?3:2};--opponent-count:${Math.max(1,opponents.length)}"><i class="table-size-probe" aria-hidden="true"></i>
   <div class="ll-top-area" style="--ll-aside-width:${g.setAside.length?'calc(var(--ll-card-w)*3 + 12px)':'0px'}">
    <div class="game-table"><div class="table-center"><div class="piles-group"><div class="pile-area deck-pile"><span class="pile-caption">Draw pile</span><div class="draw-pile">${g.deckCount?`<div class="card-back"><span class="pile-count">${g.deckCount}</span></div>`:'<div class="empty-pile"><span class="pile-count">0</span></div>'}</div></div></div><div class="battlefield ll-table ${g.setAside.length?'has-aside':''}">${g.setAside.map(c=>card(c,{tabletop:true})).join('')}</div></div></div>
    <div class="opponents player-roster">${opponents.map(opponent).join('')}</div>
   </div>
   <div class="game-status" role="status">${self?.out?skull('You have been eliminated'):''}${esc(status)}${subStatus?`<small class="ll-last-action" title="${esc(subStatus)}">${esc(subStatus)}</small>`:''}</div>
   <aside class="game-actions">${ctx.reactionPicker()}<button class="rail-button" data-ll-reference>Cards</button>${seenCard?'<button class="rail-button" data-ll-seen>Seen card</button>':''}</aside>
   ${!watch?ctx.renderCardHand(g.hand,c=>g.legal.some(a=>a.cardId===c.id),g.pendingPlay?.targetId===state.selfId?'ll-targeted':'',card):''}
   ${self?`<aside class="ll-self-strip" aria-label="Your played cards and tokens"><div class="ll-self-identity">${tokens(self)}</div>${discards(self)}</aside>`:''}${preview(g)}
   ${g.finished?ctx.resultWindow(`<h1>${g.winners.map(id=>esc(g.players.find(p=>p.id===id).name)).join(' & ')}<span>win${g.winners.length===1?'s':''} Love Letter</span></h1>`):roundOver?ctx.resultWindow(`${g.roundWinners.length===1?ctx.avatar(state.players.find(p=>p.id===g.roundWinners[0]),state.players.findIndex(p=>p.id===g.roundWinners[0])):''}<h1>${g.roundWinners.map(id=>esc(g.players.find(p=>p.id===id).name)).join(' & ')}<span>won the round</span></h1>`,'<button class="button result-restart" data-ll-next>Next round</button>'):''}
  </section>`;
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
  if(button.hasAttribute('data-ll-seen')){
   const seen=ctx.state.game.privateInfo?.cards[0];
   if(seen)inspect({...seen,id:`seen-${seen.id}`});
   return;
  }
  if(button.hasAttribute('data-ll-back')){target=null;refresh();}
  if(button.dataset.llTarget){target=button.dataset.llTarget;const moves=choiceMoves(ctx.state.game).filter(a=>a.targetId===target);if(moves.length===1)send(moves[0]);else refresh();}
  if(button.dataset.llGuess!==undefined)send(choiceMoves(ctx.state.game).find(a=>a.targetId===target&&a.guess===Number(button.dataset.llGuess)));
  if(button.hasAttribute('data-ll-next'))send({type:'next-round'});
  if(button.hasAttribute('data-ll-reference'))ctx.openModal(help());
 });
 function animate(before,after){
  if(!ctx||!before||before.id!==after?.id)return;
  if(Object.hasOwn(after,'pendingPlay')?!before.pendingPlay&&after.pendingPlay:after.lastPlay&&after.lastPlay.id!==before.lastPlay?.id)ctx.sound('play');
 }
 function help(){return `<h2 id="modal-title">Love Letter</h2><p>Classic Tempest edition &middot; 2&ndash;4 players &middot; 16 cards. Draw one, play one. Win a round by being the last player left or holding the highest card when the draw pile runs out. Tied ranks are decided by the total value of each player’s discarded cards. If both totals also tie, those players share the win.</p><div class="ll-reference">${names.slice(1).map((name,i)=>`<div>${card({id:`reference-${i}`,value:i+1},{tabletop:true})}<p><b>${i+1} ${name}:</b> ${effects[i+1]}</p></div>`).join('')}</div><p>Choose 1, 3, 5 or 10 affection tokens to win in the lobby; the default is 5. Each round win earns one token. The first player is chosen at random; round winners lead the next round. The host starts each new round. Drawing happens automatically at the start of your turn. Tap a card to enlarge it on the left. Tap away or press Escape to clear the selection. Use Seen card to revisit a card revealed to you. Choose Play to use a highlighted hand card, or swipe up on it to play directly. Use Cards to read the character reference. One card stays face down as a reserve; with 2 players, three more are set aside face up. The Prince uses the reserve if the draw pile is empty. Handmaid protection ends at the start of your next turn.</p><p class="ll-credit">Love Letter by Seiji Kanai. Original card artwork &copy; 2012 Alderac Entertainment Group; Andrew Hepworth and Jeffrey Himmelman. <a href="https://world-of-board-games.com.sg/docs/Love-Letter.pdf" target="_blank" rel="noopener">This edition’s rulebook</a> &middot; <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=412185866" target="_blank" rel="noopener">Card scan source</a></p><button class="button dark full" data-action="close">Close</button>`;}
 return {render,selectCard,flickCard:resolveCard,animate,help,card,lobbyOptions,unmount(){ctx=null;target=null;legacyCard=null;selected=null;activity=null;roundKey=null;}};
})();
