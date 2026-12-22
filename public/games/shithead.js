window.ShitheadGame=(()=>{
  let ctx=null,gameId=null,activity=null,sending=false,planningCard=null;
  const maxHand=(n,decks=1)=>Math.max(0,Math.floor(52*decks/Math.max(2,n))-6);
  function tileArt(){return '<div class="sh-tile-art" aria-hidden="true"><span>7<small>♣</small></span><span>10<small>♦</small></span><span>A<small>♠</small></span></div>';}
  function lobbyOptions(state,host){
    const max=maxHand(state.players.length,state.options.decks??1),size=state.options.startingHand??max;
    return `<div class="starting-hand"><span>Starting hand</span><button data-s-option="minus" aria-label="Decrease starting hand" ${!host||size<=0?'disabled':''}>-</button><output id="shithead-starting-hand">${size}</output><button data-s-option="plus" aria-label="Increase starting hand" ${!host||size>=max?'disabled':''}>+</button></div><div class="attack-options sh-win-options" aria-label="Win condition"><label><input type="checkbox" id="shithead-first-out" data-s-win="first-out" ${state.options.winCondition==='first-out'?'checked':''} ${!host?'disabled':''}>First player out wins</label><label><input type="checkbox" id="shithead-last-out" data-s-win="last-out" ${state.options.winCondition==='last-out'?'checked':''} ${!host?'disabled':''}>Last player left loses</label></div>`;
  }

  function tables(p,own=false){
    const g=ctx.state.game,planning=g.phase==='planning'&&!p.ready&&g.hand.length>0;
    const canFlip=own&&g.legal.some(a=>a.type==='flip');
    return `<div class="sh-table-cards ${own?'sh-own-table':''}" aria-label="${own?'Your':ctx.esc(p.name)+"'s"} table cards"><div class="sh-down-row">${Array.from({length:p.faceDownCount},(_,i)=>canFlip?`<button class="card-back sh-back" data-s-action="flip" data-slot="${i}" aria-label="Flip face-down card ${i+1}"></button>`:'<span class="card-back sh-back" aria-label="Face-down card"></span>').join('')}</div><div class="sh-up-row">${p.faceUp.map(c=>{
      const playable=own&&(planning||g.source==='faceUp'&&g.legal.some(a=>a.cardIds?.includes(c.id)));
      const markup=ctx.card(c,{playable,tabletop:!own}).replace('playing-card ','playing-card sh-card ');
      return planningCard===c.id?markup.replace('sh-card ','sh-card sh-selected '):markup;
    }).join('')}</div></div>`;
  }
  function planCard(id){
    if(!ctx)return;const g=ctx.state.game,p=g.players.find(p=>p.id===ctx.state.selfId);
    if(g.phase!=='planning'||p?.ready)return;
    if(planningCard===id){planningCard=null;render(ctx);return;}
    const hand=g.hand.some(c=>c.id===id),previousHand=g.hand.some(c=>c.id===planningCard);
    if(planningCard&&hand!==previousHand){const move={type:'swap',handId:hand?id:planningCard,faceUpId:hand?planningCard:id};planningCard=null;send(move);}
    else {planningCard=id;render(ctx);ctx.fit?.();}
  }
  function status(){
    const {state,esc}=ctx,g=state.game,self=g.players.find(p=>p.id===state.selfId),actor=g.players.find(p=>p.id===g.actorId),mine=g.actorId===state.selfId;
    if(g.finished)return 'Game over';
    if(g.phase==='planning'&&!self)return 'Planning: players are choosing their starting cards.';
    if(g.phase==='planning')return self?.ready?'Ready! Waiting for the other players.':planningCard?'Choose a card in the other row to swap.':!g.hand.length?'Planning: review your face-up cards, then Ready.':'Planning: choose a hand card and a face-up card to swap, then Ready.';
    if(g.phase==='ace-target')return mine?'Choose who receives your ace':`${esc(actor?.name)} is choosing an ace target`;
    if(self?.out)return 'You’re out! Watch the remaining players finish.';
    if(g.acePair)return `${mine?'Your turn':esc(actor?.name)+'’s turn'} · ace exchange: A or 5 returns it, 2 resets, 10 burns`;
    if(!mine)return `${esc(actor?.name)}’s turn`;
    return {hand:'Your turn · play matching cards or pick up the pile',faceUp:'Your turn · play your face-up cards',faceDown:'Your turn · choose a face-down card'}[g.source];
  }
  function render(context){
    ctx=context;const {state,app,esc}=ctx,g=state.game,self=g.players.find(p=>p.id===state.selfId);
    if(gameId!==g.id||activity!==g.activity){planningCard=null;gameId=g.id;activity=g.activity;}
    const others=g.players.filter(p=>p.id!==state.selfId),top=g.pile.at(-1),canTake=g.legal.some(a=>a.type==='take'),mine=g.actorId===state.selfId;
    const hand=[...g.hand].sort((a,b)=>ctx.sortMode==='rank'?a.rank-b.rank||a.suit.localeCompare(b.suit):a.suit.localeCompare(b.suit)||a.rank-b.rank);
    const planning=g.phase==='planning',tableHand=self&&!g.hand.length&&!self.out;
    app.innerHTML=`<section class="game-page sh-game ${planning?'sh-planning':''} ${tableHand?'sh-table-hand':''} ${!self?'sh-spectating':''}" style="--sh-seats:${g.players.length}">
      <div class="opponents sh-opponents player-roster" style="--opponent-count:${Math.max(1,others.length)}">${others.map(p=>{
        const seat=state.players.find(s=>s.id===p.id);
        return `<article class="opponent sh-opponent ${p.id===g.actorId?'current-player':''} ${p.out?'sh-out':''}" data-player-id="${p.id}"><div class="opponent-identity"><strong>${esc(p.name)}</strong><span class="sh-avatar">${ctx.avatar(seat,state.players.indexOf(seat))}${planning&&p.ready?'<span class="sh-ready-badge" aria-label="Ready">&#128077;</span>':''}</span></div><div class="opponent-cards" aria-label="${p.count} cards">${Array.from({length:Math.min(p.count,12)},()=>'<i aria-hidden="true"></i>').join('')}<span class="opponent-count">${p.count}</span></div>${tables(p)}${ctx.timerBar(p.id)}${ctx.host&&!seat.bot&&!seat.connected?`<button class="sh-replace" data-action="replace" data-id="${p.id}">Replace with bot</button>`:''}</article>`;
      }).join('')}</div>
      <i class="table-size-probe" aria-hidden="true"></i><div class="game-table"><div class="table-center"><div class="piles-group"><div class="pile-area discard-area"><span class="pile-caption">Discard Pile</span><div class="discard-pile">${g.burnedCount?`<div class="card-back discarded"><span class="pile-count" aria-label="${g.burnedCount} discarded cards">${g.burnedCount}</span></div>`:'<div class="empty-pile"><span class="pile-count" aria-label="0 discarded cards">0</span></div>'}</div></div></div><div class="battlefield sh-pile" aria-label="Play pile">${self&&!(ctx.handOnly&&tableHand)?`<div class="sh-own-table-area">${tables(self,true)}</div>`:''}<div class="sh-pile-stack">${top?g.pile.slice(-3).map(c=>ctx.card(c,{tabletop:true})).join(''):'<div class="empty-pile"></div>'}</div></div></div></div>
      <div class="game-status" role="status">${status()}</div><aside class="game-actions">${self?`<button class="rail-button" data-action="sort" aria-label="Sort cards: ${ctx.sortMode==='rank'?'Numbers':'Suits'}">${ctx.sortMode==='rank'?'123':'&#9824;&#9829;'}<small>${ctx.sortMode==='rank'?'Numbers':'Suits'}</small></button>`:''}${ctx.reactionPicker()}<div class="turn-actions">${planning&&self&&!self.ready?'<button class="rail-button" data-s-action="ready">Ready</button>':''}${canTake?'<button class="rail-button take-button" data-s-action="take">Take</button>':''}</div></aside>
      ${g.phase==='ace-target'&&mine?`<div class="sh-targets" aria-label="Choose ace target">${g.legal.map(a=>`<button data-s-action="target" data-target="${a.targetId}">Send to ${esc(g.players.find(p=>p.id===a.targetId).name)}</button>`).join('')}</div>`:''}
      ${self?tableHand&&ctx.handOnly?`<div class="hand-section sh-table-hand-section">${ctx.timerBar(state.selfId,true)}<div class="sh-hand-table">${tables(self,true)}</div></div>`:ctx.renderCardHand(hand,c=>planning?!self.ready:g.source==='hand'&&g.legal.some(a=>a.cardIds?.includes(c.id))):''}
      ${g.finished?`<section class="sh-result" role="status"><span>ALL CARDS ON THE TABLE</span><h1>${g.winner?`${esc(g.players.find(p=>p.id===g.winner).name)} wins!`:g.loser?`${esc(g.players.find(p=>p.id===g.loser).name)} is the Shithead!`:'Everyone is out!'}</h1><p>${g.winners.length?`First out: ${esc(g.players.find(p=>p.id===g.winners[0]).name)}`:''}</p>${ctx.host?'<div><button data-action="restart">Play again</button><button data-action="rematch">Go to lobby</button></div>':'<p>Waiting for the host to start another game.</p>'}</section>`:''}
    </section>`;
    if(planningCard)app.querySelectorAll(`[data-card="${planningCard}"]`).forEach(c=>c.classList.add('sh-selected'));
  }
  async function send(move){
    if(sending)return;sending=true;
    try{await ctx.request('move',move);planningCard=null;}catch(error){ctx?.toast(error.message);}finally{sending=false;}
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-s-action]');if(!button||button.disabled||!ctx)return;
    if(button.dataset.sAction==='ready')send({type:'ready'});
    if(button.dataset.sAction==='take')send({type:'take'});
    if(button.dataset.sAction==='flip')send({type:'flip',slot:+button.dataset.slot});
    if(button.dataset.sAction==='target')send({type:'target',targetId:button.dataset.target});
  });
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-s-option]');if(!button||button.disabled)return;
    const size=state.options.startingHand??maxHand(state.players.length,state.options.decks??1);
    try{await request('set-options',{...state.options,startingHand:Math.max(0,Math.min(maxHand(state.players.length,state.options.decks??1),size+(button.dataset.sOption==='plus'?1:-1)))});}catch(error){toast(error.message);}
  });
  document.addEventListener('change',async event=>{
    if(!event.target.matches('[data-s-win]'))return;
    try{await request('set-options',{...state.options,winCondition:event.target.dataset.sWin});}catch(error){toast(error.message);}
  });
  function help(){return `<h2 id="modal-title">Shithead · House rules</h2><ol class="rules-list"><li>Before play, you have 45 seconds to swap hand cards with your face-up cards. Choose one card in each row to swap. Click Ready to lock in your cards; play starts when everyone is ready or time runs out.</li><li>Each player gets three face-down cards and three face-up cards. Auto deals the largest equal hand from the rest of one or two 52-card decks; leftovers are set aside. The host can choose a smaller hand. There is no draw pile or refilling.</li><li>On your turn, play one or more cards of the same rank, matching or beating the pile. Click a card to play, or hold to browse and flick up. If you cannot play, pick up the whole pile and the next player starts.</li><li>Clear your hand first, then your face-up cards, then flip one face-down card at a time. A failed flip makes you pick up the pile and the flipped card. Clear that hand before flipping again.</li><li><b>2:</b> playable on anything; resets the pile to two. <b>5:</b> playable on anything; invisible, so the card below it still sets the rank. <b>7:</b> the next ordinary card must be seven or lower. <b>10:</b> playable on anything; burns the pile and you lead again.</li><li><b>Four in a row:</b> four consecutive cards of one rank burn the pile. The player who completes the four leads again. Fives interrupt a sequence of another rank.</li><li><b>Ace:</b> choose an opponent. Only A, 2, 5 or 10 can defend. An ace or five sends it back to the other person in the same pair. A two ends the exchange and resumes clockwise play; a ten burns and lets its player lead. Picking up also ends the exchange. Seven cannot defend an ace.</li><li>You are out immediately when all your hand and table cards are gone, even after an ace or five. A returned attack skips an out player and goes clockwise to the next remaining opponent. Finished players skip future turns. By default, the first player to clear all their cards wins and the game ends. The host can instead choose “Last player left loses” to continue until one player remains with cards.</li><li>Turns last 20 seconds. A timeout picks up the pile; on an empty pile, a card is played for you. Face-down cards stay hidden until played.</li></ol><button class="button dark full" data-action="close">Got it</button>`;}
  return {tileArt,lobbyOptions,render,help,planCard,unmount(){ctx=null;planningCard=null;gameId=null;activity=null;}};
})();
