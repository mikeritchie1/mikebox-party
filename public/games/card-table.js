(() => {
  const imageUrl = card => '/games/card-table/cards/' + card.id + '.webp';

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

  function render({ app, state, esc, avatar }) {
    const { game, selfId, players } = state;
    const scroll = [...app.querySelectorAll('.ct-strip')].map(strip => strip.scrollLeft);
    const names = new Map(players.map(player => [player.id, player.name]));
    const cardButton = (card, location, owner) => `<button class="ct-card" data-action="ct-preview"
      data-card="${esc(card.id)}" data-location="${location}" aria-label="Inspect ${esc(card.label)}">
      <span class="ct-card-art"><img src="${imageUrl(card)}" alt="" width="${card.width}" height="${card.height}" loading="lazy" draggable="false"></span>
      <span class="ct-card-label">${esc(owner ?? card.label)}</span>
    </button>`;

    app.innerHTML = `<section class="ct-game" aria-label="Card Table">
      <header class="ct-title"><h1>Card Table</h1><p aria-live="polite">${game.deckCount} in the deck</p>${game.setupDeal?'<div class="ct-setup-deck card-back" aria-label="Dealing deck"></div>':''}</header>
      <ul class="ct-seats" aria-label="Player card counts">
        ${players.map((player, index) => `<li data-player-id="${esc(player.id)}">
          ${avatar(player, index)}
          <span><strong>${esc(player.name)}${player.id === selfId ? ' (you)' : ''}</strong>
          <small>${game.handCounts[player.id]} in hand</small></span>
        </li>`).join('')}
      </ul>
      <section class="ct-zone" aria-labelledby="ct-table-title">
        <div class="ct-zone-header"><h2 id="ct-table-title">Shared table</h2><span>${game.table.length} played</span></div>
        <div class="ct-strip">
          ${game.table.map(({ card, playerId }) => cardButton(card, 'table', names.get(playerId))).join('') ||
          '<p class="ct-empty">Cards played by anyone in the room appear here.</p>'}
        </div>
      </section>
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
  }

  function preview(state, button, esc) {
    const { card: id, location } = button.dataset;
    const publicEntry = location === 'table' && state.game.table.find(entry => entry.card.id === id);
    const card = location === 'hand' ? state.game.hand.find(entry => entry.id === id) : publicEntry?.card;
    if (!card) return '';

    const owner = publicEntry && state.players.find(player => player.id === publicEntry.playerId);
    const move = location === 'hand' ? 'play' : publicEntry.playerId === state.selfId ? 'take-back' : '';
    return `<div class="ct-preview">
      <h2 id="modal-title">${esc(card.label)}</h2>
      ${owner ? `<p>Played by ${esc(owner.name)}</p>` : ''}
      <img src="${imageUrl(card)}" alt="${esc(card.label)}" width="${card.width}" height="${card.height}">
      ${move ? `<button class="button dark full" data-action="ct-move" data-card="${esc(id)}" data-move="${move}">${move === 'play' ? 'Play to table' : 'Take back'}</button>` : ''}
    </div>`;
  }

  window.CardTableGame = { lobbyOptions, help, render, preview };
})();
