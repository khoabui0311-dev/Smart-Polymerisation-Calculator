/**
 * Recipe settings (synthetic data only): what the batch mass refers to, the phr reference, clicks that must not be lost
 * when a field is left, purity feedback, and what stays unchanged in stored recipes and records.
 * One browser profile per scenario, four at a time.
 * Usage: npm run build && node e2e/recipe-setup.e2e.mjs   (E2E_DIST=<folder> tests another build)
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const PORT = Number(process.env.E2E_PORT ?? 4191);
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

async function open({ example, db, tab = '', view = 'builder', size = [1366, 768] }) {
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript(([k, v, w]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    sessionStorage.setItem('polylab.recipe.view', w);
    if (v) localStorage.setItem(k, v);
  }, [KEY, db && JSON.stringify(db), view]);
  await page.goto(APP + (db ? `#/workspace/${encodeURIComponent(db.formulations[0].id)}${tab}` : ''));
  if (example) {
    await page.getByRole('button', { name: 'New formulation', exact: true }).click();
    await page.getByRole('menuitem', { name: example }).click();
    await page.locator('.recipe-grid').waitFor();
  }
  const s = {
    page, errors,
    db: () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY),
    f: async () => (await s.db()).formulations[0],
    until: (body) => page.waitForFunction(([k, b]) => new Function('f', `return ${b}`)(JSON.parse(localStorage.getItem(k)).formulations[0]), [KEY, body]),
    /** Batch targets as [basis, grams]. */
    sizes: async () => (await s.f()).constraints.filter((c) => c.type === 'value' && !c.ownerLineId).map((c) => [c.target.basis, +c.value.toPrecision(10)]),
    total: () => page.locator('[data-cell="total:mass"]').inputValue(),
    target: async (name) => {
      await page.getByRole('button', { name: 'Add target', exact: true }).press('Enter');
      await page.getByRole('menuitem', { name }).press('Enter');
    },
    /** A real click: the button goes down where it is, and up at the same place, whatever has moved meanwhile. */
    click: async (l) => {
      await l.scrollIntoViewIfNeeded();
      const b = await l.boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + Math.min(6, b.height / 2));
      await page.mouse.down();
      await page.mouse.up();
    },
    undo: () => page.getByRole('button', { name: 'Undo', exact: true }).click(),
    // Not audited here: the material rows of the Builder. Their name leaves out the visible mass, as before this suite (backlog).
    axe: async (name) => {
      await page.evaluate(AXE);
      const v = await page.evaluate(async () => (await window.axe.run({ exclude: [['.builder-material-row']] }, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).join(', ')}`));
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
const vu = await fixture(VU);
/** Open the phr editor of a material from the keyboard. */
const phrOf = async (s, name) => {
  await s.target(/^phr/);
  await s.page.getByRole('menuitem', { name, exact: true }).press('Enter');
  return s.page.getByRole('dialog');
};

const scenarios = {
  'batch: one input, its basis in words, and the other mass shown beside it': async () => {
    const s = await open({ example: THIOL });
    assert.equal(await s.page.getByText('Prepare', { exact: true }).count(), 1);
    assert.equal(await s.page.getByLabel('Basis of the batch target').inputValue(), 'reactive');
    assert.match(await s.page.locator('[data-batch-derived]').innerText(), /Total to weigh 5\.0500 g/);
    await s.axe('recipe with a batch target');
    return s;
  },
  'batch: total and reactive mass can both be set; a conflict keeps both and each way out states its result': async () => {
    const s = await open({ example: THIOL });
    await s.target(/total mass/);
    await s.page.waitForFunction(() => document.activeElement?.closest('[data-batch-draft]'));
    assert.deepEqual(await s.sizes(), [['reactive', 5]], 'asking for a size stored one');
    await s.page.keyboard.type('10');
    await s.page.keyboard.press('Enter');
    const box = s.page.locator('[data-batch-conflict]');
    await box.waitFor();
    assert.deepEqual(await s.sizes(), [['reactive', 5], ['total', 10]]);
    await box.getByRole('button', { name: /^Keep 5\.0000 g of reactive components → 5\.0500 g in total/ }).waitFor();
    await s.axe('batch sizes in conflict');
    await box.getByRole('button', { name: /^Keep 10\.0000 g in total .* → 9\.9010 g of reactive components/ }).press('Enter');
    await s.until('f.constraints.filter((c) => c.type === "value").length === 1');
    assert.deepEqual([await s.sizes(), await s.total()], [[['total', 10]], '10.0000']);
    await s.undo();
    await box.waitFor();
    assert.deepEqual(await s.sizes(), [['reactive', 5], ['total', 10]]);
    return s;
  },
  'batch: changing the basis asks what stays, by keyboard; cancel changes nothing': async () => {
    const s = await open({ example: THIOL });
    const before = await s.f();
    const basis = s.page.getByLabel('Basis of the batch target');
    await basis.selectOption('total');
    const ask = s.page.locator('[data-batch-change]');
    await ask.waitFor();
    assert.deepEqual((await s.f()).constraints, before.constraints, 'changed before the choice');
    await s.axe('basis change');
    await ask.getByRole('button', { name: 'Cancel' }).press('Enter');
    assert.equal(await basis.inputValue(), 'reactive');
    await basis.selectOption('total');
    await ask.getByRole('button', { name: /^The recipe: 5\.0500 g in total/ }).press('Enter');
    await s.until('f.constraints[0].target.basis === "total"');
    assert.deepEqual([await s.sizes(), await s.total()], [[['total', 5.05]], '5.0500']);
    await s.undo();
    await s.until('f.constraints[0].target.basis === "reactive"');
    await basis.selectOption('total');
    await ask.getByRole('button', { name: /^The number: 5\.0000 g in total/ }).click();
    await s.until('f.constraints[0].target.basis === "total"');
    assert.deepEqual([await s.sizes(), await s.total()], [[['total', 5]], '5.0000']);
    return s;
  },
  'batch: without a target the size follows the entered amounts and can be scaled on either basis': async () => {
    const s = await open({ example: EPOXY });
    const before = await s.f();
    const mass = s.page.getByLabel('Batch mass (g)', { exact: true });
    const total = await mass.inputValue();
    assert.equal(total, await s.total());
    await s.page.getByLabel('Basis of the batch mass').selectOption('reactive');
    assert.notEqual(await mass.inputValue(), total);
    assert.deepEqual((await s.f()).constraints, before.constraints);
    await mass.fill('20');
    await mass.press('Enter');
    await s.page.waitForFunction(() => /Total to weigh/.test(document.querySelector('[data-batch-derived]')?.textContent));
    await s.until('f.constraints[0].value > 10');
    assert.equal((await s.f()).constraints.length, before.constraints.length, 'a target was added');
    assert.equal(await mass.inputValue(), '20.0000');
    await s.undo();
    await s.until('f.constraints[0].value === 10');
    return s;
  },
  'batch: "New formulation" says what its batch size refers to, and lets you choose': async () => {
    const s = await open({});
    await s.page.getByRole('button', { name: 'New formulation', exact: true }).click();
    const d = s.page.getByRole('dialog', { name: 'New formulation' }); // the empty Workspace shows the same form
    const basis = d.getByLabel('What the batch size refers to');
    assert.equal(await basis.inputValue(), 'total');
    await d.getByLabel('Reaction', { exact: true }).selectOption('epoxy_amine');
    assert.equal(await basis.inputValue(), 'reactive');
    await basis.selectOption('total');
    await d.getByRole('button', { name: 'Create', exact: true }).click();
    await s.until('f');
    assert.deepEqual(await s.sizes(), [['total', 5]]);
    return s;
  },
  'phr in a reactive recipe: the reference is asked for, nothing is preselected, and mass and denominator are shown': async () => {
    const s = await open({ example: VU });
    const before = await s.f();
    const d = await phrOf(s, 'TREN');
    await d.getByLabel('phr', { exact: true }).last().waitFor();
    assert.equal(await d.locator('[data-phr-reference] input:checked').count(), 0, 'a resin was preselected');
    await s.page.keyboard.type('5');
    await d.getByRole('button', { name: 'Apply' }).press('Enter');
    await d.getByRole('alert').getByText(/Choose the material/).waitFor();
    assert.deepEqual((await s.f()).constraints, before.constraints);
    await d.locator('[data-phr-reference]').getByRole('checkbox', { name: /TMP-AcAc/ }).press('Space');
    assert.match(await d.locator('[data-phr-preview]').innerText(), /5 g TREN per 100 g TMP-AcAc[^]*Reference 1\.9540 g[^]*TREN 0\.0977\d* g to weigh[^]*Recalculated: .*MXDA/);
    await s.axe('phr reference');
    await d.getByRole('button', { name: 'Apply' }).press('Enter');
    await s.until('f.resinLineIds');
    const f = await s.f();
    assert.deepEqual(f.resinLineIds, [f.lines[0].id]);
    await s.page.getByText('Amounts calculated.').waitFor();
    await s.undo(); // target and reference are one step
    await s.until('!f.resinLineIds');
    assert.deepEqual((await s.f()).constraints, before.constraints);
    return s;
  },
  'phr stored without a reference: opens unchanged, and the status leads to the choice': async () => {
    const db = structuredClone(vu);
    const f = db.formulations[0];
    const tren = f.lines[2].id;
    f.constraints = f.constraints.map((c) => (c.ownerLineId === tren ? { id: 'phr1', type: 'ratio', num: { type: 'line', lineId: tren }, numQuantity: 'mass', den: { type: 'basis', basis: 'resin' }, denQuantity: 'mass', value: 5, scale: 'phr', ownerLineId: tren } : c));
    const s = await open({ db });
    await s.page.getByTestId('calc-status').getByText('Choose what the 100 parts of phr refer to.').waitFor();
    assert.deepEqual([(await s.f()).constraints, (await s.f()).resinLineIds], [f.constraints, undefined]);
    await s.page.getByRole('button', { name: 'Choose the phr reference…' }).press('Enter');
    const d = s.page.getByRole('dialog');
    assert.equal(await d.getByLabel('phr', { exact: true }).last().inputValue(), '5');
    await d.getByRole('checkbox', { name: /TMP-AcAc/ }).check();
    await d.getByRole('button', { name: 'Apply' }).click();
    await s.page.getByText('Amounts calculated.').waitFor();
    return s;
  },
  'phr: a new reference names the other targets it changes': async () => {
    const s = await open({ example: /^Rubber/ });
    const d = await phrOf(s, 'Zinc oxide');
    assert.equal(await d.locator('[data-phr-reference] input:checked').count(), 2);
    assert.match(await d.innerText(), /The polymers of this recipe/);
    await d.getByRole('button', { name: 'Apply' }).click();
    await d.waitFor({ state: 'detached' });
    assert.equal((await s.f()).resinLineIds, undefined, 'an unchanged reference was stored');
    const e = await phrOf(s, 'Zinc oxide');
    await e.getByRole('checkbox', { name: /Base rubber 2/ }).uncheck();
    assert.match(await e.getByRole('note').innerText(), /also changes: .*40 phr/);
    return s;
  },
  'purity: text that is not a purity is named and cannot be saved; a correct one is saved with the first click': async () => {
    const s = await open({ db: epoxy });
    await s.page.locator('[data-input-checks] button').click();
    await s.page.getByRole('button', { name: 'Enter purity of IPDA' }).click();
    const purity = s.page.getByRole('textbox', { name: 'Purity' });
    const save = s.page.getByRole('button', { name: 'Save material' });
    for (const bad of ['abc', '-5', '1e999']) {
      await purity.fill(bad);
      await s.page.locator('[data-bad-purity]').getByText(bad).waitFor();
      assert.equal(await save.isDisabled(), true);
    }
    await s.axe('refused purity');
    await purity.fill('150');
    assert.equal(await save.isDisabled(), true);
    await purity.fill('98');
    await s.click(save);
    await s.until('f.lines[1].chemical.purity === 98');
    return s;
  },
  'another value of a material that cannot be read is not dropped on saving': async () => {
    const s = await open({ db: epoxy });
    await s.page.locator('[data-input-checks] button').click();
    await s.page.getByRole('button', { name: 'Enter purity of IPDA' }).click();
    const density = s.page.getByRole('textbox', { name: 'Density' });
    await density.fill('0,9x');
    await s.page.getByRole('button', { name: 'Save material' }).press('Enter');
    await s.page.getByText(/^Not saved: the marked value/).waitFor();
    assert.ok(await density.evaluate((e) => e === document.activeElement));
    return s;
  },
  'paste message: belongs to the record that was pasted into': async () => {
    const db = structuredClone(epoxy);
    const f = db.formulations[0];
    const rec = (id) => ({ id, sampleId: id, date: '2026-01-01', createdAt: '2026-01-01T00:00:00Z', status: 'draft', entries: f.lines.map((l) => ({ lineId: l.id })) });
    f.actuals = [rec('S-01'), rec('S-02')];
    const s = await open({ db, tab: '/weigh' });
    await s.page.getByText('Record details and results').click();
    await s.page.evaluate(() => navigator.clipboard.writeText('10\n2.2512\n0.1'));
    await s.page.getByRole('button', { name: 'Paste masses column' }).click();
    await s.page.locator('[data-paste-result]').waitFor();
    await s.page.getByLabel('Lab record', { exact: true }).selectOption('S-01');
    await s.page.waitForTimeout(100);
    assert.equal(await s.page.locator('[data-paste-result]').count(), 0);
    assert.equal((await s.f()).actuals[0].entries.some((e) => e.mass !== undefined), false);
    return s;
  },
  'a batch message does not take the click that leaves the field': async () => {
    const s = await open({ example: EPOXY, size: [1920, 1080] });
    const mass = s.page.locator('.recipe-setup [aria-label*="atch mass (g)"]').first();
    await mass.fill('25');
    await s.click(s.page.getByRole('button', { name: 'Check the analysis' }));
    await s.page.waitForFunction(() => location.hash.endsWith('/analysis'));
    await s.page.getByTestId('workspace-message').getByText(/Batch scaled/).waitFor();
    return s;
  },
  'stored recipe and record: edits of batch and phr keep a mass of a removed material, also after reload and finalizing': async () => {
    const db = structuredClone(epoxy);
    const f = db.formulations[0];
    f.actuals = [{ id: 'r1', sampleId: 'S-01', date: '2026-01-01', createdAt: '2026-01-01T00:00:00Z', status: 'draft', entries: [...f.lines.map((l, i) => ({ lineId: l.id, mass: [10, 2.2512, 0.1][i] })), { lineId: 'removed_line', mass: 0.333 }] }];
    const s = await open({ db });
    assert.deepEqual((await s.f()).actuals, f.actuals);
    const mass = s.page.getByLabel('Batch mass (g)', { exact: true });
    await mass.fill('24.7024');
    await mass.press('Enter');
    await s.until('f.constraints[0].value > 19');
    const d = await phrOf(s, 'DBU');
    await d.getByLabel('phr', { exact: true }).last().fill('2');
    await d.getByRole('button', { name: 'Apply' }).click();
    await s.until('f.constraints.some((c) => c.scale === "phr" && c.value === 2)');
    assert.deepEqual((await s.f()).actuals, f.actuals);
    await s.undo();
    await s.undo();
    await s.until('f.constraints[0].value === 10');
    await s.page.reload();
    await s.page.getByRole('tab', { name: /^Weigh/ }).click();
    await s.page.locator('[data-removed-readings]').getByText(/0\.3330 g/).waitFor();
    await s.page.getByRole('button', { name: /^Finalize/ }).focus();
    await s.page.keyboard.press('Enter');
    await s.until("f.actuals[0].status === 'final'");
    assert.deepEqual((await s.f()).actuals[0].entries, f.actuals[0].entries);
    assert.deepEqual((await s.f()).constraints, f.constraints);
    return s;
  },
  'all six examples: opening, showing the settings and leaving every batch field stores nothing': async () => {
    let s;
    for (const example of EXAMPLES) {
      s = await open({ example });
      const pick = async () => { const { lines, constraints, reactions, resinLineIds, actuals } = await s.f(); return { lines, constraints, reactions, resinLineIds, actuals }; };
      const before = await pick();
      for (const i of await s.page.locator('[data-batch-targets] input').all()) {
        await i.focus();
        await i.press('Tab');
      }
      await s.page.getByRole('button', { name: 'Spreadsheet', exact: true }).click();
      await s.page.reload();
      await s.page.locator('.recipe-grid').waitFor();
      assert.deepEqual(await pick(), before, String(example));
      assert.deepEqual(s.errors, []);
      if (example !== EXAMPLES.at(-1)) await s.page.context().close();
    }
    return s;
  },
  'laptop: the recipe table starts early, tabs are whole, nothing overflows at 100, 125 and 150 %': async () => {
    let s;
    for (const [size, builder, sheet] of [[[1366, 768], 600, 330], [[1093, 614], 680, 345], [[911, 512], 760, 420]])
      for (const [view, limit] of [['builder', builder], ['spreadsheet', sheet]]) {
        s = await open({ example: THIOL, size, view });
        const r = await s.page.evaluate(() => ({ top: document.querySelector('.recipe-grid').getBoundingClientRect().top, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, tabs: ((t) => t.scrollWidth - t.clientWidth)(document.querySelector('.recipe-tabs')) }));
        assert.ok(r.top <= limit, `${size} ${view}: table at ${r.top}, limit ${limit}`);
        assert.deepEqual([r.wide, r.tabs], [0, 0], `${size} ${view}`);
        if (size[0] !== 911 || view !== 'spreadsheet') await s.page.context().close();
      }
    return s;
  },
};
const series = async () => {
  const s = await open({ example: EPOXY });
  await s.page.getByRole('tab', { name: /^Series/ }).click();
  const field = (l) => s.page.getByLabel(l, { exact: true });
  return { s, field, button: s.page.getByRole('button', { name: 'Generate series' }), done: (n) => s.page.getByText(`Results (${n} samples)`).waitFor() };
};
Object.assign(scenarios, {
  'series: the first click on Generate works right after typing the end value': async () => {
    const { s, field, button, done } = await series();
    await field('From').fill('0.8');
    await field('To').fill('1.2');
    await s.click(button);
    await done(5);
    return s;
  },
  'series: also when the list of values gets longer than one line': async () => {
    const { s, field, button, done } = await series();
    await field('From').fill('0.8');
    await field('To').fill('1.2');
    await field('To').press('Tab');
    await field('Samples').fill('31');
    await s.click(button);
    await done(31);
    return s;
  },
  'series: also after a refused try; and by keyboard': async () => {
    const { s, field, button, done } = await series();
    await field('From').fill('0.8');
    await s.click(button);
    await s.page.getByText(/^Enter a range/).waitFor();
    await field('To').fill('1.2');
    await s.click(button);
    await done(5);
    const k = await series();
    await k.field('From').focus();
    await k.s.page.keyboard.type('0.8');
    await k.s.page.keyboard.press('Tab');
    await k.s.page.keyboard.type('1.2');
    for (const key of ['Tab', 'Tab', 'Tab', 'Enter']) await k.s.page.keyboard.press(key);
    await k.done(5);
    await k.s.axe('series');
    await s.page.context().close();
    return k.s;
  },
  'series: too many samples are refused, Escape restores a field, and nothing is stored before saving': async () => {
    const { s, field, button } = await series();
    await field('From').fill('0.8');
    await field('To').fill('1.2');
    await field('Samples').fill('1000000000');
    await s.click(button);
    await s.page.getByRole('alert').getByText('At most 50 samples per series.').waitFor();
    await field('Samples').fill('7');
    await field('Samples').press('Escape');
    assert.equal(await field('Samples').inputValue(), '1000000000');
    await field('Samples').fill('');
    assert.equal(await s.page.locator('[data-series-values]').innerText(), '');
    assert.equal((await s.db()).formulations.length, 1);
    return s;
  },
  'add material: coming back to the field at once keeps its list open': async () => {
    const s = await open({ example: EPOXY });
    const add = s.page.getByRole('combobox', { name: 'Add material' });
    await add.click();
    await add.evaluate((el) => new Promise((done) => (el.blur(), setTimeout(() => (el.focus(), done()), 60))));
    await add.fill('Water');
    await s.page.waitForTimeout(300);
    assert.equal(await s.page.getByRole('listbox').count(), 1);
    await s.page.getByLabel('Batch mass').or(s.page.locator('[data-batch-input] input')).first().click();
    await s.page.getByRole('listbox').waitFor({ state: 'detached' });
    return s;
  },
});

let ok = 0;
const failed = [];
const queue = Object.entries(scenarios);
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
