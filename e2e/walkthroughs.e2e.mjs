/**
 * rc.2 walkthroughs: ten practical scenarios run end to end in a real browser (Playwright + Chromium),
 * with screenshots in e2e/screenshots/rc2/ at 1366×768.
 * Usage: npm run build && npm run e2e:walkthroughs
 *
 * These are automated scripts that check that each workflow can be completed and gives the expected
 * numbers. They are NOT human usability studies: they say nothing about how easy a person finds the
 * workflow, how long it takes, or whether the wording is understood.
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

// Playwright may be a project dependency or a globally installed package.
const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));

const PORT = 4178;
const APP_URL = `http://localhost:${PORT}/`;
const SHOTS = fileURLToPath(new URL('./screenshots/rc2/', import.meta.url));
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
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
const page = await ctx.newPage();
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


// Accessibility audit (axe-core, WCAG 2 A/AA rules) of the new views.
const AXE = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const audited = [];
const axe = async (name) => {
  await page.addScriptTag({ content: AXE });
  const r = await page.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }));
  const v = r.violations.map((x) => `${name}: ${x.impact} ${x.id} (${x.nodes.length}) ${x.nodes[0]?.target.join(' ')}`);
  assert.deepEqual(v, [], 'accessibility violations:\n' + v.join('\n'));
  audited.push(name);
};
const row = (name) => page.locator('tbody tr', { hasText: name }).first();
const massOf = async (i) => (await cell(`${i}:mass`).inputValue()).trim();
const notice = () => page.locator('[role="status"]').allInnerTexts().then((t) => t.join(' | '));
const shot = (n) => page.screenshot({ path: SHOTS + n + '.png' });
const home = () => nav('Workspace');
const openExample = async (t) => {
  await home();
  await page.getByRole('button', { name: 'New formulation', exact: true }).click();
  await page.getByRole('dialog', { name: 'New formulation' }).getByRole('menuitem', { name: new RegExp(t.replace(/[()+]/g, '.')) }).click();
  await page.getByText('Amounts calculated.').waitFor();
};
const tab = (name) => page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
const setTotal = async (v) => {
  await cell('total:mass').click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type(String(v));
  await page.keyboard.press('Enter');
};
const num = (s) => Number(String(s).replace(/[^0-9.eE+-]/g, ''));

try {
  await page.goto(APP_URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  // Preserve the established spreadsheet regression contract. Builder is tested separately.
  await page.evaluate(() => sessionStorage.setItem('polylab.recipe.view','spreadsheet'));

  await step('1 VU vitrimer: add a catalyst, fix it, change batch size → catalyst unchanged, stoichiometry kept', async () => {
    await openExample('Vinylogous urethane vitrimer');
    await addMaterial('TBD');
    await page.getByText(/more quantity or target is needed/i).first().waitFor();
    await typeCell('3:mass', 0.05);
    await page.getByText('Amounts calculated.').waitFor();
    await row('TBD').getByRole('button', { name: /^Fix / }).click({ force: true });
    await setTotal(10);
    await page.getByText('Amounts calculated.').waitFor();
    assert.equal(await massOf(3), '0.0500');
    assert.equal(await total(), '10.0000');
    await shot('w1-vu-fixed-catalyst');
  });

  await step('2 epoxy–amine: multi-column paste of dependent columns asks first; Cancel changes nothing', async () => {
    await openExample('Epoxy–amine, off-stoichiometric');
    const before = await massOf(1);
    await pasteInto('[data-cell="0:mass"]', 'Mass\twt%\n12\t70\n3\t25\n');
    const dlg = page.getByRole('dialog');
    await dlg.waitFor();
    await shot('w2-paste-preview');
    await axe('paste preview');
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    assert.equal(await massOf(1), before);
    await page.getByText('Amounts calculated.').waitFor();
  });

  await step('3 thiol–acrylate (LCE-type inverse design): new batch size scales everything; Ctrl+Z restores', async () => {
    await openExample('Thiol–acrylate inverse design');
    const t0 = await total();
    await setTotal(num(t0) * 2);
    await page.getByText('Amounts calculated.').waitFor();
    assert.equal(num(await total()).toFixed(3), (num(t0) * 2).toFixed(3));
    await page.locator('body').click({ position: { x: 5, y: 300 } });
    await page.keyboard.press('Control+z');
    await page.waitForFunction((t) => document.querySelector('[data-cell="total:mass"]')?.value.trim() === t, t0);
    await shot('w3-thiol-acrylate');
  });

  await step('4 IPN: two reaction systems solved together, results for both', async () => {
    await openExample('IPN: thiol–acrylate + VU networks');
    await page.getByText('Thiol–acrylate network').first().waitFor();
    await page.getByText('VU network').first().waitFor();
    await shot('w4-ipn');
  });

  await step('5 polymer solution dilution: fix the polymer, raise the total → only the solvent grows', async () => {
    await home();
    await page.getByRole('button', { name: 'Quick calculation', exact: true }).first().click();
    await pasteInto('[aria-label="Add material"]', 'PEGDA-700\t2\tg\nTHF\t8\tg\n');
    await page.getByText('Amounts calculated.').waitFor();
    assert.equal(await total(), '10.0000');
    await row('PEGDA').getByRole('button', { name: /^Fix / }).click({ force: true });
    await setTotal(40);
    await page.getByText('Amounts calculated.').waitFor();
    assert.equal(await massOf(0), '2.0000');
    assert.equal(await massOf(1), '38.0000');
    assert.match(await notice(), /Kept fixed/);
    await shot('w5-dilution');
    // A total below the fixed amount is refused, nothing changes.
    await setTotal(1);
    assert.match(await notice(), /fixed amounts alone need/i);
    assert.equal(await total(), '40.0000');
  });

  await step('6 rubber compounding (phr): batch change keeps phr ratios', async () => {
    await openExample('Rubber compound (phr)');
    const m0 = num(await massOf(2)) / num(await total());
    await setTotal(500);
    await page.getByText('Amounts calculated.').waitFor();
    assert.ok(Math.abs(num(await massOf(2)) / num(await total()) - m0) < 1e-4);
    await shot('w6-rubber');
  });

  await step('7 screening: series of the epoxy ratio in the Series tab, one group in the Workspace', async () => {
    await openExample('Epoxy–amine, off-stoichiometric');
    const url = page.url();
    await tab('Series');
    await page.getByLabel('From', { exact: true }).fill('0.8');
    await page.getByLabel('To', { exact: true }).fill('1.2');
    await page.getByLabel('To', { exact: true }).press('Tab');
    await page.getByRole('button', { name: 'Generate series' }).click();
    await shot('w7-series');
    await page.getByRole('button', { name: /Save 5 formulations/ }).click();
    await page.getByText('Saved as one series').waitFor();
    const id = new URL(url).hash.split('/')[2];
    assert.ok(new URL(page.url()).hash.startsWith(`#/workspace/${id}`), 'stayed in the formulation');
    await home();
    const g = page.locator('[data-series]');
    assert.equal(await g.count(), 1);
    assert.match(await g.innerText(), /5 samples/);
    await shot('w7-series-in-workspace');
  });

  await step('8 lab weighing: weighed and within-tolerance counted separately, actual ratio', async () => {
    await openExample('Epoxy–amine, off-stoichiometric');
    await page.getByRole('button', { name: 'Start weighing' }).click();
    const inputs = page.getByRole('textbox', { name: /^Actual mass of/ });
    const n = await inputs.count();
    assert.equal(n, 3);
    await inputs.nth(0).fill('10.02');
    await inputs.nth(0).press('Enter');
    await page.waitForFunction(() => /1\s*of 3 weighed/.test(document.querySelector('[data-weigh-summary]')?.textContent ?? ''));
    await inputs.nth(1).fill('2.30');
    await inputs.nth(2).fill('0.12');
    await inputs.nth(2).press('Enter');
    const sum = await page.locator('[data-weigh-summary]').innerText();
    assert.match(sum, /3\s*of 3 weighed/);
    assert.match(sum, /1\s*of 3 within/);
    assert.equal(await page.getByText('All materials weighed.').count(), 0);
    await page.getByText(/2 are outside/).waitFor();
    await page.getByText(/from the actual amounts 0\.\d+/).first().waitFor();
    await shot('w8-weighing');
    await axe('weighing');
  });

  await step('9 duplicate and modify, then compare in one table: differences highlighted, mmol basis available', async () => {
    await openExample('Epoxy–amine, off-stoichiometric');
    await page.getByRole('button', { name: /^Duplicate/ }).click();
    await page.getByText(/\(copy\)/).first().waitFor();
    await setTotal(30);
    await page.getByText('Amounts calculated.').waitFor();
    await home();
    await page.getByLabel('Group by').selectOption('none');
    const boxes = page.locator('input[type=checkbox][aria-label^="Select Epoxy–IPDA, N–H/epoxide 0.90"]');
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    await page.getByRole('region', { name: 'Selection actions' }).getByRole('button', { name: /Compare/ }).click();
    await page.getByRole('heading', { name: /^Compare 2 formulations/ }).waitFor();
    assert.ok((await page.locator('[data-compare] [data-differs]').count()) >= 3);
    await page.getByRole('radio', { name: 'mmol' }).click();
    await page.locator('[data-compare] thead').getByText('mmol').waitFor();
    await shot('w9-compare');
    await axe('compare page');
  });

  await step('interaction counts for the common tasks (automated, one action each)', async () => {
    const counts = [];
    const rec = (task, actions, how) => counts.push({ task, actions, how });
    // reopen the most recent formulation
    await home();
    const first = page.locator('[aria-labelledby="recent-h"] button').first();
    const name = await first.getAttribute('title');
    assert.ok(name, 'resume card exposes the full formulation name');
    await first.click();
    assert.equal(await page.getByLabel('Formulation name').inputValue(), name);
    rec('Reopen the most recent formulation', 1, 'Workspace → card under “Continue”');
    // recipe → weigh, analysis, series: one click each, same formulation
    for (const [t, label] of [['Weigh', 'Recipe → Weigh'], ['Analysis', 'Open Analysis'], ['Series', 'Open Series (stays in the formulation)']]) {
      await tab(t);
      assert.equal(await page.getByRole('tab', { name: new RegExp(`^${t}`) }).getAttribute('aria-selected'), 'true');
      rec(label, 1, `tab “${t}”`);
    }
    await tab('Recipe');
    // batch size and ratio: one cell each
    await setTotal(25);
    await page.getByText('Amounts calculated.').waitFor();
    assert.equal(await total(), '25.0000');
    rec('Change batch size', 1, 'type in the Total cell');
    const ratio = page.getByLabel(/ratio$/).first();
    await ratio.fill('1.05');
    await ratio.press('Enter');
    await page.getByText('Amounts calculated.').waitFor();
    rec('Change reaction ratio', 1, 'type in the ratio target');
    // duplicate
    const nBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('polylab.db.v1')).formulations.length);
    await page.getByRole('button', { name: /^Duplicate/ }).click();
    await page.getByText(/\(copy\)/).first().waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('polylab.db.v1')).formulations.length), nBefore + 1);
    rec('Duplicate formulation', 1, 'header button “Duplicate”');
    // quick calculation
    await home();
    await page.getByRole('button', { name: 'Quick calculation', exact: true }).first().click();
    await page.getByRole('combobox', { name: 'Add material' }).waitFor();
    rec('Start a quick calculation', 1, 'Workspace → “Quick calculation”');
    // compare a series
    await home();
    await page.locator('[data-series]').first().getByRole('button', { name: /Compare all/ }).click();
    await page.getByRole('heading', { name: /^Compare 5 formulations/ }).waitFor();
    rec('Compare the samples of a series', 1, 'series group → “Compare all” (one table)');
    console.table(counts);
    writeFileSync(SHOTS + 'interaction-counts.json', JSON.stringify(counts, null, 2));
  });

  await step('10 backup, recovery and restart: unconfirmed edit survives reload; backup; reset; undo; restore', async () => {
    await openExample('Epoxy–amine, off-stoichiometric');
    await cell('total:mass').click();
    await page.keyboard.press('Control+a');
    await page.keyboard.type('33'); // not confirmed with Enter
    await page.reload();
    await page.getByText('Amounts calculated.').waitFor();
    assert.equal(await total(), '33.0000');
    await nav('Settings');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Export full backup/ }).click()]);
    const file = SHOTS + 'walkthrough-backup.json';
    await dl.saveAs(file);
    const count = () => page.evaluate(() => JSON.parse(localStorage.getItem('polylab.db.v1')).formulations.length);
    const n = await count();
    assert.ok(n >= 8, `expected ≥ 8 formulations, got ${n}`);
    await page.getByRole('button', { name: /Reset local database/ }).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('polylab.db.v1')).formulations.length === 0);
    await page.getByRole('button', { name: /Undo restore\/reset/ }).click();
    await page.waitForFunction((k) => JSON.parse(localStorage.getItem('polylab.db.v1')).formulations.length === k, n);
    await page.locator('input[type=file]').setInputFiles(file);
    await page.getByText(/Backup restored/).waitFor();
    assert.equal(await count(), n);
    await page.reload();
    assert.equal(await count(), n);
    await shot('w10-backup-restore');
    await axe('settings with undo restore');
  });

  await step('narrow windows (150 % scaling on 1024- and 1366-px screens): no horizontal page overflow', async () => {
    for (const w of [683, 910, 1092]) {
      await page.setViewportSize({ width: w, height: 480 });
      for (const ex of ['IPN: thiol–acrylate + VU networks', 'Epoxy–amine, off-stoichiometric']) {
        await openExample(ex);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(over <= 0, `horizontal overflow ${over}px at ${w}px in ${ex}`);
      }
      for (const name of ['Workspace', 'Materials', 'Settings']) {
        await nav(name);
        await page.waitForTimeout(200);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(over <= 0, `horizontal overflow ${over}px at ${w}px on ${name}`);
      }
    }
    await page.setViewportSize({ width: 1366, height: 768 });
  });

  assert.deepEqual(errors, [], 'browser errors:\n' + errors.join('\n'));
  console.log(`\nWalkthroughs passed: ${steps.length} steps (10 scenarios, interaction counts, narrow-window check), 0 browser errors, 0 accessibility violations in ${audited.length} views (${audited.join(', ')}). (Automated checks, not a human usability study.)`);
} catch (e) {
  await page.screenshot({ path: SHOTS + 'failure.png', fullPage: true }).catch(() => {});
  console.error('\nWALKTHROUGH FAILED after:', steps.join(' | '));
  console.error(e);
  if (errors.length) console.error('Browser errors:\n' + errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
  setTimeout(() => process.exit(), 500).unref();
}
