import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';

test('take and finish indicators appear on the player and their header avatar',async({browser})=>{
 const party=createPartyServer({botDelay:60000,timerScale:.5});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 const context=await browser.newContext();const host=await context.newPage(),guest=await context.newPage();
 try{
  const base=`http://127.0.0.1:${party.http.address().port}`;
  await host.goto(`${base}/?game=shithead`);await host.getByRole('button',{name:'Host game'}).click();
  const code=await host.locator('.room-code').first().innerText();await guest.goto(`${base}/?room=${code}`);
  await guest.locator('#join-name').fill('Guest');await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
  await host.evaluate(()=>request('set-options',{...state.options,startingHand:1}));
  await host.locator('[data-action=ready]').click();await guest.locator('[data-action=ready]').click();await host.locator('[data-action=start]').click();
  await expect.poll(()=>host.evaluate(()=>state.opening),{timeout:15000}).toBe(null);
  const room=party.rooms.get(code),g=room.game;
  Object.assign(g,{phase:'play',actor:0,pile:[{id:'clubs-8',rank:8,suit:'clubs'}],acePair:null});g.players[0].hand=[{id:'clubs-6',rank:6,suit:'clubs'}];g.activity++;
  await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await host.locator('[data-s-action=take]').click();
  await expect(host.locator('.dashboard-avatar-control .take-badge')).toBeVisible();
  await expect(guest.locator('.sh-opponent .avatar .take-badge')).toBeVisible();
  expect(g.pile).toHaveLength(1);
  await expect.poll(()=>g.pile.length).toBe(0);
  g.winners=[room.players[0].id];g.activity++;
  await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await expect(host.locator('.dashboard-avatar-control .finish-crown')).toBeVisible();
  expect(await host.locator('.dashboard-avatar-control').evaluate(node=>+getComputedStyle(node.querySelector('.finish-crown')).zIndex>+getComputedStyle(node.querySelector('.dashboard-avatar-drawer')).zIndex)).toBe(true);
  await expect(guest.locator('.sh-opponent .avatar .finish-crown')).toBeVisible();
  expect(await host.locator('.dashboard-avatar-control').evaluate(node=>{node.classList.add('voice-speaking');const style=getComputedStyle(node,'::before'),drawer=getComputedStyle(node.querySelector('.dashboard-avatar-drawer'));return style.content==='"💬"'&&+style.zIndex>+drawer.zIndex;})).toBe(true);
 }finally{await context.close();await party.close();}
});
