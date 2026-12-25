import { test } from 'node:test';
import assert from 'node:assert/strict';
import { act, botAction, createGame, expireTurn, gameView, legalActions, turnClock, wallsFor } from '../games/corridor.js';

const match = (n = 2, options) => createGame(Array.from({ length: n }, (_, i) => ({ id: String(i), name: 'Player ' + i })), () => 0, options);
const move = (row, col) => ({ type: 'advance', row, col });
const wall = (row, col, orientation = 'horizontal') => ({ type: 'wall', row, col, orientation });

test('Corridor assigns different sides and the correct wall supplies for each player count', () => {
  for (const [n, count] of [[2, 10], [3, 6], [4, 5]]) {
    const g = match(n);
    assert.equal(g.players[0].walls, count);
    assert.equal(new Set(g.players.map(p => p.side)).size, n);
    assert.equal(wallsFor(n), count);
    assert.equal(turnClock(g), null);
    assert.deepEqual(gameView(g, null).legal, []);
  }
  assert.deepEqual(match().players.map(p => p.row), [8, 0]);
  const timed = match(3, { turnSeconds: 15, startingWalls: 3 });
  assert.equal(turnClock(timed).duration, 15000);
  expireTurn(timed);
  assert.equal(turnClock(timed).playerIds[0], '1');
});

test('Corridor jumps over a pawn, or goes diagonally when the landing is blocked', () => {
  const g = match(2, { startingWalls: 0 });
  Object.assign(g.players[0], { row: 4, col: 4 });
  Object.assign(g.players[1], { row: 3, col: 4 });
  assert.ok(legalActions(g, '0').some(m => m.row === 2 && m.col === 4));
  assert.ok(!legalActions(g, '0').some(m => m.row === 3 && m.col === 5));
  g.walls.push(wall(2, 4));
  assert.ok(legalActions(g, '0').some(m => m.row === 3 && m.col === 5));
  assert.ok(!legalActions(g, '0').some(m => m.row === 2 && m.col === 4));
});

test('Corridor rejects overlaps, crossings and walls that cut off a goal', () => {
  const g = match();
  act(g, '0', wall(7, 0));
  assert.throws(() => act(g, '1', wall(7, 0, 'vertical')));
  assert.throws(() => act(g, '1', wall(7, 1)));
  // The vertical wall at column 7 isolates the open end of the bottom row.
  Object.assign(g.players[0], { row: 8, col: 7 });
  g.walls = [wall(7, 0), wall(7, 2), wall(7, 4), wall(7, 7, 'vertical')];
  assert.throws(() => act(g, '1', wall(7, 6)));
  assert.equal(g.players[1].walls, 10);
});

test('Corridor ends at the opposite edge and bots take an immediate win', () => {
  const g = match();
  Object.assign(g.players[0], { row: 1, col: 3 });
  assert.deepEqual(botAction(g, '0'), move(0, 3));
  act(g, '0', move(0, 3));
  assert.equal(g.winner, '0');
  assert.deepEqual(legalActions(g, '0'), []);
});
