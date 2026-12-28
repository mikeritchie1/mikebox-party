import { randomInt, randomUUID } from 'node:crypto';

export const SUITS = ['clubs', 'diamonds', 'hearts', 'spades'];
export const suitSymbol = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠', jokers: '🃏' };
export const rankLabel = rank => ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: 'JK', 16: 'JK' }[rank] || String(rank));
export const DEFAULT_OPTIONS = Object.freeze({ jokers: true, attackMode: 'neighbors', startingHand: 6, decks: 1, turnSeconds:30 });
export const deckSizeFor = (players, options = DEFAULT_OPTIONS) => ((players > 6 ? 52 : 36) + (options.jokers ? 2 : 0)) * (options.decks ?? 1);

export function makeDeck(full = false, jokers = false, decks = 1) {
  if(![1,2].includes(decks))throw new Error('Choose one or two decks.');
  const cards = SUITS.flatMap(suit => Array.from({ length: full ? 13 : 9 }, (_, i) => {
    const rank = i + (full ? 2 : 6);
    return { id: `${suit}-${rank}`, suit, rank };
  }));
  if (jokers) cards.push({ id: 'joker-black', suit: 'jokers', rank: 15 }, { id: 'joker-red', suit: 'jokers', rank: 16 });
  return Array.from({length:decks},(_,index)=>cards.map(c=>({...c,id:index?`${c.id}-deck-${index+1}`:c.id}))).flat();
}

export function beats(card, attack, trump) {
  if (card.suit === 'jokers' || attack.suit === 'jokers') return false;
  return (card.suit === attack.suit && card.rank > attack.rank)
    || (card.suit === trump && attack.suit !== trump);
}

export function createGame(seats, random = randomInt, settings = {}) {
  if (seats.length < 2 || seats.length > 8) throw new Error('Durak needs 2–8 players.');
  const options = { ...DEFAULT_OPTIONS, ...settings };
  if(![1,2].includes(options.decks))throw new Error('Choose one or two decks.');
  if (!Number.isInteger(options.startingHand) || options.startingHand < 1 || options.startingHand > 54*options.decks) throw new Error(`Starting hand must be between 1 and ${54*options.decks}.`);
  if (!['neighbors', 'everyone'].includes(options.attackMode) || typeof options.jokers !== 'boolean') throw new Error('Choose valid game options.');
  const full = seats.length > 6;
  const deck = makeDeck(full, options.jokers, options.decks);
  if (options.startingHand * seats.length > deck.length) throw new Error('Not enough cards. Reduce the starting hand.');
  for (let i = deck.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  // The exposed bottom card always determines an ordinary trump suit.
  if (deck.at(-1).suit === 'jokers') {
    const ordinary = deck.findIndex(c => c.suit !== 'jokers');
    [deck[ordinary], deck[deck.length - 1]] = [deck.at(-1), deck[ordinary]];
  }
  const players = seats.map(p => ({ id: p.id, name: p.name, hand: [], out: false }));
  let last;const initialDraws=[];
  for (let n = 0; n < options.startingHand; n++) for (const p of players) {p.hand.push(last = deck.shift());initialDraws.push({playerId:p.id,cardId:last.id});}
  const trumpCard = deck.at(-1) || last;
  let attacker = 0;
  let lowest = Infinity;
  players.forEach((p, index) => p.hand.forEach(c => {
    if (c.suit === trumpCard.suit && c.rank < lowest) { lowest = c.rank; attacker = index; }
  }));
  const openingDeal = { interval: Math.min(110, Math.floor(2200 / initialDraws.length)), flight: 620 };
  const game = {
    id:randomUUID(), activity:0, lastPlayAt:{}, winners:[], drawSequence:1, drawEvents:initialDraws, openingDeal,
    players, deck, trump: trumpCard.suit, trumpCard, options, deckSize: deckSizeFor(seats.length, options),
    discard: [], table: [], transfers: [], leadJokers: [], jokerLeader: null, round: 0, attacker, defender: 0, actor: attacker,
    phase: 'attack', taking: false, passed: [], log: [], finished: false, loser: null,
  };
  beginBout(game, attacker);
  return game;
}

export const CARD_MOTION_SCALE = 2.2;

export function startPresentation(game, timerScale = 1) {
  game.presentationScale = timerScale;
  const { interval, flight } = game.openingDeal;
  game.openingDealEndsAt = Date.now() + Math.round(((game.drawEvents.length - 1) * interval + flight * CARD_MOTION_SCALE) * timerScale);
}

export function presentationRemaining(game) {
  const endsAt = game.activity === 1 ? game.openingDealEndsAt
    : game.activity === game.cardArrivalActivity ? game.cardArrivalEndsAt : 0;
  return Math.max(0, (endsAt ?? 0) - Date.now());
}

function note(g, text) { g.log = [text, ...g.log].slice(0, 8); }
function nextActive(g, from) {
  for (let step = 1; step <= g.players.length; step++) {
    const index = (from + step) % g.players.length;
    if (!g.players[index].out) return index;
  }
  return -1;
}

function beginBout(g, attacker) {
  g.activity=(g.activity||0)+1;
  g.round++;
  g.attacker = attacker;
  g.defender = nextActive(g, attacker);
  g.actor = attacker;
  g.phase = 'attack';
  g.taking = false;
  g.passed = [];
  g.table = [];
  g.transfers = [];
  g.leadJokers = [];
  g.jokerLeader = null;
  g.refillAttacker = attacker;
  g.limit = Math.min(6, g.players[g.defender].hand.length);
  const afterDefender = nextActive(g, g.defender);
  g.attackers = Array.from({ length: g.players.length }, (_, n) => (attacker + n) % g.players.length)
    .filter(i => i !== g.defender && !g.players[i].out && (g.options.attackMode === 'everyone' || i === attacker || i === afterDefender));
  note(g, `${g.players[attacker].name} attacks ${g.players[g.defender].name}.`);
}

function finishBout(g) {
  const defender = g.defender;
  const cards = g.table.flatMap(pair => [pair.attack, pair.defense].filter(Boolean));
  const took = g.taking;
  g.discard.push(...g.transfers.map(t => t.card), ...g.leadJokers);
  g.transfers = []; g.leadJokers = [];
  if (took) {
    g.players[defender].hand.push(...cards);
    g.lastPickup = {id:(g.lastPickup?.id ?? 0)+1, playerId:g.players[defender].id, cards};
    note(g, `${g.players[defender].name} picks up ${cards.length} cards.`);
  } else {
    g.discard.push(...cards);
    note(g, `${g.players[defender].name} defends. ${cards.length} cards discarded.`);
  }
  // Refill clockwise from the original attacker, including the defender in place.
  const order = Array.from({ length: g.players.length }, (_, n) => ((g.refillAttacker ?? g.attacker) + n) % g.players.length);
  const draws=[];
  for (const index of order) {
    const p = g.players[index];
    while (p.hand.length < g.options.startingHand && g.deck.length) {const card=g.deck.shift();p.hand.push(card);draws.push({playerId:p.id,cardId:card.id});}
  }
  const pickupCount = took ? cards.length : 0;
  const drawDelay = pickupCount && draws.length ? 240 : 0;
  if(draws.length){
    g.drawSequence=(g.drawSequence||0)+1;g.drawEvents=draws;
    g.refillDeal = {interval:Math.min(95,Math.floor(1400/draws.length)),flight:610,delay:drawDelay};
  }
  if (g.presentationScale !== undefined && (pickupCount || draws.length)) {
    const pickupTime = pickupCount ? (pickupCount-1)*70+540*CARD_MOTION_SCALE : 0;
    const drawTime = draws.length ? drawDelay+(draws.length-1)*g.refillDeal.interval+g.refillDeal.flight*CARD_MOTION_SCALE : 0;
    g.cardArrivalEndsAt = Date.now()+Math.round(Math.max(pickupTime,drawTime)*g.presentationScale);
  }
  // Confirm after refills, in the order the final cards were played.
  if (!g.deck.length) {
    const cleared = g.players.filter(p => !p.out && !p.hand.length);
    cleared.sort((a,b) => g.lastPlayAt[a.id] - g.lastPlayAt[b.id]);
    for (const p of cleared) {
      p.out = true;
      g.winners.push(p.id);
    }
  }
  const remaining = g.players.filter(p => !p.out);
  g.table = [];
  if (remaining.length <= 1) {
    g.finished = true;
    g.phase = 'finished';
    g.actor = -1;
    g.loser = remaining[0]?.id || null;
    note(g, remaining.length ? `${remaining[0].name} is the Durak!` : 'A draw — everyone is out of cards!');
    return;
  }
  const attacker = g.jokerLeader !== null ? !g.players[g.jokerLeader].out ? g.jokerLeader : nextActive(g, g.jokerLeader)
    : !took && !g.players[defender].out ? defender : nextActive(g, defender);
  beginBout(g, attacker);
  if(pickupCount||draws.length)g.cardArrivalActivity=g.activity;
}

function resolveAfterPass(g) {
  if (g.presentationScale !== undefined) {
    g.resolvingPass = true;
    return;
  }
  finishBout(g);
}

function giveAttackPriority(g, passed = false) {
  const pending=g.table.some(pair=>!pair.defense);
  const next=g.attackers.find(i=>!g.players[i].out&&g.players[i].hand.length&&!g.passed.includes(i));
  if((g.taking||!pending)&&(next===undefined||g.table.length>=g.limit))return passed?resolveAfterPass(g):finishBout(g);
  if(pending&&!g.taking){g.actor=g.defender;g.phase='defend';}
  else{g.actor=next;g.phase='attack';}
}

function redirectAttack(g, defender) {
  g.defender=defender;g.actor=defender;g.phase='defend';g.passed=[];
  const covered=g.table.filter(pair=>pair.defense).length;
  g.limit=Math.min(6,covered+g.players[defender].hand.length);
  let prior=defender;
  do {prior=(prior-1+g.players.length)%g.players.length;}while(g.players[prior].out);
  g.attacker=prior;
  const after=nextActive(g,defender);
  g.attackers=Array.from({length:g.players.length},(_,n)=>(prior+n)%g.players.length)
    .filter(i=>i!==defender&&!g.players[i].out&&(g.options.attackMode==='everyone'||i===prior||i===after));
}

export function legalActions(g, playerId) {
  const index=g.players.findIndex(p=>p.id===playerId);
  if(g.finished||g.resolvingPass||index<0||g.players[index].out)return [];
  const hand=g.players[index].hand;
  if(g.phase==='joker-lead'||(!g.table.length&&g.phase==='attack')){
    if(index!==g.actor)return [];
    if(g.phase==='joker-lead'||(hand.length&&hand.every(c=>c.suit==='jokers'))){
      return [...hand.filter(c=>c.suit==='jokers').map(c=>({type:'lead-joker',cardId:c.id})),...(g.leadJokers.length?[{type:'pass'}]:[])];
    }
    return hand.filter(c=>c.suit!=='jokers').map(c=>({type:'attack',cardId:c.id}));
  }
  const pending=g.table.flatMap((pair,target)=>pair.defense?[]:[{...pair,target}]);
  if(index===g.defender){
    if(g.taking||!pending.length)return [];
    const next=nextActive(g,index),rank=g.table[0].attack.rank;
    const canRedirect=pending.length===g.table.length;
    const canPassOn=canRedirect&&g.table.every(pair=>pair.attack.rank===rank)
      &&next!==index&&g.table.length<6&&g.players[next].hand.length>=g.table.length+1;
    return [
      ...hand.flatMap(c=>pending.filter(pair=>beats(c,pair.attack,g.trump)).sort((a,b)=>Number(b.attack.suit===c.suit)-Number(a.attack.suit===c.suit)||b.attack.rank-a.attack.rank||a.target-b.target).map(pair=>({type:'defend',cardId:c.id,target:pair.target}))),
      ...(canPassOn?hand.filter(c=>c.suit!=='jokers'&&c.rank===rank).map(c=>({type:'pass-on',cardId:c.id,targetId:g.players[next].id})):[]),
      ...(canRedirect?hand.filter(c=>c.suit==='jokers').flatMap(c=>g.players.filter((p,i)=>i!==g.defender&&!p.out&&p.hand.length>=pending.length).map(p=>({type:'transfer',cardId:c.id,targetId:p.id}))):[]),
      {type:'take'},
    ];
  }
  if(!g.attackers.includes(index)||g.passed.includes(index)||!hand.length)return [];
  const ranks=new Set(g.table.flatMap(pair=>[pair.attack.rank,pair.defense?.rank].filter(Boolean)));
  const room=g.table.length<g.limit&&pending.length<g.players[g.defender].hand.length;
  return [
    ...(room?hand.filter(c=>c.suit!=='jokers'&&ranks.has(c.rank)).map(c=>({type:'attack',cardId:c.id})):[]),
    ...(!pending.length||g.taking?[{type:'pass'}]:[]),
  ];
}

export function act(g, playerId, action) {
  if (!action || typeof action !== 'object') throw new Error('Choose a card or an action.');
  const legal = legalActions(g, playerId).find(a => a.type === action.type && a.cardId === action.cardId && (a.type !== 'transfer' || a.targetId === action.targetId) && (a.type !== 'pass-on' || action.targetId === undefined || a.targetId === action.targetId) && (a.type !== 'defend' || action.target === undefined || a.target === action.target));
  if (!legal) throw new Error('That move is not available. Wait for your turn or choose a highlighted card.');
  const playerIndex=g.players.findIndex(p=>p.id===playerId);
  const player = g.players[playerIndex];
  if (legal.cardId) {
    g.lastPlayAt[playerId] = ++g.activity;
    g.lastCardPlay = {
      playerId, activity: g.activity,
      card: player.hand.find(card => card.id === legal.cardId),
      coveredId: legal.type === 'defend' ? g.table[legal.target].attack.id : null,
    };
  }
  if (legal.type === 'lead-joker') {
    const [joker] = player.hand.splice(player.hand.findIndex(c => c.id === legal.cardId), 1);
    g.leadJokers.push(joker); g.phase = 'joker-lead';
    note(g, `${player.name} lays down a joker.`);
  } else if (legal.type === 'pass-on') {
    const [card]=player.hand.splice(player.hand.findIndex(c=>c.id===legal.cardId),1);
    g.table.push({attack:card,defense:null});
    redirectAttack(g,nextActive(g,playerIndex));
    note(g,`${player.name} passes the attack on to ${g.players[g.defender].name}.`);
  } else if (legal.type === 'transfer') {
    const previous = playerIndex;
    const [joker] = player.hand.splice(player.hand.findIndex(c => c.id === legal.cardId), 1);
    if (g.jokerLeader === null) g.jokerLeader = previous;
    g.transfers.push({ card: joker, fromId: player.id, toId: legal.targetId });
    redirectAttack(g,g.players.findIndex(p=>p.id===legal.targetId));
    note(g, `${player.name} passes the attack to ${g.players[g.defender].name}.`);
  } else if (legal.type === 'take') {
    g.taking = true;
    g.activity=(g.activity||0)+1;
    g.passed = [];
    note(g, `${player.name} is taking. Attackers may throw in matching ranks.`);
    giveAttackPriority(g);
  } else if (legal.type === 'pass') {
    g.passed.push(playerIndex);
    if (g.phase === 'joker-lead') resolveAfterPass(g);
    else giveAttackPriority(g, true);
  } else {
    const index = player.hand.findIndex(c => c.id === legal.cardId);
    const [card] = player.hand.splice(index, 1);
    if (legal.type === 'attack') {
      g.table.push({ attack: card, defense: null });
      g.passed = [];
      note(g, `${player.name} plays ${rankLabel(card.rank)}${suitSymbol[card.suit]}.`);
      giveAttackPriority(g);
    } else {
      g.table[legal.target].defense = card;
      g.passed = [];
      note(g, `${player.name} covers with ${rankLabel(card.rank)}${suitSymbol[card.suit]}.`);
      if (g.table.some(pair => !pair.defense)) { g.actor = g.defender; g.phase = 'defend'; }
      else giveAttackPriority(g);
    }
  }
  return g;
}

export function submitMove(g,playerId,action){
  if(action?.type!=='attack-multiple')return act(g,playerId,action);
  const ids=action.cardIds;
  if(!Array.isArray(ids)||ids.length<2||new Set(ids).size!==ids.length)throw new Error('Choose matching attack cards.');
  const player=g.players.find(p=>p.id===playerId),cards=ids.map(id=>player?.hand.find(c=>c.id===id));
  if(cards.some(c=>!c)||cards.some(c=>c.rank!==cards[0].rank))throw new Error('Choose matching attack cards.');
  const next=structuredClone(g);
  for(const cardId of ids)act(next,playerId,{type:'attack',cardId});
  Object.assign(g,next);return g;
}

export function turnClock(g) {
  if(g.finished)return null;
  if(g.resolvingPass)return {duration:1000,playerIds:[],kind:'pass-pause'};
  if(g.options.turnSeconds===null)return null;
  const defending=!g.taking&&g.table.some(pair=>!pair.defense);
  const playerIds=defending?[g.players[g.defender].id]:!g.table.length?[g.players[g.actor].id]:g.attackers.filter(i=>!g.players[i].out&&g.players[i].hand.length&&!g.passed.includes(i)).map(i=>g.players[i].id);
  return {duration:typeof g.options.turnSeconds==='number'?g.options.turnSeconds*1000:defending?25000:15000,playerIds,kind:defending?'defend':'attack'};
}

export function expireTurn(g) {
  if(g.finished)return g;
  if(g.resolvingPass){g.resolvingPass=false;finishBout(g);return g;}
  if(g.phase==='joker-lead'){finishBout(g);return g;}
  if(!g.table.length){note(g,`${g.players[g.attacker].name} misses the attack.`);beginBout(g,nextActive(g,g.attacker));return g;}
  if(g.table.some(pair=>!pair.defense)){g.taking=true;note(g,`${g.players[g.defender].name} runs out of time.`);}
  finishBout(g);return g;
}

export function botAction(g, playerId = g.players[g.actor]?.id) {
  const player = g.players.find(p=>p.id===playerId);
  const options = legalActions(g, player.id);
  // Change repeated decisions instead of cycling through the same hands.
  if(options.length>1){
    const key=JSON.stringify([playerId,g.phase,g.taking,g.deck.map(c=>c.id),g.players.map(p=>p.hand.map(c=>c.id).sort()),g.table.map(p=>[p.attack.id,p.defense?.id]),g.passed]);
    g.botVisits??=new Map();const visits=(g.botVisits.get(key)||0)+1;g.botVisits.set(key,visits);
    if(g.botVisits.size>4096)g.botVisits.clear();
    if(visits>2)return options[(visits-3)%options.length];
  }
  const cards = options.filter(a => a.cardId).sort((a, b) => {
    const value = id => { const c = player.hand.find(c => c.id === id); return c.rank + (c.suit === 'jokers' ? 50 : c.suit === g.trump ? 20 : 0); };
    return value(a.cardId) - value(b.cardId);
  });
  // Vary endgame leads so repeated pickups cannot trap heuristic bots in a cycle.
  if (g.phase === 'attack' && !g.deck.length && cards.length > 1 && randomInt(4) === 0) {
    return cards[randomInt(cards.length)];
  }
  return cards[0] || options[0];
}

export function gameView(g, playerId) {
  const own = g.players.find(p => p.id === playerId);
  return {
    id:g.id, activity:g.activity, passedIds:g.passed.map(i=>g.players[i].id), lastCardPlay:g.lastCardPlay, resolvingPass:!!g.resolvingPass,
    pickup:g.lastPickup?{id:g.lastPickup.id,playerId:g.lastPickup.playerId,count:g.lastPickup.cards.length,
      ...(playerId===g.lastPickup.playerId?{cards:g.lastPickup.cards}:{})}:null,
    draw:{id:g.drawSequence,opening:g.drawSequence===1?g.openingDeal:null,refill:g.refillDeal,cards:(g.drawEvents||[]).map(d=>({playerId:d.playerId,...(d.playerId===playerId?{cardId:d.cardId}:{}),faceUp:d.cardId===g.trumpCard.id}))},
    players: g.players.map(({ hand, ...p }) => ({ ...p, count: hand.length })),
    hand: own ? [...own.hand].sort((a, b) => (a.suit === g.trump) - (b.suit === g.trump) || SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || a.rank - b.rank) : [],
    trump: g.trump, trumpCard: g.trumpCard, deckCount: g.deck.length, deckSize: g.deckSize, options: g.options,
    discardCount: g.discard.length, table: g.table, transfers: g.transfers, leadJokers: g.leadJokers, round: g.round,
    attackerIds: g.attackers.filter(i=>!g.players[i].out&&g.players[i].hand.length).map(i=>g.players[i].id),
    attackerId: g.players[g.attacker].id, defenderId: g.players[g.defender].id,
    actorId: g.players[g.actor]?.id || null, phase: g.phase, taking: g.taking, limit: g.limit,
    finished: g.finished, winners: [...g.winners], loser: g.loser, log: g.log, legal: legalActions(g, playerId),
  };
}
