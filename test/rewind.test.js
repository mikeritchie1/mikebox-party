import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as rw from '../games/rewind.js';

const seats = count => Array.from({length:count}, (_,i) => ({id:'p' + i}));
const game = (count, options, rotation) => rw.createGame(seats(count), n => n - 1, options, rotation);
const move = (g, id, type, data = {}, context) => rw.act(g, id, {gameId:g.id, activity:g.activity, type, ...data}, context);
const guesser = g => g.players[g.actor];
const dj = g => g.players.find(player => player !== guesser(g)).id;

function listen(g) {
  move(g,dj(g),'play',{service:'youtube'});
  assert.equal(rw.turnClock(g).duration,g.clipSeconds * 1000);
  rw.expireTurn(g);
  assert.equal(g.phase,'pause');
}

function solve(g) {
  listen(g);
  const player = guesser(g);
  const slot = player.cards.filter(card => card.year <= g.song.year).length;
  move(g, player.id, 'place', {slot});
  move(g, player.id, 'year-next');
  move(g, player.id, 'verbal-next');
  assert.equal(rw.gameView(g,player.id).answer.year, g.song.year);
  move(g, player.id, 'bonus', {both:true});
}

test('Hitster deals starters and the mystery song from the selected pack and shuffles the turn order', () => {
  const packs = JSON.parse(readFileSync(new URL('../public/rewind/packs.json',import.meta.url)));
  const records = JSON.parse(readFileSync(new URL('../public/rewind/records.json',import.meta.url)));
  for (const pack of packs) {
    const g = rw.createGame(seats(5), () => 0, {pack:pack.id});
    const expected = new Set(pack.songIds ?? records.map(record => record.id));
    if (pack.songIds) assert.equal(rw.deckSizeFor(5,{pack:pack.id}),expected.size);
    else assert.ok(rw.deckSizeFor(5,{pack:pack.id}) < expected.size);
    const ids = [g.song.id, ...g.players.flatMap(player => player.cards.map(card => card.id))];
    assert.equal(new Set(ids).size, 6);
    assert.ok(ids.every(id => expected.has(id)));
    assert.deepEqual(g.players.map(player => player.id), ['p1','p2','p3','p4','p0']);
    assert.deepEqual(rw.gameView(g,'p1').guessing, ['p1']);
    assert.equal(rw.gameView(g,'p1').playlist, pack.label);
  }
  assert.deepEqual(rw.validateOptions(),{pack:'original',cardTarget:10,clipSeconds:15});
  assert.throws(() => rw.validateOptions({pack:'unknown'}), /song pack/);
  assert.throws(() => rw.validateOptions({clipSeconds:2}), /duration/);
  assert.throws(() => rw.validateOptions({cardTarget:11}), /card target/);
});

test('only a non-guesser can play or replay, and the selected duration drives the timer', () => {
  const g = game(2,{clipSeconds:5});
  const actor = guesser(g).id;
  const spectator = {spectatorIds:['watcher']};
  assert.equal(rw.gameView(g,actor).links,null);
  assert.equal(rw.gameView(g,actor).startTime,null);
  assert.equal(rw.gameView(g,'stranger',spectator).links,null);
  assert.ok(rw.gameView(g,'watcher',spectator).links.youtube.endsWith('&t=' + g.song.startTime + 's'));
  assert.deepEqual(rw.gameView(g,dj(g)).legal.map(action => action.service),['youtube','spotify']);
  assert.throws(() => move(g,actor,'play',{service:'youtube'}));
  assert.throws(() => move(g,dj(g),'play',{service:'bogus'}));
  move(g,'watcher','play',{service:'spotify'},spectator);
  assert.equal(rw.turnClock(g).duration,5000);
  assert.throws(() => move(g,actor,'sync'));
  assert.throws(() => move(g,actor,'cancel'));
  move(g,dj(g),'sync');
  rw.expireTurn(g);
  assert.throws(() => move(g,actor,'play',{service:'spotify'}));
  assert.throws(() => move(g,dj(g),'place',{slot:0}));
  assert.throws(() => move(g,actor,'place',{slot:99}));
  move(g,'watcher','play',{service:'spotify'},spectator);
  rw.expireTurn(g);
  move(g,actor,'place',{slot:0});
  assert.equal(rw.gameView(g,dj(g)).answer,null);
  assert.equal(rw.gameView(g,dj(g)).links,null);
  assert.throws(() => move(g,actor,'year-next',{activity:0}));
});

test('a bot DJs the human guesser on YouTube when no other human can DJ', () => {
  const g = game(3,{clipSeconds:5});
  const actor = guesser(g).id;
  const bot = dj(g);
  const other = g.players.find(player => player.id!==actor && player.id!==bot).id;
  const context = {botIds:[bot],connectedIds:[actor]};
  const view = rw.gameView(g,actor,context);
  assert.equal(g.phase,'ready');
  assert.equal(rw.turnClock(g),null);
  assert.equal(view.links,null);
  assert.equal(view.botYoutubeUrl,g.song.youtubeUrl + '&t=' + g.song.startTime + 's&autoplay=1');
  assert.equal(rw.gameView(g,bot,context).botYoutubeUrl,null);
  assert.equal(rw.gameView(g,actor,{...context,connectedIds:[actor,other]}).botYoutubeUrl,null);
  assert.equal(rw.gameView(g,actor,{...context,spectatorIds:['watcher']}).botYoutubeUrl,null);
  assert.throws(()=>move(g,actor,'play',{service:'youtube'},context));
  assert.throws(()=>move(g,bot,'bot-play',{},context));
  move(g,actor,'bot-play',{},context);
  assert.equal(g.dj,bot);
  assert.equal(g.service,'youtube');
  assert.deepEqual(rw.turnClock(g),{kind:'rewind',duration:5000,playerIds:[bot]});
  move(g,actor,'sync',{},context);
  rw.expireTurn(g);
  move(g,actor,'bot-play',{},context);
  assert.equal(g.phase,'listening');
  rw.expireTurn(g);
  const slot = guesser(g).cards.filter(card => card.year <= g.song.year).length;
  move(g,actor,'place',{slot},context);
  assert.ok(g.entries[actor].correct);
  assert.equal(rw.gameView(g,actor,context).botYoutubeUrl,null);
});

for (const count of [2,3,4,5]) {
  test('Hitster cycles in table order until someone reaches the card target with ' + count + ' players', () => {
    const g = game(count,{cardTarget:3});
    for (let i=0;i<=count;i++) {
      assert.equal(guesser(g).id, 'p' + (i % count));
      solve(g);
      assert.equal(g.finished, i === count);
      if (!g.finished) move(g,dj(g),'next');
    }
    assert.deepEqual(g.winners,['p0']);
    assert.equal(g.players[0].cards.length,3);
    for (const player of g.players) {
      assert.deepEqual(player.cards,player.cards.slice().sort((a,b) => a.year-b.year));
      assert.ok(!Object.hasOwn(player,'score'));
    }
    assert.throws(() => move(g,dj(g),'next'));
  });
}

test('Hitster swaps a song for one token and allows a card purchase to win', () => {
  const g = game(2,{cardTarget:3});
  const actor = guesser(g);
  const skipped = g.song;
  listen(g);
  move(g,actor.id,'skip');
  assert.equal(g.phase,'ready');
  assert.notEqual(g.song,skipped);
  assert.equal(actor.tokens,1);
  assert.throws(() => move(g,actor.id,'buy'));
  solve(g);
  move(g,dj(g),'next');
  actor.tokens = 3;
  move(g,actor.id,'buy');
  assert.equal(actor.tokens,0);
  assert.equal(actor.cards.length,3);
  assert.deepEqual(g.winners,[actor.id]);
  assert.ok(g.finished);
  assert.equal(rw.gameView(g,actor.id).answer,null);
});

test('the shared song rotation reserves across rooms, persists only plays, and reshuffles on exhaustion', t => {
  const directory = mkdtempSync(join(tmpdir(),'hitster-rotation-'));
  t.after(() => rmSync(directory,{recursive:true,force:true}));
  const file = join(directory,'rotation.json');
  const original = {pack:'original'};
  const rotation = rw.createSongRotation(file);
  const firstRoom = game(2,original,rotation);
  const secondRoom = game(2,original,rotation);
  assert.notEqual(firstRoom.song.id,secondRoom.song.id);
  assert.throws(() => readFileSync(file), {code:'ENOENT'});
  rw.releaseGame(secondRoom);
  listen(firstRoom);
  rw.releaseGame(firstRoom);
  const persisted = () => JSON.parse(readFileSync(file,'utf8'));
  assert.equal(persisted().original.length,1);
  assert.deepEqual(persisted().custom,persisted().original);

  const restarted = rw.createSongRotation(file);
  const played = new Set([firstRoom.song.id]);
  while (played.size < rw.deckSizeFor(2,original)) {
    const song = restarted.reserve('original',() => 0);
    assert.ok(!played.has(song.id));
    restarted.play(song);
    restarted.release(song);
    played.add(song.id);
  }
  const nextCycle = restarted.reserve('original',() => 0);
  assert.ok(played.has(nextCycle.id));
  assert.deepEqual(persisted().original,[]);
  assert.equal(persisted().custom.length,played.size);
  restarted.play(nextCycle);
  assert.equal(persisted().original.length,1);
});

test('alternate versions of a song count across overlapping playlists', () => {
  const records = JSON.parse(readFileSync(new URL('../public/rewind/records.json',import.meta.url)));
  const original = records.find(song => song.id === 129);
  const rock = records.find(song => song.id === 623);
  assert.equal(original.title, rock.title);
  assert.notEqual(original.youtubeId, rock.youtubeId);
  const rotation = rw.createSongRotation();
  rotation.play(original);
  for (let i=1; i<rw.deckSizeFor(2,{pack:'rock'}); i++) {
    const song = rotation.reserve('rock',() => 0);
    assert.notEqual(song.id,rock.id);
    rotation.play(song);
    rotation.release(song);
  }
});

test('All Songs includes every pack and finishes a rotation without repeating a song', () => {
  const records = JSON.parse(readFileSync(new URL('../public/rewind/records.json',import.meta.url)));
  const packs = JSON.parse(readFileSync(new URL('../public/rewind/packs.json',import.meta.url)));
  const rotation = rw.createSongRotation();
  const random = () => 0;
  const seen = new Set();
  const uniqueCount = rw.deckSizeFor(2,{pack:'custom'});
  assert.equal(packs.find(pack => pack.id === 'custom').label,'All Songs');
  const popPunk = packs.find(pack => pack.id === 'pop-punk');
  assert.equal(popPunk.label,'Pop Punk');
  assert.equal(popPunk.songIds.length,100);
  assert.ok(uniqueCount < records.length);
  for (let i=0; i<uniqueCount; i++) {
    const song = rotation.reserve('custom',random);
    const title = song.title.replace(/\s*[-–]\s*(?:(?:\d{4}\s+)?remaster(?:ed)?.*|main version.*)$/i,'');
    const labels = [song.youtubeId,[song.artist,title].join(' ').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')];
    if (song.spotifyUrl?.includes('/track/')) labels.push(song.spotifyUrl);
    for (const label of labels) {
      assert.ok(!seen.has(label),`Repeated ${song.title}`);
      seen.add(label);
    }
    rotation.play(song);
    rotation.release(song);
  }
  assert.ok(seen.has(rotation.reserve('custom',random).youtubeId));
});
