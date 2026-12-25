import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';

test('turn glow and bot target choices are visible to every player',async({browser})=>{
 test.setTimeout(30000);
 const party=createPartyServer({botDelay:1000,timerScale:.5});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 const context=await browser.newContext();const host=await context.newPage(),guest=await context.newPage();
 try{
  const base=`http://127.0.0.1:${party.http.address().port}`;
  await host.goto(`${base}/?game=shithead`);await host.getByRole('button',{name:'Host game'}).click();
  const code=await host.locator('.room-code').first().innerText();await guest.goto(`${base}/?room=${code}`);
  await guest.locator('#join-name').fill('Guest');await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
  await host.locator('[data-action=bot]').first().click();await host.evaluate(()=>request('set-options',{...state.options,startingHand:1}));
  await host.locator('[data-action=ready]').click();await guest.locator('[data-action=ready]').click();await host.locator('[data-action=start]').click();
  await expect.poll(()=>host.evaluate(()=>state.opening),{timeout:15000}).toBe(null);
  const room=party.rooms.get(code),g=room.game;Object.assign(g,{phase:'play',actor:0,pile:[],acePair:null});g.activity++;
  await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await expect(host.locator('.dashboard-avatar-control')).toHaveAttribute('data-turn-active','');
  await expect(host.locator('.sh-game')).toHaveAttribute('data-own-turn','');
  await expect(guest.locator(`[data-player-id="${room.players[0].id}"]`)).toHaveAttribute('data-turn-active','');
  await expect(guest.locator(`[data-player-id="${room.players[0].id}"] .avatar`)).toHaveCSS('box-shadow',/rgb\(121, 216, 152\)/);
  Object.assign(g,{phase:'ace-target',actor:2,acePair:null,pile:[]});g.activity++;
  await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  for(const page of [host,guest]){await expect(page.locator('.choice-stage .choice-player')).toHaveCount(2);await expect(page.locator('[data-player-choice]')).toHaveCount(0);}
  for(const page of [host,guest])await expect(page.locator('.choice-stage .choice-player.chosen')).toHaveCount(1);
  await expect.poll(()=>g.phase).toBe('play');
  await expect(host.locator('.choice-stage')).toHaveCount(0);
 }finally{await context.close();await party.close();}
});
