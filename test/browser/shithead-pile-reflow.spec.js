import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
const card=(rank,suit='clubs')=>({id:`${suit}-${rank}`,rank,suit});

test('Shithead preserves pile cards and slides exposed cards together before covering them',async({page})=>{
 const party=createPartyServer({botDelay:60000});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 try{
  await page.goto(`http://127.0.0.1:${party.http.address().port}/?game=shithead`);
  await page.getByRole('button',{name:'Host game'}).click();await page.locator('[data-action=bot]').first().click();
  await page.locator('[data-action=ready]').click();await page.locator('[data-action=start]').click();
  await expect(page.locator('.hand')).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>state.opening),{timeout:12000}).toBe(null);
  const room=party.rooms.get(await page.evaluate(()=>state.code)),g=room.game;
  Object.assign(g,{phase:'play',actor:0,finished:false,acePair:null,lastPlay:null,pile:[card(3),card(7),card(7,'hearts'),card(5)]});
  g.options.turnSeconds=null;g.players[0].hand=[card(6),card(9)];g.activity++;
  await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await expect(page.locator('.sh-pile-stack > .table-card')).toHaveCount(4);
  await page.evaluate(()=>request('move',{type:'play',cardIds:['clubs-6']}));
  await expect(page.locator('.sh-pile-stack > .table-card')).toHaveCount(5);
  const transition=await page.evaluate(()=>{
   const old=[...document.querySelectorAll('.sh-pile-stack > .table-card')].slice(0,4);
   return {ids:old.map(node=>node.dataset.visibleCard),moving:old.filter(node=>node.getAnimations().some(a=>a.id==='sh-pile-reflow')).length,
    delay:document.querySelector('.flying-card[data-flight-kind="play"]')?.getAnimations()[0].effect.getTiming().delay};
  });
  expect(transition.ids).toEqual(['clubs-3','clubs-7','hearts-7','clubs-5']);
  expect(transition.moving).toBeGreaterThan(0);expect(transition.delay).toBeGreaterThan(0);
  await expect(page.locator('.flying-card')).toHaveCount(0);
  await expect(page.locator('.sh-pile-stack > .table-card')).toHaveCount(5);
  const offsets=await page.locator('.sh-pile-stack > .table-card').evaluateAll(nodes=>nodes.map(n=>n.style.getPropertyValue('--sh-pile-x')));
  expect(offsets).toEqual(['0%','0%','0%','0%','0%']);
 }finally{await page.goto('about:blank');await party.close();}
});
