import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';

test('host list shows five timed references and reveals one answer at a time on request', async ({page}) => {
  await page.goto('/rewind/');
  await page.locator('#host-list').click();
  const songs = page.locator('#song-list article');
  await expect(songs).toHaveCount(5);
  const records = JSON.parse(readFileSync('public/rewind/records.json','utf8'));
  const times = ['0:45 – 1:05','0:15 – 0:35','0:08 – 0:28','0:10 – 0:30','0:10 – 0:30'];
  for (const [i, record] of records.entries()) {
    const row = songs.nth(i);
    await expect(row.locator('a')).toHaveAttribute('href',
      'https://www.youtube.com/watch?v=' + record.youtubeId + '&t=' + record.startTime + 's');
    await expect(row.locator('time')).toHaveText(times[i]);
    await expect(row.locator('details')).toHaveJSProperty('open', false);
    await row.locator('summary').click();
    await expect(row.locator('details')).toContainText([record.title,record.artist,record.year].join(' · '));
  }
  await page.locator('#songs button').click();
  await page.locator('#host-list').click();
  await expect(page.locator('#songs details[open]')).toHaveCount(0);
});

test('host phone opens visible timed YouTube records and remembers them', async ({page}) => {
  await page.setViewportSize({width:375,height:812});
  await page.route('https://www.youtube.com/**', route => route.fulfill({contentType:'text/html',body:'Test player'}));
  await page.goto('/rewind/');
  await page.getByText('Set up YouTube').click();
  await page.getByLabel('Record 1 YouTube URL').fill('https://youtu.be/abcdefghijk?t=1m5s');
  await page.getByLabel('Record 1 End').fill('0:45');
  await page.getByText('Use YouTube').click();
  await expect(page.locator('#problem')).toContainText('Check record 1');
  await page.getByLabel('Record 1 End').fill('1:20');
  await page.getByLabel('Record 5 YouTube URL').fill('https://www.youtube.com/watch?v=01234567890');
  await page.getByLabel('Record 5 Start').fill('32');
  await page.getByText('Use YouTube').click();
  await page.reload();
  await expect(page.locator('output')).toContainText('2 of 5 linked');
  for (const [n,query] of [[1,'abcdefghijk?start=65&end=80'],[5,'01234567890?start=32&end=44']]) {
    await page.getByLabel('Play mystery record '+n).click();
    const frame = page.locator('iframe');
    await expect(frame).toBeVisible();
    await expect(frame).toHaveAttribute('src','https://www.youtube.com/embed/'+query+'&autoplay=1&playsinline=1');
    await expect(page.frameLocator('iframe').getByText('Test player')).toBeVisible();
    await page.getByText('Close video').click();
    await expect(frame).toHaveCount(0);
  }
  await page.getByLabel('Play mystery record 3').click();
  await expect(page.getByLabel('Record 3 YouTube URL')).toBeFocused();
  await page.getByText('Cancel').click();
  await page.getByText('Use local music').click();
  await expect(page.locator('header label')).toBeVisible();
});

test('Rewind remembers five local files only when saved and can clear them', async ({page}) => {
  await page.goto('/rewind/');
  const files = Array.from({length:5}, (_, i) => ({
    name: 'Private title ' + i + '.mp3',
    mimeType: 'audio/mpeg',
    buffer: readFileSync('public/rewind/' + (1 + i % 3) + '.mp3')
  }));
  const picker = page.locator('input[type=file]');
  await expect(picker).toBeEnabled();
  await picker.setInputFiles(files);
  await page.reload();
  await expect(picker).toBeEnabled();
  await expect(page.locator('strong')).toHaveText('3 demo instrumentals');
  await picker.setInputFiles(files);
  await page.getByText('Save on this device').click();
  await expect(page.getByText('Saved in this browser')).toBeVisible();
  await page.reload();
  await expect(page.locator('strong')).toHaveText('5 local files');
  for (const button of await page.locator('section button').all()) {
    await button.click();
    await expect(page.locator('output')).toContainText('Playing record');
    await expect(page.locator('body')).not.toContainText('Private title');
  }
  await page.getByText('Remove saved files').click();
  await expect(page.locator('strong')).toHaveText('3 demo instrumentals');
  await page.reload();
  await expect(picker).toBeEnabled();
  await expect(page.locator('strong')).toHaveText('3 demo instrumentals');
});

test('Rewind draws hidden clips and replaces the playing record', async ({page}) => {
  await page.addInitScript(() => {
    window.clips = [];
    window.Audio = class extends Audio {
      constructor() {
        super();
        window.clips.push(this);
      }
    };
  });
  await page.goto('/');
  await page.getByRole('link',{name:'Rewind'}).click();
  const buttons = page.locator('section button');
  await expect(buttons).toHaveCount(5);
  for (let i=0; i<5; i++) {
    await buttons.nth(i).click();
    await expect(page.locator('output')).toHaveText('Playing record 0'+(i+1));
    expect(await page.evaluate(() => clips.filter(audio => !audio.paused).length)).toBe(1);
    expect(await page.evaluate(() => clips.at(-1).currentTime)).toBeGreaterThan(0);
  }
  await page.locator('input[type=file]').setInputFiles(process.env.REWIND_FIXTURE || 'public/rewind/1.mp3');
  await expect(page.locator('output')).toHaveText('Ready to play');
  await buttons.first().click();
  await expect(page.locator('output')).toHaveText('Playing record 01');
  await expect(page.locator('video,audio')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(/Secret Title|rewind-test|mp3/);
  await page.evaluate(() => clips.at(-1).playbackRate = 8);
  await expect(page.locator('output')).toHaveText('Pick another record');
  await page.getByRole('link',{name:'Games'}).click();
  await expect(page.locator('.game-library')).toBeVisible();
});
