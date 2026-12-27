import { chromium, expect, test } from '@playwright/test';

test('room voice and opt-in avatar video connect, survive game start, and stop on leaving', async ({ baseURL }) => {
  test.setTimeout(45000);
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  try {
    const pages = await Promise.all(['Host', 'Guest'].map(async name => {
      const context = await browser.newContext({
        permissions: ['microphone', 'camera'],
        ...(name === 'Guest' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {}),
      });
      const page = await context.newPage();
      await page.addInitScript(name => {
        localStorage.setItem('mikebox-profile', JSON.stringify({ name, avatar: 'fox' }));
        const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        window.voiceCaptures = [];
        navigator.mediaDevices.getUserMedia = async constraints => {
          const stream = await capture(constraints);
          if (constraints.audio) window.voiceCaptures.push(stream);
          if (constraints.video) (window.cameraCaptures ||= []).push(stream);
          return stream;
        };
      }, name);
      await page.goto(baseURL);
      return page;
    }));
    const [host, guest] = pages;
    const camera = page => page.getByRole('button', { name: 'Camera', exact: true });
    const localVideo = page => page.locator('.profile-avatar video[data-local-camera]');
    const remoteVideo = (page, seat) => page.locator(`${seat} video.avatar-video:not([data-local-camera])`);
    const awaitFrames = async video => {
      await expect(video).toBeVisible({ timeout: 12000 });
      await expect.poll(() => video.evaluate(node => node.videoWidth && node.currentTime)).toBeGreaterThan(0);
    };
    await expect(host.getByRole('button', { name: 'Microphone', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(camera(host)).toBeDisabled();
    expect(await host.evaluate(() => window.voiceCaptures.length)).toBe(0);
    await host.getByRole('button', { name: 'Durak', exact: true }).click();
    await host.getByRole('button', { name: 'Host game' }).click();
    const code = await host.locator('.room-code').innerText();
    await guest.goto(new URL('/?room=' + code, baseURL).href);
    await guest.getByRole('button', { name: 'Join', exact: true }).click();
    for (const page of pages) {
      await expect.poll(() => page.evaluate(() => document.querySelector('audio')?.currentTime || 0), { timeout: 12000 }).toBeGreaterThan(0);
      await expect(page.locator('.seat .voice-speaking')).toHaveCount(1);
      await expect(camera(page)).toHaveAttribute('aria-pressed', 'false');
      expect(await page.evaluate(() => window.cameraCaptures?.length || 0)).toBe(0);
      await page.getByRole('button', { name: 'Ready', exact: true }).click();
    }
    await camera(guest).click();
    await expect(camera(guest)).toHaveAttribute('aria-pressed', 'true');
    await awaitFrames(localVideo(guest));
    await awaitFrames(remoteVideo(host, '.seat'));
    const panelToggle = host.getByRole('button', { name: 'Video panel', exact: true });
    await panelToggle.click();
    const panel = host.getByRole('complementary', { name: 'Video panel' });
    await expect(panel.locator('.floating-video-name')).toHaveText('Guest');
    await awaitFrames(panel.locator('video'));
    await expect(panel.locator('video')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
    await expect(panel.locator('video')).toHaveCSS('object-fit', 'contain');
    await panel.getByRole('button', { name: 'Move video panel' }).press('ArrowLeft');
    const original = await panel.boundingBox();
    await panel.getByRole('button', { name: 'Resize video panel' }).press('ArrowRight');
    const resized = await panel.boundingBox();
    expect(resized.width).toBeGreaterThan(original.width);
    expect(resized.width).toBe(resized.height);
    const sequence = await host.evaluate(() => {
      const guest = state.players.find(person => person.id !== state.selfId);
      const other = { id: 'panel-test-peer', name: 'Other', avatar: 'fox' };
      const previous = state.players;
      state.players = [...previous, other];
      const now = performance.now();
      videoPanelId = guest.id;
      videoPanelSince = videoQuietSince = now;
      videoSpeakingSince.clear();
      const sample = (time, ...speakers) => {
        updateVideoPanel([guest, other].map(person => ({ id: person.id, speaking: speakers.includes(person.id) })), now + time);
        return document.querySelector('.floating-video-name').textContent;
      };
      try {
        return [sample(100), sample(6100), sample(6200,guest.id), sample(6900,guest.id,other.id),
          sample(10400,guest.id,other.id), sample(14600,guest.id,other.id)];
      } finally {
        state.players = previous;
      }
    });
    expect(sequence).toEqual(['Guest','Other','Guest','Guest','Other','Guest']);
    await panelToggle.click();
    await expect(panel).toHaveCount(0);
    await host.locator('.seat', { hasText: 'Guest' }).locator('.avatar').click();
    const profile = host.getByRole('dialog', { name: 'Guest', exact: true });
    await expect(profile.getByRole('heading', { name: 'Guest' })).toBeVisible();
    await awaitFrames(profile.locator('.avatar-video'));
    expect((await profile.locator('.profile-preview').boundingBox()).width).toBeGreaterThan(200);
    await profile.getByRole('button', { name: 'Mute', exact: true }).click();
    await expect.poll(() => host.evaluate(() => document.querySelector('audio')?.muted)).toBe(true);
    await awaitFrames(profile.locator('.avatar-video'));
    await profile.getByRole('button', { name: 'Unmute', exact: true }).click();
    await expect.poll(() => host.evaluate(() => document.querySelector('audio')?.muted)).toBe(false);
    await profile.getByRole('button', { name: 'Close', exact: true }).last().click();
    await expect(remoteVideo(guest, '.seat')).toHaveCount(0);
    await camera(host).click();
    await awaitFrames(remoteVideo(guest, '.seat'));
    await camera(host).click();
    await expect(remoteVideo(guest, '.seat')).toHaveCount(0);
    await expect.poll(() => host.evaluate(() => window.cameraCaptures[0].getVideoTracks()[0].readyState)).toBe('ended');
    await host.getByRole('button', { name: 'Play game', exact: true }).click();
    await expect(host.locator('body')).toHaveClass(/in-game/);
    expect(await host.evaluate(() => window.voiceCaptures.length)).toBe(1);
    await awaitFrames(remoteVideo(host, '.opponent'));
    expect(await guest.evaluate(() => window.cameraCaptures.length)).toBe(1);
    await camera(host).click();
    await awaitFrames(remoteVideo(guest, '.opponent'));
    await host.getByRole('button', { name: 'Hide top bar' }).click();
    await expect(host.getByRole('button', { name: 'Microphone', exact: true })).toBeVisible();
    await expect(camera(host)).toBeVisible();
    await host.getByRole('button', { name: 'Show top bar' }).click();
    await guest.getByRole('button', { name: 'Microphone', exact: true }).click();
    await expect.poll(() => guest.evaluate(() => window.voiceCaptures[0].getAudioTracks()[0].readyState)).toBe('ended');
    await expect(host.locator('.opponent .voice-speaking')).toHaveCount(0);
    await awaitFrames(remoteVideo(host, '.opponent'));
    await host.getByRole('button', { name: 'Sound', exact: true }).click();
    await expect.poll(() => host.evaluate(() => document.querySelector('audio')?.muted)).toBe(true);
    await guest.getByRole('button', { name: 'Leave game', exact: true }).click();
    await guest.getByRole('button', { name: 'Leave room', exact: true }).click();
    await expect(host.locator('audio')).toHaveCount(0);
    await expect(guest.locator('audio')).toHaveCount(0);
    await expect(host.locator('.opponent .avatar-video')).toHaveCount(0);
    await expect(guest.locator('video.avatar-video')).toHaveCount(0);
    await expect.poll(() => guest.evaluate(() => window.cameraCaptures[0].getVideoTracks()[0].readyState)).toBe('ended');
    await expect(camera(guest)).toHaveAttribute('aria-pressed', 'false');
    await camera(host).click();
  } finally {
    await browser.close();
  }
});

test('camera permission denial and canceling a pending camera request leave the avatar in place', async ({ baseURL }) => {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  try {
    const context = await browser.newContext({ permissions: ['camera'] });
    const page = await context.newPage();
    await page.addInitScript(() => {
      localStorage.setItem('mikebox-mic', 'off');
      const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      let requested = false;
      navigator.mediaDevices.getUserMedia = constraints => {
        if (!constraints.video) return capture(constraints);
        if (!requested) {
          requested = true;
          return Promise.reject(new DOMException('', 'NotAllowedError'));
        }
        return new Promise(resolve => {
          window.completeCameraRequest = async () => {
            window.lateCamera = await capture(constraints);
            resolve(window.lateCamera);
          };
        });
      };
    });
    await page.goto(new URL('/?game=durak', baseURL).href);
    await page.getByRole('button', { name: 'Host game' }).click();
    const camera = page.getByRole('button', { name: 'Camera', exact: true });
    await camera.click();
    await expect(page.locator('#toast')).toContainText('Camera permission was declined');
    await expect(camera).toHaveAttribute('aria-pressed', 'false');
    await camera.click();
    await expect(camera).toHaveAttribute('aria-busy', 'true');
    await camera.click();
    await expect(camera).toHaveAttribute('aria-busy', 'false');
    await page.evaluate(() => window.completeCameraRequest());
    await expect.poll(() => page.evaluate(() => window.lateCamera.getVideoTracks()[0].readyState)).toBe('ended');
    await expect(camera).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('video.avatar-video')).toHaveCount(0);
  } finally {
    await browser.close();
  }
});
