import {test, expect} from '@playwright/test';

test('Hitster opens the multiplayer room browser from the library and old solo links', async ({page}) => {
  await page.goto('/');
  await page.getByRole('button',{name:'Hitster',exact:true}).click();
  await expect(page.getByRole('button',{name:'Host game',exact:true})).toBeVisible();
  await expect(page.getByText('Solo player',{exact:true})).toHaveCount(0);

  for (const legacy of ['/rewind/','/rewind/index.html']) {
    await page.goto(legacy);
    await expect(page).toHaveURL(/\/\?game=rewind$/);
    await expect(page.getByRole('button',{name:'Host game',exact:true})).toBeVisible();
    await expect(page.getByText('Solo player',{exact:true})).toHaveCount(0);
  }
});
