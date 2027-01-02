window.DeadDrop = (() => {
  const teams = ['red', 'blue'];
  const label = {red:'Red', blue:'Blue', neutral:'Neutral', assassin:'Assassin'};
  const motion = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let ctx, root, previous, selected, pending, timer;
  const queued = [];
  const game = () => ctx.state.game;
  const can = type => game().legal.some(m => m.type === type);
  const find = selector => root.querySelector(selector);
  const seat = id => ctx.state.players.find(p => p.id === id);
  const name = id => ctx.esc(seat(id).name);
  const role = key => '<span class="dd-tag" data-role="'+key+'">'+label[key]+'</span>';

  function lobbyOptions({options, isHost, adultDeckAvailable}) {
    const adultSelected = options.wordDeck === 'adult';
    return `<fieldset class="dd-deck-options" ${isHost?'':'disabled'}>
      <legend>Word deck</legend>
      <label><input type="radio" name="dd-word-deck" value="normal" ${adultSelected?'':'checked'}> Normal</label>
      <label><input type="radio" name="dd-word-deck" value="adult" ${adultSelected?'checked':''} ${adultDeckAvailable?'':'disabled'}> Not safe for work${adultDeckAvailable?'':' (unavailable)'}</label>
    </fieldset>
    <div class="dd-intro"><b>Two teams</b> · Find all 6 agents · Avoid the assassin</div>`;
  }

  function help() {
    return `<h2 id="modal-title">How to play Codenames</h2>
      <p><b>Red vs Blue</b> · Find all six of your agents to win. Use your own phone and keep the clue-givers’ screens private.</p>
      <p><b>Setup</b> · The host can randomize the words, shuffle teams and tap a teammate to make them the clue-giver. OK locks the board and picks a starting team.</p>
      <p><b>Clues</b> · Both clue-givers see the secret key. Link your team’s words by meaning with one new word and a number. For example, “forest 2” could mean moss and leaf. Avoid spelling, positions and forms of visible words. Type your clue or say it aloud and send just the number. Type for bot teammates.</p>
      <p><b>Guessing</b> · Talk it over. The highlighted guesser taps a word and confirms the flip. Teammates take turns flipping, up to the clue count. After one guess you can end early.</p>
      <p><b>Red and blue agents</b> · Each agent counts toward its own team’s total. Finding an opposing agent also ends your turn.</p>
      <p><b>Neutral</b> · Your turn ends. Neither team scores.</p>
      <p><b>Assassin</b> · Your team loses immediately.</p>`;
  }

  function unmount() {
    clearTimeout(timer);
    root = ctx = previous = selected = pending = timer = null;
    queued.length = 0;
  }

  async function send(type, data = {}) {
    if (pending || !can(type)) return;
    const {id:gameId, activity} = game();
    const task = pending = ctx.request('move', {type, gameId, activity, ...data});
    try { await task; }
    catch (error) { if (pending === task) ctx.toast(error.message); }
    finally { if (pending === task) pending = null; }
  }

  function click(event) {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    const { move, index, handler } = button.dataset;
    if (handler) return send('handler', {id:handler});
    if (index !== undefined && can('flip')) {
      selected = selected === +index ? null : +index;
      updateSelection();
      controls();
    } else if (move === 'flip') send(move, {index:selected});
    else if (move) send(move);
  }

  function mount() {
    ctx.app.innerHTML = `<section class="dd-game game-page">
      <aside class="dd-team" data-team="red"></aside>
      <section class="dd-center">
        <header class="dd-status" role="status"></header>
        <div class="dd-board" aria-label="Word board"></div>
        <footer class="dd-controls"></footer>
      </section>
      <aside class="dd-team" data-team="blue"></aside>
      <aside class="game-actions"></aside></section>`;
    root = ctx.app.querySelector('.dd-game');
    root.addEventListener('click', click);
    root.addEventListener('submit', event => {
      event.preventDefault();
      const form = event.target.elements;
      send('clue', {word:form.word.value, count:Number(form.count.value)});
    });
  }

  function roster() {
    const g = game();
    const before = new Map([...root.querySelectorAll('[data-player-id]')].map(node => [node.dataset.playerId, ctx.rect(node)]));
    for (const team of teams) {
      const panel = find('[data-team="'+team+'"]');
      panel.classList.toggle('dd-active', g.team === team && !g.finished);
      const members = g.players.filter(p => p.team === team);
      const body = members.map(p => {
        const player = seat(p.id);
        const choose = can('handler') && !p.handler;
        return `<button class="dd-seat" data-player-id="${p.id}" ${choose?'data-handler="'+p.id+'"':'disabled'}
          aria-label="${choose?'Make clue-giver · ':''}${name(p.id)}">
          ${ctx.avatar(player, player.slot)}
          <span><strong>${p.id === ctx.state.selfId ? 'You' : name(p.id)}</strong>
          <small>${!player.connected?'Offline':p.handler?'Clue-giver':'Guesser'}</small></span></button>`;
      }).join('');
      const html = `<h2>${label[team]} <span>${g.scores[team]}<small> / ${g.goal}</small></span></h2>${body}`;
      if (panel.source !== html) {
        panel.source = html;
        panel.innerHTML = html;
        if (motion()) for (const node of panel.querySelectorAll('[data-player-id]')) {
          const from = before.get(node.dataset.playerId), to = ctx.rect(node);
          if (from && to && (from.x !== to.x || from.y !== to.y)) {
            node.animate([{transform:`translate(${from.x-to.x}px,${from.y-to.y}px)`},{transform:'none'}],
              {duration:480,easing:'ease-in-out'});
          }
        }
      }
    }
  }

  function status() {
    const g = game();
    let title, subtitle;
    if (ctx.state.opening) {
      title = 'Meet the teams';
      subtitle = 'Find all 6 agents · Avoid the assassin';
    } else if (g.phase === 'setup') {
      title = 'Choose the board';
      subtitle = can('begin') ? 'Tap a player to make them clue-giver' : 'Waiting for the host to confirm';
    } else {
      const who = g.actorId && name(g.actorId);
      if (g.finished) title = label[g.winner] + ' wins!';
      else if (g.phase === 'clue') title = role(g.team) + (can('clue')?' Give your clue':' '+who+' is giving a clue');
      else {
        const handler = g.players.find(player => player.team === g.team && player.handler);
        const clue = g.clue.word || (seat(handler.id)?.bot ? 'Bot has no clue' : 'Spoken clue');
        title = role(g.team)+' '+ctx.esc(clue)+' · '+g.clue.count;
      }
      const card = g.last && g.cards[g.last.index];
      if (card?.role === 'assassin') subtitle = `${label[g.last.team]} found the assassin · ${ctx.esc(card.word)}`;
      else if (card) subtitle = `${ctx.esc(card.word)} · ${label[card.role]}${g.last.point ? ' · +1 '+label[g.last.point] : ' · Turn over'}`;
      else subtitle = 'Find all 6 agents · Avoid the assassin';
    }
    const header = find('.dd-status');
    header.innerHTML = '<strong>'+title+'</strong><span>'+subtitle+'</span>';
  }

  function controls() {
    const g = game(), footer = find('.dd-controls');
    let html;
    if (ctx.state.opening) html = '';
    else if (g.finished) {
      html = ctx.state.isHost ? '<button data-action="restart">Play again</button><button data-action="rematch">Go to lobby</button>' : 'Waiting for the host';
    } else if (g.phase === 'setup') {
      html = can('begin') ? '<button data-move="shuffle">Shuffle teams</button><button data-move="randomize">Randomize</button><button class="dd-primary" data-move="begin">OK</button>'
        : 'Red vs Blue · One clue-giver per team';
    } else if (can('clue')) {
      html = `<form><input name="word" maxlength="20" aria-label="Clue" placeholder="Type or say clue" autocomplete="off">
        <select name="count" aria-label="Clue count">${Array.from({length:g.goal},(_,i)=>'<option>'+(i+1)+'</option>').join('')}</select>
        <button class="dd-primary" type="submit">Send clue</button></form>`;
    } else if (can('flip')) {
      html = `<span>${g.left} left</span>` + (selected == null ? '<b>Tap a word</b>' :
        `<button class="dd-primary" data-move="flip">Flip ${ctx.esc(g.cards[selected].word)}</button>`) +
        (can('end') ? '<button data-move="end">End turn</button>' : '');
    } else if (g.phase === 'guess') {
      html = '<b>'+name(g.actorId)+' is guessing</b> · '+g.left+' left';
    } else html = g.key ? 'Private key · Keep your screen hidden' : 'Listen for one word and a number';
    if (footer.source !== html) {
      footer.source = html;
      footer.innerHTML = html;
    }
  }

  function updateSelection() {
    for (const tile of root.querySelectorAll('.dd-tile')) {
      tile.setAttribute('aria-pressed', String(selected === Number(tile.dataset.index)));
    }
  }

  function front(card, i) {
    const key = card.role && !card.open ? role(card.role) : '';
    return `<span class="dd-face dd-front"><i>${String(i+1).padStart(2,'0')}</i><b>${ctx.esc(card.word)}</b>${key}</span>`;
  }

  function flyPoint({index, point}) {
    const tile = ctx.rect(find('[data-index="'+index+'"]'));
    const score = ctx.rect(find('[data-team="'+point+'"] h2 span'));
    const origin = ctx.rect(root);
    const chip = document.createElement('span');
    chip.className = 'dd-point';
    chip.dataset.role = point;
    chip.textContent = '+1';
    chip.setAttribute('aria-hidden','true');
    root.append(chip);
    const x = tile.x + tile.w/2, y = tile.y + tile.h/2;
    const dx = score.x + score.w/2 - x, dy = score.y + score.h/2 - y;
    chip.style.left = x-origin.x+'px';
    chip.style.top = y-origin.y+'px';
    const flight = chip.animate([
      {transform:'scale(0)'},
      {transform:'scale(1.12)',offset:.22},
      {transform:`translate(${dx*.45}px,${dy*.45-30}px) scale(1)`,offset:.6},
      {transform:`translate(${dx}px,${dy}px) scale(.35)`,opacity:0}
    ],{duration:540,delay:330,fill:'both',easing:'ease-in-out'});
    flight.onfinish = () => chip.remove();
  }

  function board() {
    const g = game(), grid = find('.dd-board');
    const initial = !grid.children.length;
    const changed = !initial && previous.cards[0].word !== g.cards[0].word;
    const flip = !initial && g.last && !previous.cards[g.last.index].open;
    if (initial) grid.innerHTML = g.cards.map((_,i) =>
      `<button class="dd-tile" data-index="${i}"><span class="dd-hinge"></span></button>`).join('');
    g.cards.forEach((card, i) => {
      const tile = grid.children[i], hinge = tile.firstChild;
      const old = previous?.cards[i];
      tile.disabled = card.open || !can('flip');
      tile.setAttribute('aria-label', card.word + (card.role ? ' · '+label[card.role] : ''));
      if (!initial && card.word === old.word && card.open === old.open && card.role === old.role) return;
      if (card.open) {
        if (!hinge.firstChild) hinge.innerHTML = front(card, i);
        hinge.insertAdjacentHTML('beforeend', `<span class="dd-face dd-back" data-role="${card.role}"><b>${label[card.role]}</b><small>${ctx.esc(card.word)}</small></span>`);
        tile.classList.add('dd-open');
      } else {
        const face = front(card, i);
        if (changed && motion()) {
          // Keep the old face attached until the new one has rotated into view.
          hinge.insertAdjacentHTML('beforeend',face);
          const oldFace = hinge.firstChild;
          hinge.lastChild.style.transform = 'rotateX(180deg)';
          const turn = hinge.animate([{transform:'rotateX(0)'},{transform:'rotateX(180deg)'}],
            {duration:480,delay:i*16,easing:'ease-in-out',fill:'both'});
          turn.onfinish = () => {
            oldFace.remove();
            hinge.lastChild.style.transform = '';
            turn.cancel();
          };
        } else {
          hinge.innerHTML = face;
          if (initial && motion()) {
            const dx = (2-i%5)*108, dy = (1.5-Math.floor(i/5))*110;
            hinge.animate([{transform:`translate(${dx}%,${dy}%) rotate(-9deg) scale(.82)`},{transform:'none'}],
              {duration:450,delay:i*18,fill:'backwards',easing:'cubic-bezier(.2,.7,.3,1)'});
          }
        }
      }
    });
    updateSelection();
    if (flip || changed || initial) ctx.sound(flip?'piece':'deal');
    if (!motion()) return 0;
    if (changed || initial) return 840;
    if (flip && g.last.point) {
      flyPoint(g.last);
      return 870;
    }
    return flip ? 580 : 0;
  }

  function render(context) {
    if (previous?.id !== context.state.game.id || !root?.isConnected) unmount();
    // Finish the current turn of the cards even if a faster client acts again.
    if (timer) {
      if (queued.at(-1)?.state.game.activity === context.state.game.activity) queued.pop();
      queued.push(context);
      return;
    }
    ctx = context;
    if (!root) mount();
    const g = game();
    find('.game-actions').innerHTML = ctx.reactionPicker();
    const changed = previous?.activity !== g.activity;
    if (changed) selected = null;
    const paint = () => {
      roster();
      status();
      controls();
    };
    const wait = ctx.state.opening ? 0 : board();
    if (wait) {
      root.inert = true;
      if (!previous) paint();
      timer = setTimeout(() => {
        root.inert = false;
        timer = null;
        paint();
        while (!timer && queued.length) render(queued.shift());
      }, wait);
    } else {
      paint();
    }
    previous = g;
  }

  return {render, unmount, lobbyOptions, help};
})();
