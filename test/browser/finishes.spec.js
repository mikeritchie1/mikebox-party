import {test,expect} from '@playwright/test';
import {createPartyServer} from '../../server.js';

test('Durak shows the recorded finish order and hides empty hands',async({page})=>{
  const party=createPartyServer({botDelay:60000});
  await new Promise(resolve=>party.http.listen(0,'127.0.0.1',resolve));
  try {
    await page.goto(`http://127.0.0.1:${party.http.address().port}`);
    for (const name of ['Durak','Host game']) await page.getByRole('button',{name,exact:true}).click();
    for(let i=0;i<4;i++) await page.locator('[data-action=bot]').first().click();
    for (const name of ['Ready','Play game']) await page.getByRole('button',{name,exact:true}).click();
    await expect(page.locator('.hand')).toBeVisible();
    const room=[...party.rooms.values()][0], g=room.game;
    g.winners=[4,2,1,3].map(i=>g.players[i].id);
    for(const p of g.players.slice(1)){p.out=true;p.hand=[];}
    g.finished=true;
    g.phase='finished';
    g.loser=g.players[0].id;
    await page.evaluate(()=>request('update-profile',{name:savedName,avatar:savedAvatar}));
    await expect(page.locator('.opponent .finish-badge')).toHaveText(['3','2','4','1']);
    await expect(page.locator('.opponent .finish-crown')).toHaveCount(3);
    await expect(page.locator('.opponent-count:visible')).toHaveCount(0);
    await expect(page.locator('.dashboard-avatar-control .finish-badge')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.opponent .finish-number')).toHaveText('4');
    await expect(page.locator('.finish-pop,.finish-confetti')).toHaveCount(0);
  } finally {
    await page.goto('about:blank');
    await party.close();
  }
});
