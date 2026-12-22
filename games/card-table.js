import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';

const cards = JSON.parse(readFileSync(new URL('../public/games/card-table/deck.json', import.meta.url), 'utf8'));
export const DEFAULT_OPTIONS = { startingHand: 5 };
export const MAX_STARTING_HAND = 12;

export function validateOptions({ startingHand }) {
  if (!Number.isInteger(startingHand) || startingHand < 1 || startingHand > MAX_STARTING_HAND) {
    throw new Error(`Choose between 1 and ${MAX_STARTING_HAND} cards per player.`);
  }
  return { startingHand };
}

export const deckSizeFor = () => cards.length;
export const canDeal = (players, { startingHand }) => players.length * startingHand <= cards.length;
export const turnClock = () => null;
// The table is free play, so automated seats hold cards without playing them.
export const legalActions = () => [];

export function createGame(seats, random = randomInt, options = DEFAULT_OPTIONS) {
  if (seats.length < 2 || seats.length > 8) throw new Error('Card Table needs 2–8 players.');
  const { startingHand } = validateOptions(options);
  if (!canDeal(seats, options)) throw new Error('There are too few cards for this deal.');

  const deck = [...cards];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }

  const players = seats.map(({ id, name }) => ({ id, name, hand: deck.splice(-startingHand) }));
  return { players, deck, table: [] };
}

export function act(game, id, { type, cardId }) {
  const player = game.players.find(seat => seat.id === id);
  if (!player) throw new Error('Only seated players can move cards.');

  switch (type) {
    case 'draw':
      if (!game.deck.length) throw new Error('The deck is empty.');
      player.hand.push(game.deck.pop());
      return;
    case 'play': {
      const index = player.hand.findIndex(card => card.id === cardId);
      if (index === -1) throw new Error('Choose a card from your hand.');
      const [card] = player.hand.splice(index, 1);
      game.table.unshift({ card, playerId: id });
      return;
    }
    case 'take-back': {
      const index = game.table.findIndex(entry => entry.playerId === id && entry.card.id === cardId);
      if (index === -1) throw new Error('You can only take back a card you played.');
      const [entry] = game.table.splice(index, 1);
      player.hand.push(entry.card);
      return;
    }
    default:
      throw new Error('Unknown card move.');
  }
}

export function gameView(game, id) {
  const player = game.players.find(seat => seat.id === id);
  return {
    hand: player?.hand ?? [],
    handCounts: Object.fromEntries(game.players.map(seat => [seat.id, seat.hand.length])),
    deckCount: game.deck.length,
    table: game.table,
  };
}
