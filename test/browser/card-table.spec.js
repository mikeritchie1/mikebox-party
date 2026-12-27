import { expect, test } from '@playwright/test';

test('Card Table deals private cards and synchronizes plays across devices', async ({ page, browser }) => {
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [];
  try {
    const guest = await phone.newPage();
    const spectator = await page.context().newPage();
    for (const client of [page, guest, spectator]) client.on('pageerror', error => errors.push(error.message));

    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Slay the Spire - Coming Soon' })).toBeDisabled();
    // Use the legacy room entry point to exercise the hidden prototype.
    await page.evaluate(() => { selectedGame = 'card-table'; return createLobby(); });
    await expect(page.locator('.ct-lobby-count')).toContainText('1072 cards');
    await page.getByRole('button', { name: 'Increase starting hand' }).click();
    const code = await page.locator('.room-code').innerText();

    await guest.goto(`/?room=${code}`);
    await guest.locator('#join-name').fill('Card Guest');
    await guest.getByRole('dialog').getByRole('button', { name: 'Join', exact: true }).click();
    await spectator.goto(`/?watch=${code}`);
    await expect(spectator.locator('.simple-lobby')).toBeVisible();
    await guest.getByRole('button', { name: 'Ready', exact: true }).click();
    await page.getByRole('button', { name: 'Ready', exact: true }).click();
    await page.getByRole('button', { name: 'Play game', exact: true }).click();
    await guest.setViewportSize({ width: 844, height: 390 });
    await page.getByRole('button', { name: 'Hide top bar' }).click();
    await expect(page.locator('.site-header')).toHaveAttribute('inert', '');
    await page.getByRole('button', { name: 'Show top bar' }).click();
    await expect(page.locator('.site-header')).not.toHaveAttribute('inert', '');

    const hostHand = page.getByRole('region', { name: /^Your hand/ });
    const guestHand = guest.getByRole('region', { name: /^Your hand/ });
    const guestTable = guest.getByRole('region', { name: 'Shared table' });
    const spectatorTable = spectator.getByRole('region', { name: 'Shared table' });
    await expect(hostHand.locator('.ct-card')).toHaveCount(6);
    await expect(guestHand.locator('.ct-card')).toHaveCount(6);
    await guest.getByRole('button',{name:'Hand only',exact:true}).click();
    await expect(guest.locator('.ct-seat-backs .card-back')).toHaveCount(6);
    await expect(guestTable).toHaveCount(0);
    await guest.getByRole('button',{name:'Show table',exact:true}).click();
    await expect(spectatorTable).toBeVisible();
    await expect(spectator.getByRole('region', { name: /^Your hand/ })).toHaveCount(0);

    await guest.getByRole('button', { name: 'Reactions', exact: true }).click();
    await guest.getByRole('button', { name: 'Scroll reactions right' }).click();
    await guest.getByRole('button', { name: 'poop', exact: true }).click();
    await expect(page.locator('.floating-reaction[aria-label$="poop"]')).toBeVisible();
    await guest.getByRole('button', { name: 'Close reactions', exact: true }).click();

    const card = hostHand.locator('.ct-card').first();
    const id = await card.getAttribute('data-card');
    await expect(guest.locator(`[data-card="${id}"]`)).toHaveCount(0);
    await expect.poll(() => card.locator('img').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);

    await card.click();
    await page.getByRole('button', { name: 'Play to table' }).click();
    await expect(hostHand.locator('.ct-card')).toHaveCount(5);
    await expect(spectatorTable.locator(`[data-card="${id}"]`)).toBeVisible();
    await guestTable.locator(`[data-card="${id}"]`).click();
    await expect(guest.locator('.ct-preview img')).toBeVisible();
    await expect(guest.getByRole('dialog')).toHaveCount(0);
    await expect(guest.getByRole('button', { name: 'Take back' })).toHaveCount(0);
    expect(await guest.evaluate(async cardId => {
      try {
        await request('move', { type: 'take-back', cardId });
        return false;
      } catch (error) {
        return error.message;
      }
    }, id)).toContain('only take back a card you played');
    await guest.getByRole('region', { name: 'Shared table' }).getByRole('heading').click();
    await expect(guest.locator('.ct-preview')).toHaveCount(0);

    await page.getByRole('region', { name: 'Shared table' }).locator(`[data-card="${id}"]`).click();
    await page.getByRole('button', { name: 'Take back' }).click();
    await expect(hostHand.locator('.ct-card')).toHaveCount(6);
    await expect(spectatorTable.locator('.ct-card')).toHaveCount(0);
    await guest.getByRole('button', { name: 'Draw a card' }).click();
    await expect(guestHand.locator('.ct-card')).toHaveCount(7);
    await expect(guest.locator('.flying-card[data-flip="draw"] .flight-flip-side.card-back')).toHaveCount(1);
    await expect(guestHand.locator('.ct-card.draw-arriving')).toHaveCount(1);
    await expect(page.locator('.ct-title p')).toHaveText('1059 in the deck');
    await guest.reload();
    await expect(guestHand.locator('.ct-card')).toHaveCount(7);
    expect(errors).toEqual([]);
  } finally {
    await phone.close();
  }
});
