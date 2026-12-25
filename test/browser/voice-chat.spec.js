import { chromium, expect, test } from '@playwright/test';

test('room voice connects, survives game start, and stops on leaving', async ({ baseURL }) => {
  test.setTimeout(45000);
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  try {
    const pages = await Promise.all(['Host', 'Guest'].map(async name => {
      const context = await browser.newContext({ permissions: ['microphone'] });
      const page = await context.newPage();
      await page.addInitScript(name => {
        localStorage.setItem('mikebox-profile', JSON.stringify({ name, avatar: 'fox' }));
        const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        window.voiceCaptures = [];
        navigator.mediaDevices.getUserMedia = async constraints => {
          const stream = await capture(constraints);
          window.voiceCaptures.push(stream);
          return stream;
        };
      }, name);
      await page.goto(baseURL);
      return page;
    }));
    const [host, guest] = pages;
    await expect(host.getByRole('button', { name: 'Microphone', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(await host.evaluate(() => window.voiceCaptures.length)).toBe(0);
    await host.getByRole('button', { name: 'Durak', exact: true }).click();
    await host.getByRole('button', { name: 'Host game' }).click();
    const code = await host.locator('.room-code').innerText();
    await guest.goto(new URL('/?room=' + code, baseURL).href);
    await guest.getByRole('button', { name: 'Join', exact: true }).click();
    for (const page of pages) {
      await expect.poll(() => page.evaluate(() => document.querySelector('audio')?.currentTime || 0), { timeout: 12000 }).toBeGreaterThan(0);
      await expect(page.locator('.seat .voice-speaking')).toHaveCount(1);
      await page.getByRole('button', { name: 'Ready', exact: true }).click();
    }
    await host.getByRole('button', { name: 'Play game', exact: true }).click();
    await expect(host.locator('body')).toHaveClass(/in-game/);
    expect(await host.evaluate(() => window.voiceCaptures.length)).toBe(1);
    await host.getByRole('button', { name: 'Hide top bar' }).click();
    await expect(host.getByRole('button', { name: 'Microphone', exact: true })).toBeVisible();
    await host.getByRole('button', { name: 'Show top bar' }).click();
    await guest.getByRole('button', { name: 'Microphone', exact: true }).click();
    await expect.poll(() => guest.evaluate(() => window.voiceCaptures[0].getAudioTracks()[0].readyState)).toBe('ended');
    await expect(host.locator('.opponent .voice-speaking')).toHaveCount(0);
    await host.getByRole('button', { name: 'Sound', exact: true }).click();
    await expect.poll(() => host.evaluate(() => document.querySelector('audio')?.muted)).toBe(true);
    await guest.getByRole('button', { name: 'Leave game', exact: true }).click();
    await guest.getByRole('button', { name: 'Leave room', exact: true }).click();
    await expect(host.locator('audio')).toHaveCount(0);
    await expect(guest.locator('audio')).toHaveCount(0);
  } finally {
    await browser.close();
  }
});
