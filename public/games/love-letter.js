window.LoveLetterGame=(()=>{
 let ctx=null,target=null,legacyCard=null,activity=null;
 const names=['','Guard','Priest','Baron','Handmaid','Prince','King','Countess','Princess'];
 const effects=['','Guess a character other than Guard.','Look at another player\'s card.','Compare cards; lower value is out.','Protected until your next turn.','Discard a hand and draw again.','Trade hands with another player.','Must play with King or Prince.','Discarding this knocks you out.'];
 const rules=['',
  'Choose another unprotected player and guess their character (2–8). A correct guess eliminates them. You cannot guess Guard.',
  'Privately look at another unprotected player’s held character. You do not take or discard their card.',
  'Compare your remaining character with another unprotected player’s character. The lower number is eliminated; ties leave both players in.',
  'Other players cannot target you until your next turn begins.',
  'Choose an unprotected player, including yourself. They discard their held character without using its effect, then draw one card. Discarding Princess eliminates them. If the deck is empty, use the reserved card.',
  'Swap your remaining character with another unprotected player’s character.',
  'If you hold Countess together with Prince or King, you must discard Countess. Otherwise you may choose her normally. Discarding her has no effect.',
  'If you play or discard Princess for any reason, you are eliminated from this round.'
 ];
 const locations=[null,[0,0],[5,0],[7,0],[0,1],[2,1],[4,1],[5,1],[6,1]],tokenTargets=[1,3,5,10];
 function card(c,{playable=false,tabletop=false,inspectable=true}={}){const tag=tabletop?'div':'button',[col,row]=locations[c.value];return `<${tag} class="playing-card ll-card ${playable?'playable':''} ${tabletop?'table-card':''}" ${tabletop?`data-visible-card="${c.id}" ${inspectable?`data-ll-inspect="${c.id}" data-character="${c.value}" role="button" tabindex="0"`:''}`:`data-action="play" data-card="${c.id}"`} aria-label="${tabletop?(inspectable?'View ':''):(playable?'Play ':'View ')}${names[c.value]} (${c.value})" title="${names[c.value]}: ${effects[c.value]}"><span class="ll-card-face" style="background-position:${col/9*100}% ${row/6*100}%" aria-hidden="true"></span></${tag}>`;}
 function lobbyOptions(state,host){const index=tokenTargets.indexOf(state.options.targetScore??5);return `<div class="starting-hand ll-token-options"><span>Tokens to win</span><button data-ll-tokens="-1" aria-label="Decrease tokens to win" ${!host||index===0?'disabled':''}>&#8249;</button><output aria-label="Tokens to win">${tokenTargets[index]}</output><button data-ll-tokens="1" aria-label="Increase tokens to win" ${!host||index===tokenTargets.length-1?'disabled':''}>&#8250;</button></div>`;}
 function tokens(p){const index=ctx.state.players.findIndex(s=>s.id===p.id);return `<span class="ll-tokens ll-token-color-${index%8}" role="img" aria-label="${p.score} ${p.score===1?'token':'tokens'}" title="${p.score} ${p.score===1?'token':'tokens'}">${Array.from({length:p.score},()=>'<i aria-hidden="true"></i>').join('')}</span>`;}
 function playerAvatar(id){
  const players=ctx.state.players,index=players.findIndex(p=>p.id===id);
  return index<0?'':`<span class="ll-player-avatar" aria-hidden="true">${ctx.avatar(players[index],index)}</span>`;
 }
 function discards(p){return `<div class="ll-discards" style="--count:${Math.max(1,p.discards.length)}">${p.discards.map((c,i)=>`<div class="ll-discard-slot" style="--i:${i}">${card(c,{tabletop:true})}</div>`).join('')}${p.revealedHand?.map(c=>`<div class="ll-revealed">${card(c,{tabletop:true})}</div>`).join('')||''}</div>`;}
 function opponent(p){const {state,esc}=ctx,seat=state.players.find(s=>s.id===p.id);return `<article class="opponent ${p.id===state.game.actorId?'current-player':''} ${p.id===state.game.pendingPlay?.targetId?'ll-targeted':''} ${p.out?'player-out':''}" data-player-id="${p.id}"><div class="opponent-identity"><strong>${esc(p.name)}</strong><div class="ll-avatar-wrap">${ctx.avatar(seat,state.players.indexOf(seat))}${tokens(p)}<div class="opponent-cards" aria-label="${p.count} hidden character cards">${Array.from({length:p.count},()=>'<i aria-hidden="true"></i>').join('')}${p.count?`<span class="opponent-count">${p.count}</span>`:''}</div></div></div><div class="ll-seat-cards">${discards(p)}</div>${p.protected||p.out?`<span class="ll-player-state">${p.protected?'Protected':'Out'}</span>`:''}${ctx.host&&!seat?.bot&&!seat?.connected?`<button class="icon-button" data-action="replace" data-id="${p.id}" aria-label="Replace ${esc(p.name)} with bot">${ctx.icon('bot',17)}</button>`:''}</article>`;}
 function inspect(c){
  const g=ctx.state.game,own=g.hand.some(h=>h.id===c.id),canPlay=own&&g.legal.some(a=>a.cardId===c.id),forced=own&&g.actorId===ctx.state.selfId&&!canPlay;
  ctx.openModal(`<div class="ll-card-detail">${card(c,{tabletop:true,inspectable:false})}<article><h2 id="modal-title">${c.value} ${names[c.value]}</h2><p>${rules[c.value]}</p>${own?`<p class="ll-card-instruction">${canPlay?'Discard this card to use its effect. Keep your other character.':forced?'You must discard Countess while holding Prince or King.':'You can read your cards while waiting for your turn.'}</p>`:''}<div class="ll-detail-actions">${canPlay?`<button class="button dark" data-ll-discard="${c.id}">Discard ${names[c.value]}</button>`:''}<button class="button" data-action="close">Close</button></div></article></div>`);
 }
 function refresh(){render(ctx);ctx.bindHandBrowsing();ctx.fit();}
 function choiceMoves(g){
  if(legacyCard)return g.legal.filter(a=>a.cardId===legacyCard);
  return g.pendingPlay?.stage==='choose'?g.legal:[];
 }
 function choices(moves){
  if(!moves.length)return '';
  const {esc,state}=ctx,playerName=id=>esc(state.game.players.find(p=>p.id===id).name);
  const content=target
   ? `<strong>Guess ${playerName(target)}’s card</strong>${moves.filter(a=>a.targetId===target).map(a=>`<button data-ll-guess="${a.guess}">${a.guess} ${names[a.guess]}</button>`).join('')}<button data-ll-back>Back</button>`
   : `<strong>Choose a player</strong>${[...new Set(moves.map(a=>a.targetId))].map(id=>`<button data-ll-target="${id}">${playerAvatar(id)}${playerName(id)}${id===state.selfId?' (you)':''}</button>`).join('')}${legacyCard?'<button data-ll-back>Cancel</button>':''}`;
  return `<div class="ll-choices" role="group" aria-label="Resolve card">${content}</div>`;
 }
 function playReveal(g){
  const {esc,state}=ctx,moves=choiceMoves(g);
  const localCard=legacyCard&&moves.length?g.hand.find(c=>c.id===legacyCard):null;
  const move=g.pendingPlay||(localCard?{card:localCard,playerId:state.selfId,stage:'choose'}:null);
  if(!move)return '';
  const playerName=id=>esc(g.players.find(p=>p.id===id).name);
  const source=move.playerId===state.selfId?'You':playerName(move.playerId);
  const destination=move.targetId===state.selfId?'You':move.targetId===move.playerId?'Themself':move.targetId?playerName(move.targetId):'';
  return `<aside class="ll-play ll-play-${move.stage}" aria-label="Card being played">
   ${card(move.card,{tabletop:true,inspectable:false})}
   <div class="ll-play-body"><div class="ll-play-info" role="status">
    <strong>${localCard?names[localCard.value]:`${source} played ${names[move.card.value]}`}</strong>
    ${destination?`<div class="ll-play-recipient"><span aria-hidden="true">&rarr;</span>${playerAvatar(move.targetId)}<span>Target: ${destination}${move.guess?`<small>Guess: ${names[move.guess]}</small>`:''}</span></div>`:move.stage==='choose'&&!moves.length?'<small>Choosing a target…</small>':''}
   </div>${choices(moves)}</div>
  </aside>`;
 }
 function render(context){
  ctx=context;const {state,app,esc}=ctx,g=state.game,self=g.players.find(p=>p.id===state.selfId),watch=!self;
  if(activity!==g.activity){target=null;legacyCard=null;activity=g.activity;}
  const actor=g.players.find(p=>p.id===g.actorId),roundOver=g.phase==='round-over',last=g.lastPlay;
  const lastText=last?`${g.players.find(p=>p.id===last.playerId)?.name} played ${names[last.card.value]}${last.targetId?` on ${g.players.find(p=>p.id===last.targetId)?.name}`:''}${last.guess!==null?`, guessing ${names[last.guess]}`:''}`:'';
  const status=g.finished?'Game complete':roundOver?`${g.roundWinners.map(id=>g.players.find(p=>p.id===id).name).join(' & ')} won the round`:self?.out?'You are out this round':g.actorId===state.selfId?(g.pendingPlay?'Your turn':'You drew a card. Discard one to use its effect.'):`${actor?.name||'Someone'}'s turn`;
  const opponents=g.players.filter(p=>p.id!==state.selfId),columns=1+(g.setAside.length?3:0)+opponents.length*2;
  app.innerHTML=`<section class="game-page ll-game ${g.finished?'game-finished':''} ${watch?'ll-spectating':''}" style="--ll-card-columns:${columns};--ll-opponent-column:${g.setAside.length?3:2}"><i class="table-size-probe" aria-hidden="true"></i>
   <div class="ll-top-area" style="--ll-aside-width:${g.setAside.length?'calc(var(--ll-card-w)*3 + 12px)':'0px'}">
    <div class="game-table"><div class="table-center"><div class="piles-group"><div class="pile-area deck-pile"><span class="pile-caption">Draw pile</span><div class="draw-pile">${g.deckCount?`<div class="card-back"><span class="pile-count">${g.deckCount}</span></div>`:'<div class="empty-pile"><span class="pile-count">0</span></div>'}</div></div></div><div class="battlefield ll-table ${g.setAside.length?'has-aside':''}">${g.setAside.map(c=>card(c,{tabletop:true})).join('')}</div></div></div>
    <div class="opponents player-roster" style="--opponent-count:${Math.max(1,opponents.length)}">${opponents.map(opponent).join('')}</div>
   </div>
   <div class="game-status" role="status">${esc(status)}${lastText&&!g.pendingPlay?`<small class="ll-last-action" title="${esc(lastText)}">${esc(lastText)}</small>`:''}</div>
   <aside class="game-actions">${ctx.reactionPicker()}<button class="rail-button" data-ll-reference>Cards</button></aside>
   ${!watch?ctx.renderCardHand(g.hand,c=>g.legal.some(a=>a.cardId===c.id),g.pendingPlay?.targetId===state.selfId?'ll-targeted':'',card):''}
   ${self?`<aside class="ll-self-strip" aria-label="Your played cards and tokens"><div class="ll-self-identity">${tokens(self)}</div>${discards(self)}</aside>`:''}${playReveal(g)}
   ${g.privateInfo&&!g.pendingPlay?`<aside class="ll-private" aria-label="Private card information"><strong>Only you: ${esc(g.players.find(p=>p.id===g.privateInfo.playerId)?.name||'')} showed ${names[g.privateInfo.cards[0].value]} (${g.privateInfo.cards[0].value})</strong><small>A snapshot from the card effect; their hand may change.</small></aside>`:''}
   ${g.finished?ctx.resultWindow(`<h1>${g.winners.map(id=>esc(g.players.find(p=>p.id===id).name)).join(' & ')}<span>win${g.winners.length===1?'s':''} Love Letter</span></h1>`):roundOver?ctx.resultWindow(`${g.roundWinners.length===1?ctx.avatar(state.players.find(p=>p.id===g.roundWinners[0]),state.players.findIndex(p=>p.id===g.roundWinners[0])):''}<h1>${g.roundWinners.map(id=>esc(g.players.find(p=>p.id===id).name)).join(' & ')}<span>won the round</span></h1>`,'<button class="button result-restart" data-ll-next>Next round</button>'):''}
  </section>`;
 }
 async function send(move){if(!move)return;try{await ctx.request('move',move);}catch(error){ctx?.toast(error.message);} }
 function resolveCard(id){
  if(!ctx)return;const g=ctx.state.game,moves=g.legal.filter(a=>a.cardId===id);if(!moves.length)return;
  if(Object.hasOwn(g,'pendingPlay'))return send({type:'reveal-card',cardId:id});
  // A running server may serve newer browser files before its engine is restarted.
  const card=g.hand.find(c=>c.id===id);
  if(moves.length===1&&!(card.value===5&&moves[0].targetId))return send(moves[0]);
  legacyCard=id;target=null;refresh();
 }
 function playCard(id){if(!ctx)return;const c=ctx.state.game.hand.find(c=>c.id===id);if(!c)return;if(ctx.state.game.legal.some(a=>a.cardId===id))return resolveCard(id);inspect(c);}
 document.addEventListener('keydown',event=>{const element=event.target.closest('[data-ll-inspect]');if(element&&['Enter',' '].includes(event.key)){event.preventDefault();element.click();}});
 document.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(button?.dataset.llTokens){const index=tokenTargets.indexOf(state.options.targetScore??5),next=tokenTargets[Math.max(0,Math.min(tokenTargets.length-1,index+Number(button.dataset.llTokens)))];if(!button.disabled)request('set-options',{targetScore:next}).catch(error=>toast(error.message));return;}
  if(!ctx)return;
  const front=event.target.closest('[data-ll-inspect]');if(front){const g=ctx.state.game,visible=[...g.setAside,...g.players.flatMap(p=>[...p.discards,...p.revealedHand||[]])],c=visible.find(c=>c.id===front.dataset.llInspect)||(front.dataset.llInspect.startsWith('reference-')?{id:front.dataset.llInspect,value:Number(front.dataset.character)}:null);if(c)inspect(c);return;}
  if(!button||button.disabled)return;
  if(button.dataset.llDiscard){ctx.closeModal();resolveCard(button.dataset.llDiscard);return;}
  if(button.hasAttribute('data-ll-back')){if(!target)legacyCard=null;target=null;refresh();}
  if(button.dataset.llTarget){target=button.dataset.llTarget;const moves=choiceMoves(ctx.state.game).filter(a=>a.targetId===target);if(moves.length===1)send(moves[0]);else refresh();}
  if(button.dataset.llGuess!==undefined)send(choiceMoves(ctx.state.game).find(a=>a.targetId===target&&a.guess===Number(button.dataset.llGuess)));
  if(button.hasAttribute('data-ll-next'))send({type:'next-round'});
  if(button.hasAttribute('data-ll-reference'))ctx.openModal(help());
 });
 function animate(before,after){
  if(!ctx||!before||before.id!==after?.id)return;
  if(Object.hasOwn(after,'pendingPlay')?!before.pendingPlay&&after.pendingPlay:after.lastPlay&&after.lastPlay.id!==before.lastPlay?.id)ctx.sound('play');
 }
 function help(){return `<h2 id="modal-title">Love Letter</h2><p>Classic Tempest edition &middot; 2&ndash;4 players &middot; 16 cards. Draw one, play one. Win a round by being the last player left or holding the highest card when the draw pile runs out. Tied ranks are decided by the total value of each player’s discarded cards. If both totals also tie, those players share the win.</p><div class="ll-reference">${names.slice(1).map((name,i)=>`<div>${card({id:`reference-${i}`,value:i+1},{tabletop:true})}<p><b>${i+1} ${name}:</b> ${effects[i+1]}</p></div>`).join('')}</div><p>Choose 1, 3, 5 or 10 affection tokens to win in the lobby; the default is 5. Each round win earns one token. The first player is chosen at random; round winners lead the next round. The host starts each new round. Drawing happens automatically at the start of your turn. Tap a highlighted hand card to play directly, or hold it and flick upward. Use Cards to read the character reference. One card stays face down as a reserve; with 2 players, three more are set aside face up. The Prince uses the reserve if the draw pile is empty. Handmaid protection ends at the start of your next turn.</p><p class="ll-credit">Love Letter by Seiji Kanai. Original card artwork &copy; 2012 Alderac Entertainment Group; Andrew Hepworth and Jeffrey Himmelman. <a href="https://world-of-board-games.com.sg/docs/Love-Letter.pdf" target="_blank" rel="noopener">This edition’s rulebook</a> &middot; <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=412185866" target="_blank" rel="noopener">Card scan source</a></p><button class="button dark full" data-action="close">Close</button>`;}
 return {render,playCard,animate,help,card,lobbyOptions,unmount(){ctx=null;target=null;legacyCard=null;activity=null;}};
})();
