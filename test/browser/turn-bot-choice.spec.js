import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';

test('turn glow and bot target choices are visible to every player',async({browser})=>{
 test.setTimeout(30000);
 const party=createPartyServer({botDelay:1000,timerScale:.5});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 const context=await browser.newContext();const host=await context.newPage(),guest=await context.newPage(),spectator=await context.newPage();
 try{
  const base=`http://127.0.0.1:${party.http.address().port}`;
  await host.goto(`${base}/?game=shithead`);await host.getByRole('button',{name:'Host game'}).click();
  const code=await host.locator('.room-code').first().innerText();await guest.goto(`${base}/?room=${code}`);
  await guest.locator('#join-name').fill('Guest');await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
  await spectator.goto(`${base}/?watch=${code}`);
  await host.locator('[data-action=bot]').first().click();await host.evaluate(()=>request('set-options',{...state.options,startingHand:1}));
  await host.locator('[data-action=ready]').click();await guest.locator('[data-action=ready]').click();await host.locator('[data-action=start]').click();
  await expect.poll(()=>host.evaluate(()=>state.opening),{timeout:15000}).toBe(null);
  const room=party.rooms.get(code),g=room.game;Object.assign(g,{phase:'play',actor:0,pile:[],acePair:null});g.activity++;
  await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await expect(host.locator('.dashboard-avatar-control')).toHaveAttribute('data-turn-active','');
  await expect(host.locator('.sh-game')).toHaveAttribute('data-own-turn','');
  await expect(guest.locator(`[data-player-id="${room.players[0].id}"]`)).toHaveAttribute('data-turn-active','');
  await expect(guest.locator(`[data-player-id="${room.players[0].id}"] .avatar`)).toHaveCSS('box-shadow',/rgb\(121, 216, 152\)/);
  // A human ace uses the same shared picker, including the spectator view.
  g.players[0].hand=[{id:'clubs-14',rank:14,suit:'clubs'},{id:'clubs-13',rank:13,suit:'clubs'}];g.activity++;
  await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await host.evaluate(()=>request('move',{type:'play',cardIds:['clubs-14']}));
  const humanViewers=[host,guest,spectator],target=room.players[1].id;
  await Promise.all(humanViewers.map(page=>expect(page.locator('.choice-stage .choice-player')).toHaveCount(2)));
  await host.locator(`[data-player-choice="${target}"]`).click();
  await Promise.all(humanViewers.map(page=>expect(page.locator(`.choice-player[data-choice-id="${target}"]`)).toHaveClass(/chosen/)));
  await Promise.all(humanViewers.map(page=>expect(page.locator('.choice-stage')).toHaveCount(0)));
  await expect.poll(()=>g.phase).toBe('play');
  Object.assign(g,{phase:'play',actor:2,acePair:null,pile:[{id:'hearts-14',rank:14,suit:'hearts'}],finished:false});g.players[2].hand=[{id:'clubs-14',rank:14,suit:'clubs'},{id:'clubs-13',rank:13,suit:'clubs'}];g.activity++;
  await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  const viewers=[host,guest,spectator];
  await Promise.all(viewers.map(async page=>{await expect(page.locator('.choice-stage .choice-player')).toHaveCount(2);await expect(page.locator('[data-player-choice]')).toHaveCount(0);}));
  await Promise.all(viewers.map(page=>expect(page.locator('.choice-stage .choice-player.chosen')).toHaveCount(1)));
  expect(g.pile.at(-1).id).toBe('clubs-14');
  await expect.poll(()=>g.phase).toBe('play');
  await Promise.all(viewers.map(page=>expect(page.locator('.choice-stage')).toHaveCount(0)));
 }finally{await context.close();await party.close();}
});

test('bot joker choice is shown to players and spectators before the transfer',async({browser})=>{
 test.setTimeout(30000);
 const party=createPartyServer({botDelay:1000,timerScale:.5});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 const context=await browser.newContext(),host=await context.newPage(),guest=await context.newPage(),spectator=await context.newPage();
 try{
  const base=`http://127.0.0.1:${party.http.address().port}`;
  await host.goto(`${base}/?game=durak`);await host.getByRole('button',{name:'Host game'}).click();
  const code=await host.locator('.room-code').first().innerText();await guest.goto(`${base}/?room=${code}`);
  await guest.locator('#join-name').fill('Guest');await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
  await spectator.goto(`${base}/?watch=${code}`);await host.locator('[data-action=bot]').first().click();
  await host.locator('[data-action=ready]').click();await guest.locator('[data-action=ready]').click();await host.locator('[data-action=start]').click();
  await expect(host.locator('.hand')).toBeVisible();await expect.poll(()=>host.evaluate(()=>state.opening),{timeout:15000}).toBe(null);
  const room=party.rooms.get(code),g=room.game,card=(rank,suit='clubs')=>({id:`${suit}-${rank}`,rank,suit});
  g.players[0].hand=[card(9),card(10)];g.players[1].hand=[card(11),card(12)];g.players[2].hand=[{id:'joker-red',rank:16,suit:'jokers'}];
  Object.assign(g,{actor:2,defender:2,attacker:0,attackers:[0,1],phase:'defend',table:[{attack:card(8),defense:null}],taking:false,passed:[],limit:6,resolvingPass:false,finished:false});g.activity++;
  await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  const viewers=[host,guest,spectator];
  await Promise.all(viewers.map(async page=>{await expect(page.locator('.choice-stage .choice-player')).toHaveCount(2);await expect(page.locator('[data-player-choice]')).toHaveCount(0);}));
  expect(g.defender).toBe(2);
  await Promise.all(viewers.map(page=>expect(page.locator('.choice-stage .choice-player.chosen')).toHaveCount(1)));
  expect(g.defender).toBe(2);
  await Promise.all(viewers.map(page=>expect(page.locator('.choice-stage')).toHaveCount(0)));
  await expect.poll(()=>g.defender).not.toBe(2);
 }finally{await context.close();await party.close();}
});
