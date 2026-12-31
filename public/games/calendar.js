window.ColanderGame = (() => {
  const rules = ['Describe the word or phrase without saying it.', 'Give exactly one word as your clue.', 'Act it out without talking.'];
  const teams = ['Team Red', 'Team Blue'];
  let ctx, gameKey, words, page, busy, filing, previous, previousOpening, clock, dealClock, lift, bowlShift, drawFlight, localFiling, tallyClock, tallyStarted, closePeek;
  const flights = new Set();
  const bowlArrivals = new Map();
  const bowlPosition = (index) => `[data-bowl-slot="${index}"]`;
  const slotColumns = [0, 1, -1, 2, -2, 3, -3, 4];
  const foldDuration = 360;
  const liftDuration = 460;
  const unfoldDuration = 320;
  function bowlPaper(slot) {
    const row = Math.floor(slot / 8), column = slot % 8;
    const spread = slotColumns[column];
    const x = 46 + spread * 8 + (row % 2 ? 4 : 0);
    const exposed = 70 - row * 9 - column % 2 * 4;
    const angle = (slot * 11) % 23 - 11;
    return `<i class="calendar-paper" data-bowl-slot="${slot}" style="--slot-x:${x}%;--paper-exposed:${exposed}%;--paper-angle:${angle}deg;z-index:${row * 8 + spread + 3}"></i>`;
  }
  function paperPose(node) {
    const rect = ctx.rect(node);
    if (!rect || !node.matches('[data-bowl-slot]')) return rect;
    const style = getComputedStyle(node);
    return { ...rect, angle:parseFloat(style.getPropertyValue('--paper-angle')) };
  }
  const scoreFlights = new Set();
  const shuffleCues = new Set();
  const playedShuffleCues = new Set();
  const dealFlights = new Set();
  const dealSounds = new Set();
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function unmount() {
    clearInterval(clock);
    clearInterval(dealClock);
    clearInterval(tallyClock);
    shuffleCues.forEach(clearTimeout);
    shuffleCues.clear();
    playedShuffleCues.clear();
    scoreFlights.clear();
    bowlArrivals.clear();
    flights.forEach(flight => flight.cancel());
    dealSounds.forEach(clearTimeout);
    dealSounds.clear();
    closePeek?.();
    closePeek = null;
    ctx = null;
    gameKey = null;
  }

  function flyPaper(source, destination, { delay = 0, duration = 460, elapsed = 0, kind = 'score', slot, fromRect } = {}) {
    if (elapsed >= delay + duration) return Promise.resolve();
    const from = fromRect ?? paperPose(source), to = paperPose(destination);
    if (!from?.w || !from.h || !to?.w || !to.h) return Promise.resolve();
    if (elapsed <= delay) {
      const sound = ctx.paperSound;
      if (delay === elapsed) sound();
      else {
        const timer = setTimeout(()=>{dealSounds.delete(timer);sound();},delay-elapsed);
        if (kind === 'deal') dealSounds.add(timer);
      }
    }
    if (reducedMotion()) return Promise.resolve();
    const slip = document.createElement('i');
    slip.className = 'calendar-flying-slip calendar-paper';
    slip.dataset.paperMotion = kind;
    if (slot != null) slip.dataset.paperSlot = slot;
    slip.setAttribute('aria-hidden', 'true');
    Object.assign(slip.style, { left: from.x + 'px', top: from.y + 'px', width: from.w + 'px', height: from.h + 'px' });
    const stage = ctx.app.closest('.game-stage');
    const bowl = ctx.rect(ctx.app.querySelector('.calendar-bowl'));
    const intoBowl = destination.matches('[data-bowl-slot]');
    const outOfBowl = source?.matches('[data-bowl-slot]') || kind === 'draw';
    const layer = document.createElement('div');
    layer.className = 'calendar-flight-layer';
    layer.append(slip);
    stage.append(layer);
    const dx = to.x + (to.w - from.w) / 2 - from.x;
    const dy = to.y + (to.h - from.h) / 2 - from.y;
    const scaleX = to.w / from.w, scaleY = to.h / from.h;
    const arcY = bowl && (intoBowl || outOfBowl)
      ? Math.min(dy * .55 - 22, bowl.y - from.y - from.h - to.h / 2)
      : dy * .55 - 22;
    const frames = [
      { transform: `rotate(${from.angle || 0}deg)`, visibility: 'visible' },
      { transform: `translate(${dx * .55}px,${arcY}px) rotate(-9deg) scale(${(1 + scaleX) / 2},${(1 + scaleY) / 2})`, visibility: 'visible', offset: .55 },
      { transform: `translate(${dx}px,${dy}px) rotate(${to.angle || 0}deg) scale(${scaleX},${scaleY})`, visibility: 'visible' }
    ];
    const flight = slip.animate(frames, { delay, duration, easing: 'ease-in-out' });
    const maskFrames = intoBowl
      ? [{clipPath:'none'}, {clipPath:'none',offset:.72}, {clipPath:bowlMask(bowl),offset:.74}, {clipPath:bowlMask(bowl)}]
      : outOfBowl && bowl
        ? [{clipPath:bowlMask(bowl)}, {clipPath:bowlMask(bowl),offset:.46}, {clipPath:'none',offset:.48}, {clipPath:'none'}]
        : null;
    const mask = maskFrames && layer.animate(maskFrames, {delay, duration, fill:'forwards'});
    if (mask) mask.currentTime = elapsed;
    flights.add(flight);
    if (kind === 'deal') dealFlights.add(flight);
    flight.currentTime = elapsed;
    return flight.finished.catch(() => {}).finally(() => { flights.delete(flight); dealFlights.delete(flight); mask?.cancel(); layer.remove(); });
  }

  function bowlMask({x,y,w}) {
    return `polygon(0 0,100% 0,100% 100%,${x+w}px 100%,${x+w}px ${y}px,${x}px ${y}px,${x}px 100%,0 100%)`;
  }

  function flyIntoBowl(board, slot, options) {
    const paper = board.querySelector(bowlPosition(slot));
    if (!paper) return Promise.resolve();
    const arrival = {};
    bowlArrivals.set(slot, arrival);
    paper.style.visibility = 'hidden';
    return flyPaper(null,paper,{...options,slot}).then(()=>{
      if (bowlArrivals.get(slot)!==arrival) return;
      bowlArrivals.delete(slot);
      const landed = ctx?.app.querySelector(bowlPosition(slot));
      if (landed) landed.style.visibility = '';
    });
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
      const pass = Math.floor(index / seats.length);
      const card = target.querySelectorAll('i')[pass];
      const slot = state.game.players.findIndex(player=>player.id===seat.dataset.playerId) * 3 + 2 - pass;
      motion.push({ target, hand, card, paper:deck.querySelector(bowlPosition(slot)), slot, delay: (index + 4) * step });
    }
    if (!opening.pausedAt) {
      motion.forEach(({ paper, card, delay, slot }) => flyPaper(paper, card, { delay, duration: flightTime, elapsed: elapsed(), kind:'deal', slot }));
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
      for (const entry of motion) entry.paper.style.visibility = time >= entry.delay ? 'hidden' : '';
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
    const lead = Math.min(game.round === 0 ? 800 : 460, timer.duration / 3);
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
          {translate:`${side * (9 + index % 5 * 3)}px ${-12 - index % 5 * 3}px`,rotate:`${side * 36}deg`,offset:.4},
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
    stack.closest('.calendar-team-scores').querySelector('output').value = landed;
  }

  function setEditorAvailability() {
    const input = ctx.app.querySelector('#calendar-word');
    if (!input) return;
    const folding = filing === page;
    input.form.inert = folding || input.form.hasAttribute('data-slip-lifting');
    input.disabled = !folding && (busy || ctx.state.paused);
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
    if (elapsed >= liftDuration + unfoldDuration) return;
    const sheet = ctx.rect(form);
    const folded = ctx.rect(form.querySelector('.calendar-paper-bottom'));
    const scaleX = lift.from.w / folded.w, scaleY = lift.from.h / folded.h;
    const dx = lift.from.x - sheet.x;
    const dy = lift.from.y - sheet.y - (folded.y - sheet.y) * scaleY;
    form.dataset.slipLifting = '';
    form.animate([
      {transform:`translate(${dx}px,${dy}px) scale(${scaleX},${scaleY})`},
      {transform:`translate(${dx * .32}px,${dy * .36 - 12}px) scale(${(scaleX + 1) / 2},${(scaleY + 1) / 2})`,offset:.55},
      {transform:'none'}
    ], {duration:liftDuration,easing:'cubic-bezier(.2,.75,.25,1)'}).currentTime = elapsed;
    const unfold = form.querySelector('.calendar-paper-hinge').animate([{transform:'rotateX(-180deg)'},{transform:'rotateX(0deg)'}],
      {delay:liftDuration,duration:unfoldDuration,fill:'backwards',easing:'ease-in-out'});
    unfold.currentTime = elapsed;
    return unfold;
  }

  function showFold(form, elapsed = 0) {
    const hinge = form.querySelector('.calendar-paper-hinge');
    if (reducedMotion() || elapsed >= foldDuration) {
      hinge.style.transform = 'rotateX(-180deg)';
      return;
    }
    hinge.animate([{transform:'rotateX(0deg)',offset:.25},{transform:'rotateX(-180deg)'}],
      {duration:foldDuration,easing:'ease-in-out',fill:'forwards'}).currentTime = elapsed;
  }

  function bindPeek(board) {
    const button = board.querySelector('.calendar-clue-book');
    if (!button) return;
    const phrase = button.querySelector('.calendar-clue-text');
    let pointer, key;
    const show = open => {
      button.classList.toggle('calendar-peeking',open);
      phrase.setAttribute('aria-hidden',String(!open));
      button.setAttribute('aria-pressed',String(open));
    };
    closePeek = () => {
      const captured = pointer;
      pointer = key = undefined;
      show(false);
      if (captured != null && button.hasPointerCapture(captured)) button.releasePointerCapture(captured);
    };
    button.addEventListener('pointerdown',event=>{
      if (button.disabled || event.button !== 0 || pointer != null || key != null) return;
      event.preventDefault();
      pointer = event.pointerId;
      button.setPointerCapture(pointer);
      show(true);
    });
    for (const type of ['pointerup','pointercancel','lostpointercapture']) {
      button.addEventListener(type,event=>{ if (event.pointerId === pointer) closePeek(); });
    }
    button.addEventListener('contextmenu',event=>event.preventDefault());
    button.addEventListener('keydown',event=>{
      if (![' ','Enter'].includes(event.key)) return;
      event.preventDefault();
      if (button.disabled || event.repeat || pointer != null) return;
      key = event.key;
      show(true);
    });
    button.addEventListener('keyup',event=>{
      if (event.key !== key) return;
      event.preventDefault();
      closePeek();
    });
    button.addEventListener('blur',closePeek);
  }

  window.addEventListener('blur',()=>closePeek?.());
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) closePeek?.(); });

  function tallyScores(board, game, totals) {
    clearInterval(tallyClock);
    if (!game.finished) return;
    tallyStarted ??= performance.now();
    const rows = [...board.querySelectorAll('.calendar-scores tbody tr')];
    const winner = board.querySelector('.calendar-winner');
    const totalOutputs = teams.map((_, team) => board.querySelectorAll(`[data-calendar-total="${team}"]`));
    const tick = () => {
      const progress = reducedMotion() ? rows.length : Math.max(0, (performance.now() - tallyStarted - 500) / 420);
      const complete = progress >= rows.length;
      rows.forEach((row, index) => row.classList.toggle('calendar-tally-row', index === Math.floor(progress)));
      totalOutputs.forEach((outputs, team) => {
        const value = complete ? totals[team] : game.scores.slice(0, rows.length).reduce((sum, row, index) =>
          sum + Math.round(row[team] * Math.min(1, Math.max(0, progress - index))), 0);
        outputs.forEach(output => { if (output.textContent !== String(value)) output.textContent = value; });
      });
      winner.hidden = !complete;
      if (complete) clearInterval(tallyClock);
      return complete;
    };
    if (!tick()) tallyClock = setInterval(tick, 30);
  }

  function render(context) {
    closePeek?.();
    closePeek = null;
    ctx = context;
    const { app, state, esc, avatar, resultWindow, reactionPicker } = ctx;
    const game = state.game;
    const oldIdentities = new Map([...app.querySelectorAll('[data-calendar-identity]')]
      .map(node=>[node.dataset.calendarIdentity,ctx.rect(node)]));
    const oldForm = app.querySelector('.calendar-slip:is(form)');
    const localHand = app.querySelector('.calendar-local-hand');
    const nextPaper = localHand && ctx.rect(localHand.querySelectorAll('.calendar-paper')[Number(localHand.dataset.papers) - 1]);
    const seatPapers = new Map([...app.querySelectorAll('.calendar-seat')].map(seat => [
      seat.dataset.playerId, [...seat.querySelectorAll('.calendar-seat-paper i')].map(ctx.rect)
    ]));
    const previousDraw = previous?.heldSlot != null && game.heldSlot !== previous.heldSlot
      ? app.closest('.game-stage').querySelector(`[data-paper-motion="draw"][data-paper-slot="${previous.heldSlot}"]`)
      : null;
    const oldClue = ctx.rect(previousDraw || app.querySelector('.calendar-clue-book .calendar-paper-bottom, .calendar-clue-back'));
    previousDraw?.getAnimations().forEach(animation=>animation.cancel());
    const oldBowlArea = ctx.rect(app.querySelector('.calendar-bowl-area'));
    const previousPapers = new Map([...app.querySelectorAll('[data-bowl-slot]')]
      .map(paper => [Number(paper.dataset.bowlSlot),paperPose(paper)]));
    const scoredPapers = new Map([...app.querySelectorAll('[data-scored-slot]')]
      .map(paper => [Number(paper.dataset.scoredSlot),ctx.rect(paper)]));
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
      bowlShift = null;
      drawFlight = null;
      localFiling = null;
      tallyStarted = null;
      bowlArrivals.clear();
      scoreFlights.clear();
      playedShuffleCues.clear();
    }
    const me = game.players.find(player => player.id === state.selfId);
    const previousActor = previous?.actorId;
    const previousHeld = previous?.heldSlot;
    const previousRound = previous?.round;
    const setup = game.phase === 'writing' || (game.phase === 'shuffle' && game.round === 0);
    if (game.round === 0 && game.phase === 'ready' && previous?.phase === 'shuffle' && oldBowlArea && !reducedMotion()) {
      bowlShift = { from:oldBowlArea, started:performance.now() };
    }
    page = game.deposited[me?.id] ?? 0;
    const filingPage = filing === page;
    const actor = state.players.find(player => player.id === game.actorId);
    const mine = actor?.id === me?.id && !!me;
    const holdingClue = mine && !!game.clue;
    const submitted = game.submittedIds.includes(me?.id);
    const deposits = previous ? Object.entries(game.deposited)
      .map(([id,count])=>[id,count-previous.deposited[id]])
      .filter(([id,count])=>id!==me?.id&&count>0) : [];
    const drawn = game.heldSlot != null && game.heldSlot !== previousHeld;
    const scoringTeam = previous?.round===game.round ? game.scores[game.round].findIndex((score,index)=>score>previous.scores[game.round][index]) : -1;
    const totals = teams.map((_, index) => game.scores.reduce((sum, row) => sum + row[index], 0));
    const clueStage = ['ready', 'turn'].includes(game.phase);
    const identity = (player, team, relocated = false) => `<span class="calendar-identity ${relocated ? 'calendar-clue-giver' : ''}" ${!relocated && game.actorId === player.id && clueStage ? 'aria-hidden="true" style="visibility:hidden"' : `data-calendar-identity="${esc(player.id)}"`}>
      <span class="calendar-seat-avatar">${avatar({...player,slot:team}, team)}
        ${game.phase === 'writing' && game.submittedIds.includes(player.id) ? '<span class="calendar-ready-badge" role="img" aria-label="Ready">&#10003;</span>' : ''}
      </span><strong>${esc(player.name)}</strong></span>`;
    const teamPanels = teams.map((team, index) => `<section class="calendar-team">
      <h2>${team}</h2>
      <div class="calendar-roster">${state.players.filter(player => game.players.find(seat => seat.id === player.id)?.team === index).map(player => `
        <div class="calendar-seat opponent" data-player-id="${esc(player.id)}">
          ${identity(player,index)}
          ${state.opening || ['writing','shuffle'].includes(game.phase) ? `<span class="calendar-seat-paper" data-papers="${state.opening ? 0 : 3-game.deposited[player.id]}">
            ${'<i class="calendar-paper" aria-hidden="true"></i>'.repeat(3)}
            <output aria-label="Slips in hand">${state.opening ? 0 : 3-game.deposited[player.id]}</output>
          </span>` : ''}
        </div>`).join('')}</div>
      ${!state.opening && game.phase !== 'writing' ? `<section class="calendar-team-scores" aria-label="${team} score">
        <h3>Score</h3>
        <dl>${game.scores.slice(0, game.round + 1).map((row, round) => `<div class="calendar-score-row">
          <dt>Round ${round + 1}</dt><dd>${round === game.round
            ? `<output aria-label="Slips won this round">${row[index]}</output>` : row[index]}</dd>
        </div>`).join('')}
        ${game.finished ? `<div class="calendar-score-row calendar-total"><dt>Total</dt><dd data-calendar-total="${index}">${totals[index]}</dd></div>` : ''}</dl>
        <div class="calendar-score-papers" data-score-team="${index}">
          <span class="calendar-score-stack" aria-hidden="true" style="--score-columns:${Math.max(1,Math.min(6,game.scores[game.round][index]))}">
            ${Array.from({length:game.scores[game.round][index]},(_,slip)=>`<i class="calendar-paper" data-score-slip="${slip + 1}" data-scored-slot="${game.scoreSlots[index][slip]}"></i>`).join('')}
          </span>
        </div>
      </section>` : ''}
    </section>`);
    const scoreboard = `<table class="calendar-scores"><thead><tr><th scope="col">Round</th>${teams.map(team => `<th scope="col">${team}</th>`).join('')}</tr></thead>
      <tbody>${game.scores.slice(0, game.round + 1).map((row, index) => `<tr><th scope="row">Round ${index + 1}</th>${row.map(score => `<td>${score}</td>`).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th>${totals.map((total, index) => `<td data-calendar-total="${index}">${total}</td>`).join('')}</tr></tfoot></table>`;
    const button = (action, label, disabled = false) => `<button class="button dark" data-calendar="${action}" ${disabled ? 'disabled' : ''}>${label}</button>`;
    let content = '';
    if (state.opening) content = state.opening.phase === 'dealing'
      ? '<p>Dealing the slips</p>'
      : '';
    else if (game.phase === 'writing') {
      content = me && !submitted ? `<form class="calendar-slip calendar-editor" data-slip-index="${page}">
        <div class="calendar-paper-bottom calendar-controls"><button class="button dark" type="submit">Done</button></div>
        <div class="calendar-paper-hinge"><div class="calendar-paper-fields">
          <label for="calendar-word">Type a word or phrase</label>
          <input id="calendar-word" maxlength="80" value="${esc(words[page])}" autocomplete="off">
        </div></div>
        </form>` : `<p>${game.submittedIds.length} of ${game.players.length} players have added their slips.</p>`;
    } else if (game.phase === 'shuffle') content = '<p>Shuffling the slips</p>';
    else if (game.phase === 'summary') {
      content = `<h2>Round ${game.round + 1} complete</h2>${me ? button('next-round', 'Next round', state.paused) : ''}`;
    } else if (clueStage) {
      content = `
        ${game.phase === 'ready'
          ? mine ? button('start', 'Start', state.paused) : state.isHost && !actor?.connected && !actor?.bot ? button('skip-offline', 'Pass to the next team', state.paused) : '<p>Waiting for the clue giver to start.</p>'
          : `${holdingClue ? `<button type="button" class="calendar-clue calendar-clue-book" aria-label="Hold to view" aria-pressed="false" ${state.paused ? 'disabled' : ''}>
            <span class="calendar-paper-bottom" aria-hidden="true"></span>
            <span class="calendar-paper-hinge" aria-hidden="true"><span class="calendar-clue-prompt">Hold to view</span></span>
            <strong class="calendar-clue-text" aria-hidden="true">${esc(game.clue.text)}</strong>
            </button>` : '<div class="calendar-clue calendar-clue-back calendar-paper"></div>'}
            <div class="calendar-turn-controls"><output class="calendar-clock" aria-label="Seconds remaining"></output>
            ${holdingClue ? button('correct', 'Correct', state.paused)
              : actor?.bot ? '' : `<p>${me?.team === game.team ? 'Guess out loud.' : 'Listen to the guessing team.'}</p>`}</div>`}`;
    }
    const bowlSlots = state.opening ? Array.from({length:game.players.length * 3},(_,slot)=>slot) : game.bowlSlots;
    const visibleSlots = localFiling?.flying && !bowlSlots.includes(localFiling.slot) ? [...bowlSlots,localFiling.slot] : bowlSlots;
    const bowl = `<div class="calendar-bowl-area ${state.opening?.phase==='waiting' ? 'calendar-bowl-hidden' : ''}">
      <div class="calendar-bowl-art"><div class="calendar-bowl-slips" aria-hidden="true">${visibleSlots.slice().sort((a,b)=>a-b).map(bowlPaper).join('')}</div>
      <div class="calendar-bowl" aria-hidden="true"></div>
      <output class="calendar-bowl-count" aria-label="Slips in colander">${bowlSlots.length}</output></div></div>`;
    const stageContent = `<div class="calendar-stage-content ${game.phase === 'turn' ? 'calendar-turn-content' : ''}">${content}</div>`;
    const final = game.finished ? resultWindow(`${scoreboard}<h2 class="calendar-winner" hidden>${totals[0] === totals[1] ? 'It’s a tie!' : teams[totals[0] > totals[1] ? 0 : 1] + ' wins!'}</h2>`) : '';
    const handCount = state.opening ? 0 : Math.max(0,2-page);
    app.innerHTML = `<section class="calendar-game game-page ${me ? 'calendar-player' : 'calendar-spectator'}">
      ${teamPanels[0]}
      <div class="calendar-stage ${setup ? 'calendar-setup' : 'calendar-play'} ${game.phase === 'writing' ? 'calendar-writing' : ''} ${holdingClue ? 'calendar-clue-turn' : ''}">
        <div class="calendar-stage-intro">
          <h1>Round ${game.round + 1} of ${game.roundCount}</h1><p class="calendar-round-rule">${rules[game.round]}</p>
        </div>
        ${clueStage && actor ? identity(actor, game.team, true) : ''}
        ${setup ? bowl + stageContent : stageContent + bowl}
        ${me && !submitted && game.phase==='writing' ? `<div class="calendar-local-hand" data-papers="${handCount}">
          ${'<i class="calendar-paper" aria-hidden="true"></i>'.repeat(3)}</div>` : ''}
      </div>${teamPanels[1]}
      <aside class="game-actions">${reactionPicker()}</aside>${final}</section>`;
    if(state.opening?.phase==='dealing' && previousOpening!=='dealing')ctx.bowlSound();
    previousOpening=state.opening?.phase;
    previous = game;
    clearInterval(dealClock);
    dealFlights.forEach(flight => flight.cancel());
    dealSounds.forEach(clearTimeout);
    dealSounds.clear();
    const board = app.querySelector('.calendar-game');
    tallyScores(board, game, totals);
    if (state.opening?.phase === 'dealing') dealPapers(board, state);
    for (const slot of bowlArrivals.keys()) {
      const paper = board.querySelector(bowlPosition(slot));
      if (paper) paper.style.visibility = 'hidden';
    }
    if (bowlShift) {
      const elapsed = performance.now() - bowlShift.started;
      if (elapsed < 380) {
        const shift = moveIdentity(board.querySelector('.calendar-bowl-area'),bowlShift.from,ctx.rect);
        if (shift) shift.currentTime = elapsed;
      } else bowlShift = null;
    }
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
    if (previousHeld != null && previousHeld !== game.heldSlot && bowlSlots.includes(previousHeld) && oldClue) {
      flyIntoBowl(board,previousHeld,{fromRect:oldClue,kind:'return'});
    }
    if (previousRound !== game.round && game.phase === 'shuffle') {
      bowlSlots.forEach(slot => {
        const from = scoredPapers.get(slot);
        if (from) flyIntoBowl(board,slot,{fromRect:from,duration:350,kind:'refill'});
      });
    }
    const clue = board.querySelector('.calendar-clue');
    if (drawn && previousPapers.has(game.heldSlot)) {
      const flight = { slot:game.heldSlot };
      drawFlight = flight;
      flyPaper(null,clue?.querySelector('.calendar-paper-bottom') ?? clue,{fromRect:previousPapers.get(flight.slot),kind:'draw',slot:flight.slot,duration:410}).then(()=>{
        if (drawFlight!==flight) return;
        drawFlight = null;
        const current = ctx?.app.querySelector('.calendar-clue');
        if (current) current.style.visibility = '';
      });
    }
    if (clue && drawFlight?.slot === game.heldSlot) clue.style.visibility = 'hidden';
    if (previousActor !== game.actorId) {
      for (const id of [previousActor,game.actorId].filter(Boolean)) {
        moveIdentity(board.querySelector(`[data-calendar-identity="${CSS.escape(id)}"]`),oldIdentities.get(id),ctx.rect);
      }
    }
    for (const [id,count] of deposits) {
      const cards = seatPapers.get(id);
      const beforeCount = 3 - game.deposited[id] + count;
      const firstSlot = game.players.findIndex(player => player.id === id) * 3;
      for (let index = 0; index < count; index++) {
        const offset = beforeCount - index - 1;
        flyIntoBowl(board,firstSlot + 3 - beforeCount + index,{
          fromRect: cards?.[offset], delay: index * 130, duration: 750, kind:'deposit'
        });
      }
    }
    animateShuffle(board, game, state.paused);
    const form = app.querySelector('.calendar-slip:is(form)');
    if (form) {
      let unfold;
      if (filingPage) {
        if (localFiling.flying) form.style.visibility = 'hidden';
        else showFold(form, performance.now() - localFiling.started);
      } else unfold = liftSlip(form,nextPaper,oldForm?.dataset.slipIndex !== form.dataset.slipIndex);
      const input = form.querySelector('input');
      if (focusedInput && !filingPage && !unfold) {
        input.focus({ preventScroll: true });
        input.setSelectionRange(focusedInput.selectionStart, focusedInput.selectionEnd);
      }
      setEditorAvailability();
      if (unfold) unfold.finished.then(()=>{
        if (ctx?.app.querySelector('form.calendar-slip') !== form) return;
        delete form.dataset.slipLifting;
        setEditorAvailability();
        if (Number(form.dataset.slipIndex)>0 && !input.disabled && document.activeElement===document.body) {
          input.focus({preventScroll:true});
        }
      },()=>{});
      input.addEventListener('input', () => { words[page] = input.value; setEditorAvailability(); });
      form.addEventListener('submit', async event => {
        event.preventDefault();
        if (filing !== null || busy || ctx.state.paused) return;
        if (!words[page].trim()) { input.focus(); return; }
        const index = page, word = words[page].trim();
        filing = index;
        setEditorAvailability();
        const slot = game.players.indexOf(me) * 3 + index;
        localFiling = { slot, started:performance.now(), flying:false };
        lift = null;
        form.getAnimations({subtree:true}).forEach(animation => animation.cancel());
        showFold(form);
        if (!reducedMotion()) await new Promise(resolve => setTimeout(resolve, foldDuration));
        if (gameKey !== key) return;
        const currentForm = app.querySelector('form.calendar-slip');
        const from = ctx.rect(currentForm?.querySelector('.calendar-paper-bottom'));
        if (currentForm) currentForm.style.visibility = 'hidden';
        localFiling.flying = true;
        const currentBoard = app.querySelector('.calendar-game');
        currentBoard.querySelector('.calendar-bowl-slips').insertAdjacentHTML('beforeend',bowlPaper(slot));
        await flyIntoBowl(currentBoard,slot,{fromRect:from,kind:'deposit',duration:620});
        if (gameKey !== key) return;
        await send('deposit', { index, word });
        if (gameKey !== key) return;
        filing = null;
        localFiling = null;
        if (!ctx.state.game.bowlSlots.includes(slot)) render(ctx);
        const editor = app.querySelector('form.calendar-slip:not([inert]) #calendar-word');
        editor?.focus({preventScroll:true});
      });
    }
    bindPeek(board);
    clearInterval(clock);
    const output = app.querySelector('.calendar-clock');
    if (output && game.timer) {
      const tick = () => {
        const ms = game.timer.paused ? game.timer.remaining : game.timer.endsAt - Date.now() - ctx.offset;
        output.value = Math.max(0, Math.ceil(ms / 1000));
        const correct = app.querySelector('[data-calendar="correct"]');
        if (correct) correct.disabled = state.paused || ms <= 0;
        const peek = board.querySelector('.calendar-clue-book');
        if (peek) {
          peek.disabled = state.paused || ms <= 0 || drawFlight?.slot === game.heldSlot;
          if (peek.disabled) closePeek?.();
        }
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
    return '<h2 id="modal-title">How to play Colander</h2><ol class="quick-rules"><li>Write three private words or phrases and put them in the colander.</li><li>Teams alternate timed turns and rotate clue givers. Hold the folded slip to read it, then release to close it. Tap Correct each time your team guesses the answer.</li><li>Use the same slips in each round. Describe freely in round one, give one word in round two, and act without talking in round three.</li><li>Each correct guess earns one point. The team with the most points across all rounds wins.</li></ol><button class="button dark full" data-action="close">Close</button>';
  }
  return { render, unmount, help };
})();
