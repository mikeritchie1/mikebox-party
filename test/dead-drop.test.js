import test from 'node:test';
import assert from 'node:assert/strict';
import { act, botAction, createGame, gameView } from '../games/dead-drop.js';

const seats = Array.from({length: 8}, (_, i) => ({ id: 'p'+i, token: 'secret' }));
const host = { hostId:'watcher' };
const active = g => g.players[g.actor]?.id ?? host.hostId;
function move(g, type, data={}, id=active(g)) {
  act(g, id, { type, gameId:g.id, activity:g.activity, ...data }, host);
}
function start(size=6) {
  const g = createGame(seats.slice(0,size), () => 0);
  move(g,'begin');
  return g;
}
const flip = (g, role) => move(g,'flip',{index:g.cards.findIndex(c => !c.open && c.role === role)});

test('host can set up from the spectator seats, no key leaks before confirmation', () => {
  assert.throws(() => createGame(seats.slice(0,3)));
  const g = createGame(seats);
  const before = gameView(g, 'p0', host);
  assert.equal(before.cards.length,20);
  assert.equal(new Set(before.cards.map(c => c.word)).size,20);
  assert.ok(before.cards.every(c => c.role === null));
  assert.throws(() => move(g,'begin',{},'p0'));
  move(g,'randomize');
  assert.deepEqual(g.cards.map(c=>c.role).sort(), [
    'assassin', ...Array(6).fill('blue'), ...Array(7).fill('neutral'), ...Array(6).fill('red')
  ]);
  assert.ok(g.cards.every(c => !before.cards.some(old => old.word === c.word)));
  move(g,'shuffle');
  const chosen = g.players.find(p => !p.handler);
  move(g,'handler',{id:chosen.id});
  assert.equal(chosen.handler,true);
  assert.equal(g.players.filter(p=>p.handler).length,2);
  const words = g.cards.map(c => c.word);
  move(g,'begin');
  for(const id of [...seats.map(p => p.id), host.hostId]) {
    const view = gameView(g,id,host);
    assert.deepEqual(view.cards.map(c => c.word), words);
    const key = g.players.some(p => p.id === id && p.handler);
    assert.equal(view.key,key);
    assert.ok(view.cards.every((c,i) => c.role === (key ? g.cards[i].role : null)));
    assert.doesNotMatch(JSON.stringify(view),/secret|hint|family/);
  }
  assert.throws(() => move(g,'randomize'));
});

test('only legal clues and current moves are accepted, including spoken clues', () => {
  const g = start(4);
  for (const word of ['two words',g.cards[0].word.toUpperCase(), '12', 'a'.repeat(21)]) {
    assert.throws(() => move(g,'clue',{word,count:2}));
  }
  assert.throws(() => move(g,'clue',{word:'hint',count:7}));
  move(g,'clue',{word:'',count:2});
  assert.throws(() => move(g,'end'));
  assert.throws(() => move(g,'flip',{index:0},'p0'));
  assert.throws(() => move(g,'flip',{index:20}));
  const activity = g.activity;
  flip(g,'red');
  assert.throws(() => move(g,'flip',{index:g.last.index}));
  assert.throws(() => move(g,'end',{activity}));
  move(g,'end');
  assert.equal(g.team,'blue');
  assert.equal(g.phase,'clue');
});

test('guessers rotate, neutrals end the turn without scoring and enemy agents can award a win', () => {
  const g = start();
  move(g,'clue',{word:'stealth',count:2});
  assert.equal(active(g),'p2');
  flip(g,'red');
  assert.equal(active(g),'p4');
  assert.equal(g.left,1);
  assert.equal(gameView(g,'watcher',host).cards.filter(c => c.role).length,1);
  flip(g,'red');
  assert.equal(g.team,'blue');
  assert.equal(g.scores.red,2);
  for(let red=3;red<=6;red++) {
    move(g,'clue',{word:'stealth',count:2});
    flip(g,'red');
    if(!g.finished) {
      assert.equal(g.team,'red');
      move(g,'clue',{word:'stealth',count:2});
      flip(g,'neutral');
      assert.equal(g.team,'blue');
      assert.deepEqual(g.scores,{red,blue:0});
    }
  }
  assert.equal(g.winner,'red');
  assert.equal(g.scores.red,6);
  assert.ok(gameView(g,'watcher',host).cards.every(c => c.role));
  assert.throws(() => move(g,'begin'));
});

test('either team loses immediately on the assassin, even when ahead', () => {
  for (const team of ['red','blue']) {
    const g = start();
    if (team === 'blue') {
      move(g,'clue',{word:'',count:1});
      flip(g,'neutral');
    }
    move(g,'clue',{word:'',count:2});
    flip(g,team);
    flip(g,'assassin');
    assert.equal(g.finished,true);
    assert.equal(g.winner,team === 'red' ? 'blue' : 'red');
    assert.equal(g.scores[g.winner],0);
    assert.equal(g.scores[team],1);
    assert.equal(g.last.point,null);
    assert.throws(()=>move(g,'end'));
  }
});

test('house players complete random boards, with no access to the key needed to guess', () => {
  for(let i=0;i<100;i++) {
    const g = createGame(seats.slice(0,4+i%5));
    move(g,'begin');
    while(!g.finished) {
      const id = active(g);
      const action = botAction(g,id,host);
      assert.ok(g.activity <= 40);
      act(g,id,action,host);
    }
    if(g.cards[g.last.index].role === 'assassin') assert.notEqual(g.winner,g.last.team);
    else assert.equal(g.scores[g.winner],6);
  }
});
