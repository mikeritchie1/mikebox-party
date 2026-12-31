import {randomInt, randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';

const records = JSON.parse(readFileSync(new URL('../public/rewind/records.json', import.meta.url)));
const anchors = [
  {title:'Thriller', artist:'Michael Jackson', year:1982},
  {title:'Yellow', artist:'Coldplay', year:2000}
];
export const DEFAULT_OPTIONS = Object.freeze({});
export const validateOptions = () => ({});
export const deckSizeFor = () => records.length;
export const canDeal = seats => seats.length >= 2 && seats.length <= Math.min(5, records.length) && seats.some(p=>!p.bot);

export function createGame(seats, random = randomInt) {
  if (!canDeal(seats)) throw Error('Rewind needs two to five players.');
  const deck = records.slice();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return {
    id:randomUUID(), activity:0, phase:'ready', finished:false, deck, index:0, actor:0,
    players:seats.map(({id}) => ({id, cards:anchors.slice(), score:0})),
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
    case 'ready': return human ? [{type:'play',service:'spotify'}, {type:'play',service:'youtube'}] : [];
    case 'listening': return human ? [{type:'sync'}, {type:'cancel'}] : [];
    case 'pause': return human ? [{type:'stopped'}, {type:'cancel'}] : [];
    case 'place': return !entry && guessing(g).includes(player)
      ? Array.from({length:player.cards.length + 1}, (_,slot) => ({type:'place',slot})) : [];
    case 'reveal': return entry && entry.bonus === undefined
      ? [{type:'bonus',both:true}, {type:'bonus',both:false}] : [];
    case 'result': return human ? [{type:'next'}] : [];
    default: return [];
  }
}

export function turnClock(g) {
  return g.phase === 'listening' ? {kind:'rewind', duration:17000, playerIds:[g.dj]} : null;
}
export function expireTurn(g) {
  if (g.phase !== 'listening') return;
  g.phase = 'pause';
  g.activity++;
}

export function act(g, id, move, context) {
  const simultaneous = ['place','bonus'].includes(move?.type) && move.turn === g.index + 1;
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
    case 'stopped':
      g.phase = 'place';
      break;
    case 'place': {
      const {slot} = move;
      const before = player.cards[slot-1]?.year;
      const after = player.cards[slot]?.year;
      const correct = (before === undefined || before <= record.year) &&
        (after === undefined || record.year <= after);
      g.entries[id] = {slot, before, after, correct};
      if (participants.every(p => g.entries[p.id])) g.phase = 'reveal';
      break;
    }
    case 'bonus':
      g.entries[id].bonus = move.both;
      if (participants.every(p => g.entries[p.id].bonus !== undefined)) {
        const {title,artist,year} = record;
        for (const p of participants) {
          const entry = g.entries[p.id];
          if (entry.correct) p.cards.splice(entry.slot, 0, {title,artist,year,earned:true});
          p.score += (entry.correct ? 2 : 0) + Number(entry.bonus);
        }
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
  const move = g.phase === 'reveal' ? moves.find(m => !m.both) : moves[randomInt(moves.length)];
  return {...move, gameId:g.id, activity:g.activity};
}

export function gameView(g,id,context) {
  const {title,artist,year,spotifyUrl,youtubeUrl,startTime} = g.deck[g.index];
  const reveal = ['reveal','result'].includes(g.phase);
  return {
    id:g.id, activity:g.activity, phase:g.phase, players:g.players, finished:g.finished,
    winners:g.winners, turn:g.index+1, total:g.deck.length, dj:g.dj, service:g.service,
    guessing:guessing(g).map(p => p.id), submitted:Object.keys(g.entries),
    entries:reveal ? g.entries : {}, answer:reveal ? {title,artist,year} : null,
    startTime, links:g.phase === 'ready' && g.players.some(p => p.id === id)
      ? {spotify:spotifyUrl, youtube:youtubeUrl + '&t=' + startTime + 's'} : null,
    legal:legalActions(g,id,context)
  };
}
