import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';

const c=(rank,suit='clubs')=>({id:`${suit}-${rank}`,rank,suit});

test('first out wins is the default and a final five immediately ends an ace exchange',async({page})=>{
  const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
  try{
    await page.goto(`http://127.0.0.1:${party.http.address().port}`);await page.getByRole('button',{name:'Shithead',exact:true}).click();await page.getByRole('button',{name:'Host game',exact:true}).click();
    await expect(page.locator('#shithead-win-condition')).toHaveValue('first-out');
    for(let n=0;n<2;n++)await page.locator('[data-action=bot]').first().click();
    await page.getByRole('button',{name:'Ready',exact:true}).click();await page.getByRole('button',{name:'Play game',exact:true}).click();
    const code=await page.evaluate(()=>state.code),room=party.rooms.get(code),g=room.game;
    g.actor=0;g.acePair=[0,1];g.pile=[c(14)];g.players[0].hand=[];g.players[0].faceUp=[c(5)];g.players[0].faceDown=[];g.activity++;
    await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
    await page.locator('.sh-own-table [data-card="clubs-5"]').click();await page.getByRole('button',{name:'Play 1 card',exact:true}).click();
    await expect(page.locator('.sh-result h1')).toContainText('wins!');expect(g.winner).toBe(room.players[0].id);expect(g.players.filter(p=>!p.out)).toHaveLength(2);expect(g.loser).toBeNull();
    await page.getByRole('button',{name:'Go to lobby',exact:true}).click();await expect(page.locator('#shithead-win-condition')).toHaveValue('first-out');
    await page.locator('#shithead-win-condition').selectOption('last-out');await expect(page.locator('#shithead-win-condition')).toHaveValue('last-out');
  }finally{await page.goto('about:blank');await party.close();}
});

test('Shithead shares lobbies and private views, supports matching plays, ace returns, blind pickup and rematches',async({browser})=>{
  const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${party.http.address().port}`;
  const contexts=[await browser.newContext({viewport:{width:1440,height:900}}),await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true}),await browser.newContext()];
  const [host,guest,tv]=await Promise.all(contexts.map(c=>c.newPage())),errors=[];
  for(const page of [host,guest,tv])page.on('pageerror',e=>errors.push(e.message));
  try{
    await host.goto(base);await host.getByRole('button',{name:'Shithead',exact:true}).click();await host.getByRole('button',{name:'Host game',exact:true}).click();
    await expect(host.locator('#shithead-starting-hand')).toHaveValue('auto');
    const code=await host.locator('.room-code').innerText();
    await guest.goto(`${base}/?room=${code}`);await guest.locator('#join-name').fill('Guest');await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
    await expect(guest.locator('#shithead-starting-hand')).toBeDisabled();
    await expect(host.locator('#shithead-win-condition')).toHaveValue('first-out');await expect(guest.locator('#shithead-win-condition')).toBeDisabled();
    await host.locator('#shithead-win-condition').selectOption('last-out');await expect(guest.locator('#shithead-win-condition')).toHaveValue('last-out');
    await host.locator('#shithead-starting-hand').selectOption('3');await expect(guest.locator('#shithead-starting-hand')).toHaveValue('3');
    await expect(host.getByRole('button',{name:'Leave game',exact:true})).toHaveCSS('background-color','rgb(168, 61, 64)');
    await tv.goto(`${base}/?watch=${code}`);
    for(const page of [host,guest])await page.getByRole('button',{name:'Ready',exact:true}).click();
    await host.getByRole('button',{name:'Play game',exact:true}).click();
    for(const page of [host,guest]){await expect(page.locator('.sh-hand .sh-card')).toHaveCount(3);await expect(page.locator('.sh-own-table .sh-back')).toHaveCount(3);await expect(page.locator('.sh-own-table .sh-up-row .sh-card')).toHaveCount(3);}
    await expect(tv.locator('.sh-hand')).toHaveCount(0);expect(await tv.evaluate(()=>state.game.hand)).toEqual([]);
    expect(await guest.evaluate(()=>state.game.players.some(p=>'hand'in p||'faceDown'in p))).toBe(false);
    await host.getByRole('button',{name:'How to play',exact:true}).click();await expect(host.getByRole('dialog')).toContainText('Only A, 2, 5 or 10');await host.getByRole('button',{name:'Got it',exact:true}).click();
    const room=party.rooms.get(code),g=room.game;
    const publish=async()=>{g.activity++;await host.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));};
    g.actor=0;g.pile=[];g.acePair=null;g.players[0].hand=[c(8),c(8,'hearts'),c(5)];g.players[1].hand=[c(14,'hearts'),c(10),c(3)];await publish();
    await host.locator('.sh-hand [data-card="clubs-8"]').click();await host.locator('.sh-hand [data-card="hearts-8"]').click();await host.getByRole('button',{name:'Play 2 cards',exact:true}).click();
    await expect(guest.locator('.sh-pile-label')).toHaveText('2 cards on the pile');
    await guest.locator('.sh-hand [data-card="hearts-14"]').click();await guest.getByRole('button',{name:'Play 1 card',exact:true}).click();
    await expect(guest.locator('.sh-targets button')).toHaveCount(1);await guest.locator('.sh-targets button').click();
    await expect(host.locator('.sh-status')).toContainText('ace exchange');
    await host.locator('.sh-hand [data-card="clubs-5"]').click();await host.getByRole('button',{name:'Play 1 card',exact:true}).click();
    expect(g.actor).toBe(1);await guest.locator('.sh-hand [data-card="clubs-10"]').click();await guest.getByRole('button',{name:'Play 1 card',exact:true}).click();
    await expect(host.locator('.sh-pile-label')).toHaveText('0 cards on the pile');expect(g.actor).toBe(1);expect(g.acePair).toBeNull();
    await host.screenshot({path:'test-results/shithead-desktop.png'});await guest.screenshot({path:'test-results/shithead-landscape.png'});
    g.actor=0;g.pile=[c(13)];g.players[0].hand=[];g.players[0].faceUp=[];g.players[0].faceDown=[c(3),c(10)];await publish();
    await host.getByRole('button',{name:'Flip face-down card 1',exact:true}).click();
    await expect(host.locator('.sh-hand .sh-card')).toHaveCount(2);expect(g.lastPlay.failed).toBe(true);expect(g.players[0].faceDown).toHaveLength(1);
    // Finishing with a blind ten burns the pile, closes play, and enables shared host controls.
    g.actor=0;g.players[0].hand=[];g.pile=[c(13)];await publish();
    await host.getByRole('button',{name:'Flip face-down card 1',exact:true}).click();await expect(host.locator('.sh-result')).toBeVisible();
    expect(g.loser).toBe(room.players[1].id);
    await host.getByRole('button',{name:'Play again',exact:true}).click();await expect(host.locator('.sh-result')).toHaveCount(0);await expect(host.locator('.sh-hand .sh-card')).toHaveCount(3);
    await guest.setViewportSize({width:390,height:844});await expect(guest.locator('.sh-game')).toBeVisible();
    expect(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await guest.screenshot({path:'test-results/shithead-portrait.png'});
    expect(errors).toEqual([]);
  }finally{for(const context of contexts)await context.close();await party.close();}
});

test('Shithead Auto deal follows lobby size, impossible deals cannot start, bots play and reconnect restores private hands',async({browser})=>{
  const party=createPartyServer({botDelay:80});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));
  const context=await browser.newContext({viewport:{width:844,height:390},hasTouch:true,isMobile:true}),page=await context.newPage();
  try{
    await page.goto(`http://127.0.0.1:${party.http.address().port}`);await page.getByRole('button',{name:'Shithead',exact:true}).click();await page.getByRole('button',{name:'Host game',exact:true}).click();
    for(let n=0;n<7;n++)await page.locator('[data-action=bot]').first().click();
    await expect(page.locator('#shithead-starting-hand option').first()).toHaveText('Auto · maximum equal deal (0 each)');
    await page.locator('#shithead-starting-hand').selectOption('1');await page.getByRole('button',{name:'Ready',exact:true}).click();await expect(page.getByRole('button',{name:'Play game',exact:true})).toBeDisabled();
    await page.locator('#shithead-starting-hand').selectOption('auto');await page.getByRole('button',{name:'Ready',exact:true}).click();await expect(page.getByRole('button',{name:'Play game',exact:true})).toBeEnabled();
    await page.getByRole('button',{name:'Play game',exact:true}).click();await expect(page.locator('.sh-own-table .sh-back')).toHaveCount(3);await expect(page.locator('.sh-hand .sh-card')).toHaveCount(0);
    const code=await page.evaluate(()=>state.code),room=party.rooms.get(code),g=room.game;
    g.actor=1;g.activity++;await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
    await expect.poll(()=>g.activity).toBeGreaterThan(1);
    await page.reload();await expect(page.locator('.sh-game')).toBeVisible();await expect(page.locator('.sh-opponent')).toHaveCount(7);
    await expect(page.getByRole('button',{name:'Leave game',exact:true})).toBeVisible();
    expect(await page.locator('.sh-log').evaluate(e=>e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(390);
    await page.screenshot({path:'test-results/shithead-eight-players.png'});
  }finally{await context.close();await party.close();}
});
