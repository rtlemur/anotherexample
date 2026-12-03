const { defineConfig } = require('@playwright/test');

const origin = 'http://127.0.0.1:4173';

module.exports = defineConfig({
  testDir: './browser-tests',
  outputDir: './browser-tests/results',
  use: {
    baseURL: origin,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: 'npm start',
    env: { PORT: '4173' },
    url: origin + '/api/health',
  },
});
