window.RewindGame = (() => {
  let clock;
  function unmount() { clearInterval(clock); }
  function help() {
    return `<h2 id="modal-title">Rewind</h2>
      <p>Everyone starts with one random face-up song and two tokens. Take turns placing mystery records in year order. Any songs left after the last complete round are an encore for everyone.</p>
      <p>One DJ taps Spotify or YouTube. Keep the player out of sight. Pick someone who isn’t guessing if possible. Seek to the cue on Spotify. Tap Restart timer when the music starts if it was delayed.</p>
      <p>At the beep, pause the music in the other app and confirm here. Say your guess aloud, then choose a gap. In an encore, everyone locks in before the reveal.</p>
      <p>Correct placement earns the card and 2 points. Either side of an equal year counts. Miss it and the card is discarded.</p>
      <p>Naming both the title and artist earns a token even on a miss. You can hold up to five. Spend one to swap a mystery song before anyone places it. Spend three to add a random card to your timeline for 2 points before a clip starts.</p>
      <p>Highest score wins. Equal scores share the win.</p>`;
  }
  function card(song, esc) {
    return `<div class="rw-card ${song.earned?'earned':''}"><b>${esc(song.title)}</b><strong>${song.year}</strong><span>${esc(song.artist)}</span></div>`;
  }
  function gap(before,after) {
    if (before == null) return 'Before ' + after;
    if (after == null) return 'After ' + before;
    return before + ' – ' + after;
  }
  function render({app,state,esc,avatar,request,toast,offset}) {
    unmount();
    const g = state.game;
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
          ? `One DJ opens a song. Spotify? Seek to ${cue}.` : 'Waiting for a DJ';
        if (can('play')) actions = ['spotify','youtube'].map(service =>
          `<a href="${esc(g.links[service])}" target="_blank" rel="noopener noreferrer" data-rw="play" data-service="${service}">▶ ${service==='spotify'?'Spotify':'YouTube'}</a>`).join('');
        actions += button('buy','Trade 3 tokens for a card',true);
        break;
      case 'listening':
        title = 'Listen for the year';
        info = dj + ' · Cue ' + cue;
        actions = button('sync','Restart timer') + button('cancel','Change DJ',true);
        break;
      case 'pause':
        title = 'Pause the music!';
        info = dj + ' · Pause in the player, then confirm here.';
        actions = button('stopped','Music stopped') + button('cancel','Replay',true);
        break;
      case 'place':
        info = can('place') ? 'Say your guess aloud. Where does it belong?' :
          g.submitted.includes(me) ? 'Locked in. Waiting for the others.' : 'Waiting for a timeline choice';
        if (can('place')) {
          const cards = g.players.find(p=>p.id===me).cards;
          actions = g.legal.filter(move=>move.type==='place').map(({slot}) =>
            `<button data-rw="place" data-slot="${slot}">${gap(cards[slot-1]?.year,cards[slot]?.year)}</button>`).join('');
          actions += button('skip','Swap song · 1 token',true);
        }
        break;
      case 'reveal':
        title = can('bonus') ? 'Artist and title?' : 'The reveal';
        info = can('bonus') ? 'Did you say both correctly before the reveal?' : 'Waiting for bonus claims';
        if (can('bonus')) actions = '<button data-rw="bonus" data-both="yes">Yes</button><button class="rw-secondary" data-rw="bonus">No</button>';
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
      const outcome = entry ? `<div class="rw-outcome">${gap(entry.before,entry.after)} · ${entry.correct?'Card won +2':'Missed · no card'}${entry.tokenEarned?' · +1 token':''}</div>` : '';
      const tokens = `<div class="rw-tokens" aria-label="${p.tokens} tokens"><span aria-hidden="true">${'<i></i>'.repeat(p.tokens)}</span>${p.tokens} tokens</div>`;
      return `<article data-player-id="${esc(p.id)}" class="rw-line ${active?'rw-active':''}">
        <div class="rw-person">${avatar(seat(p.id),seat(p.id).slot)}<b>${name(p.id)}${p.id===me?' (you)':''}</b><strong>${p.score} pts</strong>${tokens}</div>
        <div class="rw-hand">${p.cards.map(song=>card(song,esc)).join('')}</div>${outcome}</article>`;
    }).join('');
    const face = g.answer ? card(g.answer,esc) : `<div class="rw-disc"><span>${g.phase==='listening'?'17':g.phase==='pause'?'Ⅱ':'?'}</span></div>`;
    const previous = app.querySelector('.rw-table');
    const scroll = previous?.dataset.phase === g.phase ? previous.scrollTop : 0;
    app.innerHTML = `<section class="rw-table" data-phase="${g.phase}">
      <div class="rw-console">
        <div class="rw-count">REWIND &nbsp; / &nbsp; RECORD ${g.turn} OF ${g.total}</div>
        ${face}<div class="rw-copy" aria-live="polite"><h2>${title}</h2><p>${info}</p></div>
        <div class="rw-actions">${actions}</div>
      </div>
      <div class="rw-lines">${timelines}</div>
    </section>`;
    const table = app.querySelector('.rw-table');
    table.scrollTop = scroll;
    table.addEventListener('click',event => {
      const control = event.target.closest('[data-rw]');
      if (!control) return;
      if (state.paused || state.opening) { event.preventDefault(); return; }
      const {rw,service,slot,both} = control.dataset;
      const move = {gameId:g.id, activity:g.activity, turn:g.turn, type:rw};
      if (service) move.service = service;
      if (rw === 'place') move.slot = Number(slot);
      if (rw === 'bonus') move.both = both === 'yes';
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
