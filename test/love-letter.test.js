import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CHARACTERS,makeDeck,createGame,legalActions,act,gameView,botAction,validateOptions,TOKEN_TARGETS,submitMove,expireTurn,turnClock,startPresentation} from '../games/love-letter.js';
const seats=n=>Array.from({length:n},(_,i)=>({id:`p${i}`,name:`Player ${i}`}));
let serial=0;
const card=value=>({id:`fixture-${serial++}`,value,name:CHARACTERS.find(c=>c.value===value).name});
function fixture(a,b=4){const g=createGame(seats(3),()=>0);g.actor=0;g.players.forEach(p=>{p.out=false;p.protected=false;p.discards=[];p.hand=[card(4)];});g.players[0].hand=a.map(card);g.players[1].hand=[card(b)];g.deck=[card(1),card(2),card(3)];g.drawEvents=[];return g;}
const play=(g,value,targetId,guess)=>act(g,'p0',{type:'play',cardId:g.players[0].hand.find(c=>c.value===value).id,...targetId?{targetId}:{},...guess!==undefined?{guess}:{}});
function enterEffect(g){
 submitMove(g,'p0',{type:'play',cardId:g.players[0].hand[0].id,targetId:'p1'});
 expireTurn(g);
 assert.equal(g.pendingPlay.stage,'target');
 assert.equal(gameView(g,'p0').privateInfo,null);
 expireTurn(g);
 assert.equal(turnClock(g).kind,'effect');
 assert.deepEqual(legalActions(g,'p0'),[]);
}

test('classic edition has exactly sixteen unique cards and correct 2–4 player setup and token targets',()=>{
 const deck=makeDeck();assert.equal(deck.length,16);assert.equal(new Set(deck.map(c=>c.id)).size,16);
 assert.deepEqual(CHARACTERS.map(c=>[c.value,c.count]),[[1,5],[2,2],[3,2],[4,2],[5,2],[6,1],[7,1],[8,1]]);
 for(const n of [2,3,4]){const g=createGame(seats(n));assert.equal(g.targetScore,5);assert.equal(g.setAside.length,n===2?3:0);assert.ok(g.reserved);assert.equal(g.players[g.actor].hand.length,2);assert.equal(g.deck.length,16-1-g.setAside.length-n-1);}
 for(const n of [0,1,5,6,8])assert.throws(()=>createGame(seats(n)),/2-4/);
});
test('token targets support 1, 3, 5 and 10 with five by default, and reject unsupported values',()=>{
 assert.deepEqual(validateOptions(),{targetScore:5,turnSeconds:30});
 for(const targetScore of TOKEN_TARGETS)assert.equal(createGame(seats(2),undefined,{targetScore}).targetScore,targetScore);
 for(const targetScore of [0,2,4,6,7,-1,10.5,'5',NaN])assert.throws(()=>validateOptions({targetScore}),/tokens/);
});
test('turn duration can be configured or disabled and timeout chooses a legal action',()=>{
 for(const turnSeconds of [null,15,30,45,60]){
  const g=createGame(seats(2),()=>0,{turnSeconds});
  assert.equal(turnClock(g)?.duration??null,turnSeconds===null?null:turnSeconds*1000);
 }
 assert.throws(()=>validateOptions({turnSeconds:10}));
 const g=fixture([1,8],6);submitMove(g,'p0',{type:'reveal-card',cardId:g.players[0].hand[0].id});expireTurn(g);
 assert.equal(g.pendingPlay.stage,'choose');expireTurn(g);assert.equal(g.pendingPlay.stage,'target');
});
test('each turn draws one card, discards one and resolves only the discarded character',()=>{
 const g=fixture([4,8]),previous=g.players[1].hand[0],next=g.deck[0];play(g,4);
 assert.equal(g.players[0].out,false);assert.equal(g.players[0].protected,true);assert.deepEqual(g.players[0].hand.map(c=>c.value),[8]);assert.equal(g.actor,1);assert.deepEqual(g.players[1].hand,[previous,next]);assert.equal(g.players[2].hand.length,1);
});
test('the deal and Handmaid presentation finish before the next player can act',()=>{
 const g=fixture([4,8]),handmaid=g.players[0].hand[0];
 startPresentation(g);
 assert.equal(turnClock(g).kind,'deal');
 assert.deepEqual(legalActions(g,'p0'),[]);
 expireTurn(g);
 submitMove(g,'p0',{type:'reveal-card',cardId:handmaid.id});
 assert.equal(turnClock(g).kind,'reveal');
 assert.equal(g.players[0].protected,false);
 expireTurn(g);
 assert.equal(turnClock(g).kind,'effect');
 assert.equal(gameView(g,null).pendingPlay.card.id,handmaid.id);
 assert.equal(g.players[0].protected,false);
 expireTurn(g);
 assert.equal(g.players[0].protected,true);
 assert.equal(turnClock(g).kind,'settle');
 assert.deepEqual(legalActions(g,'p1'),[]);
 expireTurn(g);
 assert.ok(legalActions(g,'p1').length);
});
test('drawing the last card still allows that turn and its effect before scoring the held characters',()=>{
 const g=fixture([4,8],2);g.deck=[card(5)];g.players[2].hand=[card(8)];play(g,4);assert.equal(g.deck.length,0);assert.equal(g.phase,'play');assert.equal(g.players[1].hand.length,2);
 act(g,'p1',{type:'play',cardId:g.players[1].hand.find(c=>c.value===5).id,targetId:'p2'});assert.equal(g.players[2].out,true);assert.equal(g.phase,'round-over');assert.deepEqual(g.roundWinners,['p0']);assert.equal(g.players[0].score,1);
});
test('Countess is compulsory with Prince or King, but optional with other characters',()=>{
 for(const value of [5,6]){const g=fixture([7,value]);assert.ok(legalActions(g,'p0').every(a=>a.cardId===g.players[0].hand[0].id));assert.throws(()=>play(g,value,'p1'));play(g,7);assert.equal(g.players[0].hand[0].value,value);}
 assert.equal(new Set(legalActions(fixture([7,1]),'p0').map(a=>a.cardId)).size,2);
});
test('Guard rejects Guard guesses, self targets, protected targets, wrong turns and forged cards',()=>{
 const g=fixture([1,8],6),valid=legalActions(g,'p0');assert.ok(valid.every(a=>a.guess!==1));
 const before=JSON.stringify(g);for(const move of [{...valid[0],guess:1},{...valid[0],targetId:'p0'},{...valid[0],cardId:'invented'}])assert.throws(()=>act(g,'p0',move));assert.throws(()=>act(g,'p1',valid[0]));assert.equal(JSON.stringify(g),before);
 play(g,1,'p1',6);assert.equal(g.players[1].out,true);assert.equal(g.players[1].discards[0].value,6);assert.equal(gameView(g,null).lastPlay.guess,6);assert.equal(gameView(g,null).lastPlay.targetId,'p1');assert.equal(gameView(g,null).lastPlay.eliminatedId,'p1');
 const miss=fixture([1,8],6);play(miss,1,'p1',5);assert.equal(miss.players[1].out,false);assert.equal(gameView(miss,null).lastPlay.eliminatedId,undefined);
});
test('Guard publishes the target before the confirmed guess and waits before scoring a miss',()=>{
 const g=fixture([1,8],6),id=g.players[0].hand[0].id;
 submitMove(g,'p0',{type:'reveal-card',cardId:id});
 expireTurn(g);
 assert.throws(()=>submitMove(g,'p1',{type:'select-target',targetId:'p2'}));
 submitMove(g,'p0',{type:'select-target',targetId:'p1'});
 assert.equal(gameView(g,null).pendingPlay.targetId,'p1');
 assert.equal(gameView(g,null).pendingPlay.guess,undefined);
 assert.equal(turnClock(g).duration,30000);
 assert.throws(()=>submitMove(g,'p0',{type:'play',cardId:id,targetId:'p2',guess:5}));
 submitMove(g,'p0',{type:'play',cardId:id,targetId:'p1',guess:5});
 assert.equal(gameView(g,null).pendingPlay.guess,5);
 assert.equal(turnClock(g).kind,'target');
 assert.equal(g.lastPlay,null);
 expireTurn(g);
 assert.equal(turnClock(g).kind,'verdict');
 assert.equal(gameView(g,null).pendingPlay.matchedCard,null);
 assert.equal(g.lastPlay,null);
 expireTurn(g);
 assert.equal(g.players[1].out,false);
 assert.equal(g.lastPlay.guess,5);
 assert.equal(g.players[0].discards[0].id,id);
 const hit=fixture([1,8],6),played=hit.players[0].hand[0],held=hit.players[1].hand[0];
 submitMove(hit,'p0',{type:'play',cardId:played.id,targetId:'p1',guess:6});
 expireTurn(hit);
 assert.equal(gameView(hit,null).pendingPlay.matchedCard,undefined);
 expireTurn(hit);
 assert.deepEqual(gameView(hit,null).pendingPlay.matchedCard,held);
 assert.equal(hit.players[1].out,false);
 expireTurn(hit);
 assert.equal(hit.players[1].out,true);
});
test('Priest reveals only to its player; no hand, draw, reserve or legal-action leaks to spectators',()=>{
 const g=fixture([2,8],6),shown=g.players[1].hand[0];
 enterEffect(g);assert.equal(gameView(g,'p0').privateInfo.cards[0].value,6);
 for(const id of ['p1','p2',null]){const view=gameView(g,id);assert.equal(view.privateInfo,null);assert.ok(view.players.every(p=>!('hand'in p)&&!('revealedHand'in p)));assert.ok(!('reserved'in view)&&!('deck'in view));assert.ok(view.draw.cards.every(c=>c.playerId===id||!('cardId'in c)));}
 assert.deepEqual(gameView(g,null).hand,[]);assert.deepEqual(gameView(g,null).legal,[]);
 assert.deepEqual(g.players[1].hand,[shown]);
 assert.deepEqual(g.players[1].discards,[]);
 expireTurn(g);
 assert.equal(gameView(g,'p0').privateInfo,null);
 assert.ok(g.players[1].hand.includes(shown));
});
test('Baron privately compares cards, eliminates the lower one and leaves ties alive',()=>{
 for(const [held,other,loser]of [[6,4,'p1'],[2,6,'p0'],[4,4,null]]){
  const g=fixture([3,held],other);enterEffect(g);
  assert.equal(gameView(g,'p0').privateInfo.cards[0].value,other);
  assert.equal(gameView(g,'p1').privateInfo.cards[0].value,held);
  assert.equal(gameView(g,'p2').privateInfo,null);
  assert.equal(gameView(g,null).privateInfo,null);
  assert.ok(g.players.every(p=>!p.out));
  expireTurn(g);
  assert.deepEqual(g.players.filter(p=>p.out).map(p=>p.id),loser?[loser]:[]);
  assert.equal(gameView(g,'p0').privateInfo,null);
  assert.equal(gameView(g,'p1').privateInfo,null);
 }
});
test('Handmaid blocks others until its next turn; blocked non-Prince cards have no effect',()=>{
 const g=fixture([4,8]);play(g,4);assert.equal(g.players[0].protected,true);
 assert.ok(legalActions(g,'p1').every(a=>a.targetId!=='p0'));
 act(g,'p1',botAction(g,'p1'));act(g,'p2',botAction(g,'p2'));assert.equal(g.players[0].protected,false);
 for(const value of [1,2,3,6]){
  const blocked=fixture([value,8]);blocked.players[1].protected=blocked.players[2].protected=true;
  const original=blocked.players[1].hand[0];
  const moves=legalActions(blocked,'p0').filter(a=>a.cardId===blocked.players[0].hand[0].id);
  assert.equal(moves.length,1);assert.equal(moves[0].targetId,undefined);
  act(blocked,'p0',moves[0]);
  assert.deepEqual(gameView(blocked,null).lastPlay.blockedBy,['p1','p2']);
  assert.equal(blocked.players[1].hand[0],original);assert.equal(blocked.players[1].discards.length,0);
  assert.equal(blocked.players[0].discards[0].value,value);assert.equal(blocked.actor,1);
 }
});
test('Prince can target self, forces self when all others protected, and uses the reserve after the final draw',()=>{
 const g=fixture([5,6]);g.players[1].protected=g.players[2].protected=true;const moves=legalActions(g,'p0').filter(a=>a.cardId===g.players[0].hand[0].id);assert.deepEqual(moves.map(a=>a.targetId),['p0']);play(g,5,'p0');assert.equal(g.players[0].hand[0].value,1);assert.equal(g.players[0].out,false);
 assert.equal(gameView(g,null).lastPlay.blockedBy,undefined);
 const last=fixture([5,6],7);last.deck=[];last.reserved=card(8);play(last,5,'p1');assert.deepEqual(last.players[1].discards.map(c=>c.value),[7,8]);assert.equal(last.reserved,null);assert.equal(last.phase,'round-over');assert.deepEqual(last.roundWinners,['p1']);
 const princess=fixture([5,6],8);play(princess,5,'p1');assert.equal(princess.players[1].out,true);assert.deepEqual(princess.players[1].discards.map(c=>c.value),[8]);
});
test('King swaps hands and playing Princess eliminates the player without applying their other card',()=>{
 const king=fixture([6,8],2);play(king,6,'p1');assert.equal(king.players[0].hand[0].value,2);assert.equal(king.players[1].hand[0].value,8);
 const princess=fixture([8,4]);play(princess,8);assert.equal(princess.players[0].out,true);assert.equal(princess.players[0].protected,false);assert.deepEqual(princess.players[0].discards.map(c=>c.value),[8,4]);
});
test('rounds resolve the final effect, break equal ranks by discard total, award affection and enforce host next-round control',()=>{
 const g=fixture([4,6],6);g.deck=[];g.players[1].discards=[card(5)];g.players[2].hand=[card(2)];play(g,4);
 assert.equal(g.phase,'round-over');assert.deepEqual(g.roundWinners,['p1']);assert.equal(g.players[1].score,1);
 const view=gameView(g,null);
 assert.ok(view.players.every(p=>p.count===0&&!('revealedHand' in p)));
 assert.deepEqual(view.players.map(p=>p.discards.map(c=>c.value)),[[4,6],[5,6],[2]]);
 assert.deepEqual(view.lastPlay.roundDiscards,view.players.map(p=>p.discards.at(-1).id));
 assert.throws(()=>act(g,'p1',{type:'next-round'},{hostId:'p0'}));act(g,'p0',{type:'next-round'},{hostId:'p0'});assert.equal(g.round,2);assert.equal(g.players[g.actor].id,'p1');assert.equal(g.players[1].score,1);
 const final=fixture([1,8],6);final.players[2].out=true;final.players[2].hand=[];final.players[0].score=final.targetScore-1;play(final,1,'p1',6);assert.equal(final.finished,true);assert.deepEqual(final.winners,['p0']);assert.equal(final.players[0].score,final.targetScore);assert.deepEqual(legalActions(final,'p0'),[]);
});
test('complete bot games conserve all sixteen cards across rounds and terminate at the correct target',()=>{
 for(const n of [2,3,4])for(let repeat=0;repeat<20;repeat++){
  const g=createGame(seats(n),undefined,{targetScore:TOKEN_TARGETS[repeat%4]});let turns=0;
  while(!g.finished){assert.ok(turns++<1000);const cards=[...g.deck,...g.setAside,...g.reserved?[g.reserved]:[],...g.players.flatMap(p=>[...p.hand,...p.discards])];assert.equal(cards.length,16);assert.equal(new Set(cards.map(c=>c.id)).size,16);
   if(g.phase==='round-over')act(g,'p0',{type:'next-round'},{hostId:'p0'});else {const id=g.players[g.actor].id;act(g,id,botAction(g,id));}
  }
  assert.ok(g.winners.every(id=>g.players.find(p=>p.id===id).score===g.targetScore));
 }
});
