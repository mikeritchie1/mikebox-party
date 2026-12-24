import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';
test('drawing lobby cycles turn limits and both opening and no-time rounds stay open until everyone is ready',async({browser})=>{
 const party=createPartyServer({botDelay:60000});await new Promise(r=>party.http.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${party.http.address().port}`,contexts=[await browser.newContext(),await browser.newContext()],host=await contexts[0].newPage(),guest=await contexts[1].newPage();
 try{
  await host.goto(base);await host.getByRole('button',{name:'Drawing Game',exact:true}).click();await host.getByRole('button',{name:'Host game',exact:true}).click();const code=await host.locator('.room-code').innerText();await guest.goto(`${base}/?room=${code}`);await guest.locator('#join-name').fill('Guest');await guest.getByRole('dialog').getByRole('button',{name:'Join',exact:true}).click();
  await expect(host.getByLabel('Turn duration',{exact:true})).toHaveText('1 minute');await expect(host.locator('.drawing-round-length')).toHaveCount(0);await expect(guest.getByRole('button',{name:'Next turn duration'})).toBeDisabled();
  await expect(host.locator('.lobby-player-range')).toHaveCSS('color','rgb(103, 80, 59)');await expect(host.locator('.lobby-toolbar h1')).toHaveCSS('color','rgb(174, 70, 22)');
  await host.getByRole('button',{name:'Previous turn duration'}).click();await expect(guest.getByLabel('Turn duration',{exact:true})).toHaveText('30 seconds');
  for(const label of ['1 minute','1.5 minutes','2 minutes','No time limit']){await host.getByRole('button',{name:'Next turn duration'}).click();await expect(guest.getByLabel('Turn duration',{exact:true})).toHaveText(label);}
  await expect(host.getByRole('button',{name:'Next turn duration'})).toBeDisabled();
  await host.locator('[data-action=ready]').click();await guest.locator('[data-action=ready]').click();await host.locator('[data-action=start]').click();
  await expect(host.locator('.phase-opening .held-booklet')).toContainText("Player's booklet");
  await expect(host.locator('.phase-opening .drawing-workspace')).toHaveCount(0);
  await expect(host.locator('.booklet-opening .booklet-cover-flight')).toBeVisible();
  await host.locator('#drawing-phrase').fill('A cozy cottage');await host.locator('#drawing-ready').click();
  await expect(guest.locator('.drawing-seat-avatar').getByRole('img',{name:'Ready'})).toHaveText('✓');
  await expect(host.locator('.booklet-cover-flight')).toBeVisible();
  await expect(host.locator('.held-booklet')).toBeVisible();
  await expect(host.locator('#drawing-phrase')).toHaveCount(0);
  await host.getByRole('button',{name:'Unready',exact:true}).click();
  await expect(host.locator('.booklet-cover-flight')).toBeVisible();
  await expect(host.locator('#drawing-phrase')).toHaveValue('A cozy cottage');
  await expect(guest.locator('.drawing-seat-avatar').getByRole('img',{name:'Ready'})).toHaveCount(0);
  await host.locator('#drawing-phrase').fill('A brighter cottage');
  await host.locator('form #drawing-ready').click();
  await expect(guest.locator('.drawing-seat-items .avatar i').first()).toBeHidden();
  await guest.waitForTimeout(400);expect(party.rooms.get(code).game.round).toBe(0);await expect(guest.locator('#drawing-phrase')).toBeEnabled();await expect(guest.locator('.drawing-workspace .drawing-page-timer')).toBeHidden();
  await guest.locator('#drawing-phrase').fill('A little boat');await guest.locator('#drawing-ready').click();
  await expect(guest.locator('.held-booklet')).toBeVisible();
  expect(party.rooms.get(code).game.phase).toBe('settling');
  await expect(guest.locator('.phase-passing [data-exchange="incoming"]')).toBeVisible();
  await expect(guest.locator('.phase-passing .drawing-workspace')).toHaveCount(0);
  await host.locator('[data-turn]:enabled').click();await expect(host.locator('canvas')).toBeVisible();await host.waitForTimeout(400);expect(party.rooms.get(code).game.round).toBe(1);expect(await host.evaluate(()=>state.game.timer)).toBeNull();await host.getByRole('button',{name:'Draw mode',exact:true}).click();await expect(host.locator('body')).toHaveClass(/drawing-focus/);
  await host.locator('canvas').click();
  const drawingReady=host.locator('.drawing-workspace > #drawing-ready');
  await drawingReady.click();
  await expect(host.locator('body')).not.toHaveClass(/drawing-focus/);
  await expect(host.locator('.booklet-cover-flight')).toBeVisible();
  await expect(host.locator('canvas')).toHaveCount(0);
  await host.getByRole('button',{name:'Unready',exact:true}).click();
  await expect(drawingReady).toBeVisible();
  const draft=await host.evaluate(()=>state.game.draft.strokes);
  expect(draft).toHaveLength(1);
 }finally{for(const context of contexts)await context.close();await party.close();}
});
