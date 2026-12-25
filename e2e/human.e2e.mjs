/**
 * 1.4 (design v3) persona walkthroughs: one scenario per simulated persona of docs/HUMAN_CENTERED_DESIGN.md,
 * run end to end in a real browser (Playwright + Chromium), screenshots in e2e/screenshots/v3/ at 1366×768.
 * Usage: npm run build && npm run e2e:human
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

const PORT = 4179;
const APP_URL = `http://localhost:${PORT}/`;
const SHOTS = fileURLToPath(new URL('./screenshots/v3/', import.meta.url));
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
const home = () => nav('Recipes');
const openExample = async (t) => {
  await home();
  await page.locator('button.btn-primary', { hasText: 'New recipe' }).click();
  await page.getByRole('dialog', { name: 'New recipe' }).getByRole('menuitem', { name: new RegExp(t.replace(/[()+]/g, '.')) }).click();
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

const cls = (sel) => page.locator(sel).first().getAttribute('class');

try {
  await page.goto(APP_URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  // Most steps read the whole record as a table; the one-material view has a step of its own.
  await page.evaluate(() => sessionStorage.setItem('polylab.weigh.view', 'table'));

  await step('P1 first-year student: personal greeting, plain-language target, guidance says what, why and what next', async () => {
    await nav('Settings');
    await page.locator('#display-name').fill('Alex');
    await page.locator('#display-name').press('Enter');
    await axe('settings (personal)');
    await home();
    assert.match(await page.locator('[data-greeting]').innerText(), /, Alex\.$/);
    await page.locator('button.btn-primary', { hasText: 'New recipe' }).click();
    const d = page.getByRole('dialog', { name: 'New recipe' });
    await d.getByLabel('Reaction').selectOption({ label: 'Epoxy–amine' });
    await d.getByRole('button', { name: 'Create' }).click();
    await page.getByText('Batch size', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('Basis of the batch target').inputValue(), 'reactive');
    // empty: what + why
    assert.match(await statusText(), /Add the materials/);
    assert.match(await page.locator('[data-status-why]').innerText(), /^Why: /);
    await addMaterial('DGEBA');
    await addMaterial('IPDA');
    await page.getByText('Amounts calculated.').waitFor();
    const s = await statusText();
    assert.match(s, /Satisfied:|targets and entries above are satisfied/);
    assert.match(await page.locator('[data-solved-disclaimer]').innerText(), /not a prediction of experimental success or safety/);
    await page.locator('[data-next-steps]').getByRole('button', { name: 'Check the analysis' }).click();
    assert.equal(await page.getByRole('tab', { name: /^Analysis/ }).getAttribute('aria-selected'), 'true');
    await shot('p1-analysis-from-next-step');
  });

  await step('P2 polymer scientist: ratio slider commits once (one undo step), recalculated cells flash, interpretation names the limiting group', async () => {
    await openExample('Epoxy–amine, off-stoichiometric');
    const ratio = page.getByRole('spinbutton', { name: /N–H : Epoxide ratio$/ }).or(page.getByLabel(/N–H : Epoxide ratio$/)).first();
    const before = await massOf(1);
    const slider = page.getByLabel(/N–H : Epoxide ratio \(slider\)/);
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction((b) => document.querySelector('[data-cell="1:mass"]').value.trim() !== b, before);
    assert.equal(await cell('1:mass').getAttribute('data-flash'), '1', 'calculated IPDA mass flashes');
    const after = await massOf(1);
    assert.ok(num(after) > num(before), `${after} > ${before}`);
    // The NumberField synchronizes its display in a React effect after the solver updates.
    await page.waitForFunction(() => {
      const field = [...document.querySelectorAll('input')].find(el => /N–H : Epoxide ratio$/.test(el.getAttribute('aria-label') ?? ''));
      return field?.value.trim() === '0.91';
    });
    assert.equal(String(await ratio.inputValue()).trim(), '0.91');
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.waitForFunction((b) => document.querySelector('[data-cell="1:mass"]').value.trim() === b, before);
    await tab('Analysis');
    const it = await page.locator('[data-interpretation]').innerText();
    assert.match(it, /N–H limiting, Epoxide in 11\.1 % excess/);
    assert.match(it, /Ideal model/);
    assert.match(await page.locator('[data-gel-text]').first().innerText(), /Gelation is not vitrification or full cure/);
    assert.match(await page.locator('[data-gel-text]').first().innerText(), /may differ in either direction/);
    const gelModels = page.locator('[data-gel-models]').first();
    const result = (key) => page.locator(`[data-result="${key}"]`);
    assert.match(await gelModels.innerText(), /Flory–Stockmayer/);
    assert.match(await gelModels.innerText(), /Carothers/);
    assert.equal(await result('pBc').locator('[data-result-value]').innerText(), '0.6086');
    assert.equal(await result('carGel').locator('[data-result-value]').innerText(), '0.8056');
    // each value stands beside the arithmetic it comes from, and says what kind of statement it is
    assert.match(await result('ratio').innerText(), /0\.9000\s+52\.876 \/ 58\.751\s+Exact/);
    assert.match(await result('pBc').innerText(), /1 \/ √\(0\.9000 × 1\.000 × 3\.000\)/);
    assert.match(await page.locator('[data-key-strip] [data-key-result="pBc"]').innerText(), /60\.86 %/);
    assert.match(await result('vitrification').innerText(), /Needs experiment/);
    const network = page.locator('[data-network-highlights]').first();
    const conversion = network.getByLabel('Stated conversion',{exact:true});
    await conversion.fill('0.9');
    await conversion.press('Enter');
    await network.locator('[data-result="p_nu"]').waitFor();
    await network.locator('[data-result="p_Mc"]').waitFor();
    assert.match(await network.locator('[data-network-conversion]').innerText(),/At stated conversion/);
    const residual=page.locator('[data-residual-highlights]').first();
    const sideA=residual.locator('[data-residual-side="A"]');
    const sideB=residual.locator('[data-residual-side="B"]');
    assert.match(await sideA.locator('[data-residual-conversion]').innerText(),/81\.00 %/);
    assert.match(await sideB.locator('[data-residual-conversion]').innerText(),/90\.00 %/);
    const remainingBefore=await sideA.locator('[data-residual-remaining]').innerText();
    await network.getByLabel('Conversion of',{exact:true}).selectOption('A');
    await page.waitForFunction(()=>Math.abs(Number(document.querySelector('[data-network-highlights] input[aria-label="Stated conversion"]').value)-.81)<1e-10);
    assert.equal(await sideA.locator('[data-residual-remaining]').innerText(),remainingBefore);
    await residual.getByLabel('Residual amount unit').selectOption('mol');
    assert.ok(Math.abs(num(await sideA.locator('[data-residual-remaining]').innerText())*1000-num(remainingBefore))<1e-3);
    assert.match(await residual.innerText(),/Left \(mol\)/);
    await residual.getByLabel('Residual amount unit').selectOption('mmol');
    await conversion.fill('0.95');
    await conversion.press('Enter');
    await residual.locator('[data-residual-unavailable]').waitFor();
    assert.equal(await residual.locator('[data-residual-side]').count(),0);
    await conversion.fill('0.81');
    await conversion.press('Enter');
    await residual.locator('[data-residual-side="A"]').waitFor();
    await network.getByLabel('Conversion of',{exact:true}).selectOption('limiting');
    await page.waitForFunction(()=>Math.abs(Number(document.querySelector('[data-network-highlights] input[aria-label="Stated conversion"]').value)-.9)<1e-10);
    await shot('residual-groups-at-stated-conversion');
    await shot('network-highlights-post-gel');
    await conversion.fill('0.3');
    await conversion.press('Enter');
    await network.locator('[data-network-unavailable]').waitFor();
    assert.equal(await network.locator('[data-result="p_Mc"]').count(),0);
    assert.equal(await network.locator('[data-result="p_nu"]').count(),0);
    await shot('network-highlights-pre-gel');
    // the limit at complete conversion stays available, folded away
    await network.getByText('At complete conversion of the limiting group').click();
    await network.locator('[data-result="full_Mc"]').waitFor();
    await conversion.fill('');
    await conversion.press('Enter');
    await network.locator('[data-result="full_Mc"]').waitFor();
    assert.match(await network.locator('[data-network-conversion]').innerText(),/Theoretical limit/);
    await shot('analysis-key-parameters');
    const compositionBars = await page.locator('[data-composition-bars] [role="listitem"]').evaluateAll((items) =>
      items.map((item) => ({
        percent: Number(item.textContent.match(/([\d.]+) wt%/)?.[1]),
        width: parseFloat(item.querySelector('span[style*="width"]')?.style.width ?? ''),
      }))
    );
    assert.ok(compositionBars.length > 0);
    for (const { percent, width } of compositionBars) {
      assert.ok(Number.isFinite(percent) && Math.abs(percent - width) <= 0.006, `bar ${width}% must match composition ${percent}%`);
    }
    await axe('analysis interpretation');
    await shot('p2-analysis-interpretation');
    await page.getByRole('button',{name:'Explain Flory–Stockmayer',exact:true}).first().click();
    await page.locator('[data-method-id="flory-stockmayer"]').waitFor();
    const trace=page.locator('[data-method-context]');
    await trace.waitFor();
    assert.match(await trace.locator('[data-method-substitution]').innerText(),/p_lim,c = 1\/√/);
    assert.match(await trace.innerText(),/0\.608/);
    await shot('wp7-theory-contextual-flory');
    await axe('theory calculation context');
    await page.getByRole('button',{name:'Back to formulation analysis',exact:true}).click();
    await page.getByRole('tab',{name:/^Analysis/}).waitFor();
    await page.getByRole('button',{name:'Explain residual groups',exact:true}).first().click();
    await page.locator('[data-method-id="residual"]').waitFor();
    assert.match(await page.locator('[data-method-substitution]').innerText(),/Theoretical limiting conversion/);
    await page.getByRole('button',{name:'Back to formulation analysis',exact:true}).click();
    await page.locator('[data-residual-highlights]').first().waitFor();

  });

  await step('P2 fixed vs entered vs calculated cells are visually distinct', async () => {
    await tab('Recipe');
    const entered = await cls('[data-cell="0:mass"]');
    const calc = await cls('[data-cell="1:mass"]');
    assert.match(entered, /--color-primary/);
    assert.doesNotMatch(calc, /--color-primary|--color-warm/);
    await row('IPDA').hover();
    await page.getByRole('button', { name: 'Fix Isophorone diamine' }).click();
    assert.match(await cls('[data-cell="1:mass"]'), /--color-warm/);
    await page.locator('[data-cell-legend]').getByText(/fixed \(kept when the batch changes\)/).waitFor();
    await page.getByRole('button', { name: 'Undo' }).click();
  });

  await step('P3 technician: weighing focuses the next material and moves the marker on Enter', async () => {
    await tab('Weigh');
    await page.locator('tr[data-next]').first().waitFor();
    assert.match(await page.locator('tr[data-next]').innerText(), /DGEBA/);
    assert.match(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? ''), /^Actual mass of Bisphenol A/);
    await page.keyboard.type('10.01');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /IPDA/.test(document.querySelector('tr[data-next]')?.textContent ?? ''));
    assert.match(await page.locator('[data-weigh-summary]').innerText(), /1 of 3 weighed/);
    await axe('weigh with next marker');
    await shot('p3-weigh-next');
  });

  await step('P3 technician: one material at a time, with the reading judged while it is typed', async () => {
    await openExample('Epoxy–amine, off-stoichiometric');
    await page.evaluate(() => sessionStorage.removeItem('polylab.weigh.view'));
    await tab('Weigh');
    const one = page.locator('[data-weigh-one]');
    assert.equal(await one.locator('[data-weigh-target]').innerText(), '10.0000 g');
    assert.match(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? ''), /^Actual mass of Bisphenol A/);
    const verdict = one.locator('[data-weigh-verdict]');
    await page.keyboard.type('10.2');
    assert.match(await verdict.innerText(), /^Outside tolerance, \+0\.2000 g \(\+2\.00 %\)$/);
    await page.keyboard.press('Backspace');
    await page.keyboard.type('01');
    assert.match(await verdict.innerText(), /^Within tolerance/);
    await one.getByRole('button', { name: 'Save and go to IPDA' }).click();
    await page.waitForFunction(() => /^Actual mass of Isophorone/.test(document.activeElement?.getAttribute('aria-label') ?? ''));
    await one.getByLabel('Lot used of Isophorone diamine').fill('EX-I9');
    await one.getByLabel('Lot used of Isophorone diamine').press('Enter');
    await one.getByLabel(/^Actual mass of/).fill('2.2512');
    await one.getByLabel(/^Actual mass of/).press('Enter');
    await page.keyboard.type('abc');
    await one.getByRole('button', { name: 'Save', exact: true }).click();
    assert.match(await one.locator('[data-weigh-list]').innerText(), /Lot EX-I9/);
    assert.match(await verdict.innerText(), /not saved/);
    await page.locator('[data-unsaved-summary]').waitFor();
    await axe('weigh one material');
    await one.getByLabel(/^Actual mass of/).fill('0.1');
    await one.getByLabel(/^Actual mass of/).press('Enter');
    await page.getByRole('button', { name: 'Finalize record' }).waitFor();
    await one.getByRole('button', { name: 'Back to IPDA' }).click();
    assert.equal(await one.getByLabel(/^Actual mass of/).inputValue(), '2.2512');
    await shot('p3-weigh-one');
    await page.getByRole('button', { name: 'Whole table' }).click();
    assert.equal(await page.locator('.weigh-actual-input').count(), 3);
  });

  await step('P4 R&D engineer: IPN shows the basis of every share and the precursor → retained mass flow', async () => {
    await openExample('IPN: thiol–acrylate + VU networks');
    await page.getByText('Share of total weighed').waitFor();
    await page.getByText(/share of the final dry material/).first().waitFor();
    await tab('Analysis');
    const flow = await page.locator('[data-mass-flow]').innerText();
    assert.match(flow, /Weighed in total/);
    assert.match(flow, /Reaction by-product removed/);
    assert.equal(await page.locator('[data-composition-bars] [role="listitem"]').count(), 5);
    assert.equal(await page.locator('[data-interpret-reaction]').count(), 2, 'both networks are analysed');
    await shot('p4-ipn-analysis');
  });

  await step('P5 returning user: one recipe to continue, recipes of one project', async () => {
    await home();
    assert.match(await page.locator('[aria-labelledby="recent-h"]').innerText(), /IPN/);
    const r = page.locator('tbody tr', { hasText: 'IPN' }).first();
    await r.getByRole('button', { name: /^Actions for/ }).click();
    await page.getByRole('menuitem', { name: /Move to project/ }).click();
    await page.locator('#move-input').fill('Coatings');
    await page.getByRole('button', { name: 'Move', exact: true }).click();
    await page.getByLabel('Project', { exact: true }).selectOption('p:Coatings');
    assert.equal(await page.locator('[data-recipe-list] tbody tr').count(), 1);
    await axe('recipes of one project');
    await shot('p5-project');
    await page.getByLabel('Project', { exact: true }).selectOption({ index: 0 });
    assert.ok(await page.locator('[data-recipe-list] tbody tr').count() > 1);
  });

  await step('series results: only the columns that change, sticky header', async () => {
    await openExample('Epoxy–amine, off-stoichiometric');
    await tab('Series');
    await page.getByLabel('From', { exact: true }).fill('0.8');
    await page.getByLabel('To', { exact: true }).fill('1.2');
    await page.getByLabel('To', { exact: true }).press('Tab');
    await page.getByRole('button', { name: 'Generate series' }).click();
    const cols = () => page.locator('[data-series-results] thead th').count();
    const few = await cols();
    await page.getByLabel('Only columns that change').uncheck();
    const all = await cols();
    assert.ok(all > few, `${all} > ${few}`);
    assert.equal(await page.locator('[data-series-results] thead th').first().evaluate((e) => getComputedStyle(e).position), 'sticky');
    assert.equal(await page.locator('.series-setup').getAttribute('open'), null, 'results take priority after generation');
    await shot('series-results');
    await page.locator('.series-setup summary').click();
    await page.getByLabel('To', { exact: true }).fill('1.3');
    await page.getByLabel('To', { exact: true }).press('Tab');
    assert.equal(await page.locator('[data-series-results]').count(), 0, 'changed inputs invalidate old results');
  });

  await step('phone recipe: editable material cards, batch scaling, no page overflow', async () => {
    await openExample('Epoxy–amine, off-stoichiometric');
    const before = num(await massOf(1));
    for (const width of [375, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      const first = page.locator('.recipe-grid tbody tr.group').first();
      assert.equal(await first.evaluate(el => getComputedStyle(el).display), 'grid');
      assert.equal(await cell('0:mass').count(), 1);
      assert.ok((await cell('0:mass').boundingBox()).height >= 44, 'touch-sized mass input');
      assert.ok((await first.boundingBox()).width <= width, 'material fits screen');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, 'recipe has no page overflow');
      await shot('mobile-recipe-' + width);
    }
    await setTotal(25);
    await page.getByText('Amounts calculated.').waitFor();
    assert.equal(await total(), '25.0000');
    assert.ok(num(await massOf(1)) > before, 'dependent mass recalculated');
    await page.setViewportSize({ width: 1366, height: 768 });
    assert.equal(await total(), '25.0000', 'same recipe on desktop');
  });

  await step('phone weighing: one editable record, readable target and touch navigation', async () => {
    await openExample('Epoxy–amine, off-stoichiometric');
    await page.setViewportSize({ width: 390, height: 844 });
    await tab('Weigh');
    const first = page.locator('.weigh-table tbody tr').first();
    const actual = first.locator('.weigh-actual-input');
    assert.equal(await first.evaluate(el => getComputedStyle(el).display), 'grid');
    assert.equal(await actual.count(), 1);
    assert.ok((await actual.boundingBox()).height >= 44, 'touch-sized mass field');
    assert.ok((await first.boundingBox()).width <= 390, 'material fits phone width');
    const navBox = await page.getByRole('navigation', { name: 'Main' }).boundingBox();
    assert.ok(navBox.y + navBox.height <= 845 && navBox.y > 700, 'bottom navigation fits viewport');
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('weigh-actual-input')), false, 'no unsolicited keyboard focus');
    await actual.fill('10.01');
    await actual.press('Tab');
    await page.waitForFunction(() => document.querySelector('[data-weigh-summary]')?.textContent.includes('1 of 3 weighed'));
    await shot('mobile-weigh-390');
    await page.setViewportSize({ width: 1366, height: 768 });
    assert.equal(await first.locator('.weigh-actual-input').inputValue(), '10.01', 'same recorded value on desktop');
  });

  await step('add a material: what fits the reaction first, several at once, one undo step', async () => {
    await home();
    await page.getByRole('button', {name:'Quick calculation',exact:true}).click();
    await page.getByRole('button',{name:'Add a material',exact:true}).click();
    const dialog = page.getByRole('dialog',{name:'Add a material'});
    await dialog.getByLabel('Show materials').selectOption('solvent');
    assert.equal(await dialog.getByLabel('Filter materials').inputValue(),'');
    await dialog.getByRole('button',{name:/^Choose /}).first().click();
    await dialog.getByLabel('Show materials').selectOption('monomer');
    await dialog.getByRole('button',{name:/^Choose /}).first().click();
    assert.equal(await dialog.getByLabel('Selected materials').getByRole('button').count(),2);
    await axe('add a material');
    await shot('add-material');
    await dialog.getByRole('button',{name:'Add 2 materials',exact:true}).click();
    assert.equal(await cell('0:mass').count(),1);
    assert.equal(await cell('1:mass').count(),1);
    await page.getByRole('button',{name:'Undo',exact:true}).click();
    assert.equal(await cell('0:mass').count(),0,'multi-material addition is one undo step');
    await openExample('Epoxy–amine, off-stoichiometric');
    await page.getByRole('button',{name:'Add a material',exact:true}).click();
    await dialog.getByRole('region',{name:'Fits side A of this reaction (Epoxide)'}).waitFor();
    await dialog.getByRole('region',{name:'Fits side B of this reaction (N–H)'}).getByRole('button',{name:/^Choose\s+IPDA/}).waitFor();
    await page.keyboard.press('Escape');
    assert.deepEqual(await page.locator('[data-material-part]').allInnerTexts(),['A: epoxide','B: N–H','Catalyst']);
    assert.match(await page.locator('[data-recipe-results]').innerText(),/60\.86 %/);
    assert.match(await page.locator('[data-balance-bars]').innerText(),/N–H limiting, epoxide in 11\.1 % excess/);
    const original = await total();
    await shot('recipe-epoxy');
    const batch = page.getByLabel('Batch mass (g)',{exact:true});
    assert.match(await batch.inputValue(), /^\d+\.\d{4}$/, 'calculated total respects default four decimal places');
    await batch.focus();await batch.press('Tab');
    assert.equal(await total(),original,'blurring the rounded computed total does not rescale the recipe');
    await batch.fill('25'); await batch.press('Tab');
    await page.waitForFunction(() => document.querySelector('[data-cell="total:mass"]')?.value === '25.0000');
    await page.getByRole('button',{name:'Undo',exact:true}).click();
    await page.waitForFunction(v => document.querySelector('[data-cell="total:mass"]')?.value === v, original);
    assert.equal(await total(),original);
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
    await shot('recipe-mobile');
    await page.setViewportSize({width:1366,height:768});
  });

  await step('WP1: create, change basis, edit and remove composition ratio without leaving the recipe', async () => {
    await home();
    await page.locator('button[title="Materials and amounts only — no reaction needed (mixtures, dilutions)"]').click();
    await addMaterial('DGEBA');
    await addMaterial('IPDA');
    await page.getByRole('button',{name:'Add a target',exact:true}).click();
    await page.getByRole('menuitem',{name:'Composition ratio (molar / functional group / mass)',exact:true}).click();
    const d = page.getByRole('dialog',{name:'Add composition ratio'});
    await d.getByLabel('Ratio basis').selectOption('mass');
    await d.locator('#ratio-left').selectOption({index:1});
    await d.locator('#ratio-right').selectOption({index:2});
    await d.getByLabel('Composition ratio numerator').fill('2');
    await d.getByRole('button',{name:'Apply',exact:true}).click();
    const target = page.locator('[data-target-row]').filter({hasText:'(mass ratio)'});
    await target.waitFor();
    await target.getByRole('button',{name:'Edit target',exact:true}).click();
    const edit = page.getByRole('dialog',{name:'Edit composition ratio'});
    assert.equal(await edit.getByLabel('Composition ratio numerator').inputValue(),'2');
    await edit.getByLabel('Ratio basis').selectOption('group');
    await edit.getByLabel('Numerator functional group').selectOption({index:1});
    await edit.getByLabel('Denominator functional group').selectOption({index:1});
    await edit.getByLabel('Composition ratio numerator').fill('3');
    await shot('wp1-functional-group-ratio');
    await edit.getByRole('button',{name:'Apply',exact:true}).click();
    const group = page.locator('[data-target-row]').filter({hasText:'functional-group molar ratio'});
    await group.waitFor();
    assert.equal(await target.count(),0,'edit replaces the old target');
    await shot('wp1-target-summary');
    await group.getByRole('button',{name:/Remove /}).click();
    assert.equal(await group.count(),0);
    await page.getByRole('button',{name:'Undo',exact:true}).click();
    await group.waitFor();
  });

  await step('WP3: use the same water record as retained medium and calculate final-material wt%', async () => {
    await home();
    await page.locator('button[title="Materials and amounts only — no reaction needed (mixtures, dilutions)"]').click();
    await addMaterial('DGEBA');
    await addMaterial('Water');
    await addMaterial('DMF');
    await typeCell('0:mass',10);
    await typeCell('2:mass',50);
    await page.locator('.recipe-material-name').getByRole('button',{name:'Water',exact:true}).click();
    const props=page.getByRole('dialog',{name:'Water',exact:true});
    await props.getByLabel('Material fate after processing').selectOption('retained_liquid');
    await shot('wp3-retained-medium-setting');
    await props.getByRole('button',{name:'Done',exact:true}).click();
    await page.getByRole('button',{name:'Add a target',exact:true}).click();
    await page.getByRole('menuitem',{name:'Weight % of final retained material',exact:true}).click();
    await page.getByRole('menuitem',{name:'Water',exact:true}).click();
    const d=page.getByRole('dialog');
    await d.getByLabel('Weight percent of final retained material',{exact:true}).fill('40');
    await d.getByLabel('Weight percent of final retained material',{exact:true}).press('Tab');
    await d.getByRole('button',{name:'Apply',exact:true}).click();
    await page.getByText('Amounts calculated.').waitFor();
    assert.ok(Math.abs(num(await massOf(1))-20/3)<0.0001);
    assert.ok(Math.abs(num(await total())-200/3)<0.0001);
    await shot('wp3-retained-medium-formulation');
    await tab('Analysis');
    const flow=page.locator('[data-mass-flow]');
    assert.match(await flow.innerText(),/liquid that stays/);
    assert.match(await flow.innerText(),/16\.6667 g/);
    await shot('wp3-gel-mass-balance');
  });

  await step('WP2: one grade, multiple group filters, exact lot properties and lot search', async () => {
    // Fixture is inserted in the test profile only; never in the distributed library.
    await page.goto('about:blank');
    await page.addInitScript(()=>{
      if(location.protocol !== 'http:') return;
      const key=Object.keys(localStorage).find(k=>k.startsWith('polylab') && localStorage.getItem(k)?.includes('"formulations"'));
      const db=JSON.parse(localStorage.getItem(key));
      const base={name:'WP2 glycidyl methacrylate',abbreviation:'WP2 GMA',kind:'small_molecule',category:'monomer',mw:142.15,groups:[{group:'epoxide',count:1},{group:'methacrylate',count:1}],createdAt:'2026-01-01',updatedAt:'2026-01-01',revision:1,supplier:'WP2 supplier'};
      if(db.library.some(c=>c.id==='wp2-lot-a')) return;
      db.library.push({...base,id:'wp2-lot-a',lot:'WP2-A',purity:99},{...base,id:'wp2-lot-b',gradeId:'wp2-lot-a',lot:'WP2-B',purity:95});
      localStorage.setItem(key,JSON.stringify(db));
    });
    await page.goto(APP_URL);
    await nav('Materials');
    await page.getByLabel('Search library').fill('WP2 GMA');
    assert.equal(await page.locator('[data-material-grade]').count(),1);
    await page.getByLabel('Functional group',{exact:true}).selectOption({label:'Epoxide (oxirane)'});
    assert.equal(await page.locator('[data-material-grade]').count(),1);
    const detail=page.getByRole('region',{name:'Material details'});
    await page.locator('[data-material-grade]').first().click();
    await detail.locator('[data-lot-record="wp2-lot-b"]').click();
    assert.match(await detail.innerText(),/95 ?%/);
    await shot('wp2-material-library-lot');
    await page.getByLabel('Search library').fill('WP2-B');
    assert.equal(await page.locator('[data-material-grade]').count(),1);
    assert.match(await detail.innerText(),/WP2-B/);
    await page.getByLabel('Functional group',{exact:true}).selectOption({label:'Hydroxyl (alcohol)'});
    assert.equal(await page.locator('[data-material-grade]').count(),0);
    await page.getByRole('button',{name:'Clear filters',exact:true}).click();
    assert.ok(await page.locator('[data-material-grade]').count()>1);
    await axe('material library group filters');
  });

  await step('D-6/D-7: future and corrupt local data are preserved, editing blocked, raw export available', async () => {
    const key = 'polylab.db.v1';
    for (const [raw, message] of [
      [JSON.stringify({schemaVersion:2,newShape:true}), /newer PolyLab AI/],
      ['{'+ 'x'.repeat(2700000), /not valid JSON/],
    ]) {
      const isolated = await browser.newContext({acceptDownloads:true});
      const p = await isolated.newPage();
      try {
        // Seed the isolated profile exactly once before application startup.
        await p.addInitScript(({key,raw})=>{
          if(location.protocol==='http:' && !sessionStorage.getItem('audit-seeded')){
            localStorage.setItem(key,raw);
            sessionStorage.setItem('audit-seeded','1');
          }
        },{key,raw});
        await p.goto(APP_URL);
        await p.getByRole('heading',{name:'Workspace could not be opened'}).waitFor();
        assert.match(await p.getByRole('alert').innerText(),message);
        assert.equal(await p.getByRole('navigation',{name:'Main'}).count(),0);
        const downloadPromise=p.waitForEvent('download');
        await p.getByRole('button',{name:'Export original data'}).click();
        const exported=await downloadPromise;
        assert.equal(readFileSync(await exported.path(),'utf8'),raw);
        await p.waitForTimeout(5000);
        assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),raw);
        await p.reload();
        await p.getByRole('heading',{name:'Workspace could not be opened'}).waitFor();
        assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),raw);
      } finally { await isolated.close(); }
    }
  });

  await step('reduced motion: animations are disabled when the user asks for it', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const d = await page.evaluate(() => {
      const e = document.createElement('div');
      e.className = 'cell-flash';
      document.body.appendChild(e);
      const v = getComputedStyle(e).animationDuration;
      e.remove();
      return v;
    });
    assert.ok(parseFloat(d) < 0.01, d);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  });
} catch (e) {
  await shot('zz-failure').catch(() => {});
  console.error(e);
  errors.push(String(e));
}

await browser.close();
server.kill();
if (errors.length) {
  console.error('\nHuman-centered walkthroughs FAILED after steps: ' + steps.join(' | '));
  for (const e of errors) console.error(e);
  process.exit(1);
}
console.log(`\nHuman-centered walkthroughs passed: ${steps.length} steps, 0 browser errors, 0 accessibility violations in ${audited.length} views (${audited.join(', ')}). Simulated personas — automated checks, not a usability study.`);
