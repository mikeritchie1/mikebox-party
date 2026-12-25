import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

test('Shithead pile fans only the current run and reveals the rank beneath fives',()=>{
 const source=readFileSync('public/games/shithead.js','utf8');
 const fn=source.slice(source.indexOf('  function pileMarkup('),source.indexOf('  function planCard('));
 const ctx={card:c=>`<div data-visible-card="${c.id}"></div>`};
 const render=vm.runInNewContext(`(${fn.trim()})`,{ctx});
 const cards=ranks=>ranks.map((rank,i)=>({rank,id:String(i)}));
 const positions=ranks=>[...render(cards(ranks)).matchAll(/--sh-pile-angle:([^;]+);--sh-pile-x:([^;]+);/g)].map(m=>[m[1],m[2]]);
 const matching=positions([3,7,7,7]);
 assert.deepEqual(matching.map(p=>p[1]),['0%','-64%','-32%','0%']);
 assert.equal(new Set(matching.slice(1).map(p=>p[0])).size,1);
 assert.deepEqual(positions([3,7,7,8]).map(p=>p[1]),['0%','0%','0%','0%']);
 assert.deepEqual(positions([3,7,7,5,5]).map(p=>p[1]),['0%','-96%','-64%','-32%','0%']);
});
