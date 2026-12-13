/**
 * End-to-end walkthrough of the redesigned workflow in a real browser (Playwright + Chromium).
 * Usage: npm run build && npm run e2e   (serves dist/ with `vite preview`)
 * Screenshots are written to e2e/screenshots/ (laptop 1366×768, 1440×900 and desktop 1920×1080).
 *
 * Timings printed here are for an automated browser, not a human; they only show that the
 * number of steps involved is small. They are not usability measurements.
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

// Playwright may be a project dependency or a globally installed package.
const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));

const PORT = 4179;
const APP_URL = `http://localhost:${PORT}/`;
const SHOTS = fileURLToPath(new URL('./screenshots/', import.meta.url));
mkdirSync(SHOTS, { recursive: true });

// Run vite directly (not through npx) so that killing it really stops the server.
const server = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url)), 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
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
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
page.setDefaultTimeout(8000);
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
page.on('dialog', (d) => d.accept());

const nav = (name) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name }).click();
const statusText = () => page.locator('[aria-live="polite"]').first().innerText();
const cell = (id) => page.locator(`[data-cell="${id}"]`);
const total = async () => (await cell('total:mass').inputValue()).trim();
const typeCell = async (id, v) => {
  await cell(id).click();
  await page.keyboard.type(String(v));
  await page.keyboard.press('Enter');
};
const addMaterial = async (q) => {
  const add = page.getByRole('combobox', { name: 'Add material' });
  await add.click();
  await add.fill(q);
  await page.getByRole('listbox').getByRole('option').first().waitFor();
  await add.press('Enter');
};
const pasteInto = (selector, text) =>
  page.evaluate(
    ([sel, t]) => {
      const el = document.querySelector(sel);
      el.focus();
      const dt = new DataTransfer();
      dt.setData('text/plain', t);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    },
    [selector, text],
  );

// Accessibility audit (axe-core, WCAG 2 A/AA rules) of the current view.
const AXE = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const audited = [];
const axe = async (name) => {
  await page.addScriptTag({ content: AXE });
  const r = await page.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }));
  const v = r.violations.map((x) => `${name}: ${x.impact} ${x.id} (${x.nodes.length}) ${x.nodes[0]?.target.join(' ')}`);
  assert.deepEqual(v, [], 'accessibility violations:\n' + v.join('\n'));
  audited.push(name);
};

try {
  await page.goto(APP_URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  await step('home shows the two entry workflows and four navigation destinations', async () => {
    await page.getByRole('button', { name: 'Start quick calculation' }).waitFor();
    await page.getByText('Design formulation').waitFor();
    assert.equal(await page.getByRole('navigation', { name: 'Main' }).getByRole('button').count(), 4);
  });

  const templates = ['Thiol–acrylate inverse design', 'Vinylogous urethane vitrimer', 'Epoxy–amine, off-stoichiometric', 'RAFT polymerization of MMA', 'Rubber compound (phr)', 'IPN: thiol–acrylate + VU networks'];
  for (const t of templates) {
    await step(`example "${t}" opens ready to weigh`, async () => {
      await nav('Formulations');
      await page.getByRole('button', { name: new RegExp(t.replace(/[()+]/g, '.')) }).first().click();
      await page.getByText('Ready to weigh.').waitFor();
    });
  }

  await step('quick calculation: two components with masses, no reaction, no dialogs', async () => {
    await nav('Formulations');
    const t0 = Date.now();
    await page.getByRole('button', { name: 'Start quick calculation' }).click();
    await addMaterial('DGEBA');
    await addMaterial('IPDA');
    await typeCell('0:mass', 10);
    await typeCell('1:mass', 2.3);
    await page.getByText('Ready to weigh.').waitFor();
    const ms = Date.now() - t0;
    assert.equal(await total(), '12.3000');
    assert.equal(await cell('0:wt').inputValue(), '81.30');
    assert.equal(await cell('1:wt').inputValue(), '18.70');
    console.log(`    (automated: ${ms} ms, 2 searches + 2 typed values, 0 dialogs)`);
    await page.screenshot({ path: SHOTS + '01-quick-calculation.png', fullPage: true });
  });

  await step('a reaction is only suggested, never chosen automatically', async () => {
    await page.getByText('Reactive groups found').waitFor();
    assert.equal(await page.getByLabel('Reaction').inputValue(), 'none');
  });

  await step('design formulation: name, reaction and batch size → add materials → ready', async () => {
    await nav('Formulations');
    await page.getByLabel('Formulation name').fill('E2E epoxy design');
    await page.getByLabel('Reaction').selectOption('epoxy_amine');
    await page.getByLabel('Batch size (g)').fill('10');
    await page.getByLabel('Batch size (g)').press('Tab');
    await page.getByRole('button', { name: 'Create' }).click();
    await page.getByText('Add the materials of your formulation.').waitFor();
    await addMaterial('DGEBA');
    assert.match(await statusText(), /Add a material for the N–H : epoxide ratio/i);
    await addMaterial('IPDA');
    await page.getByText('Ready to weigh.').waitFor();
    assert.equal(await total(), '10.0000');
    await page.screenshot({ path: SHOTS + '02-design-formulation.png', fullPage: true });
  });

  await step('modify the functional-group ratio in place', async () => {
    const ratio = page.getByLabel(/ratio$/).first();
    await ratio.fill('0.9');
    await ratio.press('Enter');
    await page.getByText('0.9000').first().waitFor();
    await page.getByText('Ready to weigh.').waitFor();
  });

  await step('change batch size by typing a new total (no recreation)', async () => {
    await typeCell('total:mass', 20);
    await page.getByText('Ready to weigh.').waitFor();
    assert.equal(await total(), '20.0000');
  });

  await step('over-specification → friendly conflict message; undo restores', async () => {
    await typeCell('0:mass', 5);
    await page.getByText(/cannot (satisfy|all be true)/).first().waitFor();
    await page.screenshot({ path: SHOTS + '03-conflict.png', fullPage: true });
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByText('Ready to weigh.').waitFor();
    assert.equal(await total(), '20.0000');
  });

  await step('removing the ratio target → "one more quantity or target" with suggestions; Ctrl+Z restores', async () => {
    await page.getByRole('button', { name: /^Remove .*ratio/ }).click({ force: true });
    await page.getByText(/more quantity or target is needed/i).waitFor();
    await page.screenshot({ path: SHOTS + '04-missing.png', fullPage: true });
    await page.locator('body').click({ position: { x: 5, y: 300 } });
    await page.keyboard.press('Control+z');
    await page.getByText('Ready to weigh.').waitFor();
  });

  await step('fix a calculated amount → redundancy explained, not silently changed', async () => {
    await page.getByRole('button', { name: /^Fix / }).first().click();
    const s = await statusText();
    assert.ok(/same thing|cannot|Ready/.test(s), s);
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByText('Ready to weigh.').waitFor();
  });

  await step('add a material without leaving the workspace (library and new custom material)', async () => {
    await addMaterial('DBU');
    await page.getByText(/more quantity or target is needed/i).waitFor();
    await typeCell('2:mass', 0.1);
    await page.getByText('Ready to weigh.').waitFor();
    const add = page.getByRole('combobox', { name: 'Add material' });
    await add.click();
    await add.fill('E2E custom additive');
    await page.getByRole('listbox').getByRole('option', { name: /Create new material/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Save material' }).click();
    await page.getByText('E2E custom additive').first().waitFor();
    await page.getByText(/more quantity or target is needed/i).waitFor();
    await typeCell('3:mass', 0.05);
    await page.getByText('Ready to weigh.').waitFor();
  });

  await step('scientific analysis and calculation details expand on demand', async () => {
    await page.getByRole('button', { name: /Scientific analysis/ }).click();
    await page.getByText(/Gel conversion/).first().waitFor();
    await page.getByRole('button', { name: /Calculation details/ }).click();
    await page.getByRole('tab', { name: 'Equations & solver' }).click();
    await page.getByText(/degrees of freedom left/).waitFor();
    await page.screenshot({ path: SHOTS + '05-analysis.png', fullPage: true });
  });

  await step('paste rows from a spreadsheet into a new quick calculation', async () => {
    await nav('Formulations');
    await page.getByRole('button', { name: 'Start quick calculation' }).click();
    await pasteInto('[aria-label="Add material"]', 'DGEBA\t10\tg\nIPDA\t2.3\tg\n');
    await page.getByText('Ready to weigh.').waitFor();
    assert.equal(await total(), '12.3000');
  });

  await step('series from the current formulation: vary ratio, compare, save', async () => {
    await nav('Formulations');
    await page.getByRole('button', { name: /Epoxy–amine, off-stoichiometric/ }).click();
    await page.getByRole('button', { name: 'Create series' }).click();
    await page.getByRole('dialog').getByLabel('From', { exact: true }).fill('0.8');
    await page.getByRole('dialog').getByLabel('To', { exact: true }).fill('1.2');
    await page.getByRole('dialog').getByLabel('To', { exact: true }).press('Tab');
    await page.getByRole('button', { name: 'Generate series' }).click();
    await page.getByRole('button', { name: /Save 5 formulations/ }).click();
    await page.getByRole('button', { name: 'Saved', exact: true }).waitFor();
    await page.screenshot({ path: SHOTS + '06-series.png' });
    await page.keyboard.press('Escape');
  });

  await step('export the recipe without opening advanced settings (CSV and Excel downloads)', async () => {
    for (const item of ['CSV table', 'Excel workbook']) {
      await page.getByRole('button', { name: 'Export' }).click();
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: item }).click()]);
      assert.ok(dl.suggestedFilename().length > 0);
    }
  });

  await step('lab record and saved version', async () => {
    await page.getByRole('button', { name: /Lab records/ }).click();
    await page.getByRole('button', { name: 'New lab record' }).click();
    const inputs = page.getByLabel(/^Actual mass /);
    const n = await inputs.count();
    assert.ok(n > 0);
    for (let k = 0; k < n; k++) {
      await inputs.nth(k).fill('1');
      await inputs.nth(k).press('Enter');
    }
    await page.getByText('Results recalculated from the actual amounts').waitFor();
    await page.getByRole('button', { name: 'Save version' }).click();
    await page.getByPlaceholder(/increased crosslinker/).fill('e2e version');
    await page.getByRole('dialog').getByRole('button', { name: 'Save version' }).click();
    await page.getByRole('button', { name: /Version history \(1\)/ }).click();
    await page.getByText('e2e version').waitFor();
  });

  await step('library: search, favourite, recently used, simplified new-material form, CSV export', async () => {
    await nav('Chemical Library');
    await page.getByLabel('Search library').fill('TREN');
    await page.getByRole('button', { name: /^Add .*to favourites/ }).first().click();
    await page.getByLabel('Search library').fill('');
    await page.getByRole('tab', { name: /Favourites \(1\)/ }).click();
    await page.getByText('TREN').first().waitFor();
    await page.getByRole('tab', { name: 'Recently used' }).click();
    await page.getByText('DGEBA').first().waitFor();
    await page.getByRole('tab', { name: /^All/ }).click();
    await page.getByRole('button', { name: 'New material' }).click();
    await page.getByRole('button', { name: /More properties/ }).waitFor();
    assert.equal(await page.getByText('AHEW (g/eq').count(), 0, 'advanced fields hidden by default');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Import / export' }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Export all as CSV/ }).click()]);
    assert.equal(dl.suggestedFilename(), 'polylab-chemicals.csv');
  });

  await step('settings links to scientific methods; old screening links still resolve', async () => {
    await nav('Settings');
    await page.getByRole('button', { name: 'Open scientific methods' }).click();
    await page.getByText('Reaction model registry').waitFor();
    await page.goto(APP_URL + '#/screening');
    await page.getByRole('heading', { name: 'Saved projects' }).waitFor();
  });

  await step('data persist across reload; series grouped in Saved Projects', async () => {
    await nav('Saved Projects');
    const before = await page.locator('tbody tr').count();
    await page.reload();
    await page.getByRole('heading', { name: 'Saved projects' }).waitFor();
    const after = await page.locator('tbody tr').count();
    assert.ok(before >= 14, `expected ≥ 14 rows, got ${before}`);
    assert.equal(after, before);
    // Grouped by project by default; series grouping is one choice away and is remembered.
    await page.getByText(/^Project: /).first().waitFor();
    await page.getByLabel('Group by').selectOption('series');
    await page.getByText(/^Series: /).first().waitFor();
  });

  await step('spreadsheet: paste a column of amounts, select cells (Shift+↓) or rows (row numbers) and copy them', async () => {
    await nav('Formulations');
    await page.getByRole('button', { name: 'Start quick calculation' }).click();
    await pasteInto('[aria-label="Add material"]', 'DGEBA\t1\tg\nIPDA\t1\tg\nDBU\t1\tg\n');
    await page.getByText('Ready to weigh.').waitFor();
    // Paste three cells from Excel into the mass column starting at row 1.
    await pasteInto('[data-cell="0:mass"]', '10\n2.5\n0.1\n');
    await page.waitForFunction(() => document.querySelector('[data-cell="total:mass"]')?.value.trim() === '12.6000');
    const copy = () =>
      page.evaluate(() => {
        const dt = new DataTransfer();
        document.activeElement.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true }));
        return dt.getData('text/plain');
      });
    // Shift+↓ from a cell selects a block of cells (like Excel); Ctrl+C copies just those values.
    await cell('0:mass').click();
    await page.keyboard.press('Shift+ArrowDown');
    assert.equal(await page.locator('[data-cell][aria-selected="true"]').count(), 2);
    assert.deepEqual((await copy()).trim().split('\n'), ['10.0000', '2.5000']);
    // Clicking row numbers (Shift+click for a range) selects whole rows; Ctrl+C copies material and amounts.
    await page.locator('tbody tr').nth(0).locator('td').first().click();
    await page.locator('tbody tr').nth(1).locator('td').first().click({ modifiers: ['Shift'] });
    assert.equal(await page.locator('tr[aria-selected="true"]').count(), 2);
    const rows = (await copy()).trim().split('\n');
    assert.equal(rows.length, 2, rows.join('|'));
    assert.match(rows[0], /^DGEBA\t/);
    assert.match(rows[1], /^IPDA\t/);
  });

  await step('replace a material in place (keeps its row and amount)', async () => {
    await page.getByRole('button', { name: /^Actions for (IPDA|Isophorone)/ }).first().click();
    await page.getByRole('menuitem', { name: /Replace with another material/ }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByRole('combobox').fill('DETA');
    await dlg.getByRole('listbox').getByRole('option').first().waitFor();
    await axe('replace-material dialog');
    await dlg.getByRole('combobox').press('Enter');
    await page.getByText(/replaced by .*Its amount or target was kept/).first().waitFor();
    assert.equal(await cell('1:mass').inputValue().then((v) => v.trim()), '2.5000');
  });

  await step('dialogs and menus are keyboard operable (Tab stays inside, Escape closes, focus returns)', async () => {
    await page.getByRole('button', { name: 'Create series' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.waitFor();
    for (let i = 0; i < 25; i++) await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), 'focus left the dialog');
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), 'Create series');
  });

  await step('accessibility audit (axe-core) of every main view', async () => {
    await nav('Formulations');
    await axe('home');
    await page.getByRole('button', { name: /Vinylogous urethane vitrimer/ }).click();
    await page.getByText('Ready to weigh.').waitFor();
    await page.getByRole('button', { name: /Scientific analysis/ }).click();
    await page.getByRole('button', { name: /Calculation details/ }).click();
    await axe('workspace (analysis and details open)');
    await page.getByRole('button', { name: 'Create series' }).click();
    await axe('series dialog');
    await page.keyboard.press('Escape');
    await nav('Chemical Library');
    await axe('library');
    await page.getByRole('button', { name: 'New material' }).click();
    await axe('new-material dialog');
    await page.keyboard.press('Escape');
    await nav('Saved Projects');
    await axe('saved projects');
    await nav('Settings');
    await axe('settings');
    await page.getByRole('button', { name: 'Open scientific methods' }).click();
    await page.getByText('Reaction model registry').waitFor();
    await axe('scientific methods');
  });

  await step('screenshots at laptop and desktop resolutions, no horizontal overflow', async () => {
    for (const [w, h] of [
      [1366, 768],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await nav('Formulations');
      await page.screenshot({ path: SHOTS + `res-${w}x${h}-home.png` });
      await page.getByRole('button', { name: /Vinylogous urethane vitrimer/ }).click();
      await page.getByText('Ready to weigh.').waitFor();
      await page.screenshot({ path: SHOTS + `res-${w}x${h}-workspace.png` });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(overflow <= 0, `horizontal overflow ${overflow}px at ${w}×${h}`);
      await nav('Chemical Library');
      await page.screenshot({ path: SHOTS + `res-${w}x${h}-library.png` });
    }
  });

  assert.deepEqual(errors, [], 'browser errors:\n' + errors.join('\n'));
  console.log(`\nE2E passed: ${steps.length} steps, 0 browser errors, 0 accessibility violations in ${audited.length} audited views.`);
} catch (e) {
  await page.screenshot({ path: SHOTS + 'failure.png', fullPage: true }).catch(() => {});
  console.error('\nE2E FAILED after steps:', steps.join(' | '));
  console.error(e);
  if (errors.length) console.error('Browser errors:\n' + errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
  setTimeout(() => process.exit(), 500).unref();
}
