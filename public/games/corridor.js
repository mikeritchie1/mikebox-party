window.CorridorGame = (() => {
  const colors = ['#ffc65e', '#8be7c4', '#ff957e', '#c7b4ff'];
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

  function render(next, restoreFocus = false) {
    context = next;
    const { app, state, avatar, esc, timerBar, host, reactionPicker, resultWindow, resultPeople } = next;
    const g = state.game, key = `${g.id}:${g.activity}:${state.selfId}`;
    if (turn !== key) { turn = key; mode = 'advance'; pending = null; }
    const actor = g.players.find(p => p.id === g.actorId);
    const mine = g.actorId === state.selfId && !g.finished && !state.paused;
    const selected = g.legal.find(m => actionKey(m) === pending);
    const pass = mine && g.legal.find(m => m.type === 'pass');
    const canWall = mine && g.legal.some(m => m.type === 'wall');
    const moves = new Map((mine && mode === 'advance' ? g.legal : []).filter(m => m.type === 'advance')
      .map(m => [m.row * 9 + m.col, m]));
    const pawns = new Map(g.players.map(p => [p.row * 9 + p.col, p]));
    const status = pass ? 'Your pawn is blocked. Pass to the next player.' : g.finished ? 'Game over' : !mine ? `${esc(actor.name)}’s turn` : mode === 'advance' ?
      'Your turn · Choose a highlighted square' : selected ? 'Your turn · Confirm your wall' : 'Your turn · Choose a wall position';
    const roster = g.players.map(p => {
      const index = state.players.findIndex(s => s.id === p.id), seat = state.players[index];
      return `<article class="corridor-seat corridor-${p.sideName}" data-player-id="${esc(p.id)}" style="--seat-color:${colors[p.side]}">
        ${avatar(seat, index)}<strong>${esc(p.name)}${p.id === state.selfId ? ' (you)' : ''}</strong>
        <span>${p.walls} ${p.walls === 1 ? 'wall' : 'walls'}</span>${timerBar(p.id)}
        ${host && !seat.bot && !seat.connected ? `<button data-action="replace" data-id="${esc(p.id)}">Replace with bot</button>` : ''}</article>`;
    }).join('');
    const tiles = Array.from({ length: 81 }, (_, i) => {
      const row = Math.floor(i / 9), col = i % 9, p = pawns.get(i), move = moves.get(i);
      const edgeColor = g.players.find(s => [row === 0, col === 8, row === 8, col === 0][s.side]);
      const coordinate = `${'ABCDEFGHI'[col]}${row + 1}`;
      const pawn = p ? `<span class="corridor-pawn" title="${esc(p.name)}" aria-label="${esc(p.name)}" role="img" style="--pawn:${colors[p.side]}"><span>${p.side + 1}</span></span>` : '';
      const style = edgeColor ? `style="--goal:${colors[edgeColor.side]}"` : '';
      return move ? `<button class="corridor-cell corridor-step" ${style} data-corridor-move="${actionKey(move)}" aria-label="Move to ${coordinate}" ${busy ? 'disabled' : ''}></button>`
        : `<div class="corridor-cell" ${style}>${pawn}</div>`;
    }).join('');
    const walls = g.walls.map(w => `<i class="corridor-wall ${w.orientation}" style="${position(w.row,w.col)}" aria-hidden="true"></i>`).join('');
    const wallMoves = mine && mode !== 'advance' ? g.legal.filter(m => m.orientation === mode).map(m =>
      `<button class="corridor-wall-target ${mode} ${actionKey(m) === pending ? 'chosen' : ''}" style="${position(m.row,m.col)}"
        data-corridor-move="${actionKey(m)}" aria-label="Preview ${mode} wall at ${'ABCDEFGH'[m.col]}${m.row + 1}" aria-pressed="${actionKey(m) === pending}"></button>`).join('') : '';
    app.innerHTML = `<section class="corridor-game" aria-label="Corridor game">
      <p class="corridor-status" role="status">${status}</p>
      <div class="corridor-table">${roster}<div class="corridor-board" aria-label="Nine by nine board">
        <div class="corridor-tiles">${tiles}</div>${walls}${wallMoves}</div></div>
      <div class="corridor-actions">${pass ? `<button data-corridor-confirm data-corridor-move="${actionKey(pass)}">Pass turn</button>` : mine ? `
        <button data-corridor-mode="advance" aria-pressed="${mode === 'advance'}">Move pawn</button>
        <button data-corridor-mode="horizontal" aria-pressed="${mode === 'horizontal'}" ${canWall ? '' : 'disabled'}>Horizontal wall</button>
        <button data-corridor-mode="vertical" aria-pressed="${mode === 'vertical'}" ${canWall ? '' : 'disabled'}>Vertical wall</button>
        ${mode !== 'advance' ? `<button data-corridor-confirm ${selected && !busy ? '' : 'disabled'}>Place wall</button>` : ''}` : ''}
        ${reactionPicker()}</div>
      ${g.finished ? resultWindow(resultPeople([g.winner], 'wins!')) : ''}
    </section>`;
    if (restoreFocus) app.querySelector(pending ? '[data-corridor-confirm]' : `[data-corridor-mode="${mode}"]`)?.focus();
  }

  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-corridor-mode],[data-corridor-move],[data-corridor-confirm]');
    if (!button || busy) return;
    const { state, request, toast } = context;
    if (state.paused || state.game.actorId !== state.selfId) return;
    if (button.dataset.corridorMode) {
      mode = button.dataset.corridorMode;
      pending = null;
      render(context, true);
      return;
    }
    const move = state.game.legal.find(m => actionKey(m) === (button.dataset.corridorMove || pending));
    if (!move) return;
    if (move.type === 'wall' && button.dataset.corridorMove) {
      pending = actionKey(move);
      render(context, true);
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
