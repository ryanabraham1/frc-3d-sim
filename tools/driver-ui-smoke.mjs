/** Run against the dev server with the Playwright setup in browser-smoke.mjs. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(process.env.URL ?? 'http://localhost:5173/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.home');
  for (const width of [390, 1024, 1366, 1920]) {
    await page.setViewportSize({ width, height: 768 });
    for (const selector of ['.topbar', '.main']) {
      assert.ok(await page.locator(selector).evaluate(el => el.scrollWidth <= el.clientWidth),
        `${selector} overflows at ${width}px`);
    }
  }

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.selectOption('[data-k=season]', '2025-reefscape');
  await page.click('.home-start [data-page=solo]');
  await page.click('[data-ai="0"]');
  await page.click('[data-alliance=red]');
  await page.click('[data-camera=chase]');
  await page.keyboard.press('Escape');
  assert.match(await page.innerText('.home-summary'), /Red 2 · Solo practice · Chase/);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.hud', { timeout: 60000 });
  await page.waitForSelector('.loading', { state: 'hidden', timeout: 90000 });
  await page.waitForFunction(() => document.querySelector('.hud-info')?.textContent.includes('CORAL'));
  assert.match(await page.innerText('.hud-info'), /RED 2[\s\S]*Chase/);

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Controls', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForSelector('.hud-help', { state: 'visible' });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.hud-help', { state: 'hidden' });
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.waitForSelector('.hud-modal', { state: 'hidden' });
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { get: () => true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForSelector('.hud-modal', { state: 'visible' });
  assert.deepEqual(errors, []);
  console.log('Driver UI smoke passed');
} finally {
  await browser.close();
}
