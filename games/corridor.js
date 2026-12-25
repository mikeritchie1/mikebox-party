import { randomUUID } from 'node:crypto';

﻿export const DEFAULT_OPTIONS = Object.freeze({ turnSeconds: null, startingWalls: 10 });
export const wallsFor = players => players >= 4 ? 5 : players === 3 ? 6 : 10;
export const deckSizeFor = () => null;

export function validateOptions({ turnSeconds, startingWalls }) {
  if (![null, 15, 30, 45, 60].includes(turnSeconds)) throw new Error('Choose a valid turn time.');
  if (!Number.isInteger(startingWalls) || startingWalls < 0 || startingWalls > 20) {
    throw new Error('Choose between 0 and 20 walls per player.');
  }
  return { turnSeconds, startingWalls };
}

const sideNames = ['south', 'west', 'north', 'east'];
const starts = [[8, 4], [4, 0], [0, 4], [4, 8]];
const directions = [[-1, 0], [0, 1], [1, 0], [0, -1]];
const idOf = (row, col) => row * 9 + col;
const inBoard = (row, col) => row >= 0 && row < 9 && col >= 0 && col < 9;
const onGoal = (p, row, col) => [row === 0, col === 8, row === 8, col === 0][p.side];
const edge = (a, b) => Math.min(a, b) * 81 + Math.max(a, b);

export function createGame(seats, random = n => Math.floor(Math.random() * n), options = {}) {
  if (seats.length < 2 || seats.length > 4) throw new Error('Corridor needs two to four players.');
  const settings = validateOptions({ turnSeconds: null, startingWalls: wallsFor(seats.length), ...options });
  const sides = seats.length === 2 ? [0, 2] : seats.length === 3 ? [0, 1, 2] : [0, 1, 2, 3];
  const players = [...seats].sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0)).map((p, i) => ({
    id: p.id, name: p.name, side: sides[i], row: starts[sides[i]][0], col: starts[sides[i]][1],
    walls: settings.startingWalls
  }));
  return { id: randomUUID(), options: settings, players, walls: [], actor: random(players.length),
    activity: 0, finished: false, winner: null, winners: [] };
}

function wallEdges(wall) {
  const { row, col, orientation } = wall;
  const a = idOf(row, col), b = idOf(row + 1, col + 1);
  return orientation === 'horizontal' ? [edge(a, a + 9), edge(b - 9, b)] : [edge(a, a + 1), edge(b - 1, b)];
}

function canStep(blocked, row, col, nextRow, nextCol) {
  return inBoard(nextRow, nextCol) && !blocked.has(edge(idOf(row, col), idOf(nextRow, nextCol)));
}

function pawnMoves(game, player, blocked) {
  const occupied = new Set(game.players.map(p => idOf(p.row, p.col)));
  const result = new Map();
  const add = (row, col) => result.set(idOf(row, col), { type: 'advance', row, col });
  for (const [dr, dc] of directions) {
    const row = player.row + dr, col = player.col + dc;
    if (!canStep(blocked, player.row, player.col, row, col)) continue;
    if (!occupied.has(idOf(row, col))) { add(row, col); continue; }
    if (canStep(blocked, row, col, row + dr, col + dc) && !occupied.has(idOf(row + dr, col + dc))) {
      add(row + dr, col + dc);
      continue;
    }
    for (const sign of [-1, 1]) {
      const r = row + sign * dc, c = col + sign * dr;
      if (canStep(blocked, row, col, r, c) && !occupied.has(idOf(r, c))) add(r, c);
    }
  }
  return [...result.values()];
}

function distance(player, blocked, startRow = player.row, startCol = player.col) {
  const queue = [[startRow, startCol, 0]], seen = new Set([idOf(startRow, startCol)]);
  for (let i = 0; i < queue.length; i++) {
    const [row, col, steps] = queue[i];
    if (onGoal(player, row, col)) return steps;
    for (const [dr, dc] of directions) {
      const r = row + dr, c = col + dc, key = idOf(r, c);
      if (!seen.has(key) && canStep(blocked, row, col, r, c)) {
        seen.add(key);
        queue.push([r, c, steps + 1]);
      }
    }
  }
  return Infinity;
}

export function legalActions(game, id) {
  const player = game.players[game.actor];
  if (game.finished || player.id !== id) return [];
  const blocked = new Set(game.walls.flatMap(wallEdges));
  const moves = pawnMoves(game, player, blocked);
  if (!player.walls) return moves.length ? moves : [{ type: 'pass' }];
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    if (game.walls.some(w => w.row === row && w.col === col)) continue;
    for (const orientation of ['horizontal', 'vertical']) {
      const wall = { type: 'wall', row, col, orientation }, edges = wallEdges(wall);
      if (edges.some(e => blocked.has(e))) continue;
      edges.forEach(e => blocked.add(e));
      if (game.players.every(p => Number.isFinite(distance(p, blocked)))) moves.push(wall);
      edges.forEach(e => blocked.delete(e));
    }
  }
  return moves.length ? moves : [{ type: 'pass' }];
}

export function act(game, id, action) {
  const move = legalActions(game, id).find(m => m.type === action?.type && m.row === action.row &&
    m.col === action.col && m.orientation === action.orientation);
  if (!move) throw new Error('Choose a highlighted square or an available wall position.');
  const p = game.players[game.actor];
  if (move.type === 'wall') {
    const { row, col, orientation } = move;
    game.walls.push({ row, col, orientation, playerId: id });
    p.walls--;
  } else if (move.type === 'advance') {
    p.row = move.row;
    p.col = move.col;
    if (onGoal(p, p.row, p.col)) {
      game.finished = true;
      game.winner = id;
      game.winners = [id];
    }
  }
  game.activity++;
  game.lastAction = { type: move.type, activity: game.activity };
  if (!game.finished) game.actor = (game.actor + 1) % game.players.length;
  return game;
}

export function botAction(game, id) {
  const p = game.players[game.actor], blocked = new Set(game.walls.flatMap(wallEdges));
  const legal = legalActions(game, id);
  const advances = legal.filter(m => m.type === 'advance');
  advances.sort((a, b) => distance(p, blocked, a.row, a.col) - distance(p, blocked, b.row, b.col));
  const best = advances[0];
  if (best && onGoal(p, best.row, best.col)) return best;
  const rivals = game.players.filter(q => q !== p);
  const rivalRoutes = rivals.map(q => distance(q, blocked));
  const ownRoute = distance(p, blocked);
  let bestWall, score = 1;
  for (const wall of legal.filter(m => m.type === 'wall')) {
    const next = new Set([...blocked, ...wallEdges(wall)]);
    const gain = Math.max(...rivals.map((q, i) => rivalRoutes[i] <= ownRoute ? distance(q, next) - rivalRoutes[i] : 0))
      - (distance(p, next) - ownRoute);
    if (gain > score) { score = gain; bestWall = wall; }
  }
  return bestWall || best || legal[0];
}

export function turnClock(game) {
  if (game.finished || game.options.turnSeconds === null) return null;
  return { kind: 'turn', duration: game.options.turnSeconds * 1000, playerIds: [game.players[game.actor].id] };
}

export function expireTurn(game) {
  if (game.finished) return game;
  game.actor = (game.actor + 1) % game.players.length;
  game.activity++;
  return game;
}

export function gameView(game, id) {
  const { players, walls, actor, activity, finished, winner, winners } = game;
  return { id: game.id, players: players.map(p => ({ ...p, sideName: sideNames[p.side] })), walls, activity,
    actorId: players[actor].id, lastAction: game.lastAction, finished, winner, winners, legal: legalActions(game, id) };
}
