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
  await expect(page.locator('.flying-card[data-flight-kind="deal"]').first()).toBeAttached();
  await expect.poll(()=>page.locator('.draw-pile .pile-count').textContent()).not.toBe('52');
  await page.getByRole('button',{name:'Pause game'}).click();
  await expect(page.getByRole('dialog',{name:'Game Paused'})).toBeVisible();
  const pausedCount=await page.locator('.draw-pile .pile-count').textContent();
  await page.waitForTimeout(350);await expect(page.locator('.draw-pile .pile-count')).toHaveText(pausedCount);
  await page.getByRole('button',{name:'Resume',exact:true}).click();
  await expect(page.locator('.flying-card[data-flight-kind="unused"]')).toBeAttached();
  await expect(page.locator('.draw-pile .card-back')).toHaveClass(/draw-arriving/);
  await expect.poll(()=>page.evaluate(()=>state.opening),{timeout:10000}).toBe(null);
  await expect(page.locator('.draw-pile,.deck-pile')).toHaveCount(0);
  await expect(page.locator('.discard-pile .pile-count')).toHaveText('36');
  await expect(page.locator('.sh-own-table .sh-down-row .card-back')).toHaveCount(3);
  await expect(page.locator('.sh-own-table .sh-up-row .playing-card')).toHaveCount(3);
  await expect(page.locator('.hand .playing-card:visible')).toHaveCount(2);
  expect(errors).toEqual([]);
 }finally{await context.close();await party.close();}
});


test('Shithead removes an empty deal deck without adding a discard',async({page})=>{
 const party=createPartyServer({botDelay:60000,timerScale:.1});await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
 try{
  await page.goto(`http://127.0.0.1:${party.http.address().port}/?game=shithead`);await page.getByRole('button',{name:'Host game'}).click();await page.locator('[data-action=bot]').first().click();
  await page.getByRole('button',{name:'Ready',exact:true}).click();await page.getByRole('button',{name:'Play game'}).click();
  await expect.poll(()=>page.evaluate(()=>state.opening),{timeout:10000}).toBe(null);
  await expect(page.locator('.draw-pile,.deck-pile,.flying-card[data-flight-kind="unused"]')).toHaveCount(0);
  await expect(page.locator('.discard-pile .pile-count')).toHaveText('0');
 }finally{await page.goto('about:blank');await party.close();}
});
