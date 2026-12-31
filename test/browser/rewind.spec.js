import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';

test('Rewind remembers five local files only when saved and can clear them', async ({page}) => {
  await page.goto('/rewind/');
  const files = Array.from({length:5}, (_, i) => ({
    name: 'Private title ' + i + '.mp3',
    mimeType: 'audio/mpeg',
    buffer: readFileSync('public/rewind/' + (1 + i % 3) + '.mp3')
  }));
  const picker = page.locator('input');
  await expect(picker).toBeEnabled();
  await picker.setInputFiles(files);
  await page.reload();
  await expect(picker).toBeEnabled();
  await expect(page.locator('strong')).toHaveText('3 demo instrumentals');
  await picker.setInputFiles(files);
  await page.getByText('Save on this device').click();
  await expect(page.getByText('Saved in this browser')).toBeVisible();
  await page.reload();
  await expect(page.locator('strong')).toHaveText('5 local files');
  for (const button of await page.locator('section button').all()) {
    await button.click();
    await expect(page.locator('output')).toContainText('Playing record');
    await expect(page.locator('body')).not.toContainText('Private title');
  }
  await page.getByText('Remove saved files').click();
  await expect(page.locator('strong')).toHaveText('3 demo instrumentals');
  await page.reload();
  await expect(picker).toBeEnabled();
  await expect(page.locator('strong')).toHaveText('3 demo instrumentals');
});

test('Rewind draws hidden clips and replaces the playing record', async ({page}) => {
  await page.addInitScript(() => {
    window.clips = [];
    window.Audio = class extends Audio {
      constructor() {
        super();
        window.clips.push(this);
      }
    };
  });
  await page.goto('/');
  await page.getByRole('link',{name:'Rewind'}).click();
  const buttons = page.locator('section button');
  await expect(buttons).toHaveCount(5);
  for (let i=0; i<5; i++) {
    await buttons.nth(i).click();
    await expect(page.locator('output')).toHaveText('Playing record 0'+(i+1));
    expect(await page.evaluate(() => clips.filter(audio => !audio.paused).length)).toBe(1);
    expect(await page.evaluate(() => clips.at(-1).currentTime)).toBeGreaterThan(0);
  }
  await page.locator('input').setInputFiles(process.env.REWIND_FIXTURE || 'public/rewind/1.mp3');
  await expect(page.locator('output')).toHaveText('Ready to play');
  await buttons.first().click();
  await expect(page.locator('output')).toHaveText('Playing record 01');
  await expect(page.locator('video,audio')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(/Secret Title|rewind-test|mp3/);
  await page.evaluate(() => clips.at(-1).playbackRate = 8);
  await expect(page.locator('output')).toHaveText('Pick another record');
  await page.getByRole('link',{name:'Games'}).click();
  await expect(page.locator('.game-library')).toBeVisible();
});
