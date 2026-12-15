// REQUALIFICATION UI probe (web build, fresh profiles, 1366x768). Run from the worktree root after `npm run build`.
// Usage: node rq-ui.mjs <csvDir> <shotDir>
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import { createServer } from 'vite';
const [csvDir, shotDir] = process.argv.slice(2);
const server = await createServer({ configFile: false, root: 'dist', server: { port: 4431 }, logLevel: 'silent' }); await server.listen();
const browser = await chromium.launch();
const errors = [];
async function fresh() { const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } }); const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept()); await page.goto('http://localhost:4431/'); await page.waitForTimeout(800); return { ctx, page }; }
const nav = (page, n) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: n }).click();
const libInfo = (page) => page.evaluate(() => { const r = localStorage.getItem('polylab.db.v1'); return { chars: r ? r.length : 0, lib: r ? JSON.parse(r).library.length : -1 }; });
for (const N of (process.env.NS||'10000,2000').split(',')) {
  const { ctx, page } = await fresh();
  await nav(page, 'Materials'); await page.waitForTimeout(400);
  const before = await libInfo(page);
  await page.locator('input[type=file][accept*=".csv"]').setInputFiles(`${csvDir}/rq-lib-${N}.csv`);
  await page.waitForTimeout(String(N).startsWith('10000') ? 8000 : 4000);
  const msg = (await page.locator('main').innerText()).split('\n').find((l) => /Import|import/.test(l) && /fail|Imported/.test(l)) || '';
  const after = await libInfo(page);
  const allTab = await page.getByText(/^All \(\d+\)$/).first().innerText().catch(() => '?');
  await page.screenshot({ path: `${shotDir}/rq-d3-import-${N}.png` });
  await page.reload(); await page.waitForTimeout(1500); await nav(page, 'Materials'); await page.waitForTimeout(800);
  const reload = await libInfo(page); const allTab2 = await page.getByText(/^All \(\d+\)$/).first().innerText().catch(() => '?');
  console.log(`RQ-D3|N=${N}|before=${JSON.stringify(before)}|msg=${JSON.stringify(msg.slice(0, 300))}|after=${JSON.stringify(after)}|ui=${allTab}|afterReload=${JSON.stringify(reload)}|uiReload=${allTab2}`);
  await ctx.close();
}
{ // U-1 / U-2 on the Epoxy example
  const { ctx, page } = await fresh();
  const ex = page.getByRole('button', { name: /Epoxy/ }).first();
  if (await ex.count()) { await ex.click(); await page.waitForTimeout(800); }
  const batch = await page.getByLabel(/Total batch mass/i).first().inputValue().catch((e) => 'n/a ' + e.message.split('\n')[0]);
  await page.getByRole('tab', { name: 'Analysis' }).or(page.getByRole('button', { name: 'Analysis' })).first().click().catch(() => {});
  await page.waitForTimeout(800);
  const txt = await page.locator('main').innerText();
  console.log('RQ-U2|total batch mass field=', JSON.stringify(batch));
  console.log('RQ-U1|has "Effective crosslink density":', /Effective crosslink density/i.test(txt), '| strand lines:', JSON.stringify(txt.split('\n').filter((l) => /strand|crosslink density|ν/i.test(l)).slice(0, 6)));
  await page.screenshot({ path: `${shotDir}/rq-u1-analysis.png` });
  await ctx.close();
}
console.log('RQ-UI errors', JSON.stringify(errors));
await browser.close(); await server.close();
