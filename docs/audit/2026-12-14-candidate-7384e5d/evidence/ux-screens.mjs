// UX evidence: screenshots of the candidate web build at 1366×768 with a fresh disposable profile.
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import { createServer } from 'vite';
const server = await createServer({ configFile: false, root: 'dist', server: { port: 4421 }, logLevel: 'silent' }); await server.listen();
const browser = await chromium.launch(); const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:4421/'); await page.waitForTimeout(800);
const shot = async (n) => { await page.screenshot({ path: `../ux-${n}.png` }); console.log('UX shot', n, (await page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 220)); };
await shot('01-workspace');
const ex = page.getByRole('button', { name: /example|template/i }).first();
if (await ex.count()) { await ex.click(); await page.waitForTimeout(600); await shot('02-after-example-button'); }
const tpl = page.getByRole('button', { name: /epoxy/i }).first();
if (await tpl.count()) { await tpl.click(); await page.waitForTimeout(800); await shot('03-epoxy'); }
for (const tab of ['Analysis', 'Weigh', 'Series']) { const t = page.getByRole('tab', { name: new RegExp(tab, 'i') }).first(); if (await t.count()) { await t.click(); await page.waitForTimeout(500); await shot('04-' + tab.toLowerCase()); } }
for (const nav of ['Materials', 'Theory', 'Settings']) { await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: nav }).click(); await page.waitForTimeout(500); await shot('05-' + nav.toLowerCase()); }
console.log('UX errors', JSON.stringify(errors));
await browser.close(); await server.close();
