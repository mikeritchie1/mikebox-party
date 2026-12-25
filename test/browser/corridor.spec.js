import { expect, test } from '@playwright/test';

test('Corridor lobby, wall placement and pawn turns sync with players and spectators', async ({ page: host, browser }) => {
  const phone = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  const guest = await phone.newPage(), spectator = await host.context().newPage();
  try {
    await host.goto('/');
    const tiles = host.locator('.game-library .game-tile');
    await expect(tiles.last()).toHaveAccessibleName('Slay the Spire - Coming Soon');
    await expect(tiles.last()).toBeDisabled();
    const corridor = host.getByRole('button', { name: 'Corridor', exact: true });
    await expect.poll(() => corridor.locator('img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await corridor.click();
    await host.getByRole('button', { name: 'Host game' }).click();
    const count = host.getByLabel('Walls per player');
    await expect(count).toHaveText('10');
    await expect(host.getByLabel('Turn duration', { exact: true })).toHaveText('No time limit');
    await host.getByRole('button', { name: 'Next turn duration' }).click();
    await expect(host.getByLabel('Turn duration', { exact: true })).toHaveText('15 seconds');
    await host.getByRole('button', { name: 'Previous turn duration' }).click();
    await host.getByRole('button', { name: 'Increase walls' }).click();
    await expect(count).toHaveText('11');
    const code = await host.locator('.room-code').innerText();
    await guest.goto('/?room=' + code);
    await guest.locator('#join-name').fill('Corridor Guest');
    await guest.getByRole('dialog').getByRole('button', { name: 'Join', exact: true }).click();
    await expect(count).toHaveText('10');
    await expect(guest.getByRole('button', { name: 'Increase walls' })).toBeDisabled();
    await host.locator('[data-action=bot]').first().click();
    await expect(count).toHaveText('6');
    await host.locator('[data-action=bot]').first().click();
    await expect(count).toHaveText('5');
    const bots = await host.evaluate(() => state.players.filter(p => p.bot).map(p => p.id));
    await host.evaluate(id => request('remove-player', { id }), bots[0]);
    await expect(count).toHaveText('6');
    await host.evaluate(id => request('remove-player', { id }), bots[1]);
    await expect(count).toHaveText('10');
    await host.getByRole('button', { name: 'Decrease walls' }).click();
    await expect(count).toHaveText('9');
    await spectator.goto('/?watch=' + code);
    await host.getByRole('button', { name: 'Ready', exact: true }).click();
    await guest.getByRole('button', { name: 'Ready', exact: true }).click();
    await host.getByRole('button', { name: 'Play game', exact: true }).click();
    for (const p of [host, guest, spectator]) {
      await expect(p.locator('.corridor-cell')).toHaveCount(81);
      await expect(p.locator('.corridor-pawn')).toHaveCount(2);
      await expect(p.getByText('9 walls', { exact: true })).toHaveCount(2);
    }
    const hostTurn = await host.evaluate(() => state.game.actorId === state.selfId);
    const active = hostTurn ? host : guest, next = hostTurn ? guest : host;
    await active.getByRole('button', { name: 'Horizontal wall' }).click();
    await active.getByRole('button', { name: 'Preview horizontal wall at D4' }).click();
    await expect(spectator.locator('.corridor-wall')).toHaveCount(0);
    await active.getByRole('button', { name: 'Place wall' }).click();
    await expect(spectator.locator('.corridor-wall.horizontal')).toHaveCount(1);
    await expect(spectator.getByText('8 walls')).toBeVisible();
    await next.getByRole('button', { name: /^Move to / }).first().click();
    await expect(active.getByRole('button', { name: /^Move to / }).first()).toBeVisible();
    await expect(spectator.getByRole('button', { name: /^Move to / })).toHaveCount(0);
  } finally {
    await phone.close();
    await spectator.close();
  }
});
