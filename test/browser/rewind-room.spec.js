import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
import {readFileSync} from 'node:fs';

const records = JSON.parse(readFileSync(new URL('../../public/rewind/records.json',import.meta.url)));

function cardAppearance(card) {
  const style = getComputedStyle(card);
  return {
    face:[style.width,style.height,style.backgroundColor,style.outline,style.boxShadow],
    text:Array.from(card.children, child=>{
      const text=getComputedStyle(child);
      return [text.font,text.letterSpacing,text.display,text.whiteSpace,text.textOverflow,text.maxWidth,
        child.offsetWidth,child.offsetHeight];
    })
  };
}

test('lobby settings, opening order, and stacked years fit a five-player Hitster table', async ({browser}) => {
  const party = createPartyServer({timerScale:.3});
  await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
  const page = await browser.newPage({hasTouch:true});
  try {
    await page.setViewportSize({width:844,height:390});
    await page.goto('http://127.0.0.1:'+party.http.address().port+'/?game=rewind');
    await page.locator('[data-action=host]').click();
    const pack = page.getByLabel('Song pack');
    const target = page.getByLabel('Cards to win',{exact:true});
    const duration = page.getByLabel('Song duration',{exact:true});
    await expect(pack).toHaveValue('original');
    await expect(pack.locator('option:checked')).toHaveText('General (335 songs)');
    await expect(pack.locator('option[value="pop-punk"]')).toHaveText('Pop Punk (100 songs)');
    await expect(pack.locator('option[value="rock"]')).toHaveText('Rock Playlist (308 songs)');
    await expect(pack.locator('option[value="custom"]')).toHaveText(/^All Songs \(\d+ songs\)$/);
    await expect(target).toHaveText('10');
    await expect(duration).toHaveText('15s');
    await expect(page.getByRole('button',{name:'Increase cards to win'})).toBeDisabled();
    await page.getByRole('button',{name:'Decrease cards to win'}).click();
    await page.getByRole('button',{name:'Increase song duration'}).click();
    await pack.selectOption('pop-punk');
    await expect(target).toHaveText('9');
    await expect(duration).toHaveText('20s');
    await page.getByRole('button',{name:'Increase cards to win'}).click();
    for (let i=0;i<4;i++) {
      await page.locator('[data-action=bot]').first().click();
      await expect(page.locator('.seat')).toHaveCount(i+2);
    }
    const code = await page.locator('.room-code').innerText();
    await page.evaluate(()=>{
      window.open=()=>null;
      window.hitsterOpening=[];
      const animate=Element.prototype.animate;
      Element.prototype.animate=function(frames,options) {
        if (this.matches('.rw-console,.rw-line') && options.delay !== undefined) {
          window.hitsterOpening.push({panel:this.matches('.rw-console'),id:this.dataset.playerId,delay:options.delay});
        }
        return animate.call(this,frames,options);
      };
    });
    await page.locator('[data-action=ready]').click();
    await page.locator('[data-action=start]').click();
    await expect(page.locator('.rw-line')).toHaveCount(5);
    const g = party.rooms.get(code).game;
    await expect(page.locator('.rw-line').first()).toHaveAttribute('data-player-id',g.players[0].id);
    await expect(page.locator('.rw-line').first()).toHaveClass(/rw-active/);
    const opening = await page.evaluate(()=>window.hitsterOpening);
    const consoleDelay = opening.find(entry=>entry.panel)?.delay;
    expect(consoleDelay).toBeDefined();
    expect(opening.filter(entry=>entry.id).slice(0,5).map(entry=>entry.id)).toEqual(g.players.map(p=>p.id));
    expect(opening.find(entry=>entry.id).delay).toBeGreaterThan(consoleDelay);
    await expect(page.locator('.rw-console')).toContainText('Pop Punk');
    expect(g.pack).toBe('pop-punk');

    const row = page.locator('.rw-line').first();
    g.players[0].cards = records.slice(0,10).map(song=>({...song,key:'test-' + song.id}));
    await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
    await expect(row.locator('strong[aria-label]')).toHaveText('10/10 cards');
    for (const viewport of [{width:1280,height:720},{width:844,height:390},{width:390,height:844}]) {
      await page.setViewportSize(viewport);
      for (const line of await page.locator('.rw-line').all()) await expect(line).toBeInViewport({ratio:.99});
      const layout = await row.evaluate(element=>{
        const sideways = document.body.classList.contains('phone-device') && innerHeight > innerWidth;
        const start = rect => sideways ? rect.top : rect.left;
        const end = rect => sideways ? rect.bottom : rect.right;
        const hand = element.querySelector('.rw-hand');
        const handRect = hand.getBoundingClientRect();
        const cards = [...hand.querySelectorAll('.rw-card')];
        const years = cards.map(card=>{
          const range = document.createRange();
          range.selectNodeContents(card.querySelector('strong'));
          return range.getBoundingClientRect();
        });
        return {
          overlaps: end(cards[0].getBoundingClientRect()) > start(cards[1].getBoundingClientRect()),
          visibleYears:years.every((year,index)=>
            start(year) >= start(handRect) && end(year) <= (cards[index+1] ? start(cards[index+1].getBoundingClientRect()) : end(handRect))),
          panelHeight: document.querySelector('.rw-console').getBoundingClientRect()[sideways?'width':'height'],
          tableHeight: document.querySelector('.rw-lines').getBoundingClientRect()[sideways?'width':'height']
        };
      });
      expect(layout.overlaps).toBe(true);
      expect(layout.visibleYears).toBe(true);
      expect(layout.panelHeight).toBeCloseTo(layout.tableHeight,0);
    }
  } finally {
    await page.close();
    await party.close();
  }
});

test('a bot opens YouTube for a human guesser and waits when pop-ups are blocked', async ({browser}) => {
  const party = createPartyServer({timerScale:.14,botDelay:40});
  await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
  const page = await browser.newPage();
  const origin = 'http://127.0.0.1:' + party.http.address().port;
  await page.context().route('https://www.youtube.com/**',route=>route.fulfill({body:'External player'}));
  await page.addInitScript(()=>{
    const open = window.open;
    window.blockHitsterPopup = true;
    window.blockedHitsterPopups = 0;
    window.open = (...args) => {
      if (window.blockHitsterPopup && args[0] === 'about:blank') {
        window.blockedHitsterPopups++;
        return null;
      }
      return open.apply(window,args);
    };
  });
  try {
    await page.goto(origin + '/?game=rewind');
    await page.getByRole('button',{name:'Host game',exact:true}).click();
    await page.locator('[data-action=bot]').first().click();
    await expect(page.locator('.seat')).toHaveCount(2);
    const code = await page.locator('.room-code').innerText();
    await page.locator('[data-action=ready]').click();
    await page.locator('[data-action=start]').click();
    await expect(page.locator('.rw-line')).toHaveCount(2);
    const room = party.rooms.get(code);
    const g = room.game;
    if (room.players.find(p=>p.id===g.players[g.actor].id).bot) {
      const preview = page.waitForEvent('popup');
      await page.locator('[data-service=youtube]').click();
      await (await preview).close();
      await page.getByRole('button',{name:'Next song'}).click();
    }
    await expect(page.getByRole('heading',{name:'Your turn'})).toBeVisible();
    const manual = page.getByRole('button',{name:'Open YouTube'});
    await expect(manual).toBeVisible();
    expect(await page.evaluate(()=>window.blockedHitsterPopups)).toBe(1);
    expect(g.phase).toBe('ready');
    expect(g.songPlayed).toBe(false);

    await page.evaluate(()=>{ window.blockHitsterPopup=false; });
    const opened = page.waitForEvent('popup');
    await manual.click();
    const firstTab = await opened;
    const youtube = () => g.song.youtubeUrl + '&t=' + g.song.startTime + 's&autoplay=1';
    await expect(firstTab).toHaveURL(youtube());
    expect(room.players.find(p=>p.id===g.dj).bot).toBe(true);
    await expect(page.locator('.rw-table')).toHaveAttribute('data-phase','pause');
    await firstTab.close();

    const automatic = page.waitForEvent('popup');
    await page.getByRole('button',{name:'Swap song · 1 token'}).click();
    const secondTab = await automatic;
    await expect(secondTab).toHaveURL(youtube());
    await secondTab.close();
    await expect(page.locator('.rw-table')).toHaveAttribute('data-phase','pause');
    const starter = g.players[g.actor].cards[0].year;
    await page.locator(`[name=rw-position][value=${g.song.year < starter ? 'before' : 'after'}]`).check();
    await page.locator('[data-rw=place]').click();
    await expect(page.getByRole('heading',{name:'Correct placement!'})).toBeVisible();
  } finally {
    await page.close();
    await party.close();
  }
});

test('two phones share a Hitster song, countdown, reveal and timeline animation', async ({browser},testInfo) => {
  test.setTimeout(45000);
  const host = await browser.newPage({viewport:{width:1200,height:800}});
  const guest = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors = [];
  for (const p of [host,guest]) {
    p.on('pageerror',e=>errors.push(e.message));
    await p.context().route(/^https:\/\/(www.youtube.com|open.spotify.com)\//,route=>route.fulfill({body:'External player'}));
  }
  try {
    await host.goto('/?game=rewind');
    await host.locator('[data-action=host]').click();
    await host.getByRole('button',{name:'Decrease song duration'}).click();
    await expect(host.getByLabel('Song duration',{exact:true})).toHaveText('10s');
    await host.getByRole('button',{name:'Decrease song duration'}).click();
    await expect(host.getByLabel('Song duration',{exact:true})).toHaveText('5s');
    const code = await host.locator('.room-code').innerText();
    await guest.goto(`/?room=${code}`);
    await guest.locator('#join-name').fill('Vinyl');
    await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
    for (const p of [host,guest]) await p.locator('[data-action=ready]').click();
    await host.getByRole('button',{name:'Start game'}).click();
    await expect(host.locator('.rw-line').first()).toBeVisible();
    const hostGuesses = (await host.locator('.rw-line').first().innerText()).includes('(you)');
    const [guesser,dj] = hostGuesses ? [host,guest] : [guest,host];
    await expect(guesser.locator('.rw-copy h2')).toHaveText('Your turn');
    await expect(guesser.locator('[data-rw=play]')).toHaveCount(0);
    await expect(guesser.locator('.rw-console')).toContainText('General');
    await expect(guesser.locator('.rw-count')).not.toContainText('Record');
    await expect(dj.locator('[data-rw=play]')).toHaveText(['YouTube','Spotify']);
    await expect(dj.locator('.rw-tokens')).toHaveText(['2 tokens','2 tokens']);
    await dj.screenshot({path:testInfo.outputPath('board.png')});
    await dj.evaluate(()=>{ window.hitsterBeeps=0; socket.on('time-up',()=>window.hitsterBeeps++); });
    const youtube = dj.locator('[data-service=youtube]');
    const link = new URL(await youtube.getAttribute('href'));
    const originalIds = JSON.parse(readFileSync(new URL('../../public/rewind/packs.json',import.meta.url))).find(pack=>pack.id==='original').songIds;
    const song = records.find(record=>originalIds.includes(record.id) && record.youtubeId===link.searchParams.get('v'));
    expect(link.searchParams.get('t')).toBe(song.startTime+'s');
    const popup = dj.waitForEvent('popup');
    await youtube.click();
    await (await popup).close();
    await expect(dj.locator('.rw-table')).toHaveAttribute('data-phase','listening');
    await expect(guesser.locator('[data-rw=sync]')).toHaveCount(0);
    await dj.locator('[data-rw=sync]').click();
    await expect(dj.locator('.rw-table')).toHaveAttribute('data-phase','pause',{timeout:8000});
    expect(await dj.evaluate(()=>window.hitsterBeeps)).toBe(1);
    await expect(dj.getByText('Replay song')).toBeVisible();
    await expect(guesser.getByText('Replay song')).toHaveCount(0);
    await expect(guesser.locator('[data-rw=place]')).toBeDisabled();
    await expect(guesser.locator('[name=rw-position][value=between]')).toBeDisabled();
    const starter = Number(await guesser.locator('.rw-active .rw-hand strong').innerText());
    await guesser.locator(`[name=rw-position][value=${song.year < starter ? 'before' : 'after'}]`).check();
    await guesser.locator('[data-rw=place]').click();
    await expect(guesser.locator('.rw-copy h2')).toHaveText('Correct placement!');
    await expect(dj.locator('.rw-console .rw-card')).toHaveCount(0);
    await guesser.locator('[data-rw=year-next]').click();
    await guesser.locator('[data-rw=verbal-next]').click();
    const devices = [dj,guesser];
    const revealed = await Promise.all(devices.map(p=>p.locator('.rw-console .rw-card').evaluate(cardAppearance)));
    await guesser.locator('#rw-both').check();
    await guesser.locator('[data-rw=bonus]').click();
    await expect(dj.locator('.rw-copy')).toHaveText('Round complete');
    await expect(dj.locator('.rw-active .rw-person strong')).toHaveText('2/10 cards');
    const moving = await Promise.all(devices.map(p=>p.locator('.rw-flight.rw-card').evaluate(cardAppearance)));
    expect(moving).toEqual(revealed);
    await expect(dj.locator('.rw-flight.rw-flying-token')).toBeVisible();
    await expect(dj.locator('.rw-flight')).toHaveCount(0,{timeout:3000});
    const landed = await Promise.all(devices.map(p=>p.locator('.rw-active .rw-hand .earned').evaluate(cardAppearance)));
    expect(landed).toEqual(revealed);
    await dj.getByRole('button',{name:'Next song'}).click();
    await expect(dj.locator('.rw-copy h2')).toHaveText('Your turn');
    expect(errors).toEqual([]);
  } finally {
    await host.close();
    await guest.close();
  }
});
