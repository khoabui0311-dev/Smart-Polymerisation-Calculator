/**
 * Quantities from the field to the disk (synthetic data only): converted values that are not finite, unit changes that must
 * not change a mass, a tolerance that cannot be read, damaged records from earlier versions, and all six examples from
 * weighing to print, CSV, Excel and reload. One browser profile per scenario, four at a time.
 * Usage: npm run build && node e2e/quantity-integrity.e2e.mjs   (E2E_DIST=<folder> tests another build, E2E_ONLY=<regex>)
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';

const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const PORT = Number(process.env.E2E_PORT ?? 4192);
const APP = `http://localhost:${PORT}/`;
const KEY = 'polylab.db.v1';
const AXE = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const server = spawn(process.execPath, [vite, 'preview', '--port', String(PORT), '--strictPort', ...(process.env.E2E_DIST ? ['--outDir', process.env.E2E_DIST] : [])], { stdio: 'pipe' });
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('preview server did not start')), 20000);
  server.stdout.on('data', (d) => String(d).includes(String(PORT)) && (clearTimeout(t), resolve()));
});
const browser = await chromium.launch();

async function open({ example, db, raw, tab = '', unit, size = [1366, 768] }) {
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  if (db && unit) db = { ...db, settings: { ...db.settings, massUnit: unit } };
  const stored = raw ?? (db && JSON.stringify(db));
  await page.addInitScript(([k, v]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    sessionStorage.setItem('polylab.recipe.view', 'spreadsheet');
    if (v) localStorage.setItem(k, v);
  }, [KEY, stored]);
  await page.goto(APP + (stored ? `#/workspace/${encodeURIComponent(JSON.parse(stored).formulations[0].id)}${tab}` : ''));
  if (example) {
    await page.getByRole('button', { name: 'New formulation', exact: true }).click();
    await page.getByRole('menuitem', { name: example }).click();
    await page.locator('.recipe-grid').waitFor();
  }
  const s = {
    page, errors,
    raw: () => page.evaluate((k) => localStorage.getItem(k), KEY),
    db: async () => JSON.parse(await s.raw()),
    f: async () => (await s.db()).formulations[0],
    until: (body) => page.waitForFunction(([k, b]) => new Function('f', `return ${b}`)(JSON.parse(localStorage.getItem(k)).formulations[0]), [KEY, body]),
    reading: (i) => page.locator('.weigh-actual-input').nth(i),
    refused: page.locator('[data-unsaved-reading]'),
    tolerance: page.getByLabel('Tolerance in percent'),
    finalize: page.getByRole('button', { name: /^Finalize/ }),
    tab: (name) => page.getByRole('tab', { name: new RegExp(`^${name}`) }).click(),
    enter: async (l, text) => { await l.fill(text); await l.press('Enter'); },
    fits: async (what) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${what} scrolls sideways at ${size}`),
    axe: async (name) => {
      await page.evaluate(AXE);
      const v = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).join(', ')}`));
      assert.deepEqual(v, [], `accessibility: ${name}`);
    },
  };
  return s;
}
const THIOL = /^Thiol–acrylate inverse/;
const VU = /^Vinylogous/;
const EPOXY = /^Epoxy–amine, off/;
const EXAMPLES = [THIOL, VU, EPOXY, /^RAFT/, /^Rubber/, /^IPN/];
const fixture = async (example) => {
  const s = await open({ example });
  await s.until('f && f.lines.length > 0');
  const db = await s.db();
  await s.page.context().close();
  return db;
};
const epoxy = await fixture(EPOXY);
const T = [10, 2.2512, 0.1];
const { history: _h, actuals: _a, ...recipe } = epoxy.formulations[0];
const record = (p = {}) => ({
  id: 'r1', sampleId: 'S-01', date: '2026-01-01', createdAt: '2026-01-01T00:00:00Z', status: 'draft',
  entries: recipe.lines.map((l, i) => ({ lineId: l.id, mass: T[i] })),
  recipe: { revision: recipe.revision, capturedAt: '2026-01-01T00:00:00Z', snapshot: structuredClone(recipe) }, ...p,
});
const weighed = (p) => {
  const db = structuredClone(epoxy);
  db.formulations[0].actuals = [record(p)];
  return db;
};
const massOf = (f, i, r = 0) => f.actuals[r]?.entries.find((e) => e.lineId === recipe.lines[i].id)?.mass;
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-12 * Math.abs(b), `${what}: ${a} instead of ${b}`);

/** The dialog of the DGEBA target, the only fixed amount of the epoxy example. */
const targetDialog = (s) => {
  const dialog = s.page.getByRole('dialog');
  return {
    dialog,
    edit: async () => {
      await s.page.getByRole('button', { name: 'Add target', exact: true }).press('Enter');
      await s.page.getByRole('menuitem', { name: /^Manage material targets/ }).press('Enter');
      await s.page.getByRole('menuitem', { name: /^Edit DGEBA target/ }).press('Enter');
      await dialog.waitFor();
    },
    value: async () => (await s.f()).constraints.find((c) => c.type === 'value' && c.ownerLineId),
    unit: async (u) => { await dialog.getByLabel('Unit').focus(); await dialog.getByLabel('Unit').selectOption(u); },
  };
};
const toG = (x, unit) => +(x * { g: 1, kg: 1000, mg: 1e-3, 'µg': 1e-6 }[unit]).toPrecision(12);
const scenarios = {
  'G1 a mass that is too large once converted to g is refused, named, and the saved one stays through a reload': async () => {
    const s = await open({ db: weighed(), unit: 'kg', tab: '/weigh' });
    await s.enter(s.reading(0), '1e308');
    await s.refused.getByText(/too large/).waitFor();
    assert.equal(await s.reading(0).inputValue(), '1e308', 'the typed text is gone');
    assert.equal(await s.finalize.count(), 0, 'can be finalized');
    assert.equal(massOf(await s.f(), 0), 10);
    await s.page.reload();
    await s.refused.getByText(/too large/).waitFor();
    await s.page.getByRole('button', { name: 'Keep saved 0.01 kg' }).click();
    assert.equal(await s.reading(0).inputValue(), '0.01');
    await s.enter(s.reading(0), '0.0101');
    await s.until('Math.abs(f.actuals[0].entries[0].mass - 10.1) < 1e-9');
    return s;
  },
  'G1 the first reading of a new record: no record is started by a refused mass, and other records are untouched': async () => {
    const db = structuredClone(epoxy);
    const s = await open({ db, unit: 'kg', tab: '/weigh' });
    await s.enter(s.reading(0), '1e308');
    await s.refused.waitFor();
    assert.deepEqual((await s.f()).actuals, []);
    await s.page.reload();
    await s.reading(0).waitFor();
    return s;
  },
  'G1 record details: a volume whose mass is not finite is refused': async () => {
    const db = weighed({ entries: recipe.lines.map((l, i) => (i ? { lineId: l.id, mass: T[i] } : { lineId: l.id, volume: 5 })) });
    db.formulations[0].actuals[0].recipe.snapshot.lines[0].chemical.density = 12;
    const s = await open({ db, tab: '/weigh' });
    await s.page.getByText('Record details and results from the actual amounts').click();
    const v = s.page.getByLabel(/^Actual volume/).first();
    await s.enter(v, '1e308');
    await s.refused.first().getByText(/too large/).waitFor();
    assert.equal((await s.f()).actuals[0].entries.find((e) => e.lineId === recipe.lines[0].id).volume, 5);
    return s;
  },
  'G1 a series whose values are not finite in g is not generated or stored': async () => {
    const db = structuredClone(epoxy);
    const c = db.formulations[0].constraints.find((x) => x.type === 'value');
    c.displayUnit = 'kg';
    const s = await open({ db, tab: '/series' });
    await s.page.getByLabel('Variable to change').selectOption(c.id);
    await s.page.getByRole('radio', { name: 'list' }).click();
    await s.page.getByLabel('Values', { exact: true }).fill('0.01, 1e308');
    await s.page.getByRole('button', { name: /^Generate/ }).click();
    await s.page.getByText(/too large/).first().waitFor();
    assert.equal((await s.db()).formulations.length, 1);
    return s;
  },
  'unit of the batch size: g → kg → mg shows the same mass, changes no amount, undoes; typing then sets the new one': async () => {
    const s = await open({ example: THIOL });
    const unit = s.page.getByLabel(/^Unit/).first();
    const mass = s.page.getByLabel('Reactive mass', { exact: true });
    const cells = () => s.page.locator('[data-cell$=":mass"]').evaluateAll((e) => e.map((x) => x.value));
    const batch = async () => (await s.f()).constraints.find((c) => c.type === 'value' && c.target.type === 'basis');
    const before = await cells();
    await unit.selectOption('kg');
    await s.until("f.constraints.some((c) => c.displayUnit === 'kg')");
    assert.equal(await mass.inputValue(), '0.005');
    assert.equal((await batch()).value, 5, 'the batch mass changed');
    assert.deepEqual(await cells(), before);
    await unit.selectOption('mg');
    await s.until("f.constraints.some((c) => c.displayUnit === 'mg')");
    assert.equal(await mass.inputValue(), '5000');
    assert.equal((await batch()).value, 5);
    await s.page.getByRole('button', { name: 'Undo', exact: true }).click();
    await s.until("f.constraints.some((c) => c.displayUnit === 'kg')");
    assert.equal((await batch()).value, 5);
    await s.enter(mass, '5');
    await s.until("f.constraints.some((c) => c.value === 5000 && c.displayUnit === 'kg')");
    await s.page.reload();
    await s.page.locator('.recipe-grid').waitFor();
    assert.equal(await mass.inputValue(), '5');
    return s;
  },
  'unit of a fixed amount: changing only the unit keeps the mass exactly; a typed number is a new amount, shown before Apply': async () => {
    const db = structuredClone(epoxy);
    const own = db.formulations[0].constraints.find((c) => c.type === 'value' && c.ownerLineId);
    own.value = 10.123456789012345;
    const s = await open({ db });
    const { dialog, edit, value, unit } = targetDialog(s);
    await edit();
    await unit('mg');
    assert.equal(await dialog.getByLabel('Amount', { exact: true }).inputValue(), '10123.456789');
    await dialog.getByText(/The amount does not change/).waitFor();
    await dialog.getByRole('button', { name: 'Apply' }).click();
    await s.until("f.constraints.some((c) => c.displayUnit === 'mg')");
    assert.equal((await value()).value, own.value, 'the amount changed with its unit');
    await edit();
    await dialog.getByLabel('Amount', { exact: true }).fill('20');
    await unit('g');
    assert.equal(await dialog.getByLabel('Amount', { exact: true }).inputValue(), '20', 'a typed number was converted');
    await dialog.getByText(/→ 20 g/).waitFor();
    await dialog.getByRole('button', { name: 'Apply' }).click();
    await s.until('f.constraints.some((c) => c.value === 20)');
    await edit();
    await unit('kg');
    await dialog.getByLabel('Amount', { exact: true }).fill('1e308');
    await dialog.getByRole('button', { name: 'Apply' }).click();
    await dialog.getByRole('alert').getByText(/too large/).waitFor();
    assert.equal((await value()).value, 20);
    return s;
  },
  'material dialog: the number shown is the number applied, also after another way to set the amount was tried': async () => {
    const s = await open({ db: structuredClone(epoxy) });
    const { dialog, edit, value, unit } = targetDialog(s);
    const amount = dialog.getByLabel('Amount', { exact: true });
    const kind = (name) => dialog.getByRole('radio', { name }).click();
    const apply = () => dialog.getByRole('button', { name: 'Apply' }).click();
    const set = (await value()).value;
    assert.equal(set, 10);
    await edit();
    await kind(/^Weight % Mass/);
    await kind(/^Fixed amount/);
    await unit('kg');
    assert.equal(await amount.inputValue(), '0.01', 'nothing was typed, but the unit did not convert the amount');
    await unit('g');
    await kind(/^Weight % Mass/);
    await dialog.getByLabel('Weight percent', { exact: true }).fill('20');
    await kind(/^Fixed amount/);
    assert.equal(await amount.inputValue(), '20');
    await dialog.getByText(/10 g → 20 g/).waitFor();
    await amount.fill('20');
    await apply();
    await s.until("f.constraints.some((c) => c.ownerLineId && c.type === 'value' && c.value !== 10)");
    assert.equal((await value()).value, 20);
    assert.equal(await s.page.locator('[data-cell="0:mass"]').inputValue().then(Number), 20);
    // Text that is not a number is not replaced by the amount from before.
    await edit();
    await amount.fill('5e');
    await apply();
    await dialog.getByRole('alert').getByText(/Enter a value/).waitFor();
    assert.equal((await value()).value, 20);
    return s;
  },
  'material dialog: one mouse click on Apply right after typing applies the number': async () => {
    const s = await open({ db: structuredClone(epoxy) });
    const { dialog, edit } = targetDialog(s);
    await edit();
    const apply = dialog.getByRole('button', { name: 'Apply' });
    await dialog.getByLabel('Amount', { exact: true }).fill('12');
    const at = await apply.boundingBox();
    await s.page.mouse.click(at.x + at.width / 2, at.y + 3);
    await s.until('f.constraints.some((c) => c.ownerLineId && c.value === 12)');
    assert.equal(await dialog.count(), 0);
    return s;
  },
  'other target (advanced): the number shown is the number applied, also after changing mode, quantity or unit': async () => {
    const db = structuredClone(epoxy);
    const own = db.formulations[0].constraints.find((c) => c.type === 'value' && c.ownerLineId);
    own.quantity = 'activeMass'; // edited in the advanced dialog, where all quantities are available
    const s = await open({ db });
    const { dialog, edit, value } = targetDialog(s);
    const field = dialog.locator('input[inputmode="decimal"]');
    const quantity = dialog.locator('select').filter({ has: s.page.locator('option[value="activeMass"]') });
    const apply = () => dialog.getByRole('button', { name: 'Apply' }).click();
    const shown = async () => toG(Number(await field.inputValue()), await dialog.getByLabel('Unit').inputValue());
    await edit();
    await quantity.selectOption('volume');
    await quantity.selectOption('activeMass');
    assert.equal(await shown(), 10, 'visiting another quantity changed the amount');
    await dialog.getByRole('radio', { name: /^Ratio/ }).click();
    await field.fill('20');
    await dialog.getByRole('radio', { name: /^Fixed value/ }).click();
    const g = await shown();
    assert.notEqual(g, 10);
    await apply();
    await s.until(`f.constraints.some((c) => c.id === ${JSON.stringify(own.id)} && c.value !== 10)`);
    assert.equal((await value()).value, g);
    return s;
  },
  'unit shown in tables: g, kg, mg give the same recipe and record, and visiting the fields writes nothing': async () => {
    const s = await open({ db: weighed({ entries: recipe.lines.map((l, i) => ({ lineId: l.id, mass: [10.0123456, 2.2512345, 0.1001][i] })) }), tab: '/weigh' });
    const before = await s.f();
    for (const u of ['kg', 'mg', 'g']) {
      await s.tab('Recipe');
      await s.page.getByLabel('Mass unit').selectOption(u);
      await s.page.locator('[data-cell="0:mass"]').focus();
      await s.page.keyboard.press('Enter');
      await s.tab('Weigh');
      for (let i = 0; i < 3; i++) { await s.reading(i).focus(); await s.page.keyboard.press('Tab'); }
      const f = await s.f();
      assert.deepEqual([f.constraints, f.actuals], [before.constraints, before.actuals], u);
    }
    return s;
  },
  'a record is not called edited because its batch size is shown in another unit; its targets stay': async () => {
    const s = await open({ example: THIOL });
    await s.tab('Weigh');
    await s.enter(s.reading(0), '1');
    await s.until('f.actuals.length === 1');
    const target = () => s.page.locator('.weigh-cell-target').allInnerTexts();
    const t = await target();
    await s.tab('Recipe');
    await s.page.getByLabel(/^Unit/).first().selectOption('mg');
    await s.until("f.constraints.some((c) => c.displayUnit === 'mg')");
    await s.tab('Weigh');
    assert.deepEqual(await target(), t);
    assert.equal(await s.page.getByText(/The recipe was edited/).count(), 0);
    return s;
  },
  'tolerance: "abc", "-1", "1e999" and nothing are refused, named and not stored; the record cannot be finalized meanwhile': async () => {
    const s = await open({ db: weighed({ tolerancePct: 2 }), tab: '/weigh' });
    await s.finalize.waitFor();
    for (const [bad, why] of [['abc', /not a number/], ['-1', /below zero/], ['1e999', /too large/], ['', /empty/]]) {
      await s.enter(s.tolerance, bad);
      await s.refused.getByText(why).waitFor();
      assert.equal(await s.tolerance.inputValue(), bad);
      assert.equal((await s.f()).actuals[0].tolerancePct, 2, `"${bad}" changed the tolerance`);
      assert.equal((await s.db()).settings.weighTolerancePct, epoxy.settings.weighTolerancePct);
      assert.equal(await s.finalize.count(), 0, 'can be finalized');
    }
    await s.axe('refused tolerance');
    await s.page.reload();
    await s.refused.getByText(/empty/).waitFor();
    await s.page.getByRole('button', { name: 'Keep saved 2 %' }).click();
    await s.finalize.waitFor();
    await s.enter(s.tolerance, '0,5');
    await s.until('f.actuals[0].tolerancePct === 0.5');
    await s.enter(s.tolerance, '0');
    await s.until('f.actuals[0].tolerancePct === 0');
    await s.enter(s.tolerance, '1');
    await s.finalize.click();
    await s.until("f.actuals[0].status === 'final' && f.actuals[0].tolerancePct === 1");
    return s;
  },
  'tolerance: visiting the field writes nothing, and the refused text goes with the record it was typed in': async () => {
    const db = weighed();
    db.formulations[0].actuals.push(record({ id: 'r2', sampleId: 'S-02', tolerancePct: 3 }));
    const s = await open({ db, tab: '/weigh' });
    await s.finalize.waitFor();
    await s.tolerance.focus();
    await s.page.keyboard.press('Tab');
    assert.deepEqual((await s.f()).actuals, db.formulations[0].actuals);
    await s.enter(s.tolerance, 'x');
    await s.refused.waitFor();
    await s.page.getByLabel('Lab record').selectOption('r1');
    assert.equal(await s.refused.count(), 0);
    assert.equal(await s.tolerance.inputValue(), '1');
    await s.page.getByLabel('Lab record').selectOption('r2');
    await s.refused.waitFor();
    await s.tolerance.focus();
    await s.page.keyboard.press('Escape');
    assert.equal(await s.tolerance.inputValue(), '3');
    return s;
  },
  'legacy: a record whose mass was stored as null opens only as a confirmed copy; the original text is kept': async () => {
    const db = weighed();
    const f = db.formulations[0];
    f.actuals[0].entries[0].mass = null;
    f.actuals.push(record({ id: 'r2', sampleId: 'S-02', status: 'final', finalizedAt: '2026-01-02T00:00:00Z', tolerancePct: 1 }));
    const raw = JSON.stringify(db);
    const s = await open({ raw, tab: '/weigh' });
    await s.page.getByRole('heading', { name: 'Workspace could not be opened' }).waitFor();
    assert.match(await s.page.locator('[data-recovery-plan]').innerText(), /S-01.*mass.*DGEBA|S-01.*mass.*Bisphenol/);
    s.page.once('dialog', (d) => d.dismiss());
    await s.page.getByRole('button', { name: 'Open repaired copy…' }).click();
    assert.equal(await s.raw(), raw, 'changed without confirmation');
    s.page.once('dialog', (d) => d.accept());
    await s.page.getByRole('button', { name: 'Open repaired copy…' }).click();
    await s.page.getByLabel('Lab record').waitFor();
    const g = await s.f();
    assert.ok(!('mass' in g.actuals[0].entries[0]), 'a mass was invented');
    assert.deepEqual(g.actuals[0].entries.slice(1), f.actuals[0].entries.slice(1));
    assert.deepEqual(g.actuals[1], f.actuals[1]);
    assert.equal(await s.page.evaluate((k) => localStorage.getItem(`${k}.recovery-original-1`), KEY), raw);
    await s.page.getByLabel('Lab record').selectOption('r1');
    assert.equal(await s.reading(0).inputValue(), '');
    await s.enter(s.reading(0), '10');
    await s.until('f.actuals[0].entries.some((e) => e.mass === 10)');
    return s;
  },
  'legacy: a backup with a null mass is restored only as a confirmed copy': async () => {
    const s = await open({ db: weighed() });
    const bad = weighed();
    bad.formulations[0].actuals[0].entries[1].mass = null;
    Object.assign(bad.formulations[0].actuals[0], { status: 'final', finalizedAt: '2026-01-02T00:00:00Z' });
    await s.page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings' }).click();
    const before = (await s.db()).formulations;
    const file = { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bad)) };
    const asked = [];
    s.page.once('dialog', (d) => { asked.push(d.message()); return d.dismiss(); });
    await s.page.locator('input[type="file"][accept*="json"]').setInputFiles(file);
    await s.page.waitForTimeout(300);
    assert.match(asked[0], /S-01.*stays finalized.*Reopen for correction/);
    assert.deepEqual((await s.db()).formulations, before);
    s.page.once('dialog', (d) => d.accept());
    await s.page.locator('input[type="file"][accept*="json"]').setInputFiles(file);
    await s.page.getByText(/copy of the backup restored/).waitFor();
    assert.ok(!('mass' in (await s.f()).actuals[0].entries[1]));
    return s;
  },
};
for (const [n, example] of EXAMPLES.entries())
  scenarios[`example ${n + 1} (${example.source.slice(1)}): weigh by keyboard, finalize, frozen targets, print, CSV, Excel, reload, at 100 and 150 %`] = async () => {
    const s = await open({ example, size: n % 2 ? [911, 512] : [1366, 768] });
    await s.until('f && f.lines.length > 0');
    const cells = () => s.page.locator('[data-cell$=":mass"]').evaluateAll((e) => e.map((x) => x.value));
    const f = await s.f();
    const table = await cells();
    const names = f.lines.map((l) => l.chemical.name);
    await s.fits('Recipe');
    const file = async (name) => {
      await s.page.getByRole('button', { name: 'Export', exact: true }).click();
      const [d] = await Promise.all([s.page.waitForEvent('download'), s.page.getByRole('menuitem', { name }).click()]);
      return readFileSync(await d.path());
    };
    // The calculated masses in the JSON export carry full precision: every other output must agree with them.
    const json = JSON.parse((await file(/^JSON/)).toString());
    const masses = json.computed.massesGram;
    assert.equal(masses.length, names.length);
    masses.forEach((m, i) => assert.ok(Math.abs(m - Number(table[i])) <= 1e-3 * Math.max(m, 1e-3), `table row ${i}: ${table[i]} for ${m} g`));
    const csv = (await file(/^CSV/)).toString();
    const sheet = strFromU8(unzipSync(new Uint8Array(await file(/^Excel/)))['xl/worksheets/sheet1.xml']);
    const shown = masses.map((m) => String(+m.toFixed(4)));
    names.forEach((name, i) => {
      assert.ok(csv.includes(name.includes(',') ? name.replace(/"/g, '""') : name) && csv.includes(shown[i]), `CSV: ${name} ${shown[i]}`);
      assert.ok(sheet.includes(`<v>${shown[i]}</v>`), `Excel: ${name} ${shown[i]}`);
    });
    // Weigh exactly the shown targets with the keyboard only.
    await s.tab('Weigh');
    await s.page.waitForFunction(() => document.activeElement?.classList.contains('weigh-actual-input'));
    for (const v of shown) { await s.page.keyboard.type(v); await s.page.keyboard.press('Enter'); }
    await s.finalize.or(s.page.getByRole('button', { name: /^Review deviations/ })).first().waitFor();
    if (!(await s.finalize.count())) await s.page.getByRole('button', { name: /^Review deviations/ }).click(); // rounding of a trace amount
    await s.finalize.click();
    await s.until("f.actuals[0]?.status === 'final'");
    await s.fits('Weigh');
    const done = (await s.f()).actuals;
    assert.deepEqual(done[0].entries.map((e) => e.mass), shown.map(Number));
    const targets = await s.page.locator('.weigh-cell-target').allInnerTexts();
    // Double the batch in the recipe, undo it, double it again: the finalized record keeps its own recipe.
    await s.tab('Recipe');
    const total = s.page.locator('[data-cell="total:mass"]');
    await s.enter(total, String(2 * masses.reduce((a, b) => a + b, 0)));
    await s.page.waitForFunction((t) => document.querySelector('[data-cell="0:mass"]').value !== t, table[0]);
    await s.page.getByRole('button', { name: 'Undo', exact: true }).click();
    await s.page.waitForFunction((t) => document.querySelector('[data-cell="0:mass"]').value === t, table[0]);
    assert.deepEqual(await cells(), table);
    await s.page.getByRole('button', { name: 'Redo', exact: true }).click();
    await s.page.waitForFunction((t) => document.querySelector('[data-cell="0:mass"]').value !== t, table[0]);
    await s.page.reload();
    await s.page.locator('.recipe-grid').waitFor();
    await s.tab('Weigh');
    assert.deepEqual(await s.page.locator('.weigh-cell-target').allInnerTexts(), targets);
    assert.deepEqual((await s.f()).actuals, done);
    // The printed record shows the frozen targets and what was weighed.
    await s.page.getByText('Record details and results from the actual amounts').click();
    const [print] = await Promise.all([s.page.waitForEvent('popup'), s.page.getByRole('button', { name: 'Print record' }).click()]);
    const text = await print.locator('body').innerText();
    masses.forEach((m, i) => assert.ok(text.includes(names[i]) && text.includes(m.toFixed(4)) && text.includes(Number(shown[i]).toFixed(4)), `print: ${names[i]} ${m}`));
    await print.close();
    return s;
  };

let ok = 0;
const failed = [];
const only = process.env.E2E_ONLY && new RegExp(process.env.E2E_ONLY);
const queue = Object.entries(scenarios).filter(([name]) => !only || only.test(name));
const worker = async () => {
  for (let x = queue.shift(); x; x = queue.shift()) {
    const [name, run] = x;
    try {
      const s = await run();
      assert.deepEqual(s.errors, [], 'console errors');
      await s.page.context().close();
      ok++;
      console.log(`✓ ${name}`);
    } catch (e) {
      failed.push(name);
      console.log(`✗ ${name}\n  ${String(e.message).split('\n').slice(0, 8).join('\n  ')}`);
    }
  }
};
await Promise.all([1, 2, 3, 4].map(worker));
await browser.close();
server.kill();
console.log(`\n${ok} of ${ok + failed.length} scenarios passed`);
process.exit(failed.length ? 1 : 0);
