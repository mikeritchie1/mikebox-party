import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';

test('a five-seat Rewind match runs through the last record and returns to the lobby', async ({page,context})=>{
  const party = createPartyServer({timerScale:0.04,botDelay:80});
  await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
  try {
    await page.setViewportSize({width:844,height:390});
    await context.route('https://open.spotify.com/**', route=>route.fulfill({body:'External player'}));
    await page.goto('http://127.0.0.1:'+party.http.address().port+'/?game=rewind');
    await page.locator('[data-action=host]').click();
    for (let i=0;i<4;i++) {
      await page.locator('[data-action=bot]').first().click();
      await expect(page.locator('.seat')).toHaveCount(i+2);
    }
    await page.locator('[data-action=ready]').click();
    await page.locator('[data-action=start]').click();
    await expect(page.locator('.rw-line')).toHaveCount(5);
    await expect(page.locator('[data-service=spotify]')).toBeVisible();
    await page.locator('.rw-line').last().scrollIntoViewIfNeeded();
    await expect(page.locator('.rw-line').last()).toBeInViewport();
    for (let i=0;i<5;i++) {
      const popup = page.waitForEvent('popup');
      await page.locator('[data-service=spotify]').click();
      await (await popup).close();
      await page.locator('[data-rw=stopped]').click();
      if (i===0) {
        await page.locator('[data-rw=place]').first().click();
        await page.locator('[data-both=yes]').click();
      }
      if (i<4) await page.locator('[data-rw=next]').click();
    }
    await expect(page.locator('.rw-copy')).toContainText('Final scores');
    await page.locator('[data-action=rematch]').click();
    await expect(page.locator('.seat')).toHaveCount(5);
  } finally {
    await page.close();
    await party.close();
  }
});

test('two phones share a Rewind record, countdown, reveal and score', async ({browser},testInfo)=>{
  test.setTimeout(58000);
  const host = await browser.newPage({viewport:{width:1200,height:800}});
  const guest = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors = [];
  let beeps = 0;
  guest.on('websocket', ws => ws.on('framereceived', ({payload})=>{
    if (String(payload).includes('"time-up"')) beeps++;
  }));
  for (const p of [host,guest]) {
    p.on('pageerror', e=>errors.push(e.message));
    await p.context().route(/^https:\/\/(www.youtube.com|open.spotify.com)\//, route=>route.fulfill({body:'External player'}));
  }
  try {
    await host.goto('/');
    await host.getByRole('button',{name:'Rewind',exact:true}).click();
    await host.locator('[data-action=host]').click();
    const code = await host.locator('.room-code').innerText();
    await guest.goto(`/?room=${code}`);
    await guest.locator('#join-name').fill('Vinyl');
    await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
    for (const p of [host,guest]) await p.locator('[data-action=ready]').click();
    await host.screenshot({path:testInfo.outputPath('lobby.png')});
    await guest.screenshot({path:testInfo.outputPath('phone.png')});
    await host.getByRole('button',{name:'Start game'}).click();
    await expect(guest.locator('[data-service=youtube]')).toBeVisible({timeout:8000});
    await expect(host.locator('.rw-line')).toHaveCount(2);
    await expect(host.locator('.rw-hand .rw-card')).toHaveCount(2);
    await expect(guest.locator('.rw-tokens')).toHaveText(['2 tokens','2 tokens']);
    await host.screenshot({path:testInfo.outputPath('board.png')});
    await guest.screenshot({path:testInfo.outputPath('guest.png')});
    const popup = guest.waitForEvent('popup');
    await guest.locator('[data-service=youtube]').click();
    await (await popup).close();
    await expect(host.locator('.rw-table')).toHaveAttribute('data-phase','listening');
    await expect(host.locator('[data-rw=sync]')).toBeVisible();
    await host.locator('[data-rw=sync]').click();
    await expect(guest.locator('[data-rw=stopped]')).toBeVisible({timeout:21000});
    expect(beeps).toBe(1);
    await guest.locator('[data-rw=stopped]').click();
    await expect(guest.locator('[data-rw=place]')).toHaveCount(0);
    await host.locator('[data-rw=place]').first().click();
    await expect(guest.locator('.rw-console .rw-card')).toBeVisible();
    await host.locator('[data-both=yes]').click();
    await expect(guest.locator('.rw-outcome')).toContainText('+1 token');
    await host.locator('[data-rw=next]').click();
    await expect(guest.locator('.rw-copy h2')).toHaveText('Your turn');
    expect(errors).toEqual([]);
  } finally {
    await host.close();
    await guest.close();
  }
});
