import { randomInt, randomUUID } from 'node:crypto';

export const DEFAULT_OPTIONS = Object.freeze({});
export const validateOptions = () => ({});
export const deckSizeFor = () => null;
export const canDeal = players => players.length >= 4 && players.length <= 8 && players.every(player => !player.bot);

export function createGame(seats, random = randomInt) {
  if (!canDeal(seats)) throw new Error('Calendar needs four to eight human players.');
  const players = seats.map(({ id, name }, index) => ({ id, name, team: index % 2 }));
  return {
    id: randomUUID(), players, random, actor: 0, team: 0, nextSeats: [0, 0],
    round: 0, scores: [[0, 0], [0, 0], [0, 0]], submissions: new Map(),
    slips: [], bowl: [], phase: 'writing', activity: 0, finished: false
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
  for (let index = game.bowl.length - 1; index > 0; index--) {
    const other = game.random(index + 1);
    [game.bowl[index], game.bowl[other]] = [game.bowl[other], game.bowl[index]];
  }
  game.phase = 'shuffle';
}

export function legalActions(game, id) {
  if (!game.players.some(player => player.id === id)) return [];
  if (game.phase === 'writing' && !game.submissions.has(id)) return [{ type: 'submit' }];
  if (game.phase === 'summary') return [{ type: 'next-round' }];
  if (id !== game.players[game.actor].id) return [];
  if (game.phase === 'ready') return [{ type: 'start' }];
  if (game.phase === 'turn') return [{ type: 'correct', slipId: game.bowl[0].id }];
  return [];
}

export function act(game, id, move, { hostId, connectedIds } = {}) {
  if (move.gameId !== game.id) throw new Error('The Calendar game has changed.');
  if (move.type === 'skip-offline' && move.activity === game.activity && game.phase === 'ready' && id === hostId &&
      connectedIds && !connectedIds.includes(game.players[game.actor].id)) {
    game.team = 1 - game.team;
    nextTurn(game);
    game.activity++;
    return;
  }
  if (!legalActions(game, id).some(action => action.type === move.type && action.slipId === move.slipId) ||
      move.activity !== game.activity && move.type !== 'submit') throw new Error('That Calendar action is unavailable.');
  if (move.type === 'submit') {
    if (!Array.isArray(move.words) || move.words.length !== 3 ||
        move.words.some(word => typeof word !== 'string' || !word.trim() || word.length > 80)) {
      throw new Error('Write a word or phrase on each of the three slips.');
    }
    const slips = move.words.map(word => ({ id: randomUUID(), text: word.trim() }));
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
    game.bowl.shift();
    game.scores[game.round][game.team]++;
    if (!game.bowl.length) {
      game.team = 1 - game.team;
      game.finished = game.round === 2;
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
  if (game.phase === 'turn') return { kind: 'clue', duration: 30000, playerIds: [game.players[game.actor].id] };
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
  return {
    id: game.id, phase: game.phase, activity: game.activity, round: game.round,
    players: game.players, team: game.team,
    actorId: ['ready', 'turn'].includes(game.phase) ? game.players[game.actor].id : null,
    submittedIds: [...game.submissions.keys()], remaining: game.bowl.length,
    scores: game.scores, finished: game.finished, legal,
    clue: legal.some(action => action.type === 'correct') ? game.bowl[0] : undefined
  };
}
