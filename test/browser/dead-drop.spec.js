import { test, expect } from '@playwright/test';
import { createPartyServer } from '../../server.js';

test('Codenames keeps one board through setup, guesses, reconnect and a rematch', async ({browser}) => {
  test.setTimeout(60000);
  const party = createPartyServer({timerScale:.12});
  await new Promise(resolve => party.http.listen(0,'127.0.0.1',resolve));
  const baseURL = 'http://127.0.0.1:'+party.http.address().port;
  const errors = [];
  const pages = await Promise.all(Array.from({length:5},(_,i) => browser.newPage({
    baseURL, isMobile:i===2, hasTouch:i===2, reducedMotion:i===0||i===4?'no-preference':'reduce',
    viewport:i===2?{width:390,height:844}:{width:844,height:390}
  })));
  const [host, blue, redAgent, blueAgent, watch] = pages;
  const words = page => page.locator('.dd-front b').allTextContents();
  try {
    for (const page of pages) page.on('pageerror',e=>errors.push(e.message));
    await host.goto('/');
    await host.getByRole('button',{name:'Codenames',exact:true}).click();
    await expect(host.locator('.game-picker-top h1')).toHaveText('Codenames');
    await host.getByRole('button',{name:'Host game',exact:true}).click();
    const code = await host.locator('.room-code').innerText();
    const room = party.rooms.get(code);
    await expect(host.locator('body')).toHaveClass(/dd-theme/);
    await expect(host.locator('.dd-intro')).toContainText('Avoid the assassin');
    await host.locator('[data-action=rules]').click();
    await expect(host.locator('#modal-title')).toContainText('Codenames');
    await host.locator('[data-action=close]').click();
    for (const [i,page] of [blue,redAgent,blueAgent].entries()) {
      await page.goto('/?room='+code);
      await page.locator('#join-name').fill('Guest '+i);
      await page.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
      await page.locator('[data-action=ready]').click();
    }
    await watch.goto('/?watch='+code);
    await expect(watch.locator('.room-code')).toBeVisible();
    await host.locator('[data-action=ready]').click();
    await host.locator('[data-action=start]').click();
    await expect(host.locator('[data-move=begin]')).toBeVisible();
    await expect(blue.locator('[data-move=begin]')).toHaveCount(0);
    const before = await words(host);
    expect(before).toHaveLength(20);
    await expect(watch.locator('.dd-board .dd-tag')).toHaveCount(0);
    await watch.evaluate(()=>{ window.firstHinge = document.querySelector('.dd-hinge'); });
    await host.locator('[data-move=randomize]').click();
    await expect.poll(()=>watch.evaluate(()=>firstHinge.getAnimations().length)).toBeGreaterThan(0);
    // Both faces stay mounted until the last tile finishes turning.
    await expect.poll(()=>words(host)).toEqual(room.game.cards.map(card=>card.word));
    await expect(host.locator('.dd-game')).not.toHaveAttribute('inert','');
    const fresh = await words(host);
    expect(fresh).toHaveLength(20);
    expect(fresh.every(word=>!before.includes(word))).toBe(true);
    for(const page of pages) await expect.poll(()=>words(page)).toEqual(fresh);
    await host.locator('[data-move=begin]').click();
    for (const page of [host,blue]) await expect(page.locator('.dd-board .dd-tag')).toHaveCount(20);
    for (const page of [redAgent,blueAgent,watch]) {
      expect(await page.evaluate(()=>state.game.cards.every(c=>c.role===null))).toBe(true);
    }
    const team = room.game.team;
    const [handler,agent] = team==='red'?[host,redAgent]:[blue,blueAgent];
    const clue = handler.getByLabel('Clue',{exact:true});
    await clue.fill('undercover');
    await handler.getByLabel('Clue count').selectOption('6');
    await handler.getByRole('button',{name:'Send clue'}).click();
    await expect(agent.locator('.dd-status')).toContainText('undercover');
    await expect(watch.locator('.dd-tile:enabled')).toHaveCount(0);
    for(const [i,card] of room.game.cards.filter(c=>c.role===team).entries()) {
      const tile = agent.getByRole('button',{name:card.word,exact:true});
      await tile.click();
      expect(card.open).toBe(false);
      await agent.locator('[data-move=flip]').click();
      await expect(agent.locator('.dd-open')).toHaveCount(i+1);
      await expect(watch.locator('.dd-open')).toHaveCount(i+1);
      if(i===0){
        await agent.reload();
        await expect(agent.locator('.dd-open')).toHaveCount(1);
        expect(await agent.evaluate(()=>state.game.cards.filter(c=>c.role).length)).toBe(1);
        await expect(agent.locator('[data-move=end]')).toBeVisible();
      }
    }
    await expect(watch.locator('.dd-status')).toContainText('wins!');
    expect(await watch.evaluate(()=>firstHinge===document.querySelector('.dd-hinge'))).toBe(true);
    await host.locator('[data-action=restart]').click();
    await expect(host.locator('[data-move=begin]')).toBeVisible();
    await expect(watch.locator('.dd-open')).toHaveCount(0);
    await host.locator('[data-move=begin]').click();
    const [nextHandler,nextAgent] = room.game.team==='red'?[host,redAgent]:[blue,blueAgent];
    await expect(nextHandler.locator('.dd-tag[data-role=neutral]')).toHaveCount(7);
    await expect(nextHandler.locator('.dd-tag[data-role=assassin]')).toHaveCount(1);
    await nextHandler.getByRole('button',{name:'Send clue'}).click();
    const assassin = room.game.cards.find(c=>c.role==='assassin');
    await nextAgent.getByRole('button',{name:assassin.word,exact:true}).click();
    await nextAgent.locator('[data-move=flip]').click();
    await expect(watch.locator('.dd-status')).toContainText('found the assassin');
    await expect(watch.locator('.dd-back[data-role=assassin]')).toHaveCount(1);
    await expect(host.locator('[data-action=restart]')).toBeVisible();
    await host.locator('[data-action=pause-game]').click();
    await host.locator('[data-action=pause-lobby]').click();
    await expect(host.locator('.room-code')).toHaveText(code);
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(pages.map(p=>p.close()));
    await party.close();
  }
});
