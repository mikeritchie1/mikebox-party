import { test, expect } from '@playwright/test';
import { catalog } from '../../games/index.js';

function palette(locator) {
  return locator.evaluateAll(async elements => {
    await Promise.all(elements.flatMap(element => element.getAnimations()
      .filter(animation => animation instanceof CSSTransition)
      .map(transition => transition.finished.catch(() => {}))));
    return elements.map(element => {
      const style = getComputedStyle(element);
      return [style.backgroundColor, style.backgroundImage, style.color, style.borderColor, style.boxShadow];
    });
  });
}

test('game lobbies and shared dialogs use the same palette across games', async ({ browser, baseURL }) => {
  let reference;
  for (const { id, comingSoon, entryOnly } of catalog) {
    if (comingSoon || entryOnly || id === 'calendar' || id === 'dead-drop') continue;
    const context = await browser.newContext({ baseURL, reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      await page.goto('/?game=' + id);
      await page.getByRole('button', { name: 'Change name', exact: true }).click();
      const dialog = page.getByRole('dialog');
      const dashboardDialog = await palette(dialog);
      await dialog.getByRole('button', { name: 'Close dialog' }).click();
      await page.getByRole('button', { name: 'Host game', exact: true }).click();

      const controls = page.locator('.lobby-controls .button');
      const play = page.getByRole('button', { name: 'Play game', exact: true });
      await expect(play).toBeDisabled();
      await expect(play).toHaveCSS('animation-name', 'none');
      await page.mouse.move(0, 0);
      const waiting = await palette(controls);
      await page.getByRole('button', { name: 'Playing', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Spectating', exact: true })).toBeVisible();
      await page.mouse.move(0, 0);
      const spectating = await palette(controls);
      await page.getByRole('button', { name: 'Spectating', exact: true }).click();
      await page.locator('[data-action=bot]').first().click();
      await page.getByRole('button', { name: 'Ready', exact: true }).click();
      await expect(play).toBeEnabled();
      await expect(play).toHaveCSS('animation-name', 'none');
      await page.mouse.move(0, 0);
      const ready = await palette(controls);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await expect(play).toHaveCSS('animation-name', 'lobby-play-glow');

      const seat = page.locator('.seat').last();
      const name = await seat.locator('strong').first().innerText();
      await seat.locator('.avatar').click();
      await expect(dialog.getByRole('heading', { name, exact: true })).toBeVisible();
      expect(await palette(dialog), id).toEqual(dashboardDialog);
      const profile = await palette(dialog.locator('h2, .online-person, .button, .modal-close'));
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await play.click();
      await expect.poll(() => page.evaluate(() => state.status)).toBe('playing');
      await page.evaluate(() => request('pause-game'));
      await expect(dialog.getByRole('heading', { name: 'Game Paused' })).toBeVisible();
      expect(await palette(dialog), id).toEqual(dashboardDialog);
      const pause = await palette(dialog.locator('h2, .button'));
      const styles = { waiting, spectating, ready, profile, pause };
      reference ??= styles;
      expect(styles, id).toEqual(reference);
      await dialog.getByRole('button', { name: 'Resume', exact: true }).click();
      await expect(dialog).toBeHidden();
    } finally {
      await context.close();
    }
  }
});
