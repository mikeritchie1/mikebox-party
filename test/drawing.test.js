import test from 'node:test';
import assert from 'node:assert/strict';
import * as drawing from '../games/drawing.js';
import { createPartyServer } from '../server.js';
import { io } from 'socket.io-client';
const players=n=>Array.from({length:n},(_,i)=>({id:`p${i}`,name:`Player ${i}`}));
const ink=[{color:'#123456',size:10,tool:'brush',points:[[100,100],[200,200]]}];

test('ready drawings can be revised without removing readiness until the round closes',()=>{
  const g=drawing.createGame(players(2));g.round=1;g.phase='drawing';
  drawing.act(g,'p0',{type:'submit',round:1,strokes:ink});
  const revised=[...ink,{...ink[0],points:[[300,300]]}];
  assert.equal(drawing.saveDraft(g,'p0',{round:1,strokes:revised}),false);
  assert.deepEqual(g.ready,['p0']);assert.deepEqual(g.drafts.p0.strokes,revised);
  assert.throws(()=>drawing.act(g,'p0',{type:'submit',round:1,strokes:ink}),/already ready/);
  assert.deepEqual(g.ready,['p0']);assert.deepEqual(g.drafts.p0.strokes,revised);
  assert.throws(()=>drawing.saveDraft(g,'p0',{round:1,strokes:[{...ink[0],size:999}]}),/brush/);
  assert.throws(()=>drawing.saveDraft(g,'p0',{round:0,strokes:ink}),/closed/);
  drawing.act(g,'p1',{type:'submit',round:1,strokes:ink});
  assert.equal(g.phase,'settling');
  assert.throws(()=>drawing.saveDraft(g,'p0',{round:1,strokes:ink}),/closed/);
  drawing.expireTurn(g);assert.deepEqual(g.books[1].pages[0].strokes,revised);
});

test('2–8 booklets pass left, alternate pages, keep history private, and reveal under their owner’s control',()=>{
  for(let n=2;n<=8;n++){
    const seats=players(n),g=drawing.createGame(seats);
    for(let round=0;round<n;round++){
      if(round===0)assert.equal(drawing.turnClock(g),null);else assert.equal(drawing.turnClock(g).duration,60000);
      for(let i=0;i<n;i++){
        const v=drawing.gameView(g,seats[i].id),bookIndex=(i-round+n)%n;
        assert.equal(v.previous?.authorId,round?seats[(i-1+n)%n].id:undefined);
        if(round===1)assert.equal(v.previous.text,`book ${bookIndex}`);
        assert.equal(v.books,undefined);assert.equal(v.drafts,undefined);
      }
      assert.equal(drawing.gameView(g,'spectator').previous,undefined);
      for(const p of seats)drawing.act(g,p.id,{type:'submit',round,...round%2?{strokes:ink}:{text:round?`guess ${round}`:`book ${seats.indexOf(p)}`}});
      const held=drawing.gameView(g,seats[0].id);
      assert.equal(held.phase,'settling');
      assert.equal(held.round,round);
      assert.equal(held.submitted,true);
      assert.equal(held.bookletOwners[seats[0].id],seats[(n-round)%n].id);
      drawing.expireTurn(g);
      if(round<n-1){
        assert.equal(g.phase,'passing');
        assert.equal(drawing.gameView(g,seats[0].id).previous,undefined);
        drawing.expireTurn(g);
      }
    }
    assert.equal(g.phase,'returning');assert.equal(g.books.length,n);
    assert.deepEqual(drawing.gameView(g,'spectator').bookletOwners,Object.fromEntries(seats.map(p=>[p.id,p.id])));
    assert.throws(()=>drawing.act(g,seats[0].id,{type:'start-book'}),/return/);
    drawing.expireTurn(g);
    assert.equal(g.phase,'reveal-ready');
    assert.equal(drawing.gameView(g,'spectator').reveal,undefined);
    for(let b=n-1;b>=0;b--){
      assert.equal(g.books[b].pages.length,n);
      assert.equal(g.books[b].pages[0].text,`book ${b}`);
      assert.equal(g.books[b].pages.at(-1).kind,n%2?'text':'drawing');
      drawing.act(g,seats[b].id,{type:'start-book'});
      assert.throws(()=>drawing.act(g,seats[b].id,{type:'start-book'}),/already presenting/);
      assert.equal(drawing.turnClock(g).duration,1000);
      assert.equal(drawing.gameView(g,'spectator').volunteerId,seats[b].id);
      assert.equal(drawing.gameView(g,'spectator').reveal,undefined);
      assert.throws(()=>drawing.act(g,seats[b].id,{type:'next'}),/Wait/);
      drawing.expireTurn(g);
      assert.throws(()=>drawing.act(g,seats[(b+1)%n].id,{type:'next'}),/owner/);
      assert.throws(()=>drawing.act(g,seats[b].id,{type:'finish-book'}),/unavailable/);
      assert.equal(drawing.gameView(g,'spectator').reveal.cover,false);
      drawing.act(g,seats[b].id,{type:'back'});
      assert.equal(drawing.gameView(g,'spectator').reveal.page,null);
      drawing.act(g,seats[b].id,{type:'next'});
      const opening=drawing.gameView(g,'spectator').reveal;
      assert.equal(opening.pageIndex,0);assert.equal(opening.page.text,`book ${b}`);
      drawing.act(g,seats[b].id,{type:'next'});drawing.act(g,seats[b].id,{type:'back'});assert.equal(g.revealPage,0);
      for(let p=1;p<n;p++)drawing.act(g,seats[b].id,{type:'next'});
      drawing.act(g,seats[b].id,{type:'back'});assert.equal(g.revealPage,n-2);
      drawing.act(g,seats[b].id,{type:'next'});drawing.act(g,seats[b].id,{type:'finish-book'});
      assert.equal(g.phase,'closing');
      assert.ok(drawing.gameView(g,'spectator').shownIds.includes(seats[b].id));
      drawing.expireTurn(g);
      if(b)assert.throws(()=>drawing.act(g,seats[b].id,{type:'start-book'}),/already been shown/);
    }
    assert.equal(g.finished,true);
    assert.deepEqual(drawing.gameView(g,null).places,Object.fromEntries(seats.map(p=>[p.id,1])));
  }
});

test('first-pass likes are private per voter, score the page author, and freeze for replays',()=>{
  const seats=players(3),g=drawing.createGame(seats);
  for(let round=0;round<seats.length;round++){
    for(const p of seats)drawing.act(g,p.id,{type:'submit',round,...round===1?{strokes:ink}:{text:'A kite'}});
    drawing.expireTurn(g);
    drawing.expireTurn(g);
  }
  assert.deepEqual(drawing.gameView(g,null).likes,{p0:0,p1:0,p2:0});
  drawing.act(g,'p0',{type:'start-book'});
  drawing.expireTurn(g);
  const vote={type:'like-page',ownerId:'p0',pageIndex:1,liked:true};
  assert.throws(()=>drawing.act(g,'p1',{...vote,pageIndex:0}),/closed/);
  drawing.act(g,'p0',{type:'next'});
  const activity=g.activity;
  assert.throws(()=>drawing.act(g,'p1',vote),/own page/);
  assert.throws(()=>drawing.act(g,'spectator',vote),/Players only/);
  assert.throws(()=>drawing.act(g,'p2',{...vote,ownerId:'p2'}),/closed/);
  drawing.act(g,'p2',vote);
  drawing.act(g,'p2',vote);
  drawing.act(g,'p0',vote);
  assert.equal(g.activity,activity);
  assert.deepEqual(drawing.gameView(g,null).likes,{p0:0,p1:2,p2:0});
  assert.equal(drawing.gameView(g,'p2').reveal.liked,true);
  assert.equal(drawing.gameView(g,'p1').reveal.canLike,false);
  assert.equal(drawing.gameView(g,null).reveal.page.likedBy,undefined);
  drawing.act(g,'p2',{...vote,liked:false});
  assert.equal(drawing.gameView(g,'p1').reveal.likeCount,1);
  drawing.act(g,'p2',vote);
  drawing.act(g,'p0',{type:'next'});
  assert.throws(()=>drawing.act(g,'p0',vote),/closed/);
  drawing.act(g,'p0',{...vote,pageIndex:2});
  assert.deepEqual(drawing.gameView(g,'p0').likes,{p0:0,p1:2,p2:1});
  drawing.act(g,'p0',{type:'finish-book'});
  drawing.expireTurn(g);
  for(const owner of ['p1','p2']){
    drawing.act(g,owner,{type:'start-book'});
    drawing.expireTurn(g);
    for(const type of ['next','next','finish-book'])drawing.act(g,owner,{type});
    drawing.expireTurn(g);
  }
  assert.deepEqual(drawing.gameView(g,null).places,{p0:-1,p1:1,p2:2});
  drawing.act(g,'p0',{type:'start-book'});
  drawing.expireTurn(g);
  drawing.act(g,'p0',{type:'next'});
  assert.equal(drawing.gameView(g,'p0').reveal.canLike,false);
  assert.equal(drawing.gameView(g,'p0').reveal.likeCount,2);
  assert.throws(()=>drawing.act(g,'p0',{...vote,liked:false}),/closed/);
});

test('autosaved drafts survive deadlines, readiness keeps a fixed clock, and stale/forged pages are rejected',()=>{
  const g=drawing.createGame(players(3));
  const limit=drawing.gameView(g,'p0').phraseLimit;
  drawing.saveDraft(g,'p0',{round:0,text:'a'.repeat(limit)});
  assert.throws(()=>drawing.saveDraft(g,'p0',{round:0,text:'a'.repeat(limit+1)}),/characters/);
  drawing.saveDraft(g,'p0',{round:0,text:'unfinished thought'});
  drawing.act(g,'p1',{type:'submit',round:0,text:'ready'});
  assert.equal(g.activity,0);assert.equal(drawing.gameView(g,'p2').draft,null);
  assert.throws(()=>drawing.saveDraft(g,'p1',{round:0,text:'changed'}),/closed/);
  assert.throws(()=>drawing.saveDraft(g,'stranger',{round:0,text:'bad'}),/Players/);
  drawing.expireTurn(g);assert.equal(g.round,0);drawing.act(g,'p0',{type:'submit',round:0,text:'unfinished thought'});drawing.act(g,'p2',{type:'submit',round:0,text:'last phrase'});
  drawing.expireTurn(g);drawing.expireTurn(g);
  assert.equal(g.books[0].pages[0].text,'unfinished thought');assert.equal(g.books[2].pages[0].text,'last phrase');
  assert.throws(()=>drawing.saveDraft(g,'p0',{round:0,text:'late'}),/closed/);
  assert.throws(()=>drawing.saveDraft(g,'p0',{round:1,strokes:[{...ink[0],points:[[NaN,2]]}]}),/inside/);
  assert.throws(()=>drawing.saveDraft(g,'p0',{round:1,strokes:[{...ink[0],color:'url(bad)'}]}),/brush/);
  drawing.saveDraft(g,'p0',{round:1,strokes:ink});drawing.expireTurn(g);drawing.expireTurn(g);
  assert.deepEqual(g.books[2].pages[1].strokes,ink);
  drawing.expireTurn(g);
  drawing.expireTurn(g);
  drawing.expireTurn(g);
  drawing.expireTurn(g);
  assert.throws(()=>drawing.act(g,'p1',{type:'start-book',ownerId:'p0'},{hostId:'host-spectator'}),/own booklet/);
  assert.throws(()=>drawing.act(g,'host-spectator',{type:'start-book',ownerId:'p0'}),/Players only/);
  drawing.act(g,'p0',{type:'start-book'});
  drawing.expireTurn(g);
  assert.equal(g.revealPage,0);
  assert.throws(()=>drawing.act(g,'host-spectator',{type:'next'},{hostId:'host-spectator',connectedIds:['p0']}),/owner/);
  assert.throws(()=>drawing.act(g,'p1',{type:'next'},{hostId:'p1',connectedIds:[]}),/owner/);
  drawing.act(g,'p0',{type:'next'});assert.equal(g.revealPage,1);
});

test('most recent volunteers present first and bots present in order after all humans',()=>{
  const g=drawing.createGame(players(5));
  g.phase='reveal-ready';
  g.round=g.players.length;
  for(const book of g.books)book.pages=[{kind:'text',text:'Opening'},{kind:'drawing',strokes:ink}];
  const bots={botIds:['p3','p4']};
  assert.equal(drawing.turnClock(g,bots),null);
  drawing.act(g,'p0',{type:'start-book'});
  drawing.expireTurn(g,bots);
  const activity=g.activity;
  drawing.act(g,'p1',{type:'start-book'});
  drawing.act(g,'p2',{type:'start-book'});
  assert.throws(()=>drawing.act(g,'p1',{type:'start-book'}),/already in the queue/);
  assert.equal(g.activity,activity);
  assert.deepEqual(drawing.gameView(g,null).volunteerQueue,['p2','p1']);
  for(const [index,id] of ['p0','p2','p1'].entries()){
    if(index)drawing.expireTurn(g,bots);
    assert.equal(drawing.turnClock(g,bots),null);
    drawing.act(g,id,{type:'next'});
    drawing.act(g,id,{type:'finish-book'});
    drawing.expireTurn(g,bots);
  }
  for(const id of bots.botIds){
    assert.equal(drawing.turnClock(g,bots).kind,'bot-volunteer');
    drawing.expireTurn(g,bots);
    assert.equal(drawing.gameView(g,null).volunteerId,id);
    drawing.expireTurn(g,bots);
    assert.equal(drawing.turnClock(g,bots).kind,'bot-page');
    assert.throws(()=>drawing.act(g,'p0',{type:'next'}),/owner/);
    drawing.expireTurn(g,bots);
    assert.equal(g.revealPage,1);
    drawing.expireTurn(g,bots);
    drawing.expireTurn(g,bots);
  }
  assert.equal(g.finished,true);
  assert.deepEqual(g.shownIds,['p0','p2','p1','p3','p4']);
  assert.equal(drawing.turnClock(g,bots),null);
});

test('drawing rooms share discovery, ready checks, private drafts, spectators, server deadlines and lobby return',async t=>{
  const party=createPartyServer({timerScale:.015,botDelay:10});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
  const url=`http://127.0.0.1:${party.http.address().port}`,clients=[];
  t.after(async()=>{clients.forEach(c=>c.disconnect());await party.close();});
  const connect=async()=>{const c=io(url,{transports:['websocket']});clients.push(c);c.on('state',s=>c.state=s);await new Promise(r=>c.on('connect',r));return c;};
  const ask=(c,event,data={})=>new Promise(r=>c.emit(event,data,r));
  const host=await connect(),guest=await connect(),watch=await connect();
  const created=await ask(host,'create-room',{game:'drawing',name:'Host'});assert.equal(created.ok,true);
  const code=created.code;await ask(guest,'join-room',{code,name:'Guest'});await ask(watch,'join-room',{code,name:'TV',spectator:true});
  const rooms=await(await fetch(url+'/api/rooms')).json();assert.equal(rooms[0].game,'drawing');
  assert.equal((await ask(host,'start-game')).ok,false);
  await ask(host,'set-ready',{ready:true});await ask(guest,'set-ready',{ready:true});await ask(host,'start-game');
  const until=async pred=>{const end=Date.now()+4000;while(!pred()){assert.ok(Date.now()<end);await new Promise(r=>setTimeout(r,10));}};
  assert.equal(host.state.opening.phase,'waiting');
  assert.equal((await ask(host,'game-draft',{round:0,text:'Too soon'})).ok,false);
  await until(()=>!host.state.opening&&host.state.game.phase==='text');
  const room=party.rooms.get(code),initialDeadline=room.turnEndsAt;
  await ask(host,'game-draft',{round:0,text:'saved before timeout'});
  await ask(guest,'move',{type:'submit',round:0,text:'guest phrase'});
  assert.equal(room.turnEndsAt,initialDeadline);assert.equal(watch.state.game.draft,undefined);assert.equal(guest.state.game.draft.text,'guest phrase');
  assert.equal((await ask(guest,'game-draft',{round:0,text:'guest phrase'})).ok,true);
  assert.ok(room.game.ready.includes(guest.state.selfId));
  assert.equal((await ask(guest,'game-draft',{round:0,text:'revised phrase'})).ok,true);
  assert.equal(guest.state.game.submitted,false);
  assert.equal(guest.state.game.draft.text,'revised phrase');
  await ask(guest,'move',{type:'submit',round:0,text:'revised phrase'});
  assert.equal(initialDeadline,null);assert.equal(room.game.round,0);await ask(host,'move',{type:'submit',round:0,text:'saved before timeout'});
  await until(()=>host.state.game.phase==='drawing'&&guest.state.game.phase==='drawing');assert.equal(guest.state.game.previous.text,'saved before timeout');
  await ask(host,'game-draft',{round:1,strokes:ink});
  await ask(host,'move',{type:'submit',round:1,strokes:ink});
  const drawingDeadline=room.turnEndsAt;
  assert.equal((await ask(host,'move',{type:'unready',round:0})).ok,false);
  assert.equal((await ask(host,'move',{type:'unready',round:1})).ok,true);
  assert.equal(room.turnEndsAt,drawingDeadline);
  assert.deepEqual(host.state.game.draft.strokes,ink);
  await until(()=>host.state.game.phase==='reveal-ready');
  room.hostId=watch.state.selfMemberId;
  assert.equal((await ask(watch,'move',{type:'start-book',ownerId:host.state.selfId})).ok,false);
  assert.equal((await ask(watch,'move',{type:'next'})).ok,false);
  assert.equal((await ask(watch,'reaction',{emoji:'clap'})).ok,false);
  assert.equal((await ask(watch,'back-to-lobby')).ok,false);
  room.hostId=host.state.selfId;
  const first=guest,second=host;
  assert.equal((await ask(first,'move',{type:'start-book'})).ok,true);
  assert.equal((await ask(second,'move',{type:'start-book'})).ok,true);
  assert.deepEqual(room.game.volunteerQueue,[second.state.selfId]);
  await until(()=>first.state.game.phase==='reveal');
  await ask(first,'move',{type:'next'});await ask(first,'move',{type:'finish-book'});
  await until(()=>second.state.game.phase==='reveal');
  await ask(second,'move',{type:'next'});await ask(second,'move',{type:'finish-book'});
  await until(()=>room.game.finished);
  assert.equal(room.game.finished,true);assert.equal((await ask(guest,'back-to-lobby')).ok,false);
  const completed=room.game;
  const shown=[...completed.shownIds];
  for(let repeat=0;repeat<2;repeat++){
    assert.equal((await ask(first,'move',{type:'start-book'})).ok,true);
    assert.equal((await ask(first,'move',{type:'start-book'})).ok,false);
    await until(()=>first.state.game.phase==='reveal');
    assert.equal(first.state.game.finished,true);
    assert.equal(first.state.game.reveal.pageIndex,0);
    await ask(first,'move',{type:'next'});
    assert.equal((await ask(first,'move',{type:'finish-book'})).ok,true);
    await until(()=>first.state.game.phase==='reveal-ready');
    assert.deepEqual(completed.shownIds,shown);
    assert.equal(first.state.game.reveal,undefined);
  }
  await ask(guest,'move',{type:'start-book'});
  await until(()=>guest.state.game.phase==='reveal');
  assert.equal((await ask(guest,'restart-game')).ok,false);
  room.hostId=watch.state.selfMemberId;
  assert.equal((await ask(watch,'restart-game')).ok,true);
  assert.notEqual(room.game.id,completed.id);
  room.hostId=host.state.selfId;
  await ask(host,'back-to-lobby');assert.equal(room.status,'lobby');assert.equal(room.players.length,2);assert.equal(room.spectators.length,1);
});

test('drawing turn duration options leave the opening untimed and apply equally to drawing and guessing',()=>{
 for(const turnSeconds of [30,60,90,120,null]){
  const g=drawing.createGame(players(3),undefined,{turnSeconds});assert.equal(drawing.turnClock(g),null);drawing.expireTurn(g);assert.equal(g.round,0);
  for(const p of g.players)drawing.act(g,p.id,{type:'submit',round:0,text:'Opening'});
  drawing.expireTurn(g);drawing.expireTurn(g);
  assert.equal(drawing.turnClock(g)?.duration??null,turnSeconds===null?null:turnSeconds*1000);
  if(turnSeconds===null){drawing.expireTurn(g);assert.equal(g.round,1);for(const p of g.players)drawing.act(g,p.id,{type:'submit',round:1,strokes:ink});}
  else {drawing.saveDraft(g,'p0',{round:1,strokes:ink});drawing.expireTurn(g);}
  drawing.expireTurn(g);drawing.expireTurn(g);
  if(turnSeconds!==null)assert.deepEqual(g.books[2].pages[1].strokes,ink);
  assert.equal(g.phase,'text');assert.equal(drawing.turnClock(g)?.duration??null,turnSeconds===null?null:turnSeconds*1000);
 }
 for(const turnSeconds of [0,15,45,'60',-1])assert.throws(()=>drawing.validateOptions({turnSeconds}));
 assert.equal(drawing.createGame(players(2)).options.turnSeconds,60);
});
