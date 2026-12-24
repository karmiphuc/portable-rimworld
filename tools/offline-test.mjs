// Installs the player from a local address in Chrome, imports the private pack, goes offline and starts the game.
// node tools/publish.mjs --local   (in another window), then: node tools/offline-test.mjs
import { playwright } from './local.mjs'; import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
os.setPriority(os.constants.priority.PRIORITY_LOW);
const { chromium } = playwright();
const root = path.resolve(import.meta.dirname, '..'), profile = fs.mkdtempSync(path.join(os.tmpdir(), 'open-rimworld-')), url = process.argv[2] ?? 'http://127.0.0.1:8792/', logs = [], bad = [];
const c = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true, viewport: { width: 1180, height: 820 }, hasTouch: true });
const open = async () => { const p = await c.newPage(); p.on('console', m => logs.push(m.text().slice(0, 200))); p.on('pageerror', e => logs.push('PAGEERROR ' + e.message)); await p.goto(url); return p; };
const state = p => p.evaluate(async () => ({ caches: await Promise.all((await caches.keys()).map(async k => [k, (await (await caches.open(k)).keys()).length])), about: document.getElementById('about')?.textContent, error: document.getElementById('error').hidden ? '' : document.getElementById('error').textContent }));
try {
  let p = await open(); const end = Date.now() + 90000;
  while (Date.now() < end && !await p.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated')) await p.waitForTimeout(500);
  console.log('installed', JSON.stringify(await state(p)));
  await p.locator('input[type=file]').first().setInputFiles(path.resolve(process.env.PACK || path.join(root, 'dist-private/game.ownpack')));
  for (let i = 0; i < 120 && !/mods/.test((await state(p)).about || ''); i++) await p.waitForTimeout(1000);
  console.log('imported', JSON.stringify(await state(p)));
  await p.close(); await c.setOffline(true); c.on('requestfailed', r => bad.push(r.url())); p = await open(); await p.waitForTimeout(3000); console.log('opened offline', JSON.stringify(await state(p)));
  await p.getByRole('button', { name: 'Play', exact: true }).click(); await p.waitForTimeout(3000); let ready = false;
  for (let i = 0; i < 300 && !ready; i++) { await p.waitForTimeout(1000); ready = await p.evaluate(() => document.getElementById('loading').hidden); }
  const help = p.locator('#helpOk'); console.log('touch help shown', await help.isVisible()); if (await help.isVisible()) { const b = await help.boundingBox(); await p.touchscreen.tap(b.x + 40, b.y + 20); } console.log('closed by a tap', !await help.isVisible());
  await p.waitForTimeout(8000); await p.screenshot({ path: path.join(root, 'work/offline.png') });
  console.log('started offline', ready, 'failed requests', bad.slice(0, 5), 'page errors', logs.filter(l => /PAGEERROR/.test(l)).slice(0, 5), JSON.stringify(await state(p)));
} catch (e) { console.log('FAILED', e.message.slice(0, 600), logs.slice(-5)); } await c.close(); fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); // it holds a copy of the private pack
