import { expect, test } from '@playwright/test';

test('Corridor lobby, wall placement and pawn turns sync with players and spectators', async ({ page: host, browser }) => {
  test.setTimeout(45000);
  const phone = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  const guest = await phone.newPage(), spectator = await host.context().newPage();
  try {
    await host.goto('/');
    await expect(host.getByRole('button', { name: 'Slay the Spire - Coming Soon', exact: true })).toBeDisabled();
    const corridor = host.getByRole('button', { name: 'Corridor', exact: true });
    await expect.poll(() => corridor.locator('img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await corridor.click();
    await host.getByRole('button', { name: 'Host game' }).click();
    await expect(host.locator('body')).toHaveClass(/corridor-theme/);
    await expect(host.locator('.seat').first()).toHaveCSS('background-color', 'rgb(74, 48, 30)');
    const count = host.getByLabel('Walls per player');
    await expect(count).toHaveText('10');
    await expect(host.getByLabel('Turn duration', { exact: true })).toHaveText('No time limit');
    await host.getByRole('button', { name: 'Next turn duration' }).click();
    await expect(host.getByLabel('Turn duration', { exact: true })).toHaveText('15 seconds');
    await host.getByRole('button', { name: 'Previous turn duration' }).click();
    await expect(host.getByLabel('Turn duration', { exact: true })).toHaveText('No time limit');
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
    const seatColors = await host.locator('.seat .avatar').evaluateAll(avatars => avatars.map(avatar => getComputedStyle(avatar).backgroundColor));
    await spectator.goto('/?watch=' + code);
    await host.getByRole('button', { name: 'Ready', exact: true }).click();
    await guest.getByRole('button', { name: 'Ready', exact: true }).click();
    await host.evaluate(() => {
      window.pawnPlacementSounds = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.buffer) window.pawnPlacementSounds.push(state.opening?.phase);
        return start.apply(this, args);
      };
    });
    await host.getByRole('button', { name: 'Play game', exact: true }).click();
    for (const p of [host, guest, spectator]) {
      await expect(p.locator('.corridor-cell')).toHaveCount(81);
      await expect(p.locator('.corridor-pawn')).toHaveCount(2);
      await expect(p.getByLabel(/: 9 walls$/)).toHaveCount(2);
      await expect(p.locator('.corridor-wall-pieces i, .corridor-hand-wall i')).toHaveCount(18);
      await expect(p.locator('.corridor-pawn')).toHaveText(['', '']);
      const pawnColors = await p.locator('.corridor-pawn').evaluateAll(pawns => pawns.map(pawn => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--pawn)';
        pawn.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
      }));
      expect(pawnColors.sort()).toEqual([...seatColors].sort());
    }
    for (const p of [host, guest]) {
      await expect(p.locator('.corridor-seat')).toHaveCount(1);
      await expect(p.locator('.corridor-hand-wall')).toHaveCount(9);
      const rightGap = await p.locator('.card-action-rail').evaluate(rail => innerWidth - rail.getBoundingClientRect().right);
      expect(rightGap).toBeLessThanOrEqual(25);
    }
    await expect(spectator.locator('.corridor-seat[data-turn-active] .avatar')).toHaveCSS('box-shadow', /rgb\(121, 216, 152\)/);
    await expect.poll(() => host.evaluate(() => window.pawnPlacementSounds.filter(phase => phase === 'placing').length)).toBe(2);
    const hostTurn = await host.evaluate(() => state.game.actorId === state.selfId);
    const active = hostTurn ? host : guest, next = hostTurn ? guest : host;
    const wall = active.getByRole('button', { name: 'Wall 1', exact: true });
    const rotate = active.getByRole('button', { name: 'Rotate wall' });
    const place = active.getByRole('button', { name: 'Place', exact: true });
    await expect(rotate).toHaveCount(0);
    await expect(wall.locator('i')).toHaveCSS('box-shadow', /rgb\(121, 216, 152\)/);
    await wall.click();
    await expect(wall).toHaveAttribute('aria-pressed', 'true');
    await expect(active.locator('.corridor-wall-target')).toHaveCount(64);
    await expect(place).toBeDisabled();
    await rotate.click();
    await expect(active.getByRole('button', { name: 'Preview vertical wall at D4' })).toBeVisible();
    await wall.click();
    await expect(active.locator('.corridor-wall-target')).toHaveCount(0);
    await expect(active.getByRole('button', { name: /^Move to / }).first()).toBeVisible();
    await wall.click();
    await active.getByRole('button', { name: 'Preview horizontal wall at D4' }).click();
    await rotate.click();
    await expect(active.getByRole('button', { name: 'Preview vertical wall at D4' })).toHaveAttribute('aria-pressed', 'true');
    await active.getByRole('button', { name: 'Preview vertical wall at E5' }).click();
    await expect(active.getByRole('button', { name: 'Preview vertical wall at E5' })).toHaveAttribute('aria-pressed', 'true');
    const previewFinish = await active.locator('.corridor-wall-preview').evaluate(wall => getComputedStyle(wall).background);
    await expect(spectator.locator('.corridor-wall')).toHaveCount(0);
    const wallSound = active.waitForResponse(response => response.url().endsWith('/sounds/corridor-wall.mp3'));
    await spectator.evaluate(() => {
      window.wallFlights = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        if (this.matches('.corridor-wall')) window.wallFlights.push(frames);
        return animate.call(this, frames, options);
      };
    });
    await place.click();
    expect((await wallSound).ok()).toBe(true);
    await expect(spectator.locator('.corridor-wall.vertical')).toHaveCount(1);
    const [[departure, arrival]] = await spectator.evaluate(() => window.wallFlights);
    expect(departure.translate).not.toBe(arrival.translate);
    expect(departure.scale.split(' ').map(Number).every(scale => scale < 1)).toBe(true);
    await expect(spectator.locator('.corridor-wall.vertical')).toHaveCSS('background-image', /repeating-linear-gradient/);
    await expect(spectator.locator('.corridor-wall.vertical')).toHaveCSS('background', previewFinish);
    await expect(spectator.getByRole('img', { name: /: 8 walls$/ })).toBeVisible();
    await expect(active.locator('.corridor-hand-wall')).toHaveCount(8);
    await next.getByRole('button', { name: 'Wall 1', exact: true }).click();
    await expect(next.getByRole('button', { name: 'Preview horizontal wall at D4' })).toBeVisible();
    await expect(next.getByRole('button', { name: 'Preview horizontal wall at E5' })).toHaveCount(0);
    await next.getByRole('button', { name: 'Wall 1', exact: true }).click();
    const soundsBeforeMove = await host.evaluate(() => window.pawnPlacementSounds.length);
    await next.getByRole('button', { name: /^Move to / }).first().click();
    await expect.poll(() => host.evaluate(() => window.pawnPlacementSounds.length)).toBeGreaterThan(soundsBeforeMove);
    await expect(active.getByRole('button', { name: /^Move to / }).first()).toBeVisible();
    await expect(spectator.getByRole('button', { name: /^Move to / })).toHaveCount(0);
  } finally {
    await phone.close();
    await spectator.close();
  }
});
