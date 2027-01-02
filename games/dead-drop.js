import { randomInt, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

export const DEFAULT_OPTIONS = Object.freeze({ wordDeck: 'normal' });
export function validateOptions({ wordDeck = 'normal' } = {}) {
  if (wordDeck !== 'normal' && wordDeck !== 'adult') throw new Error('Choose a valid word deck.');
  if (wordDeck === 'adult' && !adultDeckAvailable) throw new Error('The Not safe for work word file is not configured on this server.');
  return { wordDeck };
}
export const deckSizeFor = () => null;
export const canDeal = seats => seats.length >= 4 && seats.length <= 8;
export const turnClock = () => null;
export const botDelay = game => game.phase === 'clue' ? 3000 : 2300;

const goal = 6;
const teams = ['red', 'blue'];
const other = team => team === 'red' ? 'blue' : 'red';
// Each column pairs a board word with a single-word hint for the house players.
// Family names can also connect several words on one board.
const families = {
  sea: 'anchor:moor reef:coral squid:ink tide:ebb sailor:crew pearl:oyster whale:blubber shell:conch',
  bakery: 'loaf:bread dough:knead muffin:cupcake icing:frosting pie:crust bun:roll yeast:rise waffle:syrup',
  music: 'drum:beat piano:keys flute:wind jazz:swing choir:sing guitar:strings violin:bow opera:soprano',
  jungle: 'tiger:stripes parrot:mimic vine:climb frog:croak snake:hiss bamboo:panda monkey:banana moss:damp',
  winter: 'scarf:neck frost:chill sled:downhill snow:flake glove:hand ski:slope coat:warmth ice:freeze',
  magic: 'wand:spell rabbit:hat potion:brew wizard:robe fairy:wings broom:witch cloak:invisible dragon:flame',
  sport: 'goal:score puck:hockey racket:tennis bat:baseball medal:podium race:sprint hoop:basketball dive:plunge',
  farm: 'barn:hay sheep:wool milk:dairy wheat:grain hen:egg horse:gallop pig:mud tractor:plough',
  office: 'desk:work stamp:post ink:pen clip:paper file:folder boss:manager copy:duplicate memo:note',
  weather: 'cloud:fluffy rain:wet storm:thunder wind:breeze fog:mist hail:pellet sun:shine bolt:lightning',
  travel: 'plane:flight taxi:fare train:rail hotel:stay ship:cruise map:route visa:passport bag:luggage',
  royal: 'crown:jewel king:throne queen:monarch knight:armour tower:high castle:moat sword:blade shield:block',
  garden: 'rose:thorn seed:plant bee:honey soil:dirt leaf:green spade:dig root:tree pond:lily',
  space: 'orbit:circle comet:tail star:twinkle planet:mars alien:ufo moon:lunar rocket:launch crater:impact',
  cinema: 'actor:role film:movie screen:display ticket:admit camera:lens stunt:action scene:take reel:spool',
  kitchen: 'plate:dish knife:cut oven:bake fork:prong salt:pepper chef:cook kettle:boil pan:fry',
  desert: 'camel:hump dune:sand cactus:spike oasis:water pyramid:egypt lizard:reptile dust:powder mirage:illusion',
  crime: 'thief:steal jail:prison judge:court print:finger mask:disguise lock:key safe:vault chase:pursuit',
  fashion: 'silk:smooth belt:waist dress:gown suit:formal boot:shoe zip:fastener ring:diamond watch:time',
  city: 'park:bench road:street bridge:cross bank:money mall:shopping lamp:light bus:stop sign:traffic',
  circus: 'clown:laugh tent:canvas lion:roar rope:tight hoopla:toss ball:juggle seal:flipper cannon:blast',
  mountain: 'peak:summit path:trail cliff:edge cave:bat stone:rock eagle:soar valley:low ridge:crest',
  school: 'chalk:board book:read class:lesson bell:chime test:exam ruler:measure pencil:write lunch:noon',
  treasure: 'gold:metal chest:box coin:mint ruby:gem chain:links pirate:plunder island:shore silver:grey'
};
const defaultDeck = Object.entries(families).flatMap(([family, pairs]) =>
  pairs.split(' ').map(pair => {
    const [word, hint] = pair.split(':');
    return { word, hint, family };
  })
);
const defaultClues = new Map(defaultDeck.map(card => [card.word, card]));

function loadDeck(environmentKey, configFile) {
  const localConfig = new URL(configFile, import.meta.url);
  const source = process.env[environmentKey] ||
    (existsSync(localConfig) && readFileSync(localConfig, 'utf8').trim());
  if (!source) return null;

  const lines = readFileSync(source, 'utf8').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const entries = /^The following \d+ pages are in this category/i.test(lines[0])
    ? lines.slice(1).filter(line => !/^[A-Z]$/.test(line))
    : lines;
  const words = new Map(entries.map(word => [word.toLowerCase(), word]));
  if (words.size < 40) throw new Error('The Codenames word file needs at least 40 distinct entries.');
  return [...words].map(([key, word]) => ({ ...defaultClues.get(key), word }));
}

const normalDeck = loadDeck('CODENAMES_WORD_FILE', './dead-drop-word-source.local') ?? defaultDeck;
const adultDeck = loadDeck('CODENAMES_ADULT_WORD_FILE', './dead-drop-adult-word-source.local');
export const adultDeckAvailable = adultDeck !== null;

function shuffle(items, random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function deal(game) {
  const old = new Set(game.cards?.map(card => card.word));
  const deck = game.wordDeck === 'adult' ? adultDeck : normalDeck;
  const roles = shuffle([...teams.flatMap(team => Array(goal).fill(team)),
    ...Array(7).fill('neutral'), 'assassin'], game.random);
  game.cards = shuffle(deck.filter(card => !old.has(card.word)), game.random)
    .slice(0, roles.length).map((card, i) => ({ ...card, role: roles[i], open: false }));
}

function assignTeams(players) {
  players.forEach((p, i) => {
    p.team = teams[i % 2];
    p.handler = i < 2;
  });
}

export function createGame(seats, random = randomInt, options) {
  if (!canDeal(seats)) throw new Error('Codenames needs four to eight players.');
  const { wordDeck } = validateOptions(options);
  const players = seats.map(({ id }) => ({ id }));
  assignTeams(players);
  const game = {
    id: randomUUID(), random, players, wordDeck, phase: 'setup', activity: 0, actor: null,
    team: null, scores: { red: 0, blue: 0 }, next: { red: 0, blue: 0 },
    clue: null, left: 0, last: null, finished: false, winner: null
  };
  deal(game);
  return game;
}

function startTurn(game, team) {
  game.team = team;
  game.phase = 'clue';
  game.actor = game.players.findIndex(p => p.team === team && p.handler);
  game.clue = null;
  game.left = 0;
}

function nextGuesser(game) {
  const agents = game.players.filter(p => p.team === game.team && !p.handler);
  game.actor = game.players.indexOf(agents[game.next[game.team] % agents.length]);
  game.phase = 'guess';
}

export function legalActions(game, id, { hostId } = {}) {
  if (game.finished || !id) return [];
  if (game.phase === 'setup') return hostId === id
    ? ['randomize','shuffle','handler','begin'].map(type => ({ type })) : [];
  if (game.players[game.actor].id !== id) return [];
  if (game.phase === 'clue') return [{ type: 'clue' }];
  const moves = [{ type: 'flip' }];
  if (game.clue.guesses) moves.push({ type: 'end' });
  return moves;
}

function reveal(game, index) {
  const card = game.cards[index];
  if (!Number.isInteger(index) || !card || card.open) throw new Error('Pick a face-down word.');
  card.open = true;
  const team = game.team;
  const point = teams.includes(card.role) ? card.role : null;
  if (point) game.scores[point]++;
  game.last = { index, point, team };
  game.clue.guesses++;
  game.next[team]++;
  game.left--;
  if (card.role === 'assassin' || (point && game.scores[point] >= goal)) {
    game.winner = card.role === 'assassin' ? other(team) : point;
    game.finished = true;
    game.phase = 'finished';
    game.actor = null;
  } else if (point !== team || !game.left) {
    startTurn(game, other(team));
  } else nextGuesser(game);
}

export function act(game, id, move, context) {
  if (move.gameId !== game.id || move.activity !== game.activity) throw new Error('The board has changed.');
  if (!legalActions(game, id, context).some(action => action.type === move.type)) {
    throw new Error('That move is unavailable.');
  }
  switch (move.type) {
    case 'randomize': deal(game); break;
    case 'shuffle': assignTeams(shuffle(game.players, game.random)); break;
    case 'handler': {
      const chosen = game.players.find(p => p.id === move.id);
      if (!chosen) throw new Error('Choose a player.');
      for (const p of game.players) if (p.team === chosen.team) p.handler = p === chosen;
      break;
    }
    case 'begin': startTurn(game, teams[game.random(2)]); break;
    case 'clue': {
      const word = typeof move.word === 'string' ? move.word.trim().toLowerCase() : null;
      if (word === null || (word && !/^\p{L}{1,20}$/u.test(word))) throw new Error('Give one word, or leave it blank to speak.');
      if (game.cards.some(c => !c.open && c.word.toLowerCase() === word)) throw new Error('That word is still on the board.');
      if (!Number.isInteger(move.count) || move.count < 1 || move.count > goal) throw new Error('Choose a count from 1 to 6.');
      game.clue = { word, count: move.count, guesses: 0 };
      game.left = move.count;
      nextGuesser(game);
      break;
    }
    case 'end': startTurn(game, other(game.team)); break;
    case 'flip': reveal(game, move.index); break;
  }
  game.activity++;
}

export function gameView(game, id, context) {
  const { players, actor, team, scores, phase, activity, last, left, clue, finished, winner } = game;
  const key = phase !== 'setup' && players.some(p => p.id === id && p.handler);
  return {
    id: game.id, players, actorId: players[actor]?.id ?? null, team, scores, goal, phase,
    activity, last, left, clue, finished, winner, key, legal: legalActions(game, id, context),
    cards: game.cards.map(({ word, open, role }) => ({ word, open, role: open || key || finished ? role : null }))
  };
}

export function botAction(game, id, context) {
  const move = { gameId: game.id, activity: game.activity };
  const cards = game.cards.filter(c => !c.open);
  if (game.phase === 'clue') {
    const targets = cards.filter(c => c.role === game.team);
    const visibleWords = new Set(cards.map(c => c.word.toLowerCase()));
    const knownTargets = targets.filter(c => c.hint && c.family);
    const best = knownTargets.filter(c => !visibleWords.has(c.family))
      .map(c => cards.filter(x => x.family === c.family))
      .filter(group => group.every(c => targets.includes(c)))
      .sort((a, b) => b.length - a.length)[0];
    if (best?.length > 1) return { ...move, type: 'clue', word: best[0].family, count: Math.min(goal, best.length) };
    const word = knownTargets.flatMap(c => [c.hint, c.family]).find(clue => !visibleWords.has(clue)) ?? '';
    return { ...move, type: 'clue', word, count: 1 };
  }
  // Guess from the clue vocabulary alone. Never consult hidden affiliations.
  const word = game.clue.word;
  const matches = cards.filter(c => c.hint === word || c.family === word);
  if (!matches.length && legalActions(game, id, context).some(m => m.type === 'end')) return { ...move, type: 'end' };
  const options = matches.length ? matches : cards;
  return { ...move, type: 'flip', index: game.cards.indexOf(options[game.random(options.length)]) };
}
