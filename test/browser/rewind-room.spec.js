import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
import {readFileSync} from 'node:fs';

test('a five-seat Rewind match runs through the last record and returns to the lobby', async ({page,context})=>{
  const party = createPartyServer({timerScale:0.04,botDelay:80});
  await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
  try {
    await page.setViewportSize({width:844,height:390});
    await context.route('https://open.spotify.com/**', route=>route.fulfill({body:'External player'}));
    await page.goto('http://127.0.0.1:'+party.http.address().port+'/?game=rewind');
    await page.locator('[data-action=host]').click();
    const pack = page.getByLabel('Song pack');
    await expect(pack).toHaveValue('original');
    await expect(pack.locator('option:checked')).toHaveText('Original Playlist (335 songs)');
    await pack.selectOption('rock');
    await expect(pack).toBeEnabled();
    await expect(pack.locator('option:checked')).toHaveText('Rock Playlist (308 songs)');
    for (let i=0;i<4;i++) {
      await page.locator('[data-action=bot]').first().click();
      await expect(page.locator('.seat')).toHaveCount(i+2);
    }
    await page.locator('[data-action=ready]').click();
    await page.locator('[data-action=start]').click();
    await expect(page.locator('.rw-line')).toHaveCount(5);
    await expect(page.locator('[data-service=spotify]')).toBeVisible();
    for (const viewport of [{width:1280,height:720},{width:844,height:390},{width:390,height:844}]) {
      await page.setViewportSize(viewport);
      for (const row of await page.locator('.rw-line').all()) {
        await expect(row).toBeInViewport({ratio:.99});
        await expect(row.locator('.rw-card')).toBeInViewport({ratio:.95});
      }
    }
    await page.setViewportSize({width:844,height:390});
    for (let i=0;i<5;i++) {
      const popup = page.waitForEvent('popup');
      await page.locator('[data-service=spotify]').click();
      await (await popup).close();
      if (i===0) {
        const replay = page.waitForEvent('popup');
        await page.getByRole('link',{name:'Replay song'}).click();
        await (await replay).close();
        await page.locator('[name=rw-position][value=before]').check();
        await page.locator('[data-rw=place]').click();
        await page.locator('[data-rw=year-next]').click();
        await page.locator('[data-rw=verbal-next]').click();
        await page.locator('#rw-both').check();
        await page.locator('[data-rw=bonus]').click();
      }
      if (i<4) await page.locator('[data-rw=next]').click();
    }
    await expect(page.locator('.rw-copy')).toContainText('Final scores');
    await page.locator('[data-action=rematch]').click();
    await expect(page.locator('.seat')).toHaveCount(5);
    await expect(pack).toHaveValue('rock');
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
    await host.getByRole('button',{name:'Hitster',exact:true}).click();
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
    const youtube = guest.locator('[data-service=youtube]');
    const link = new URL(await youtube.getAttribute('href'));
    const originalIds = JSON.parse(readFileSync('public/rewind/packs.json','utf8')).find(pack=>pack.id==='original').songIds;
    const song = JSON.parse(readFileSync('public/rewind/records.json','utf8'))
      .find(record=>originalIds.includes(record.id) && record.youtubeId===link.searchParams.get('v'));
    expect(link.searchParams.get('t')).toBe(song.startTime+'s');
    await expect(host.locator('.rw-copy')).toContainText(song.duration+'-second clip');
    const popup = guest.waitForEvent('popup');
    await youtube.click();
    const player = await popup;
    await player.close();
    await expect(host.locator('.rw-table')).toHaveAttribute('data-phase','listening');
    await expect(host.locator('[data-rw=sync]')).toBeVisible();
    await host.locator('[data-rw=sync]').click();
    await expect(guest.locator('.rw-table')).toHaveAttribute('data-phase','pause',{timeout:song.duration*1000+5000});
    expect(beeps).toBe(1);
    await expect(guest.getByText('Replay song')).toBeVisible();
    await expect(guest.locator('[data-rw=place]')).toHaveCount(0);
    await expect(host.locator('[data-rw=place]')).toBeDisabled();
    await expect(host.locator('[name=rw-position][value=between]')).toBeDisabled();
    await host.locator('[name=rw-position][value=before]').check();
    await host.locator('[name=rw-position][value=after]').check();
    const starter = Number(await host.locator('.rw-active .rw-hand strong').innerText());
    if (song.year < starter) await host.locator('[name=rw-position][value=before]').check();
    await host.locator('[data-rw=place]').click();
    await expect(host.locator('.rw-table')).toHaveAttribute('data-phase','year');
    await expect(host.locator('.rw-copy h2')).toHaveText('Correct placement!');
    await expect(guest.locator('.rw-console .rw-card')).toHaveCount(0);
    await host.locator('[data-rw=year-next]').click();
    await host.locator('[data-rw=verbal-next]').click();
    const reveal = guest.locator('.rw-console .rw-card');
    await expect(reveal).toBeVisible();
    const cardColor = await reveal.evaluate(card=>getComputedStyle(card).backgroundColor);
    await guest.evaluate(()=>{
      window.rewindFlights = [];
      new MutationObserver(records=>{
        for (const record of records) for (const node of record.addedNodes) {
          if (node.classList?.contains('rw-flight')) window.rewindFlights.push(node.className);
        }
      }).observe(document.body,{childList:true});
    });
    await host.locator('#rw-both').check();
    await host.locator('#rw-exact').check();
    await host.locator('[data-rw=bonus]').click();
    await expect(guest.locator('.rw-outcome')).toContainText('+1 token');
    await expect(guest.locator('.rw-outcome')).toContainText('Exact year +1');
    await expect(guest.locator('.rw-active .rw-hand .rw-card')).toHaveCount(2);
    await expect(guest.locator('.rw-active .rw-hand .earned')).toHaveCSS('background-color',cardColor);
    const flights = await guest.evaluate(()=>window.rewindFlights);
    expect(flights.some(classes=>classes.includes('rw-card'))).toBe(true);
    expect(flights.some(classes=>classes.includes('rw-flying-token'))).toBe(true);
    await host.locator('[data-rw=next]').click();
    await expect(guest.locator('.rw-copy h2')).toHaveText('Your turn');
    expect(errors).toEqual([]);
  } finally {
    await host.close();
    await guest.close();
  }
});
