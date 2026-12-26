import {randomInt,randomUUID} from 'node:crypto';
import { CARD_MOTION_SCALE } from '../game.js';
export const TOKEN_TARGETS=Object.freeze([1,3,5,10]);
export const DEFAULT_OPTIONS=Object.freeze({targetScore:5,turnSeconds:30});
const TARGETED_CARDS=[1,2,3,5,6];
const EFFECT_DURATION={2:5200,3:4200,4:1900,6:2700};
export const CHARACTERS=Object.freeze([
 {value:1,name:'Guard',count:5,effect:'Guess another player\'s character. You cannot guess Guard.'},
 {value:2,name:'Priest',count:2,effect:'Privately see another player\'s card.'},
 {value:3,name:'Baron',count:2,effect:'Compare cards privately. The lower card is eliminated.'},
 {value:4,name:'Handmaid',count:2,effect:'Protection from other players until your next turn.'},
 {value:5,name:'Prince',count:2,effect:'Make any player discard their card and draw a replacement.'},
 {value:6,name:'King',count:1,effect:'Exchange your remaining card with another player.'},
 {value:7,name:'Countess',count:1,effect:'Must be played when your other card is a King or Prince.'},
 {value:8,name:'Princess',count:1,effect:'Playing or discarding the Princess eliminates you.'},
]);
export const deckSizeFor=()=>16;
export function validateOptions(data={}){const targetScore=data.targetScore??DEFAULT_OPTIONS.targetScore,turnSeconds=data.turnSeconds===undefined?30:data.turnSeconds;if(!TOKEN_TARGETS.includes(targetScore))throw new Error('Choose 1, 3, 5 or 10 tokens to win.');if(![null,15,30,45,60].includes(turnSeconds))throw new Error('Choose a valid turn time.');return {targetScore,turnSeconds};}
export const makeDeck=()=>CHARACTERS.flatMap(c=>Array.from({length:c.count},(_,i)=>({id:`ll-${c.value}-${i}`,value:c.value,name:c.name})));
const note=(g,text)=>{g.log=[text,...g.log].slice(0,10);};
const draw=(g,p,c)=>{if(c){p.hand.push(c);g.drawEvents.push({playerId:p.id,cardId:c.id});g.drawSequence++;}};
function beginTurn(g,index){g.actor=index;g.phase='play';const p=g.players[index];p.protected=false;draw(g,p,g.deck.shift());}
function startRound(g,starter,random=randomInt){
 g.round++;g.activity++;g.deck=makeDeck();for(let i=g.deck.length-1;i>0;i--){const j=random(i+1);[g.deck[i],g.deck[j]]=[g.deck[j],g.deck[i]];}
 g.reserved=g.deck.shift();g.setAside=g.players.length===2?g.deck.splice(0,3):[];g.drawEvents=[];g.lastPlay=null;g.pendingPlay=null;g.roundWinners=[];g.presentation=null;
 for(const p of g.players){p.hand=[];p.discards=[];p.out=false;p.protected=false;draw(g,p,g.deck.shift());}
 beginTurn(g,starter);note(g,`Round ${g.round}: ${g.players[starter].name} leads.`);
}
export function createGame(seats,random=randomInt,options=DEFAULT_OPTIONS){
 if(seats.length<2||seats.length>4)throw new Error('Love Letter needs 2-4 players.');
 const {targetScore,turnSeconds}=validateOptions(options);
 const g={id:randomUUID(),activity:0,players:seats.map(p=>({id:p.id,name:p.name,score:0,hand:[],discards:[],out:false,protected:false})),round:0,phase:'play',actor:0,finished:false,winners:[],roundWinners:[],targetScore,turnSeconds,log:[],drawSequence:0,drawEvents:[]};
 startRound(g,random(seats.length),random);return g;
}
function eliminate(g,p){p.discards.push(...p.hand);p.hand=[];p.out=true;p.protected=false;g.lastPlay.eliminatedId=p.id;note(g,`${p.name} is out of this round.`);}
function endRound(g){
 const active=g.players.filter(p=>!p.out),highest=Math.max(...active.map(p=>p.hand[0]?.value??-1));
 const tied=active.filter(p=>p.hand[0]?.value===highest),total=p=>p.discards.reduce((sum,c)=>sum+c.value,0),best=Math.max(...tied.map(total));
 const winners=tied.filter(p=>total(p)===best);g.roundWinners=winners.map(p=>p.id);for(const p of winners)p.score++;
 g.winners=g.players.filter(p=>p.score>=g.targetScore).map(p=>p.id);g.finished=g.winners.length>0;g.phase=g.finished?'finished':'round-over';g.actor=-1;
 g.lastPlay.roundDiscards=active.flatMap(p=>p.hand.map(c=>c.id));
 for(const p of active){p.discards.push(...p.hand);p.hand=[];}
 note(g,`${winners.map(p=>p.name).join(' and ')} ${winners.length===1?'wins':'win'} round ${g.round}.`);
}
function finishTurn(g,index){
 if(g.players.filter(p=>!p.out).length<=1||!g.deck.length){endRound(g);return;}
 for(let step=1;step<=g.players.length;step++){const next=(index+step)%g.players.length;if(!g.players[next].out){beginTurn(g,next);return;}}
}
export function legalActions(g,id){
 if(g.finished||g.presentation||g.phase==='round-over'||g.players[g.actor]?.id!==id)return [];
 const pending=g.pendingPlay;
 if(pending&&!['choose','guess'].includes(pending.stage))return [];
 const p=g.players[g.actor];
 const forced=p.hand.some(c=>c.value===7)&&p.hand.some(c=>[5,6].includes(c.value));
 return p.hand.filter(c=>(!forced||c.value===7)&&(!pending||c.id===pending.card.id)).flatMap(c=>{
  const base={type:'play',cardId:c.id};if(!TARGETED_CARDS.includes(c.value))return [base];
  const targets=g.players.filter(t=>!t.out&&(t.id===id?c.value===5:!t.protected)&&(pending?.stage!=='guess'||t.id===pending.targetId));
  if(!targets.length)return [base];
  return targets.flatMap(t=>c.value===1?CHARACTERS.filter(ch=>ch.value!==1).map(ch=>({...base,targetId:t.id,guess:ch.value})):[{...base,targetId:t.id}]);
 });
}
function validAction(g,id,a){return legalActions(g,id).some(v=>v.type===a.type&&v.cardId===a.cardId&&v.targetId===a.targetId&&v.guess===a.guess&&(v.returnIds||[]).join('|')===(a.returnIds||[]).join('|'));}
export function act(g,id,action,{hostId}={}){
 if(action?.type==='next-round'){
  if(g.phase!=='round-over'||id!==hostId)throw new Error('The host starts the next round.');
  const starter=g.players.findIndex(p=>p.id===g.roundWinners[randomInt(g.roundWinners.length)]);startRound(g,starter);return g;
 }
 if(!action||!validAction(g,id,action))throw new Error('Choose a legal card, target and effect for your turn.');
 const index=g.actor,p=g.players[index];g.activity++;g.drawEvents=[];
 const c=p.hand.find(c=>c.id===action.cardId);p.hand=p.hand.filter(h=>h.id!==c.id);p.discards.push(c);g.lastPlay={id:g.activity,round:g.round,playerId:id,card:c,targetId:action.targetId||null,guess:action.guess??null};note(g,`${p.name} plays ${c.name}.`);
 const target=g.players.find(t=>t.id===action.targetId);
 if(c.value===8)eliminate(g,p);
 else if(c.value===4)p.protected=true;
 else if(target){
  if(c.value===1&&target.hand[0].value===action.guess)eliminate(g,target);
  if(c.value===3){
   if(p.hand[0].value<target.hand[0].value)eliminate(g,p);else if(p.hand[0].value>target.hand[0].value)eliminate(g,target);
  }
  if(c.value===5){const discarded=target.hand.pop();target.discards.push(discarded);note(g,`${target.name} discards ${discarded.name}.`);if(discarded.value===8)eliminate(g,target);else {const replacement=g.deck.length?g.deck.shift():g.reserved;if(replacement===g.reserved)g.reserved=null;draw(g,target,replacement);}}
  if(c.value===6){[p.hand,target.hand]=[target.hand,p.hand];note(g,`${p.name} exchanges cards with ${target.name}.`);}
 } else if(TARGETED_CARDS.includes(c.value)){
  const shields=g.players.filter(t=>t.id!==id&&!t.out&&t.protected);
  if(shields.length){
   g.lastPlay.blockedBy=shields.map(t=>t.id);
   note(g,`Handmaid protection blocks ${p.name}'s ${c.name}.`);
  }
 }
 finishTurn(g,index);return g;
}
export function botAction(g,id=g.players[g.actor]?.id){
 const actions=legalActions(g,id);if(!actions.length)return null;
 const own=g.players.find(p=>p.id===id);
 const guesses=new Map(CHARACTERS.map(c=>[c.value,c.count]));for(const c of [...g.setAside,...g.players.flatMap(p=>p.discards),...own.hand])guesses.set(c.value,guesses.get(c.value)-1);
 return [...actions].sort((a,b)=>{
  const value=x=>own.hand.find(c=>c.id===x.cardId).value;
  return value(a)-value(b)||(a.targetId===id?1:0)-(b.targetId===id?1:0)||(guesses.get(b.guess)||0)-(guesses.get(a.guess)||0);
 })[0];
}
export function submitMove(g,id,action,context){
 if(!g.pendingPlay&&action?.type==='next-round'){
  act(g,id,action,context);
  startPresentation(g);
  return g;
 }
 const pending=g.pendingPlay;
 if(pending){
  if(action?.type==='select-target'){
   if(pending.stage!=='choose'||pending.card.value!==1||!legalActions(g,id).some(move=>move.targetId===action.targetId))throw new Error('Choose a legal target for this card.');
   pending.targetId=action.targetId;
   pending.stage='guess';
  }else{
   if(!action||!validAction(g,id,action))throw new Error('Choose a legal target and effect for this card.');
   pending.move=action;
   pending.stage='target';
  }
 } else {
  const moves=legalActions(g,id).filter(move=>move.cardId===action?.cardId);
  if(!moves.length||(action.type!=='reveal-card'&&!validAction(g,id,action)))throw new Error('Choose a legal card to play.');
  const card=g.players[g.actor].hand.find(c=>c.id===action.cardId);
  const needsTargetChoice=moves.some(move=>move.targetId);
  const move=action.type==='play'?action:moves.length===1&&!needsTargetChoice?moves[0]:null;
  g.pendingPlay={playerId:id,card,stage:'reveal',move};
 }
 g.activity++;
 g.drawEvents=[];
 return g;
}
export function startPresentation(g){g.presentation='deal';}
export function turnClock(g){
 const stage=g.pendingPlay?.stage;
 if(g.presentation==='deal')return {kind:'deal',duration:1400+g.drawEvents.length*260+(g.setAside.length?1490:0),playerIds:[]};
 if(g.presentation==='settle')return {kind:'settle',duration:3100,playerIds:[]};
 if(stage==='reveal')return {kind:'reveal',duration:1650,playerIds:[]};
 if(stage==='target')return {kind:'target',duration:g.pendingPlay.move?.guess?1500:Math.round(1100*CARD_MOTION_SCALE),playerIds:[]};
 if(stage==='effect')return {kind:'effect',duration:EFFECT_DURATION[g.pendingPlay.card.value],playerIds:[]};
 if(stage==='verdict')return {kind:'verdict',duration:1400,playerIds:[]};
 if(!g.finished&&g.phase==='play'&&g.turnSeconds!==null)return {kind:'turn',duration:(g.turnSeconds??30)*1000,playerIds:[g.players[g.actor].id]};
 return null;
}
export function expireTurn(g){
 if(g.presentation){g.presentation=null;g.activity++;return g;}
 const pending=g.pendingPlay;
 if(pending&&['choose','guess'].includes(pending.stage)){const move=botAction(g);if(move)submitMove(g,g.players[g.actor].id,move);return g;}
 if(!pending){
  const move=botAction(g);if(move)act(g,g.players[g.actor].id,move);
  return g;
 }
 if(pending.stage==='reveal'){
  if(!pending.move){pending.stage='choose';g.activity++;return g;}
  if(pending.card.value===4){pending.stage='effect';g.activity++;return g;}
  if(pending.move.targetId){pending.stage='target';g.activity++;return g;}
 }
 if(pending.stage==='target'){
  if(pending.move?.guess){
   const held=g.players.find(p=>p.id===pending.move.targetId).hand[0];
   pending.matchedCard=held?.value===pending.move.guess?held:null;
   pending.stage='verdict';g.activity++;return g;
  }
  if(pending.move?.targetId&&EFFECT_DURATION[pending.card.value]){
   pending.stage='effect';g.activity++;return g;
  }
 }
 if(pending.move){
  g.pendingPlay=null;
  act(g,pending.playerId,pending.move);
  if(g.phase==='play')g.presentation='settle';
  return g;
 }
 return g;
}
export function gameView(g,id){
 const own=g.players.find(p=>p.id===id),pending=g.pendingPlay;
 const targeted=pending&&['guess','target','effect','verdict'].includes(pending.stage);
 const play=pending?{card:pending.card,playerId:pending.playerId,stage:pending.stage,...(targeted?{targetId:pending.move?.targetId??pending.targetId,guess:pending.move?.guess}:{}),
  ...(pending.stage==='verdict'?{matchedCard:pending.matchedCard}:{})}:null;
 let privateInfo=null;
 if(play?.stage==='effect'&&own&&[2,3].includes(play.card.value)){
  const otherId=id===play.playerId?play.targetId:play.card.value===3&&id===play.targetId?play.playerId:null;
  const shown=otherId&&g.players.find(p=>p.id===otherId)?.hand.find(c=>c.id!==play.card.id);
  if(shown)privateInfo={kind:play.card.value===2?'priest':'baron',playerId:otherId,cards:[shown]};
 }
 return {id:g.id,activity:g.activity,round:g.round,phase:g.phase,presentation:g.presentation,finished:g.finished,winners:g.winners,roundWinners:g.roundWinners,targetScore:g.targetScore,actorId:g.players[g.actor]?.id||null,deckCount:g.deck.length,deckSize:16,reservedCount:g.reserved?1:0,setAside:g.setAside,hand:own?own.hand.filter(c=>c.id!==pending?.card.id):[],players:g.players.map(p=>({id:p.id,name:p.name,score:p.score,out:p.out,protected:p.protected,count:p.hand.length-Number(p.id===pending?.playerId),discards:p.discards})),privateInfo,legal:legalActions(g,id),log:g.log,lastPlay:g.lastPlay,pendingPlay:play,draw:{id:g.drawSequence,cards:g.drawEvents.map(d=>({playerId:d.playerId,...d.playerId===id?{cardId:d.cardId}:{}}))}};
}
