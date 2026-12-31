import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as rw from '../games/rewind.js';

const game = count => rw.createGame(Array.from({length:count},(_,i)=>({id:'p'+i})), n => n-1);
const move = (g,id,type,data={}) => rw.act(g,id,{gameId:g.id,activity:g.activity,turn:g.index+1,type,...data});
function listen(g) {
  move(g,'p1','play',{service:'youtube'});
  assert.equal(rw.turnClock(g).duration,g.deck[g.index].duration*1000);
  rw.expireTurn(g);
  assert.equal(g.phase,'pause');

}

test('Rewind draws starters, mystery cards and reserves from the selected pack',()=>{
  const packs = JSON.parse(readFileSync(new URL('../public/rewind/packs.json',import.meta.url)));
  const records = JSON.parse(readFileSync(new URL('../public/rewind/records.json',import.meta.url)));
  for (const pack of packs) {
    const game = rw.createGame([{id:'p0'},{id:'p1'}],n=>n-1,{pack:pack.id});
    const expected = records.filter(record=>!pack.songIds || pack.songIds.includes(record.id));
    assert.equal(rw.deckSizeFor(2,{pack:pack.id}),expected.length);
    assert.deepEqual(new Set([...game.deck,...game.reserve].map(song=>song.id)),
      new Set(expected.slice(2).map(song=>song.id)));
    assert.deepEqual(game.players.map(player=>player.cards[0].title),expected.slice(0,2).map(song=>song.title));
  }
  assert.throws(()=>rw.validateOptions({pack:'unknown'}),/song pack/);
});

test('Rewind rejects stale, spectator, out-of-turn and invalid placements',()=>{
  const g=game(2);
  assert.equal(rw.gameView(g,'spectator').links,null);
  assert.throws(()=>move(g,'spectator','play',{service:'spotify'}));
  assert.throws(()=>move(g,'p0','play',{service:'invalid'}));
  move(g,'p0','play',{service:'spotify'});
  assert.throws(()=>move(g,'p1','play',{service:'youtube'}));
  move(g,'p1','sync');
  move(g,'p0','cancel');
  listen(g);
  assert.throws(()=>move(g,'p1','place',{slot:0}));
  assert.throws(()=>move(g,'p0','place',{slot:99}));
  assert.throws(()=>move(g,'p0','bonus',{both:true,exact:true}));
  assert.throws(()=>move(g,'p0','place',{slot:2}));
  move(g,'p0','place',{slot:0});
  assert.equal(rw.gameView(g,'p1').answer,null);
  move(g,'p0','year-next');
  assert.equal(rw.gameView(g,'p1').answer,null);
  move(g,'p0','verbal-next');
  assert.equal(rw.gameView(g,'p1').answer.year,g.deck[0].year);
  move(g,'p0','bonus',{both:true,exact:true});
  assert.equal(g.players[0].score,1);
  assert.equal(g.players[0].tokens,3);
  assert.equal(g.players[0].cards.length,1);
  assert.throws(()=>move(g,'p0','bonus',{both:true,exact:true}));
  assert.throws(()=>move(g,'p0','next',{activity:0}));
});

for (const count of [2,3,4,5]) test('fair five-song match for '+count+' players',()=>{
  const g=game(count);
  assert.ok(g.players.every(p=>p.cards.length===1 && p.tokens===2));
  assert.equal(new Set(g.players.map(p=>p.cards[0].title)).size,count);
  for (let i=0;i<5;i++) {
    const view=rw.gameView(g,'p0');
    assert.equal(view.answer,null);
    assert.equal(view.deck,undefined);
    assert.equal(view.turn,i+1);
    listen(g);
    const activity=g.activity;
    for (const id of view.guessing) {
      const p=g.players.find(p=>p.id===id);
      const slot=p.cards.filter(c=>c.year<=g.deck[i].year).length;
      assert.deepEqual(rw.gameView(g,id).entries,{});
      move(g,id,'place',{slot,activity});
    }
    for (const id of view.guessing) move(g,id,'year-next');
    for (const id of view.guessing) move(g,id,'verbal-next');
    const reveal=g.activity;
    for (const id of view.guessing) move(g,id,'bonus',{both:false,exact:false,activity:reveal});
    assert.equal(g.finished,i===4);
    if (!g.finished) move(g,'p0','next');
  }
  for (const p of g.players) {
    assert.equal(p.score,2*(Math.floor(5/count)+5%count));
    assert.equal(p.cards.length,1+p.score/2);
    assert.deepEqual(p.cards,p.cards.slice().sort((a,b)=>a.year-b.year));
  }
  assert.equal(g.winners.length,count);
  assert.throws(()=>move(g,'p1','next'));
});

test('Rewind spends tokens on a fresh record or a card in chronological order',()=>{
  const g=game(2);
  const skipped=g.deck[0];
  listen(g);
  move(g,'p0','skip');
  assert.equal(g.phase,'ready');
  assert.notEqual(g.deck[0],skipped);
  assert.equal(g.players[0].tokens,1);
  assert.throws(()=>move(g,'p0','buy'));
  g.players[0].tokens=3;
  move(g,'p0','buy');
  assert.equal(g.players[0].tokens,0);
  assert.equal(g.players[0].cards.length,2);
  assert.ok(g.players[0].cards[0].year<=g.players[0].cards[1].year);
});
