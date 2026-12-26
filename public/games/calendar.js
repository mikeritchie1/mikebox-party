window.ColanderGame = (() => {
  const rounds = ['Describe it', 'One word', 'Charades'];
  const rules = ['Describe the word or phrase without saying it.', 'Give exactly one word as your clue.', 'Act it out without talking.'];
  const teams = ['Team Red', 'Team Blue'];
  let ctx, gameKey, words, page, busy, filing, previous, previousOpening, clock, dealClock, lift;
  const flights = new Set();
  const scoreFlights = new Set();
  const shuffleCues = new Set();
  const playedShuffleCues = new Set();
  const dealFlights = new Set();
  const dealSounds = new Set();
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function unmount() {
    clearInterval(clock);
    clearInterval(dealClock);
    shuffleCues.forEach(clearTimeout);
    shuffleCues.clear();
    playedShuffleCues.clear();
    scoreFlights.clear();
    flights.forEach(flight => flight.cancel());
    dealSounds.forEach(clearTimeout);
    dealSounds.clear();
    ctx = null;
    gameKey = null;
  }

  function flyPaper(source, destination, { delay = 0, duration = 460, elapsed = 0, deposit = false, dealing = false, text = '', fromRect } = {}) {
    if (elapsed >= delay + duration) return Promise.resolve();
    const from = fromRect ?? ctx.rect(source), to = ctx.rect(destination);
    if (!from?.w || !from.h || !to?.w || !to.h) return Promise.resolve();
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
    slip.dataset.paperMotion = deposit ? 'deposit' : dealing ? 'deal' : 'score';
    slip.setAttribute('aria-hidden', 'true');
    Object.assign(slip.style, { left: from.x + 'px', top: from.y + 'px', width: from.w + 'px', height: from.h + 'px' });
    slip.textContent = text;
    ctx.app.closest('.game-stage').append(slip);
    const dx = to.x + (to.w - from.w) / 2 - from.x;
    const dy = to.y + (to.h - from.h) / 2 - from.y;
    const scaleX = to.w / from.w, scaleY = to.h / from.h;
    const frames = [
      { transform: 'none', visibility: 'visible' },
      { transform: `translate(${dx * .55}px,${dy * .55 - 22}px) rotate(-9deg) scale(${(1 + scaleX) / 2},${(1 + scaleY) / 2})`, visibility: 'visible', offset: .55 },
      { transform: `translate(${dx}px,${dy}px) rotate(-4deg) scale(${scaleX},${scaleY})`, visibility: 'visible' }
    ];
    const flight = slip.animate(frames, { delay, duration, easing: 'ease-in-out' });
    flights.add(flight);
    if (dealing) dealFlights.add(flight);
    flight.currentTime = elapsed;
    return flight.finished.catch(() => {}).finally(() => { flights.delete(flight); dealFlights.delete(flight); slip.remove(); });
  }

  function showBowlPapers(stack, count) {
    stack.querySelectorAll('i').forEach((paper, index) => { paper.hidden = index >= count; });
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
      const card = target.querySelectorAll('i')[Math.floor(index / seats.length)];
      motion.push({ target, hand, card, delay: (index + 4) * step });
    }
    if (!opening.pausedAt) {
      motion.forEach(({ card, delay }) => flyPaper(deck, card, { delay, duration: flightTime, elapsed: elapsed(), dealing: true }));
    }
    if (!reducedMotion() && elapsed() < step * 3) {
      const arrival = board.querySelector('.calendar-bowl-area').animate(
        [{opacity:0},{opacity:1}],
        {duration:step*3,easing:'ease-out'}
      );
      if (opening.pausedAt) arrival.pause();
      arrival.currentTime = elapsed();
    }
    const tick = () => {
      const time = elapsed();
      output.value = Math.max(0, total - motion.filter(item => time >= item.delay).length);
      showBowlPapers(deck, Number(output.value));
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

  function animateShuffle(board, game, paused) {
    shuffleCues.forEach(clearTimeout);
    shuffleCues.clear();
    if (game.phase !== 'shuffle') {
      playedShuffleCues.clear();
      return;
    }
    const timer = game.timer;
    if (!timer) return;
    const elapsed = Math.max(0, timer.duration - (timer.paused ? timer.remaining : timer.endsAt - Date.now() - ctx.offset));
    const lead = game.round === 0 ? Math.min(800, timer.duration / 3) : 0;
    const cycle = (timer.duration - lead) / 4;
    if (!reducedMotion()) {
      const timing = { delay: lead, duration: cycle, iterations: 4, easing: 'ease-in-out' };
      const art = board.querySelector('.calendar-bowl-art');
      const animate = (node, frames) => {
        const animation = node.animate(frames, timing);
        animation.currentTime = elapsed;
        if (paused) animation.pause();
      };
      animate(art, [{translate:'0 0',rotate:'0deg'}, {translate:'-6px 0',rotate:'-6deg'},
        {translate:'6px 0',rotate:'6deg'}, {translate:'0 0',rotate:'0deg'}]);
      art.querySelectorAll('.calendar-bowl-slips i').forEach((paper,index) => {
        const side = index % 2 ? 1 : -1;
        animate(paper, [{translate:'0 0',rotate:'0deg'},
          {translate:`${side * (9 + index * 3)}px ${-12 - index * 3}px`,rotate:`${side * 36}deg`,offset:.4},
          {translate:`${-side * 8}px -5px`,rotate:`${-side * 15}deg`,offset:.75},
          {translate:'0 0',rotate:'0deg'}]);
      });
    }
    if (paused) return;
    const sound = ctx.bowlSound;
    for (let index = 0; index < 4; index++) {
      const delay = lead + index * cycle - elapsed;
      if (delay < -60 || playedShuffleCues.has(index)) continue;
      shuffleCues.add(setTimeout(() => {
        playedShuffleCues.add(index);
        sound();
      }, Math.max(0,delay)));
    }
  }

  function refreshScorePile(stack, round, team, count) {
    if (!stack) return;
    let landed = count;
    stack.querySelectorAll('[data-score-slip]').forEach((paper,index) => {
      const moving = scoreFlights.has(`${round}:${team}:${index + 1}`);
      paper.style.visibility = moving ? 'hidden' : '';
      if (moving) landed--;
    });
    stack.querySelector('output').value = landed;
  }

  function setEditorAvailability() {
    const input = ctx.app.querySelector('#calendar-word');
    if (!input) return;
    const sending = busy || filing === page;
    input.disabled = sending || ctx.state.paused;
    input.form.querySelector('[type="submit"]').disabled = input.disabled || !input.value.trim();
  }

  function moveIdentity(node, from, rect, delay = 0) {
    if (!node || !from || reducedMotion()) return;
    const to = rect(node);
    if (!to?.w || !to.h || !from.w || !from.h) return;
    return node.animate([
      {transform:`translate(${from.x-to.x}px,${from.y-to.y}px) scale(${from.w/to.w},${from.h/to.h})`},
      {transform:'none'}
    ], {duration:380,delay,fill:'backwards',easing:'cubic-bezier(.2,.75,.25,1)'});
  }

  function liftSlip(form, from, restart) {
    if (restart) {
      lift = from?.w && from.h ? { from, started: performance.now() } : null;
      if (lift) ctx.paperSound();
    }
    if (!lift || reducedMotion()) return;
    const elapsed = performance.now() - lift.started;
    if (elapsed >= 380) return;
    const motion = moveIdentity(form,lift.from,ctx.rect);
    if (!motion) return;
    motion.currentTime = elapsed;
    for (const child of form.children) {
      const fade = child.animate([{opacity:0},{opacity:1}],{delay:245,duration:135,fill:'backwards'});
      fade.currentTime = elapsed;
    }
  }

  function render(context) {
    ctx = context;
    const { app, state, esc, avatar, resultWindow, reactionPicker } = ctx;
    const game = state.game;
    const oldIdentities = new Map([...app.querySelectorAll('[data-calendar-identity]')]
      .map(node=>[node.dataset.calendarIdentity,ctx.rect(node)]));
    const oldForm = app.querySelector('.calendar-slip:is(form)');
    const localHand = app.querySelector('.calendar-local-hand');
    const nextPaper = localHand && ctx.rect(localHand.children[Number(localHand.dataset.papers) - 1]);
    const seatPapers = new Map([...app.querySelectorAll('.calendar-seat')].map(seat => [
      seat.dataset.playerId, [...seat.querySelectorAll('.calendar-seat-paper i')].map(ctx.rect)
    ]));
    const oldClue = ctx.rect(app.querySelector('.calendar-clue'));
    const focusedInput = document.activeElement?.id === 'calendar-word' ? document.activeElement : null;
    const key = game.id + ':' + state.selfId;
    if (key !== gameKey) {
      gameKey = key;
      words = ['', '', ''];
      page = 0;
      busy = false;
      filing = null;
      previous = null;
      previousOpening = null;
      lift = null;
      scoreFlights.clear();
      playedShuffleCues.clear();
    }
    const me = game.players.find(player => player.id === state.selfId);
    const previousActor = previous?.actorId;
    page = game.deposited[me?.id] ?? 0;
    const filingPage = filing === page;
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
      ${game.phase !== 'writing' ? `<div class="calendar-score-papers" data-score-team="${index}">
        <span class="calendar-score-stack" aria-hidden="true" style="--score-columns:${Math.max(1,Math.min(8,game.scores[game.round][index]))}">
          ${Array.from({length:game.scores[game.round][index]},(_,slip)=>`<i data-score-slip="${slip + 1}"></i>`).join('')}
        </span><output aria-label="Slips won this round">${game.scores[game.round][index]}</output>
      </div>` : ''}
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
        <input id="calendar-word" maxlength="80" value="${esc(words[page])}" autocomplete="off" ${busy || filingPage ? 'disabled' : ''}>
        <div class="calendar-controls"><button class="button dark" type="submit" ${busy || filingPage || state.paused || !words[page].trim() ? 'disabled' : ''}>${page === 2 ? 'Ready' : 'Done'}</button></div>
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
              : actor?.bot ? '' : `<p>${me?.team === game.team ? 'Guess out loud.' : 'Listen to the guessing team.'}</p>`}`}`;
    }
    const bowlCount = state.opening ? game.players.length*3 : game.phase==='writing'
      ? Object.values(game.deposited).reduce((sum,count)=>sum+count,0) : game.remaining;
    const bowl = `<div class="calendar-bowl-area ${state.opening?.phase==='waiting' ? 'calendar-bowl-hidden' : ''}">
      <div class="calendar-bowl-art"><div class="calendar-bowl-slips" aria-hidden="true">${Array.from({length:5},(_,index)=>`<i ${index>=bowlCount?'hidden':''}></i>`).join('')}</div>
      <div class="calendar-bowl" aria-hidden="true"></div>
      <output class="calendar-bowl-count" aria-label="Slips in colander">${bowlCount}</output></div></div>`;
    const final = game.finished ? resultWindow(`<h2>${totals[0] === totals[1] ? 'It’s a tie!' : teams[totals[0] > totals[1] ? 0 : 1] + ' wins!'}</h2>${scoreboard}`) : '';
    app.innerHTML = `<section class="calendar-game game-page ${me ? 'calendar-player' : 'calendar-spectator'}">
      ${teamPanels[0]}
      <div class="calendar-stage ${game.phase === 'writing' ? 'calendar-writing' : ''}">
        <div class="calendar-stage-intro">
          ${game.phase !== 'writing' ? `<div><h1>Round ${game.round + 1} of ${game.roundCount}</h1><p class="calendar-round-rule">${rules[game.round]}</p></div>` : state.opening ? '' : '<h1>Fill the colander</h1>'}
          ${clueStage && actor ? identity(actor, game.team, true) : ''}
        </div>
        ${bowl}<div class="calendar-stage-content ${game.phase === 'turn' ? 'calendar-turn-content' : ''}">${content}</div>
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
    animateShuffle(board, game, state.paused);
    if(scoringTeam>=0&&oldClue){
      const round = game.round, count = game.scores[round][scoringTeam];
      const selector = `[data-score-team="${scoringTeam}"]`;
      const lastPaper = board.querySelector(`${selector} [data-score-slip="${count}"]`);
      const scoreKey = `${round}:${scoringTeam}:${count}`;
      scoreFlights.add(scoreKey);
      flyPaper(null,lastPaper,{fromRect:oldClue}).then(()=>{
        scoreFlights.delete(scoreKey);
        if (gameKey===key && previous.round===round) {
          refreshScorePile(app.querySelector(selector),round,scoringTeam,previous.scores[round][scoringTeam]);
        }
      });
    }
    game.scores[game.round].forEach((score,team)=>{
      refreshScorePile(board.querySelector(`[data-score-team="${team}"]`),game.round,team,score);
    });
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
      const cards = seatPapers.get(id);
      const beforeCount = 3 - game.deposited[id] + count;
      for (let index = 0; index < count; index++) {
        flyPaper(null, board.querySelector('.calendar-bowl-slips'), {
          fromRect: cards?.[beforeCount-index-1], delay: index * 130, duration: 750, deposit: true
        });
      }
    }
    const form = app.querySelector('.calendar-slip:is(form)');
    if (form) {
      form.style.visibility = filingPage ? 'hidden' : '';
      liftSlip(form,nextPaper,oldForm?.dataset.slipIndex !== form.dataset.slipIndex);
      const input = form.querySelector('input');
      if (focusedInput) {
        input.focus({ preventScroll: true });
        input.setSelectionRange(focusedInput.selectionStart, focusedInput.selectionEnd);
      }
      setEditorAvailability();
      input.addEventListener('input', () => { words[page] = input.value; setEditorAvailability(); });
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (filing !== null || busy || ctx.state.paused) return;
        if (!words[page].trim()) { input.focus(); return; }
        const index = page, word = words[page];
        filing = index;
        setEditorAvailability();
        form.style.visibility = 'hidden';
        await flyPaper(form, board.querySelector('.calendar-bowl-slips'), { deposit: true, duration: 620, text: word });
        if (gameKey !== key) return;
        await send('deposit', { index, word });
        if (gameKey !== key) return;
        filing = null;
        setEditorAvailability();
        const currentForm = app.querySelector('form.calendar-slip');
        if (currentForm) currentForm.style.visibility = '';
        currentForm?.querySelector('input')?.focus({preventScroll:true});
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
        setEditorAvailability();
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
