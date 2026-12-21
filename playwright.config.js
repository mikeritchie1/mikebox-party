import { defineConfig } from '@playwright/test';
const testPort=process.env.MIKEBOX_TEST_PORT || '3100';
const testUrl=`http://127.0.0.1:${testPort}`;
export default defineConfig({
  testDir: './test/browser',
  timeout: 30000,
  workers: 1,
  use: { baseURL: testUrl, channel: process.platform === 'win32' ? 'chrome' : undefined, headless: true, screenshot: 'only-on-failure' },
  webServer: { command: 'npm start', url: testUrl, env:{PORT:testPort}, reuseExistingServer: false },
});
