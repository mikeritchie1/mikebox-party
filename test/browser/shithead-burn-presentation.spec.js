import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
const card=(rank,suit='clubs')=>({id:`${suit}-${rank}`,rank,suit});

test('a burned pile stays visible, flies to discard through room updates, and blocks the next play',async({browser})=>{
 test.setTimeout(30000);
 const party=createPartyServer({botDelay:60000});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 const context=await browser.newContext(),host=await context.newPage(),guest=await context.newPage();
 try{
  const base=`http://127.0.0.1:${party.http.address().port}`;
  await host.goto(`${base}/?game=shithead`);await host.getByRole('button',{name:'Host game'}).click();
  const code=await host.locator('.room-code').first().innerText();await guest.goto(`${base}/?room=${code}`);
  await guest.locator('#join-name').fill('Guest');await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
  await host.locator('[data-action=ready]').click();await guest.locator('[data-action=ready]').click();await host.locator('[data-action=start]').click();
  await expect(host.locator('.hand')).toBeVisible();await expect.poll(()=>host.evaluate(()=>state.opening),{timeout:12000}).toBe(null);
  const room=party.rooms.get(code),g=room.game;
  Object.assign(g,{phase:'play',actor:0,finished:false,acePair:null,lastPlay:null,pile:[card(8),card(9)]});
  g.options.turnSeconds=null;g.players[0].hand=[card(10),card(12),card(13)];g.activity++;
  await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await host.evaluate(()=>request('move',{type:'play',cardIds:['clubs-10']}));
  for(const page of [host,guest]){
   await expect(page.locator('.sh-pile-stack > .table-card')).toHaveCount(3);
   await expect(page.locator('.flying-card[data-flight-kind="discard"]')).toHaveCount(3);
  }
  // An unrelated room update must not destroy the held pile or the scheduled flights.
  await guest.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  for(const page of [host,guest]){
   await expect(page.locator('.sh-pile-stack > .table-card')).toHaveCount(3);
   await expect(page.locator('.flying-card[data-flight-kind="discard"]')).toHaveCount(3);
  }
  const early=await host.evaluate(()=>request('move',{type:'play',cardIds:['clubs-12']}).then(()=>null,error=>error.message));
  expect(early).toMatch(/wait/i);
  await expect.poll(()=>host.locator('.flying-card[data-flight-kind="discard"]').evaluateAll(nodes=>nodes.some(node=>node.getAnimations()[0]?.currentTime>1850))).toBe(true);
  await guest.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  for(const page of [host,guest])await expect(page.locator('.flying-card[data-flight-kind="discard"]').first()).toBeAttached();
  await expect(host.locator('.flying-card[data-flight-kind="discard"]')).toHaveCount(0);
  await expect(guest.locator('.flying-card[data-flight-kind="discard"]')).toHaveCount(0);
  await expect.poll(()=>host.evaluate(()=>state.game.legal.some(move=>move.type==='play'))).toBe(true);
  await host.evaluate(()=>request('move',{type:'play',cardIds:['clubs-12']}));
  expect(g.pile.map(c=>c.id)).toEqual(['clubs-12']);
 }finally{await context.close();await party.close();}
});

test('a final burn finishes before the game result appears',async({page})=>{
 test.setTimeout(25000);
 const party=createPartyServer({botDelay:60000});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 try{
  await page.goto(`http://127.0.0.1:${party.http.address().port}/?game=shithead`);
  await page.getByRole('button',{name:'Host game'}).click();await page.locator('[data-action=bot]').first().click();
  await page.locator('[data-action=ready]').click();await page.locator('[data-action=start]').click();
  await expect(page.locator('.hand')).toBeVisible();await expect.poll(()=>page.evaluate(()=>state.opening),{timeout:12000}).toBe(null);
  const room=party.rooms.get(await page.evaluate(()=>state.code)),g=room.game,p=g.players[0];
  Object.assign(g,{phase:'play',actor:0,finished:false,acePair:null,lastPlay:null,pile:[card(8)]});
  p.hand=[card(10)];p.faceUp=[];p.faceDown=[];g.activity++;
  await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await page.evaluate(()=>request('move',{type:'play',cardIds:['clubs-10']}));
  await expect(page.locator('.game-result')).toBeHidden();
  await expect(page.locator('.flying-card[data-flight-kind="discard"]')).toHaveCount(2);
  const early=await page.evaluate(()=>request('restart-game').then(()=>null,error=>error.message));expect(early).toMatch(/wait/i);
  await expect(page.locator('.flying-card[data-flight-kind="discard"]')).toHaveCount(0);
  await expect(page.locator('.game-result')).toBeVisible();
 }finally{await page.goto('about:blank');await party.close();}
});
