import {randomInt, randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';

const records = JSON.parse(readFileSync(new URL('../public/rewind/records.json', import.meta.url)));
const years = records.map(record=>record.year);
const yearRange = {oldest:Math.min(...years),newest:Math.max(...years)};
const packDefinitions = JSON.parse(readFileSync(new URL('../public/rewind/packs.json', import.meta.url)));
const recordsById = new Map(records.map(record => [record.id,record]));
const packs = new Map(packDefinitions.map(({id,label,songIds}) => {
  const songs = songIds ? songIds.map(songId => {
    const song = recordsById.get(songId);
    if (!song) throw Error(`Unknown Rewind song ${songId} in pack ${id}.`);
    return song;
  }) : records;
  if (new Set(songs).size !== songs.length) throw Error(`Duplicate songs in Rewind pack ${id}.`);
  return [id,{id,label,songs}];
}));
export const songPacks = [...packs.values()].map(({id,label,songs}) => ({id,label,count:songs.length}));
const MATCH_RECORDS = 5;
const MAX_TOKENS = 5;
const cardFace = ({title,artist,year}) => ({title,artist,year});
export const DEFAULT_OPTIONS = Object.freeze({pack:'original'});
export function validateOptions({pack = DEFAULT_OPTIONS.pack} = {}) {
  if (!packs.has(pack)) throw Error('Choose an available Hitster song pack.');
  return {pack};
}
const songsFor = options => packs.get(validateOptions(options).pack).songs;
export const deckSizeFor = (_seatCount,options) => songsFor(options).length;
export const canDeal = (seats,options) => seats.length >= 2 && seats.length <= 5 &&
  seats.some(p=>!p.bot) && deckSizeFor(seats.length,options) >= seats.length+MATCH_RECORDS;

export function createGame(seats, random = randomInt, options) {
  if (!canDeal(seats,options)) throw Error('Hitster needs two to five players and enough songs for the match.');
  const deck = songsFor(options).slice();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const players = seats.map(({id}) => ({id, cards:[cardFace(deck.shift())], score:0, tokens:2}));
  return {
    id:randomUUID(), activity:0, phase:'ready', finished:false,
    deck:deck.splice(0,MATCH_RECORDS), reserve:deck, index:0, actor:0, players,
    dj:null, service:null, entries:{}, winners:[]
  };
}

// Complete whole laps first. Any leftover records give everyone a turn.
function guessing(g) {
  const count = g.players.length;
  return g.index >= g.deck.length - g.deck.length % count ? g.players : [g.players[g.actor]];
}

export function legalActions(g, id, {botIds = []} = {}) {
  const player = g.players.find(p => p.id === id);
  if (!player || g.finished) return [];
  const human = !botIds.includes(id);
  const entry = g.entries[id];
  switch (g.phase) {
    case 'ready': return human ? [
      {type:'play',service:'spotify'}, {type:'play',service:'youtube'},
      ...(player.tokens >= 3 && g.reserve.length ? [{type:'buy'}] : [])
    ] : [];
    case 'listening': return human ? [{type:'sync'}, {type:'cancel'}] : [];
    case 'pause': {
      const unlocked = !Object.keys(g.entries).length;
      const choices = human && unlocked ? [{type:'play',service:g.service}] : [];
      if (entry || !guessing(g).includes(player)) return choices;
      choices.push(...Array.from({length:player.cards.length + 1}, (_,slot) => ({type:'place',slot})));
      if (human && unlocked && player.tokens && g.reserve.length) choices.push({type:'skip'});
      return choices;
    }
    case 'year': return entry && !entry.yearSeen ? [{type:'year-next'}] : [];
    case 'verbal': return entry && !entry.verbalDone ? [{type:'verbal-next'}] : [];
    case 'reveal': return entry && entry.bonus === undefined
      ? [false,true].flatMap(exact => [false,true].map(both=>({type:'bonus',exact,both}))) : [];
    case 'result': return human ? [{type:'next'}] : [];
    default: return [];
  }
}

export function turnClock(g) {
  if (g.phase !== 'listening') return null;
  return {kind:'rewind',duration:g.deck[g.index].duration*1000,playerIds:[g.dj]};
}
export function expireTurn(g) {
  if (g.phase !== 'listening') return;
  g.phase = 'pause';
  g.activity++;
}

export function act(g, id, move, context) {
  const simultaneous = ['place','year-next','verbal-next','bonus'].includes(move?.type) && move.turn === g.index + 1;
  if (move?.gameId !== g.id || (!simultaneous && move.activity !== g.activity) ||
      !legalActions(g,id,context).some(action => Object.entries(action).every(([key,value]) => move[key] === value))) {
    throw Error('That choice is no longer available.');
  }
  const record = g.deck[g.index];
  const participants = guessing(g);
  const player = g.players.find(p => p.id === id);
  switch (move.type) {
    case 'play':
      g.dj = id;
      g.service = move.service;
      g.phase = 'listening';
      break;
    case 'sync': break; // The new activity restarts the server clock.
    case 'cancel':
      g.phase = 'ready';
      g.dj = g.service = null;
      break;
    case 'skip':
      player.tokens--;
      g.deck[g.index] = g.reserve.shift();
      g.dj = g.service = null;
      g.phase = 'ready';
      break;
    case 'buy': {
      const card = cardFace(g.reserve.shift());
      const slot = player.cards.findIndex(existing => existing.year > card.year);
      player.cards.splice(slot < 0 ? player.cards.length : slot, 0, {...card,earned:true});
      player.tokens -= 3;
      player.score += 2;
      break;
    }
    case 'place': {
      const {slot} = move;
      const before = player.cards[slot-1]?.year;
      const after = player.cards[slot]?.year;
      const correct = (before === undefined || before <= record.year) &&
        (after === undefined || record.year <= after);
      g.entries[id] = {slot, before, after, correct};
      if (participants.every(p => g.entries[p.id])) g.phase = 'year';
      break;
    }
    case 'year-next':
      g.entries[id].yearSeen = true;
      if (participants.every(p => g.entries[p.id].yearSeen)) g.phase = 'verbal';
      break;
    case 'verbal-next':
      g.entries[id].verbalDone = true;
      if (participants.every(p => g.entries[p.id].verbalDone)) g.phase = 'reveal';
      break;
    case 'bonus':
      g.entries[id].bonus = move.both;
      g.entries[id].exact = move.exact;
      if (g.entries[id].correct) {
        player.cards.splice(g.entries[id].slot,0,{...cardFace(record),earned:true});
        player.score += 2;
      }
      if (move.exact) player.score++;
      if (move.both && player.tokens < MAX_TOKENS) {
        player.tokens++;
        g.entries[id].tokenEarned = true;
      }
      if (participants.every(p => g.entries[p.id].bonus !== undefined)) {
        g.phase = 'result';
        if (g.index === g.deck.length - 1) {
          g.finished = true;
          const best = Math.max(...g.players.map(p => p.score));
          g.winners = g.players.filter(p => p.score === best).map(p => p.id);
        }
      }
      break;
    case 'next':
      g.index++;
      g.actor = g.index % g.players.length;
      g.entries = {};
      g.dj = g.service = null;
      g.phase = 'ready';
      break;
  }
  g.activity++;
}

export function botAction(g,id,context) {
  const moves = legalActions(g,id,context);
  const move = g.phase === 'reveal' ? moves.find(m => !m.both && !m.exact) : moves[randomInt(moves.length)];
  return {...move, gameId:g.id, activity:g.activity};
}

export function gameView(g,id,context) {
  const {title,artist,year,spotifyUrl,youtubeUrl,startTime,duration} = g.deck[g.index];
  const reveal = ['reveal','result'].includes(g.phase);
  const legal = legalActions(g,id,context);
  return {
    id:g.id, activity:g.activity, phase:g.phase, players:g.players, finished:g.finished,
    winners:g.winners, turn:g.index+1, total:g.deck.length, dj:g.dj, service:g.service,
    guessing:guessing(g).map(p => p.id), submitted:Object.keys(g.entries),
    entries:['year','verbal','reveal','result'].includes(g.phase) ? g.entries : {},
    answer:reveal ? {title,artist,year} : null,
    startTime, clipSeconds:duration, yearRange, links:legal.some(action=>action.type==='play')
      ? {spotify:spotifyUrl, youtube:youtubeUrl + '&t=' + startTime + 's'} : null,
    legal
  };
}
