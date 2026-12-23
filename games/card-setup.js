const INTERVAL = 520;
const PREPARE = 1200;
const PAUSE = 1050;

export function beginCardSetup(gameId, game, scale = 1) {
  const events = [];
  const add = (zone, player, card, index) => events.push({zone, playerId:player?.id, cardId:card?.id, index});
  if (gameId === 'durak') {
    for (let i = 0; i < game.options.startingHand; i++)
      for (const player of game.players) add('hand', player, player.hand[i], i);
    events.push({zone:'trump'});
  } else if (gameId === 'card-table') {
    for (let i = 0; i < game.players[0].hand.length; i++)
      for (const player of game.players) add('hand', player, player.hand[i], i);
  } else if (gameId === 'shithead') {
    for (const [zone, count] of [['faceDown', 3], ['faceUp', 3], ['hand', game.handSize]])
      for (let i = 0; i < count; i++)
        for (const player of game.players) add(zone, player, player[zone][i], i);
  } else if (gameId === 'love-letter') {
    events.push({zone:'reserve'});
    game.setAside.forEach((card, i) => add('setAside', null, card, i));
    for (const player of game.players) add('hand', player, player.hand[0], 0);
    const starter = game.players[game.actor];
    add('hand', starter, starter.hand[1], 1);
    events.at(-1).stage='openingDraw';
  } else return null;
  const started=Date.now();
  return {gameId:game.id,round:game.round,events,started,scale,count:0,
    currentAt:null,nextAt:started+Math.ceil(PREPARE*scale)};
}

export function advanceCardSetup(setup) {
  if(Date.now()<setup.nextAt)return false;
  if(setup.count===setup.events.length)return true;
  setup.count++;
  setup.currentAt=Date.now();
  const last=setup.count===setup.events.length;
  const next=setup.events[setup.count];
  const previous=setup.events[setup.count-1];
  const wait=last?INTERVAL+PAUSE:INTERVAL+((next.stage||next.zone)!==(previous.stage||previous.zone)?600:0);
  setup.nextAt=setup.currentAt+Math.ceil(wait*setup.scale);
  return false;
}

export function setupView(gameId, game, playerId, setup, view) {
  const count = setup.count, dealt = setup.events.slice(0, count);
  const has = (zone, playerId, index) => dealt.some(event => event.zone === zone && event.playerId === playerId && event.index === index);
  const current = count ? dealt[count - 1] : null;
  const showCurrent = setup.currentAt!==null&&Date.now()-setup.currentAt<360*setup.scale;
  view.setupDeal = {count, total:setup.events.length, interval:INTERVAL, scale:setup.scale, stage:current?.stage||current?.zone||'prepare',
    elapsed:Date.now()-setup.started, current:showCurrent&&current?{...current,
      cardId:current.zone==='faceUp'||current.zone==='setAside'||current.playerId===playerId&&current.zone==='hand'?current.cardId:undefined}:null};
  view.legal = [];
  if (gameId === 'durak') {
    view.hand = view.hand.filter(card => dealt.some(event => event.zone === 'hand' && event.playerId === playerId && event.cardId === card.id));
    view.players = view.players.map(player => ({...player,count:dealt.filter(event=>event.zone==='hand'&&event.playerId===player.id).length}));
    view.deckCount = game.deck.length + setup.events.filter(event=>event.zone==='hand').length - dealt.filter(event=>event.zone==='hand').length;
    if (!dealt.some(event=>event.zone==='trump')) {view.trumpCard=null;view.trump=null;}
    view.draw = {id:0,cards:[]};
  } else if (gameId === 'card-table') {
    view.hand=view.hand.filter(card=>dealt.some(event=>event.zone==='hand'&&event.playerId===playerId&&event.cardId===card.id));
    view.handCounts=Object.fromEntries(game.players.map(player=>[player.id,dealt.filter(event=>event.zone==='hand'&&event.playerId===player.id).length]));
    view.deckCount=game.deck.length+setup.events.length-count;
  } else if (gameId === 'shithead') {
    view.hand = view.hand.filter(card=>dealt.some(event=>event.zone==='hand'&&event.playerId===playerId&&event.cardId===card.id));
    view.players = view.players.map(player => ({...player,
      count:dealt.filter(event=>event.zone==='hand'&&event.playerId===player.id).length,
      faceDownCount:dealt.filter(event=>event.zone==='faceDown'&&event.playerId===player.id).length,
      faceUp:player.faceUp.filter((card,i)=>has('faceUp',player.id,i))}));
  } else {
    view.hand = view.hand.filter(card=>dealt.some(event=>event.zone==='hand'&&event.playerId===playerId&&event.cardId===card.id));
    view.players = view.players.map(player=>({...player,count:dealt.filter(event=>event.zone==='hand'&&event.playerId===player.id).length}));
    view.setAside = view.setAside.filter((card,i)=>has('setAside',undefined,i));
    view.reservedCount=dealt.some(event=>event.zone==='reserve')?1:0;
    view.deckCount=16-dealt.length;
    view.draw={id:0,cards:[]};
  }
  return view;
}
