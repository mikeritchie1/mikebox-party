window.RewindGame = (() => {
  let clock, lastGame, draft = {};
  const flights = new Set();
  function unmount() {
    clearInterval(clock);
    lastGame = null;
    draft = {};
    for (const flight of flights) flight.remove();
    flights.clear();
  }
  function help() {
    return `<h2 id="modal-title">Hitster</h2>
      <p>Everyone starts with one random face-up song and two tokens. Take turns placing mystery records in year order. Any songs left after the last complete round are an encore for everyone.</p>
      <p>One DJ taps Spotify or YouTube. Keep the player out of sight. Pick someone who isn’t guessing if possible. Seek to the cue on Spotify. Tap Restart timer when the music starts if it was delayed.</p>
      <p>At the beep, pause the music in the other app. Choose a gap and tap Next to check placement. Then say your year, title and artist guesses aloud before revealing the answer.</p>
      <p>Correct placement earns the card and 2 points. Either side of an equal year counts. Miss it and the card is discarded.</p>
      <p>Naming the exact year earns 1 point. Naming both the title and artist earns a token even on a miss. You can hold up to five. Spend one to swap a mystery song before anyone places it. Spend three to add a random card to your timeline for 2 points before a clip starts.</p>
      <p>Highest score wins. Equal scores share the win.</p>`;
  }
  const eraColors = [[167,203,255],[201,168,249],[155,226,196],[255,203,117]];
  function card(song, esc, {oldest,newest}) {
    const fraction = Math.max(0,Math.min(1,(song.year-oldest)/Math.max(1,newest-oldest)));
    const position = fraction*(eraColors.length-1);
    const index = Math.min(eraColors.length-2,Math.floor(position));
    const color = eraColors[index].map((channel,i)=>
      Math.round(channel+(eraColors[index+1][i]-channel)*(position-index)));
    return `<div class="rw-card ${song.earned?'earned':''}" title="${esc(song.title + ' · ' + song.artist)}" style="--rw-card-color:rgb(${color.join(',')})"><b>${esc(song.title)}</b><strong>${song.year}</strong><span>${esc(song.artist)}</span></div>`;
  }
  function gap(before,after) {
    if (before == null) return 'Before ' + after;
    if (after == null) return 'After ' + before;
    return before + ' – ' + after;
  }
  function center(element) {
    if (!element) return;
    const {left,top,width,height} = element.getBoundingClientRect();
    return {x:left+width/2,y:top+height/2,width,height};
  }
  function capture(table) {
    return {
      record:center(table?.querySelector('.rw-console :is(.rw-card,.rw-disc)')),
      tokens:new Map(Array.from(table?.querySelectorAll('.rw-line') || [], row =>
        [row.dataset.playerId,center(row.querySelector('.rw-tokens span'))]))
    };
  }
  function fly(element, from, to, startScale, endScale, sideways, vanish=false) {
    if (!from || !to) return;
    const tilt = sideways ? 'rotate(90deg)' : '';
    const frames = [
      {transform:`translate(${from.x}px,${from.y}px) translate(-50%,-50%) ${tilt} scale(${startScale})`,opacity:1},
      {transform:`translate(${to.x}px,${to.y}px) translate(-50%,-50%) ${tilt} scale(${endScale})`,opacity:1}
    ];
    if (vanish) {
      frames[1].offset = .74;
      frames.push({...frames[1],offset:1,opacity:0});
    }
    element.classList.add('rw-flight');
    element.setAttribute('aria-hidden','true');
    document.body.append(element);
    flights.add(element);
    const animation = element.animate(frames,{duration:560,easing:'cubic-bezier(.25,.7,.24,1)',fill:'both'});
    animation.finished.then(()=>{element.remove();flights.delete(element);},()=>{element.remove();flights.delete(element);});
  }
  function animateAwards(previous, game, before, table) {
    if (!previous || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const sideways = document.body.classList.contains('phone-device') && innerHeight > innerWidth;
    const record = center(table.querySelector('.rw-console :is(.rw-card,.rw-disc)'));
    const rows = new Map(Array.from(table.querySelectorAll('.rw-line'), row=>[row.dataset.playerId,row]));
    for (const player of game.players) {
      const prior = previous.players.find(seat=>seat.id===player.id);
      const row = rows.get(player.id);
      if (!prior || !row) continue;
      if (player.cards.length > prior.cards.length) {
        const slot = game.entries[player.id]?.slot ?? player.cards.findIndex((song,i)=>
          JSON.stringify(song) !== JSON.stringify(prior.cards[i]));
        const target = row.querySelectorAll('.rw-hand .rw-card')[slot];
        if (target) {
          const clone = target.cloneNode(true);
          clone.style.width = target.offsetWidth + 'px';
          clone.style.height = target.offsetHeight + 'px';
          fly(clone,before.record,center(target),1.18,1,sideways);
          target.animate([{opacity:0},{opacity:0,offset:.85},{opacity:1}],{duration:560});
        }
      }
      const change = player.tokens-prior.tokens;
      if (change) {
        const token = document.createElement('span');
        token.className = 'rw-flying-token';
        token.textContent = change > 0 ? '+1' : String(change);
        if (change > 0) fly(token,record,center(row.querySelector('.rw-tokens i:last-child')),1.2,.25,sideways);
        else fly(token,before.tokens.get(player.id),record,.25,1.35,sideways,true);
      }
    }
  }
  function render({app,state,esc,avatar,request,toast,offset}) {
    clearInterval(clock);
    const g = state.game;
    const previousGame = lastGame?.id === g.id ? lastGame : null;
    if (previousGame?.phase !== g.phase || previousGame?.turn !== g.turn) draft = {};
    const me = state.selfId;
    const seat = id => state.players.find(p => p.id === id);
    const name = id => esc(seat(id)?.name || 'Player');
    const can = type => g.legal.some(m => m.type === type);
    const turn = g.guessing.length > 1 ? 'Encore · Everyone guesses' :
      g.guessing[0] === me ? 'Your turn' : name(g.guessing[0]) + '’s turn';
    const button = (type,label,side=false) => can(type)
      ? `<button data-rw="${type}" class="${side?'rw-secondary':''}">${label}</button>` : '';
    const cue = Math.floor(g.startTime/60)+':'+String(g.startTime%60).padStart(2,'0');
    const dj = g.dj ? name(g.dj) + ' · ' + (g.service==='spotify'?'Spotify':'YouTube') : '';
    let title = turn, info = '', actions = '';
    switch (g.phase) {
      case 'ready':
        info = state.opening ? 'Setting up the record…' : can('play')
          ? `${g.clipSeconds}-second clip. On Spotify, seek to ${cue}.` : 'Waiting for a DJ';
        if (can('play')) actions = ['spotify','youtube'].map(service =>
          `<a href="${esc(g.links[service])}" target="_blank" rel="noopener noreferrer" data-rw="play" data-service="${service}">▶ ${service==='spotify'?'Spotify':'YouTube'}</a>`).join('');
        actions += button('buy','Trade 3 tokens for a card',true);
        break;
      case 'listening':
        title = 'Listen for the year';
        info = dj + ' · Restart the timer when the music starts if playback was delayed.';
        actions = button('sync','Restart timer') + button('cancel','Change DJ',true);
        break;
      case 'pause': {
        title = 'Pause the music!';
        info = can('place') ? 'Pause playback, then choose where this song belongs.' :
          g.submitted.includes(me) ? 'Locked in. Waiting for the others.' : 'Pause playback and wait for the timeline guess.';
        if (can('play')) actions = `<a class="rw-secondary" href="${esc(g.links[g.service])}" target="_blank" rel="noopener noreferrer" data-rw="play" data-service="${g.service}">Replay song</a>`;
        if (can('place')) {
          const cards = g.players.find(p=>p.id===me).cards;
          const options = [['before','Before'],['after','After'],['between','Between']];
          actions += `<fieldset class="rw-choices"><legend>Timeline position</legend>${options.map(([value,label]) =>
            `<label><input type="radio" name="rw-position" value="${value}" ${draft.position===value?'checked':''} ${value==='between'&&cards.length===1?'disabled':''}><span>${label}</span></label>`).join('')}
            <div class="rw-gap" ${draft.position==='between'?'':'hidden'}><label>Between <select data-rw-gap>${cards.slice(1).map((song,i)=>
              `<option value="${i+1}" ${draft.slot===i+1?'selected':''}>${gap(cards[i].year,song.year)}</option>`).join('')}</select></label></div></fieldset>
            <button data-rw="place" ${draft.position?'':'disabled'}>Next</button>`;
          actions += button('skip','Swap song · 1 token',true);
        }
        break;
      }
      case 'year': {
        const entry = g.entries[me];
        title = entry ? (entry.correct ? 'Correct placement!' : 'Wrong placement') : 'Placement checked';
        info = entry ? `You chose ${gap(entry.before,entry.after)}.` : 'Waiting for the guessers to continue.';
        actions = button('year-next','Next');
        break;
      }
      case 'verbal':
        title = 'Guess the year, artist and song';
        info = 'Say your guesses aloud before revealing the answer.';
        actions = button('verbal-next','Next');
        break;
      case 'reveal':
        title = 'Check your guesses';
        info = can('bonus') ? 'Select what you said correctly before the reveal.' : 'Waiting for scores to be confirmed.';
        if (can('bonus')) actions = `<fieldset class="rw-choices"><legend>Correct guesses</legend>
          <label><input type="checkbox" id="rw-exact" ${draft.exact?'checked':''}><span>Exact year · +1 pt</span></label>
          <label><input type="checkbox" id="rw-both" ${draft.both?'checked':''}><span>Artist and title · +1 token</span></label>
          </fieldset><button data-rw="bonus">Next</button>`;
        break;
      case 'result':
        title = g.finished ? g.winners.map(name).join(' & ') + (g.winners.length>1?' tie!':' wins!') : 'Round complete';
        info = g.finished ? 'Final scores' : 'Scores updated';
        actions = button('next','Next record');
        if (g.finished && state.isHost) actions = '<button data-action="restart">Play again</button><button class="rw-secondary" data-action="rematch">Lobby</button>';
    }
    const timelines = g.players.map(p => {
      const entry = g.entries[p.id];
      const active = !g.finished && g.guessing.includes(p.id);
      const outcomeText = entry ? `${gap(entry.before,entry.after)} · ${entry.correct?(entry.bonus===undefined?'Correct placement':'Card won +2'):'Missed · no card'}${entry.exact?' · Exact year +1':''}${entry.tokenEarned?' · +1 token':''}` : '';
      const outcome = outcomeText ? `<div class="rw-outcome" title="${esc(outcomeText)}">${esc(outcomeText)}</div>` : '';
      const tokens = `<div class="rw-tokens" aria-label="${p.tokens} tokens"><span aria-hidden="true">${'<i></i>'.repeat(p.tokens)}</span>${p.tokens} tokens</div>`;
      return `<article data-player-id="${esc(p.id)}" class="rw-line ${active?'rw-active':''}">
        <div class="rw-person">${avatar(seat(p.id),seat(p.id).slot)}<b>${name(p.id)}${p.id===me?' (you)':''}</b><strong>${p.score} pts</strong>${tokens}</div>
        <div class="rw-timeline"><div class="rw-hand">${p.cards.map(song=>card(song,esc,g.yearRange)).join('')}</div>${outcome}</div></article>`;
    }).join('');
    const face = g.answer ? card(g.answer,esc,g.yearRange) : `<div class="rw-disc"><span>${g.phase==='listening'?g.clipSeconds:g.phase==='pause'?'Ⅱ':'?'}</span></div>`;
    const previous = app.querySelector('.rw-table');
    const scroll = previousGame ? (previous?.scrollTop ?? 0) : 0;
    const before = capture(previous);
    const handScroll = new Map(Array.from(previous?.querySelectorAll('.rw-line') || [], row =>
      [row.dataset.playerId,row.querySelector('.rw-hand').scrollLeft]));
    app.innerHTML = `<section class="rw-table" data-phase="${g.phase}">
      <div class="rw-console">
        <div class="rw-count">HITSTER &nbsp; / &nbsp; RECORD ${g.turn} OF ${g.total}</div>
        ${face}<div class="rw-copy" aria-live="polite"><h2>${title}</h2><p>${info}</p></div>
        <div class="rw-actions">${actions}</div>
      </div>
      <div class="rw-lines" style="--rw-player-count:${g.players.length}">${timelines}</div>
    </section>`;
    const table = app.querySelector('.rw-table');
    table.scrollTop = scroll;
    for (const row of table.querySelectorAll('.rw-line')) {
      row.querySelector('.rw-hand').scrollLeft = handScroll.get(row.dataset.playerId) ?? 0;
    }
    lastGame = g;
    animateAwards(previousGame,g,before,table);
    table.addEventListener('change', event => {
      const input = event.target;
      if (input.name === 'rw-position') {
        draft.position = input.value;
        table.querySelector('.rw-gap').hidden = input.value !== 'between';
        table.querySelector('[data-rw=place]').disabled = false;
      }
      if (input.matches('[data-rw-gap]')) draft.slot = Number(input.value);
      if (input.id === 'rw-exact') draft.exact = input.checked;
      if (input.id === 'rw-both') draft.both = input.checked;
    });
    table.addEventListener('click',event => {
      const control = event.target.closest('[data-rw]');
      if (!control) return;
      if (state.paused || state.opening) { event.preventDefault(); return; }
      const {rw,service} = control.dataset;
      const move = {gameId:g.id, activity:g.activity, turn:g.turn, type:rw};
      if (service) move.service = service;
      if (rw === 'place') {
        if (!draft.position) return;
        const count = g.players.find(p=>p.id===me).cards.length;
        move.slot = draft.position === 'before' ? 0 : draft.position === 'after' ? count : Number(table.querySelector('[data-rw-gap]').value);
      }
      if (rw === 'bonus') {
        move.both = Boolean(draft.both);
        move.exact = Boolean(draft.exact);
      }
      request('move',move).catch(error=>toast(error.message));
    });
    if (g.phase === 'listening' && g.timer) {
      const counter = table.querySelector('.rw-disc span');
      const tick = () => {
        const left = g.timer.paused ? g.timer.remaining : g.timer.endsAt - Date.now() - offset;
        counter.textContent = Math.max(0, Math.ceil(left/1000));
        table.classList.toggle('rw-low',left <= 5000);
      };
      tick();
      clock = setInterval(tick,100);
    }
  }
  return {render,unmount,help};
})();
