import { test, expect } from '@playwright/test';

test('phone dashboard and header stay square in both orientations', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  try {
    await page.goto('/');
    for (const size of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size);
      await expect(page.locator('.game-library .game-tile')).toHaveCount(11);
      const metrics = await page.evaluate(() => {
        const stage = document.querySelector('.game-stage').getBoundingClientRect();
        const heading = document.querySelector('.game-picker-top').getBoundingClientRect();
        const grid = document.querySelector('.game-library-frame').getBoundingClientRect();
        const tiles = [...document.querySelectorAll('.game-library .game-tile')].map(tile => tile.getBoundingClientRect());
        const circles = [...document.querySelectorAll('.voice-toggle, .customization-toggle, .online-control .spectator-toggle')].map(button => button.getBoundingClientRect());
        const sideways = innerHeight > innerWidth;
        const axis = rect => sideways ? [rect.top, rect.bottom] : [rect.left, rect.right];
        const [start, end] = axis(stage), [gridStart, gridEnd] = axis(grid), [headingStart] = axis(heading);
        return { square: tiles.every(tile => Math.abs(tile.width - tile.height) < 1),
          centered: Math.abs((gridStart - start) - (end - gridEnd)) < 2,
          inset: gridStart > start + 10, aligned: Math.abs(gridStart - headingStart) < 2,
          circles: circles.every(circle => Math.abs(circle.width - circle.height) < 1 && Math.abs(circle.width - circles[0].width) < 1) };
      });
      expect(metrics).toEqual({ square: true, centered: true, inset: true, aligned: true, circles: true });
    }
    await page.getByRole('button', { name: 'Durak', exact: true }).click();
    await page.getByRole('button', { name: 'Host game', exact: true }).click();
    async function checkHeader() {
      await expect.poll(async () => (await page.locator('.site-header .voice-toggle:visible').count())).toBe(4);
      await expect(page.locator('.site-header :is(.voice-toggle, .customization-toggle, .spectator-toggle, [data-action="leave"])')).toHaveCount(7);
      const sizes = await page.evaluate(() => [...document.querySelectorAll('.site-header :is(.voice-toggle, .customization-toggle, .spectator-toggle, [data-action="leave"])')].map(node => {
        const box = node.getBoundingClientRect(); return [box.width, box.height];
      }));
      expect(sizes.length).toBe(7);
      expect(sizes.every(([width, height]) => Math.abs(width-height)<1 && Math.abs(width-sizes[0][0])<1), JSON.stringify(sizes)).toBe(true);
    }
    for (const size of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) { await page.setViewportSize(size); await checkHeader(); }
    await page.locator('[data-action=bot]').first().click();
    await page.getByRole('button', { name: 'Ready', exact: true }).click();
    await page.getByRole('button', { name: 'Play game', exact: true }).click();
    for (const size of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) { await page.setViewportSize(size); await checkHeader(); }
  } finally { await context.close(); }
});


