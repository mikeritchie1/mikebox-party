window.ColanderGame = (() => {
  const rounds = ['Describe it', 'One word', 'Charades'];
  const rules = ['Describe the phrase without saying it.', 'Give exactly one word as your clue.', 'Act it out without talking.'];
  const teams = ['Team Coral', 'Team Teal'];
  let ctx, gameKey, words, page, busy, previous, clock;

  function unmount() {
    clearInterval(clock);
    ctx = null;
    gameKey = null;
  }

  function render(context) {
    ctx = context;
    const { app, state, esc, avatar, resultWindow, reactionPicker } = ctx;
    const game = state.game;
    const focusedInput = document.activeElement?.id === 'calendar-word' ? document.activeElement : null;
    const key = game.id + ':' + state.selfId;
    if (key !== gameKey) {
      gameKey = key;
      words = ['', '', ''];
      page = 0;
      busy = false;
      previous = null;
    }
    const me = game.players.find(player => player.id === state.selfId);
    const actor = state.players.find(player => player.id === game.actorId);
    const mine = actor?.id === me?.id && !!me;
    const submitted = game.submittedIds.includes(me?.id);
    const deposit = previous && game.submittedIds.some(id => !previous.submittedIds.includes(id));
    const drawn = game.clue && previous?.clue?.id !== game.clue.id;
    const scored = previous?.remaining > game.remaining && ['turn', 'summary', 'finished'].includes(game.phase);
    const totals = teams.map((_, index) => game.scores.reduce((sum, row) => sum + row[index], 0));
    const clueStage = ['ready', 'turn'].includes(game.phase);
    const teamPanels = teams.map((team, index) => `<section class="calendar-team">
      <h2>${team} <span>${totals[index]}</span></h2>
      <div class="calendar-roster">${state.players.filter(player => game.players.find(seat => seat.id === player.id)?.team === index).map(player => `
        <div class="calendar-seat opponent" data-player-id="${esc(player.id)}">${avatar(player, player.slot)}<strong>${esc(player.name)}</strong>
        ${game.phase === 'writing' && game.submittedIds.includes(player.id) ? '<span aria-label="Slips submitted">✓</span>' :
          game.phase === 'writing' && player.bot ? `<span aria-label="Slips written">${game.botWritten[player.id] ?? 0}/3</span>` : ''}</div>`).join('')}</div>
      ${clueStage ? `<p class="calendar-stack ${scored && game.team === index ? 'calendar-land' : ''}">${game.scores[game.round][index] ? '<i aria-hidden="true"></i>' : ''}${game.scores[game.round][index]} this round</p>` : ''}
    </section>`).join('');
    const scoreboard = `<table class="calendar-scores"><thead><tr><th scope="col">Round</th>${teams.map(team => `<th scope="col">${team}</th>`).join('')}</tr></thead>
      <tbody>${game.scores.slice(0, game.round + 1).map(([coral, teal], index) => `<tr><th scope="row">${rounds[index]}</th><td>${coral}</td><td>${teal}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th><td>${totals[0]}</td><td>${totals[1]}</td></tr></tfoot></table>`;
    const button = (action, label, disabled = false) => `<button class="button dark" data-calendar="${action}" ${disabled ? 'disabled' : ''}>${label}</button>`;
    let content = '';
    if (state.opening) content = '<p>Players taking their seats</p>';
    else if (game.phase === 'writing') {
      content = me && !submitted ? `<form class="calendar-slip">
        <p>Slip ${page + 1} of 3</p><label for="calendar-word">Type a word or phrase</label>
        <input id="calendar-word" maxlength="80" value="${esc(words[page])}" required autocomplete="off">
        <div class="calendar-controls">${page ? '<button type="button" class="button outline" data-calendar="back">Back</button>' : ''}
        <button class="button dark" type="submit" ${busy || state.paused ? 'disabled' : ''}>${page === 2 ? 'Ready' : 'Next'}</button></div>
        </form>` : `<p>${game.submittedIds.length} of ${game.players.length} players have added their slips.</p>`;
    } else if (game.phase === 'shuffle') content = '<p>Shuffling the slips</p>';
    else if (game.phase === 'summary') {
      content = `<h2>Round ${game.round + 1} complete</h2>${scoreboard}${me ? button('next-round', 'Next round', state.paused) : ''}`;
    } else if (clueStage) {
      content = `<p>${esc(actor?.name)} gives clues for ${teams[game.team]}.</p>
        ${game.phase === 'ready'
          ? mine ? button('start', 'Start', state.paused) : state.isHost && !actor?.connected && !actor?.bot ? button('skip-offline', 'Pass to the next team', state.paused) : '<p>Waiting for the clue giver to start.</p>'
          : `<output class="calendar-clock" aria-label="Seconds remaining"></output>
            ${mine && game.clue ? `<div class="calendar-slip calendar-clue ${drawn ? 'calendar-draw' : ''}"><strong>${esc(game.clue.text)}</strong></div>${button('correct', 'Correct', state.paused)}`
              : `<p>${actor?.bot ? 'The bot is simulating guesses.' : me?.team === game.team ? 'Guess out loud.' : 'Listen to the guessing team.'}</p>`}`}
        <p>${game.remaining} slips left</p>`;
    }
    const bowl = `<div class="calendar-bowl-area" aria-hidden="true">
      ${(game.phase === 'writing' ? game.submittedIds.length : game.remaining) ? '<i class="calendar-bowl-slips"></i>' : ''}
      ${deposit ? '<i class="calendar-fold"></i>'.repeat(3) : ''}
      <div class="calendar-bowl ${game.phase === 'shuffle' ? 'calendar-shake' : ''} ${!game.round ? 'calendar-first-shuffle' : ''}"></div></div>`;
    const final = game.finished ? resultWindow(`<h2>${totals[0] === totals[1] ? 'It’s a tie!' : teams[totals[0] > totals[1] ? 0 : 1] + ' wins!'}</h2>${scoreboard}`) : '';
    app.innerHTML = `<section class="calendar-game game-page">
      <div class="calendar-stage">
        ${game.phase !== 'writing' ? `<p>Round ${game.round + 1} of ${game.roundCount}</p><h1>${rounds[game.round]}</h1><p>${rules[game.round]}</p>` : '<h1>Fill the colander</h1>'}
        ${bowl}${content}
      </div><div class="calendar-teams">${teamPanels}</div>
      <aside class="game-actions">${reactionPicker()}</aside>${final}</section>`;
    previous = game;
    const form = app.querySelector('.calendar-slip:is(form)');
    if (form) {
      const input = form.querySelector('input');
      if (focusedInput) {
        input.focus({ preventScroll: true });
        input.setSelectionRange(focusedInput.selectionStart, focusedInput.selectionEnd);
      }
      input.addEventListener('input', () => { words[page] = input.value; });
      form.addEventListener('submit', event => {
        event.preventDefault();
        if (!words[page].trim()) { input.focus(); return; }
        if (page === 2) send('submit', { words: words.slice() });
        else { page++; render(ctx); app.querySelector('#calendar-word')?.focus(); }
      });
    }
    clearInterval(clock);
    const output = app.querySelector('.calendar-clock');
    if (output && game.timer) {
      const tick = () => {
        const ms = game.timer.paused ? game.timer.remaining : game.timer.endsAt - Date.now() - ctx.offset;
        output.value = Math.max(0, Math.ceil(ms / 1000));
        const correct = app.querySelector('[data-calendar="correct"]');
        if (correct) correct.disabled = state.paused || ms <= 0;
      };
      tick();
      clock = setInterval(tick, 100);
    }
  }

  async function send(type, fields = {}) {
    if (busy || ctx.state.paused) return;
    const current = gameKey;
    busy = true;
    try {
      await ctx.request('move', { type, gameId: ctx.state.game.id, activity: ctx.state.game.activity, ...fields });
    } catch (error) {
      if (gameKey === current) ctx.toast(error.message);
    } finally {
      if (gameKey === current) {
        busy = false;
        const submit = ctx.app.querySelector('.calendar-slip button[type="submit"]');
        if (submit) submit.disabled = ctx.state.paused;
      }
    }
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-calendar]');
    if (!ctx || !button || button.disabled) return;
    const type = button.dataset.calendar;
    if (type === 'back') {
      page--;
      render(ctx);
      ctx.app.querySelector('#calendar-word')?.focus();
    } else send(type, type === 'correct' ? { slipId: ctx.state.game.clue?.id } : {});
  });

  function help() {
    return '<h2 id="modal-title">How to play Colander</h2><ol class="quick-rules"><li>Write three private words or phrases and put them in the colander.</li><li>Teams alternate timed turns and rotate clue givers. The clue giver taps Correct each time their team guesses out loud.</li><li>Use the same slips in each round. Describe freely in round one, give one word in round two, and act without talking in round three.</li><li>Each correct guess earns one point. The team with the most points across all rounds wins.</li></ol><button class="button dark full" data-action="close">Close</button>';
  }
  return { render, unmount, help };
})();
