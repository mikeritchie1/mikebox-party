import {test,expect} from '@playwright/test';
test.use({permissions:['camera'],launchOptions:{args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']}});
test('camera capture saves a photo and releases camera tracks',async({page})=>{
  await page.goto('/');await page.getByRole('button',{name:'Choose avatar',exact:true}).click();
  await page.getByRole('button',{name:'Use your own photo'}).click();
  await page.getByRole('button',{name:'Take photo',exact:true}).click();
  await expect(page.getByRole('button',{name:'Capture',exact:true})).toBeEnabled();
  await page.evaluate(()=>{window.testCameraTracks=avatarCamera.getTracks();});
  await page.getByRole('button',{name:'Capture',exact:true}).click();
  await expect(page.locator('.profile-avatar img')).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>testCameraTracks.every(t=>t.readyState==='ended'))).toBe(true);
});
test('native camera picker is available when embedded camera access is unavailable',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator,'mediaDevices',{value:undefined,configurable:true}));
  await page.goto('/');await page.getByRole('button',{name:'Choose avatar',exact:true}).click();
  await page.getByRole('button',{name:'Use your own photo'}).click();
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('button',{name:'Take photo',exact:true}).click()]);
  expect(await chooser.element().getAttribute('capture')).toBe('user');
  expect(await chooser.element().getAttribute('accept')).toBe('image/*');
});
