window.LoveLetterGame=(()=>{
 let ctx=null,selected=null,target=null,activity=null;
 const names=['','Guard','Priest','Baron','Handmaid','Prince','King','Countess','Princess'];
 const effects=['','Guess a character other than Guard.','Look at another player\'s card.','Compare cards; lower value is out.','Protected until your next turn.','Discard a hand and draw again.','Trade hands with another player.','Must play with King or Prince.','Discarding this knocks you out.'];
 function card(c,{playable=false,tabletop=false}={}){const tag=tabletop?'div':'button',index=c.value-1;return `<${tag} class="playing-card ll-card ${playable?'playable':''} ${tabletop?'table-card':''}" ${tabletop?`data-visible-card="${c.id}"`:`data-action="play" data-card="${c.id}" ${!playable?'disabled':''}`} aria-label="${tabletop?'':'Play '}${names[c.value]} (${c.value})" title="${names[c.value]}: ${effects[c.value]}"><span class="ll-card-face" style="background-position:${index%3*50}% ${Math.floor(index/3)*50}%" aria-hidden="true"></span></${tag}>`;}
 function refresh(){render(ctx);ctx.bindHandBrowsing();ctx.fit();}
 function choices(){
  const g=ctx.state.game;if(!selected)return '';
  const moves=g.legal.filter(a=>a.cardId===selected),c=g.hand.find(c=>c.id===selected);if(!moves.length||!c)return '';
  let content;
  if(!target)content=`<strong>${names[c.value]}: choose a player</strong>${[...new Set(moves.map(a=>a.targetId))].map(id=>`<button data-ll-target="${id}">${ctx.esc(g.players.find(p=>p.id===id)?.name||'')}</button>`).join('')}`;
  else content=`<strong>Guess ${ctx.esc(g.players.find(p=>p.id===target).name)}'s card</strong>${moves.filter(a=>a.targetId===target).map(a=>`<button data-ll-guess="${a.guess}">${a.guess} ${names[a.guess]}</button>`).join('')}`;
  return `<div class="ll-choices" role="group" aria-label="Resolve card">${content}<button data-ll-cancel>Cancel</button></div>`;
 }
 function render(context){
  ctx=context;const {state,app,esc}=ctx,g=state.game,self=g.players.find(p=>p.id===state.selfId),watch=!self;
  if(activity!==g.activity){selected=null;target=null;activity=g.activity;}
  const actor=g.players.find(p=>p.id===g.actorId),roundOver=g.phase==='round-over',last=g.lastPlay;
  const lastText=last?`${g.players.find(p=>p.id===last.playerId)?.name} played ${names[last.card.value]}${last.targetId?` on ${g.players.find(p=>p.id===last.targetId)?.name}`:''}${last.guess!==null?`, guessing ${names[last.guess]}`:''}`:'';
  const status=g.finished?'Game complete':roundOver?`${g.roundWinners.map(id=>g.players.find(p=>p.id===id).name).join(' & ')} won the round`:self?.out?'You are out this round':g.actorId===state.selfId?'Your turn: play one of your two cards':`${actor?.name||'Someone'}'s turn`;
  app.innerHTML=`<section class="game-page ll-game ${g.finished?'game-finished':''}"><i class="table-size-probe" aria-hidden="true"></i>
   <div class="opponents player-roster" style="--opponent-count:${Math.max(1,g.players.length-(watch?0:1))}">${g.players.filter(p=>p.id!==state.selfId).map(p=>{const seat=state.players.find(s=>s.id===p.id);return `<article class="opponent ${p.id===g.actorId?'current-player':''} ${p.out?'player-out':''}" data-player-id="${p.id}"><div class="opponent-identity"><strong>${esc(p.name)}</strong><div class="ll-avatar-hand">${ctx.avatar(seat,state.players.indexOf(seat))}<div class="opponent-cards" aria-label="${p.count} hidden character cards">${Array.from({length:p.count},()=>'<i aria-hidden="true"></i>').join('')}<span class="opponent-count">${p.count}</span></div></div></div>${p.protected||p.out?`<span class="ll-player-state">${p.protected?'Protected':'Out'}</span>`:''}${ctx.host&&!seat?.bot&&!seat?.connected?`<button class="icon-button" data-action="replace" data-id="${p.id}" aria-label="Replace ${esc(p.name)} with bot">${ctx.icon('bot',17)}</button>`:''}</article>`;}).join('')}</div>
   <div class="game-table"><div class="table-center"><div class="piles-group"><div class="pile-area deck-pile"><span class="pile-caption">Draw pile</span><div class="draw-pile">${g.deckCount?`<div class="card-back"><span class="pile-count">${g.deckCount}</span></div>`:'<div class="empty-pile"><span class="pile-count">0</span></div>'}</div></div><small class="ll-round-count">Round ${g.round}<br>${g.reservedCount} reserved</small></div><div class="battlefield ll-table" style="--ll-columns:${g.players.length+(g.setAside.length?1:0)}">
    ${g.players.map(p=>`<section class="ll-public-cards"><h3>${esc(p.name)} <span>${p.score}/${g.targetScore} favor</span></h3><div class="ll-discards" style="--count:${Math.max(1,p.discards.length)}">${p.discards.map((c,i)=>`<div class="ll-discard-slot" style="--i:${i}">${card(c,{tabletop:true})}</div>`).join('')}${p.revealedHand?.map(c=>`<div class="ll-revealed">${card(c,{tabletop:true})}<small>Held card</small></div>`).join('')||''}${!p.discards.length&&!p.revealedHand?'<span class="ll-no-cards">No cards played</span>':''}</div></section>`).join('')}
    ${g.setAside.length?`<section class="ll-public-cards"><h3>Set aside</h3><div class="ll-discards">${g.setAside.map(c=>card(c,{tabletop:true})).join('')}</div></section>`:''}
   </div></div></div>
   <div class="game-status" role="status">${esc(status)}${self?` · ${self.score}/${g.targetScore} favor`:''}${lastText?`<small class="ll-last-action" title="${esc(lastText)}">${esc(lastText)}</small>`:''}</div>
   <aside class="game-actions">${ctx.reactionPicker()}${roundOver&&ctx.host?'<button class="rail-button" data-ll-next>Next round</button>':''}<button class="rail-button" data-ll-reference>Cards</button></aside>
   ${!watch?ctx.renderCardHand(g.hand,c=>g.legal.some(a=>a.cardId===c.id),'',card):''}${choices()}
   ${g.privateInfo?`<aside class="ll-private" aria-label="Private card information"><strong>Only you: ${esc(g.players.find(p=>p.id===g.privateInfo.playerId)?.name||'')} showed ${names[g.privateInfo.cards[0].value]} (${g.privateInfo.cards[0].value})</strong><small>A snapshot from the card effect; their hand may change.</small></aside>`:''}
   ${g.finished?ctx.resultWindow(`<h1>${g.winners.map(id=>esc(g.players.find(p=>p.id===id).name)).join(' & ')}<span>win${g.winners.length===1?'s':''} Love Letter</span></h1>`):''}
  </section>`;
 }
 async function send(move){selected=null;target=null;try{await ctx.request('move',move);}catch(error){ctx.toast(error.message);refresh();} }
 function playCard(id){
  if(!ctx)return;const g=ctx.state.game,moves=g.legal.filter(a=>a.cardId===id);if(!moves.length)return;
  if(moves.length===1)return send(moves[0]);selected=id;target=null;refresh();
 }
 document.addEventListener('click',event=>{
  if(!ctx)return;const button=event.target.closest('button');if(!button||button.disabled)return;
  if(button.hasAttribute('data-ll-cancel')){selected=null;target=null;refresh();}
  if(button.dataset.llTarget){target=button.dataset.llTarget;const moves=ctx.state.game.legal.filter(a=>a.cardId===selected&&a.targetId===target);if(moves.length===1)send(moves[0]);else {refresh();}}
  if(button.dataset.llGuess!==undefined)send(ctx.state.game.legal.find(a=>a.cardId===selected&&a.targetId===target&&a.guess===Number(button.dataset.llGuess)));
  if(button.hasAttribute('data-ll-next'))send({type:'next-round'});
  if(button.hasAttribute('data-ll-reference'))ctx.openModal(help());
 });
 function animate(before,after,geometry){
  const move=after?.lastPlay;if(!ctx||!before||before.id!==after.id||!move||move.id===before.lastPlay?.id)return;
  ctx.sound('play');if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const destination=ctx.app.querySelector(`.ll-discards [data-visible-card="${move.card.id}"]`),to=ctx.cardRect(destination),from=geometry.hand.get(move.card.id)||geometry.players.get(move.playerId);
  ctx.fly(move.card,from,to,'play',0,destination,card);
 }
 function help(){return `<h2 id="modal-title">Love Letter</h2><p>Classic Tempest edition &middot; 2&ndash;4 players &middot; 16 cards. Draw one, play one. Win a round by being the last player left or holding the highest card when the draw pile runs out. Tied ranks are decided by the total value of each player’s discarded cards. If both totals also tie, those players share the win.</p><div class="ll-reference">${names.slice(1).map((name,i)=>`<div>${card({id:`reference-${i}`,value:i+1},{tabletop:true})}<p><b>${i+1} ${name}:</b> ${effects[i+1]}</p></div>`).join('')}</div><p>Win with 7 affection tokens for 2 players, 5 for 3, or 4 for 4. The first player is chosen at random; round winners lead the next round. The host starts each new round. One card stays face down as a reserve; with 2 players, three more are set aside face up. The Prince uses the reserve if the draw pile is empty. Handmaid protection ends at the start of your next turn.</p><p class="ll-credit">Love Letter by Seiji Kanai. Original card artwork &copy; 2012 Alderac Entertainment Group; Andrew Hepworth and Jeffrey Himmelman. <a href="https://world-of-board-games.com.sg/docs/Love-Letter.pdf" target="_blank" rel="noopener">This edition’s rulebook</a> &middot; <a href="https://vgarciasc.github.io/blog/posts/2020/01/05/loveletter.html" target="_blank" rel="noopener">Card scan source</a></p><button class="button dark full" data-action="close">Close</button>`;}
 return {render,playCard,animate,help,card,unmount(){ctx=null;selected=null;target=null;activity=null;}};
})();
