import {randomInt,randomUUID} from 'node:crypto';
import {makeDeck,rankLabel} from '../game.js';

export const DEFAULT_OPTIONS=Object.freeze({startingHand:null,winCondition:'first-out',decks:1,turnSeconds:'default'});
export const deckSizeFor=(_players,options={})=>52*(options.decks??1);
export const maximumHand=(players,decks=1)=>Math.max(0,Math.floor(52*decks/players)-6);
export function validateOptions(data){
  const decks=data.decks??1;if(![1,2].includes(decks))throw new Error('Choose one or two decks.');
  if(data.startingHand!==null&&(!Number.isInteger(data.startingHand)||data.startingHand<0||data.startingHand>maximumHand(2,decks)))throw new Error(`Choose Auto or 0-${maximumHand(2,decks)} cards in hand.`);
  const winCondition=data.winCondition??DEFAULT_OPTIONS.winCondition;
  if(!['first-out','last-out'].includes(winCondition))throw new Error('Choose first out wins or last player loses.');
  const turnSeconds=data.turnSeconds===undefined?'default':data.turnSeconds;
  if(!['default',null,15,30,45,60].includes(turnSeconds))throw new Error('Choose a valid turn time.');
  return {startingHand:data.startingHand,winCondition,decks,turnSeconds};
}
export const canDeal=(players,options)=>options.startingHand===null||(6+options.startingHand)*players.length<=deckSizeFor(players.length,options);
export function createGame(seats,random=randomInt,settings={}){
  if(seats.length<2||seats.length>8)throw new Error('Shithead needs 2–8 players.');
  const options=validateOptions({...DEFAULT_OPTIONS,...settings});
  if(!canDeal(seats,options))throw new Error('Not enough cards. Reduce the starting hand or choose Auto.');
  const deck=makeDeck(true,false,options.decks);
  for(let i=deck.length-1;i>0;i--){const j=random(i+1);[deck[i],deck[j]]=[deck[j],deck[i]];}
  const players=seats.map(({id,name})=>({id,name,hand:[],faceUp:[],faceDown:[],out:false,ready:false}));
  const handSize=options.startingHand??maximumHand(seats.length,options.decks);
  const openingCards=[];
  for(const [zone,count] of [['faceDown',3],['faceUp',3],['hand',handSize]]) {
    for(let slot=0;slot<count;slot++)for(const player of players){
      const card=deck.shift();player[zone].push(card);
      openingCards.push({playerId:player.id,zone,slot,cardId:card.id});
    }
  }
  const g={id:randomUUID(),players,options,handSize,openingCards,unused:deck,pile:[],burned:[],actor:random(players.length),activity:0,finished:false,phase:'planning',acePair:null,winners:[],winner:null,loser:null,log:[],lastPlay:null};
  note(g,'Planning: swap hand and face-up cards, then mark yourself ready.');
  return g;
}
function note(g,text){g.log=[text,...g.log].slice(0,8);}
export function effectiveCard(g){return g.pile.findLast(c=>c.rank!==5)||null;}
export function playable(g,card){
  if([2,5,10].includes(card.rank))return true;
  if(g.acePair)return card.rank===14;
  const top=effectiveCard(g);
  return !top||(top.rank===7?card.rank<=7:card.rank>=top.rank);
}
function source(p){return p.hand.length?'hand':p.faceUp.length?'faceUp':'faceDown';}
function nextActive(g,from,except=-1){
  for(let n=1;n<=g.players.length;n++){const i=(from+n)%g.players.length;if(!g.players[i].out&&i!==except)return i;}
  return -1;
}
function checkFinished(g){
  for(const candidate of g.players)if(!candidate.out&&!candidate.hand.length&&!candidate.faceUp.length&&!candidate.faceDown.length){candidate.out=true;g.winners.push(candidate.id);note(g,`${candidate.name} is out — all cards cleared!`);}
  if(g.options.winCondition==='first-out'&&g.winners.length){g.finished=true;g.phase='finished';g.actor=-1;g.winner=g.winners[0];note(g,`${g.players.find(p=>p.id===g.winner).name} wins!`);return true;}
  const remaining=g.players.filter(p=>!p.out);
  if(remaining.length<=1){g.finished=true;g.phase='finished';g.actor=-1;g.loser=remaining[0]?.id||null;note(g,remaining.length?`${remaining[0].name} is the Shithead!`:'Everyone is out!');return true;}
  return false;
}
function settle(g,index,again=false){
  const p=g.players[index];
  if(checkFinished(g))return;
  g.actor=again&&!p.out?index:nextActive(g,index);
}
function finishPlanning(g){g.players.forEach(p=>{p.ready=true;});g.phase='play';g.activity++;note(g,`${g.players[g.actor].name} starts.`);return g;}
export function legalActions(g,id){
  if(g.phase==='planning'){
    const player=g.players.find(p=>p.id===id);if(!player)return [];
    if(player.ready)return [{type:'unready'}];
    return [{type:'ready'},...player.hand.flatMap(c=>player.faceUp.map(up=>({type:'swap',handId:c.id,faceUpId:up.id})))];
  }
  const p=g.players[g.actor];
  if(g.finished||!p||p.id!==id)return [];
  if(g.phase==='ace-target')return g.players.filter(other=>other.id!==id&&!other.out).map(other=>({type:'target',targetId:other.id}));
  const zone=source(p),actions=[];
  if(zone==='faceDown')p.faceDown.forEach((_,slot)=>actions.push({type:'flip',slot}));
  else{
    const groups=new Map();
    for(const c of p[zone])if(playable(g,c)){const group=groups.get(c.rank)||[];group.push(c.id);groups.set(c.rank,group);}
    for(const ids of groups.values()){
      for(const id of ids)actions.push({type:'play',cardIds:[id]});
      if(ids.length>1)actions.push({type:'play',cardIds:ids});
    }
  }
  if(g.pile.length)actions.push({type:'take'});
  return actions;
}
export function act(g,id,action){
  if(!action||typeof action!=='object')throw new Error('Choose a move.');
  if(g.phase==='planning'){
    const player=g.players.find(p=>p.id===id);
    if(!player)throw new Error('You are not seated.');
    if(action.type==='unready'&&player.ready){player.ready=false;g.activity++;return g;}
    if(player.ready)throw new Error('Unready before changing cards.');
    if(action.type==='ready'){player.ready=true;g.activity++;return g.players.every(p=>p.ready)?finishPlanning(g):g;}
    if(action.type!=='swap')throw new Error('Swap cards or mark yourself ready first.');
    const handIndex=player.hand.findIndex(c=>c.id===action.handId),upIndex=player.faceUp.findIndex(c=>c.id===action.faceUpId);
    if(handIndex<0||upIndex<0)throw new Error('Choose one card from your hand and one of your face-up cards.');
    [player.hand[handIndex],player.faceUp[upIndex]]=[player.faceUp[upIndex],player.hand[handIndex]];g.activity++;return g;
  }
  const p=g.players[g.actor],index=g.actor;
  if(g.finished||!p||p.id!==id)throw new Error('Wait for your turn.');
  if(g.phase==='ace-target'){
    const target=g.players.findIndex(other=>other.id===action.targetId&&!other.out&&other.id!==id);
    if(action.type!=='target'||target<0)throw new Error('Choose another player for your ace.');
    g.acePair=[index,target];g.actor=target;g.phase='play';g.activity++;note(g,`${p.name} sends the ace to ${g.players[target].name}.`);return g;
  }
  const zone=source(p);
  if(action.type==='take'){
    if(!g.pile.length)throw new Error('The pile is empty.');
    const count=g.pile.length;p.hand.push(...g.pile);g.pile=[];g.lastPlay={playerId:id,type:'take',count};
    note(g,`${p.name} picks up ${count} cards.`);g.activity++;g.acePair=null;settle(g,index);return g;
  }
  let cards;
  if(action.type==='flip'){
    if(zone!=='faceDown'||!Number.isInteger(action.slot)||action.slot<0||action.slot>=p.faceDown.length)throw new Error('Clear your hand and face-up cards before choosing a face-down card.');
    cards=[p.faceDown[action.slot]];
  }else if(action.type==='play'){
    if(zone==='faceDown'||!Array.isArray(action.cardIds)||!action.cardIds.length||action.cardIds.length>4*(g.options.decks??1)||new Set(action.cardIds).size!==action.cardIds.length)throw new Error('Select one or more cards of the same rank.');
    cards=action.cardIds.map(id=>p[zone].find(c=>c.id===id));
    if(cards.some(c=>!c)||cards.some(c=>c.rank!==cards[0].rank))throw new Error('Play cards of the same rank from your current cards.');
    if(!playable(g,cards[0]))throw new Error('That rank cannot be played on this pile.');
  }else throw new Error('Choose a valid move.');
  const valid=playable(g,cards[0]);
  if(zone==='faceDown')p.faceDown.splice(action.slot,1);
  else p[zone]=p[zone].filter(c=>!action.cardIds.includes(c.id));
  g.activity++;g.lastPlay={playerId:id,type:action.type,cards};
  if(action.type==='flip')g.lastPlay.slot=action.slot;
  if(!valid){
    p.hand.push(...g.pile,...cards);g.pile=[];g.lastPlay.failed=true;
    note(g,`${p.name} flips ${rankLabel(cards[0].rank)} and picks up the pile, including the flipped card.`);
    g.acePair=null;settle(g,index);return g;
  }
  g.pile.push(...cards);
  note(g,`${p.name} plays ${cards.length>1?`${cards.length} × `:''}${rankLabel(cards[0].rank)}.`);
  const burn=cards[0].rank===10||(g.pile.length>=4&&g.pile.slice(-4).every(c=>c.rank===cards[0].rank));
  if(burn){g.burned.push(...g.pile);g.pile=[];g.lastPlay.burned=true;g.acePair=null;note(g,`${p.name} burns the pile and leads again.`);}
  else if(g.acePair&&[5,14].includes(cards[0].rank)){
    const other=g.acePair.find(i=>i!==index);
    if(checkFinished(g))return g;
    g.actor=g.players[other].out?nextActive(g,other,index):other;
    if(g.players[other].out)g.acePair=[index,g.actor];
    note(g,`${p.name} sends the ace ${g.players[other].out?'on':'back'} to ${g.players[g.actor].name}.`);return g;
  }else if(cards[0].rank===14){if(!checkFinished(g))g.phase='ace-target';return g;}
  else if(cards[0].rank===2)g.acePair=null;
  settle(g,index,burn);return g;
}
export function botAction(g,id=g.players[g.actor]?.id){
  if(g.phase==='planning')return legalActions(g,id).find(a=>a.type==='ready')||null;
  const actions=legalActions(g,id),p=g.players[g.actor];
  if(!actions.length)return null;
  // Alternate decisions on repeated public positions so practice bots avoid pickup loops.
  const key=JSON.stringify([id,g.phase,g.acePair,g.pile.map(c=>c.id),p.hand.map(c=>c.id).sort(),p.faceUp.map(c=>c.id),g.players.map(p=>[p.hand.length,p.faceUp.length,p.faceDown.length,p.out])]);
  g.botVisits??=new Map();const visits=(g.botVisits.get(key)||0)+1;g.botVisits.set(key,visits);
  if(g.botVisits.size>4096)g.botVisits.clear();
  if(visits>1&&actions.length>1)return actions[(visits-2)%actions.length];
  if(g.phase==='ace-target')return actions[0];
  const zone=source(p);
  if(zone==='faceDown')return actions.find(a=>a.type==='flip')||actions.find(a=>a.type==='take');
  const plays=actions.filter(a=>a.type==='play');
  // Prefer shedding matching cards; preserve reset/burn cards where possible.
  const value=a=>{const rank=p[zone].find(c=>c.id===a.cardIds[0]).rank;return ([2,5,10].includes(rank)?20:rank)-a.cardIds.length*2;};
  plays.sort((a,b)=>value(a)-value(b));
  return plays[0]||actions.find(a=>a.type==='take');
}
export const turnClock=g=>g.finished||g.options.turnSeconds===null?null:g.phase==='planning'?{duration:45000,playerIds:g.players.filter(p=>!p.ready).map(p=>p.id),kind:'planning'}:{duration:typeof g.options.turnSeconds==='number'?g.options.turnSeconds*1000:20000,playerIds:[g.players[g.actor].id],kind:'play'};
export function expireTurn(g){
  if(g.finished)return g;
  if(g.phase==='planning')return finishPlanning(g);
  const id=g.players[g.actor].id;
  // A missed turn takes the pile; an empty pile must be opened to keep play moving.
  return act(g,id,g.phase!=='ace-target'&&g.pile.length?{type:'take'}:botAction(g,id));
}
export function gameView(g,id){
  const own=g.players.find(p=>p.id===id);
  return {id:g.id,activity:g.activity,openingCards:(g.openingCards||[]).map(({playerId,zone,slot,cardId})=>({playerId,zone,slot,...(zone==='faceUp'||zone==='hand'&&playerId===id?{cardId}:{})})),players:g.players.map(p=>({id:p.id,name:p.name,count:p.hand.length,faceUp:p.faceUp,faceDownCount:p.faceDown.length,out:p.out,ready:p.ready})),hand:own?[...own.hand].sort((a,b)=>a.rank-b.rank||a.suit.localeCompare(b.suit)):[],source:own?source(own):null,pile:g.pile,effective:effectiveCard(g),acePair:g.acePair?.map(i=>g.players[i].id)||null,burnedCount:g.burned.length,unusedCount:g.unused.length,handSize:g.handSize,actorId:g.players[g.actor]?.id||null,finished:g.finished,phase:g.phase,winCondition:g.options.winCondition,winner:g.winner,winners:g.winners,loser:g.loser,log:g.log,lastPlay:g.lastPlay,legal:legalActions(g,id)};
}
