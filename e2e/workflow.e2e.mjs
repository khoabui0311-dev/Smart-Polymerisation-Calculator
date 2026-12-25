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
const statusText = () => page.getByTestId('calc-status-box').innerText();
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
  const v = r.violations.map((x) => `${name}: ${x.impact} ${x.id} (${x.nodes.length}) ${x.nodes[0]?.target.join(" ")} ${x.nodes[0]?.failureSummary?.slice(0, 300)}`);
  assert.deepEqual(v, [], 'accessibility violations:\n' + v.join('\n'));
  audited.push(name);
};
// Navigation: Recipes (start page, projects, series) | Materials | Help and theory | Settings
const home = () => nav('Recipes');
const newMenu = async () => {
  await home();
  await page.getByRole('button', { name: 'New recipe', exact: true }).click();
  return page.getByRole('dialog', { name: 'New recipe' });
};
const openExample = async (title) => {
  const d = await newMenu();
  await d.getByRole('menuitem', { name: new RegExp(title.replace(/[()+]/g, '.')) }).click();
  await page.getByText('Amounts calculated.').waitFor();
};
const quick = async () => {
  await home();
  await page.getByRole('button', { name: 'Quick calculation', exact: true }).first().click();
};
const tab = (name) => page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
const more = async (item) => {
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: item }).click();
};
const inView = (sel) =>
  page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return false;
    const r = e.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight;
  }, sel);

try {
  await page.goto(APP_URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.evaluate(() => sessionStorage.setItem('polylab.weigh.view', 'table'));

  await step('workspace landing: two entry points and three navigation destinations', async () => {
    await page.getByRole('button', { name: 'Quick calculation', exact: true }).waitFor();
    await page.getByRole('button', { name: 'New recipe', exact: true }).waitFor();
    assert.deepEqual(await page.getByRole('navigation', { name: 'Main' }).getByRole('button').allInnerTexts(), ['Recipes', 'Materials', 'Help and theory', 'Settings']);
  });

  const templates = ['Thiol–acrylate inverse design', 'Vinylogous urethane vitrimer', 'Epoxy–amine, off-stoichiometric', 'RAFT polymerization of MMA', 'Rubber compound (phr)', 'IPN: thiol–acrylate + VU networks'];
  for (const t of templates) await step(`example "${t}" opens from the New menu, ready to weigh`, () => openExample(t));

  await step('quick calculation: one click opens the workspace; two components with masses, no dialogs', async () => {
    const t0 = Date.now();
    await quick();
    await addMaterial('DGEBA');
    await addMaterial('IPDA');
    await typeCell('0:mass', 10);
    await typeCell('1:mass', 2.3);
    await page.getByText('Amounts calculated.').waitFor();
    const ms = Date.now() - t0;
    assert.equal(await total(), '12.3000');
    assert.equal(await cell('0:wt').inputValue(), '81.30');
    assert.equal(await cell('1:wt').inputValue(), '18.70');
    console.log(`    (automated: ${ms} ms, 2 searches + 2 typed values, 0 dialogs)`);
    await page.screenshot({ path: SHOTS + '01-quick-calculation.png', fullPage: true });
  });

  await step('a reaction is only suggested, never chosen automatically', async () => {
    await page.getByText('Reactive groups found').waitFor();
    assert.equal(await page.getByLabel('Reaction', { exact: true }).inputValue(), 'none');
  });

  await step('new formulation: name, reaction and batch size → add materials → ready', async () => {
    const d = await newMenu();
    await d.getByLabel('Recipe name').fill('E2E epoxy design');
    await d.getByLabel('Reaction').selectOption('epoxy_amine');
    await d.getByLabel('Batch size (g)').fill('10');
    await d.getByLabel('Batch size (g)').press('Tab');
    await d.getByRole('button', { name: 'Create' }).click();
    await page.getByText('Add the materials of your formulation.').waitFor();
    await addMaterial('DGEBA');
    assert.match(await statusText(), /Add a material for the N–H : epoxide ratio/i);
    await addMaterial('IPDA');
    await page.getByText('Amounts calculated.').waitFor();
    assert.equal(await total(), '10.0000');
    await page.screenshot({ path: SHOTS + '02-design-formulation.png', fullPage: true });
  });

  await step('modify the functional-group ratio in place (one cell)', async () => {
    const ratio = page.getByLabel(/ratio$/).first();
    await ratio.fill('0.9');
    await ratio.press('Enter');
    await page.getByText('Amounts calculated.').waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('input')].some((e) => /ratio$/.test(e.getAttribute('aria-label') ?? '') && e.value === '0.9'));
  });

  await step('change batch size by typing a new total (one cell)', async () => {
    await typeCell('total:mass', 20);
    await page.getByText('Amounts calculated.').waitFor();
    assert.equal(await total(), '20.0000');
  });

  await step('over-specification → friendly conflict message; undo restores', async () => {
    await typeCell('0:mass', 5);
    await page.getByText(/cannot (satisfy|all be true)/).first().waitFor();
    await page.screenshot({ path: SHOTS + '03-conflict.png', fullPage: true });
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByText('Amounts calculated.').waitFor();
    assert.equal(await total(), '20.0000');
  });

  await step('removing the ratio target → "one more quantity or target" with suggestions; Ctrl+Z restores', async () => {
    await page.getByRole('button', { name: /^Remove .*ratio/ }).click({ force: true });
    await page.getByText(/more quantity or target is needed/i).first().waitFor();
    await page.screenshot({ path: SHOTS + '04-missing.png', fullPage: true });
    await page.locator('body').click({ position: { x: 5, y: 600 } });
    await page.keyboard.press('Control+z');
    await page.getByText('Amounts calculated.').waitFor();
  });

  await step('fix a calculated amount → redundancy explained, not silently changed', async () => {
    await page.getByRole('button', { name: /^Fix / }).first().click();
    const s = await statusText();
    assert.ok(/same thing|cannot|Ready/.test(s), s);
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByText('Amounts calculated.').waitFor();
  });

  await step('add a material without leaving the workspace (library and new custom material)', async () => {
    await addMaterial('DBU');
    await page.getByText(/more quantity or target is needed/i).first().waitFor();
    await typeCell('2:mass', 0.1);
    await page.getByText('Amounts calculated.').waitFor();
    const add = page.getByRole('combobox', { name: 'Add material' });
    await add.click();
    await add.fill('E2E custom additive');
    await page.getByRole('listbox').getByRole('option', { name: /Create new material/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Save material' }).click();
    await page.getByText('E2E custom additive').first().waitFor();
    await page.getByText(/more quantity or target is needed/i).first().waitFor();
    await typeCell('3:mass', 0.05);
    await page.getByText('Amounts calculated.').waitFor();
  });

  await step('Analysis tab (one click): every result with its calculation, the equations and the data used', async () => {
    await tab('Analysis');
    for (const name of ['Stoichiometry', 'Functionality', 'Gel point', 'Network', 'Groups left after reaction', 'Composition and mass balance', 'Material data used', 'Equations solved'])
      await page.getByRole('heading', { name, exact: true }).waitFor();
    await page.locator('[data-gel-models]').getByText('Flory–Stockmayer', { exact: true }).first().waitFor();
    await page.locator('[data-gel-models]').getByText('Carothers (mean-field)', { exact: true }).first().waitFor();
    await page.locator('[data-equations]').getByText(/Left open: 0\. Solver: solved/).waitFor();
    await page.screenshot({ path: SHOTS + '05-analysis.png', fullPage: true });
    await tab('Recipe');
  });

  await step('editing an amount that has a target asks before replacing the target', async () => {
    await openExample('Epoxy–amine, off-stoichiometric');
    const before = await cell('2:mass').inputValue();
    await typeCell('2:mass', 0.5); // DBU is set by "1 phr"
    const q = page.getByRole('alertdialog', { name: 'Confirm change' });
    await q.waitFor();
    assert.match(await q.innerText(), /replaces the target “1 phr on DGEBA”/);
    assert.equal(await cell('2:mass').inputValue(), before, 'nothing changed before confirmation');
    await q.getByRole('button', { name: 'Keep the target' }).click();
    await typeCell('2:mass', 0.5);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Replace the target' }).click();
    await page.waitForFunction(() => document.querySelector('[data-cell="2:mass"]')?.value.trim() === '0.5000');
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.waitForFunction((b) => document.querySelector('[data-cell="2:mass"]')?.value === b, before);
  });

  await step('paste rows from a spreadsheet into a new quick calculation', async () => {
    await quick();
    await pasteInto('[aria-label="Add material"]', 'DGEBA\t10\tg\nIPDA\t2.3\tg\n');
    await page.getByText('Amounts calculated.').waitFor();
    assert.equal(await total(), '12.3000');
  });

  await step('Series tab: vary the ratio without leaving the formulation; save as one series', async () => {
    await openExample('Epoxy–amine, off-stoichiometric');
    await tab('Series');
    await page.getByLabel('From', { exact: true }).fill('0.8');
    await page.getByLabel('To', { exact: true }).fill('1.2');
    await page.getByLabel('To', { exact: true }).press('Tab');
    await page.getByRole('button', { name: 'Generate series' }).click();
    await page.getByRole('button', { name: /Save 5 formulations/ }).click();
    await page.getByText('Saved as one series').waitFor();
    const saved = page.locator('[data-saved-series]');
    assert.equal(await saved.count(), 1);
    assert.match(await saved.innerText(), /N–H\/epoxide 0\.80–1\.20/);
    assert.match(await saved.innerText(), /N–H\/epoxide 1\.20 — S05/);
    await page.screenshot({ path: SHOTS + '06-series.png' });
    // regenerating makes a second, separate series; the first is untouched
    await page.locator('.series-setup summary').click();
    await page.getByRole('button', { name: 'Generate series' }).click();
    await page.getByRole('button', { name: /Save 5 formulations/ }).click();
    await page.waitForFunction(() => document.querySelectorAll('[data-saved-series]').length === 2);
    await tab('Recipe');
  });

  await step('export the recipe (CSV and Excel downloads)', async () => {
    for (const item of ['CSV table', 'Excel workbook']) {
      await page.getByRole('button', { name: 'Export', exact: true }).click();
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: item }).click()]);
      assert.ok(dl.suggestedFilename().length > 0);
    }
  });

  await step('Recipe → Weigh in one click; weighed and within-tolerance counted separately; review before finalizing', async () => {
    await page.getByRole('button', { name: 'Start weighing' }).click();
    assert.equal(await page.getByRole('tab', { name: /^Weigh/ }).getAttribute('aria-selected'), 'true');
    const inputs = page.getByRole('textbox', { name: /^Actual mass of/ });
    const n = await inputs.count();
    assert.equal(n, 3);
    await inputs.nth(0).focus();
    for (let k = 0; k < n; k++) {
      await page.keyboard.type(['10', '2.4', '0.1'][k]);
      await page.keyboard.press('Enter'); // Enter moves to the next material
    }
    const sum = await page.locator('[data-weigh-summary]').innerText();
    assert.match(sum, /3\s*of 3 weighed/);
    assert.match(sum, /2\s*of 3 within/);
    await page.getByText(/1 is outside/).waitFor();
    await page.getByRole('button', { name: 'Review deviations…' }).click();
    await page.getByLabel(/^Reason/).fill('e2e intentional excess amine');
    await page.getByRole('button', { name: 'Finalize with these deviations' }).click();
    await page.getByText(/Finalized/).first().waitFor();
    assert.equal(await inputs.nth(0).getAttribute('readonly'), '');
    await page.getByText('Record details and results from the actual amounts').click();
    await page.getByText('Results recalculated from the actual amounts').waitFor();
    await page.screenshot({ path: SHOTS + '07-weigh.png', fullPage: true });
  });

  await step('editing the recipe later does not reinterpret the finalized record', async () => {
    await tab('Recipe');
    const ratio = page.getByLabel(/ratio$/).first();
    await ratio.fill('1.1');
    await ratio.press('Enter');
    await page.getByText('Amounts calculated.').waitFor();
    await tab('Weigh');
    await page.getByText(/recipe was edited after this record was started/).waitFor();
    // targets still those of the snapshot (DGEBA 10.0000, ratio 0.9 → IPDA 2.2512)
    assert.match(await page.locator('tbody').first().innerText(), /2\.2512/);
  });

  await step('save version and version history from the More menu', async () => {
    await more(/^Save version/);
    await page.getByPlaceholder(/increased crosslinker/).fill('e2e version');
    await page.getByRole('dialog').getByRole('button', { name: 'Save version' }).click();
    await more(/^Version history \(1\)/);
    await page.getByRole('dialog').getByText('e2e version').waitFor();
    await page.keyboard.press('Escape');
  });

  await step('materials: search, favourite, recently used, simplified new-material form, CSV export', async () => {
    await nav('Materials');
    await page.getByLabel('Search library').fill('TREN');
    await page.getByRole('button', { name: /^Add .*to favourites/ }).first().click();
    await page.getByLabel('Search library').fill('');
    await page.getByLabel('Show', { exact: true }).selectOption('favorites');
    await page.getByText('TREN').first().waitFor();
    await page.getByLabel('Show', { exact: true }).selectOption('recent');
    await page.getByText('DGEBA').first().waitFor();
    await page.getByLabel('Show', { exact: true }).selectOption('all');
    await page.getByRole('button', { name: 'New material' }).click();
    await page.getByRole('button', { name: /More properties/ }).waitFor();
    assert.equal(await page.getByText('AHEW (g/eq').count(), 0, 'advanced fields hidden by default');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Import and export' }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Export all as CSV/ }).click()]);
    assert.equal(dl.suggestedFilename(), 'polylab-chemicals.csv');
  });

  await step('settings links to scientific methods; old routes (#/saved, #/screening, #/weigh/…) still resolve', async () => {
    await nav('Settings');
    await page.getByRole('button', { name: 'Open scientific methods' }).click();
    await page.getByText('Reaction model registry').waitFor();
    await page.getByRole('heading',{name:'Theory & Methods',exact:true}).waitFor();
    await page.getByLabel('Search methods').fill('Carothers');
    await page.getByRole('button',{name:'Carothers — linear step growth',exact:true}).click();
    await page.locator('[data-example-xn]').waitFor();
    const before=await page.locator('[data-example-xn]').innerText();
    await page.getByRole('region',{name:'Carothers interactive example'}).getByRole('slider').first().focus();
    await page.keyboard.press('End');
    await page.waitForFunction(old=>document.querySelector('[data-example-xn]').textContent!==old,before);
    await nav('Help and theory');
    await page.getByRole('heading',{name:'Theory & Methods',exact:true}).waitFor();

    for (const h of ['#/saved', '#/screening', '#/home']) {
      await page.goto(APP_URL + h);
      await page.getByRole('heading', { name: 'Recipes', exact: true }).waitFor();
    }
    const id = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('polylab') && localStorage.getItem(k).includes('"formulations"')))).formulations[0].id);
    await page.goto(APP_URL + '#/weigh/' + id);
    assert.equal(await page.getByRole('tab', { name: /^Weigh/ }).getAttribute('aria-selected'), 'true');
  });

  await step('data persist across reload; each series is one group keyed by its id', async () => {
    await home();
    const before = await page.locator('tbody tr').count();
    await page.reload();
    await page.getByRole('heading', { name: 'Recipes', exact: true }).waitFor();
    const after = await page.locator('tbody tr').count();
    assert.ok(before >= 14, `expected ≥ 14 rows, got ${before}`);
    assert.equal(after, before);
    const groups = page.locator('[data-series]');
    assert.equal(await groups.count(), 2, 'two series saved → two series groups');
    for (const t of await groups.allInnerTexts()) assert.match(t, /5 samples/);
  });

  await step('compare a series in one table (sticky first column, bases, only differences)', async () => {
    await page.locator('[data-series]').first().getByRole('button', { name: /Compare all/ }).click();
    await page.getByRole('heading', { name: 'Compare 5 formulations' }).waitFor();
    const pos = await page.locator('[data-compare] tbody th').first().evaluate((e) => getComputedStyle(e).position);
    assert.equal(pos, 'sticky');
    await page.getByRole('radio', { name: 'mmol' }).click();
    await page.getByLabel('Only rows that differ').check();
    const rows = await page.locator('[data-compare] tbody th').allInnerTexts();
    assert.ok(rows.includes('IPDA') && !rows.includes('DGEBA'), rows.join('|')); // DGEBA fixed at 10 g in every sample
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click()]);
    assert.equal(dl.suggestedFilename(), 'comparison.csv');
    await page.screenshot({ path: SHOTS + '08-compare.png' });
  });

  await step('spreadsheet: paste a column of amounts, select cells (Shift+↓) or rows (row numbers) and copy them', async () => {
    await quick();
    await pasteInto('[aria-label="Add material"]', 'DGEBA\t1\tg\nIPDA\t1\tg\nDBU\t1\tg\n');
    await page.getByText('Amounts calculated.').waitFor();
    await pasteInto('[data-cell="0:mass"]', '10\n2.5\n0.1\n');
    await page.waitForFunction(() => document.querySelector('[data-cell="total:mass"]')?.value.trim() === '12.6000');
    const copy = () =>
      page.evaluate(() => {
        const dt = new DataTransfer();
        document.activeElement.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true }));
        return dt.getData('text/plain');
      });
    await cell('0:mass').click();
    await page.keyboard.press('Shift+ArrowDown');
    assert.equal(await page.locator('[data-cell][aria-selected="true"]').count(), 2);
    assert.deepEqual((await copy()).trim().split('\n'), ['10.0000', '2.5000']);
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

  await step('dialogs are keyboard operable (Tab stays inside, Escape closes, focus returns)', async () => {
    const opener = page.getByRole('button', { name: 'DGEBA', exact: true });
    await opener.click();
    const dlg = page.getByRole('dialog');
    await dlg.waitFor();
    for (let i = 0; i < 25; i++) await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), 'focus left the dialog');
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), 'DGEBA');
  });

  await step('accessibility audit (axe-core) of every main view', async () => {
    await home();
    await axe('workspace landing');
    await openExample('Vinylogous urethane vitrimer');
    await axe('recipe');
    await tab('Analysis');
    for (const fold of await page.locator('.calc-fold > summary').all()) await fold.click();
    await axe('analysis (everything open)');
    await tab('Weigh');
    await axe('weigh');
    await tab('Series');
    await axe('series');
    await openExample('IPN: thiol–acrylate + VU networks');
    await axe('recipe, multi-network');
    await home();
    await page.locator('[data-series]').first().getByRole('button', { name: /Compare all/ }).click();
    await axe('compare');
    await nav('Materials');
    await axe('materials');
    await page.getByRole('button', { name: 'New material' }).click();
    await axe('new-material dialog');
    await page.keyboard.press('Escape');
    await nav('Settings');
    await axe('settings');
    await page.getByRole('button', { name: 'Open scientific methods' }).click();
    await page.getByText('Reaction model registry').waitFor();
    await axe('scientific methods');
  });

  await step('initial viewport and screenshots at laptop and desktop sizes; no horizontal overflow', async () => {
    for (const [w, h] of [
      [1366, 768],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await home();
      await page.screenshot({ path: SHOTS + `res-${w}x${h}-home.png` });
      for (const [ex, tag] of [
        ['Epoxy–amine, off-stoichiometric', 'epoxy'],
        ['IPN: thiol–acrylate + VU networks', 'ipn'],
      ]) {
        await openExample(ex);
        // two networks at 1366 px: the total is read above the table, its row is one scroll away
        for (const sel of ['[data-target-row]', tag === 'ipn' && h < 800 ? '[data-batch-derived]' : '[data-cell="total:mass"]', '[data-testid="calc-status"]']) assert.ok(await inView(sel), `${tag} ${sel} not in the first viewport at ${w}×${h}`);
        const rowsVisible = await page.evaluate(() => [...document.querySelectorAll('tbody tr.group')].every((r) => r.getBoundingClientRect().bottom <= innerHeight));
        assert.ok(rowsVisible, `${tag}: material rows below the fold at ${w}×${h}`);
        await page.screenshot({ path: SHOTS + `res-${w}x${h}-recipe-${tag}.png` });
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(overflow <= 0, `horizontal overflow ${overflow}px at ${w}×${h}`);
      await nav('Materials');
      await page.screenshot({ path: SHOTS + `res-${w}x${h}-materials.png` });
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
