import {randomInt, randomUUID} from 'node:crypto';
import {mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';

const records = JSON.parse(readFileSync(new URL('../public/rewind/records.json', import.meta.url)));
const years = records.map(song => song.year);
const yearRange = {oldest:Math.min(...years), newest:Math.max(...years)};
const packDefinitions = JSON.parse(readFileSync(new URL('../public/rewind/packs.json', import.meta.url)));
const recordsById = new Map(records.map(song => [song.id, song]));
const songAliases = new Map();
const identityOf = id => songAliases.has(id) ? identityOf(songAliases.get(id)) : id;
const identitiesByLabel = new Map();
const normalize = value => value.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
for (const {id, title, artist, youtubeId, spotifyUrl} of records) {
  const baseTitle = title.replace(/\s*[-–]\s*(?:(?:\d{4}\s+)?remaster(?:ed)?.*|main version.*)$/i, '');
  const labels = [normalize(artist) + ':' + normalize(baseTitle)];
  if (youtubeId) labels.push('youtube:' + youtubeId);
  const track = spotifyUrl?.match(/^https:\/\/open\.spotify\.com\/track\/([A-Za-z0-9]{22})(?:[?#]|$)/);
  if (track) labels.push('spotify:' + track[1]);
  for (const label of labels) {
    const existing = identitiesByLabel.get(label);
    if (existing === undefined) {
      identitiesByLabel.set(label, id);
      continue;
    }
    const left = identityOf(id), right = identityOf(existing);
    if (left !== right) songAliases.set(Math.max(left,right), Math.min(left,right));
  }
}
const songIdentity = song => identityOf(song.id);
const packs = new Map(packDefinitions.map(({id, label, songIds}) => {
  const songs = songIds ? songIds.map(songId => {
    const song = recordsById.get(songId);
    if (!song) throw Error(`Unknown Hitster song ${songId} in pack ${id}.`);
    return song;
  }) : records;
  if (new Set(songs).size !== songs.length) throw Error(`Duplicate entries in Hitster pack ${id}.`);
  const groups = Map.groupBy(songs, songIdentity);
  return [id, {id, label, groups, songs:[...groups.values()].map(([song]) => song)}];
}));
export const songPacks = [...packs.values()].map(({id, label, songs}) => ({id, label, count:songs.length}));
export const cardTargets = [3, 4, 5, 6, 7, 8, 9, 10];
export const clipDurations = [1, 5, 10, 15, 20, 25, 30];
export const DEFAULT_OPTIONS = Object.freeze({pack:'original', cardTarget:10, clipSeconds:15});
const MAX_TOKENS = 5;
const cardFace = ({id, title, artist, year}, earned = false) => ({id, key:randomUUID(), title, artist, year, earned});
const activePlayer = g => g.players[g.actor];
const availableCardIndex = g => g.reserve.findIndex(song => songIdentity(song) !== songIdentity(g.song));

export function createSongRotation(file) {
  let saved = {};
  if (file) {
    try {
      saved = JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  let played = new Map([...packs].map(([id, pack]) => [
    id, new Set((saved[id] ?? []).map(identityOf).filter(songId => pack.groups.has(songId)))
  ]));
  const reserved = new Set();

  function save(next) {
    if (file) {
      mkdirSync(dirname(file), {recursive:true});
      const data = Object.fromEntries([...next].map(([id, ids]) => [id, [...ids]]));
      const temporary = file + '.tmp';
      writeFileSync(temporary, JSON.stringify(data));
      renameSync(temporary, file);
    }
    played = next;
  }

  return {
    reserve(packId, random, known = new Set()) {
      const {groups} = packs.get(packId);
      const history = played.get(packId);
      const complete = history.size === groups.size;
      const available = [...groups.keys()].filter(id => !reserved.has(id) && (complete || !history.has(id)));
      if (!available.length) throw Error('The remaining songs are in other rooms. Try again when a song frees up.');
      const fresh = available.filter(id => !known.has(id));
      const candidates = fresh.length ? fresh : available;
      const lastPlayed = complete ? [...history].at(-1) : undefined;
      const choices = candidates.length > 1 ? candidates.filter(id => id !== lastPlayed) : candidates;
      const identity = choices[random(choices.length)];
      const versions = groups.get(identity);
      if (complete) save(new Map(played).set(packId, new Set()));
      reserved.add(identity);
      return versions[random(versions.length)];
    },
    play(song) {
      const next = new Map(played);
      const identity = songIdentity(song);
      // A mystery song counts in each playlist that contains it, even if played from another playlist.
      for (const [id, pack] of packs) {
        const history = played.get(id);
        if (pack.groups.has(identity) && !history.has(identity)) next.set(id, new Set(history).add(identity));
      }
      if ([...next].some(([id, history]) => history !== played.get(id))) save(next);
    },
    release(song) {
      reserved.delete(songIdentity(song));
    }
  };
}

export function validateOptions({
  pack = DEFAULT_OPTIONS.pack, cardTarget = DEFAULT_OPTIONS.cardTarget, clipSeconds = DEFAULT_OPTIONS.clipSeconds
} = {}) {
  if (!packs.has(pack)) throw Error('Choose an available Hitster song pack.');
  if (!cardTargets.includes(cardTarget)) throw Error('Choose a card target from 3 to 10.');
  if (!clipDurations.includes(clipSeconds)) throw Error('Choose an available clip duration.');
  return {pack, cardTarget, clipSeconds};
}
const songsFor = options => packs.get(validateOptions(options).pack).songs;
export const deckSizeFor = (_seatCount, options) => songsFor(options).length;
export const canDeal = (seats, options) => seats.length >= 2 && seats.length <= 5 &&
  seats.some(p => !p.bot) && deckSizeFor(seats.length, options) > seats.length;

function shuffled(items, random) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createGame(seats, random = randomInt, options, rotation = createSongRotation()) {
  if (!canDeal(seats, options)) throw Error('Hitster needs two to five players and enough songs.');
  const {pack, cardTarget, clipSeconds} = validateOptions(options);
  const reserve = shuffled(songsFor(options), random);
  const players = shuffled(seats, random).map(({id}) => ({id, cards:[cardFace(reserve.shift())], tokens:2}));
  const known = new Set(players.flatMap(player => player.cards.map(songIdentity)));
  const song = rotation.reserve(pack, random, known);
  return {
    id:randomUUID(), activity:0, phase:'ready', finished:false, index:0, actor:0, players,
    pack, cardTarget, clipSeconds, rotation, random, reserve, song, songReserved:true, songPlayed:false, known,
    dj:null, service:null, entries:{}, winners:[]
  };
}

export function releaseGame(g) {
  if (!g?.songReserved) return;
  g.rotation.release(g.song);
  g.songReserved = false;
}

function replaceSong(g) {
  const song = g.rotation.reserve(g.pack, g.random, g.known);
  releaseGame(g);
  Object.assign(g, {song, songReserved:true, songPlayed:false, dj:null, service:null, phase:'ready'});
}

function checkWinner(g, player) {
  if (player.cards.length < g.cardTarget) return;
  g.finished = true;
  g.winners = [player.id];
  g.phase = 'result';
  releaseGame(g);
}

const playChoices = [{type:'play', service:'youtube'}, {type:'play', service:'spotify'}];
function botDJ(g, id, {botIds = [], connectedIds = [], spectatorIds = []} = {}) {
  if (activePlayer(g).id !== id || botIds.includes(id) ||
      connectedIds.some(other => other !== id) || spectatorIds.length) return;
  return g.players.find(player => botIds.includes(player.id))?.id;
}

export function legalActions(g, id, context = {}) {
  const {botIds = [], spectatorIds = []} = context;
  const player = g.players.find(p => p.id === id);
  if (g.finished || (!player && !spectatorIds.includes(id))) return [];
  const human = !botIds.includes(id);
  const guesser = player === activePlayer(g);
  const canDJ = human && !guesser;
  const canUseBot = Boolean(botDJ(g, id, context));
  const entry = g.entries[id];
  switch (g.phase) {
    case 'ready': return [
      ...(canDJ ? playChoices : canUseBot ? [{type:'bot-play'}] : []),
      ...(human && player?.tokens >= 3 && availableCardIndex(g) >= 0 ? [{type:'buy'}] : [])
    ];
    case 'listening': return canDJ || (human && guesser && botIds.includes(g.dj)) ? [{type:'sync'}, {type:'cancel'}] : [];
    case 'pause':
      if (!guesser) return canDJ && !Object.keys(g.entries).length ? [{type:'play', service:g.service}] : [];
      return [
        ...Array.from({length:player.cards.length + 1}, (_,slot) => ({type:'place', slot})),
        ...(canUseBot ? [{type:'bot-play'}] : []),
        ...(human && player.tokens ? [{type:'skip'}] : [])
      ];
    case 'year': return entry ? [{type:'year-next'}] : [];
    case 'verbal': return entry ? [{type:'verbal-next'}] : [];
    case 'reveal': return entry ? [false, true].map(both => ({type:'bonus', both})) : [];
    case 'result': return human && player ? [{type:'next'}] : [];
    default: return [];
  }
}

export function turnClock(g) {
  if (g.phase !== 'listening') return null;
  return {kind:'rewind', duration:g.clipSeconds * 1000, playerIds:[g.dj]};
}

export function expireTurn(g) {
  if (g.phase !== 'listening') return;
  g.phase = 'pause';
  g.activity++;
}

export function act(g, id, move, context) {
  if (move?.gameId !== g.id || move.activity !== g.activity ||
      !legalActions(g, id, context).some(action => Object.entries(action).every(([key, value]) => move[key] === value))) {
    throw Error('That choice is no longer available.');
  }
  const player = g.players.find(p => p.id === id);
  switch (move.type) {
    case 'play':
    case 'bot-play':
      if (!g.songPlayed) {
        g.rotation.play(g.song);
        g.songPlayed = true;
        g.known.add(songIdentity(g.song));
        const index = g.reserve.findIndex(song => songIdentity(song) === songIdentity(g.song));
        if (index >= 0) g.reserve.splice(index, 1);
      }
      g.dj = move.type === 'bot-play' ? botDJ(g, id, context) : id;
      g.service = move.type === 'bot-play' ? 'youtube' : move.service;
      g.phase = 'listening';
      break;
    case 'sync': break; // The new activity restarts the server clock.
    case 'cancel':
      g.phase = 'ready';
      g.dj = g.service = null;
      break;
    case 'skip':
      replaceSong(g);
      player.tokens--;
      break;
    case 'buy': {
      const [song] = g.reserve.splice(availableCardIndex(g), 1);
      const slot = player.cards.findIndex(existing => existing.year > song.year);
      player.cards.splice(slot < 0 ? player.cards.length : slot, 0, cardFace(song, true));
      g.known.add(songIdentity(song));
      player.tokens -= 3;
      checkWinner(g, player);
      break;
    }
    case 'place': {
      const {slot} = move;
      const before = player.cards[slot - 1]?.year;
      const after = player.cards[slot]?.year;
      const correct = (before === undefined || before <= g.song.year) &&
        (after === undefined || g.song.year <= after);
      g.entries[id] = {slot, before, after, correct};
      g.phase = 'year';
      break;
    }
    case 'year-next':
      g.phase = 'verbal';
      break;
    case 'verbal-next':
      g.phase = 'reveal';
      break;
    case 'bonus': {
      const entry = g.entries[id];
      if (entry.correct) player.cards.splice(entry.slot, 0, cardFace(g.song, true));
      if (move.both && player.tokens < MAX_TOKENS) player.tokens++;
      g.phase = 'result';
      checkWinner(g, player);
      break;
    }
    case 'next':
      replaceSong(g);
      g.index++;
      g.actor = g.index % g.players.length;
      g.entries = {};
      break;
  }
  g.activity++;
}

export function botAction(g, id, context) {
  const moves = legalActions(g, id, context);
  const move = g.phase === 'reveal' ? moves.find(m => !m.both) : moves[randomInt(moves.length)];
  return {...move, gameId:g.id, activity:g.activity};
}

export function gameView(g, id, context) {
  const reveal = ['reveal', 'result'].includes(g.phase) && g.entries[activePlayer(g).id];
  const legal = legalActions(g, id, context);
  const {title, artist, year, spotifyUrl, youtubeUrl, startTime} = g.song;
  const canPlay = legal.some(action => action.type === 'play');
  const youtube = youtubeUrl + '&t=' + startTime + 's';
  return {
    id:g.id, activity:g.activity, phase:g.phase, players:g.players, finished:g.finished,
    winners:g.winners, turn:g.index + 1, dj:g.dj, service:g.service,
    playlist:packs.get(g.pack).label, cardTarget:g.cardTarget, clipSeconds:g.clipSeconds,
    guessing:[activePlayer(g).id],
    entries:['year', 'verbal', 'reveal', 'result'].includes(g.phase) ? g.entries : {},
    answer:reveal ? {title, artist, year} : null,
    yearRange, links:canPlay ? {spotify:spotifyUrl, youtube} : null,
    botYoutubeUrl:legal.some(action => action.type === 'bot-play') ? youtube + '&autoplay=1' : null,
    startTime:canPlay || (g.service === 'spotify' && legal.some(action => action.type === 'sync')) ? startTime : null, legal
  };
}
