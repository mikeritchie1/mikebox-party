window.CorridorGame = (() => {
  let context, turn, mode = 'advance', pending, busy = false;
  const position = (row, col) => `--row:${row};--col:${col}`;
  const actionKey = move => `${move.type}:${move.row}:${move.col}:${move.orientation || ''}`;

  function lobbyOptions(state, host) {
    const walls = state.options.startingWalls;
    return `<div class="starting-hand"><span>Walls per player</span>
      <button data-action="corridor-walls" data-delta="-1" aria-label="Decrease walls" ${!host || walls === 0 ? 'disabled' : ''}>&#8249;</button>
      <output aria-label="Walls per player">${walls}</output>
      <button data-action="corridor-walls" data-delta="1" aria-label="Increase walls" ${!host || walls === 20 ? 'disabled' : ''}>&#8250;</button></div>`;
  }

  function wallSupply(player, label) {
    const pieces = '<i aria-hidden="true"></i>'.repeat(player.walls);
    return `<div class="corridor-supply" role="img" aria-label="${label}: ${player.walls} walls">
      <div class="corridor-wall-pieces" aria-hidden="true">${pieces}</div>
      <span class="corridor-wall-count" aria-hidden="true">${player.walls}</span>
    </div>`;
  }

  function render(next, focusSelector) {
    context = next;
    const { app, state, avatar, esc, seatColor, timerBar, host, cardActionRail, resultWindow, resultPeople } = next;
    const g = state.game, key = `${g.id}:${g.activity}:${state.selfId}`;
    if (turn !== key) { turn = key; mode = 'advance'; pending = null; }
    const actor = g.players.find(p => p.id === g.actorId);
    const mine = g.actorId === state.selfId && !g.finished && !state.paused && !state.opening;
    const selected = g.legal.find(m => actionKey(m) === pending);
    const pass = mine && g.legal.find(m => m.type === 'pass');
    const canWall = mine && g.legal.some(m => m.type === 'wall');
    const moves = new Map((mine && mode === 'advance' ? g.legal : []).filter(m => m.type === 'advance')
      .map(m => [m.row * 9 + m.col, m]));
    const pawns = new Map(g.players.map(p => [p.row * 9 + p.col, p]));
    const status = state.opening ? (state.opening.phase === 'placing' ? 'Placing pawns' : 'Players taking their seats') :
      pass ? 'Your pawn is blocked. Pass to the next player.' : g.finished ? 'Game over' : !mine ? `${esc(actor.name)}’s turn` : mode === 'advance' ?
      'Your turn · Choose a highlighted square' : selected ? 'Your turn · Confirm your wall' : 'Your turn · Choose a wall position';
    const self = g.players.find(p => p.id === state.selfId);
    const roster = g.players.filter(p => p !== self).map(p => {
      const index = state.players.findIndex(s => s.id === p.id), seat = state.players[index];
      return `<article class="corridor-seat corridor-${p.sideName}" data-player-id="${esc(p.id)}" style="--seat-color:${seatColor(p.id)}">
        ${avatar(seat, index)}<strong>${esc(p.name)}</strong>
        ${wallSupply(p, esc(p.name))}${timerBar(p.id)}
        ${host && !seat.bot && !seat.connected ? `<button class="icon-button corridor-replace" data-action="replace" data-id="${esc(p.id)}" aria-label="Replace ${esc(p.name)} with a bot" title="Replace with bot">&#129302;</button>` : ''}</article>`;
    }).join('');
    const tiles = Array.from({ length: 81 }, (_, i) => {
      const row = Math.floor(i / 9), col = i % 9, p = pawns.get(i), move = moves.get(i);
      const rowGoal = g.players.find(s => (row === 0 && s.side === 0) || (row === 8 && s.side === 2));
      const edgeColor = rowGoal || g.players.find(s => (col === 8 && s.side === 1) || (col === 0 && s.side === 3));
      const coordinate = `${'ABCDEFGHI'[col]}${row + 1}`;
      const pawn = p ? `<span class="corridor-pawn ${!state.opening && !g.finished && p.id === g.actorId ? 'is-active' : ''}" data-opening-piece="${esc(p.id)}" title="${esc(p.name)}" aria-label="${esc(p.name)}" role="img" style="--pawn:${seatColor(p.id)}"></span>` : '';
      const style = edgeColor ? `style="--goal:${seatColor(edgeColor.id)}"` : '';
      return move ? `<button class="corridor-cell corridor-step" ${style} data-corridor-move="${actionKey(move)}" aria-label="Move to ${coordinate}" ${busy ? 'disabled' : ''}></button>`
        : `<div class="corridor-cell" ${style}>${pawn}</div>`;
    }).join('');
    const wall = (w, playerId, preview = false) => `<i class="corridor-wall ${w.orientation}${preview ? ' corridor-wall-preview' : ''}" style="${position(w.row,w.col)};--wall-color:${seatColor(playerId)}" aria-hidden="true"></i>`;
    const walls = g.walls.map(w => wall(w,w.playerId)).join('');
    const preview = mine && selected?.type === 'wall' ? wall(selected,self.id,true) : '';
    const wallMode = mode !== 'advance';
    const ownWalls = self ? `<div class="corridor-wall-controls">
      ${pass ? `<button class="rail-button" data-corridor-move="${actionKey(pass)}"><small>Pass</small></button>` :
        `<button class="rail-button" data-corridor-mode="toggle" aria-pressed="${wallMode}" ${canWall ? '' : 'disabled'}><small>Place wall</small></button>`}
      <div class="corridor-own-walls" style="--seat-color:${seatColor(self.id)}">${wallSupply(self, 'Your supply')}${timerBar(self.id)}</div>
      <button class="rail-button" data-corridor-mode="rotate" aria-label="Rotate wall" ${mine && wallMode ? '' : 'disabled'}><small>Rotate wall</small></button>
    </div>` : '';
    const wallMoves = mine && mode !== 'advance' ? g.legal.filter(m => m.orientation === mode).map(m =>
      `<button class="corridor-wall-target ${mode} ${actionKey(m) === pending ? 'chosen' : ''}" style="${position(m.row,m.col)}"
        data-corridor-move="${actionKey(m)}" aria-label="Preview ${mode} wall at ${'ABCDEFGH'[m.col]}${m.row + 1}" aria-pressed="${actionKey(m) === pending}"></button>`).join('') : '';
    const actions = mine && selected ? `<button class="rail-button" data-corridor-confirm ${busy ? 'disabled' : ''}><small>Place</small></button>` : '';
    app.innerHTML = `<section class="game-page corridor-game" aria-label="Corridor game">
      <div class="corridor-table player-roster">${roster}<div class="corridor-board" aria-label="Nine by nine board">
        <div class="corridor-tiles">${tiles}</div>${walls}${wallMoves}${preview}</div></div>
      <p class="corridor-status" role="status">${status}</p>
      ${ownWalls}
      ${cardActionRail(actions, { sort: false })}
      ${g.finished ? resultWindow(resultPeople([g.winner], 'wins!')) : ''}
    </section>`;
    if (focusSelector) app.querySelector(focusSelector)?.focus({ preventScroll: true });
  }

  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-corridor-mode],[data-corridor-move],[data-corridor-confirm]');
    if (!button || busy) return;
    const { state, request, toast } = context;
    if (state.paused || state.opening || state.game.actorId !== state.selfId) return;
    if (button.dataset.corridorMode) {
      const control = button.dataset.corridorMode;
      if (control === 'rotate') {
        const preview = state.game.legal.find(m => actionKey(m) === pending);
        mode = mode === 'horizontal' ? 'vertical' : 'horizontal';
        const rotated = preview && state.game.legal.find(m => m.orientation === mode && m.row === preview.row && m.col === preview.col);
        pending = rotated ? actionKey(rotated) : null;
      } else {
        mode = mode === 'advance' ? 'horizontal' : 'advance';
        pending = null;
      }
      render(context, `[data-corridor-mode="${control}"]`);
      return;
    }
    const move = state.game.legal.find(m => actionKey(m) === (button.dataset.corridorMove || pending));
    if (!move) return;
    if (move.type === 'wall' && button.dataset.corridorMove) {
      pending = actionKey(move);
      render(context, '[data-corridor-confirm]');
      return;
    }
    busy = true;
    try { await request('move', move); }
    catch (error) { toast(error.message); }
    finally { busy = false; }
  });

  function help() {
    return `<h2 id="modal-title">How to play Corridor</h2><ol class="rules-list">
      <li>Race your pawn to any square on the edge opposite your starting side. The colored edges mark each player's goal.</li>
      <li>On your turn, move one square up, down, left or right, or place one wall. Walls block movement across two tile edges.</li>
      <li>Jump over an adjacent pawn if the space behind it is open. If a wall, the board edge or another pawn blocks the jump, you can step diagonally around the adjacent pawn.</li>
      <li>Walls cannot overlap or cross. Every player must always have a path to their goal.</li>
      <li>The lobby defaults to 10 walls each for two players, 6 for three and 5 for four. If a turn timer is enabled, a timeout passes the turn.</li>
      </ol><button class="button dark full" data-action="close">Got it</button>`;
  }

  return { render, lobbyOptions, help };
})();
