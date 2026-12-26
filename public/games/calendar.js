window.ColanderGame = (() => {
  const rounds = ['Describe it', 'One word', 'Charades'];
  const rules = ['Describe the word or phrase without saying it.', 'Give exactly one word as your clue.', 'Act it out without talking.'];
  const teams = ['Team Red', 'Team Blue'];
  let ctx, gameKey, words, page, busy, filing, previous, previousOpening, clock, dealClock;
  const dealFlights = new Set();
  const dealSounds = new Set();
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function unmount() {
    clearInterval(clock);
    clearInterval(dealClock);
    dealFlights.forEach(flight => flight.cancel());
    dealSounds.forEach(clearTimeout);
    dealSounds.clear();
    ctx = null;
    gameKey = null;
  }

  function flyPaper(source, destination, { delay = 0, duration = 460, elapsed = 0, fold = false, dealing = false, text = '', fromRect } = {}) {
    if (elapsed >= delay + duration) return Promise.resolve();
    const from = fromRect ?? ctx.rect(source), to = ctx.rect(destination);
    if (!from || !to) return Promise.resolve();
    if (elapsed <= delay) {
      const sound = ctx.paperSound;
      if (delay === elapsed) sound();
      else {
        const timer = setTimeout(()=>{dealSounds.delete(timer);sound();},delay-elapsed);
        if (dealing) dealSounds.add(timer);
      }
    }
    if (reducedMotion()) return Promise.resolve();
    const slip = document.createElement('i');
    slip.className = 'calendar-flying-slip';
    slip.setAttribute('aria-hidden', 'true');
    Object.assign(slip.style, { left: from.x + 'px', top: from.y + 'px', width: from.w + 'px', height: from.h + 'px' });
    slip.textContent = text;
    ctx.app.closest('.game-stage').append(slip);
    const dx = to.x + (to.w - from.w) / 2 - from.x;
    const dy = to.y + (to.h - from.h) / 2 - from.y;
    const landingScale = fromRect ? `scale(${to.w/from.w},${to.h/from.h})` : 'scale(.8)';
    const frames = fold ? [
      { transform: 'none', visibility: 'visible', offset: 0 },
      { transform: 'translateY(-28px) rotate(-9deg) scale(.52)', visibility: 'visible', offset: .3 },
      { transform: `translate(${dx}px,${to.y - from.y - from.h / 2 - 12}px) rotate(11deg) scale(.18)`, visibility: 'visible', clipPath: 'inset(0 0 0 0)', offset: .72 },
      { transform: `translate(${dx}px,${to.y - from.y - from.h / 2 + 12}px) rotate(11deg) scale(.18)`, visibility: 'visible', clipPath: 'inset(0 0 100% 0)', offset: 1 }
    ] : [
      { transform: 'none', opacity: 1, visibility: 'visible' },
      { transform: `translate(${dx * .52}px,${dy * .52 - 18}px) rotate(-9deg) scale(.9)`, opacity: 1, visibility: 'visible' },
      { transform: `translate(${dx}px,${dy}px) rotate(-4deg) ${landingScale}`, opacity: 1, visibility: 'visible' }
    ];
    const flight = slip.animate(frames, { delay, duration, easing: 'ease-in-out' });
    if (dealing) dealFlights.add(flight);
    flight.currentTime = elapsed;
    return flight.finished.catch(() => {}).finally(() => { dealFlights.delete(flight); slip.remove(); });
  }

  function dealPapers(board, state) {
    const opening = state.opening;
    const seats = [...board.querySelectorAll('.calendar-team')].flatMap((team, index) => {
      const row = [...team.querySelectorAll('[data-player-id]')];
      return index === 0 ? row.reverse() : row;
    });
    const total = seats.length * 3;
    const duration = opening.endsAt - opening.startedAt;
    const step = duration / (total + 8);
    const flightTime = step * 3;
    const elapsed = () => Math.max(0, (opening.pausedAt ?? Date.now() + ctx.offset) - opening.startedAt);
    const deck = board.querySelector('.calendar-bowl-slips');
    const output = board.querySelector('.calendar-bowl-count');
    const motion = [];
    for (let index = 0; index < total; index++) {
      const seat = seats[index % seats.length];
      const hand = seat.querySelector('.calendar-seat-paper');
      const target = seat.dataset.playerId === state.selfId
        ? board.querySelector('.calendar-local-hand') : hand;
      motion.push({ target, hand, delay: (index + 4) * step });
    }
    if (!opening.pausedAt) {
      motion.forEach(({ target, delay }) => flyPaper(deck, target, { delay, duration: flightTime, elapsed: elapsed(), dealing: true }));
    }
    if (!reducedMotion() && elapsed() < step * 3) {
      const arrival = board.querySelector('.calendar-bowl-area').animate(
        [{opacity:0,transform:'translateY(14px) scale(.7)'},{opacity:1,transform:'none'}],
        {duration:step*3,easing:'ease-out'}
      );
      if (opening.pausedAt) arrival.pause();
      arrival.currentTime = elapsed();
    }
    const tick = () => {
      const time = elapsed();
      output.value = Math.max(0, total - motion.filter(item => time >= item.delay).length);
      deck.style.visibility = Number(output.value) ? '' : 'hidden';
      for (const target of new Set(motion.flatMap(item => [item.target,item.hand]))) {
        const count = motion.filter(item => (item.target === target || item.hand === target) && time >= item.delay + flightTime).length;
        target.dataset.papers = count;
        const counter = target.querySelector('output');
        if (counter) counter.value = count;
      }
    };
    tick();
    dealClock = setInterval(tick, 35);
  }

  function moveIdentity(node, from, rect, delay = 0) {
    if (!node || !from || reducedMotion()) return;
    const to = rect(node);
    if (!to?.width || !to.height) return;
    node.animate([
      {transform:`translate(${from.x-to.x}px,${from.y-to.y}px) scale(${from.w/to.w},${from.h/to.h})`},
      {transform:'none'}
    ], {duration:380,delay,fill:'backwards',easing:'cubic-bezier(.2,.75,.25,1)'});
  }

  function liftSlip(form, source) {
    if (!source) return;
    ctx.paperSound();
    if (reducedMotion()) return;
    moveIdentity(form,ctx.rect(source),ctx.rect);
    for (const child of form.children) {
      child.animate([{opacity:0},{opacity:1}],{delay:245,duration:135,fill:'backwards'});
    }
  }

  function render(context) {
    ctx = context;
    const { app, state, esc, avatar, resultWindow, reactionPicker } = ctx;
    const game = state.game;
    const oldIdentities = new Map([...app.querySelectorAll('[data-calendar-identity]')]
      .map(node=>[node.dataset.calendarIdentity,ctx.rect(node)]));
    const oldForm = app.querySelector('.calendar-slip:is(form)');
    const oldClue = ctx.rect(app.querySelector('.calendar-clue'));
    const focusedInput = document.activeElement?.id === 'calendar-word' ? document.activeElement : null;
    const key = game.id + ':' + state.selfId;
    if (key !== gameKey) {
      gameKey = key;
      words = ['', '', ''];
      page = 0;
      busy = false;
      filing = false;
      previous = null;
      previousOpening = null;
    }
    const me = game.players.find(player => player.id === state.selfId);
    const previousActor = previous?.actorId;
    page = game.deposited[me?.id] ?? 0;
    const actor = state.players.find(player => player.id === game.actorId);
    const mine = actor?.id === me?.id && !!me;
    const submitted = game.submittedIds.includes(me?.id);
    const deposits = previous ? Object.entries(game.deposited)
      .map(([id,count])=>[id,count-previous.deposited[id]])
      .filter(([id,count])=>id!==me?.id&&count>0) : [];
    const drawn = game.phase==='turn' && (previous?.phase!=='turn' || previous?.remaining!==game.remaining || previous?.actorId!==game.actorId);
    const scoringTeam = previous?.round===game.round ? game.scores[game.round].findIndex((score,index)=>score>previous.scores[game.round][index]) : -1;
    const totals = teams.map((_, index) => game.scores.reduce((sum, row) => sum + row[index], 0));
    const clueStage = ['ready', 'turn'].includes(game.phase);
    const identity = (player, team, relocated = false) => `<span class="calendar-identity ${relocated ? 'calendar-clue-giver' : ''}" ${!relocated && game.actorId === player.id && clueStage ? 'aria-hidden="true" style="visibility:hidden"' : `data-calendar-identity="${esc(player.id)}"`}>
      <span class="calendar-seat-avatar">${avatar({...player,slot:team}, team)}
        ${game.phase === 'writing' && game.submittedIds.includes(player.id) ? '<span class="calendar-ready-badge" role="img" aria-label="Ready">&#10003;</span>' : ''}
      </span><strong>${esc(player.name)}</strong></span>`;
    const teamPanels = teams.map((team, index) => `<section class="calendar-team">
      <h2>${team}</h2>
      ${game.phase !== 'writing' ? `<span class="calendar-seat-paper calendar-score-papers" data-score-team="${index}" data-papers="${Math.min(3,game.scores[game.round][index])}">
        <i aria-hidden="true"></i><i aria-hidden="true"></i><i aria-hidden="true"></i>
        <output aria-label="Slips won this round">${game.scores[game.round][index]}</output>
      </span>` : ''}
      <div class="calendar-roster">${state.players.filter(player => game.players.find(seat => seat.id === player.id)?.team === index).map(player => `
        <div class="calendar-seat opponent" data-player-id="${esc(player.id)}">
          ${identity(player,index)}
          ${state.opening || ['writing','shuffle'].includes(game.phase) ? `<span class="calendar-seat-paper" data-papers="${state.opening ? 0 : 3-game.deposited[player.id]}">
            <i aria-hidden="true"></i><i aria-hidden="true"></i><i aria-hidden="true"></i>
            <output aria-label="Slips in hand">${state.opening ? 0 : 3-game.deposited[player.id]}</output>
          </span>` : ''}
        </div>`).join('')}</div>
    </section>`);
    const scoreboard = `<table class="calendar-scores"><thead><tr><th scope="col">Round</th>${teams.map(team => `<th scope="col">${team}</th>`).join('')}</tr></thead>
      <tbody>${game.scores.slice(0, game.round + 1).map(([coral, teal], index) => `<tr><th scope="row">${rounds[index]}</th><td>${coral}</td><td>${teal}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th><td>${totals[0]}</td><td>${totals[1]}</td></tr></tfoot></table>`;
    const button = (action, label, disabled = false) => `<button class="button dark" data-calendar="${action}" ${disabled ? 'disabled' : ''}>${label}</button>`;
    let content = '';
    if (state.opening) content = state.opening.phase === 'dealing'
      ? '<p>Dealing the slips</p>'
      : '';
    else if (game.phase === 'writing') {
      content = me && !submitted ? `<form class="calendar-slip" data-slip-index="${page}">
        <label for="calendar-word">Type a word or phrase</label>
        <input id="calendar-word" maxlength="80" value="${esc(words[page])}" required autocomplete="off" ${busy || filing ? 'disabled' : ''}>
        <div class="calendar-controls"><button class="button dark" type="submit" ${busy || filing || state.paused ? 'disabled' : ''}>${page === 2 ? 'Ready' : 'Done'}</button></div>
        </form>` : `<p>${game.submittedIds.length} of ${game.players.length} players have added their slips.</p>`;
    } else if (game.phase === 'shuffle') content = '<p>Shuffling the slips</p>';
    else if (game.phase === 'summary') {
      content = `<h2>Round ${game.round + 1} complete</h2>${scoreboard}${me ? button('next-round', 'Next round', state.paused) : ''}`;
    } else if (clueStage) {
      content = `
        ${game.phase === 'ready'
          ? mine ? button('start', 'Start', state.paused) : state.isHost && !actor?.connected && !actor?.bot ? button('skip-offline', 'Pass to the next team', state.paused) : '<p>Waiting for the clue giver to start.</p>'
          : `<output class="calendar-clock" aria-label="Seconds remaining"></output>
            <div class="calendar-slip calendar-clue ${mine ? '' : 'calendar-clue-back'}">${mine && game.clue ? `<strong>${esc(game.clue.text)}</strong>` : ''}</div>
            ${mine && game.clue ? button('correct', 'Correct', state.paused)
              : `<p>${actor?.bot ? 'The bot is simulating guesses.' : me?.team === game.team ? 'Guess out loud.' : 'Listen to the guessing team.'}</p>`}`}`;
    }
    const bowlCount = state.opening ? game.players.length*3 : game.phase==='writing'
      ? Object.values(game.deposited).reduce((sum,count)=>sum+count,0) : game.remaining;
    const bowl = `<div class="calendar-bowl-area ${state.opening?.phase==='waiting' ? 'calendar-bowl-hidden' : ''}">
      <i class="calendar-bowl-slips" aria-hidden="true" style="visibility:${bowlCount ? '' : 'hidden'}"></i>
      <div class="calendar-bowl ${game.phase === 'shuffle' ? 'calendar-shake' : ''} ${!game.round ? 'calendar-first-shuffle' : ''}" aria-hidden="true"></div>
      <output class="calendar-bowl-count" aria-label="Slips in colander">${bowlCount}</output></div>`;
    const final = game.finished ? resultWindow(`<h2>${totals[0] === totals[1] ? 'It’s a tie!' : teams[totals[0] > totals[1] ? 0 : 1] + ' wins!'}</h2>${scoreboard}`) : '';
    app.innerHTML = `<section class="calendar-game game-page ${me ? 'calendar-player' : 'calendar-spectator'}">
      ${teamPanels[0]}
      <div class="calendar-stage">
        ${game.phase !== 'writing' ? `<h1>Round ${game.round + 1} of ${game.roundCount}</h1><p class="calendar-round-rule">${rules[game.round]}</p>` : state.opening ? '' : '<h1>Fill the colander</h1>'}
        ${clueStage && actor ? identity(actor, game.team, true) : ''}
        ${bowl}${content}
      </div>${teamPanels[1]}
      ${me && !submitted && game.phase==='writing' ? `<div class="calendar-local-hand" data-papers="${state.opening ? 0 : 2-page}" aria-hidden="true"><i></i><i></i><i></i></div>` : ''}
      <aside class="game-actions">${reactionPicker()}</aside>${final}</section>`;
    if(state.opening?.phase==='dealing' && previousOpening!=='dealing')ctx.bowlSound();
    previousOpening=state.opening?.phase;
    previous = game;
    clearInterval(dealClock);
    dealFlights.forEach(flight => flight.cancel());
    dealSounds.forEach(clearTimeout);
    dealSounds.clear();
    const board = app.querySelector('.calendar-game');
    if (state.opening?.phase === 'dealing') dealPapers(board, state);
    if(scoringTeam>=0&&oldClue){
      const stack=board.querySelector(`[data-score-team="${scoringTeam}"]`);
      const count=game.scores[game.round][scoringTeam];
      const lastPaper=stack.querySelector(`i:nth-child(${Math.min(3,count)})`);
      const tally=stack.querySelector('output');
      tally.value=count-1;
      lastPaper.style.visibility='hidden';
      flyPaper(null,lastPaper,{fromRect:oldClue}).then(()=>{
        tally.value=count;
        lastPaper.style.visibility='';
      });
    }
    if(drawn){
      ctx.paperSound();
      moveIdentity(board.querySelector('.calendar-clue'),ctx.rect(board.querySelector('.calendar-bowl-slips')),ctx.rect,scoringTeam>=0?130:0);
    }
    if (previousActor !== game.actorId) {
      for (const id of [previousActor,game.actorId].filter(Boolean)) {
        moveIdentity(board.querySelector(`[data-calendar-identity="${CSS.escape(id)}"]`),oldIdentities.get(id),ctx.rect);
      }
    }
    for (const [id,count] of deposits) {
      const source = board.querySelector(`[data-player-id="${CSS.escape(id)}"] .calendar-seat-paper`);
      const cards = source?.querySelectorAll('i');
      const left = 3-game.deposited[id];
      for (let index = 0; index < count; index++) flyPaper(cards?.[left+count-index-1] ?? source, board.querySelector('.calendar-bowl'), { delay: index * 110, fold: true });
    }
    const form = app.querySelector('.calendar-slip:is(form)');
    if (form) {
      if (oldForm?.dataset.slipIndex !== form.dataset.slipIndex) {
        liftSlip(form,board.querySelector('.calendar-local-hand i'));
      }
      const input = form.querySelector('input');
      if (focusedInput) {
        input.focus({ preventScroll: true });
        input.setSelectionRange(focusedInput.selectionStart, focusedInput.selectionEnd);
      }
      input.addEventListener('input', () => { words[page] = input.value; });
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (filing || busy || ctx.state.paused) return;
        if (!words[page].trim()) { input.focus(); return; }
        const index = page, word = words[page];
        filing = true;
        form.style.visibility = 'hidden';
        input.disabled = true;
        await flyPaper(form, board.querySelector('.calendar-bowl'), { fold: true, text: word });
        if (gameKey !== key) return;
        filing = false;
        form.style.visibility = '';
        await send('deposit', { index, word });
        if (gameKey === key) app.querySelector('#calendar-word')?.focus({preventScroll:true});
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
        const input = ctx.app.querySelector('#calendar-word');
        if (input) input.disabled = false;
      }
    }
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-calendar]');
    if (!ctx || !button || button.disabled) return;
    const type = button.dataset.calendar;
    send(type, type === 'correct' ? { slipId: ctx.state.game.clue?.id } : {});
  });

  function help() {
    return '<h2 id="modal-title">How to play Colander</h2><ol class="quick-rules"><li>Write three private words or phrases and put them in the colander.</li><li>Teams alternate timed turns and rotate clue givers. The clue giver taps Correct each time their team guesses out loud.</li><li>Use the same slips in each round. Describe freely in round one, give one word in round two, and act without talking in round three.</li><li>Each correct guess earns one point. The team with the most points across all rounds wins.</li></ol><button class="button dark full" data-action="close">Close</button>';
  }
  return { render, unmount, help };
})();
