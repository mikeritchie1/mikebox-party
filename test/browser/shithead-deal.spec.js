import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';

test('Shithead deals from a temporary deck and sends leftovers to discard',async({browser})=>{
 const party=createPartyServer({botDelay:60000,timerScale:.5});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 const context=await browser.newContext();const page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(`http://127.0.0.1:${party.http.address().port}/?game=shithead`);await page.getByRole('button',{name:'Host game'}).click();await page.locator('[data-action=bot]').first().click();
  await page.evaluate(()=>request('set-options',{...state.options,startingHand:2}));
  await page.getByRole('button',{name:'Ready',exact:true}).click();await page.getByRole('button',{name:'Play game'}).click();
  await expect(page.locator('.draw-pile .card-back')).toBeVisible();await expect(page.locator('.draw-pile .pile-count')).toHaveText('52');
  await expect(page.locator('.sh-deck-space .pile-caption')).toHaveCount(0);
  await expect(page.locator('.sh-opponent .opponent-count')).toHaveText('0');
  await expect(page.locator('.sh-table-cards :is(.playing-card,.sh-back):visible')).toHaveCount(0);
  await expect(page.locator('.flying-card[data-flight-kind="deal"]').first()).toBeAttached();
  expect(await page.locator('.flying-card.sh-deal-back').first().evaluate(node=>({background:getComputedStyle(node).backgroundImage,border:getComputedStyle(node).borderTopColor,pseudo:getComputedStyle(node,'::before').display}))).toEqual(await page.locator('.opponent-cards i').first().evaluate(node=>({background:getComputedStyle(node).backgroundImage,border:getComputedStyle(node).borderTopColor,pseudo:'none'})));
  await expect.poll(()=>page.locator('.draw-pile .pile-count').textContent()).not.toBe('52');
  await page.getByRole('button',{name:'Pause game'}).click();
  await expect(page.getByRole('dialog',{name:'Game Paused'})).toBeVisible();
  const pausedCount=await page.locator('.draw-pile .pile-count').textContent();
  await page.waitForTimeout(350);await expect(page.locator('.draw-pile .pile-count')).toHaveText(pausedCount);
  await page.getByRole('button',{name:'Resume',exact:true}).click();
  const revealing=page.locator('.flying-card[data-flight-kind="deal"][data-flip="draw"]').first();
  await expect(revealing).toBeAttached();await expect(revealing.locator('.flight-flip-side.card-back')).toHaveCount(1);
  expect(await revealing.evaluate(node=>{const target=document.querySelector(`[data-visible-card="${node.dataset.dealCard}"], .hand [data-card="${node.dataset.dealCard}"], .sh-own-table [data-card="${node.dataset.dealCard}"]`);return Math.abs(parseFloat(node.style.width)-target.offsetWidth);})).toBeLessThanOrEqual(1);
  await expect.poll(()=>page.evaluate(()=>[...document.querySelectorAll('.flying-card[data-deal-card]')].some(node=>document.querySelector(`.hand [data-card="${node.dataset.dealCard}"]`)))).toBe(true);
  expect(await page.evaluate(()=>{const flight=[...document.querySelectorAll('.flying-card[data-deal-card]')].find(node=>document.querySelector(`.hand [data-card="${node.dataset.dealCard}"]`)),target=document.querySelector(`.hand [data-card="${flight.dataset.dealCard}"]`);return ['.card-corner','.card-center'].every(selector=>getComputedStyle(flight.querySelector(selector)).fontSize===getComputedStyle(target.querySelector(selector)).fontSize)&&getComputedStyle(flight).filter==='none'&&getComputedStyle(target).filter==='none';})).toBe(true);
  await expect(page.locator('.flying-card[data-flight-kind="unused"]')).toBeAttached();
  await expect(page.locator('.flying-card[data-flight-kind="unused"] .sh-moving-count')).toHaveText('36');
  const discardBefore=await page.locator('.discard-pile').boundingBox();
  expect(await page.locator('.flying-card[data-flight-kind="unused"]').evaluate(node=>parseFloat(node.style.width)/parseFloat(node.style.height))).toBeLessThan(1);
  await expect(page.locator('.draw-pile .card-back')).toHaveClass(/draw-arriving/);
  await expect.poll(()=>page.evaluate(()=>state.opening),{timeout:10000}).toBe(null);
  await expect(page.locator('.draw-pile,.deck-pile')).toHaveCount(0);
  await expect(page.locator('.discard-pile .pile-count')).toHaveText('36');
  const discardAfter=await page.locator('.discard-pile').boundingBox();
  expect(Math.abs(discardBefore.x-discardAfter.x)).toBeLessThan(1);expect(Math.abs(discardBefore.y-discardAfter.y)).toBeLessThan(1);
  await expect(page.locator('.sh-opponent .opponent-count')).toHaveText('2');
  await expect(page.locator('.sh-own-table .sh-down-row .card-back')).toHaveCount(3);
  await expect(page.locator('.sh-own-table .sh-up-row .playing-card')).toHaveCount(3);
  await expect(page.locator('.sh-own-table .sh-up-row .playing-card').first()).toHaveCSS('filter','none');
  await expect(page.locator('.hand .playing-card:visible')).toHaveCount(2);
  await expect(page.locator('.hand .playing-card.playable').first()).toHaveCSS('outline-color','rgb(121, 216, 152)');
  await expect(page.locator('.sh-own-table .sh-up-row .playing-card.playable').first()).toHaveCSS('outline-color','rgb(121, 216, 152)');
  expect(await page.locator('.sh-opponent').evaluate(node=>{const timer=node.querySelector('.turn-timer')?.getBoundingClientRect(),cards=node.querySelector('.sh-table-cards').getBoundingClientRect();return !!timer&&timer.top>=cards.bottom;})).toBe(true);
  expect(errors).toEqual([]);
 }finally{await context.close();await party.close();}
});


test('Shithead removes an empty deal deck without adding a discard',async({page})=>{
 const party=createPartyServer({botDelay:60000,timerScale:.5});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 try{
  await page.goto(`http://127.0.0.1:${party.http.address().port}/?game=shithead`);await page.getByRole('button',{name:'Host game'}).click();await page.locator('[data-action=bot]').first().click();
  await page.evaluate(()=>{window.emptyDeckSeen=false;new MutationObserver(()=>{const deck=document.querySelector('.draw-pile .card-back');if(deck?.classList.contains('draw-arriving')&&deck.querySelector('.pile-count')?.textContent==='0'&&getComputedStyle(deck).visibility==='hidden')window.emptyDeckSeen=true;}).observe(document.querySelector('#app'),{attributes:true,childList:true,characterData:true,subtree:true});});
  await page.getByRole('button',{name:'Ready',exact:true}).click();await page.getByRole('button',{name:'Play game'}).click();
  await expect.poll(()=>page.evaluate(()=>state.opening),{timeout:10000}).toBe(null);
  expect(await page.evaluate(()=>window.emptyDeckSeen)).toBe(true);
  await expect(page.locator('.draw-pile,.deck-pile,.flying-card[data-flight-kind="unused"]')).toHaveCount(0);
  await expect(page.locator('.discard-pile .pile-count')).toHaveText('0');
 }finally{await page.goto('about:blank');await party.close();}
});
