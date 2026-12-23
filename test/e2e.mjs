// Browser end-to-end test: customer chat + avatar studio + embeddable widget.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';

const srv = await new Promise(r => { const s = createApp({ env: {}, dbFile: null }).listen(0, () => r(s)); });
const base = `http://localhost:${srv.address().port}`;
const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
const errors = []; page.on('pageerror', e => errors.push(e.message));
const step = async (name, fn) => { await fn(); console.log('✓', name); };

try {
  await step('chat page loads with avatar', async () => {
    await page.goto(base + '/legacy-agent.html');
    await page.waitForSelector('#avatar svg');
    await page.uncheck('#voiceOn');
    await page.selectOption('#provider', 'selfhosted');
  });
  await step('search products & stock', async () => {
    await page.fill('#q', 'Show me headphones'); await page.click('#send');
    await page.waitForFunction(() => [...document.querySelectorAll('.bot')].at(-1)?.textContent.includes('Headphones'));
  });
  await step('place order', async () => {
    await page.fill('#q', 'order 2 of p4'); await page.click('#send');
    await page.waitForFunction(() => /ORD-\d+/.test([...document.querySelectorAll('.bot')].at(-1).textContent));
  });
  await step('multilingual (Spanish chip)', async () => {
    await page.click('#chips >> text=¿Tienen zapatos?');
    await page.waitForFunction(() => [...document.querySelectorAll('.bot')].at(-1).textContent.includes('encontré'));
  });
  await page.screenshot({ path: 'docs/screenshot-chat.png' });
  await step('avatar studio creates avatar', async () => {
    await page.goto(base + '/admin.html');
    await page.waitForSelector('#avatar svg');
    await page.fill('#name', 'Priya'); await page.fill('#shirt', '#e84393');
    await page.selectOption('#language', 'hi'); await page.click('#save');
    await page.waitForSelector('#saveMsg >> text=Saved');
    assert.match(await page.inputValue('#embed'), /widget\.js/);
    await page.screenshot({ path: 'docs/screenshot-studio.png' });
  });
  await step('new avatar usable in chat, Hindi replies', async () => {
    await page.click('#saveMsg a');
    await page.waitForSelector('#avatar svg');
    assert.equal(await page.inputValue('#lang'), 'hi');
    await page.uncheck('#voiceOn');
    await page.fill('#q', 'bag'); await page.click('#send');
    await page.waitForFunction(() => [...document.querySelectorAll('.bot')].at(-1).textContent.includes('मुझे ये मिला'));
  });
  await step('call widget: bubble -> panel -> joining -> live call -> typed Q -> hang up', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 }, permissions: ['microphone'] });
    const w = await ctx.newPage(); w.on('pageerror', e => errors.push(e.message));
    await w.setContent(`<html><body style="background:#eee"><h1>My shop</h1><script src="${base}/widget.js" data-avatar="default"></script></body></html>`);
    await w.waitForSelector('.bub');
    await w.click('.bub');
    await w.waitForSelector('.talk');
    await w.screenshot({ path: 'docs/widget-1-panel.png' });
    await w.click('.talk');
    await w.waitForSelector('.join h3');
    await w.screenshot({ path: 'docs/widget-2-joining.png' });
    await w.waitForSelector('.call', { state: 'visible', timeout: 10000 });
    await w.locator('.cap', { hasText: 'Hi!' }).waitFor();
    await w.click('.more'); await w.fill('.typed', '¿Tienen zapatos?'); await w.press('.typed', 'Enter');
    await w.locator('.cap', { hasText: 'encontré' }).waitFor();
    await w.click('.mute'); await w.click('.mute');
    await w.screenshot({ path: 'docs/widget-3-call.png' });
    await w.click('.end');
    await w.waitForSelector('.talk', { state: 'visible' });
    await ctx.close();
  });
  await step('landing page: industry tabs, FAQ and modern interactive agent', async () => {
    await page.goto(base + '/');
    await page.waitForSelector('h1');
    await page.click('#tabs >> text=Electronics');
    await page.locator('#indChat', { hasText: 'Bluetooth' }).waitFor();
    await page.locator('#faq summary').first().click();
    assert.equal(await page.locator('#faq details').first().getAttribute('open'), '');
    await page.screenshot({ path: 'docs/landing.png', fullPage: true });
    await page.click('#tryBtn');
    await page.waitForURL('**/agent.html?agent=demo');
    await page.locator('#log .message').first().waitFor();
    await page.click('[data-prompt="Show me headphones"]');
    await page.locator('#log .message:not(.user)', { hasText: 'Headphones' }).waitFor();
    assert.equal(await page.locator('#startVideo').isDisabled(), true);
  });
  assert.deepEqual(errors, []);
  console.log('\nE2E PASSED');
} catch (e) { console.error('E2E FAILED:', e.message, errors); process.exitCode = 1; }
finally { await browser.close(); srv.close(); }
