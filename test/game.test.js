import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDeck, createGame, beats, act, submitMove, legalActions, botAction, gameView, turnClock, expireTurn } from '../game.js';

const card = (rank, suit = 'clubs') => ({ id: `${suit}-${rank}`, rank, suit });
const seats = n => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }));
function fixture(hands, { deck = [], trump = 'hearts' } = {}) {
  const g = createGame(seats(hands.length), () => 0);
  g.players.forEach((p, i) => { p.hand = hands[i]; p.out = false; });
  Object.assign(g, { deck, trump, table: [], attacker: 0, refillAttacker: 0, defender: 1, actor: 0, phase: 'attack', taking: false, passed: [], limit: Math.min(6, hands[1].length), attackers: hands.map((_, i) => i).filter(i => i !== 1) });
  return g;
}
test('matching attacks play together atomically and reject illegal batches',()=>{
 const g=fixture([[card(6),card(6,'diamonds'),card(7)],[card(8),card(9),card(10)]]);
 const before=structuredClone(g);
 assert.throws(()=>submitMove(g,'p0',{type:'attack-multiple',cardIds:['clubs-6','clubs-7']}));assert.deepEqual(g,before);
 assert.throws(()=>submitMove(g,'p0',{type:'attack-multiple',cardIds:['clubs-6','clubs-6']}));assert.deepEqual(g,before);
 submitMove(g,'p0',{type:'attack-multiple',cardIds:['clubs-6','diamonds-6']});
 assert.deepEqual(g.table.map(pair=>pair.attack.id),['clubs-6','diamonds-6']);
});

test('same-suit and trump defense; a trump cannot be beaten off-suit', () => {
  assert.equal(beats(card(8), card(7), 'hearts'), true);
  assert.equal(beats(card(7), card(7), 'hearts'), false);
  assert.equal(beats(card(6, 'hearts'), card(14), 'hearts'), true);
  assert.equal(beats(card(14), card(6, 'hearts'), 'hearts'), false);
  assert.equal(beats(card(14, 'spades'), card(6), 'hearts'), false);
});

test('matching ranks pass an untouched attack left, chain, reset neighbors and keep the original refill leader',()=>{
  const g=fixture([[card(6),card(11)],[card(6,'diamonds'),card(12)],[card(6,'spades'),card(10),card(11,'spades')],[card(7),card(7,'diamonds'),card(7,'spades'),card(14)]]);
  act(g,'p0',{type:'attack',cardId:'clubs-6'});
  const activity=g.activity;
  act(g,'p1',{type:'pass-on',cardId:'diamonds-6'});
  assert.equal(g.defender,2);assert.equal(g.actor,2);assert.equal(g.attacker,1);assert.equal(g.refillAttacker,0);assert.ok(g.activity>activity);
  assert.deepEqual(g.attackers,[1,3]);assert.equal(g.table.length,2);assert.equal(g.table[1].defense,null);
  assert.deepEqual(turnClock(g).playerIds,['p2']);assert.equal(turnClock(g).duration,30000);
  act(g,'p2',{type:'pass-on',cardId:'spades-6'});
  assert.equal(g.defender,3);assert.equal(g.table.length,3);assert.deepEqual(g.attackers,[2,0]);assert.equal(g.limit,4);
  for(const [suit,target]of [['clubs',0],['diamonds',1],['spades',2]])act(g,'p3',{type:'defend',cardId:`${suit}-7`,target});
  act(g,'p2',{type:'pass'});act(g,'p0',{type:'pass'});
  assert.equal(g.discard.length,6);assert.equal(g.attacker,3);assert.equal(g.round,2);
});

test('a matching trump offers defense and pass-on, while covered attacks, wrong ranks and insufficient hands forbid pass-on',()=>{
  const create=()=>fixture([[card(6),card(7,'spades')],[card(6,'hearts'),card(7),card(7,'hearts'),joker('black')],[card(8),card(9),card(10,'spades')]]);
  const g=create();act(g,'p0',{type:'attack',cardId:'clubs-6'});
  assert.deepEqual(legalActions(g,'p1').filter(a=>a.cardId==='hearts-6').map(a=>a.type),['defend','pass-on']);
  const before=JSON.stringify(g);
  assert.throws(()=>act(g,'p1',{type:'pass-on',cardId:'hearts-6',targetId:'p0'}));
  assert.throws(()=>act(g,'p1',{type:'pass-on',cardId:'hearts-7'}));assert.equal(JSON.stringify(g),before);
  act(g,'p1',{type:'defend',cardId:'clubs-7'});
  assert.equal(legalActions(g,'p1').some(a=>a.type==='pass-on'),false);
  act(g,'p0',{type:'attack',cardId:'spades-7'});
  const actions=legalActions(g,'p1');
  assert.ok(actions.some(a=>a.type==='defend'&&a.cardId==='hearts-7'));
  assert.ok(!actions.some(a=>a.type==='pass-on'||a.type==='transfer'));
  const afterDefense=JSON.stringify(g);
  assert.throws(()=>act(g,'p1',{type:'pass-on',cardId:'hearts-7'}));
  assert.throws(()=>act(g,'p1',{type:'transfer',cardId:'joker-black',targetId:'p2'}));
  assert.equal(JSON.stringify(g),afterDefense);
  const small=create();small.players[2].hand=[card(8)];act(small,'p0',{type:'attack',cardId:'clubs-6'});
  assert.equal(legalActions(small,'p1').some(a=>a.type==='pass-on'),false);
  const passed=create();act(passed,'p0',{type:'attack',cardId:'clubs-6'});act(passed,'p1',{type:'pass-on',cardId:'hearts-6'});
  assert.equal(passed.table[1].attack.suit,'hearts');assert.equal(passed.table[0].defense,null);
});

test('matching-rank pass-on skips finished seats, wraps with two players, and collects ordinary transfer cards on pickup',()=>{
  const g=fixture([[card(6),card(8),card(9)],[card(6,'diamonds'),card(10)],[card(11)],[card(12),card(13)]]);
  g.players[2].out=true;g.players[2].hand=[];
  act(g,'p0',{type:'attack',cardId:'clubs-6'});act(g,'p1',{type:'pass-on',cardId:'diamonds-6'});assert.equal(g.defender,3);
  act(g,'p3',{type:'take'});for(const id of ['p1','p0'])if(legalActions(g,id).some(a=>a.type==='pass'))act(g,id,{type:'pass'});
  assert.ok(g.players[3].hand.some(c=>c.id==='clubs-6'));assert.ok(g.players[3].hand.some(c=>c.id==='diamonds-6'));assert.equal(g.discard.length,0);
  const two=fixture([[card(6),card(8),card(9)],[card(6,'diamonds'),card(10)]]);
  act(two,'p0',{type:'attack',cardId:'clubs-6'});act(two,'p1',{type:'pass-on',cardId:'diamonds-6'});assert.equal(two.defender,0);
});
test('deal, deck size, lowest trump, and private public views', () => {
  for (let n = 2; n <= 8; n++) {
    const g = createGame(seats(n));
    assert.equal(g.deckSize, n > 6 ? 54 : 38);
    assert.equal(g.deck.length, g.deckSize - n * 6);
    assert.ok(g.players.every(p => p.hand.length === 6));
    const trumps = g.players.flatMap(p => p.hand.filter(c => c.suit === g.trump).map(c => ({ ...c, player: p.id })));
    if (trumps.length) assert.equal(g.players[g.attacker].id, trumps.sort((a, b) => a.rank - b.rank)[0].player);
    const view = gameView(g, 'p0');
    assert.equal(view.hand.length, 6);
    assert.ok(view.players.every(p => !('hand' in p)));
    assert.equal(gameView(g, null).hand.length, 0);
    assert.equal(gameView(g, null).legal.length, 0);
    if (g.deck.length) assert.equal(g.deck.at(-1).id, g.trumpCard.id);
  }
});
test('reject out-of-turn, forged, mismatched, and illegal defense cards without changing state', () => {
  const g = fixture([[card(6), card(9)], [card(7), card(8, 'spades')], [card(10)]]);
  const before = JSON.stringify(g);
  assert.throws(() => act(g, 'p1', { type: 'attack', cardId: 'clubs-7' }));
  assert.throws(() => act(g, 'p0', { type: 'attack', cardId: 'clubs-14' }));
  assert.equal(JSON.stringify(g), before);
  act(g, 'p0', { type: 'attack', cardId: 'clubs-6' });
  assert.throws(() => act(g, 'p1', { type: 'defend', cardId: 'spades-8' }));
  assert.throws(()=>act(g, 'p1', { type: 'defend', cardId: 'clubs-7', target: 999 }));
  act(g, 'p1', { type: 'defend', cardId: 'clubs-7', target: 0 });
  assert.equal(g.table[0].defense.id, 'clubs-7');
  assert.throws(() => act(g, 'p0', { type: 'attack', cardId: 'clubs-9' }));
});
test('pickup allows throw-ins, respects initial hand limit, and skips defender', () => {
  const g = fixture([[card(6), card(6, 'diamonds'), card(9)], [card(7), card(8)], [card(10), card(11)]]);
  act(g, 'p0', { type: 'attack', cardId: 'clubs-6' });
  act(g, 'p1', { type: 'take' });
  assert.equal(g.taking, true);
  act(g, 'p0', { type: 'attack', cardId: 'diamonds-6' });
  assert.equal(g.players[1].hand.length, 4);
  assert.equal(g.attacker, 2);
  assert.equal(g.defender, 0);
  assert.equal(g.discard.length, 0);
});
test('successful defense refills the original attacker first before deciding the Durak', () => {
  const deck = [card(8, 'spades'), card(9, 'spades'), card(10, 'spades')];
  const g = fixture([[card(6)], [card(7)]], { deck });
  act(g, 'p0', { type: 'attack', cardId: 'clubs-6' });
  act(g, 'p1', { type: 'defend', cardId: 'clubs-7' });
  assert.equal(g.discard.length, 2);
  assert.deepEqual(g.players[0].hand.map(c => c.id), ['spades-8', 'spades-9', 'spades-10']);
  assert.equal(g.players[1].out, true);
  assert.equal(g.finished, true);
  assert.equal(g.loser, 'p0');
});
test('refills run clockwise through the defender, wrap around, and skip full hands', () => {
  for(const stock of [3,7]) {
    const deck=Array.from({length:stock},(_,i)=>card(6+i,'spades'));
    const g=fixture([[card(9),card(10),card(11)],[card(12)],[card(6)],[card(7)]],{deck});
    g.options.startingHand=2;
    Object.assign(g,{attacker:2,refillAttacker:2,actor:2,defender:3,limit:1,attackers:[2,0]});
    act(g,'p2',{type:'attack',cardId:'clubs-6'});act(g,'p3',{type:'defend',cardId:'clubs-7'});
    assert.deepEqual(g.players[2].hand.map(c=>c.id),['spades-6','spades-7']);
    assert.deepEqual(g.players[3].hand.map(c=>c.id),stock===3?['spades-8']:['spades-8','spades-9']);
    assert.deepEqual(g.players[0].hand.map(c=>c.id),['clubs-9','clubs-10','clubs-11']);
    assert.deepEqual(g.players[1].hand.map(c=>c.id),stock===3?['clubs-12']:['clubs-12','spades-10']);
    assert.equal(g.deck.length,stock===3?0:2);assert.equal(g.discard.length,2);
  }
});

test('empty hands refill before going out and hands above the starting amount never draw', () => {
  const g=fixture([[card(6)],[card(7)]],{deck:Array.from({length:5},(_,i)=>card(8+i,'spades'))});
  g.options.startingHand=2;
  act(g,'p0',{type:'attack',cardId:'clubs-6'});
  assert.equal(g.players[0].out,false);
  act(g,'p1',{type:'defend',cardId:'clubs-7'});
  assert.equal(g.deck.length,1);assert.ok(g.players.every(p=>p.hand.length===2&&!p.out));assert.equal(g.finished,false);
  const taking=fixture([[card(6)],[card(7),card(8),card(9)],[card(10)]],{deck:[card(6,'spades'),card(7,'spades'),card(8,'spades'),card(9,'spades')]});
  taking.options.startingHand=2;
  act(taking,'p0',{type:'attack',cardId:'clubs-6'});act(taking,'p1',{type:'take'});act(taking,'p2',{type:'pass'});
  assert.equal(taking.players[1].hand.length,4);assert.equal(taking.players[0].hand.length,2);
  assert.equal(taking.players[2].hand.length,2);assert.equal(taking.deck.length,1);assert.equal(taking.discard.length,0);
});

test('a final successful defense can end in a draw', () => {
  const g = fixture([[card(6)], [card(7)]]);
  act(g, 'p0', { type: 'attack', cardId: 'clubs-6' });
  act(g, 'p1', { type: 'defend', cardId: 'clubs-7' });
  assert.equal(g.finished, true);
  assert.equal(g.loser, null);
  assert.deepEqual(gameView(g,null).winners,['p0','p1']);
});

test('phase clocks default to 30 seconds, with Pass only after covering',()=>{
  const g=fixture([[card(6),card(10)],[card(7),card(11)],[card(8),card(12)]]);
  assert.deepEqual(turnClock(g),{duration:30000,playerIds:['p0'],kind:'attack'});
  const opening=g.activity;act(g,'p0',{type:'attack',cardId:'clubs-6'});assert.ok(g.activity>opening);
  assert.deepEqual(turnClock(g),{duration:30000,playerIds:['p1'],kind:'defend'});
  assert.ok(!legalActions(g,'p0').some(a=>a.type==='pass'));
  act(g,'p1',{type:'defend',cardId:'clubs-7'});
  assert.deepEqual(turnClock(g),{duration:30000,playerIds:['p0','p2'],kind:'attack'});
  const activity=g.activity;act(g,'p0',{type:'pass'});assert.equal(g.activity,activity);
  assert.deepEqual(gameView(g,'p1').passedIds,['p0']);assert.deepEqual(turnClock(g).playerIds,['p2']);
  act(g,'p2',{type:'pass'});assert.equal(g.discard.length,2);assert.equal(g.round,2);
});

test('timeouts skip an opening attack, take unresolved cards, or burn a fully covered table',()=>{
  const g=fixture([[card(6),card(10)],[card(7),card(11)],[card(8),card(12)]]);
  const hands=g.players.map(p=>p.hand.map(c=>c.id));expireTurn(g);
  assert.equal(g.attacker,1);assert.deepEqual(g.players.map(p=>p.hand.map(c=>c.id)),hands);
  const pending=fixture([[card(6),card(10)],[card(7),card(11)],[card(8),card(12)]]);
  act(pending,'p0',{type:'attack',cardId:'clubs-6'});expireTurn(pending);
  assert.equal(pending.players[1].hand.length,3);assert.equal(pending.attacker,2);assert.equal(pending.discard.length,0);
  const covered=fixture([[card(6),card(10)],[card(7),card(11)],[card(8),card(12)]]);
  act(covered,'p0',{type:'attack',cardId:'clubs-6'});act(covered,'p1',{type:'defend',cardId:'clubs-7'});expireTurn(covered);
  assert.equal(covered.discard.length,2);assert.equal(covered.attacker,1);
});

test('the exposed trump is drawn last, and draw events reveal faces only to their owner',()=>{
  const trump=card(14,'hearts'),g=fixture([[card(6),card(10)],[card(7),card(11)],[card(8),card(12)]],{deck:[trump]});
  g.options.startingHand=2;g.trumpCard=trump;
  act(g,'p0',{type:'attack',cardId:'clubs-6'});act(g,'p1',{type:'defend',cardId:'clubs-7'});act(g,'p0',{type:'pass'});act(g,'p2',{type:'pass'});
  assert.equal(g.deck.length,0);assert.ok(g.players[0].hand.some(c=>c.id===trump.id));
  assert.deepEqual(gameView(g,'p0').draw.cards,[{playerId:'p0',cardId:trump.id,faceUp:true}]);
  assert.deepEqual(gameView(g,'p1').draw.cards,[{playerId:'p0',faceUp:true}]);
  assert.ok(gameView(g,null).draw.cards.every(d=>!('cardId' in d)));
});
test('attack priority and passing make all eligible players agree to end a bout', () => {
  const g = fixture([[card(6), card(10)], [card(7), card(11)], [card(7, 'spades'), card(12)]]);
  act(g, 'p0', { type: 'attack', cardId: 'clubs-6' });
  act(g, 'p1', { type: 'defend', cardId: 'clubs-7' });
  act(g, 'p0', { type: 'pass' });
  assert.equal(g.actor, 2);
  act(g, 'p2', { type: 'attack', cardId: 'spades-7' });
  assert.equal(g.actor, 1);
});
test('large tables restrict throw-ins to the defender’s two neighbors', () => {
  const g = createGame(seats(8));
  assert.equal(g.attackers.length, 2);
  assert.equal(g.attackers[0], g.attacker);
  assert.equal(g.attackers[1], (g.defender + 1) % 8);
});

test('both neighbors can add attacks before defense, and the defender can cover any pending card',()=>{
  const g=fixture([[card(6),card(6,'diamonds'),card(7)],[card(8),card(8,'diamonds'),card(8,'hearts'),card(8,'spades')],[card(6,'spades'),card(6,'hearts'),card(7,'diamonds')],[card(9)]]);
  g.attackers=[0,2];
  act(g,'p0',{type:'attack',cardId:'clubs-6'});
  assert.ok(legalActions(g,'p0').some(a=>a.cardId==='diamonds-6'));
  assert.ok(legalActions(g,'p2').some(a=>a.cardId==='spades-6'));
  assert.equal(legalActions(g,'p3').length,0);
  act(g,'p2',{type:'attack',cardId:'spades-6'});act(g,'p0',{type:'attack',cardId:'diamonds-6'});act(g,'p2',{type:'attack',cardId:'hearts-6'});
  assert.equal(g.table.length,4);assert.equal(g.actor,1);
  assert.ok(!legalActions(g,'p0').some(a=>a.type==='attack'));assert.ok(!legalActions(g,'p2').some(a=>a.type==='attack'));
  act(g,'p1',{type:'defend',cardId:'spades-8',target:1});assert.equal(g.table[0].defense,null);
  assert.equal(g.table[1].defense.id,'spades-8');assert.equal(g.phase,'defend');
  act(g,'p1',{type:'defend',cardId:'clubs-8',target:0});act(g,'p1',{type:'defend',cardId:'diamonds-8',target:2});act(g,'p1',{type:'defend',cardId:'hearts-8',target:3});
  assert.equal(g.discard.length,8);
});

test('late simultaneous attacks cannot exceed the defender hand and passing never discards pending attacks',()=>{
  const g=fixture([[card(6),card(6,'diamonds')],[card(7),card(7,'spades')],[card(6,'spades'),card(10)]]);
  act(g,'p0',{type:'attack',cardId:'clubs-6'});
  const late=legalActions(g,'p0').find(a=>a.cardId==='diamonds-6');assert.ok(late);
  act(g,'p2',{type:'attack',cardId:'spades-6'});
  const before=JSON.stringify(g);assert.throws(()=>act(g,'p0',late));assert.equal(JSON.stringify(g),before);
  assert.throws(()=>act(g,'p0',{type:'pass'}));assert.throws(()=>act(g,'p2',{type:'pass'}));
  assert.equal(g.phase,'defend');assert.equal(g.table.length,2);assert.equal(g.discard.length,0);
  act(g,'p1',{type:'defend',cardId:'clubs-7'});act(g,'p1',{type:'defend',cardId:'spades-7'});
  assert.equal(g.discard.length,4);
});
test('hundreds of complete bot games conserve every card and always reach a result', () => {
  for (let n = 2; n <= 8; n++) {
    for (let run = 0; run < 30; run++) {
      const g = createGame(seats(n));
      let moves = 0;
      while (!g.finished && moves++ < 15000) {
        const id = g.players[g.actor].id;
        assert.ok(legalActions(g, id).length);
        act(g, id, botAction(g));
        const all = [...g.deck, ...g.discard, ...g.players.flatMap(p => p.hand), ...g.table.flatMap(p => [p.attack, p.defense].filter(Boolean)), ...g.transfers.map(t=>t.card), ...g.leadJokers];
        assert.equal(all.length, g.deckSize);
        assert.equal(new Set(all.map(c => c.id)).size, g.deckSize);
        assert.ok(g.table.length <= g.limit);
      }
      assert.ok(g.finished, `Game with ${n} players did not finish`);
      assert.ok(g.players.filter(p => p.hand.length).length <= 1);
    }
  }
});


const joker = color => ({id:`joker-${color}`,suit:'jokers',rank:color==='red'?16:15});
test('jokers transfer an attack, chain to another defender, and preserve the first joker leader',()=>{
  const g=fixture([[card(6),card(9,'diamonds')],[joker('black'),card(9,'spades')],[joker('red'),card(10,'spades')],[card(7),card(10,'diamonds')]]);
  act(g,'p0',{type:'attack',cardId:'clubs-6'});
  act(g,'p1',{type:'transfer',cardId:'joker-black',targetId:'p2'});
  assert.equal(g.defender,2);assert.equal(g.jokerLeader,1);
  act(g,'p2',{type:'transfer',cardId:'joker-red',targetId:'p3'});
  assert.equal(g.defender,3);assert.equal(g.jokerLeader,1);assert.deepEqual(g.attackers,[2,0]);
  act(g,'p3',{type:'defend',cardId:'clubs-7'});
  act(g,'p2',{type:'pass'});act(g,'p0',{type:'pass'});
  assert.equal(g.attacker,1);assert.equal(g.defender,2);
  assert.equal(g.discard.length,4);assert.ok(g.discard.some(c=>c.id==='joker-black'));assert.ok(g.discard.some(c=>c.id==='joker-red'));
});
test('transfer targets must hold enough cards for every uncovered attack',()=>{
  const g=fixture([[card(6),card(7),card(8)],[joker('black'),card(14)],[card(9)],[card(10),card(11)]]);
  g.table=[{attack:card(8,'spades'),defense:null},{attack:card(8,'diamonds'),defense:null}];
  g.actor=1;g.phase='defend';
  assert.ok(!legalActions(g,'p1').some(a=>a.type==='transfer'&&a.targetId==='p2'));
  assert.throws(()=>act(g,'p1',{type:'transfer',cardId:'joker-black',targetId:'p2'}));
  assert.ok(legalActions(g,'p1').some(a=>a.type==='transfer'&&a.targetId==='p3'));
  act(g,'p1',{type:'transfer',cardId:'joker-black',targetId:'p3'});assert.equal(g.limit,2);
});
test('a transfer joker discards even when the new defender takes, and its first player leads next',()=>{
  const g=fixture([[card(6),card(10)],[joker('black'),card(12)],[card(7),card(11)]]);
  act(g,'p0',{type:'attack',cardId:'clubs-6'});act(g,'p1',{type:'transfer',cardId:'joker-black',targetId:'p2'});
  act(g,'p2',{type:'take'});act(g,'p1',{type:'pass'});act(g,'p0',{type:'pass'});
  assert.equal(g.attacker,1);assert.ok(g.discard.some(c=>c.id==='joker-black'));
  assert.ok(!g.players[2].hand.some(c=>c.id==='joker-black'));
});
test('a joker-only lead can discard one or both jokers on Pass, then moves clockwise',()=>{
  for(const both of [false,true]){
    const g=fixture([[joker('black'),joker('red')],[card(6),card(9)],[card(7),card(10)]]);
    assert.deepEqual(legalActions(g,'p0').map(a=>a.type),['lead-joker','lead-joker']);
    act(g,'p0',{type:'lead-joker',cardId:'joker-black'});
    if(both)act(g,'p0',{type:'lead-joker',cardId:'joker-red'});
    act(g,'p0',{type:'pass'});assert.equal(g.attacker,1);assert.equal(g.discard.length,both?2:1);
  }
});
test('game options control deck size, dealing, and permitted attackers',()=>{
  assert.throws(()=>createGame(seats(6),undefined,{startingHand:7}),/Not enough cards/);
  const g=createGame(seats(7),undefined,{startingHand:7,jokers:false,attackMode:'everyone'});
  assert.equal(g.deckSize,52);assert.ok(g.players.every(p=>p.hand.length===7));assert.equal(g.attackers.length,6);
  const small=createGame(seats(4),undefined,{startingHand:3,jokers:true,attackMode:'neighbors'});
  assert.equal(small.deckSize,38);assert.equal(small.attackers.length,2);assert.notEqual(small.trump,'jokers');
});


test('complete games conserve cards across starting-hand and attacker-rule options',()=>{
  for(let n=2;n<=8;n++)for(const startingHand of [1,3,7])for(const jokers of [false,true])for(const attackMode of ['neighbors','everyone']){
    if(n*startingHand>(n>6?52:36)+(jokers?2:0))continue;
    const g=createGame(seats(n),undefined,{startingHand,jokers,attackMode});let moves=0;
    while(!g.finished && moves++<15000){
      act(g,g.players[g.actor].id,botAction(g));
      const cards=[...g.deck,...g.discard,...g.players.flatMap(p=>p.hand),...g.table.flatMap(p=>[p.attack,p.defense].filter(Boolean)),...g.transfers.map(t=>t.card),...g.leadJokers];
      assert.equal(cards.length,g.deckSize);assert.equal(new Set(cards.map(c=>c.id)).size,g.deckSize);
    }
    assert.ok(g.finished,`Unfinished ${n}/${startingHand}/${jokers}/${attackMode}`);
  }
});

test('one and two Durak decks have unique physical cards, correct sizes and independent identical faces',()=>{
 for(const players of [2,8])for(const jokers of [false,true])for(const decks of [1,2]){
  const g=createGame(seats(players),undefined,{decks,jokers}),cards=[...g.deck,...g.players.flatMap(p=>p.hand)];
  assert.equal(cards.length,((players>6?52:36)+(jokers?2:0))*decks);assert.equal(g.deckSize,cards.length);assert.equal(new Set(cards.map(c=>c.id)).size,cards.length);
  assert.equal(cards.filter(c=>c.suit==='clubs'&&c.rank===6).length,decks);
 }
 const g=createGame(seats(2),()=>0,{decks:2,jokers:false});g.players[0].hand=[{id:'clubs-6',suit:'clubs',rank:6},{id:'clubs-6-deck-2',suit:'clubs',rank:6}];g.actor=0;g.attacker=0;g.defender=1;g.phase='attack';g.attackers=[0];g.table=[];g.limit=6;
 act(g,'p0',{type:'attack',cardId:'clubs-6-deck-2'});assert.equal(g.players[0].hand.length,1);assert.equal(g.players[0].hand[0].id,'clubs-6');
 for(const decks of [0,3,1.5,'2'])assert.throws(()=>createGame(seats(2),undefined,{decks}));
});
test('full two-deck Durak games conserve all physical copies through pickup, discard and refill',()=>{
 for(const count of [2,8]){
  const g=createGame(seats(count),undefined,{decks:2});let turns=0;
  while(!g.finished&&turns++<20000){act(g,g.players[g.actor].id,botAction(g));const cards=[...g.deck,...g.discard,...g.players.flatMap(p=>p.hand),...g.table.flatMap(p=>[p.attack,p.defense].filter(Boolean)),...g.transfers.map(t=>t.card),...g.leadJokers];assert.equal(cards.length,g.deckSize);assert.equal(new Set(cards.map(c=>c.id)).size,g.deckSize);}
  assert.ok(g.finished);
 }
});
