import test from 'node:test';
import assert from 'node:assert/strict';
import {games} from '../games/index.js';

test('card game turn settings validate and control player clocks',()=>{
  const seats=[{id:'a',name:'A'},{id:'b',name:'B'}];
  assert.equal(games.durak.defaults.turnSeconds,30);
  assert.throws(()=>games.durak.validateOptions({...games.durak.defaults,turnSeconds:'default'}));
  for(const id of ['durak','shithead']){
    const engine=games[id];
    for(const turnSeconds of [null,15,30,45,60]){
      const options=engine.validateOptions({...engine.defaults,turnSeconds});
      const game=engine.createGame(seats,()=>0,options);
      if(id==='shithead')game.phase='play';
      assert.equal(engine.turnClock(game)?.duration??null,turnSeconds===null?null:turnSeconds*1000);
      if(id==='shithead'&&turnSeconds===null){game.phase='planning';assert.equal(engine.turnClock(game),null);}
    }
    assert.throws(()=>engine.validateOptions({...engine.defaults,turnSeconds:10}));
  }
});
