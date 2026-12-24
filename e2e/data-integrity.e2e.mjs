/**
 * Data integrity in a real browser (synthetic data only): zero-forced amounts, ambiguous IDs, explicit recovery,
 * transactional import, and finalized lab records.
 * Usage: npm run build && node e2e/data-integrity.e2e.mjs   (E2E_DIST=<folder> tests another build)
 * Every scenario runs in its own browser profile and is reported separately.
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const PORT = Number(process.env.E2E_PORT ?? 4189);
const APP = `http://localhost:${PORT}/`;
const KEY = 'polylab.db.v1';
const UNDO = `${KEY}.before-restore`;
const AXE = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const server = spawn(process.execPath, [vite, 'preview', '--port', String(PORT), '--strictPort', ...(process.env.E2E_DIST ? ['--outDir', process.env.E2E_DIST] : [])], { stdio: 'pipe' });
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('preview server did not start')), 20000);
  server.stdout.on('data', (d) => String(d).includes(String(PORT)) && (clearTimeout(t), resolve()));
});
const browser = await chromium.launch();

/** Open the app in a new profile whose storage is seeded once, before the app starts. */
async function open(seed, hash = '') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  const dialogs = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => (dialogs.push(d.message()), d.accept()));
  await page.addInitScript((items) => {
    if (location.protocol !== 'http:' || sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(items)) localStorage.setItem(k, v);
  }, seed);
  await page.goto(APP + hash);
  return { page, errors, dialogs, item: (k) => page.evaluate((x) => localStorage.getItem(x), k), db: async () => JSON.parse(await page.evaluate((x) => localStorage.getItem(x), KEY)) };
}
const axe = async (page, name) => {
  await page.evaluate(AXE);
  const v = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).join(', ')}`));
  assert.deepEqual(v, [], `accessibility: ${name}`);
};
const saved = (page, test) => page.waitForFunction(([k, body]) => new Function('f', `return ${body}`)(JSON.parse(localStorage.getItem(k)).formulations[0]), [KEY, test]);
const exported = async (page, name) => {
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()]);
  return readFileSync(await d.path(), 'utf8');
};
const blocked = (page) => page.getByRole('heading', { name: 'Workspace could not be opened' }).waitFor();
const upload = (page, name, data) => page.locator('input[type="file"][accept*="json"]').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(data) });
const raw = (db) => JSON.stringify(db, null, 2) + '\n';
const clone = structuredClone;

// The base fixture is a workspace written by the app itself, with an epoxy–amine example.
const base = await (async () => {
  const s = await open({});
  await s.page.getByRole('button', { name: 'New formulation', exact: true }).click();
  await s.page.getByRole('dialog', { name: 'New formulation' }).getByRole('menuitem', { name: /Epoxy–amine, off/ }).click();
  await s.page.getByText('Amounts calculated.').waitFor();
  await saved(s.page, 'f && f.lines.length === 3');
  const db = await s.db();
  await s.page.context().close();
  return db;
})();
const f0 = base.formulations[0];
const { history: _h, actuals: _a, ...recipe } = f0;
const record = (id, p = {}) => ({
  id, sampleId: id, date: '2026-01-01', createdAt: '2026-01-01T00:00:00Z', status: 'draft',
  entries: f0.lines.map((l, i) => ({ lineId: l.id, mass: 10 + i })),
  recipe: { revision: f0.revision, capturedAt: '2026-01-01T00:00:00Z', snapshot: recipe }, ...p,
});
const final = (id, p = {}) => record(id, { status: 'final', finalizedAt: '2026-01-02T00:00:00Z', tolerancePct: 1, ...p });
const withRecords = (...actuals) => ({ ...clone(base), formulations: [{ ...clone(f0), actuals: clone(actuals) }] });
const weigh = `#/weigh/${encodeURIComponent(f0.id)}`;
const recipePage = `#/workspace/${encodeURIComponent(f0.id)}`;

const scenarios = {
  'R2-1: recipe with an explicit 0 g material is ready to weigh and shows 0 and the analytic masses': async () => {
    const db = clone(base);
    const [a, b] = [db.library.find((c) => c.id === 'builtin_dgeba'), db.library.find((c) => c.id === 'builtin_ipda')];
    const f = db.formulations[0];
    f.lines = [a, b, a].map((c, i) => ({ ...clone(f.lines[0]), id: `l${i}`, chemical: clone(c), libraryId: c.id, role: 'reactive', stock: undefined }));
    const line = (i) => ({ type: 'line', lineId: `l${i}` });
    f.constraints = [
      { id: 'c1', type: 'value', target: { type: 'basis', basis: 'total' }, quantity: 'mass', value: 64.82503838373297, displayUnit: 'g' },
      { id: 'c2', type: 'ratio', num: line(1), numQuantity: 'moles', den: line(2), denQuantity: 'moles', value: 1.2292793228984833, scale: 'ratio', ownerLineId: 'l1' },
      { id: 'c3', type: 'value', target: line(0), quantity: 'mass', value: 0, displayUnit: 'g' },
    ];
    const s = await open({ [KEY]: raw(db) }, weigh);
    await s.page.getByRole('table').first().waitFor();
    const targets = (await s.page.locator('.weigh-cell-target').allInnerTexts()).map(Number);
    assert.deepEqual(targets, [0, 24.6849, 40.1402]);
    return s;
  },
  'R2-1: 66.7 wt%, 33.3 wt%, 100 g and then 0 g typed into the table is ready, not conflicting': async () => {
    const db = clone(base);
    const f = db.formulations[0];
    f.lines = ['A', 'B', 'C'].map((name, i) => ({ id: `l${i}`, role: 'additive', chemical: { ...clone(f0.lines[0].chemical), id: `m${i}`, name: `Material ${name}`, abbreviation: name, groups: [] } }));
    f.constraints = [];
    f.reactions = [{ ...f.reactions[0], config: { modelId: 'none' } }];
    f.resinLineIds = undefined;
    const s = await open({ [KEY]: raw(db) });
    await s.page.evaluate(() => sessionStorage.setItem('polylab.recipe.view', 'spreadsheet'));
    await s.page.goto(APP + recipePage);
    const type = async (id, v) => {
      await s.page.locator(`[data-cell="${id}"]`).click();
      await s.page.keyboard.type(v);
      await s.page.keyboard.press('Enter');
    };
    await type('2:wt', '66.7');
    await type('1:wt', '33.3');
    await type('total:mass', '100');
    await s.page.getByText('Amounts calculated.').waitFor();
    await type('0:mass', '0');
    await saved(s.page, "f.constraints.length === 4");
    await s.page.getByText('Amounts calculated.').waitFor();
    assert.equal(await s.page.getByText(/Conflicting/).count(), 0);
    await s.page.goto(APP + weigh);
    await s.page.locator('.weigh-cell-target').first().waitFor();
    assert.deepEqual((await s.page.locator('.weigh-cell-target').allInnerTexts()).map(Number), [0, 33.3, 66.7]);
    return s;
  },
  'duplicate lab-record ID: editing is blocked before a finalized record can change': async () => {
    const source = raw(withRecords(record('same', { sampleId: 'Draft sample' }), final('same', { sampleId: 'Final sample' })));
    const s = await open({ [KEY]: source, [UNDO]: raw(base) }, weigh);
    await blocked(s.page);
    assert.equal(await s.page.getByRole('navigation', { name: 'Main' }).count(), 0);
    assert.equal(await exported(s.page, 'Export original data'), source);
    await s.page.reload();
    await blocked(s.page);
    assert.equal(await s.item(KEY), source);
    assert.equal(await s.item(UNDO), raw(base));
    await axe(s.page, 'recovery');
    return s;
  },
  'explicit recovery: every record kept, original bytes preserved and exportable, draft edits stay in the draft': async () => {
    const source = raw(withRecords(record('same', { sampleId: 'Draft sample' }), final('same', { sampleId: 'Final sample' })));
    const s = await open({ [KEY]: source, [UNDO]: raw(base) }, weigh);
    await blocked(s.page);
    await s.page.getByRole('button', { name: 'Open repaired copy…' }).click();
    await s.page.getByLabel('Sample ID of this record').waitFor();
    assert.match(s.dialogs[0], /Final sample kept with a new ID/);
    await s.page.getByLabel('Sample ID of this record').fill('Changed sample');
    await s.page.keyboard.press('Tab');
    await saved(s.page, "f.actuals.some((a) => a.sampleId === 'Changed sample')");
    const [draft, fin] = (await s.db()).formulations[0].actuals;
    const { id: _i, ...frozen } = final('same', { sampleId: 'Final sample' });
    const { id, ...kept } = fin;
    assert.notEqual(id, draft.id);
    assert.deepEqual(kept, frozen);
    assert.equal(await s.item(UNDO), raw(base));
    await s.page.goto(APP + '#/settings');
    assert.equal(await exported(s.page, /Export original data kept by recovery 1/), source);
    return s;
  },
  'recovery sets a recipe with conflicting weighed amounts aside and opens the rest': async () => {
    const db = withRecords(final('r'));
    db.formulations[0].actuals[0].entries.push({ ...db.formulations[0].actuals[0].entries[0], mass: 3 });
    db.formulations.push({ ...clone(f0), id: 'healthy', name: 'Healthy recipe' });
    const s = await open({ [KEY]: raw(db) });
    await blocked(s.page);
    assert.match(await s.page.locator('[data-recovery-plan]').innerText(), /NOT in the copy/);
    await s.page.getByRole('button', { name: 'Open repaired copy…' }).click();
    await s.page.getByText('Healthy recipe').first().waitFor();
    assert.deepEqual((await s.db()).formulations.map((f) => f.id), ['healthy']);
    assert.equal(await s.item(`${KEY}.recovery-original-1`), raw(db));
    return s;
  },
  'invalid formulation file: refused, nothing shown or saved; a valid one is imported and survives reload': async () => {
    const s = await open({ [KEY]: raw(base) });
    await s.page.getByRole('navigation', { name: 'Main' }).waitFor();
    const file = { kind: 'polylab-formulation', formulation: { ...clone(f0), id: 'imported', name: 'Imported recipe' } };
    const bad = clone(file);
    bad.formulation.name = 'Invalid import';
    bad.formulation.lines.push(clone(bad.formulation.lines[0]));
    await upload(s.page, 'bad.json', JSON.stringify(bad));
    await s.page.getByText(/^Import failed:.*duplicate ID/).waitFor();
    assert.equal(await s.page.getByText('Invalid import', { exact: true }).count(), 0);
    assert.equal(await s.page.getByText(/Could not save/).count(), 0);
    assert.equal((await s.db()).formulations.length, 1);
    await upload(s.page, 'good.json', JSON.stringify(file));
    await s.page.getByText('Imported “Imported recipe”.').waitFor();
    await s.page.reload();
    await s.page.getByText('Imported recipe').first().waitFor();
    return s;
  },
  'backup with duplicate IDs: restored only as an explicit repaired copy, and undo works': async () => {
    const s = await open({ [KEY]: raw(base) }, '#/settings');
    await s.page.getByText('Backup & restore').waitFor();
    await upload(s.page, 'backup.json', raw(withRecords(record('same'), final('same', { sampleId: 'Final sample' }))));
    await s.page.getByText(/^Repaired copy of the backup restored/).waitFor();
    assert.match(s.dialogs[0], /duplicate IDs[^]*Final sample kept with a new ID/);
    assert.equal((await s.db()).formulations[0].actuals.length, 2);
    await s.page.getByRole('button', { name: /Undo restore\/reset/ }).click();
    await s.page.getByText('Previous data put back.').waitFor();
    assert.deepEqual((await s.db()).formulations[0].actuals, []);
    return s;
  },
  'finalized record is read-only until it is reopened': async () => {
    const s = await open({ [KEY]: raw(withRecords(final('F-1'))) }, weigh);
    await s.page.getByText('Record details and results from the actual amounts').click();
    const mass = s.page.getByRole('textbox', { name: /^Actual mass / }).last();
    assert.equal(await mass.isDisabled(), true, 'mass in the record details is editable');
    assert.equal(await s.page.getByRole('button', { name: 'Paste masses column' }).isDisabled(), true);
    assert.deepEqual((await s.db()).formulations[0].actuals, [final('F-1')]);
    await s.page.getByRole('button', { name: 'Reopen for correction' }).click();
    await mass.fill('12.5');
    await mass.press('Tab');
    await saved(s.page, 'f.actuals[0].entries.some((e) => e.mass === 12.5)');
    return s;
  },
  'undo of a recipe edit keeps records finalized after the edit': async () => {
    const s = await open({ [KEY]: raw(base) }, recipePage);
    await s.page.locator('[data-cell="total:mass"]').click();
    await s.page.keyboard.type('50');
    await s.page.keyboard.press('Enter');
    await saved(s.page, 'f.constraints[0].value !== 10'); // the fixed 10 g amount is rescaled with the total
    await s.page.goto(APP + weigh);
    const inputs = s.page.locator('.weigh-actual-input');
    const targets = await s.page.locator('.weigh-cell-target').allInnerTexts();
    for (let i = 0; i < targets.length; i++) {
      await inputs.nth(i).fill(targets[i]);
      await inputs.nth(i).press('Enter');
    }
    await s.page.getByRole('button', { name: 'Finalize record' }).click();
    await saved(s.page, "f.actuals[0]?.status === 'final'");
    const before = (await s.db()).formulations[0].actuals;
    await s.page.getByRole('button', { name: 'Undo', exact: true }).click();
    await saved(s.page, 'f.constraints[0].value === 10');
    assert.deepEqual((await s.db()).formulations[0].actuals, before);
    return s;
  },
  'restoring a saved version keeps later finalized records': async () => {
    const db = withRecords(final('later'));
    db.formulations[0].revision = 2;
    db.formulations[0].history = [{ revision: 1, savedAt: '2026-01-01T00:00:00Z', snapshot: { ...recipe, name: 'First version', actuals: [] } }];
    const s = await open({ [KEY]: raw(db) }, recipePage);
    await s.page.getByRole('button', { name: /^More/ }).first().click();
    await s.page.getByRole('menuitem', { name: /Version history/ }).click();
    await s.page.getByRole('button', { name: 'Restore', exact: true }).click();
    await saved(s.page, "f.name === 'First version'");
    assert.deepEqual((await s.db()).formulations[0].actuals, [final('later')]);
    return s;
  },
  'legacy record without a recipe snapshot: opens, and finalizing freezes the recipe it was reviewed against': async () => {
    const { recipe: _r, status: _s, ...legacy } = record('legacy');
    const s = await open({ [KEY]: raw(withRecords(legacy)) }, weigh);
    await s.page.getByRole('button', { name: 'Review deviations…' }).click();
    await s.page.getByRole('button', { name: 'Finalize with these deviations' }).click();
    await saved(s.page, "f.actuals[0].status === 'final'");
    const [r] = (await s.db()).formulations[0].actuals;
    assert.deepEqual(r.entries, legacy.entries);
    assert.deepEqual(r.recipe?.snapshot.constraints, f0.constraints);
    return s;
  },
};

let failed = 0;
for (const [name, run] of Object.entries(scenarios)) {
  try {
    const s = await run();
    assert.deepEqual(s.errors, [], 'browser errors');
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    console.log(`  ✗ ${name}\n      ${String(e.message).split('\n').slice(0, 4).join('\n      ')}`);
  }
  for (const c of browser.contexts()) await c.close();
}
await browser.close();
server.kill();
console.log(`\nData integrity: ${Object.keys(scenarios).length - failed} of ${Object.keys(scenarios).length} scenarios passed.`);
process.exit(failed ? 1 : 0);
