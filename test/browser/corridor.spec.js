import { expect, test } from '@playwright/test';

import { createPartyServer } from '../../server.js';

test('Quoridor lobby, wall placement and pawn turns sync with players and spectators', async ({ page: host, browser }) => {
  test.setTimeout(45000);
  const phone = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  const guest = await phone.newPage(), spectator = await host.context().newPage();
  try {
    await host.goto('/');
    await expect(host.getByRole('button', { name: 'Slay the Spire - Coming Soon', exact: true })).toBeDisabled();
    const corridor = host.getByRole('button', { name: 'Quoridor', exact: true });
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
    await guest.locator('#join-name').fill('Quoridor Guest');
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
    const cancel = active.getByRole('button', { name: 'Cancel wall placement' });
    await expect(active.locator('.corridor-status')).toHaveText(/Choose a highlighted square to move, or tap a wall to place it/);
    const status = await active.locator('.corridor-status').evaluate(element => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getClientRects().length;
    });
    expect(status).toBe(1);
    const isCropped = await active.locator('.corridor-hand-wall i').first().evaluate(wall =>
      wall.getBoundingClientRect().bottom > wall.closest('.corridor-hand').getBoundingClientRect().bottom);
    expect(isCropped).toBe(true);
    await expect(rotate).toHaveCount(0);
    await expect(wall.locator('i')).toHaveCSS('box-shadow', /rgb\(121, 216, 152\)/);
    await wall.click();
    await expect(wall).toHaveAttribute('aria-pressed', 'true');
    await expect(active.locator('.corridor-wall-target')).toHaveCount(64);
    await expect(place).toBeDisabled();
    const [boardBox, rotateBox, placeBox, handBox] = await Promise.all([
      active.locator('.corridor-board').boundingBox(), rotate.boundingBox(), place.boundingBox(),
      active.locator('.corridor-own-walls').boundingBox()
    ]);
    expect(rotateBox.x + rotateBox.width).toBeLessThan(boardBox.x);
    expect(placeBox.x).toBeGreaterThan(boardBox.x + boardBox.width);
    expect(placeBox.y + placeBox.height).toBeLessThanOrEqual(handBox.y);
    expect(rotateBox.y).toBeGreaterThan(boardBox.y + boardBox.height / 2);
    expect(rotateBox.width).toBe(rotateBox.height);
    expect(placeBox.width).toBe(placeBox.height);
    const font = button => button.evaluate(element => [getComputedStyle(element).fontSize, getComputedStyle(element).fontWeight]);
    expect(await font(cancel)).toEqual(await font(rotate));
    await expect(active.locator('.card-action-rail').getByRole('button', { name: 'Cancel wall placement' })).toBeVisible();
    await rotate.click();
    await expect(active.getByRole('button', { name: 'Preview vertical wall at D4' })).toBeVisible();
    await cancel.click();
    await expect(active.locator('.corridor-wall-target')).toHaveCount(0);
    await expect(active.getByRole('button', { name: /^Move to / }).first()).toBeVisible();
    await active.evaluate(() => {
      window.handMotions = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        if (this.matches('.corridor-hand-wall, .corridor-return-flight i')) window.handMotions.push(this.className);
        return animate.call(this, frames, options);
      };
    });
    await wall.click();
    await active.getByRole('button', { name: 'Preview horizontal wall at D4' }).click();
    await expect(wall).toHaveCount(0);
    await expect(active.locator('.corridor-hand-wall')).toHaveCount(8);
    expect(await active.evaluate(() => window.handMotions)).toContain('corridor-hand-wall');
    await active.evaluate(() => { window.handMotions = []; });
    await cancel.click();
    await expect(wall).toBeVisible();
    await expect(active.locator('.corridor-hand-wall')).toHaveCount(9);
    expect(await active.evaluate(() => window.handMotions)).toEqual(expect.arrayContaining(['corridor-hand-wall','corridor-wood']));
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

test('four players share the corners and the phone board fills the space above its status', async ({ browser }) => {
  const party = createPartyServer({ timerScale: .1, botDelay: 60000 });
  await new Promise(resolve => party.http.listen(0, '127.0.0.1', resolve));
  const phone = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  try {
    const page = await phone.newPage();
    await page.goto(`http://127.0.0.1:${party.http.address().port}/?game=corridor`);
    await page.getByRole('button', { name: 'Host game' }).click();
    for (let i = 0; i < 3; i++) await page.locator('[data-action=bot]').first().click();
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Decrease walls' }).click();
    await page.getByRole('button', { name: 'Ready', exact: true }).click();
    await page.getByRole('button', { name: 'Play game', exact: true }).click();
    const code = await page.evaluate(() => state.code);
    party.rooms.get(code).game.actor = 0;
    await expect(page.locator('.corridor-status')).toHaveText('Your turn · Choose a highlighted square to move');

    const checkLayout = () => page.locator('.corridor-game').evaluate(game => {
      const sideways = sidewaysStage();
      const rect = element => {
        const box = element.getBoundingClientRect();
        return sideways ? { left: box.top, right: box.bottom, top: innerWidth - box.right, bottom: innerWidth - box.left } : box;
      };
      const board = rect(game.querySelector('.corridor-board'));
      const hand = rect(game.querySelector('.corridor-own-walls'));
      const status = rect(game.querySelector('.corridor-status'));
      const north = rect(game.querySelector('.corridor-north'));
      const west = rect(game.querySelector('.corridor-west'));
      const east = rect(game.querySelector('.corridor-east'));
      const section = rect(game);
      return {
        boardHeight: board.bottom - board.top, topGap: board.top - section.top, bottomGap: section.bottom - board.bottom,
        northAboveWest: north.right <= board.left && north.bottom <= west.top,
        westOnLeft: west.right <= board.left,
        eastOnRight: east.left >= board.right,
        handOnRight: hand.left > board.right, handAtBottom: section.bottom - hand.bottom < 18,
        statusBelow: status.top >= board.bottom,
        statusCenterOffset: (status.top + status.bottom - board.bottom - section.bottom) / 2
      };
    });
    const cdp = await phone.newCDPSession(page);
    for (const viewport of [{ width: 844, height: 390 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      const layout = await checkLayout();
      expect(layout).toMatchObject({ northAboveWest: true, westOnLeft: true, eastOnRight: true, handOnRight: true, handAtBottom: true, statusBelow: true });
      expect(layout.statusCenterOffset).toBeCloseTo(0, 0);
      expect(layout.boardHeight).toBeGreaterThan(290);
      expect(layout.topGap).toBeLessThan(18);
      expect(layout.bottomGap).toBeLessThan(40);
      const rail = page.locator('.card-action-rail');
      const screenPosition = () => rail.evaluate(element => {
        const r = element.getBoundingClientRect(), v = visualViewport;
        return sidewaysStage()
          ? { gap: (v.offsetTop + v.height - r.bottom) * v.scale, width: r.height * v.scale }
          : { gap: (v.offsetLeft + v.width - r.right) * v.scale, width: r.width * v.scale };
      });
      const original = await screenPosition();
      await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
      await expect(rail).toHaveAttribute('popover', 'manual');
      await expect.poll(async () => (await screenPosition()).gap).toBeCloseTo(original.gap, 0);
      expect((await screenPosition()).width).toBeCloseTo(original.width, 0);
      // Headless touch gestures do not pan this emulated viewport. Drive its scroll event
      // with a changed visual origin while retaining Chromium's actual page scale.
      const pannedGap = await rail.evaluate(element => {
        Object.defineProperties(visualViewport, {
          offsetLeft: { value: visualViewport.offsetLeft + 45, configurable: true },
          offsetTop: { value: visualViewport.offsetTop + 30, configurable: true }
        });
        visualViewport.dispatchEvent(new Event('scroll'));
        const r = element.getBoundingClientRect(), v = visualViewport;
        return (sidewaysStage() ? v.offsetTop + v.height - r.bottom : v.offsetLeft + v.width - r.right) * v.scale;
      });
      expect(pannedGap).toBeCloseTo(original.gap, 0);
      await page.evaluate(() => {
        delete visualViewport.offsetLeft;
        delete visualViewport.offsetTop;
        visualViewport.dispatchEvent(new Event('scroll'));
      });
      await expect.poll(async () => (await screenPosition()).gap).toBeCloseTo(original.gap, 0);
      await expect(rail.getByRole('button', { name: 'Reactions', exact: true })).toBeVisible();
      await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
      await expect(rail).not.toHaveAttribute('popover', 'manual');
    }
    const colors = await page.locator('.corridor-cell').evaluateAll(cells => {
      const goal = cell => cell.style.getPropertyValue('--goal');
      return {
        corners: [0, 8, 80, 72].map(i => goal(cells[i])),
        sides: [36, 4, 44, 76].map(i => goal(cells[i])),
        counts: Object.values(cells.map(goal).filter(Boolean).reduce((counts, color) => {
          counts[color] = (counts[color] || 0) + 1;
          return counts;
        }, {}))
      };
    });
    expect(colors.corners).toEqual(colors.sides);
    expect(new Set(colors.corners).size).toBe(4);
    expect(colors.counts).toEqual([8, 8, 8, 8]);
  } finally {
    await phone.close();
    await party.close();
  }
});
