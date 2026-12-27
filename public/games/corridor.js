window.CorridorGame = (() => {
  let context, turn, handWall, orientation, pending, busy = false;
  let wallSlots = [];
  const position = (row, col) => `--row:${row};--col:${col}`;
  const actionKey = move => `${move.type}:${move.row}:${move.col}:${move.orientation || ''}`;

  function flyWall(source, wall) {
    if (!source || !wall || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const target = context.rect(wall);
    if (!target?.w || !target.h) return;
    const x = source.x + source.w / 2 - target.x - target.w / 2;
    const y = source.y + source.h / 2 - target.y - target.h / 2;
    const turned = (source.w > source.h) !== (target.w > target.h);
    const width = turned ? source.h : source.w;
    const height = turned ? source.w : source.h;
    return wall.animate([
      { translate: `${x}px ${y}px`, rotate: turned ? '90deg' : '0deg', scale: `${width / target.w} ${height / target.h}` },
      { translate: '0 0', rotate: '0deg', scale: '1' }
    ], { duration: 360, easing: 'cubic-bezier(.22,.75,.27,1)' });
  }

  function returnWall(source, target) {
    if (!source || !target || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const game = target.closest('.corridor-game');
    const area = context.rect(game), destination = context.rect(target);
    if (!destination?.w || !destination.h) return;
    const overlay = document.createElement('div');
    overlay.className = 'corridor-return-flight';
    overlay.setAttribute('aria-hidden', 'true');
    const wall = document.createElement('i');
    wall.className = 'corridor-wood';
    Object.assign(wall.style, {
      left: `${destination.x - area.x}px`, top: `${destination.y - area.y}px`,
      width: `${destination.w}px`, height: `${destination.h}px`
    });
    wall.style.setProperty('--wood-stain', getComputedStyle(target).getPropertyValue('--wood-stain'));
    overlay.append(wall);
    game.append(overlay);
    target.style.visibility = 'hidden';
    const finish = () => {
      target.style.removeProperty('visibility');
      overlay.remove();
    };
    const animation = flyWall(source, wall);
    if (animation) animation.finished.then(finish, finish);
    else finish();
  }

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
    const previous = context?.state.game;
    const sameHand = previous?.id === next.state.game.id && context.state.selfId === next.state.selfId;
    context = next;
    const { app, state, avatar, esc, seatColor, timerBar, host, cardActionRail, resultWindow, resultPeople } = next;
    const g = state.game, key = `${g.id}:${g.activity}:${state.selfId}`;
    const handScroll = sameHand ? app.querySelector('.corridor-hand')?.scrollLeft : 0;
    const previousHand = new Map();
    if (sameHand && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const wall of app.querySelectorAll('[data-corridor-hand]')) {
        previousHand.set(wall.dataset.corridorHand, next.rect(wall));
      }
    }
    const addedWall = previous?.id === g.id && g.walls.length === previous.walls.length + 1 ? g.walls.at(-1) : null;
    const remoteSupply = addedWall && addedWall.playerId !== state.selfId &&
      app.querySelector(`[data-player-id="${CSS.escape(addedWall.playerId)}"] .corridor-wall-pieces i:last-child`);
    const remoteSource = next.rect(remoteSupply);
    const self = g.players.find(p => p.id === state.selfId);
    if (!sameHand) wallSlots = Array.from({ length: self?.walls ?? 0 }, (_, index) => index);
    if (addedWall && addedWall.playerId === self?.id && handWall != null) wallSlots = wallSlots.filter(slot => slot !== handWall);
    if (self && wallSlots.length > self.walls) wallSlots = wallSlots.slice(0, self.walls);
    if (turn !== key) { turn = key; handWall = null; orientation = 'horizontal'; pending = null; }
    const actor = g.players.find(p => p.id === g.actorId);
    const mine = g.actorId === state.selfId && !g.finished && !state.paused && !state.opening;
    const canWall = mine && g.legal.some(m => m.type === 'wall');
    const wallMode = canWall && handWall != null;
    const selected = pending && g.legal.find(m => actionKey(m) === actionKey(pending));
    const pass = mine && g.legal.find(m => m.type === 'pass');
    const moves = new Map((mine && !wallMode ? g.legal : []).filter(m => m.type === 'advance')
      .map(m => [m.row * 9 + m.col, m]));
    const pawns = new Map(g.players.map(p => [p.row * 9 + p.col, p]));
    const sides = new Map(g.players.map(p => [p.side, p]));
    const turnHint = !moves.size && canWall ? 'Tap a wall to place it' :
      `Choose a highlighted square to move${canWall ? ', or tap a wall to place it' : ''}`;
    const status = state.opening ? (state.opening.phase === 'placing' ? 'Placing pawns' : 'Players taking their seats') :
      pass ? 'Your pawn is blocked. Pass to the next player.' : g.finished ? 'Game over' : !mine ? `${esc(actor.name)}’s turn` : !wallMode ?
      `Your turn · ${turnHint}` : selected ? 'Your turn · Confirm your wall' :
        pending ? 'Your turn · Choose a legal wall position' : 'Your turn · Choose a wall position';
    const roster = g.players.filter(p => p !== self).map(p => {
      const index = state.players.findIndex(s => s.id === p.id), seat = state.players[index];
      return `<article class="corridor-seat corridor-${p.sideName}" data-player-id="${esc(p.id)}" style="--seat-color:${seatColor(p.id)}">
        ${avatar(seat, index)}<strong>${esc(p.name)}</strong>
        ${wallSupply(p, esc(p.name))}${timerBar(p.id)}
        ${host && !seat.bot && !seat.connected ? `<button class="icon-button corridor-replace" data-action="replace" data-id="${esc(p.id)}" aria-label="Replace ${esc(p.name)} with a bot" title="Replace with bot">&#129302;</button>` : ''}</article>`;
    }).join('');
    const tiles = Array.from({ length: 81 }, (_, i) => {
      const row = Math.floor(i / 9), col = i % 9, p = pawns.get(i), move = moves.get(i);
      const rowSide = row === 0 ? 0 : row === 8 ? 2 : null;
      const colSide = col === 8 ? 1 : col === 0 ? 3 : null;
      // Each edge gets the corner at its clockwise end.
      const cornerSide = rowSide !== null && colSide !== null && ((row === 0) === (col === 8)) ? rowSide : colSide;
      const edgeColor = sides.get(cornerSide) || sides.get(rowSide) || sides.get(colSide);
      const coordinate = `${'ABCDEFGHI'[col]}${row + 1}`;
      const pawn = p ? `<span class="corridor-pawn ${!state.opening && !g.finished && p.id === g.actorId ? 'is-active' : ''}" data-opening-piece="${esc(p.id)}" title="${esc(p.name)}" aria-label="${esc(p.name)}" role="img" style="--pawn:${seatColor(p.id)}"></span>` : '';
      const style = edgeColor ? `style="--goal:${seatColor(edgeColor.id)}"` : '';
      return move ? `<button class="corridor-cell corridor-step" ${style} data-corridor-move="${actionKey(move)}" aria-label="Move to ${coordinate}" ${busy ? 'disabled' : ''}></button>`
        : `<div class="corridor-cell" ${style}>${pawn}</div>`;
    }).join('');
    const wall = (w, playerId, classes = '') => `<i class="corridor-wall corridor-wood ${w.orientation} ${classes}" style="${position(w.row,w.col)};--wood-stain:${seatColor(playerId)}" aria-hidden="true"></i>`;
    const walls = g.walls.map(w => wall(w,w.playerId)).join('');
    const preview = wallMode && pending ? wall(pending,self.id,`corridor-wall-preview${selected ? '' : ' invalid'}`) : '';
    const ownWalls = self ? `<div class="corridor-own-walls" style="--wood-stain:${seatColor(self.id)}">
      <div class="corridor-hand" role="group" aria-label="Your supply: ${self.walls} walls">
        ${wallSlots.map((slot, index) => wallMode && pending && slot === handWall ? '' : `<button class="corridor-hand-wall" data-corridor-hand="${slot}" aria-label="Wall ${index + 1}" aria-pressed="${handWall === slot}" ${canWall ? '' : 'disabled'}>
          <i class="corridor-wood" aria-hidden="true"></i></button>`).join('')}
      </div>${timerBar(self.id)}</div>` : '';
    const wallMoves = mine && wallMode ? g.legal.filter(m => m.orientation === orientation).map(m =>
      `<button class="corridor-wall-target ${m === selected ? 'chosen' : ''}" style="${position(m.row,m.col)}"
        data-corridor-move="${actionKey(m)}" aria-label="Preview ${orientation} wall at ${'ABCDEFGH'[m.col]}${m.row + 1}" aria-pressed="${m === selected}"></button>`).join('') : '';
    const placement = wallMode ? `<button class="rail-button corridor-wall-control" data-corridor-rotate aria-label="Rotate wall">Rotate</button>
      <button class="rail-button corridor-wall-control" data-corridor-confirm ${!selected || busy ? 'disabled' : ''}>Place</button>` : '';
    const actions = wallMode ? '<button class="rail-button" data-corridor-cancel aria-label="Cancel wall placement">Cancel</button>' :
      pass ? `<button class="rail-button" data-corridor-move="${actionKey(pass)}"><small>Pass</small></button>` : '';
    app.innerHTML = `<section class="game-page corridor-game" aria-label="Quoridor game">
      <div class="corridor-table player-roster">${roster}<div class="corridor-board" aria-label="Nine by nine board">
        <div class="corridor-tiles">${tiles}</div>${walls}${wallMoves}${preview}${placement}</div>
        <p class="corridor-status" role="status">${status}</p>
        ${ownWalls}</div>
      ${cardActionRail(actions, { sort: false })}
      ${g.finished ? resultWindow(resultPeople([g.winner], 'wins!')) : ''}
    </section>`;
    if (handScroll && self) app.querySelector('.corridor-hand').scrollLeft = handScroll;
    for (const wall of app.querySelectorAll('[data-corridor-hand]')) {
      const from = previousHand.get(wall.dataset.corridorHand);
      if (from) next.animateCardReflow(wall, from, 160);
    }
    if (remoteSource) flyWall(remoteSource, app.querySelectorAll('.corridor-board > .corridor-wall')[g.walls.length - 1]);
    if (focusSelector) app.querySelector(focusSelector)?.focus({ preventScroll: true });
  }

  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-corridor-hand],[data-corridor-rotate],[data-corridor-move],[data-corridor-confirm],[data-corridor-cancel]');
    if (!button || button.disabled || busy) return;
    const { state, request, toast } = context;
    if (state.paused || state.opening || state.game.actorId !== state.selfId) return;
    if (button.hasAttribute('data-corridor-cancel')) {
      const index = handWall;
      const source = context.rect(context.app.querySelector('.corridor-wall-preview'));
      handWall = pending = null;
      orientation = 'horizontal';
      const selector = `[data-corridor-hand="${index}"]`;
      render(context, selector);
      returnWall(source, context.app.querySelector(`${selector} i`));
      return;
    }
    if (button.hasAttribute('data-corridor-rotate')) {
      orientation = orientation === 'horizontal' ? 'vertical' : 'horizontal';
      if (pending) pending = { ...pending, orientation };
      render(context, '[data-corridor-rotate]');
      return;
    }
    if (button.dataset.corridorHand != null) {
      const index = Number(button.dataset.corridorHand);
      handWall = handWall === index ? null : index;
      orientation = 'horizontal';
      pending = null;
      render(context, `[data-corridor-hand="${index}"]`);
      return;
    }
    const move = state.game.legal.find(m => actionKey(m) === (button.dataset.corridorMove || (pending && actionKey(pending))));
    if (!move) return;
    if (move.type === 'wall' && button.dataset.corridorMove) {
      const { app, rect } = context;
      const source = rect(app.querySelector('.corridor-wall-preview') || app.querySelector(`[data-corridor-hand="${handWall}"] i`));
      pending = move;
      render(context, '[data-corridor-confirm]');
      flyWall(source, app.querySelector('.corridor-wall-preview'));
      return;
    }
    busy = true;
    try { await request('move', move); }
    catch (error) { toast(error.message); }
    finally { busy = false; }
  });

  function help() {
    return `<h2 id="modal-title">How to play Quoridor</h2><ol class="rules-list">
      <li>Race your pawn to any square on the edge opposite your starting side. The colored edges mark each player's goal.</li>
      <li>On your turn, move one square up, down, left or right, or place one wall. Walls block movement across two tile edges.</li>
      <li>Jump over an adjacent pawn if the space behind it is open. If the square directly behind them is blocked by a wall, the board edge, or another pawn, you may land on an open square to either side of that adjacent pawn, provided no wall blocks the move. This is the only kind of diagonal move.</li>
      <li>Walls cannot overlap or cross. Every player must always have a path to their goal.</li>
      <li>The lobby defaults to 10 walls each for two players, 6 for three and 5 for four. If a turn timer is enabled, a timeout passes the turn.</li>
      </ol><button class="button dark full" data-action="close">Got it</button>`;
  }

  return { render, lobbyOptions, help };
})();
