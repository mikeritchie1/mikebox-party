import { randomInt, randomUUID } from 'node:crypto';

export const DEFAULT_OPTIONS = Object.freeze({ rounds: 3, turnSeconds: 30 });
export function validateOptions({ rounds = 3, turnSeconds = 30 } = {}) {
  if (![1, 2, 3].includes(rounds)) throw new Error('Choose one to three rounds.');
  if (![15, 30, 45, 60].includes(turnSeconds)) throw new Error('Choose a valid turn length.');
  return { rounds, turnSeconds };
}
export const deckSizeFor = () => null;
export const canDeal = players => players.length >= 4 && players.length <= 8;
const botPhrases = [
  'Paper airplane', 'Space station', 'Bubble bath', 'Sleeping bag', 'Traffic jam',
  'Ice cream truck', 'Treasure map', 'Roller coaster', 'Penguin', 'Hula hoop',
  'Pizza delivery', 'Snow globe', 'Garden gnome', 'Birthday cake', 'Car wash',
  'Weather forecast', 'Rocking chair', 'Magic wand', 'Popcorn', 'Sand castle',
  'Fireworks', 'Lighthouse', 'Drum solo', 'School bus', 'Moonwalk', 'Leapfrog',
  'Rubber duck', 'Grocery cart', 'Water slide', 'Kite festival', 'Pillow fight'
];

export function createGame(seats, random = randomInt, settings) {
  if (!canDeal(seats)) throw new Error('Colander needs four to eight players.');
  const players = seats.map(({ id, name }, index) => ({ id, name, team: index % 2 }));
  return {
    id: randomUUID(), players, random, options: validateOptions(settings), actor: 0, team: 0, nextSeats: [0, 0],
    round: 0, scores: [[0, 0], [0, 0], [0, 0]], submissions: new Map(),
    botDrafts: new Map(), drafts: new Map(), slips: [], bowl: [], scoreSlots: [[], []], phase: 'writing', activity: 0, finished: false
  };
}

function nextTurn(game) {
  const team = game.players.filter(player => player.team === game.team);
  const player = team[game.nextSeats[game.team]++ % team.length];
  game.actor = game.players.indexOf(player);
  game.phase = 'ready';
}

function shuffle(game) {
  game.bowl = game.slips.slice();
  game.scoreSlots = [[], []];
  for (let index = game.bowl.length - 1; index > 0; index--) {
    const other = game.random(index + 1);
    [game.bowl[index], game.bowl[other]] = [game.bowl[other], game.bowl[index]];
  }
  game.phase = 'shuffle';
}

export function legalActions(game, id, { botIds = [], connectedIds = [] } = {}) {
  if (!game.players.some(player => player.id === id)) return [];
  const bot = botIds.includes(id);
  if (game.phase === 'writing' && !game.submissions.has(id)) {
    if (!bot) return [{ type: 'deposit' }, { type: 'submit' }];
    return [{ type: (game.botDrafts.get(id)?.length ?? 0) < 3 ? 'write' : 'submit' }];
  }
  if (game.phase === 'summary' && (!bot || !connectedIds.length)) return [{ type: 'next-round' }];
  if (id !== game.players[game.actor].id) return [];
  if (game.phase === 'ready') return [{ type: 'start' }];
  if (game.phase === 'turn') return [{ type: 'correct', slipId: game.bowl[0].id }];
  return [];
}

export function botAction(game, id, context) {
  return { ...legalActions(game, id, context)[0], gameId: game.id, activity: game.activity };
}

export function botDelay(game) {
  if (game.phase === 'writing') return 2000;
  if (game.phase === 'turn') return 3000 + game.random(4001);
  return game.phase === 'summary' ? 2400 : 750 + game.random(651);
}

export function act(game, id, move, context = {}) {
  const { hostId, connectedIds, botIds = [] } = context;
  if (move.gameId !== game.id) throw new Error('The Colander game has changed.');
  if (move.type === 'skip-offline' && move.activity === game.activity && game.phase === 'ready' && id === hostId &&
      connectedIds && !connectedIds.includes(game.players[game.actor].id) && !botIds.includes(game.players[game.actor].id)) {
    game.team = 1 - game.team;
    nextTurn(game);
    game.activity++;
    return;
  }
  if (!legalActions(game, id, context).some(action => action.type === move.type && action.slipId === move.slipId) ||
      move.activity !== game.activity && move.type !== 'submit') throw new Error('That Colander action is unavailable.');
  if (move.type === 'write') {
    const words = game.botDrafts.get(id) ?? [];
    const used = new Set([...game.botDrafts.values()].flat());
    const available = botPhrases.filter(phrase => !used.has(phrase));
    words.push(available[game.random(available.length)]);
    game.botDrafts.set(id, words);
    if (words.length < 3) return;
  }
  if (['write','submit','deposit'].includes(move.type)) {
    let words = botIds.includes(id) ? game.botDrafts.get(id) : move.words;
    if (move.type === 'deposit') {
      const draft = game.drafts.get(id) ?? [];
      if (move.index !== draft.length || typeof move.word !== 'string' || !move.word.trim() || move.word.length > 80) {
        throw new Error('Write a word or phrase on the current slip.');
      }
      words = [...draft, move.word.trim()];
      if (words.length < 3) { game.drafts.set(id, words); return; }
    }
    if (!Array.isArray(words) || words.length !== 3 ||
        words.some(word => typeof word !== 'string' || !word.trim() || word.length > 80)) {
      throw new Error('Write a word or phrase on each of the three slips.');
    }
    const firstSlot = game.players.findIndex(player => player.id === id) * 3;
    const slips = words.map((word, index) => ({ id: randomUUID(), text: word.trim(), slot: firstSlot + index }));
    game.drafts.delete(id);
    game.submissions.set(id, slips);
    if (game.submissions.size === game.players.length) {
      game.slips = [...game.submissions.values()].flat();
      shuffle(game);
      game.activity++;
    }
  } else if (move.type === 'start') {
    game.phase = 'turn';
    game.activity++;
  } else if (move.type === 'correct') {
    game.scoreSlots[game.team].push(game.bowl.shift().slot);
    game.scores[game.round][game.team]++;
    if (!game.bowl.length) {
      game.team = 1 - game.team;
      game.finished = game.round + 1 === game.options.rounds;
      game.phase = game.finished ? 'finished' : 'summary';
      game.activity++;
    }
  } else {
    game.round++;
    shuffle(game);
    game.activity++;
  }
}

export function turnClock(game) {
  if (game.phase === 'shuffle') return { kind: 'shuffle', duration: game.round === 0 ? 2400 : 1500, playerIds: [] };
  if (game.phase === 'turn') return { kind: 'clue', duration: game.options.turnSeconds * 1000, playerIds: [game.players[game.actor].id] };
  return null;
}

export function expireTurn(game) {
  if (game.phase === 'turn') {
    game.bowl.push(game.bowl.shift());
    game.team = 1 - game.team;
  } else if (game.phase !== 'shuffle') return;
  nextTurn(game);
  game.activity++;
}

export function gameView(game, id) {
  const legal = legalActions(game, id);
  const deposited = Object.fromEntries(game.players.map(player=>[
    player.id, Math.max(game.submissions.get(player.id)?.length ?? 0, game.drafts.get(player.id)?.length ?? 0, game.botDrafts.get(player.id)?.length ?? 0)
  ]));
  const held = game.phase === 'turn' ? game.bowl[0] : null;
  const bowlSlots = game.phase === 'writing'
    ? game.players.flatMap((player,index) => Array.from({length:deposited[player.id]}, (_,slot) => index * 3 + slot))
    : game.bowl.slice(held ? 1 : 0).map(slip => slip.slot).sort((a,b) => a-b);
  return {
    id: game.id, roundCount: game.options.rounds, phase: game.phase, activity: game.activity, round: game.round,
    players: game.players, team: game.team,
    actorId: ['ready', 'turn'].includes(game.phase) ? game.players[game.actor].id : null,
    submittedIds: [...game.submissions.keys()], remaining: game.bowl.length,
    deposited, bowlSlots, heldSlot: held?.slot, scoreSlots: game.scoreSlots,
    botWritten: Object.fromEntries([...game.botDrafts].map(([id, words]) => [id, words.length])),
    scores: game.scores, finished: game.finished, legal,
    clue: held && legal.some(action => action.type === 'correct') ? {id:held.id,text:held.text} : undefined
  };
}
