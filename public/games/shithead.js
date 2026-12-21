window.ShitheadGame=(()=>{
  let ctx=null,selected=[],gameId=null,activity=null,sending=false;
  const suits={clubs:'♣',diamonds:'♦',hearts:'♥',spades:'♠'};
  const rank=n=>({11:'J',12:'Q',13:'K',14:'A'}[n]||n);
  const special={2:'Reset',5:'Invisible',7:'Seven or lower',10:'Burn',14:'Send the ace'};
  const maxHand=n=>Math.max(0,Math.floor(52/Math.max(2,n))-6);
  function tileArt(){return '<div class="sh-tile-art" aria-hidden="true"><span>7<small>♣</small></span><span>10<small>♦</small></span><span>A<small>♠</small></span></div>';}
  function lobbyOptions(state,host){
    const max=maxHand(state.players.length),size=state.options.startingHand;
    return `<label class="sh-starting-hand">Starting hand<select id="shithead-starting-hand" ${!host?'disabled':''}><option value="auto" ${size===null?'selected':''}>Auto · maximum equal deal (${max} each)</option>${Array.from({length:21},(_,n)=>`<option value="${n}" ${size===n?'selected':''}>${n} card${n===1?'':'s'}${n>max?' · too many for this lobby':''}</option>`).join('')}</select></label><label class="sh-starting-hand">Win condition<select id="shithead-win-condition" ${!host?'disabled':''}><option value="first-out" ${state.options.winCondition==='first-out'?'selected':''}>First player out wins</option><option value="last-out" ${state.options.winCondition==='last-out'?'selected':''}>Last player left loses</option></select></label><span class="sh-deal-note">3 face down + 3 face up each · no draw pile</span>`;
  }
  function card(c,{selectable=false,chosen=false,small=false}={}){
    const red=['hearts','diamonds'].includes(c.suit),label=`${rank(c.rank)} of ${c.suit}`,tag=selectable?'button':'span';
    return `<${tag} class="sh-card ${red?'sh-red':''} ${small?'sh-small':''} ${chosen?'sh-selected':''}" ${selectable?`data-s-action="select" data-card="${c.id}" aria-pressed="${chosen}"`:''} aria-label="${label}" ${selectable?'type="button"':''}><span class="sh-corner">${rank(c.rank)}<small>${suits[c.suit]}</small></span><span class="sh-suit" aria-hidden="true">${suits[c.suit]}</span>${!small&&special[c.rank]?`<small class="sh-power">${special[c.rank]}</small>`:''}</${tag}>`;
  }
  function tables(p,own=false){
    const g=ctx.state.game,canFlip=own&&g.legal.some(a=>a.type==='flip');
    return `<div class="sh-table-cards ${own?'sh-own-table':''}" aria-label="${own?'Your':ctx.esc(p.name)+'’s'} table cards"><div class="sh-down-row">${Array.from({length:p.faceDownCount},(_,i)=>canFlip?`<button class="sh-card sh-back" data-s-action="flip" data-slot="${i}" aria-label="Flip face-down card ${i+1}"><span>?</span></button>`:'<span class="sh-card sh-back" aria-label="Face-down card"><span>?</span></span>').join('')}</div><div class="sh-up-row">${p.faceUp.map(c=>card(c,{small:!own,selectable:own&&g.source==='faceUp'&&g.legal.some(a=>a.cardIds?.includes(c.id)),chosen:selected.includes(c.id)})).join('')}</div></div>`;
  }
  function clock(id){
    const timer=ctx.state.game.timer;
    if(!timer?.playerIds.includes(id))return '';
    const left=Math.max(0,timer.endsAt-Date.now()-ctx.offset),duration=timer.duration;
    return `<span class="sh-clock" role="timer" aria-label="30 second turn"><i style="--sh-left:${left}ms;--sh-progress:${Math.min(1,left/duration)}"></i></span>`;
  }
  function status(){
    const {state,esc}=ctx,g=state.game,self=g.players.find(p=>p.id===state.selfId),actor=g.players.find(p=>p.id===g.actorId),mine=g.actorId===state.selfId;
    if(g.finished)return 'Game over';
    if(g.phase==='ace-target')return mine?'Choose who receives your ace':`${esc(actor?.name)} is choosing an ace target`;
    if(self?.out)return 'You’re out! Watch the remaining players finish.';
    if(g.acePair)return `${mine?'Your turn':esc(actor?.name)+'’s turn'} · ace exchange: A or 5 returns it, 2 resets, 10 burns`;
    if(!mine)return `${esc(actor?.name)}’s turn`;
    return {hand:'Your turn · play matching cards or pick up the pile',faceUp:'Your turn · play your face-up cards',faceDown:'Your turn · choose a face-down card'}[g.source];
  }
  function render(context){
    ctx=context;const {state,app,esc}=ctx,g=state.game,self=g.players.find(p=>p.id===state.selfId);
    if(gameId!==g.id||activity!==g.activity){selected=[];gameId=g.id;activity=g.activity;}
    const available=g.source==='hand'?g.hand:self?.faceUp||[];
    selected=selected.filter(id=>available.some(c=>c.id===id));
    const others=g.players.filter(p=>p.id!==state.selfId),top=g.pile.at(-1),canTake=g.legal.some(a=>a.type==='take'),mine=g.actorId===state.selfId;
    const restriction=g.acePair?'Ace exchange':!g.effective?'Any card':g.effective.rank===7?'7 or lower':`${rank(g.effective.rank)} or higher`;
    app.innerHTML=`<section class="sh-game ${!self?'sh-spectating':''}">
      <div class="sh-opponents" style="--sh-players:${Math.max(1,others.length)}">${others.map(p=>{
        const seat=state.players.find(s=>s.id===p.id);
        return `<article class="sh-opponent ${p.id===g.actorId?'sh-active':''} ${p.out?'sh-out':''}" data-player-id="${p.id}"><div class="sh-player-identity">${ctx.avatar(seat,state.players.indexOf(seat))}<strong>${esc(p.name)}</strong><small>${p.out?'Out ✓':`${p.count} in hand`}</small></div>${tables(p)}${clock(p.id)}${ctx.host&&!seat.bot&&!seat.connected?`<button class="sh-replace" data-action="replace" data-id="${p.id}">Replace with bot</button>`:''}</article>`;
      }).join('')}</div>
      <div class="sh-middle"><aside class="sh-stats"><span><b>${g.burnedCount}</b> burned</span><span><b>${g.unusedCount}</b> set aside</span><span>2 reset · 5 invisible<br>7 lower · 10 burn · A send</span></aside>
      <div class="sh-pile" aria-label="Play pile"><span class="sh-pile-label">${g.pile.length} card${g.pile.length===1?'':'s'} on the pile</span><div class="sh-pile-stack">${top?g.pile.slice(-3).map(c=>card(c)).join(''):'<span class="sh-empty-pile">Start a<br>new pile</span>'}</div><strong class="sh-restriction">${restriction}</strong>${top?.rank===5&&g.effective?`<span class="sh-invisible-note">Under the 5: ${rank(g.effective.rank)}${suits[g.effective.suit]}</span>`:''}</div>
      <aside class="sh-actions">${canTake?'<button class="sh-take" data-s-action="take">Pick up pile</button>':''}${ctx.reactionPicker()}</aside></div>
      <div class="sh-status ${mine?'sh-your-turn':''}" role="status">${status()}${clock(state.selfId)}</div>
      ${g.phase==='ace-target'&&mine?`<div class="sh-targets" aria-label="Choose ace target">${g.legal.map(a=>`<button data-s-action="target" data-target="${a.targetId}">Send to ${esc(g.players.find(p=>p.id===a.targetId).name)}</button>`).join('')}</div>`:''}
      ${self?`<footer class="sh-own-area"><div class="sh-own-table-area"><span>Your table · ${self.faceUp.length} up / ${self.faceDownCount} down</span>${tables(self,true)}</div><div class="sh-hand-area"><div class="sh-hand-heading"><strong>${self.out?'All cards cleared!':`Your hand · ${g.hand.length}`}</strong>${g.hand.length||g.source==='faceUp'?`<button data-s-action="play" ${!selected.length||sending?'disabled':''}>Play${selected.length?` ${selected.length} card${selected.length===1?'':'s'}`:' selected'}</button>`:''}</div><div class="sh-hand" aria-label="Your Shithead hand">${g.hand.map(c=>card(c,{selectable:g.source==='hand'&&g.legal.some(a=>a.cardIds?.includes(c.id)),chosen:selected.includes(c.id)})).join('')}${!g.hand.length?`<p>${self.out?'You’re out.':g.source==='faceUp'?'Your hand is clear. Play your face-up table cards.':g.phase==='ace-target'?'Choose who plays next.':'Choose a face-down card from your table.'}</p>`:''}</div></div></footer>`:'<p class="sh-watch-note">Spectating · players’ hands and face-down cards stay private</p>'}
      <p class="sh-log" aria-live="polite">${esc(g.log[0]||'')}</p>
      ${g.finished?`<section class="sh-result" role="status"><span>ALL CARDS ON THE TABLE</span><h1>${g.winner?`${esc(g.players.find(p=>p.id===g.winner).name)} wins!`:g.loser?`${esc(g.players.find(p=>p.id===g.loser).name)} is the Shithead!`:'Everyone is out!'}</h1><p>${g.winners.length?`First out: ${esc(g.players.find(p=>p.id===g.winners[0]).name)}`:''}</p>${ctx.host?'<div><button data-action="restart">Play again</button><button data-action="rematch">Go to lobby</button></div>':'<p>Waiting for the host to start another game.</p>'}</section>`:''}
    </section>`;
  }
  async function send(move){
    if(sending)return;sending=true;
    try{await ctx.request('move',move);selected=[];}catch(error){ctx?.toast(error.message);}finally{sending=false;}
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-s-action]');if(!button||button.disabled||!ctx)return;
    const g=ctx.state.game;
    if(button.dataset.sAction==='select'){
      const all=[...g.hand,...g.players.find(p=>p.id===ctx.state.selfId).faceUp],c=all.find(c=>c.id===button.dataset.card);
      if(!c)return;
      if(selected.includes(c.id))selected=selected.filter(id=>id!==c.id);
      else{if(selected.length&&all.find(c=>c.id===selected[0]).rank!==c.rank)selected=[];selected.push(c.id);}
      render(ctx);return;
    }
    if(button.dataset.sAction==='play')send({type:'play',cardIds:[...selected]});
    if(button.dataset.sAction==='take')send({type:'take'});
    if(button.dataset.sAction==='flip')send({type:'flip',slot:+button.dataset.slot});
    if(button.dataset.sAction==='target')send({type:'target',targetId:button.dataset.target});
  });
  document.addEventListener('change',async event=>{
    if(!['shithead-starting-hand','shithead-win-condition'].includes(event.target.id))return;
    const startingHand=document.querySelector('#shithead-starting-hand').value,winCondition=document.querySelector('#shithead-win-condition').value;
    try{await request('set-options',{startingHand:startingHand==='auto'?null:+startingHand,winCondition});}catch(error){toast(error.message);}
  });
  function help(){return `<h2 id="modal-title">Shithead · House rules</h2><ol class="rules-list"><li>Each player gets three face-down cards and three face-up cards. Auto deals the largest equal hand from the rest of a 52-card deck; leftovers are set aside. The host can choose a smaller hand. There is no draw pile or refilling.</li><li>On your turn, play one or more cards of the same rank, matching or beating the pile. Select cards, then Play. If you cannot play, pick up the whole pile and the next player starts.</li><li>Clear your hand first, then your face-up cards, then flip one face-down card at a time. A failed flip makes you pick up the pile and the flipped card. Clear that hand before flipping again.</li><li><b>2:</b> playable on anything; resets the pile to two. <b>5:</b> playable on anything; invisible, so the card below it still sets the rank. <b>7:</b> the next ordinary card must be seven or lower. <b>10:</b> playable on anything; burns the pile and you lead again.</li><li><b>Four in a row:</b> four consecutive cards of one rank burn the pile. The player who completes the four leads again. Fives interrupt a sequence of another rank.</li><li><b>Ace:</b> choose an opponent. Only A, 2, 5 or 10 can defend. An ace or five sends it back to the other person in the same pair. A two ends the exchange and resumes clockwise play; a ten burns and lets its player lead. Picking up also ends the exchange. Seven cannot defend an ace.</li><li>You are out immediately when all your hand and table cards are gone, even after an ace or five. A returned attack skips an out player and goes clockwise to the next remaining opponent. Finished players skip future turns. By default, the first player to clear all their cards wins and the game ends. The host can instead choose “Last player left loses” to continue until one player remains with cards.</li><li>Turns last 30 seconds. A timeout picks up the pile; on an empty pile, a card is played for you. Face-down cards stay hidden until played.</li></ol><button class="button dark full" data-action="close">Got it</button>`;}
  return {tileArt,lobbyOptions,render,help,unmount(){ctx=null;selected=[];gameId=null;activity=null;}};
})();
