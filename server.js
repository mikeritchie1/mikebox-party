import {styles as siegeStyles} from './games/keep-bots.js';
import express from 'express';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { readFileSync, statSync } from 'node:fs';
import { Server } from 'socket.io';
import QRCode from 'qrcode';
import { getGame, catalog } from './games/index.js';
import { attachWorlds } from './games/keep-worlds.js';
import { createSongRotation } from './games/rewind.js';
import { CARD_MOTION_SCALE } from './game.js';
const reactionsFile = new URL('./reactions.json', import.meta.url);
const reactions = JSON.parse(readFileSync(reactionsFile, 'utf8'));
const engine = room => getGame(room.gameId);
const capacity = room => engine(room).maxPlayers || 8;
const context = room => ({
  hostId:room.hostId, connectedIds:room.players.filter(p=>p.socketId&&!p.bot).map(p=>p.id),
  botIds:room.players.filter(p=>p.bot).map(p=>p.id),
  spectatorIds:room.gameId==='rewind'?room.spectators.filter(p=>p.socketId).map(p=>p.id):[]
});

function openSlot(room, requested) {
  const occupied = new Set(room.players.map(p => p.slot));
  const slot = requested === undefined
    ? Array.from({ length: capacity(room) }, (_, i) => i).find(i => !occupied.has(i))
    : requested;
  if (!Number.isInteger(slot) || slot < 0 || slot >= capacity(room) || occupied.has(slot)) {
    throw new Error('Choose an empty player slot.');
  }
  return slot;
}

function placePlayer(room, player, slot) {
  if (!room.players.includes(player)) room.players.push(player);
  player.slot = slot;
  room.players.sort((a, b) => a.slot - b.slot);
}

export function createPartyServer({ botDelay = 680, timerScale = 1, worldDirectory, hitsterHistoryFile = process.env.HITSTER_HISTORY_FILE } = {}) {
  const app = express();
  const http = createServer(app);
  const io = new Server(http, {
    maxHttpBufferSize: 1048576,
    allowRequest: (request, callback) => {
      try { callback(null, !request.headers.origin || new URL(request.headers.origin).host === request.headers.host); }
      catch { callback(null, false); }
    },
  });
  const rooms = new Map();
  const hitsterRotation = createSongRotation(hitsterHistoryFile);
  function dealRoomGame(room) {
    const gameEngine = engine(room);
    const game = room.gameId === 'rewind'
      ? gameEngine.createGame(room.players, undefined, room.options, hitsterRotation)
      : gameEngine.createGame(room.players, undefined, room.options);
    gameEngine.releaseGame?.(room.game);
    return game;
  }
  const siegeWorlds=attachWorlds(io,worldDirectory,()=>publishRooms());
  app.get('/',(req,res,next)=>req.query.game==='wildkeep'?res.redirect('/?game=siegefall'):next());
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });
  app.get('/api/network', (_req, res) => {
    const port = http.address()?.port || 3000;
    const addresses = Object.values(networkInterfaces()).flat().filter(n => n && n.family === 'IPv4' && !n.internal);
    res.json({ port, urls: addresses.map(n => `http://${n.address}:${port}`) });
  });
  app.get('/api/qr', async (req, res) => {
    try {
      const url = String(req.query.url || '');
      if (url.length > 500 || !/^https?:\/\//.test(url)) return res.sendStatus(400);
      const svg = await QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#20252b', light: '#ffffff' } });
      res.type('svg').send(svg);
    } catch { res.sendStatus(400); }
  });
  const publicDirectory = resolve(dirname(fileURLToPath(import.meta.url)), 'public');
  app.use(['/keep/three','/siegefall/three'],express.static(resolve(publicDirectory,'../node_modules/three/build')));
  const clientAssets = ['index.html', 'app.js', 'voice-chat.js', 'style.css', 'game-screen.css', 'card-skins.css', 'games/drawing.js', 'games/drawing.css', 'ui-polish.css', 'games/pandemic.js', 'games/pandemic.css', 'games/pandemic/data.json', 'games/pandemic/world.svg'];
  clientAssets.push('games/shithead.js','games/shithead.css','dashboard.css',...['durak','shithead','drawing','pandemic'].map(id=>`images/games/${id}.webp`));
  clientAssets.push('games/love-letter.js','games/love-letter.css','games/love-letter/cards.jpg','games/love-letter/back.jpg','images/games/love-letter.webp');
  clientAssets.push('games/corridor.js','games/corridor.css','images/games/corridor.webp');
  clientAssets.push('images/games/werewolf.webp');
  clientAssets.push('games/calendar.js','games/calendar.css','images/games/calendar.webp');
  clientAssets.push('games/dead-drop.js','games/dead-drop.css','images/games/dead-drop.webp');
  clientAssets.push('games/rewind.js','games/rewind.css','rewind/records.json','rewind/packs.json','rewind/cover.svg');
  clientAssets.push('games/card-table.js','games/card-table.css','games/card-table/deck.json','images/games/card-table.webp');
  clientAssets.push('games/pandemic/blue-card-template.png','games/pandemic/barlow-condensed-700.woff2','games/pandemic/diseases.svg');
  clientAssets.push('sounds/ready.mp3','sounds/game-over.mp3','sounds/reaction.mp3','sounds/corridor-advance.mp3','sounds/corridor-wall.mp3');
  const clientVersion = () => [...clientAssets.map(file => statSync(resolve(publicDirectory, file))), statSync(reactionsFile)]
    .map(asset => Math.trunc(asset.mtimeMs).toString(36)).join('-');
  app.get('/api/games', (_req,res)=>res.json(catalog));
  app.get('/api/version', (_req, res) => res.json({ version: clientVersion() }));
  app.get('/', (_req, res) => {
    const version = clientVersion();
    const html = readFileSync(resolve(publicDirectory, 'index.html'), 'utf8')
      .replaceAll('v=table-controls-4', `v=${version}`)
      .replace('<!--GAME_CATALOG-->', `<script id="game-catalog" type="application/json">${JSON.stringify(catalog)}</script>`)
      .replace('<!--REACTIONS-->', `<script id="reaction-catalog" type="application/json">${JSON.stringify(reactions)}</script>`)
      .replace('<body>', `<body data-client-version="${version}" data-card-motion-scale="${CARD_MOTION_SCALE}">`);
    res.type('html').send(html);
  });
  const staticOptions={cacheControl:false,etag:false,lastModified:false};
  app.get(['/rewind','/rewind/index.html'],(_req,res)=>res.redirect('/?game=rewind'));
  app.get('/siegefall/',(req,res,next)=>req.query.world||req.query.invite?next():res.redirect('/?game=siegefall'));
  app.use('/siegefall',express.static(resolve(publicDirectory,'keep'),staticOptions));
  app.use(express.static(publicDirectory,staticOptions));

  function publicRooms() {
    return [...rooms.values()].filter(room => room.isPublic !== false &&
      (room.gameId==='siegefall'&&room.status==='playing'?siegeWorlds.isPlaying(room.options.worldId,room.code):
        [...io.sockets.sockets.values()].some(s => s.data.code === room.code))).map(room => ({
      code: room.code, game: room.gameId || 'durak', host: [...room.players, ...room.spectators].find(p => p.id === room.hostId)?.name || 'Durak',
      players: room.players.length, maxPlayers: capacity(room), status: room.status,
      roster: room.players.map(p => ({ id: p.id, name: p.name, avatar: p.bot ? 'robot' : p.avatar, avatarImage: p.bot ? null : p.avatarImage || null, bot: p.bot })),
    }));
  }
  let lastRoomListing = '';
  function publishRooms() {
    const listing = publicRooms();
    const signature = JSON.stringify(listing);
    if (signature !== lastRoomListing) { lastRoomListing = signature; io.emit('rooms', listing); }
  }
  app.get('/api/rooms', (_req, res) => res.json(publicRooms()));

  const publicSeat = p => ({ id: p.id, slot: p.slot, name: p.name, avatar: p.avatar, avatarImage: p.avatarImage || null, bot: p.bot, ...(siegeStyles[p.style]?{strategyRank:siegeStyles[p.style].rank}:{}), ready: !!p.ready, connected: p.bot || !!p.socketId });
  function view(room, playerId) {
    const clock=room.game&&engine(room).turnClock(room.game,context(room));
    const game=room.game&&engine(room).gameView(room.game,playerId,['rewind','dead-drop'].includes(room.gameId)?context(room):undefined);
    if(game&&(room.opening||cardFlightActive(room))){
      game.legal=[];
      if(room.gameId==='rewind')game.links=game.startTime=game.botYoutubeUrl=null;
    }
    if(game&&room.gameId==='pandemic'){
      const staged=room.pandemicCard;
      game.stagedCard=staged?.game===room.game&&staged.activity===game.activity
        ? {id:staged.id,playerId:staged.playerId,card:staged.card}:null;
    }
    return { gameId:room.gameId||'durak', code: room.code, hostId: room.hostId, isHost: room.hostId === playerId, status: room.status, paused:!!room.paused, opening:room.opening?{...room.opening,pausedAt:room.paused?room.pausedAt:null}:null, takingPlayerId:room.pendingTake?.id||null, cardFlightEndsAt:cardFlightActive(room)?room.botFlightEndsAt:null, playerChoice:room.playerChoice||null, choiceSettling:!!room.choiceHold, maxPlayers: capacity(room), serverNow:Date.now(),
      options: room.options, ...(room.gameId==='rewind'?{
        songPacks:engine(room).songPacks, cardTargets:engine(room).cardTargets, clipDurations:engine(room).clipDurations
      }:{}), ...(room.gameId==='dead-drop'?{adultDeckAvailable:engine(room).adultDeckAvailable}:{}),
      supportsSetup: typeof engine(room).startPresentation==='function', isPublic: room.isPublic !== false, spectators: room.spectators.filter(p => p.socketId).map(publicSeat), deckSize: engine(room).deckSizeFor(room.players.length, room.options), minimumPlayers: engine(room).minimumPlayers,
      selfMemberId: playerId || null, spectating: !room.players.some(p => p.id === playerId), canStart: room.players.length >= engine(room).minimumPlayers && engine(room).canDeal(room.players,room.options) && room.players.every(p => p.ready && (p.bot || p.socketId)), players: room.players.map(publicSeat), game: game ? {...game,timer:clock&&(room.turnEndsAt||(room.paused&&room.resumeClock))?{...clock,duration:room.turnDuration,endsAt:room.turnEndsAt||Date.now()+room.resumeClock.remaining,paused:!!room.paused,remaining:room.paused?room.resumeClock.remaining:undefined}:null} : null };
  }
  function socketState(room, socket) {
    return {
      ...view(room, socket.data.ownerId || socket.data.playerId),
      selfId: socket.data.playerId || null,
      ...(room.gameId==='siegefall'?{siegeWorlds:siegeWorlds.list(socket.handshake.auth.wildkeepMember),
        siegeSites:siegeWorlds.preview(room.options.worldId)}:{}),
      voicePeers: members(room).filter(p => p.socketId && p.socketId !== socket.id)
        .map(p => ({ connectionId: p.socketId, memberId: p.id })),
    };
  }
  function publishPresence(){
    const connections=[...io.sockets.sockets.values()].filter(socket=>socket.connected&&socket.presenceProfile);
    for(const recipient of connections){
      const players=connections.filter(socket=>socket!==recipient).map(socket=>{
        const room=rooms.get(socket.data.code);
        return {id:socket.presenceId,...socket.presenceProfile,status:room?.status||'dashboard',gameId:room?.gameId||null,sameRoom:!!room&&recipient.data.code===room.code};
      });
      const signature=JSON.stringify(players);
      if(recipient.presenceSignature!==signature){recipient.presenceSignature=signature;recipient.emit('online-players',players);}
    }
  }
  function broadcast(room) {
    if(room.playerChoice&&!room.playerChoice.selectedId&&(!room.game||room.game.activity!==room.playerChoice.activity)){room.playerChoice=null;emitPlayerChoice(room);}
    if(room.gameId==='shithead'&&room.status==='lobby'){
      if(room.optionPlayerCount!==undefined&&room.optionPlayerCount!==room.players.length){room.options={...room.options,startingHand:null};room.players.forEach(p=>{p.ready=p.bot;});}
      room.optionPlayerCount=room.players.length;
    }
    if(room.gameId==='corridor'&&room.status==='lobby'&&room.optionPlayerCount!==room.players.length){
      room.optionPlayerCount=room.players.length;
      room.options={...room.options,startingWalls:engine(room).wallsFor(room.players.length)};
      room.players.forEach(p=>{p.ready=p.bot;});
    }
    room.touched = Date.now();
    scheduleTurnClock(room);
    for (const socket of io.sockets.sockets.values()) {
      if (socket.data.code === room.code) socket.emit('state', socketState(room, socket));
    }
    scheduleBot(room);
    publishRooms();publishPresence();
  }
  function selectedCardMove(room,playerId,ids){
    const g=room.game,gameEngine=engine(room),legal=gameEngine.legalActions(g,playerId,context(room));
    if(!ids.length)return null;
    if(room.gameId==='durak'){
      if(ids.length>1)return {type:'attack-multiple',cardIds:ids};
      const moves=legal.filter(move=>move.cardId===ids[0]);
      return moves.find(move=>move.type==='defend')||moves.find(move=>move.type==='attack'||move.type==='lead-joker'||move.type==='pass-on')||(moves.filter(move=>move.type==='transfer').length===1?moves.find(move=>move.type==='transfer'):null);
    }
    if(room.gameId==='shithead')return {type:'play',cardIds:ids};
    if(room.gameId==='love-letter'&&ids.length===1&&legal.some(move=>move.cardId===ids[0])&&!g.pendingPlay)return {type:'reveal-card',cardId:ids[0]};
    return null;
  }
  function cardFlightActive(room){
    return room.botFlightGame===room.game&&room.botFlightEndsAt>Date.now();
  }
  function waitForShitheadCardFlight(room,move){
    if(room.gameId!=='shithead'||!['play','flip','take'].includes(move?.type))return;
    const game=room.game,count=move.type==='play'?Math.max(1,move.cardIds?.length||1):1;
    // Hand-only card flights are longer than tabletop flights. Keep every
    // client in step through the last card and any burn or failed-flip pickup.
    const clear=game.lastPlay?.burned?1000+380*CARD_MOTION_SCALE+250:game.lastPlay?.failed?380*CARD_MOTION_SCALE+Math.max(250,(move.count||0)*35):0;
    const duration=Math.round((move.type==='take'?380*CARD_MOTION_SCALE+Math.max(250,(Math.max(1,move.count||0)-1)*35)+200:520*CARD_MOTION_SCALE+(count-1)*260+clear+200)*timerScale);
    room.botFlightGame=game;room.botFlightEndsAt=Date.now()+duration;
    clearTimeout(room.turnTimer);room.turnEndsAt=null;room.resumeClock=null;
    clearTimeout(room.cardFlightTimer);
    room.cardFlightTimer=setTimeout(()=>{
      if(room.game!==game)return;
      room.botFlightEndsAt=0;broadcast(room);
    },duration);room.cardFlightTimer.unref();
  }
  function playSelectedOnTimeout(room,game,clock,activity){
    let played=false;
    for(const id of clock.playerIds){
      const selection=room.cardSelections?.get(id);
      if(!selection||selection.game!==game||selection.activity!==activity)continue;
      const move=selectedCardMove(room,id,selection.ids);if(!move)continue;
      try{(engine(room).submitMove||engine(room).act)(game,id,move,context(room));waitForShitheadCardFlight(room,move);played=true;}catch{/* A selection can become illegal before the deadline. */}
    }
    room.cardSelections?.clear();return played;
  }
  function scheduleTurnClock(room) {
    if(room.paused||room.opening||room.choiceHold||room.pendingTake||cardFlightActive(room))return;
    const game=room.game,clock=game&&engine(room).turnClock(game,context(room));
    if(!clock||room.status!=='playing'||![...io.sockets.sockets.values()].some(s=>s.data.code===room.code)){
      clearTimeout(room.turnTimer);room.turnEndsAt=null;return;
    }
    if(room.clockGame===game&&room.clockKind===clock.kind&&room.turnEndsAt&&(clock.kind==='planning'||room.clockActivity===game.activity))return;
    clearTimeout(room.turnTimer);
    room.clockGame=game;room.clockActivity=game.activity;room.clockKind=clock.kind;
    room.turnDuration=room.resumeClock?.duration??Math.max(1,Math.round(clock.duration*timerScale));
    const remaining=room.resumeClock?.remaining??room.turnDuration,alarmPlayed=room.resumeClock?.alarmPlayed??false;room.resumeClock=null;
    room.turnEndsAt=Date.now()+(alarmPlayed?0:remaining);
    const activity=game.activity;
    room.turnTimer=setTimeout(()=>{
      if(room.game!==game||room.status!=='playing'||(game.finished&&!clock.afterFinish)||(clock.kind!=='planning'&&game.activity!==activity))return;
      const expire=()=>{if(room.game!==game||room.status!=='playing'||(clock.kind!=='planning'&&game.activity!==activity))return;room.turnEndsAt=null;if(!playSelectedOnTimeout(room,game,clock,activity)){const previous=game.lastPlay,count=game.pile?.length||0;engine(room).expireTurn(game,context(room));if(room.gameId==='shithead'&&game.lastPlay!==previous)waitForShitheadCardFlight(room,{...game.lastPlay,count});}clearBotSequence(room);broadcast(room);};
      if(alarmPlayed||!clock.playerIds.length){expire();return;}
      clearTimeout(room.botTimer);
      for(const socket of io.sockets.sockets.values())if(socket.data.code===room.code)socket.emit('time-up');
      if(clock.kind==='rewind'){expire();return;}
      room.alarmEndsAt=Date.now()+1000;
      room.turnTimer=setTimeout(expire,1000);room.turnTimer.unref();
    },remaining);
    room.turnTimer.unref();
  }
  function clearBotSequence(room) {
    room.botPlan = null;
    room.lastBotMove = null;
  }
  function scheduleTake(room,id,remaining=Math.max(1,Math.round(1500*timerScale))) {
    const game=room.game,activity=game.activity;
    room.pendingTake={id,game,activity,endsAt:Date.now()+remaining};
    clearTimeout(room.turnTimer);clearTimeout(room.botTimer);
    room.pendingTakeTimer=setTimeout(()=>{
      const pending=room.pendingTake;
      if(!pending||pending.game!==game||room.game!==game||room.paused)return;
      room.pendingTake=null;
      if(game.activity===activity){
        try{const count=game.pile?.length||0;(engine(room).submitMove||engine(room).act)(game,id,{type:'take'},context(room));waitForShitheadCardFlight(room,{type:'take',count});}
        catch(error){console.error('Take move failed:',error);}
      }
      room.resumeClock=null;room.turnEndsAt=null;clearBotSequence(room);broadcast(room);
    },remaining);
    room.pendingTakeTimer.unref();
  }
  function showBotPlayerChoice(room,game,id,move,ids){
    const choice={actorId:id,ids,activity:game.activity,selectedId:null};
    room.playerChoice=choice;room.choiceHold=true;
    if(room.turnEndsAt){room.resumeClock={duration:room.turnDuration,remaining:Math.max(1,room.turnEndsAt-Date.now()),alarmPlayed:false};clearTimeout(room.turnTimer);room.turnEndsAt=null;}
    emitPlayerChoice(room);broadcast(room);
    room.choiceTimer=setTimeout(()=>{
      if(room.game!==game||room.playerChoice!==choice||game.activity!==choice.activity){if(room.playerChoice===choice){clearPlayerChoice(room);broadcast(room);}return;}
      choice.selectedId=move.targetId;choice.selectedAt=Date.now();emitPlayerChoice(room);
      room.choiceTimer=setTimeout(()=>{
        if(room.game!==game||room.playerChoice!==choice||game.activity!==choice.activity){if(room.playerChoice===choice){clearPlayerChoice(room);broadcast(room);}return;}
        // Start the shared return animation before resolving the bot's move.
        room.playerChoice=null;emitPlayerChoice(room);
        room.choiceTimer=setTimeout(()=>{
          if(room.game!==game||game.activity!==choice.activity){room.choiceHold=false;broadcast(room);return;}
          room.choiceHold=false;
          try{(engine(room).submitMove||engine(room).act)(game,id,move,context(room));waitForShitheadCardFlight(room,move);}
          catch(error){console.error('Bot target choice failed:',error);}
          if(game.activity!==choice.activity)room.resumeClock=null;
          room.botPlan=null;room.lastBotMove={game,activity:game.activity,id,type:move.type};broadcast(room);
        },Math.max(1,Math.round(400*timerScale)));room.choiceTimer.unref();
      },Math.max(1,Math.round(1250*timerScale)));room.choiceTimer.unref();
    },Math.max(1,Math.round(1500*timerScale)));room.choiceTimer.unref();
  }
  function scheduleBot(room) {
    clearTimeout(room.botTimer);
    if (room.paused || room.opening || room.choiceHold || room.playerChoice || room.pendingTake || cardFlightActive(room) || !room.game || room.game.finished || (room.turnEndsAt&&Date.now()>=room.turnEndsAt) || ![...io.sockets.sockets.values()].some(s => s.data.code === room.code)) return;
    const gameEngine = engine(room);
    const setupWait=gameEngine.presentationRemaining?.(room.game);
    if(setupWait){
      if(room.game.presentation?.pausedAt!=null)return;
      room.botTimer=setTimeout(()=>broadcast(room),gameEngine.firstPlayerRevealRemaining?.(room.game)||setupWait);
      room.botTimer.unref();
      return;
    }
    if (!gameEngine.botAction) return;
    const actor = room.game.players[room.game.actor]?.id;
    const botContext = context(room);
    if(room.gameId==='pandemic'&&['draw','infection'].includes(room.game.phase)&&
        gameEngine.legalActions(room.game,actor,botContext).some(move=>move.type==='continue')){
      const game=room.game,activity=game.activity;
      if(room.pandemicStep?.game!==game||room.pandemicStep.activity!==activity){
        room.pandemicStep={game,activity,at:Date.now()+Math.round((game.phase==='draw'?1050:2500)*timerScale)};
      }
      const staged=room.pandemicCard;
      if(staged?.game===game&&staged.activity===activity)return;
      room.botTimer=setTimeout(()=>{
        if(room.game!==game||game.activity!==activity||room.paused)return;
        gameEngine.act(game,actor,{type:'continue'},context(room));
        broadcast(room);
      },Math.max(0,room.pandemicStep.at-Date.now()));
      room.botTimer.unref();
      return;
    }
    if(room.gameId==='calendar'&&room.game.phase==='writing'){
      const game=room.game;
      const ids=botContext.botIds.filter(id=>gameEngine.legalActions(game,id,botContext).length);
      if(!ids.length)return;
      if(room.botPlan?.game!==game||!room.botPlan.writing){
        room.botPlan={game,writing:true,dueAt:Date.now()+Math.round(gameEngine.botDelay(game)*timerScale)};
      }
      room.botTimer=setTimeout(()=>{
        if(room.game!==game||game.phase!=='writing'||room.paused)return;
        const current=context(room);
        room.botPlan=null;
        for(const id of current.botIds){
          if(gameEngine.legalActions(game,id,current).length)gameEngine.act(game,id,gameEngine.botAction(game,id,current),current);
        }
        broadcast(room);
      },Math.max(0,room.botPlan.dueAt-Date.now()));
      room.botTimer.unref();
      return;
    }
    const id = [actor,...room.game.players.map(p=>p.id)].find(id=>room.players.find(p=>p.id===id)?.bot&&!(room.gameId==='shithead'&&room.game.phase==='planning'&&room.game.players.find(p=>p.id===id)?.ready)&&gameEngine.legalActions(room.game,id,botContext).length);
    if (!id) return;
    const game = room.game;
    const activity = game.activity;
    try {
      // Durak tracks visits when choosing a move, so choose only once per state.
      if (room.botPlan?.game !== game || room.botPlan.activity !== activity || room.botPlan.id !== id) {
        room.botPlan = { game, activity, id, move: gameEngine.botAction(game,id,botContext),
          dueAt: gameEngine.botDelay ? Date.now() + Math.round(gameEngine.botDelay(game)*timerScale) : null };
      }
    } catch (error) {
      console.error('Bot move failed:', error);
      return;
    }
    const { move } = room.botPlan;
    const type = move?.type === 'continue' ? game.phase : move?.type;
    const last = room.lastBotMove;
    const repeated = last?.game === game && last.activity === activity && last.id === id && last.type === type;
    room.botTimer = setTimeout(() => {
      if (room.game !== game || game.activity !== activity || room.playerChoice ||
          (gameEngine.botDelay && room.turnEndsAt && Date.now() >= room.turnEndsAt)) return;
      try {
        if(move?.type==='take'&&['durak','shithead'].includes(room.gameId)){scheduleTake(room,id);broadcast(room);return;}
        if(room.gameId==='love-letter'&&!game.pendingPlay&&move?.targetId){
          gameEngine.submitMove(game,id,{type:'reveal-card',cardId:move.cardId},context(room));
          room.botPlan=null;broadcast(room);return;
        }
        if(move?.targetId&&((room.gameId==='durak'&&move.type==='transfer')||(room.gameId==='shithead'&&move.type==='target')||(room.gameId==='love-letter'&&game.pendingPlay?.stage==='choose'))){
          const ids=[...new Set(gameEngine.legalActions(game,id,context(room)).filter(action=>action.type===move.type&&(!move.cardId||action.cardId===move.cardId)).map(action=>action.targetId).filter(Boolean))];
          if(ids.includes(move.targetId)){showBotPlayerChoice(room,game,id,move,ids);return;}
        }
        (gameEngine.submitMove||gameEngine.act)(game,id,move,context(room));
        waitForShitheadCardFlight(room,move);
        room.botPlan = null;
        room.lastBotMove = { game, activity: game.activity, id, type };
        broadcast(room);
      } catch (error) { console.error('Bot move failed:', error); }
    }, room.botPlan.dueAt !== null ? Math.max(0,room.botPlan.dueAt-Date.now()) : Math.max(repeated ? Math.min(botDelay, room.gameId === 'durak' ? 600 : 220) : botDelay, room.botFlightGame===game?Math.max(0,room.botFlightEndsAt-Date.now()):0));
    room.botTimer.unref();
  }
  const cardOpenings=['durak','shithead','love-letter','card-table'];
  function revealTiming(phase){
    const timing=phase==='waiting'?[420,550,360]:[140,220,330];
    const [lead,step,duration]=timing.map(ms=>Math.max(1,Math.round(ms*timerScale)));
    return {lead,step,duration};
  }
  function scheduleOpening(room,phase,remaining){
    clearTimeout(room.openingTimer);
    const reveal=phase==='dealing'?null:revealTiming(phase);
    const revealCount=room.players.length+(room.gameId==='rewind'?1:0);
    remaining??=reveal.lead+(revealCount-1)*reveal.step+reveal.duration;
    const startedAt=Date.now();room.opening={phase,startedAt,endsAt:startedAt+remaining,reveal};
    room.openingTimer=setTimeout(()=>{
      if(!room.game||room.status!=='playing'||room.paused)return;
      if(phase==='waiting'&&['drawing','corridor'].includes(room.gameId)){
        scheduleOpening(room,'placing');
      }else if(phase==='waiting'&&room.gameId==='calendar'){
        scheduleOpening(room,'dealing',Math.max(1,Math.round((room.players.length*3+8)*115*timerScale)));
      }else if(phase==='waiting'&&cardOpenings.includes(room.gameId)){
        engine(room).startPresentation?.(room.game,timerScale);
        const game=room.game;
        const duration=room.gameId==='durak'?Math.max(1,game.openingDealEndsAt-Date.now()+Math.round(250*timerScale)):room.gameId==='love-letter'?Math.max(1,Math.round(engine(room).turnClock(game,context(room)).duration*timerScale)):room.gameId==='shithead'?Math.max(1,Math.round(((game.openingCards.length-1)*65+620*CARD_MOTION_SCALE+(game.unused.length?620*CARD_MOTION_SCALE:0))*timerScale)):Math.max(1,Math.round(1600*timerScale));
        scheduleOpening(room,'dealing',duration);
      }else{
        if(room.gameId==='love-letter'&&room.game.presentation==='deal')engine(room).expireTurn(room.game,context(room));
        room.opening=null;
        if(phase==='waiting')engine(room).startPresentation?.(room.game,timerScale);
      }
      broadcast(room);
    },remaining);
    room.openingTimer.unref();
  }
  function startOpening(room){
    clearTimeout(room.turnTimer);clearTimeout(room.botTimer);clearTimeout(room.openingTimer);clearTimeout(room.pendingTakeTimer);clearTimeout(room.cardFlightTimer);room.botFlightEndsAt=0;room.pendingTake=null;room.turnEndsAt=null;room.opening=null;room.resumeClock=null;
    if(room.gameId==='drawing')engine(room).startPresentation(room.game);
    scheduleOpening(room,'waiting');
  }
  function emitPlayerChoice(room){for(const socket of io.sockets.sockets.values())if(socket.data.code===room.code)socket.emit('player-choice',room.playerChoice||null);}
  function clearPlayerChoice(room){clearTimeout(room.choiceTimer);room.playerChoice=null;room.choiceHold=false;emitPlayerChoice(room);}
  const members = room => [...room.players, ...room.spectators];
  function chooseHost(room) {
    if (members(room).some(p => p.id === room.hostId && !p.bot && p.socketId)) return;
    const connected=members(room).filter(p=>!p.bot&&p.socketId),eligible=connected.length?connected:members(room).filter(p=>!p.bot);
    room.hostId=eligible.length?eligible[Math.floor(Math.random()*eligible.length)].id:null;
  }
  function leave(socket, explicit = false) {
    const room = rooms.get(socket.data.code);
    const member = room && members(room).find(p => p.id === (socket.data.ownerId || socket.data.playerId) && p.socketId === socket.id);
    if (member) {
      if(room.playerChoice?.actorId===member.id){clearPlayerChoice(room);}
      if(room.pandemicCard?.playerId===member.id)room.pandemicCard=null;
      member.socketId = null;
      if (explicit) {
        room.spectators = room.spectators.filter(p => p.id !== member.id);
        if (room.status === 'lobby') room.players = room.players.filter(p => p.id !== member.id);
        else if (room.players.includes(member)&&room.gameId!=='siegefall') { member.bot = true; member.token = null; member.avatar = 'robot'; member.avatarImage = null; member.name += ' (bot)'; }
        chooseHost(room);
      } else if (member.id === room.hostId) {
        const timer = setTimeout(() => { chooseHost(room); broadcast(room); }, 15000); timer.unref();
      }
    }
    socket.data.code = null; socket.data.playerId = null; socket.data.ownerId = null;
    if (room) broadcast(room);else publishPresence();
  }
  function bind(socket, room, player, spectator = false) {
    if (socket.data.code && !(socket.data.code === room.code && (socket.data.playerId || socket.data.ownerId) === player.id)) leave(socket, true);
    if (player.socketId && player.socketId !== socket.id) {
      const previous = io.sockets.sockets.get(player.socketId);
      if (previous) { previous.data = {}; previous.presenceProfile=null;previous.emit('session-replaced'); }
    }
    socket.data.code = room.code;
    socket.data.playerId = spectator ? null : player.id;
    socket.data.ownerId = spectator ? player.id : null;
    player.socketId = socket.id;
    socket.presenceProfile={name:player.name,avatar:player.avatar,avatarImage:player.avatarImage||null};
  }
  const token = () => randomBytes(24).toString('hex');
  const name = raw => {
    if (typeof raw !== 'string' || !raw.trim()) throw new Error('Enter your name first.');
    return raw.trim().replace(/[\x00-\x1f]/g, '').slice(0, 20) || 'Player';
  };
  const avatars = ['fox', 'cat', 'alien', 'bear', 'dog', 'panda', 'frog', 'owl', 'lion', 'unicorn'];
  const nameKey = value => value.normalize('NFKC').toLowerCase();
  function availableName(room, raw, exceptId) {
    const clean = name(raw);
    if (room.players.some(p => p.id !== exceptId && nameKey(p.name) === nameKey(clean))) {
      throw new Error('Someone in the game is already using this name.');
    }
    return clean;
  }
  function avatarProfile(avatar, image) {
    if (avatar !== 'custom') return { avatar: avatars.includes(avatar) ? avatar : 'fox', avatarImage: null };
    if (typeof image !== 'string' || image.length > 40000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) throw new Error('Choose a smaller, valid photo.');
    const bytes = Buffer.from(image.slice(image.indexOf(',') + 1), 'base64');
    if (bytes.length < 16 || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) throw new Error('Choose a valid photo.');
    return { avatar: 'custom', avatarImage: image };
  }
  const newSeat = (raw, bot = false, avatar = 'fox', image = null) => ({ id: randomBytes(8).toString('hex'), name: name(raw), ...(bot ? { avatar: 'robot', avatarImage: null } : avatarProfile(avatar, image)), token: bot ? null : token(), bot, ready: bot, socketId: null });
  function roomCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    let code;
    do { code = Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join(''); } while (rooms.has(code));
    return code;
  }
  io.on('connection', socket => {
    socket.presenceId=randomBytes(12).toString('hex');
    socket.emit('rooms', publicRooms());
    let voiceWindow = 0, voiceMessages = 0;
    socket.on('voice-signal', data => {
      const now = Date.now();
      if (now - voiceWindow > 10000) { voiceWindow = now; voiceMessages = 0; }
      if (++voiceMessages > 500 || !data || typeof data.to !== 'string' || data.to === socket.id) return;
      const room = rooms.get(socket.data.code);
      if (!room || data.roomCode !== room.code) return;
      const target = io.sockets.sockets.get(data.to);
      const seats = members(room);
      if (!target || target.data.code !== room.code ||
          !seats.some(p => p.socketId === socket.id) || !seats.some(p => p.socketId === target.id)) return;

      const { description, candidate } = data;
      if (description && ['offer', 'answer'].includes(description.type) &&
          typeof description.sdp === 'string' && description.sdp.length <= 16000) {
        target.emit('voice-signal', { from: socket.id, roomCode: room.code,
          description: { type: description.type, sdp: description.sdp } });
      } else if (candidate && typeof candidate.candidate === 'string' && candidate.candidate.length <= 2048) {
        target.emit('voice-signal', { from: socket.id, roomCode: room.code, candidate: {
          candidate: candidate.candidate,
          sdpMid: typeof candidate.sdpMid === 'string' ? candidate.sdpMid.slice(0, 32) : null,
          sdpMLineIndex: Number.isInteger(candidate.sdpMLineIndex) ? candidate.sdpMLineIndex : null,
        } });
      }
    });
    let budget = 0;
    let since = Date.now();
    function on(event, handler) {
      socket.on(event, (data, ack) => {
        if (typeof ack !== 'function') return;
        try {
          if (Date.now() - since > 10000) { since = Date.now(); budget = 0; }
          if (++budget > 100) throw new Error('Slow down a little, then try again.');
          ack({ ok: true, ...handler(data || {}) });
        } catch (error) { ack({ ok: false, error: error.message }); }
      });
    }
    function current(host = false) {
      const room = rooms.get(socket.data.code);
      const player = room && members(room).find(p => p.id === (socket.data.ownerId || socket.data.playerId) && p.socketId === socket.id);
      if (!room || !player) throw new Error('Join a room to play.');
      if (host && player.id !== room.hostId) throw new Error('Only the host can do that.');
      return { room, player };
    }
    function siegeMember(){
      const member=socket.handshake.auth.wildkeepMember;
      if(typeof member!=='string'||!/^[a-f0-9]{64}$/.test(member))throw new Error('Reload Mikebox to connect your world profile.');
      return member;
    }
    on('siege-create-world',data=>{
      const id=siegeWorlds.create(data.name,siegeMember(),name(data.player));
      return {id};
    });
    on('siege-worlds',()=>({worlds:siegeWorlds.list(siegeMember())}));
    on('siege-delete-world',data=>{
      if([...rooms.values()].some(room=>room.gameId==='siegefall'&&room.status==='lobby'&&
        room.options.worldId===data.id&&room.players.some(player=>player.socketId))){
        throw new Error('Choose a different world or close its lobby before deleting it.');
      }
      siegeWorlds.remove(data.id,siegeMember());
      return {};
    });
    on('siege-select-world',data=>{
      const {room}=current(true);
      if(room.gameId!=='siegefall'||room.status!=='lobby')throw new Error('Choose a world in the Siegefall lobby.');
      siegeWorlds.enroll(data.id,room.players,{hostMember:siegeMember()});
      room.options.worldId=data.id;
      room.players.forEach(player=>{player.ready=player.bot;});
      broadcast(room);
      return {};
    });
    on('siege-lane',data=>{
      const {room,player}=current();
      const {lane,branch}=data;
      if(room.gameId!=='siegefall'||room.status!=='lobby'||!Number.isInteger(lane)||lane<0||lane>=4){
        throw new Error('Choose a lane in the Siegefall lobby.');
      }
      if(branch!==undefined&&branch!==0&&branch!==1)throw new Error('Choose branch A or B.');
      if(branch===undefined&&player.slot%4===lane)return {};
      const occupied=position=>room.players.some(other=>other.id!==player.id&&other.slot===position);
      const slot=branch===undefined?[lane,lane+4].find(position=>!occupied(position)):lane+branch*4;
      if(slot===undefined)throw new Error('That lane already has two players.');
      if(occupied(slot))throw new Error('That branch already has a player.');
      if(player.slot===slot)return {};
      placePlayer(room,player,slot);
      player.ready=false;
      broadcast(room);
      return {};
    });
    function drawingParticipant(room,player) {
      if(room.gameId==='drawing'&&room.status==='playing'&&!room.players.includes(player))throw new Error('Spectators can only watch the game.');
    }
    on('presence-profile',data=>{
      const clean=name(data.name),picture=avatarProfile(data.avatar,data.avatarImage);
      const room=rooms.get(socket.data.code),member=room&&members(room).find(p=>p.socketId===socket.id);
      socket.presenceProfile=member?{name:member.name,avatar:member.avatar,avatarImage:member.avatarImage||null}:{name:clean,...picture};
      publishPresence();return {};
    });
    on('follow-player',data=>{
      if(socket.data.code)throw new Error('Leave your current room to join from the dashboard.');
      const target=[...io.sockets.sockets.values()].find(other=>other.connected&&other!==socket&&other.presenceId===data.id&&other.presenceProfile);
      const room=target&&rooms.get(target.data.code);
      if(!room)throw new Error('This player is not in a room.');
      return {code:room.code,spectator:room.status==='playing'||room.players.length>=capacity(room)};
    });
    on('invite-player',data=>{
      const {room,player}=current();
      const target=[...io.sockets.sockets.values()].find(other=>other.connected&&other!==socket&&other.presenceId===data.id&&other.presenceProfile);
      if(!target)throw new Error('This player is no longer online.');
      if(target.data.code===room.code)throw new Error('This player is already in your room.');
      target.emit('room-invitation',{code:room.code,gameId:room.gameId,name:player.name,avatar:player.avatar,avatarImage:player.avatarImage||null});
      return {};
    });
    on('update-profile', data => {
      const { room, player } = current();
      const updatedName = room.players.some(p => p.id === player.id) ? availableName(room, data.name, player.id) : name(data.name);
      if (!avatars.includes(data.avatar) && data.avatar !== 'custom') throw new Error('Choose one of the available avatars.');
      const updatedAvatar = avatarProfile(data.avatar, data.avatarImage);
      player.name = updatedName;
      Object.assign(player, updatedAvatar);
      socket.presenceProfile={name:player.name,avatar:player.avatar,avatarImage:player.avatarImage||null};
      const gamePlayer = room.game?.players.find(p => p.id === player.id);
      if (gamePlayer) gamePlayer.name = updatedName;
      broadcast(room);
      return {};
    });
    on('set-options', data => {
      const { room } = current(true);
      if (room.status !== 'lobby') throw new Error('Change options in the lobby.');
      if(room.gameId==='siegefall')throw new Error('Use the world selector in the lobby.');
      const options=engine(room).validateOptions(room.gameId==='rewind'?{...room.options,...data}:data);
      if(room.gameId==='shithead'&&options.decks!==room.options.decks)options.startingHand=null;
      room.options = options;
      room.players.forEach(p => { p.ready = p.bot; });
      broadcast(room); return {};
    });
    on('set-visibility', data => {
      const { room } = current(true);
      if (room.status !== 'lobby') throw new Error('Change visibility in the lobby.');
      if (typeof data.isPublic !== 'boolean') throw new Error('Choose public or private.');
      room.isPublic = data.isPublic;
      broadcast(room); return {};
    });
    on('reaction', data => {
      const { room, player } = current();
      drawingParticipant(room,player);
      if (room.status !== 'playing' || !room.game || typeof data.emoji !== 'string' || !Object.hasOwn(reactions, data.emoji)) throw new Error('Choose an available reaction.');
      if (Date.now() - (socket.data.lastReaction || 0) < 900) throw new Error('Wait a moment before another reaction.');
      socket.data.lastReaction = Date.now();
      for (const other of io.sockets.sockets.values()) {
        if (other.data.code === room.code) other.emit('reaction', { playerId: player.id, emoji: data.emoji, spectator: room.spectators.includes(player) });
      }
      return {};
    });
    on('player-choice-open', data => {
      const {room,player}=current();
      if(room.status!=='playing'||!room.game||room.paused||room.opening||room.choiceHold||cardFlightActive(room))throw new Error('Player selection is unavailable.');
      const legal=engine(room).legalActions(room.game,player.id),valid=new Set(legal.flatMap(a=>[a.targetId,a.playerId,a.pawnId]).filter(Boolean));
      const ids=[...new Set(Array.isArray(data.ids)?data.ids:[])];
      if(!ids.length||ids.some(id=>!valid.has(id)||!room.players.some(p=>p.id===id)))throw new Error('Those players are no longer available.');
      if(room.playerChoice?.actorId===player.id&&room.playerChoice.activity===room.game.activity&&JSON.stringify(room.playerChoice.ids)===JSON.stringify(ids))return {};
      room.playerChoice={actorId:player.id,ids,activity:room.game.activity,selectedId:null};emitPlayerChoice(room);return {};
    });
    on('player-choice-select', data => {
      const {room,player}=current(),choice=room.playerChoice;
      if(!choice||room.paused||room.opening||(room.turnEndsAt&&Date.now()>=room.turnEndsAt)||choice.actorId!==player.id||choice.selectedId||choice.activity!==room.game?.activity||!choice.ids.includes(data.id))throw new Error('That player is no longer available.');
      const legal=engine(room).legalActions(room.game,player.id);
      if(!legal.some(a=>[a.targetId,a.playerId,a.pawnId].includes(data.id)))throw new Error('That player is no longer available.');
      choice.selectedId=data.id;choice.selectedAt=Date.now();room.choiceHold=true;
      if(room.turnEndsAt){room.resumeClock={duration:room.turnDuration,remaining:Math.max(1,room.turnEndsAt-Date.now()),alarmPlayed:false};clearTimeout(room.turnTimer);room.turnEndsAt=null;}
      clearTimeout(room.botTimer);emitPlayerChoice(room);broadcast(room);
      room.choiceTimer=setTimeout(()=>{if(room.playerChoice!==choice)return;room.playerChoice=null;emitPlayerChoice(room);room.choiceTimer=setTimeout(()=>{room.choiceHold=false;broadcast(room);},400);room.choiceTimer.unref();},1250);room.choiceTimer.unref();
      return {};
    });
    on('player-choice-cancel', () => {const {room,player}=current();if(room.playerChoice?.actorId===player.id&&!room.choiceHold){clearPlayerChoice(room);broadcast(room);}return {};});
    on('create-room', data => {
      if (rooms.size >= 300) throw new Error('The server is full. Try again later.');
      const player = newSeat(data.name, false, data.avatar, data.avatarImage);
      const definition=getGame(data.game || 'durak');
      if(definition.id==='siegefall'){
        if(data.spectator)throw new Error('Siegefall rooms are for players.');
        player.member=siegeMember();
      }
      if (!data.spectator) player.slot = 0;
      const room = { gameId:definition.id, code: roomCode(), hostId: player.id, players: data.spectator ? [] : [player], spectators: data.spectator ? [player] : [], options: { ...definition.defaults }, status: 'lobby', game: null, touched: Date.now() };
      rooms.set(room.code, room); bind(socket, room, player, !!data.spectator); broadcast(room);
      return { code: room.code, token: player.token, spectator: !!data.spectator, state: socketState(room, socket) };
    });
    on('join-room', data => {
      if (typeof data.code !== 'string') throw new Error('Enter the four-letter room code.');
      const room = rooms.get(data.code.trim().toUpperCase());
      if (!room) throw new Error('Room not found. Double-check the code.');
      let player = typeof data.token === 'string' && members(room).find(p => p.token === data.token && !p.bot);
      if(room.gameId==='siegefall'){
        const member=siegeMember();
        player=room.players.find(p=>p.member===member);
        if(room.status==='playing'){
          if(!siegeWorlds.isPlaying(room.options.worldId,room.code))throw new Error('Host a new lobby to resume that world.');
          if(!siegeWorlds.list(member).some(world=>world.id===room.options.worldId)){
            throw new Error('This game has started. Join its next lobby.');
          }
          return {worldId:room.options.worldId};
        }
        if(!player){
          player=newSeat(availableName(room,data.name),false,data.avatar,data.avatarImage);
          player.member=member;
          const slot=openSlot(room);
          if(room.options.worldId)siegeWorlds.enroll(room.options.worldId,[{...player,slot}]);
          placePlayer(room,player,slot);
        }
        bind(socket,room,player);
        chooseHost(room);
        broadcast(room);
        return {code:room.code,token:player.token,spectator:false};
      }
      let spectator = player ? room.spectators.includes(player) : !!data.spectator || room.status === 'playing';
      if (!player) {
        if (!spectator && room.status !== 'lobby') throw new Error('This game has started. Join the next round from its lobby.');
        if (!spectator && room.players.length >= capacity(room)) throw new Error(`This room is full (${capacity(room)} players).`);
        player = newSeat(spectator ? data.name || 'Spectator' : availableName(room, data.name), false, data.avatar, data.avatarImage);
        if (spectator) room.spectators.push(player);
        else placePlayer(room, player, openSlot(room));
      }
      bind(socket, room, player, spectator); chooseHost(room); broadcast(room);
      return { code: room.code, token: player.token, spectator };
    });
    on('set-ready', data => {
      const { room, player } = current();
      if (room.status !== 'lobby' || !room.players.includes(player)) throw new Error('Only players in the lobby can get ready.');
      player.ready = !!data.ready; broadcast(room); return {};
    });
    function changeLobbySeat(room, player, spectator, requestedSlot) {
      if (room.status !== 'lobby') throw new Error('Change seats in the lobby.');
      if(room.gameId==='siegefall')throw new Error('Choose a lane on the Siegefall map.');
      const wasSpectating = room.spectators.includes(player);
      if (spectator) {
        if (!wasSpectating) {
          room.players = room.players.filter(p => p.id !== player.id);
          room.spectators.push(player);
          delete player.slot;
        }
      } else if (wasSpectating || requestedSlot !== undefined) {
        if (wasSpectating) {
          if (room.players.length >= capacity(room)) throw new Error(`This room is full (${capacity(room)} players).`);
          availableName(room, player.name, player.id);
        }
        const slot = openSlot(room, requestedSlot);
        room.spectators = room.spectators.filter(p => p.id !== player.id);
        placePlayer(room, player, slot);
      }
      if (spectator !== wasSpectating) {
        player.ready = false;
        socket.data.playerId = spectator ? null : player.id; socket.data.ownerId = spectator ? player.id : null;
      }
      broadcast(room); return { spectator };
    }
    on('set-spectating', data => {
      const { room, player } = current();
      return changeLobbySeat(room, player, !!data.spectator);
    });
    on('move-slot', data => {
      const { room, player } = current();
      if (!Number.isInteger(data.slot)) throw new Error('Choose an empty player slot.');
      return changeLobbySeat(room, player, false, data.slot);
    });
    on('watch-room', data => {
      const room = rooms.get(String(data.code || '').trim().toUpperCase());
      if (!room) throw new Error('Room not found.');
      if(room.gameId==='siegefall')throw new Error('Join Siegefall from its room browser.');
      if (socket.data.code) leave(socket, true);
      const player = newSeat(data.name || 'Spectator', false, data.avatar, data.avatarImage);
      room.spectators.push(player);
      bind(socket, room, player, true);
      broadcast(room);
      return { code: room.code, token: player.token, spectator: true };
    });
    on('add-bot', data => {
      const { room } = current(true);
      if (room.status !== 'lobby') throw new Error('Add bots in the lobby.');
      if (room.players.length >= capacity(room)) throw new Error(`Your room already has ${capacity(room)} players.`);
      const slot = openSlot(room, data.slot);
      if(room.gameId==='siegefall'){
        const used=new Set(room.players.filter(p=>p.bot).map(p=>p.style));
        const available=siegeStyles.map((_,index)=>index).filter(index=>!used.has(index));
        if(!available.length)throw new Error('All seven strategies are seated.');
        const style=available[randomInt(available.length)];
        placePlayer(room,{...newSeat(siegeStyles[style].name,true),style},slot);
        broadcast(room);
        return {};
      }
      const names = ['Chip', 'Pixel', 'Ziggy', 'Nova', 'Biscuit', 'Orbit', 'Mochi'];
      let botName = names.find(n => !room.players.some(p => nameKey(p.name) === nameKey(n)));
      let suffix = 1;
      while (!botName) {
        const candidate = `Bot ${suffix++}`;
        if (!room.players.some(p => nameKey(p.name) === nameKey(candidate))) botName = candidate;
      }
      placePlayer(room, newSeat(botName, true), slot);
      broadcast(room);
      return {};
    });
    on('remove-player', data => {
      const { room } = current(true);
      const player = room.players.find(p => p.id === data.id);
      if (!player || player.id === room.hostId) throw new Error('Choose another player.');
      if (room.status !== 'lobby') throw new Error('Players can only be removed in the lobby.');
      if (player.socketId) {
        const other = io.sockets.sockets.get(player.socketId);
        if (other) { other.data = {}; other.emit('removed'); }
      }
      room.players = room.players.filter(p => p.id !== player.id);
      broadcast(room);
      return {};
    });
    on('replace-bot', data => {
      const { room, player:hostPlayer } = current(true);
      drawingParticipant(room,hostPlayer);
      const player = room.players.find(p => p.id === data.id);
      if (!player || player.bot || player.socketId || room.status !== 'playing') throw new Error('Only an offline player in a game can be replaced.');
      player.bot = true;
      player.avatar = 'robot';
      player.avatarImage = null;
      player.token = null;
      player.name += ' (bot)';
      broadcast(room);
      return {};
    });
    on('start-game', () => {
      const { room } = current(true);
      if (room.status !== 'lobby') throw new Error('The game is already running.');
      if (room.players.some(p => !p.ready)) throw new Error('All players must be ready before starting.');
      if (room.players.some(p => !p.bot && !p.socketId)) throw new Error('Wait for offline players, or remove them first.');
      if(room.gameId==='siegefall'){
        siegeWorlds.enroll(room.options.worldId,room.players,{hostMember:siegeMember(),roomCode:room.code});
        room.status='playing';
        broadcast(room);
        return {};
      }
      room.game = dealRoomGame(room);
      room.status = 'playing';
      startOpening(room);
      broadcast(room);
      return {};
    });
    on('pandemic-stage-card', data => {
      const {room,player}=current();
      const game=room.game;
      if(room.gameId!=='pandemic'||!game||game.id!==data.gameId||game.activity!==data.activity||room.paused||room.opening)return {};
      if(!data.cardId){
        if(room.pandemicCard?.playerId===player.id){room.pandemicCard=null;broadcast(room);}
        return {};
      }
      const owner=game.players.find(seat=>seat.id===player.id);
      if(!owner||(!owner.hand.includes(data.cardId)&&owner.storedEvent!==data.cardId))return {};
      if(!engine(room).legalActions(game,player.id).some(move=>move.cardId===data.cardId||move.cardIds?.includes(data.cardId)))return {};
      room.pandemicCard={game,activity:game.activity,id:randomUUID(),playerId:player.id,card:engine(room).cardInfo(data.cardId)};
      broadcast(room);
      return {};
    });
    on('pandemic-setup-speed', data => {
      const {room}=current();
      if(room.game?.id===data.gameId&&!room.paused&&engine(room).cyclePresentationSpeed?.(room.game))broadcast(room);
      return {};
    });
    on('pandemic-setup-pause', data => {
      const {room}=current();
      if(room.game?.id===data.gameId&&!room.paused&&engine(room).togglePresentationPause?.(room.game))broadcast(room);
      return {};
    });
    on('game-draft', data => {
      const {room,player}=current();
      if(room.paused||room.choiceHold)throw new Error('The game is paused.');
      if(room.opening)throw new Error('Wait for the game setup to finish.');
      if(!room.game||!engine(room).saveDraft)throw new Error('No drawing page open.');
      if(room.turnEndsAt&&Date.now()>=room.turnEndsAt)throw new Error('Time ran out.');
      if(engine(room).saveDraft(room.game,player.id,data,{allowTextRevision:true}))broadcast(room);
      return {};
    });
    on('select-cards', data => {
      const {room,player}=current();
      if(!room.game||room.status!=='playing'||room.opening||room.paused||room.choiceHold||room.pendingTake||cardFlightActive(room)||room.turnEndsAt&&Date.now()>=room.turnEndsAt)throw new Error('Card selection is unavailable.');
      if(!['durak','shithead','love-letter'].includes(room.gameId)||data.gameId!==room.game.id||data.activity!==room.game.activity)throw new Error('The turn has changed.');
      const ids=data.cardIds;
      if(!Array.isArray(ids)||ids.length>54||ids.some(id=>typeof id!=='string')||new Set(ids).size!==ids.length)throw new Error('Choose valid cards.');
      const legal=engine(room).legalActions(room.game,player.id,context(room));
      if(ids.some(id=>!legal.some(move=>move.cardId===id||move.type==='play'&&move.cardIds?.includes(id))))throw new Error('Choose playable cards.');
      room.cardSelections??=new Map();
      if(ids.length)room.cardSelections.set(player.id,{game:room.game,activity:room.game.activity,ids:[...ids]});else room.cardSelections.delete(player.id);
      return {};
    });
    on('move', data => {
      const { room, player } = current();
      if(room.paused||room.choiceHold)throw new Error('The game is paused.');
      if (!room.game || room.status !== 'playing') throw new Error('Start the game first.');
      if(room.opening)throw new Error(cardOpenings.includes(room.gameId)?'Wait for the cards to be dealt.':'Wait for the game setup to finish.');
      if(room.pendingTake)throw new Error('Wait for the cards to be picked up.');
      if(cardFlightActive(room))throw new Error('Wait for the card to land.');
      drawingParticipant(room,player);
      if(room.turnEndsAt&&Date.now()>=room.turnEndsAt)throw new Error('Time ran out.');
      const gameEngine=engine(room);
      if(data.type==='take'&&['durak','shithead'].includes(room.gameId)){
        if(!gameEngine.legalActions(room.game,player.id,context(room)).some(move=>move.type==='take'))throw new Error('That move is not legal.');
        room.cardSelections?.delete(player.id);clearBotSequence(room);scheduleTake(room,player.id);broadcast(room);return {};
      }
      const pileCount=room.game.pile?.length||0;
      (gameEngine.submitMove||gameEngine.act)(room.game, player.id, data,context(room));
      waitForShitheadCardFlight(room,{...data,count:pileCount});
      room.cardSelections?.delete(player.id);
      if(!room.botPlan?.writing||room.game.phase!=='writing')clearBotSequence(room);
      broadcast(room);
      return {};
    });
    on('restart-game', () => {
      const { room } = current(true);
      if(room.paused)throw new Error('The game is paused.');
      if(cardFlightActive(room))throw new Error('Wait for the cards to finish moving.');
      if (room.status!=='playing'||!room.game) throw new Error('No game to restart.');
      if (room.players.some(p => !p.bot && !p.socketId)) throw new Error('Wait for offline players, or return to the lobby.');
      clearPlayerChoice(room);clearBotSequence(room);
      room.game = dealRoomGame(room);
      startOpening(room);
      broadcast(room); return {};
    });
    on('pause-game', () => {
      const {room}=current(true);if(room.status!=='playing'||!room.game||room.paused||room.choiceHold)throw new Error('The game cannot be paused.');
      room.paused=true;room.pausedAt=Date.now();
      if(room.pendingTake){room.pendingTake.remaining=Math.max(1,room.pendingTake.endsAt-room.pausedAt);clearTimeout(room.pendingTakeTimer);}
      if(room.opening){room.openingRemaining=Math.max(0,room.opening.endsAt-room.pausedAt);clearTimeout(room.openingTimer);}
      if(room.turnEndsAt){const alarmPlayed=room.alarmEndsAt>room.pausedAt&&room.turnEndsAt<=room.pausedAt;room.resumeClock={duration:room.turnDuration,remaining:Math.max(0,(alarmPlayed?room.alarmEndsAt:room.turnEndsAt)-room.pausedAt),alarmPlayed};}
      clearTimeout(room.turnTimer);clearTimeout(room.botTimer);room.turnEndsAt=null;broadcast(room);return {};
    });
    on('resume-game', () => {
      const {room}=current(true);if(!room.paused)throw new Error('The game is not paused.');
      const elapsed=Date.now()-room.pausedAt,g=room.game;
      if(room.botPlan?.dueAt != null)room.botPlan.dueAt+=elapsed;
      for(const key of ['openingDealEndsAt','cardArrivalEndsAt'])if(g[key])g[key]+=elapsed;
      if(g.presentation?.endsAt){g.presentation.endsAt+=elapsed;g.presentation.started+=elapsed;}
      if(room.opening){const startedAt=room.opening.startedAt+elapsed;scheduleOpening(room,room.opening.phase,room.openingRemaining);room.opening.startedAt=startedAt;}
      room.paused=false;room.alarmEndsAt=null;if(room.pendingTake)scheduleTake(room,room.pendingTake.id,room.pendingTake.remaining);broadcast(room);return {};
    });
    on('back-to-lobby', () => {
      const { room, player } = current(true);
      if(!room.paused&&!room.game?.finished)drawingParticipant(room,player);
      engine(room).releaseGame?.(room.game);
      room.game = null;
      clearTimeout(room.pendingTakeTimer);room.pendingTake=null;
      clearPlayerChoice(room);
      clearTimeout(room.openingTimer);room.opening=null;
      room.paused=false;room.resumeClock=null;room.alarmEndsAt=null;
      room.players.forEach(p => { p.ready = p.bot; });
      room.status = 'lobby';
      broadcast(room);
      return {};
    });
    on('leave-room', () => { leave(socket, true); return {}; });
    socket.on('disconnect', () => leave(socket));
  });
  const cleanup = setInterval(() => {
    for (const [code, room] of rooms) {
      if (![...io.sockets.sockets.values()].some(s => s.data.code === code) && Date.now() - room.touched > 2 * 60 * 60 * 1000) {
        clearTimeout(room.botTimer);clearTimeout(room.turnTimer);clearTimeout(room.openingTimer);clearTimeout(room.choiceTimer);clearTimeout(room.pendingTakeTimer);clearTimeout(room.cardFlightTimer);
        engine(room).releaseGame?.(room.game);
        rooms.delete(code);
      }
    }
  }, 60000);
  cleanup.unref();
  return { app, http, io, rooms, close: async () => {
    clearInterval(cleanup);
    for (const room of rooms.values()) {clearTimeout(room.botTimer);clearTimeout(room.turnTimer);clearTimeout(room.openingTimer);clearTimeout(room.choiceTimer);clearTimeout(room.pendingTakeTimer);clearTimeout(room.cardFlightTimer);}
    await new Promise(resolve => io.close(resolve));
  } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const party = createPartyServer({hitsterHistoryFile:process.env.HITSTER_HISTORY_FILE || 'hitster-data/song-rotation.json'});
  const port = Number(process.env.PORT) || 3000;
  party.http.listen(port, '0.0.0.0', () => {
    console.log(`\nMikebox Party is ready!\n  Computer: http://localhost:${port}`);
    for (const net of Object.values(networkInterfaces()).flat()) {
      if (net && net.family === 'IPv4' && !net.internal) console.log(`  Phone / TV: http://${net.address}:${port}`);
    }
    console.log('\nConnect phones to the same Wi-Fi as this computer.\n');
  });
  party.http.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${port} is busy. Stop the other server or set PORT to another port.` : error.message);
    process.exit(1);
  });
}
