import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGame,act,gameView,legalActions,playable,effectiveCard,botAction,expireTurn,maximumHand,validateOptions,canDeal,turnClock} from '../games/shithead.js';

const seats=n=>Array.from({length:n},(_,i)=>({id:`p${i}`,name:`Player ${i}`}));
const c=(rank,suit='clubs')=>({id:`${suit}-${rank}`,rank,suit});
function fixture(){
  const g=createGame(seats(3),()=>0,{winCondition:'last-out'});g.phase='play';g.actor=0;g.pile=[];g.burned=[];g.unused=[];g.log=[];
  g.players.forEach((p,i)=>{const suit=['clubs','hearts','spades'][i];p.hand=[c(3,suit)];p.faceUp=[c(4,suit)];p.faceDown=[c(6,suit)];});
  return g;
}
const play=(g,...cards)=>act(g,g.players[g.actor].id,{type:'play',cardIds:cards.map(c=>c.id)});
const allCards=g=>[...g.players.flatMap(p=>[...p.hand,...p.faceUp,...p.faceDown]),...g.pile,...g.burned,...g.unused];

test('Auto deals three down, three up and the maximum equal hand for 2–8 players',()=>{
  for(let n=2;n<=8;n++){
    const g=createGame(seats(n));
    assert.equal(g.handSize,maximumHand(n));
    for(const p of g.players){assert.equal(p.hand.length,maximumHand(n));assert.equal(p.faceUp.length,3);assert.equal(p.faceDown.length,3);}
    assert.equal(g.unused.length,52%n);assert.equal(new Set(allCards(g).map(c=>c.id)).size,52);
  }
});
test('custom deal discards unused cards and rejects invalid or oversized options',()=>{
  const g=createGame(seats(4),undefined,{startingHand:3});assert.equal(g.unused.length,16);
  assert.equal(canDeal(seats(8),{startingHand:1}),false);
  assert.throws(()=>createGame(seats(8),undefined,{startingHand:1}),/Not enough/);
  for(const startingHand of [-1,21,1.2,'auto',undefined,NaN])assert.throws(()=>validateOptions({startingHand}));
  assert.throws(()=>createGame(seats(1)));assert.throws(()=>createGame(seats(9)));
});
test('ordinary ranks match or beat; 2, 5 and 10 work on anything; seven requires seven or lower',()=>{
  const g=fixture();
  for(let top=2;top<=14;top++)for(let rank=2;rank<=14;rank++){
    g.pile=[c(top)];assert.equal(playable(g,c(rank)),top===5||[2,5,10].includes(rank)||(top===7?rank<=7:rank>=top),`${rank} on ${top}`);
  }
});
test('transparent fives preserve the effective card including chains of fives and sevens',()=>{
  const g=fixture();g.pile=[c(7),c(5,'hearts'),c(5,'spades')];
  assert.equal(effectiveCard(g).rank,7);assert.equal(playable(g,c(9)),false);assert.equal(playable(g,c(4)),true);
  g.pile=[c(5),c(5,'hearts')];assert.equal(effectiveCard(g),null);assert.equal(playable(g,c(14)),true);
});
test('matching cards can be played together; four consecutive equal ranks burn and repeat the turn',()=>{
  const g=fixture(),cards=[c(8,'hearts'),c(8,'spades')];g.pile=[c(8),c(8,'diamonds')];g.players[0].hand=cards;
  play(g,...cards);assert.equal(g.pile.length,0);assert.equal(g.burned.length,4);assert.equal(g.actor,0);assert.equal(g.lastPlay.burned,true);
});
test('fives interrupt a four-of-a-kind sequence of another rank',()=>{
  const g=fixture();g.pile=[c(8),c(8,'diamonds'),c(5)];g.players[0].hand=[c(8,'hearts'),c(8,'spades')];
  play(g,...g.players[0].hand);assert.equal(g.pile.length,5);assert.equal(g.actor,1);assert.equal(g.burned.length,0);
});
test('a ten burns any pile and its player leads again; two resets and advances clockwise',()=>{
  const g=fixture();g.pile=[c(14)];g.players[0].hand=[c(10),c(2)];
  play(g,c(10));assert.equal(g.actor,0);assert.equal(g.pile.length,0);
  play(g,c(2));assert.equal(g.actor,1);assert.equal(effectiveCard(g).rank,2);
});
test('picking up moves the entire pile into hand and starts the next player on an empty pile',()=>{
  const g=fixture();g.pile=[c(8),c(9)];act(g,'p0',{type:'take'});
  assert.equal(g.players[0].hand.length,3);assert.equal(g.pile.length,0);assert.equal(g.actor,1);
});
test('hand must be cleared before face-up cards; face-up cards before face-down cards',()=>{
  const g=fixture();assert.throws(()=>play(g,c(4)),/current cards/);assert.throws(()=>act(g,'p0',{type:'flip',slot:0}));
  play(g,c(3));g.actor=0;play(g,c(4));g.actor=0;
  act(g,'p0',{type:'flip',slot:0});assert.equal(g.players[0].out,true);assert.equal(g.actor,1);
});
test('failed blind flip picks up the pile and the revealed card; hand must clear before another flip',()=>{
  const g=fixture(),p=g.players[0];p.hand=[];p.faceUp=[];p.faceDown=[c(3),c(4)];g.pile=[c(13)];
  act(g,'p0',{type:'flip',slot:0});assert.deepEqual(p.hand.map(c=>c.rank),[13,3]);assert.equal(p.faceDown.length,1);assert.equal(g.actor,1);assert.equal(g.lastPlay.failed,true);
  g.actor=0;assert.throws(()=>act(g,'p0',{type:'flip',slot:0}));
});
test('blind ten burns, blind two resets, and blind ace asks for a target without exposing other blind cards',()=>{
  for(const rank of [2,10,14]){
    const g=fixture(),p=g.players[0];p.hand=[];p.faceUp=[];p.faceDown=[c(rank),c(9)];g.pile=[c(13)];
    act(g,'p0',{type:'flip',slot:0});assert.equal(p.hand.length,0);
    assert.equal(g.phase,rank===14?'ace-target':'play');assert.equal(g.actor,rank===2?1:0);
    assert.equal(JSON.stringify(gameView(g,'p1')).includes('clubs-9'),false);
  }
});
function aceFixture(){
  const g=fixture();g.players[0].hand=[c(14),c(14,'diamonds'),c(3)];g.players[2].hand=[c(14,'hearts'),c(5),c(2),c(10),c(7),c(13)];
  play(g,c(14));assert.equal(g.phase,'ace-target');act(g,'p0',{type:'target',targetId:'p2'});return g;
}
test('ace targets any remaining opponent; only A, 2, 5 and 10 defend; ace and five always return to the same pair',()=>{
  const g=aceFixture();assert.equal(g.actor,2);assert.deepEqual(g.acePair,[0,2]);
  assert.throws(()=>play(g,c(7)),/cannot/);assert.throws(()=>play(g,c(13)),/cannot/);
  play(g,c(14,'hearts'));assert.equal(g.actor,0);
  play(g,c(14,'diamonds'));assert.equal(g.actor,2);
  play(g,c(5));assert.equal(g.actor,0);assert.deepEqual(g.acePair,[0,2]);
});
test('ace targets cannot be self, nonexistent or already out, and target selection is exclusive',()=>{
  const g=fixture();g.players[0].hand=[c(14)];play(g,c(14));
  for(const targetId of ['p0','missing'])assert.throws(()=>act(g,'p0',{type:'target',targetId}));
  assert.throws(()=>act(g,'p0',{type:'take'}));assert.throws(()=>act(g,'p1',{type:'target',targetId:'p2'}));
});
test('two ends the ace exchange and resumes clockwise from its player',()=>{
  const g=aceFixture();play(g,c(2));assert.equal(g.actor,0);assert.equal(g.acePair,null);assert.equal(effectiveCard(g).rank,2);
});
test('ten ends the ace exchange and its player leads again; pickup also ends the exchange',()=>{
  let g=aceFixture();play(g,c(10));assert.equal(g.actor,2);assert.equal(g.acePair,null);assert.equal(g.pile.length,0);
  g=aceFixture();act(g,'p2',{type:'take'});assert.equal(g.acePair,null);assert.equal(g.actor,0);
});
test('a final five goes out immediately and a returned ace skips its finished recipient',()=>{
  const g=aceFixture(),p=g.players[0];p.hand=[c(5,'diamonds')];p.faceUp=[];p.faceDown=[];g.actor=0;
  play(g,c(5,'diamonds'));assert.equal(g.actor,2);assert.equal(p.out,true);
  play(g,c(14,'hearts'));assert.equal(g.actor,1);assert.deepEqual(g.acePair,[2,1]);
  assert.deepEqual(legalActions(g,'p0'),[]);
});
test('first out wins by default, including on a final ace, and ends play while multiple opponents remain',()=>{
  const g=fixture();g.options.winCondition='first-out';const p=g.players[0];p.hand=[c(14)];p.faceUp=[];p.faceDown=[];
  play(g,c(14));assert.equal(g.finished,true);assert.equal(g.winner,'p0');assert.equal(g.loser,null);assert.equal(g.phase,'finished');assert.deepEqual(legalActions(g,'p1'),[]);
  assert.equal(createGame(seats(3)).options.winCondition,'first-out');
  assert.throws(()=>validateOptions({startingHand:null,winCondition:'other'}));
});
test('last-out mode continues after a final ace; its finished player chooses an initial target and returned attacks skip them',()=>{
  const g=fixture(),p=g.players[0];p.hand=[c(14)];p.faceUp=[];p.faceDown=[];
  g.players[2].hand=[c(5,'spades')];play(g,c(14));assert.equal(g.finished,false);assert.equal(p.out,true);assert.equal(g.phase,'ace-target');
  act(g,'p0',{type:'target',targetId:'p2'});play(g,c(5,'spades'));assert.equal(g.actor,1);assert.deepEqual(g.acePair,[2,1]);
});
test('completed players are skipped and final remaining player loses',()=>{
  const g=fixture();g.players[0].faceUp=[];g.players[0].faceDown=[];
  play(g,c(3));assert.equal(g.players[0].out,true);assert.deepEqual(g.winners,['p0']);
  g.players[1].hand=[c(4,'hearts')];g.players[1].faceUp=[];g.players[1].faceDown=[];
  play(g,c(4,'hearts'));assert.equal(g.finished,true);assert.equal(g.loser,'p2');assert.deepEqual(legalActions(g,'p2'),[]);
});
test('private hands, unplayed blind faces and discarded leftovers are never sent to other players or spectators',()=>{
  const g=createGame(seats(3)),ids=g.players.map(p=>p.id);
  for(const id of [...ids,undefined]){
    const view=gameView(g,id),json=JSON.stringify(view);
    assert.equal(view.hand.length,id?g.handSize:0);
    for(const p of g.players){for(const hidden of p.faceDown)assert.equal(json.includes(hidden.id),false);if(p.id!==id)for(const hidden of p.hand)assert.equal(json.includes(hidden.id),false);}
    for(const hidden of g.unused)assert.equal(json.includes(hidden.id),false);
    assert.equal(view.players.some(p=>'hand'in p||'faceDown'in p),false);
  }
});
test('malformed, mixed-rank, duplicated, wrong-turn and invalid moves do not mutate the game',()=>{
  const g=fixture();g.players[0].hand.push(c(8));
  for(const [id,move] of [['p0',null],['p1',{type:'take'}],['p0',{type:'play',cardIds:['clubs-3','clubs-8']}],['p0',{type:'play',cardIds:['clubs-3','clubs-3']}],['p0',{type:'play',cardIds:['missing']}],['p0',{type:'take'}],['p0',{type:'flip',slot:-1}]]){
    const before=JSON.stringify(g);assert.throws(()=>act(g,id,move));assert.equal(JSON.stringify(g),before);
  }
});
test('timeouts pick up, open empty piles or choose a pending ace target',()=>{
  const g=fixture();g.pile=[c(13)];expireTurn(g);assert.equal(g.players[0].hand.length,2);assert.equal(g.actor,1);
  expireTurn(g);assert.equal(g.pile.length,1);
  g.actor=0;g.pile=[];g.players[0].hand=[c(14)];play(g,c(14));expireTurn(g);assert.equal(g.phase,'play');assert.equal(g.acePair.length,2);
});
test('bots use legal moves and preserve all 52 unique cards throughout full games',()=>{
  for(const winCondition of ['first-out','last-out'])for(const n of [2,3,4,5,6,7,8])for(let round=0;round<10;round++){
    const g=createGame(seats(n),undefined,{winCondition});expireTurn(g);
    for(let turn=0;turn<15000&&!g.finished;turn++){
      const id=g.players[g.actor].id,move=botAction(g,id);assert.ok(move);act(g,id,move);
      const cards=allCards(g);assert.equal(cards.length,52);assert.equal(new Set(cards.map(c=>c.id)).size,52);
    }
    assert.equal(g.finished,true,`${n}-player bots should finish`);
    assert.equal(g.winners.length,winCondition==='first-out'?1:n-(g.loser?1:0));
  }
});

test('planning allows simultaneous private swaps, locks ready players and starts when all ready',()=>{
 const g=createGame(seats(3));assert.equal(g.phase,'planning');assert.equal(turnClock(g).duration,45000);
 const p=g.players[1],hand=p.hand[0],up=p.faceUp[0],down=[...p.faceDown];
 act(g,p.id,{type:'swap',handId:hand.id,faceUpId:up.id});assert.equal(p.hand[0].id,up.id);assert.equal(p.faceUp[0].id,hand.id);assert.deepEqual(p.faceDown,down);
 assert.throws(()=>act(g,p.id,{type:'swap',handId:g.players[0].hand[0].id,faceUpId:hand.id}));
 assert.throws(()=>act(g,p.id,{type:'play',cardIds:[up.id]}));
 act(g,p.id,{type:'ready'});assert.equal(g.phase,'planning');assert.deepEqual(legalActions(g,p.id),[{type:'unready'}]);
 assert.throws(()=>act(g,p.id,{type:'swap',handId:up.id,faceUpId:hand.id}));
 act(g,p.id,{type:'unready'});assert.ok(legalActions(g,p.id).some(move=>move.type==='swap'));
 act(g,p.id,{type:'swap',handId:up.id,faceUpId:hand.id});act(g,p.id,{type:'ready'});
 act(g,'p0',{type:'ready'});act(g,'p2',{type:'ready'});assert.equal(g.phase,'play');assert.equal(turnClock(g).duration,20000);
 assert.equal(new Set(allCards(g).map(c=>c.id)).size,52);
});
test('planning timeout locks every hand and starts play even with no Ready clicks',()=>{
 const g=createGame(seats(8));const before=allCards(g).map(c=>c.id);expireTurn(g);
 assert.equal(g.phase,'play');assert.ok(g.players.every(p=>p.ready));assert.deepEqual(allCards(g).map(c=>c.id),before);
});

test('two Shithead decks scale equal hands, support eight matching copies and preserve identity',()=>{
 assert.equal(createGame(seats(2),undefined,{decks:2,startingHand:46}).handSize,46);assert.throws(()=>createGame(seats(2),undefined,{decks:2,startingHand:47}));
 for(const n of [2,8]){const g=createGame(seats(n),undefined,{decks:2});assert.equal(g.handSize,maximumHand(n,2));assert.equal(allCards(g).length,104);assert.equal(new Set(allCards(g).map(c=>c.id)).size,104);}
 const g=fixture();g.options.decks=2;g.players[0].hand=Array.from({length:8},(_,i)=>({id:`eight-${i}`,suit:['clubs','diamonds','hearts','spades'][i%4],rank:8}));
 const action=legalActions(g,'p0').find(a=>a.cardIds?.length===8);assert.ok(action);act(g,'p0',action);assert.equal(g.burned.length,8);assert.equal(g.players[0].hand.length,0);
 for(const decks of [0,3,1.5,'2'])assert.throws(()=>createGame(seats(2),undefined,{decks}));
 for(const n of [2,8]){const game=createGame(seats(n),undefined,{decks:2});expireTurn(game);let turns=0;while(!game.finished&&turns++<15000){act(game,game.players[game.actor].id,botAction(game));assert.equal(allCards(game).length,104);assert.equal(new Set(allCards(game).map(c=>c.id)).size,104);}assert.ok(game.finished);}
});
