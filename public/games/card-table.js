(() => {
  const imageUrl = card => '/games/card-table/cards/' + card.id + '.webp';
  let previous;

  function lobbyOptions(state, host) {
    const count = state.options.startingHand;
    return `<div class="starting-hand">
      <span>Starting hand</span>
      <button data-action="starting-minus" aria-label="Decrease starting hand" ${!host || count <= 1 ? 'disabled' : ''}>−</button>
      <output aria-label="Starting hand size">${count}</output>
      <button data-action="starting-plus" aria-label="Increase starting hand" ${!host || count >= 12 ? 'disabled' : ''}>+</button>
    </div><span class="ct-lobby-count">${state.deckSize} cards · All sets</span>`;
  }

  function help() {
    return `<h2 id="modal-title">How to play Card Table</h2>
      <ul class="quick-rules">
        <li>Everyone starts with a private hand from one deck that mixes all sets.</li>
        <li>Draw whenever you like. Tap any card to look at it up close.</li>
        <li>Play a card to show it on the shared table, or take back one you played.</li>
        <li>There are no turns or scores.</li>
      </ul>
      <button class="button dark full" data-action="close">Close</button>`;
  }

  function render({ app, state, esc, avatar, rect, fly, flip, reactionControl, handOnly }) {
    const { game, selfId, players } = state;
    const scroll = [...app.querySelectorAll('.ct-strip')].map(strip => strip.scrollLeft);
    const positions = new Map([...app.querySelectorAll('.ct-card')].map(card=>[card.dataset.card,rect(card)]));
    const oldSeats = new Map([...app.querySelectorAll('.ct-seats [data-player-id]')].map(seat=>[seat.dataset.playerId,rect(seat.querySelector('.avatar'))]));
    const names = new Map(players.map(player => [player.id, player.name]));
    const cardButton = (card, location, owner) => `<button class="ct-card" data-action="ct-preview"
      data-card="${esc(card.id)}" data-location="${location}" aria-label="Inspect ${esc(card.label)}">
      <span class="ct-card-art"><img src="${imageUrl(card)}" alt="" width="${card.width}" height="${card.height}" loading="lazy" draggable="false"></span>
      <span class="ct-card-label">${esc(owner ?? card.label)}</span>
    </button>`;

    app.innerHTML = `<section class="ct-game" aria-label="Card Table" data-opening="${state.opening?.phase||''}">
      <header class="ct-title"><h1>Card Table</h1><p aria-live="polite">${game.deckCount} in the deck</p>${selfId ? reactionControl() : ''}</header>
      <ul class="ct-seats" aria-label="Player card counts">
        ${players.map((player, index) => `<li data-player-id="${esc(player.id)}">
          ${avatar(player, index)}
          <span><strong>${esc(player.name)}${player.id === selfId ? ' (you)' : ''}</strong>
          <small>${game.handCounts[player.id]} in hand</small></span>
          ${handOnly&&player.id!==selfId?`<span class="ct-seat-backs" aria-hidden="true">${Array.from({length:Math.min(game.handCounts[player.id],7)},()=>'<i class="card-back"></i>').join('')}</span>`:''}
        </li>`).join('')}
      </ul>
      ${handOnly?'':`<section class="ct-zone" aria-labelledby="ct-table-title">
        <div class="ct-zone-header"><h2 id="ct-table-title">Shared table</h2><span>${game.table.length} played</span></div>
        <div class="ct-strip">
          ${game.table.map(({ card, playerId }) => cardButton(card, 'table', names.get(playerId))).join('') ||
          '<p class="ct-empty">Cards played by anyone in the room appear here.</p>'}
        </div>
      </section>`}
      ${selfId ? `<section class="ct-zone ct-hand" aria-labelledby="ct-hand-title">
        <div class="ct-zone-header"><h2 id="ct-hand-title">Your hand <small>${game.hand.length}</small></h2>
        <button class="button ct-draw" data-action="ct-draw" ${game.deckCount ? '' : 'disabled'}>${game.deckCount ? 'Draw a card' : 'Deck empty'}</button></div>
        <div class="ct-strip">
          ${game.hand.map(card => cardButton(card, 'hand')).join('') || '<p class="ct-empty">Your hand is empty.</p>'}
        </div>
      </section>` : ''}
    </section>`;
    app.querySelectorAll('.ct-strip').forEach((strip, index) => {
      strip.scrollLeft = scroll[index] || 0;
    });
    if(previous?.code===state.code&&previous.game!==game&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const deck=rect(app.querySelector('.ct-title p'));
      const oldHand=new Set(previous.game.hand.map(c=>c.id));
      const oldTable=new Set(previous.game.table.map(entry=>entry.card.id));
      const tableOwners=new Map(game.table.map(entry=>[entry.card.id,entry.playerId]));
      for(const card of app.querySelectorAll('.ct-card')){
        const id=card.dataset.card,from=positions.get(id);
        const moved=card.dataset.location==='hand'?!oldHand.has(id):!oldTable.has(id);
        const to=rect(card);
        if(!to)continue;
        if(!moved&&!from)continue;
        if(moved){
          const origin=from??oldSeats.get(tableOwners.get(id))??deck;
          const copy=card.cloneNode(true);
          copy.removeAttribute('data-card');
          copy.removeAttribute('data-action');
          const flight=fly(null,origin,to,'card-table',0,card,()=>copy.outerHTML,600);
          if(flight&&card.dataset.location==='hand'&&!from)flip(flight.node,flight.animation,'draw');
          continue;
        }
        const dx=from.x-to.x,dy=from.y-to.y;
        if(Math.abs(dx)+Math.abs(dy)>1)card.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'none'}],
          {duration:cardMotionDuration(240),easing:'cubic-bezier(.35,.05,.3,1)'});
      }
    }
    previous={code:state.code,game};
  }

  function preview(state, button, esc) {
    const { card: id, location } = button.dataset;
    const publicEntry = location === 'table' && state.game.table.find(entry => entry.card.id === id);
    const card = location === 'hand' ? state.game.hand.find(entry => entry.id === id) : publicEntry?.card;
    if (!card) return '';

    const move = location === 'hand' ? 'play' : publicEntry.playerId === state.selfId ? 'take-back' : '';
    return `<aside class="ct-preview" aria-label="Selected card" data-card="${esc(id)}">
      <img src="${imageUrl(card)}" alt="${esc(card.label)}" width="${card.width}" height="${card.height}">
      ${move ? `<button class="button dark full" data-action="ct-move" data-card="${esc(id)}" data-move="${move}">${move === 'play' ? 'Play to table' : 'Take back'}</button>` : ''}
    </aside>`;
  }

  window.CardTableGame = { lobbyOptions, help, render, preview };
})();
