import test from 'node:test';
import assert from 'node:assert/strict';
import {io} from 'socket.io-client';
import {createPartyServer} from '../server.js';

const ask=(socket,event,data={})=>new Promise((resolve,reject)=>{
  socket.timeout(3000).emit(event,data,(error,response)=>error?reject(error):resolve(response));
});
const until=async predicate=>{
  const end=Date.now()+5000;
  while(!predicate()){
    assert.ok(Date.now()<end,'Setup did not finish');
    await new Promise(resolve=>setTimeout(resolve,5));
  }
};

for(const game of ['durak','shithead','love-letter','card-table']){
  test(game+' keeps setup private and starts its clock after dealing',async t=>{
    const server=createPartyServer({botDelay:60000,setupScale:.06});
    await new Promise(resolve=>server.http.listen(0,'127.0.0.1',resolve));
    const url='http://127.0.0.1:'+server.http.address().port;
    const sockets=[];
    t.after(async()=>{sockets.forEach(socket=>socket.disconnect());await server.close();});
    async function connect(){
      const socket=io(url,{transports:['websocket']});
      sockets.push(socket);
      socket.on('state',state=>{socket.state=state;});
      await new Promise(resolve=>socket.once('connect',resolve));
      return socket;
    }
    const host=await connect(),guest=await connect(),watcher=await connect();
    const {code}=await ask(host,'create-room',{name:'Host',game});
    await ask(guest,'join-room',{code,name:'Guest'});
    await ask(watcher,'join-room',{code,name:'Watcher',spectator:true});
    await ask(host,'set-ready',{ready:true});
    await ask(guest,'set-ready',{ready:true});
    assert.equal((await ask(host,'start-game')).ok,true);
    assert.ok(host.state.game.setupDeal);
    assert.deepEqual(host.state.game.hand,[]);
    assert.deepEqual(host.state.game.legal,[]);
    assert.equal(host.state.game.timer,null);
    assert.match((await ask(host,'move',{type:game==='card-table'?'draw':'ready'})).error,/dealt/);
    await until(()=>host.state.game.setupDeal?.count>=1);
    assert.deepEqual(watcher.state.game.hand,[]);
    if(watcher.state.game.setupDeal.current?.zone==='hand'){
      assert.equal(watcher.state.game.setupDeal.current.cardId,undefined);
    }
    await until(()=>!host.state.game.setupDeal&&!guest.state.game.setupDeal);
    assert.ok(host.state.game.hand.length>0);
    assert.deepEqual(watcher.state.game.hand,[]);
    if(game==='shithead'){
      assert.equal(host.state.game.phase,'planning');
      assert.equal(host.state.game.timer.duration,45000);
    }
    if(game==='durak')assert.ok(host.state.game.timer);
    if(game==='love-letter'){
      const room=server.rooms.get(code),round=room.game;
      round.phase='round-over';round.actor=-1;round.roundWinners=[round.players[0].id];
      await ask(host,'update-profile',{name:'Host',avatar:'fox'});
      assert.equal((await ask(host,'move',{type:'next-round'})).ok,true);
      assert.equal(round.round,2);
      assert.ok(host.state.game.setupDeal);
      assert.deepEqual(host.state.game.hand,[]);
      await until(()=>!host.state.game.setupDeal);
      assert.ok(host.state.game.hand.length>0);
    }
  });
}
