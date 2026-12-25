window.ShitheadGame=(()=>{
  let ctx=null,gameId=null,activity=null,sending=false,planningCard=null,selectedCards=[];
  const maxHand=(n,decks=1)=>Math.max(0,Math.floor(52*decks/Math.max(2,n))-6);
  function tileArt(){return '<div class="sh-tile-art" aria-hidden="true"><span>7<small>♣</small></span><span>10<small>♦</small></span><span>A<small>♠</small></span></div>';}
  function lobbyOptions(state,host){
    const max=maxHand(state.players.length,state.options.decks??1),size=state.options.startingHand??max;
    return `<div class="starting-hand"><span>Starting hand</span><button data-s-option="minus" aria-label="Decrease starting hand" ${!host||size<=0?'disabled':''}>-</button><output id="shithead-starting-hand">${size}</output><button data-s-option="plus" aria-label="Increase starting hand" ${!host||size>=max?'disabled':''}>+</button></div><div class="attack-options sh-win-options" aria-label="Win condition"><label><input type="checkbox" id="shithead-first-out" data-s-win="first-out" ${state.options.winCondition==='first-out'?'checked':''} ${!host?'disabled':''}>First player out wins</label><label><input type="checkbox" id="shithead-last-out" data-s-win="last-out" ${state.options.winCondition==='last-out'?'checked':''} ${!host?'disabled':''}>Last player left loses</label></div>`;
  }

  function tables(p,own=false){
    const g=ctx.state.game,planning=!ctx.state.opening&&g.phase==='planning'&&!p.ready&&g.hand.length>0;
    const canFlip=!ctx.state.opening&&own&&g.legal.some(a=>a.type==='flip');
    return `<div class="sh-table-cards ${own?'sh-own-table':''}" aria-label="${own?'Your':ctx.esc(p.name)+"'s"} table cards"><div class="sh-down-row">${Array.from({length:p.faceDownCount},(_,i)=>canFlip?`<button class="card-back sh-back" data-s-action="flip" data-slot="${i}" aria-label="Flip face-down card ${i+1}"></button>`:'<span class="card-back sh-back" aria-label="Face-down card"></span>').join('')}</div><div class="sh-up-row">${p.faceUp.map(c=>{
      const playable=!ctx.state.opening&&own&&(planning||g.source==='faceUp'&&selectable(c));
      const markup=ctx.card(c,{playable,tabletop:!own}).replace('playing-card ','playing-card sh-card ');
      return planningCard===c.id||selectedCards.includes(c.id)?markup.replace('sh-card ','sh-card sh-selected ').replace('data-action="play"','aria-pressed="true" data-action="play"'):markup;
    }).join('')}</div></div>`;
  }
  function selectable(c){
    const g=ctx.state.game,all=[...g.hand,...(g.players.find(p=>p.id===ctx.state.selfId)?.faceUp||[])],first=all.find(card=>card.id===selectedCards[0]);
    return g.legal.some(a=>a.type==='play'&&a.cardIds?.includes(c.id))&&(!first||first.rank===c.rank);
  }
  function selectCard(id){
    if(!ctx)return;const g=ctx.state.game,self=g.players.find(p=>p.id===ctx.state.selfId),cards=g.source==='hand'?g.hand:g.source==='faceUp'?self?.faceUp:[];
    const chosen=cards?.find(c=>c.id===id);if(!chosen||!selectable(chosen))return;
    selectedCards=selectedCards.includes(id)?selectedCards.filter(cardId=>cardId!==id):[...selectedCards,id];
    syncCardSelection(selectedCards);render(ctx);ctx.bindHandBrowsing();ctx.fit();
  }
  function planCard(id){
    if(!ctx)return;const g=ctx.state.game,p=g.players.find(p=>p.id===ctx.state.selfId);
    if(g.phase!=='planning'||p?.ready)return;
    if(planningCard===id){planningCard=null;render(ctx);ctx.bindHandBrowsing();ctx.fit();return;}
    const hand=g.hand.some(c=>c.id===id),previousHand=g.hand.some(c=>c.id===planningCard);
    if(planningCard&&hand!==previousHand){const move={type:'swap',handId:hand?id:planningCard,faceUpId:hand?planningCard:id};planningCard=null;send(move);}
    else {planningCard=id;render(ctx);ctx.bindHandBrowsing();ctx.fit();}
  }
  function status(){
    const {state,esc}=ctx,g=state.game,self=g.players.find(p=>p.id===state.selfId),actor=g.players.find(p=>p.id===g.actorId),mine=g.actorId===state.selfId;
    if(state.opening)return 'Dealing cards…';
    if(g.finished)return 'Game over';
    if(g.phase==='planning'&&!self)return 'Planning: players are choosing their starting cards.';
    if(g.phase==='planning')return self?.ready?'Ready! Waiting for the other players.':planningCard?'Choose a card in the other row to swap.':!g.hand.length?'Planning: review your face-up cards, then Ready.':'Planning: choose a hand card and a face-up card to swap, then Ready.';
    if(g.phase==='ace-target')return mine?'Choose a player':`${esc(actor?.name)} is choosing a player`;
    if(self?.out)return 'You’re out! Watch the remaining players finish.';
    if(!mine)return `${esc(actor?.name)}’s turn`;
    return {hand:'Your turn · play matching cards or pick up the pile',faceUp:'Your turn · play your face-up cards',faceDown:'Your turn · choose a face-down card'}[g.source];
  }
  function render(context){
    ctx=context;const {state,app,esc}=ctx,g=state.game,self=g.players.find(p=>p.id===state.selfId);
    if(gameId!==g.id||activity!==g.activity){planningCard=null;selectedCards=[];gameId=g.id;activity=g.activity;}
    const others=g.players.filter(p=>p.id!==state.selfId),top=g.pile.at(-1),canTake=g.legal.some(a=>a.type==='take'),mine=g.actorId===state.selfId;
    const hand=[...g.hand].sort((a,b)=>ctx.sortMode==='rank'?a.rank-b.rank||a.suit.localeCompare(b.suit):a.suit.localeCompare(b.suit)||a.rank-b.rank);
    const planning=g.phase==='planning',tableHand=self&&!g.hand.length&&!self.out;
    const winner=g.players.find(p=>p.id===g.winner);
    const loser=g.players.find(p=>p.id===g.loser);
    const result=winner?ctx.resultPeople([winner.id],'wins!'):loser?ctx.resultPeople([loser.id],'is the Shithead!'):ctx.resultPeople(g.winners,'Everyone is out!');
    app.innerHTML=`<section class="game-page sh-game ${planning?'sh-planning':''} ${tableHand?'sh-table-hand':''} ${!self?'sh-spectating':''}" data-opening="${state.opening?.phase||''}" style="--sh-seats:${g.players.length}">
      <div class="opponents sh-opponents player-roster" style="--opponent-count:${Math.max(1,others.length)}">${others.map(p=>{
        const seat=state.players.find(s=>s.id===p.id);
        return `<article class="opponent sh-opponent ${!state.opening&&p.id===g.actorId?'current-player':''} ${p.out?'sh-out':''}" data-player-id="${p.id}"><div class="opponent-identity"><strong>${esc(p.name)}</strong><span class="sh-avatar">${ctx.avatar(seat,state.players.indexOf(seat))}${planning&&p.ready?'<span class="sh-ready-badge" aria-label="Ready">&#128077;</span>':''}</span></div><div class="opponent-cards" aria-label="${p.count} cards">${Array.from({length:Math.min(p.count,12)},()=>'<i aria-hidden="true"></i>').join('')}<span class="opponent-count">${p.count}</span></div>${tables(p)}${ctx.timerBar(p.id)}${ctx.host&&!seat.bot&&!seat.connected?`<button class="sh-replace" data-action="replace" data-id="${p.id}">Replace with bot</button>`:''}</article>`;
      }).join('')}</div>
      <i class="table-size-probe" aria-hidden="true"></i><div class="game-table"><div class="table-center"><div class="piles-group">${ctx.discardPile(g.burnedCount)}</div><div class="battlefield sh-pile" aria-label="Play pile">${self&&!(ctx.handOnly&&tableHand)?`<div class="sh-own-table-area">${tables(self,true)}</div>`:''}<div class="sh-pile-stack ${selectedCards.length?'sh-pile-target':''}" ${selectedCards.length?'role="button" tabindex="0" aria-label="Play selected cards to pile"':''}>${top?g.pile.slice(-3).map(c=>ctx.card(c,{tabletop:true})).join(''):'<div class="empty-pile"></div>'}</div></div></div></div>
      <div class="game-status" role="status">${status()}</div>
      ${ctx.cardActionRail(state.opening?'':`${planning&&self&&!self.ready?'<button class="rail-button" data-s-action="ready">Ready</button>':''}${canTake?'<button class="rail-button take-button" data-s-action="take">Take</button>':''}${selectedCards.length?'<button class="rail-button" data-s-action="play-selected">Play</button>':''}`)}
      ${self?tableHand&&ctx.handOnly?`<div class="hand-section sh-table-hand-section">${ctx.timerBar(state.selfId,true)}<div class="sh-hand-table">${tables(self,true)}</div></div>`:ctx.renderCardHand(hand,c=>!state.opening&&(planning?!self.ready:g.source==='hand'&&selectable(c))):''}
      ${g.finished?ctx.resultWindow(result):''}
    </section>`;
    if(state.opening?.phase==='dealing'){
      const cards=[...app.querySelectorAll('.sh-own-table .sh-back,.sh-own-table .sh-card,.opponent-cards i,.hand .playing-card')];
      const remaining=Math.max(1,state.opening.endsAt-state.serverNow),duration=Math.min(400,remaining/3);
      cards.forEach((card,index)=>{card.style.animation=`sh-opening-deal ${duration}ms ease-out ${Math.max(0,(remaining-duration)*index/Math.max(1,cards.length-1))}ms both`;});
    }
    if(planningCard)app.querySelectorAll(`[data-card="${planningCard}"]`).forEach(c=>c.classList.add('sh-selected'));
    for(const id of selectedCards)app.querySelectorAll(`[data-card="${CSS.escape(id)}"]`).forEach(c=>{c.classList.add('sh-selected');c.setAttribute('aria-pressed','true');});
    if(g.phase==='ace-target'&&mine)ctx.choosePlayers(g.legal.map(a=>a.targetId),id=>send({type:'target',targetId:id}),{required:true});
  }
  async function send(move){
    if(sending)return;sending=true;
    try{await ctx.request('move',move);planningCard=null;}catch(error){ctx?.toast(error.message);}finally{sending=false;}
  }
  document.addEventListener('click',event=>{
    if(ctx&&selectedCards.length&&event.target.closest('.sh-pile-target')){send({type:'play',cardIds:[...selectedCards]});return;}
    const button=event.target.closest('[data-s-action]');if(!button||button.disabled||!ctx)return;
    if(button.dataset.sAction==='ready')send({type:'ready'});
    if(button.dataset.sAction==='take')send({type:'take'});
    if(button.dataset.sAction==='play-selected'&&selectedCards.length)send({type:'play',cardIds:[...selectedCards]});
    if(button.dataset.sAction==='flip')send({type:'flip',slot:+button.dataset.slot});
  });
  document.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)&&event.target.closest?.('.sh-pile-target')){event.preventDefault();event.target.click();}});
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-s-option]');if(!button||button.disabled)return;
    const size=state.options.startingHand??maxHand(state.players.length,state.options.decks??1);
    try{await request('set-options',{...state.options,startingHand:Math.max(0,Math.min(maxHand(state.players.length,state.options.decks??1),size+(button.dataset.sOption==='plus'?1:-1)))});}catch(error){toast(error.message);}
  });
  document.addEventListener('change',async event=>{
    if(!event.target.matches('[data-s-win]'))return;
    try{await request('set-options',{...state.options,winCondition:event.target.dataset.sWin});}catch(error){toast(error.message);}
  });
  function help(){return `<h2 id="modal-title">Shithead · House rules</h2><ol class="rules-list"><li>Before play, you normally have 45 seconds to swap hand cards with your face-up cards. Choose one card in each row to swap. Click Ready to lock in your cards; play starts when everyone is ready or time runs out.</li><li>Each player gets three face-down cards and three face-up cards. Auto deals the largest equal hand from the rest of one or two 52-card decks; leftovers are set aside. The host can choose a smaller hand. There is no draw pile or refilling.</li><li>On your turn, play one or more cards of the same rank, matching or beating the pile. Select one or more matching cards, then press Play. Tap a selected card again to deselect it. If you cannot play, pick up the whole pile and the next player starts.</li><li>Clear your hand first, then your face-up cards, then flip one face-down card at a time. A failed flip makes you pick up the pile and the flipped card. Clear that hand before flipping again.</li><li><b>2:</b> playable on anything; resets the pile to two. <b>5:</b> playable on anything; invisible, so the card below it still sets the rank. <b>7:</b> the next ordinary card must be seven or lower. <b>10:</b> playable on anything; burns the pile and you lead again.</li><li><b>Four in a row:</b> four consecutive cards of one rank burn the pile. The player who completes the four leads again. Fives interrupt a sequence of another rank.</li><li><b>Ace:</b> choose an opponent. Only A, 2, 5 or 10 can defend. An ace or five sends it back to the other person in the same pair. A two ends the exchange and resumes clockwise play; a ten burns and lets its player lead. Picking up also ends the exchange. Seven cannot defend an ace.</li><li>You are out immediately when all your hand and table cards are gone, even after an ace or five. A returned attack skips an out player and goes clockwise to the next remaining opponent. Finished players skip future turns. By default, the first player to clear all their cards wins and the game ends. The host can instead choose “Last player left loses” to continue until one player remains with cards.</li><li>Turns last 20 seconds by default; the lobby can change or disable turn timers. A timeout picks up the pile; on an empty pile, a card is played for you. Face-down cards stay hidden until played.</li></ol><button class="button dark full" data-action="close">Got it</button>`;}
  return {tileArt,lobbyOptions,render,help,planCard,selectCard,unmount(){ctx=null;planningCard=null;selectedCards=[];gameId=null;activity=null;}};
})();
