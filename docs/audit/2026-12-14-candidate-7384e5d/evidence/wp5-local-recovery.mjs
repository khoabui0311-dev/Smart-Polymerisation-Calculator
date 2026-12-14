// WP5: local-storage recovery paths in the real web build (disposable browser profile).
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import { createServer } from 'vite';
const server = await createServer({ configFile: false, root: 'dist', server: { port: 4420 }, logLevel: 'silent' }); await server.listen();
const browser = await chromium.launch();
async function scenario(name, seed) {
  const ctx = await browser.newContext(); const errors = [];
  await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); } }, seed);
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
  await page.goto('http://localhost:4420/'); await page.waitForTimeout(1500);
  const state = await page.evaluate(() => { const m = localStorage.getItem('polylab.db.v1'); let v; try { const d = JSON.parse(m); v = { schema: d.schemaVersion, formulations: d.formulations.length, name: d.settings?.displayName }; } catch { v = m?.slice(0, 30); } return { main: v, corrupt: (localStorage.getItem('polylab.db.v1.corrupt') ?? '').slice(0, 60) }; });
  const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 160);
  console.log(`LOCAL|${name}|errors=${JSON.stringify(errors)}|stored=${JSON.stringify(state)}|visible="${body}"`);
  await page.screenshot({ path: `../wp5-${name}.png` }); await ctx.close();
}
const base = { schemaVersion: 1, app: 'PolyLab AI', library: [], customGroups: [], settings: { displayName: 'Audit user' }, formulations: [] };
await scenario('future-schema', { 'polylab.db.v1': JSON.stringify({ ...base, schemaVersion: 2, formulations: [{ id: 'keep-me' }] }) });
await scenario('corrupt-large', { 'polylab.db.v1': '{broken' + 'x'.repeat(2_700_000) });
await browser.close(); await server.close();
