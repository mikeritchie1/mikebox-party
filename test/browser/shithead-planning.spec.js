import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
const c=(rank,suit='clubs')=>({id:`${suit}-${rank}`,rank,suit});
async function lobby(page,base,bots=1){await page.goto(base);await page.getByRole('button',{name:'Shithead',exact:true}).click();await page.getByRole('button',{name:'Host game',exact:true}).click();for(let i=0;i<bots;i++)await page.locator('[data-action=bot]').first().click();}
async function start(page){await page.locator('[data-action=ready]').click();await page.locator('[data-action=start]').click();await expect(page.locator('.sh-game')).toBeVisible();}
test('planning swaps visible cards, shares Ready badges, preserves deadline and lets host return everyone to lobby',async({browser})=>{
 const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${party.http.address().port}`;
 const contexts=[await browser.newContext({viewport:{width:1440,height:900}}),await browser.newContext()],host=await contexts[0].newPage(),guest=await contexts[1].newPage();
 try{
  await lobby(host,base,0);const code=await host.locator('.room-code').innerText();await guest.goto(`${base}/?room=${code}`);await guest.locator('#join-name').fill('Guest');await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();await guest.locator('[data-action=ready]').click();await start(host);
  await expect(host.locator('.game-status')).toContainText('Planning',{timeout:12000});const room=party.rooms.get(code),deadline=room.turnEndsAt,p=room.game.players[0],hand=p.hand[0].id,up=p.faceUp[0].id;
  expect(await host.locator('.sh-own-table .sh-up-row .playing-card').evaluateAll(cards=>cards.slice(1).every((card,index)=>card.getBoundingClientRect().left-cards[index].getBoundingClientRect().right>=8))).toBe(true);
  expect(await guest.locator('.sh-opponent .sh-back').first().evaluate(node=>({background:getComputedStyle(node).backgroundImage,border:getComputedStyle(node).borderTopColor}))).toEqual(await guest.locator('.opponent-cards i').first().evaluate(node=>({background:getComputedStyle(node).backgroundImage,border:getComputedStyle(node).borderTopColor})));
  await host.locator(`.hand [data-card="${hand}"]`).click({position:{x:12,y:12}});await host.locator(`.sh-own-table [data-card="${up}"]`).click();await expect(host.locator(`.hand [data-card="${up}"]`)).toBeVisible();expect(p.faceUp.some(c=>c.id===hand)).toBe(true);expect(room.turnEndsAt).toBe(deadline);
  const ready=host.locator('[data-s-action=ready]');await expect(ready).toHaveAttribute('aria-pressed','false');await expect(ready).toHaveCSS('animation-name','lobby-ready-glow');
  await ready.click();await expect(ready).toHaveAttribute('aria-pressed','true');await expect(ready).toHaveCSS('background-color','rgb(40, 121, 70)');await expect(guest.locator('.sh-ready-badge')).toHaveCount(1);await expect(guest.locator('.sh-ready-badge')).toBeVisible();expect(room.game.phase).toBe('planning');
  const header=host.locator('.dashboard-avatar-control'),badge=header.locator('.sh-ready-badge');expect(await badge.evaluate(node=>+getComputedStyle(node).zIndex)).toBeGreaterThan(await header.locator('.dashboard-avatar-drawer').evaluate(node=>+getComputedStyle(node).zIndex));
  await ready.click();await expect(ready).toHaveAttribute('aria-pressed','false');await expect(guest.locator('.sh-ready-badge')).toHaveCount(0);expect(room.turnEndsAt).toBe(deadline);
  await host.locator(`.hand [data-card="${up}"]`).click({position:{x:12,y:12}});await host.locator(`.sh-own-table [data-card="${hand}"]`).click();await expect(host.locator(`.hand [data-card="${hand}"]`)).toBeVisible();
  await ready.click();await guest.locator('[data-s-action=ready]').click();await expect(host.locator('.game-status')).not.toContainText('Planning');expect(room.game.phase).toBe('play');
  await host.getByRole('button',{name:'Customization',exact:true}).click();await host.getByRole('button',{name:'Durak skins',exact:true}).click();await host.locator('[data-skin=blue]').click();
  await expect(host.locator('.sh-own-table .sh-back').first()).toHaveCSS('background-color','rgb(35, 77, 145)');await expect(host.locator('.sh-back').first()).not.toContainText('?');
  expect(await host.locator('.sh-own-table .sh-back').first().evaluate(node=>getComputedStyle(node).backgroundImage)).toEqual(await host.locator('.opponent-cards i').first().evaluate(node=>getComputedStyle(node).backgroundImage));
  await expect(host.locator('.sh-own-table .sh-back').first()).not.toHaveCSS('background-image','none');
  expect(await host.locator('.sh-own-table .sh-card').first().evaluate(e=>e.offsetWidth)).toBe(await host.locator('.table-size-probe').evaluate(e=>e.offsetWidth));
  for(const table of await host.locator('.sh-table-cards').all()){
    const backs=table.locator('.sh-back');
    await expect(backs).toHaveCount(3);
    await expect(backs.first()).toHaveCSS('transform','none');
    await expect(backs.first()).toHaveCSS('box-shadow','none');
    await expect(table.locator('.sh-card').first()).toHaveCSS('opacity','1');
    const down=await backs.first().boundingBox();
    const upCard=await table.locator('.sh-card').first().boundingBox();
    const own=await table.evaluate(node=>node.classList.contains('sh-own-table'));
    expect(down.x).toBeCloseTo(upCard.x);
    expect(own?down.y>upCard.y:down.y<upCard.y).toBe(true);
  }
  const playOutline=await host.locator('.sh-pile-stack > .empty-pile').boundingBox();
  const discardOutline=await host.locator('.discard-pile > .empty-pile').boundingBox();
  const tableCard=await host.locator('.sh-own-table .sh-card').first().boundingBox();
  expect(playOutline.width).toBeCloseTo(tableCard.width);
  expect(playOutline.height).toBeCloseTo(tableCard.height);
  const discardWidth=await host.locator('.piles-group').evaluate(piles=>parseFloat(piles.style.getPropertyValue('--pile-card-w')));
  expect(Math.abs(discardOutline.width-discardWidth)).toBeLessThan(.1);
  expect(Math.abs(discardOutline.height-discardWidth*1.43)).toBeLessThan(.1);
  const positions=await host.evaluate(()=>({own:cardRect(app.querySelector('.sh-own-table')),pile:cardRect(app.querySelector('.sh-pile-stack'))}));expect(positions.own.x+positions.own.w).toBeLessThan(positions.pile.x);
  await host.getByRole('button',{name:'Leave game',exact:true}).click();await expect(host.getByRole('button',{name:'Stay here',exact:true})).toBeVisible();await host.getByRole('button',{name:'Return to lobby',exact:true}).click();await expect(host.locator('.simple-lobby')).toBeVisible();await expect(guest.locator('.simple-lobby')).toBeVisible();expect(room.game).toBeNull();
 }finally{for(const ctx of contexts)await ctx.close();await party.close();}
});
test('eight phone seats stay above play and hand-only mode switches between hand and table cards',async({browser})=>{
 const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));const context=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true}),page=await context.newPage();
 try{
  await lobby(page,`http://127.0.0.1:${party.http.address().port}`,7);await start(page);const room=party.rooms.get(await page.evaluate(()=>state.code)),g=room.game;
  g.phase='play';g.actor=0;g.players[0].hand=[c(8)];g.pile=[];const publish=async()=>{g.activity++;await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));await expect.poll(()=>page.evaluate(()=>state.game.activity)).toBe(g.activity);};await publish();
  for(const viewport of [{width:844,height:390},{width:568,height:320},{width:390,height:844}]){
   await page.setViewportSize(viewport);const rects=await page.evaluate(()=>({seats:[...app.querySelectorAll('.sh-opponent')].map(cardRect),pile:cardRect(app.querySelector('.sh-pile-stack')),own:cardRect(app.querySelector('.sh-own-table'))}));expect(rects.seats).toHaveLength(7);for(const seat of rects.seats)expect(seat.y+seat.h).toBeLessThanOrEqual(Math.min(rects.pile.y,rects.own.y));
   expect(await page.locator('.opponents').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  }
  await page.setViewportSize({width:844,height:390});await page.screenshot({path:'test-results/shithead-eight-seats.png'});await page.getByRole('button',{name:'Hand only',exact:true}).click();await expect(page.locator('.hand')).toBeVisible();
  g.players[0].hand=[];g.players[0].faceUp=[c(9),c(10)];await publish();await expect(page.locator('.sh-hand-table')).toBeVisible();await expect(page.locator('.sh-hand-table [data-card="clubs-9"]')).toBeVisible();await expect(page.locator('.hand')).toHaveCount(0);
  await page.screenshot({path:'test-results/shithead-table-hand.png'});
  await page.locator('.sh-hand-table [data-card="clubs-9"]').click();
  await page.locator('[data-s-action="play-selected"]').click();
  await expect(page.locator('.flying-card[data-flight-kind="play"][data-visible-card="clubs-9"]')).toBeVisible();
  await expect.poll(()=>g.pile.length).toBe(1);g.actor=0;await publish();await page.locator('[data-s-action=take]').click();await expect(page.locator('.hand [data-card="clubs-9"]')).toBeVisible();await expect(page.locator('.sh-hand-table')).toHaveCount(0);
 }finally{await context.close();await party.close();}
});
test('selecting matching cards in Shithead waits for Play and dims incompatible cards',async({browser})=>{
 const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));const context=await browser.newContext({viewport:{width:1280,height:720}}),page=await context.newPage();
 try{
  await lobby(page,`http://127.0.0.1:${party.http.address().port}`);await start(page);
  const g=party.rooms.get(await page.evaluate(()=>state.code)).game;
  g.phase='play';g.actor=0;g.players[0].hand=[c(11),c(11,'hearts'),c(12)];g.pile=[];g.activity++;
  await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
  await expect.poll(()=>page.evaluate(()=>state.opening),{timeout:12000}).toBe(null);
  const jack=page.locator('.hand [data-card="clubs-11"]'),other=page.locator('.hand [data-card="hearts-11"]'),queen=page.locator('.hand [data-card="clubs-12"]');
  await expect(jack).toBeEnabled();await expect(queen).toBeEnabled();
  expect(await jack.evaluate(e=>getComputedStyle(e).transform)).toBe('none');
  await jack.click({position:{x:8,y:10}});await expect(jack).toHaveAttribute('aria-pressed','true');await expect(queen).toBeDisabled();await expect(other).toBeEnabled();
  expect(g.pile).toHaveLength(0);expect(await queen.evaluate(e=>getComputedStyle(e).filter)).toContain('brightness');
  await expect(queen).toHaveCSS('outline-color','rgb(121, 216, 152)');
  expect(await jack.evaluate(node=>+getComputedStyle(node).zIndex)).toBeLessThan(await queen.evaluate(node=>+getComputedStyle(node).zIndex));
  await other.click({position:{x:8,y:10}});await expect(other).toHaveAttribute('aria-pressed','true');
  await jack.click({position:{x:8,y:10}});await expect(jack).not.toHaveAttribute('aria-pressed','true');
  await jack.click({position:{x:8,y:10}});await page.locator('[data-s-action="play-selected"]').click();
  await expect.poll(()=>g.pile.length).toBe(2);expect(g.pile.map(card=>card.id).sort()).toEqual(['clubs-11','hearts-11']);
 }finally{await context.close();await party.close();}
});
