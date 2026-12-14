import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import { createServer } from 'vite';
const server = await createServer({ configFile: false, root: 'dist', server: { port: 4419 }, logLevel: 'silent' });
await server.listen();
const browser = await chromium.launch();
for (const N of [100, 500, 2000, 10000]) {
  let page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://localhost:4419/');
  await page.waitForTimeout(800);
  const info = await page.evaluate((N) => {
    const raw = localStorage.getItem('polylab.db.v1');
    if (!raw) return { error: 'no db key', keys: Object.keys(localStorage) };
    const db = JSON.parse(raw);
    const tmpl = db.library.find((c) => c.id === 'builtin_dgeba');
    for (let i = 0; i < N; i++) {
      const grade = Math.floor(i / 4);
      db.library.push({ ...structuredClone(tmpl), id: 'scale_' + i, name: 'Epoxy grade ' + grade, abbreviation: 'EPX-' + grade, supplier: 'Supplier ' + (grade % 7), lot: 'L' + (i % 4), cas: undefined, groups: [{ group: 'epoxide', count: 2, ew: 180 + (i % 40) }], revision: 1 });
    }
    
    return { size: JSON.stringify(db).length, lib: db.library.length };
  }, N);
  const dbJson = await page.evaluate((N) => { const db = JSON.parse(localStorage.getItem('polylab.db.v1')); db.library = db.library.filter(c=>!c.id.startsWith('scale_')); const tmpl = db.library.find((c) => c.id === 'builtin_dgeba');
    for (let i = 0; i < N; i++) { const grade = Math.floor(i / 4); db.library.push({ ...structuredClone(tmpl), id: 'scale_' + i, name: 'Epoxy grade ' + grade, abbreviation: 'EPX-' + grade, supplier: 'Supplier ' + (grade % 7), lot: 'L' + (i % 4), cas: undefined, groups: [{ group: 'epoxide', count: 2, ew: 180 + (i % 40) }], revision: 1 }); }
    return JSON.stringify(db); }, N);
  await page.close();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await ctx.addInitScript((j) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); try { localStorage.setItem('polylab.db.v1', j); } catch (e) { window.__quota = String(e); } } }, dbJson);
  page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://localhost:4419/');
  await page.waitForTimeout(500);
  info.quota = await page.evaluate(() => window.__quota);
  const t0 = Date.now();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Materials' }).click();
  await page.getByText('EPX-1', { exact: false }).first().waitFor({ timeout: 60000 }).catch((e) => errors.push('list: ' + e.message.split('\n')[0]));
  const tOpen = Date.now() - t0;
  const search = page.getByRole('searchbox').first().or(page.getByPlaceholder(/search/i).first());
  const t1 = Date.now();
  await search.first().fill('EPX-' + Math.floor(N/8)).catch((e) => errors.push('search: ' + e.message.split('\n')[0]));
  await page.waitForTimeout(50);
  await page.getByText('EPX-' + Math.floor(N/8)).first().waitFor({ timeout: 60000 }).catch(() => {});
  const tSearch = Date.now() - t1;
  const rows = await page.locator('main li, main [role=option], main button').count();
  const stored = await page.evaluate(() => { const r = localStorage.getItem('polylab.db.v1'); return r ? JSON.parse(r).library.length : -1; });
  await page.screenshot({ path: `../scale-${N}.png` });
  console.log(`SCALE N=${N} dbChars=${info.size ?? '-'} ${info.error ?? ''} ${info.quota ?? ''} storedLib=${stored} openMs=${tOpen} searchMs=${tSearch} clickableInMain=${rows} errors=${JSON.stringify(errors).slice(0, 300)}`);
  await page.close();
}
await browser.close(); await server.close();
