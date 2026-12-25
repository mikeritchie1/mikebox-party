import {test,expect} from '@playwright/test';

for(const viewport of [{width:1280,height:720},{width:844,height:390}]){
  test(`lobby exit matches the game header and keeps both leave actions at ${viewport.width}px`,async({page})=>{
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByRole('button',{name:'Durak',exact:true}).click();
    await page.getByRole('button',{name:'Host game',exact:true}).click();
    const leave=page.getByRole('button',{name:'Leave game',exact:true});
    await expect(leave).toBeVisible();
    await expect(leave).toHaveCSS('background-color','rgb(168, 61, 64)');
    await expect(page.locator('.lobby-controls [data-action=leave]')).toBeVisible();
    const lobbyBounds=await leave.boundingBox();
    await leave.click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button',{name:'Stay here',exact:true}).click();
    await expect(page.locator('body')).toHaveClass(/in-lobby/);
    await page.locator('[data-action=bot]').first().click();
    await page.getByRole('button',{name:'Ready',exact:true}).click();
    await page.getByRole('button',{name:'Play game',exact:true}).click();
    await expect(page.locator('body')).toHaveClass(/in-game/);
    const gameBounds=await leave.boundingBox();expect({width:gameBounds.width,height:gameBounds.height,y:gameBounds.y}).toEqual({width:lobbyBounds.width,height:lobbyBounds.height,y:lobbyBounds.y});
    await leave.click();await expect(page.getByRole('button',{name:'Return to lobby',exact:true})).toBeVisible();
    const restart=page.getByRole('button',{name:'Restart',exact:true});await expect(restart).toHaveCSS('background-color','rgb(41, 101, 168)');
    const oldGame=await page.evaluate(()=>state.game.id);await restart.click();
    await expect.poll(()=>page.evaluate(()=>state.game.id)).not.toBe(oldGame);await expect(page.locator('body')).toHaveClass(/in-game/);
    await leave.click();
    await page.getByRole('button',{name:'Leave room',exact:true}).click();
    await expect(page.locator('body')).not.toHaveClass(/in-game|in-lobby/);
  });
}

for(const game of ['Drawing Game','Pandemic']){
  test(`${game} lobby can leave using the header`,async({page})=>{
    await page.goto('/');
    await page.getByRole('button',{name:game,exact:true}).click();
    await page.getByRole('button',{name:'Host game',exact:true}).click();
    await expect(page.locator('.lobby-controls [data-action=leave]')).toBeVisible();
    await page.getByRole('button',{name:'Leave game',exact:true}).click();
    await page.getByRole('button',{name:'Leave room',exact:true}).click();
    await expect(page.locator('body')).not.toHaveClass(/in-lobby/);
  });
}
