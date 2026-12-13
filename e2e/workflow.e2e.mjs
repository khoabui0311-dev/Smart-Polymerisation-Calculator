/**
 * End-to-end smoke test of the researcher workflow in a real browser (Playwright + Chromium).
 * Usage: npm run build && npm run e2e   (serves dist/ with `vite preview`)
 * Screenshots are written to e2e/screenshots/.
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

// Playwright may be a project dependency or a globally installed package.
const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));

const PORT = 4179;
const APP_URL = `http://localhost:${PORT}/`;
const SHOTS = new URL('./screenshots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('preview server did not start')), 20000);
  server.stdout.on('data', (d) => {
    if (String(d).includes(String(PORT))) {
      clearTimeout(t);
      resolve();
    }
  });
});

const errors = [];
const steps = [];
const step = async (name, fn) => {
  await fn();
  steps.push(name);
  console.log(`  ✓ ${name}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
page.on('dialog', (d) => d.accept());

const status = () => page.getByRole('status').first().innerText();
const sidebar = (name) => page.locator('nav').getByRole('button', { name, exact: false }).first().click();

try {
  await page.goto(APP_URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  await step('home renders', async () => {
    await page.getByText('Start from an example').waitFor();
    await page.screenshot({ path: SHOTS + '01-home.png' });
  });

  const templates = ['Thiol–acrylate inverse design', 'Vinylogous urethane vitrimer', 'Epoxy–amine, off-stoichiometric', 'RAFT polymerization of MMA', 'Rubber compound (phr)', 'IPN: thiol–acrylate + VU networks'];
  for (const [i, t] of templates.entries()) {
    await step(`template "${t}" solves in the UI`, async () => {
      await sidebar('Home');
      await page.getByRole('button', { name: t }).click();
      await page.getByRole('status').first().waitFor();
      const s = await status();
      assert.match(s, /Solved/, `template ${t}: ${s}`);
      await page.screenshot({ path: SHOTS + `02-template-${i + 1}.png`, fullPage: true });
    });
  }

  // Vitrimer template: check the bottom tabs all render
  await step('bottom tabs render (details, ledger, models, gel chart, lab records, history)', async () => {
    await sidebar('Home');
    await page.getByRole('button', { name: 'Thiol–acrylate inverse design' }).click();
    for (const tab of ['Functional groups', 'Models & assumptions', 'Gel-point chart', 'Lab records', 'History', 'Calculation details']) {
      await page.getByRole('tab', { name: new RegExp(tab.replace(/[()]/g, '.')) }).click();
    }
    await page.getByRole('tab', { name: /Gel-point chart/ }).click();
    await page.screenshot({ path: SHOTS + '03-gel-chart.png', fullPage: true });
  });

  await step('lab record: enter actual masses and see deviations', async () => {
    await page.getByRole('tab', { name: /Lab records/ }).click();
    await page.getByRole('button', { name: 'New lab record' }).click();
    const inputs = page.getByLabel(/^Actual mass /);
    const n = await inputs.count();
    assert.ok(n > 0);
    for (let k = 0; k < n; k++) {
      await inputs.nth(k).fill('1');
      await inputs.nth(k).press('Enter');
    }
    await page.getByText('Results recalculated from the actual amounts').waitFor();
    await page.screenshot({ path: SHOTS + '04-lab-record.png', fullPage: true });
  });

  await step('save version creates history entry', async () => {
    await page.getByRole('button', { name: 'Save version' }).click();
    await page.getByPlaceholder(/increased crosslinker/).fill('e2e version');
    await page.getByRole('dialog').getByRole('button', { name: 'Save version' }).click();
    await page.getByRole('tab', { name: /History \(1\)/ }).click();
    await page.getByText('e2e version').waitFor();
  });

  // Build a formulation from scratch: DGEBA + IPDA, 10 g, N–H:epoxide = 1
  await step('new formulation from scratch: add components, batch and ratio → solved', async () => {
    await page.getByRole('button', { name: 'New formulation' }).first().click();
    await page.getByLabel('Reaction model').selectOption('epoxy_amine');
    for (const q of ['DGEBA', 'IPDA']) {
      await page.getByRole('button', { name: 'Add component' }).click();
      await page.getByLabel('Search components').fill(q);
      await page.getByRole('dialog').getByRole('button', { name: new RegExp(`^${q} —`) }).first().click();
    }
    assert.match(await status(), /More information needed/);
    await page.getByRole('button', { name: '+ Batch size' }).click();
    await page.getByLabel('Batch mass').fill('10');
    await page.getByLabel('Batch mass').press('Enter');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('button', { name: '+ Group ratio' }).click();
    await page.getByLabel('Equivalent ratio').fill('1');
    await page.getByLabel('Equivalent ratio').press('Enter');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    assert.match(await status(), /Solved/);
    const total = await page.locator('tfoot td.num').first().innerText();
    assert.equal(total.trim(), '10.0000');
    await page.screenshot({ path: SHOTS + '05-scratch-solved.png', fullPage: true });
  });

  await step('over-specification is reported as contradictory', async () => {
    await page.getByRole('button', { name: 'calculated' }).first().click();
    await page.getByLabel('Fixed amount (lock)').check();
    await page.getByLabel('Amount', { exact: true }).fill('5');
    await page.getByLabel('Amount', { exact: true }).press('Enter');
    await page.getByRole('dialog').getByRole('button', { name: 'Apply' }).click();
    assert.match(await status(), /Contradictory/);
    await page.screenshot({ path: SHOTS + '06-contradictory.png', fullPage: true });
  });

  await step('removing the lock restores a solved formulation', async () => {
    await page.getByRole('button', { name: /mass = 5\.0000 g/ }).first().click();
    await page.getByLabel('Determined by other constraints').check();
    await page.getByRole('dialog').getByRole('button', { name: 'Apply' }).click();
    assert.match(await status(), /Solved/);
  });

  await step('screening series from the workspace: vary batch size, generate and save', async () => {
    await page.getByRole('button', { name: 'Screening series' }).click();
    await page.getByLabel('Variable constraint').selectOption({ index: 1 });
    await page.getByLabel('Start').fill('5');
    await page.getByLabel('Start').press('Tab');
    await page.getByLabel('End').fill('15');
    await page.getByLabel('End').press('Tab');
    await page.getByRole('button', { name: 'Generate series' }).click();
    await page.getByRole('button', { name: /Save 5 formulations/ }).click();
    await page.screenshot({ path: SHOTS + '07-screening.png', fullPage: true });
  });

  await step('library, methods, settings pages render', async () => {
    await sidebar('Chemical library');
    await page.getByText('TREN').first().waitFor();
    await page.screenshot({ path: SHOTS + '08-library.png' });
    await sidebar('Scientific methods');
    await page.getByText('Reaction model registry').waitFor();
    await sidebar('Settings');
    await page.getByText('Backup & restore').waitFor();
  });

  await step('data persist across reload', async () => {
    await sidebar('Saved formulations');
    const before = await page.locator('tbody tr').count();
    await page.reload();
    await sidebar('Saved formulations');
    const after = await page.locator('tbody tr').count();
    assert.ok(before >= 13, `expected ≥ 13 formulations, got ${before}`);
    assert.equal(after, before);
    await page.screenshot({ path: SHOTS + '09-saved.png' });
  });

  assert.deepEqual(errors, [], 'browser errors:\n' + errors.join('\n'));
  console.log(`\nE2E passed: ${steps.length} steps, 0 browser errors.`);
} catch (e) {
  await page.screenshot({ path: SHOTS + 'failure.png', fullPage: true }).catch(() => {});
  console.error('\nE2E FAILED after steps:', steps.join(' | '));
  console.error(e);
  if (errors.length) console.error('Browser errors:\n' + errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
}
