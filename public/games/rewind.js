window.RewindGame = (() => {
  let clock, lastGame, draft = {}, attemptedBotSong, pendingBotTab;
  const flights = new Set();
  const landings = new Map();
  const cardFlightMs = 1100;
  const motionCurve = 'cubic-bezier(.25,.7,.24,1)';

  function clearFlights() {
    for (const flight of flights) flight.remove();
    flights.clear();
    landings.clear();
  }

  function unmount() {
    clearInterval(clock);
    clearFlights();
    lastGame = null;
    draft = {};
    attemptedBotSong = null;
    pendingBotTab?.close();
    pendingBotTab = null;
  }

  function openBotSong(game, request, toast, manual = false) {
    if (!game.botYoutubeUrl || pendingBotTab) return;
    attemptedBotSong = `${game.id}:${game.turn}:${game.botYoutubeUrl}`;
    const tab = window.open('about:blank', '_blank');
    if (!tab) {
      if (manual) toast('Allow pop-ups for this site, then try again.');
      return;
    }
    pendingBotTab = tab;
    request('move',{gameId:game.id, activity:game.activity, type:'bot-play'}).then(()=>{
      if (pendingBotTab !== tab || tab.closed) return;
      tab.opener = null;
      tab.location.replace(game.botYoutubeUrl);
    }).catch(error=>{
      tab.close();
      toast(error.message);
    }).finally(()=>{
      if (pendingBotTab === tab) pendingBotTab = null;
    });
  }

  function help() {
    return `<h2 id="modal-title">Hitster</h2>
      <p>Everyone starts with one song on their timeline and two tokens. Take turns going down the table. The first player to reach the lobby's card target wins.</p>
      <p>Another player or a spectator opens YouTube or Spotify for you. Keep the player screen out of sight. On Spotify, use the cue shown when the clip starts. Tap Restart timer if playback was delayed.</p>
      <p>When you're the only human in a room with bots, a bot DJs your turns on YouTube. If the tab is blocked, tap Open YouTube.</p>
      <p>Pause the music at the beep. The guesser places the song before, after, or between the years on their timeline. A correct placement earns the card. Either side of an equal year counts.</p>
      <p>Guess both the artist and song title to earn a token, even if you miss the placement. You can hold up to five tokens. Spend one to swap the song before guessing, or three to add a random card to your timeline before a clip starts.</p>`;
  }

  const eraColors = [[167,203,255],[201,168,249],[155,226,196],[255,203,117]];
  function card(song, esc, {oldest,newest}) {
    const fraction = Math.max(0, Math.min(1, (song.year-oldest)/Math.max(1,newest-oldest)));
    const position = fraction * (eraColors.length-1);
    const index = Math.min(eraColors.length-2, Math.floor(position));
    const color = eraColors[index].map((channel,i) =>
      Math.round(channel+(eraColors[index+1][i]-channel)*(position-index)));
    const key = song.key ? ` data-card-key="${esc(song.key)}"` : '';
    return `<div${key} class="rw-card ${song.earned?'earned':''}" title="${esc(song.title + ' · ' + song.artist)}" style="--rw-card-color:rgb(${color.join(',')})"><b>${esc(song.title)}</b><strong>${song.year}</strong><span>${esc(song.artist)}</span></div>`;
  }

  function hand(cards, esc, range, probe = false) {
    return `<div class="rw-hand${probe?' rw-card-probe':''}" ${probe?'aria-hidden="true"':''} style="--rw-card-count:${cards.length}">${cards.map(song=>card(song,esc,range)).join('')}</div>`;
  }

  function matchCardFace(source, destination) {
    // Resolve container-dependent typography and dimensions before the card leaves its row.
    const font = ['fontFamily','fontSize','fontWeight','letterSpacing','textAlign'];
    const styles = (node, properties) => {
      const computed = getComputedStyle(node);
      return Object.fromEntries(properties.map(property=>[property,computed[property]]));
    };
    const face = styles(source,[...font,'width','height','boxShadow','aspectRatio']);
    const text = Array.from(source.children, child =>
      styles(child,[...font,'display','whiteSpace','textOverflow','maxWidth','webkitLineClamp']));
    Object.assign(destination.style,face);
    text.forEach((style,index)=>Object.assign(destination.children[index].style,style));
  }

  function matchRevealedCard(table, game, player, esc) {
    const entry = game.entries[player.id];
    if (!game.answer || !entry?.correct) return;
    const face = table.querySelector('.rw-console .rw-card');
    const timeline = table.querySelector(`[data-player-id="${CSS.escape(player.id)}"] .rw-timeline`);
    if (game.phase === 'result') {
      matchCardFace(timeline.querySelector('.rw-hand').children[entry.slot],face);
      return;
    }
    const cards = player.cards.toSpliced(entry.slot,0,{...game.answer,earned:true});
    timeline.insertAdjacentHTML('beforeend',hand(cards,esc,game.yearRange,true));
    const probe = timeline.lastElementChild;
    matchCardFace(probe.children[entry.slot],face);
    probe.remove();
  }

  function gap(before,after) {
    if (before == null) return 'Before ' + after;
    if (after == null) return 'After ' + before;
    return before + ' – ' + after;
  }

  function center(element) {
    if (!element) return null;
    const {left,top,width,height} = element.getBoundingClientRect();
    return {x:left + width/2, y:top + height/2};
  }

  function capture(table,rect) {
    return {
      song:center(table?.querySelector('.rw-console :is(.rw-card,.rw-disc)')),
      tokens:new Map(Array.from(table?.querySelectorAll('.rw-line') || [], row =>
        [row.dataset.playerId, center(row.querySelector('.rw-tokens'))])),
      cards:new Map(Array.from(table?.querySelectorAll('[data-card-key]') || [], node =>
        [node.dataset.cardKey, rect(node)]))
    };
  }

  function fly(element, from, to, {sideways, startScale = 1, endScale = 1, token = false, fade = false}) {
    const frame = ({x,y}, scale, opacity, offset) => ({
      transform:`translate(${x}px,${y}px) translate(-50%,-50%) rotate(${sideways ? 90 : 0}deg) scale(${scale})`,
      opacity, offset
    });
    const frames = token ? [
      frame(from, startScale * .72, 0, 0),
      frame(from, startScale, 1, .10),
      {...frame(from, startScale, 1, .34), easing:motionCurve},
      frame(to, endScale, 1, fade ? .88 : 1),
      ...(fade ? [frame(to, endScale, 0, 1)] : [])
    ] : [frame(from,startScale,1,0), frame(to,endScale,1,1)];
    element.classList.add('rw-flight');
    element.setAttribute('aria-hidden','true');
    document.body.append(element);
    flights.add(element);
    const animation = element.animate(frames, {duration:token ? 1580 : cardFlightMs,easing:token?'linear':motionCurve,fill:'both'});
    return animation.finished.catch(()=>{}).then(()=>{
      element.remove();
      flights.delete(element);
    });
  }

  function animateAwards(previous, game, before, table, app, sideways) {
    if (!previous || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const song = center(table.querySelector('.rw-console :is(.rw-card,.rw-disc)'));
    const rows = new Map(Array.from(table.querySelectorAll('.rw-line'), row => [row.dataset.playerId,row]));
    for (const player of game.players) {
      const prior = previous.players.find(seat => seat.id === player.id);
      const row = rows.get(player.id);
      if (!prior || !row) continue;
      if (player.cards.length > prior.cards.length && before.song) {
        const target = [...row.querySelectorAll('[data-card-key]')].find(node => !before.cards.has(node.dataset.cardKey));
        if (target) {
          const key = target.dataset.cardKey;
          const clone = target.cloneNode(true);
          clone.removeAttribute('data-card-key');
          matchCardFace(target,clone);
          const flight = fly(clone, before.song, center(target), {sideways});
          landings.set(key,flight);
          flight.then(()=>{
            if (landings.get(key) !== flight) return;
            landings.delete(key);
            app.querySelector(`[data-card-key="${CSS.escape(key)}"]`)?.classList.remove('rw-landing');
          });
        }
      }
      const change = player.tokens - prior.tokens;
      if (change) {
        const token = document.createElement('span');
        token.className = 'rw-flying-token';
        token.textContent = change > 0 ? '+1' : String(change);
        if (change > 0) fly(token, song, center(row.querySelector('.rw-tokens')), {sideways,token:true,endScale:.24});
        else if (before.tokens.has(player.id)) {
          fly(token, before.tokens.get(player.id), song, {sideways,token:true,fade:true,endScale:1.12});
        }
      }
    }
  }

  function render({app,state,esc,avatar,request,toast,offset,rect,reflow,sideways}) {
    clearInterval(clock);
    const g = state.game;
    const previousGame = lastGame?.id === g.id ? lastGame : null;
    if (!previousGame) clearFlights();
    if (previousGame?.phase !== g.phase || previousGame?.turn !== g.turn) draft = {};
    const me = state.selfId;
    const seat = id => state.players.find(p => p.id === id) || state.spectators.find(p => p.id === id);
    const name = id => esc(seat(id)?.name || 'Player');
    const can = type => g.legal.some(m => m.type === type);
    const guessingPlayer = g.players.find(p=>p.id===g.guessing[0]);
    const guesser = guessingPlayer.id;
    const turn = guesser === me ? 'Your turn' : name(guesser) + '’s turn';
    const button = (type,label,side=false) => can(type)
      ? `<button data-rw="${type}" class="${side?'rw-secondary':''}">${label}</button>` : '';
    let title = turn, info = '', actions = '';
    switch (g.phase) {
      case 'ready':
        if (can('play')) actions = ['youtube','spotify'].map(service =>
          `<a href="${esc(g.links[service])}" target="_blank" rel="noopener noreferrer" data-rw="play" data-service="${service}">${service==='youtube'?'YouTube':'Spotify'}</a>`).join('');
        actions += button('bot-play','Open YouTube');
        actions += button('buy','Trade 3 tokens for a card',true);
        break;
      case 'listening':
        title = 'Listen for the year';
        if (g.service === 'spotify' && g.startTime != null) {
          const cue = Math.floor(g.startTime/60) + ':' + String(g.startTime%60).padStart(2,'0');
          info = `Seek to ${cue} in Spotify.`;
        }
        actions = button('sync','Restart timer') + button('cancel',seat(g.dj)?.bot?'Cancel timer':'Change DJ',true);
        break;
      case 'pause': {
        title = 'Pause the music!';
        if (can('play')) actions = `<a class="rw-secondary" href="${esc(g.links[g.service])}" target="_blank" rel="noopener noreferrer" data-rw="play" data-service="${g.service}">Replay song</a>`;
        actions += button('bot-play','Replay on YouTube',true);
        if (can('place')) {
          const cards = g.players.find(p=>p.id===me).cards;
          const options = [['before','Before','←'],['between','Between','↔'],['after','After','→']];
          actions += `<fieldset class="rw-choices rw-position"><legend>Timeline position</legend>
            <div class="rw-position-options">${options.map(([value,label,icon]) =>
              `<label><input type="radio" name="rw-position" value="${value}" ${draft.position===value?'checked':''} ${value==='between'&&cards.length===1?'disabled':''}><span><i aria-hidden="true">${icon}</i>${label}</span></label>`).join('')}</div>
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
        actions = button('year-next','Next');
        break;
      }
      case 'verbal':
        title = 'Guess the year, artist and song';
        info = 'Say your guesses aloud.';
        actions = button('verbal-next','Reveal song');
        break;
      case 'reveal':
        title = 'Check your guesses';
        if (can('bonus')) actions = `<fieldset class="rw-choices"><legend>Correct guesses</legend>
          <label><input type="checkbox" id="rw-both" ${draft.both?'checked':''}><span>Artist and title · +1 token</span></label>
          </fieldset><button data-rw="bonus">Next</button>`;
        break;
      case 'result':
        title = g.finished ? g.winners.map(name).join(' & ') + ' wins!' : 'Round complete';
        actions = button('next','Next song');
        if (g.finished && state.isHost) actions = '<button data-action="restart">Play again</button><button class="rw-secondary" data-action="rematch">Lobby</button>';
    }
    const timelines = g.players.map(p => {
      const active = !g.finished && guesser === p.id;
      const tokens = `<div class="rw-tokens" aria-label="${p.tokens} tokens"><span aria-hidden="true">${'<i></i>'.repeat(p.tokens)}</span>${p.tokens} tokens</div>`;
      return `<article data-player-id="${esc(p.id)}" class="rw-line ${active?'rw-active':''}">
        <div class="rw-person">${avatar(seat(p.id),seat(p.id).slot)}<b>${name(p.id)}${p.id===me?' (you)':''}</b>
        <strong aria-label="${p.cards.length} of ${g.cardTarget} cards">${p.cards.length}/${g.cardTarget} cards</strong>${tokens}</div>
        <div class="rw-timeline">${hand(p.cards,esc,g.yearRange)}</div></article>`;
    }).join('');
    const face = g.answer ? card({...g.answer,earned:g.entries[guesser]?.correct},esc,g.yearRange) : `<div class="rw-disc"><span>${g.phase==='listening'?g.clipSeconds:g.phase==='pause'?'Ⅱ':'?'}</span></div>`;
    const previous = app.querySelector('.rw-table');
    const before = capture(previousGame ? previous : null, rect);
    const consoleScroll = previousGame?.phase === g.phase ? previous?.querySelector('.rw-console').scrollTop : 0;
    const handScroll = new Map(Array.from(previousGame && previous?.querySelectorAll('.rw-line') || [], row =>
      [row.dataset.playerId,row.querySelector('.rw-hand').scrollLeft]));
    app.innerHTML = `<section class="rw-table" data-phase="${g.phase}">
      <div class="rw-console">
        <div class="rw-count">${esc(g.playlist)}</div>
        ${face}<div class="rw-copy" aria-live="polite"><h2>${title}</h2>${info?`<p>${info}</p>`:''}</div>
        <div class="rw-actions">${actions}</div>
      </div>
      <div class="rw-lines" style="--rw-player-count:${g.players.length}">${timelines}</div>
    </section>`;
    const table = app.querySelector('.rw-table');
    table.querySelector('.rw-console').scrollTop = consoleScroll ?? 0;
    for (const row of table.querySelectorAll('.rw-line')) {
      row.querySelector('.rw-hand').scrollLeft = handScroll.get(row.dataset.playerId) ?? 0;
    }
    matchRevealedCard(table,g,guessingPlayer,esc);
    lastGame = g;
    if (previousGame && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const node of table.querySelectorAll('[data-card-key]')) {
        const from = before.cards.get(node.dataset.cardKey);
        if (from) reflow(node, from, 400);
      }
      animateAwards(previousGame,g,before,table,app,sideways);
      for (const node of table.querySelectorAll('[data-card-key]')) {
        node.classList.toggle('rw-landing',landings.has(node.dataset.cardKey));
      }
    }
    table.addEventListener('change', event => {
      const input = event.target;
      if (input.name === 'rw-position') {
        draft.position = input.value;
        table.querySelector('.rw-gap').hidden = input.value !== 'between';
        table.querySelector('[data-rw=place]').disabled = false;
      }
      if (input.matches('[data-rw-gap]')) draft.slot = Number(input.value);
      if (input.id === 'rw-both') draft.both = input.checked;
    });
    table.addEventListener('click',event => {
      const control = event.target.closest('[data-rw]');
      if (!control) return;
      if (state.paused || state.opening) { event.preventDefault(); return; }
      const {rw,service} = control.dataset;
      if (rw === 'bot-play') {
        openBotSong(g,request,toast,true);
        return;
      }
      const move = {gameId:g.id, activity:g.activity, type:rw};
      if (service) move.service = service;
      if (rw === 'place') {
        if (!draft.position) return;
        const count = g.players.find(p=>p.id===me).cards.length;
        move.slot = draft.position === 'before' ? 0 : draft.position === 'after' ? count : Number(table.querySelector('[data-rw-gap]').value);
      }
      if (rw === 'bonus') move.both = Boolean(draft.both);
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
    if (g.phase === 'ready' && !state.paused && !state.opening && !can('buy') && g.botYoutubeUrl &&
        attemptedBotSong !== `${g.id}:${g.turn}:${g.botYoutubeUrl}`) {
      openBotSong(g,request,toast);
    }
  }

  return {render,unmount,help};
})();
