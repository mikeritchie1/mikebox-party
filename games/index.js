import * as durak from '../game.js';
import * as drawing from './drawing.js';
import * as pandemic from './pandemic.js';
import * as loveLetter from './love-letter.js';
import * as shithead from './shithead.js';
import * as corridor from './corridor.js';
import * as calendar from './calendar.js';
import * as deadDrop from './dead-drop.js';
import * as cardTable from './card-table.js';
import * as rewind from './rewind.js';

// Each game owns its engine. Rooms, sessions, profiles and the lobby stay shared.
export const games = {
  rewind:{id:'rewind',title:'Hitster',symbol:'♫',minimumPlayers:2,maxPlayers:5,...rewind,defaults:rewind.DEFAULT_OPTIONS},
  durak: {id:'durak',title:'Durak',symbol:'♠',minimumPlayers:2,...durak,
    defaults:durak.DEFAULT_OPTIONS,
    canDeal:(players,options)=>options.startingHand*players.length<=durak.deckSizeFor(players.length,options),
    validateOptions(data){const decks=data.decks??1,turnSeconds=data.turnSeconds===undefined?30:data.turnSeconds;if(![null,15,30,45,60].includes(turnSeconds))throw new Error('Choose a valid turn time.');if(![1,2].includes(decks))throw new Error('Choose one or two decks.');if(typeof data.jokers!=='boolean'||!['neighbors','everyone'].includes(data.attackMode)||!Number.isInteger(data.startingHand)||data.startingHand<1||data.startingHand>54*decks)throw new Error('Choose valid game options.');return {jokers:data.jokers,attackMode:data.attackMode,startingHand:data.startingHand,decks,turnSeconds};}},
  siegefall:{id:'siegefall',title:'Siegefall',minimumPlayers:1,maxPlayers:8,defaults:{worldId:null},
    canDeal:(_players,options)=>Boolean(options.worldId),deckSizeFor:()=>null},
  drawing: {id:'drawing',title:'Drawing Game',symbol:'✎',minimumPlayers:2,...drawing,defaults:drawing.DEFAULT_OPTIONS,canDeal:()=>true,deckSizeFor:()=>null},
  'love-letter':{id:'love-letter',title:'Love Letter',symbol:'\u2665',minimumPlayers:2,maxPlayers:4,...loveLetter,defaults:loveLetter.DEFAULT_OPTIONS,canDeal:()=>true},
  pandemic:{id:'pandemic',title:'Pandemic',symbol:'✚',minimumPlayers:2,maxPlayers:4,...pandemic,defaults:pandemic.DEFAULT_OPTIONS,canDeal:()=>true},
  shithead:{id:'shithead',title:'Shithead',symbol:'♠',minimumPlayers:2,...shithead,defaults:shithead.DEFAULT_OPTIONS},
  corridor:{id:'corridor',title:'Quoridor',symbol:'\u25a6',minimumPlayers:2,maxPlayers:4,...corridor,defaults:corridor.DEFAULT_OPTIONS,canDeal:()=>true},
  calendar:{id:'calendar',title:'Colander',symbol:'\u25a4',minimumPlayers:4,...calendar,defaults:calendar.DEFAULT_OPTIONS},
  'dead-drop':{id:'dead-drop',title:'Codenames',symbol:'✉',minimumPlayers:4,...deadDrop,defaults:deadDrop.DEFAULT_OPTIONS},
  'card-table': {id:'card-table',title:'Slay the Spire',comingSoon:true,symbol:'\u2666',minimumPlayers:2,...cardTable,defaults:cardTable.DEFAULT_OPTIONS}
};
export function getGame(id='durak') { if(!Object.hasOwn(games,id))throw new Error('Unknown game.');return games[id]; }
export const catalog=Object.values(games).map(({id,title,symbol,minimumPlayers,maxPlayers=8,comingSoon})=>({id,title,symbol,minimumPlayers,maxPlayers,comingSoon}));
catalog.push({id:'werewolf',title:'One Night Ultimate Werewolf',entryOnly:true,comingSoon:true});
