import { test, expect } from '@playwright/test';
import { catalog } from '../../games/index.js';

test('the game library shows eight complete tiles and scrolls by columns to Werewolf', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const library = page.getByRole('region', { name: 'Choose a game' });
  const siegefall = library.getByRole('button', { name: 'Siegefall', exact: true });
  await expect(library.locator('.game-cover')).toHaveCount(catalog.length);
  await expect.poll(() => library.locator('.game-cover')
    .evaluateAll(images => images.every(image => image.complete &&
      (image.src.includes('/rewind/cover.svg') ? image.naturalWidth > 0 : image.naturalWidth === 1254)))).toBe(true);

  const geometry = () => library.evaluate(node => {
    const frame = node.parentElement.getBoundingClientRect();
    const tiles = [...node.children].map(tile => tile.getBoundingClientRect());
    return {
      complete: tiles.filter(tile => tile.left >= frame.left - 1 && tile.right <= frame.right + 1).length,
      rows: new Set(tiles.map(tile => tile.top)).size,
      peek: (node.getBoundingClientRect().right - tiles[8].left) / tiles[8].width,
      arrowGap: frame.right <= node.parentElement.querySelector('.next').getBoundingClientRect().left
        ? node.parentElement.querySelector('.next').getBoundingClientRect().left - node.getBoundingClientRect().right : -1
    };
  });
  for (const viewport of [{ width: 1440, height: 900 }, { width: 844, height: 390 }, { width: 390, height: 844 }, { width: 320, height: 568 }]) {
    await page.setViewportSize(viewport);
    await expect.poll(geometry).toMatchObject({ complete: 8, rows: viewport.width > viewport.height ? 2 : 4 });
    await expect(siegefall).toBeInViewport({ ratio: 1 });
    const captions = await library.locator('.card-table-tile h2, .werewolf-tile h2, .corridor-tile h2').evaluateAll(titles =>
      titles.map(title => ({
        size: getComputedStyle(title).fontSize,
        bottom: getComputedStyle(title).bottom,
        badge: title.querySelector('small')?.getBoundingClientRect().bottom,
        top: title.getBoundingClientRect().top,
        badgeSize: title.querySelector('small') && getComputedStyle(title.querySelector('small')).fontSize
      })));
    expect(new Set(captions.map(title => title.size)).size).toBe(1);
    expect(new Set(captions.map(title => title.bottom)).size).toBe(1);
    const comingSoon = captions.filter(title => title.badgeSize);
    expect(comingSoon).toHaveLength(2);
    expect(comingSoon[0].badgeSize).toBe(comingSoon[1].badgeSize);
    expect(comingSoon.every(title => title.badge < title.top)).toBe(true);
    const { peek, arrowGap } = await geometry();
    expect(peek).toBeCloseTo(.2, 1);
    expect(arrowGap).toBeGreaterThanOrEqual(5);
  }
  const previous = page.getByRole('button', { name: 'Previous games' });
  const next = page.getByRole('button', { name: 'Next games' });
  await expect(previous).toBeHidden();
  const step = await library.evaluate(node => node.firstElementChild.getBoundingClientRect().width + parseFloat(getComputedStyle(node).columnGap));
  await next.click();
  await expect.poll(() => library.evaluate(node => node.scrollLeft)).toBeGreaterThan(step - 2);
  await expect(library.getByRole('button', {name:'Codenames', exact:true})).toBeInViewport({ratio:1});
  await expect(next).toBeHidden();
  await previous.click();
  await expect(previous).toBeHidden();
  await library.hover();
  await page.mouse.wheel(step, 0);
  await expect(previous).toBeVisible();
  await page.getByRole('button', { name: 'One Night Ultimate Werewolf - Coming Soon', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'One Night Ultimate Werewolf' })).toBeVisible();
  await page.getByRole('button', { name: 'Join game', exact: true }).click();
  await expect(page.getByRole('dialog').getByLabel('Room code')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Host game', exact: true })).toHaveCount(0);
});
