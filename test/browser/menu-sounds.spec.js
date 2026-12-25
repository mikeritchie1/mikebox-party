import { test, expect } from '@playwright/test';
import { createPartyServer } from '../../server.js';

test('menu controls play feedback throughout the lobby and game and respect mute', async ({ page }) => {
  const party = createPartyServer({ botDelay: 60000, timerScale: .1 });
  await new Promise(resolve => party.http.listen(0, '127.0.0.1', resolve));
  try {
    await page.goto(`http://127.0.0.1:${party.http.address().port}/?game=shithead`);
    await page.getByRole('button', { name: 'Host game', exact: true }).click();
    await page.evaluate(() => {
      window.menuCues = 0;
      const play = playMenuSound;
      playMenuSound = menu => {
        const create = audioContext.createOscillator.bind(audioContext);
        audioContext.createOscillator = () => { window.menuCues++; return create(); };
        try { return play(menu); } finally { audioContext.createOscillator = create; }
      };
    });
    async function cueOnClick(locator) {
      const before = await page.evaluate(() => window.menuCues);
      await locator.click();
      await expect.poll(() => page.evaluate(() => window.menuCues)).toBe(before + 1);
    }
    await cueOnClick(page.locator('[data-action=bot]').first());
    await cueOnClick(page.locator('[data-action=ready]'));
    await cueOnClick(page.locator('[data-action=start]'));
    await expect.poll(() => page.evaluate(() => state.opening)).toBe(null);
    await cueOnClick(page.locator('[data-action=rules]').first());
    await cueOnClick(page.locator('dialog [data-action=close]').first());
    await cueOnClick(page.locator('.game-actions [data-action=emoji-toggle]'));
    await page.locator('[data-action=toggle-sound]').first().click();
    await expect.poll(() => page.evaluate(() => roomVoice.soundOn)).toBe(false);
    const muted = await page.evaluate(() => window.menuCues);
    await page.locator('.game-actions [data-action=emoji-toggle]').click();
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => window.menuCues)).toBe(muted);
    await page.locator('[data-action=toggle-sound]').first().click();
    await expect.poll(() => page.evaluate(() => roomVoice.soundOn)).toBe(true);
    await cueOnClick(page.locator('.game-actions [data-action=emoji-toggle]'));
  } finally {
    await page.goto('about:blank');
    await party.close();
  }
});
