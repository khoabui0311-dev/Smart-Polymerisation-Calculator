/**
 * Recipe preparation and weighing (synthetic data only): readings that cannot be saved, readiness versus arithmetic,
 * planned lots, and the preview of newer library values. One browser profile per scenario, reported separately.
 * Usage: npm run build && node e2e/recipe-weighing.e2e.mjs   (E2E_DIST=<folder> tests another build)
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const PORT = Number(process.env.E2E_PORT ?? 4190);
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

async function open(db, hash = '', size = { width: 1366, height: 768 }) {
  const context = await browser.newContext({ viewport: size, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript(([k, v]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    sessionStorage.setItem('polylab.weigh.view', 'table');
    if (v) localStorage.setItem(k, v);
  }, [KEY, db && JSON.stringify(db)]);
  await page.goto(APP + hash);
  const s = {
    page, errors,
    f: () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).formulations[0], KEY),
    rec: async () => (await s.f()).actuals[0],
    mass: async (i) => { const f = await s.f(); return f.actuals[0]?.entries.find((e) => e.lineId === f.lines[i].id)?.mass; },
    until: (body) => page.waitForFunction(([k, b]) => new Function('f', `return ${b}`)(JSON.parse(localStorage.getItem(k)).formulations[0]), [KEY, body]),
    input: (i) => page.locator('.weigh-actual-input').nth(i),
    alert: page.locator('.weigh-table [data-unsaved-reading]'),
    finalize: page.getByRole('button', { name: /^Finalize/ }),
  };
  return s;
}
const axe = async (page, name) => {
  await page.evaluate(AXE);
  const v = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).join(', ')}`));
  assert.deepEqual(v, [], `accessibility: ${name}`);
};

// Fixture written by the app itself: epoxy–amine example, 10 g DGEBA + IPDA + DBU, no purity stated.
const base = await (async () => {
  const s = await open();
  await s.page.getByRole('button', { name: 'New recipe', exact: true }).click();
  await s.page.getByRole('menuitem', { name: /Epoxy–amine, off/ }).click();
  await s.until('f && f.lines.length === 3');
  const db = await s.page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  await s.page.context().close();
  return db;
})();
const clone = structuredClone;
const f0 = base.formulations[0];
const T = [10, 2.2512, 0.1];
const { history: _h, actuals: _a, ...recipe } = f0;
const weighed = (p = {}) => {
  const db = clone(base);
  db.formulations[0].actuals = [{
    id: 'r1', sampleId: 'S-01', date: '2026-01-01', createdAt: '2026-01-01T00:00:00Z', status: 'draft',
    entries: f0.lines.map((l, i) => ({ lineId: l.id, mass: T[i] })),
    recipe: { revision: f0.revision, capturedAt: '2026-01-01T00:00:00Z', snapshot: clone(recipe) }, ...p,
  }];
  return db;
};
/** IPDA edited in the library after the recipe was made. */
const newer = (db) => {
  const c = db.library.find((x) => x.id === 'builtin_ipda');
  Object.assign(c, { purity: 95, lot: 'B-7', supplier: 'Synthetic Supplier', revision: c.revision + 1 });
  return db;
};
/** Remove DBU in the Recipe tab, the way a user does. */
const removeDBU = async (s) => {
  await s.page.getByRole('tab', { name: /^Recipe/ }).click();
  await s.page.getByRole('row', { name: /DBU/ }).first().getByRole('button', { name: /^Actions for/ }).click();
  await s.page.getByRole('menuitem', { name: 'Remove' }).click();
  await s.until('f.lines.length === 2');
};
const weigh = `#/workspace/${encodeURIComponent(f0.id)}/weigh`;
const recipePage = `#/workspace/${encodeURIComponent(f0.id)}`;

const scenarios = {};
for (const bad of ['-5', 'abc', 'Infinity', '1e999'])
  scenarios[`"${bad}" after a valid reading: marked, not saved, not finalizable`] = async () => {
    const s = await open(weighed(), weigh);
    await s.finalize.waitFor();
    await s.input(0).fill(bad);
    await s.input(0).press('Tab');
    await s.alert.waitFor();
    assert.equal(await s.input(0).inputValue(), bad);
    assert.equal(await s.input(0).getAttribute('aria-invalid'), 'true');
    assert.equal(await s.finalize.count(), 0, 'can be finalized');
    assert.equal(await s.mass(0), 10);
    await axe(s.page, 'unsaved reading');
    await s.page.getByRole('button', { name: 'Keep saved 10 g' }).click();
    assert.equal(await s.input(0).inputValue(), '10');
    await s.finalize.click();
    await s.until("f.actuals[0].status === 'final'");
    assert.equal(await s.mass(0), 10);
    return s;
  };
Object.assign(scenarios, {
  'keyboard: Enter stays on a refused reading, Escape restores, a corrected one is saved and moves on': async () => {
    const s = await open(weighed(), weigh);
    await s.input(0).focus();
    await s.page.keyboard.press('Control+a');
    await s.page.keyboard.type('-5');
    await s.page.keyboard.press('Enter');
    await s.alert.waitFor();
    assert.ok(await s.input(0).evaluate((e) => e === document.activeElement), 'focus left the refused reading');
    await s.page.keyboard.press('Escape');
    assert.equal(await s.input(0).inputValue(), '10');
    assert.equal(await s.alert.count(), 0);
    await s.page.keyboard.press('Control+a');
    await s.page.keyboard.type('x');
    await s.page.keyboard.press('Enter');
    await s.page.keyboard.type('10,05'); // the refused text is selected, so typing replaces it
    await s.page.keyboard.press('Enter');
    assert.ok(await s.input(1).evaluate((e) => e === document.activeElement));
    await s.until('f.actuals[0].entries.some((e) => e.mass === 10.05)');
    assert.equal(await s.alert.count(), 0);
    return s;
  },
  'an unsaved reading survives a change of tab and a reload, still marked and still blocking': async () => {
    const s = await open(weighed(), weigh);
    await s.input(1).fill('2.2.5');
    await s.page.getByRole('tab', { name: /^Recipe/ }).click();
    await s.page.getByRole('tab', { name: /^Weigh/ }).click();
    await s.alert.waitFor();
    assert.equal(await s.input(1).inputValue(), '2.2.5');
    await s.input(0).fill('-1'); // still being typed when the page is reloaded
    await s.page.reload();
    await s.alert.first().waitFor();
    assert.deepEqual([await s.input(0).inputValue(), await s.input(1).inputValue()], ['-1', '2.2.5']);
    assert.equal(await s.finalize.count(), 0);
    assert.equal(await s.page.getByText(/recipe was edited after/).count(), 0, 'a reload is reported as an edit of the recipe');
    assert.deepEqual([await s.mass(0), await s.mass(1)], [10, 2.2512]);
    return s;
  },
  'first reading of a new record refused: no record is made, and it stays marked when the next one starts it': async () => {
    const s = await open(clone(base), weigh);
    await s.input(0).fill('-5');
    await s.input(0).press('Tab');
    await s.alert.waitFor();
    assert.equal((await s.f()).actuals.length, 0);
    await s.input(1).fill('2.2512');
    await s.input(1).press('Tab');
    await s.until('f.actuals.length === 1 && f.actuals[0].entries.some((e) => e.mass === 2.2512)');
    assert.equal(await s.input(0).inputValue(), '-5');
    assert.equal(await s.mass(0), undefined);
    await s.page.locator('[data-weigh-summary]').getByText('1 of 3 weighed').waitFor();
    return s;
  },
  'passing through a field changes nothing: a mass recorded by volume keeps full precision': async () => {
    const db = weighed();
    const l = db.formulations[0].actuals[0].recipe.snapshot.lines[0];
    db.formulations[0].actuals[0].entries[0] = { lineId: l.id, volume: 8.123456789 };
    const s = await open(db, weigh);
    await s.input(0).focus();
    await s.page.keyboard.press('Tab');
    await s.page.keyboard.press('Tab');
    await s.page.waitForTimeout(150);
    assert.deepEqual((await s.rec()).entries[0], { lineId: l.id, volume: 8.123456789 });
    return s;
  },
  'record details: a negative mass or volume is refused there too, and blocks finalizing': async () => {
    const s = await open(weighed(), weigh);
    await s.page.getByText('Record details and results').click();
    const mass = s.page.getByRole('textbox', { name: 'Actual mass Isophorone diamine' });
    await mass.fill('-2');
    await mass.press('Tab');
    await s.page.locator('[data-unsaved-reading]').waitFor();
    assert.equal(await s.mass(1), 2.2512);
    assert.equal(await s.finalize.count(), 0);
    const volume = s.page.getByRole('textbox', { name: 'Actual volume Isophorone diamine' });
    await volume.fill('-3');
    await volume.press('Tab');
    await s.page.waitForTimeout(100);
    assert.equal((await s.rec()).entries.some((e) => e.volume !== undefined), false);
    await axe(s.page, 'record details with unsaved readings');
    return s;
  },
  'pasting masses: one bad line changes nothing and is named; a blank line keeps its material': async () => {
    const s = await open(weighed(), weigh);
    await s.page.getByText('Record details and results').click();
    const paste = async (t) => { await s.page.evaluate((x) => navigator.clipboard.writeText(x), t); await s.page.getByRole('button', { name: 'Paste masses column' }).click(); };
    await paste('9\n-2\n0.2');
    await s.page.getByText(/Nothing was pasted. Line 2 \(IPDA\)/).waitFor();
    assert.deepEqual([await s.mass(0), await s.mass(1), await s.mass(2)], T);
    await paste('9\n\n0.2');
    await s.page.getByText('Pasted 2 masses (g).').waitFor();
    assert.deepEqual([await s.mass(0), await s.mass(1), await s.mass(2)], [9, 2.2512, 0.2]);
    return s;
  },
  'unknown purity: calculated is not "ready"; each input is one click away and only the entered value is stored': async () => {
    const s = await open(clone(base), recipePage);
    await s.page.getByText('Amounts calculated.').waitFor();
    assert.equal(await s.page.getByText('Ready to weigh.').count(), 0);
    for (const [i, name] of ['DGEBA', 'IPDA', 'DBU'].entries()) {
      const chip = s.page.locator('[data-input-checks] button');
      assert.match(await chip.innerText(), new RegExp(`^${3 - i} material`));
      await chip.press('Enter');
      if (!i) await axe(s.page, 'check before weighing');
      await s.page.getByRole('button', { name: `Enter purity of ${name}` }).press('Enter');
      const purity = s.page.getByRole('textbox', { name: 'Purity' });
      await purity.waitFor();
      assert.ok(await purity.evaluate((e) => e === document.activeElement), 'purity is not focused');
      assert.equal(await purity.inputValue(), '', 'a missing value was filled in');
      await s.page.keyboard.type('98');
      await s.page.keyboard.press('Tab');
      await s.page.getByRole('button', { name: 'Save material' }).press('Enter');
      await s.until(`f.lines[${i}].chemical.purity === 98`);
    }
    await s.page.getByText('Ready to weigh.').waitFor();
    assert.equal(await s.page.locator('[data-input-checks]').count(), 0);
    return s;
  },
  'going on with the assumptions is possible, stays visible at the bench, and stores no accepted value': async () => {
    const s = await open(clone(base), recipePage);
    await s.page.locator('[data-input-checks] button').click();
    await s.page.getByRole('button', { name: 'Weigh with these assumptions' }).click();
    await s.page.locator('[data-weigh-assumptions]').getByText(/Purity of 3 materials not stated, 100 % assumed/).waitFor();
    assert.deepEqual((await s.f()).lines, f0.lines);
    await s.page.getByRole('button', { name: 'Review', exact: true }).click();
    await s.page.getByRole('textbox', { name: 'Purity' }).waitFor();
    return s;
  },
  'next target shows the planned lot of the frozen recipe, also after the recipe gets another lot': async () => {
    const db = weighed({ entries: [] });
    const [r, f] = [db.formulations[0].actuals[0], db.formulations[0]];
    Object.assign(r.recipe.snapshot.lines[0].chemical, { lot: 'A-1', supplier: 'Planned Supplier' });
    Object.assign(f.lines[0].chemical, { lot: 'Z-9', supplier: 'Later Supplier' });
    const s = await open(db, weigh);
    const row = s.page.locator('.weigh-table tr[data-next]');
    assert.match(await row.innerText(), /Planned: lot A-1 · Planned Supplier/);
    const lot = row.getByRole('textbox', { name: /^Lot used of/ });
    assert.equal(await lot.inputValue(), '', 'a planned lot is not taken as the lot used');
    await row.getByRole('button', { name: 'Same as planned' }).press('Enter');
    await s.until("f.actuals[0].entries[0].lot === 'A-1'");
    await lot.fill('A-2');
    await s.input(0).focus();
    await s.until("f.actuals[0].entries[0].lot === 'A-2' && f.actuals[0].entries[0].mass === undefined");
    assert.match(await row.innerText(), /Not the planned lot: purity and other values are still those of lot A-1/);
    await s.input(0).fill('10');
    await s.input(0).press('Enter');
    assert.match(await row.innerText(), /IPDA[^]*Planned: lot unknown · supplier unknown/);
    await s.until("f.actuals[0].entries[0].mass === 10 && f.actuals[0].entries[0].lot === 'A-2'");
    assert.match(await s.page.locator('.weigh-table tbody tr').first().innerText(), /Lot used: A-2/);
    return s;
  },
  'refused reading of a material that is then removed: the rest can be weighed and finalized, by mouse and keyboard': async () => {
    let s;
    for (const press of [(b) => b.click(), async (b) => (await b.focus(), await s.page.keyboard.press('Enter'))]) {
      s = await open(clone(base), weigh);
      await s.input(2).fill('-5');
      await s.input(2).press('Tab');
      await s.alert.waitFor();
      await removeDBU(s);
      await s.page.getByRole('tab', { name: /^Weigh/ }).click();
      assert.equal(await s.alert.count(), 0);
      for (const i of [0, 1]) {
        await s.input(i).fill(String(T[i]));
        await s.input(i).press('Enter');
      }
      await s.page.getByText('All 2 materials weighed, all within ±1 %.').waitFor();
      await press(s.finalize);
      await s.until("f.actuals[0]?.status === 'final'");
      assert.deepEqual([await s.mass(0), await s.mass(1)], [10, 2.2512]);
    }
    return s;
  },
  'undoing that removal brings the refused reading back, marked': async () => {
    const s = await open(clone(base), weigh);
    await s.input(2).fill('-5');
    await s.input(2).press('Tab');
    await removeDBU(s);
    await s.page.getByRole('button', { name: 'Undo', exact: true }).click();
    await s.until('f.lines.length === 3');
    await s.page.getByRole('tab', { name: /^Weigh/ }).click();
    await s.alert.waitFor();
    assert.equal(await s.input(2).inputValue(), '-5');
    return s;
  },
  'record with its own recipe: removing the material from the recipe changes nothing, its refused reading still blocks in view': async () => {
    const s = await open(weighed(), weigh);
    await s.input(2).fill('-5');
    await s.input(2).press('Tab');
    await s.alert.waitFor();
    await removeDBU(s);
    await s.page.getByRole('tab', { name: /^Weigh/ }).click();
    await s.alert.waitFor();
    assert.equal(await s.finalize.count(), 0);
    await s.page.getByRole('button', { name: 'Go to the reading' }).click();
    assert.ok(await s.input(2).evaluate((e) => e === document.activeElement));
    await s.page.keyboard.press('Escape');
    await s.finalize.click();
    await s.until("f.actuals[0].status === 'final'");
    assert.deepEqual((await s.rec()).entries.map((e) => e.mass), T);
    return s;
  },
  'record without its own recipe: a removed material neither blocks unseen nor loses its recorded mass': async () => {
    const db = weighed();
    delete db.formulations[0].actuals[0].recipe;
    const s = await open(db, weigh);
    const dbu = async () => (await s.rec()).entries.find((e) => e.lineId === f0.lines[2].id)?.mass;
    await s.input(2).fill('-5');
    await s.input(2).press('Tab');
    await s.alert.waitFor();
    await removeDBU(s);
    await s.page.getByRole('tab', { name: /^Weigh/ }).click();
    await s.input(0).fill('10.02');
    await s.input(0).press('Enter');
    await s.until('f.actuals[0].entries.some((e) => e.mass === 10.02)');
    assert.equal(await dbu(), 0.1, 'a corrected reading dropped the mass of the removed material');
    await s.page.getByText('Record details and results').click();
    await s.page.evaluate(() => navigator.clipboard.writeText('10.01\n2.25'));
    await s.page.getByRole('button', { name: 'Paste masses column' }).click();
    await s.until('f.actuals[0].entries.some((e) => e.mass === 10.01)');
    assert.equal(await dbu(), 0.1, 'pasting dropped the mass of the removed material');
    await s.page.locator('[data-removed-readings]').getByText(/0\.1000 g/).waitFor();
    await axe(s.page, 'mass of a removed material');
    await s.finalize.click();
    await s.until("f.actuals[0].status === 'final'");
    assert.equal(await dbu(), 0.1);
    return s;
  },
  'refused stock concentration: once the material is no longer a stock solution, it does not block unseen': async () => {
    const db = weighed();
    delete db.formulations[0].actuals[0].recipe;
    db.formulations[0].lines[2].stock = { basis: 'wt_percent', value: 50 };
    db.formulations[0].actuals[0].entries[2].mass = 0.2;
    const s = await open(db, weigh);
    await s.page.getByText('Record details and results').click();
    const c = s.page.locator('fieldset table').getByLabel(/^Actual stock concentration/);
    await c.fill('-1');
    await c.press('Tab');
    await s.page.locator('[data-unsaved-reading]').waitFor();
    assert.equal(await s.finalize.count(), 0);
    await s.page.getByRole('tab', { name: /^Recipe/ }).click();
    await s.page.getByRole('button', { name: /^DBU/ }).first().click();
    await s.page.getByRole('checkbox', { name: 'Dispensed as a stock solution' }).uncheck();
    await s.page.getByRole('button', { name: 'Done' }).click();
    await s.page.getByRole('tab', { name: /^Weigh/ }).click();
    await s.input(2).fill('0.1');
    await s.input(2).press('Enter');
    await s.finalize.click();
    await s.until("f.actuals[0].status === 'final'");
    return s;
  },
  'newer library values: old → new first, pinned by default, applied only to chosen materials, one undo': async () => {
    const s = await open(newer(weighed()), recipePage);
    const compare = s.page.getByRole('button', { name: 'Compare with the library…' });
    await compare.press('Enter');
    const d = s.page.getByRole('dialog', { name: 'Newer library values' });
    const cells = (await d.locator('tbody tr').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
    assert.deepEqual(cells, ['Purity unknown 95 %', 'Lot not used in calculations unknown B-7', 'Supplier not used in calculations unknown Synthetic Supplier']);
    assert.equal(await d.getByRole('checkbox').isChecked(), false);
    assert.equal(await d.getByRole('button', { name: 'Apply' }).isDisabled(), true);
    await axe(s.page, 'library preview');
    await s.page.keyboard.press('Escape');
    assert.deepEqual((await s.f()).lines, f0.lines);
    await compare.click();
    await d.getByRole('checkbox').press('Space');
    await d.getByRole('button', { name: 'Apply to 1 material' }).press('Enter');
    await s.until("f.lines[1].chemical.purity === 95 && f.lines[1].chemical.lot === 'B-7'");
    const after = await s.f();
    assert.deepEqual([after.lines[0], after.lines[2]], [f0.lines[0], f0.lines[2]]);
    assert.deepEqual(after.actuals[0].recipe.snapshot, recipe, 'the frozen recipe changed');
    await s.page.getByRole('button', { name: 'Undo', exact: true }).click();
    await s.until('f.lines[1].chemical.purity === undefined');
    assert.deepEqual((await s.f()).lines, f0.lines);
    return s;
  },
  'keyboard only: recipe → weigh → three readings → finalize → reload gives the same record': async () => {
    const s = await open(clone(base), recipePage);
    await s.page.getByRole('button', { name: 'Start weighing' }).focus();
    await s.page.keyboard.press('Enter');
    await s.input(0).waitFor();
    await s.page.waitForFunction(() => document.activeElement?.classList.contains('weigh-actual-input'));
    for (const v of T) {
      await s.page.keyboard.type(String(v));
      await s.page.keyboard.press('Enter');
    }
    await s.finalize.focus();
    await s.page.keyboard.press('Enter');
    await s.until("f.actuals[0]?.status === 'final'");
    const before = await s.f();
    assert.deepEqual(before.actuals.length, 1);
    assert.deepEqual([await s.mass(0), await s.mass(1), await s.mass(2)], T);
    assert.deepEqual(before.lines, f0.lines);
    assert.deepEqual(before.constraints, f0.constraints);
    await s.page.reload();
    await s.page.getByText(/Finalized \d/).waitFor();
    assert.deepEqual((await s.f()).actuals, before.actuals);
    return s;
  },
  'one material at a time: the bottles of the library are offered, an expired one is marked, and the choice is stored and printed': async () => {
    const db = weighed({ entries: [] });
    const c = db.library.find((x) => x.id === 'builtin_ipda');
    c.lot = 'L-1';
    c.bottles = [
      { id: 'b1', label: 'Bottle 1', useBy: '2020-01-31' },
      { id: 'b2', label: 'Bottle 2', openedOn: '2026-01-02' },
      { id: 'b3', label: 'Bottle 3', emptiedOn: '2026-01-03' },
    ];
    db.formulations[0].lines[1].chemical.lot = 'L-1';
    const s = await open(db, weigh);
    await s.page.getByRole('button', { name: 'One at a time' }).click();
    const list = s.page.locator('[data-weigh-list]');
    await list.getByRole('button', { name: /IPDA/ }).click();
    const box = s.page.locator('[data-bottle-choice]');
    assert.equal(await box.getByText('Bottle 3').count(), 0, 'an emptied bottle is offered');
    assert.match(await box.innerText(), /Bottle 1[^]*past/i);
    assert.equal(await box.locator('input:checked').count(), 0, 'a bottle was assumed');
    await box.getByLabel(/Bottle 2/).check();
    await s.until("f.actuals[0].entries.some((e) => e.bottle === 'Bottle 2' && e.lot === 'L-1')");
    await axe(s.page, 'bottle choice');
    await s.page.reload();
    await list.getByText(/L-1, Bottle 2/).waitFor();
    assert.deepEqual((await s.f()).lines.map((l) => l.chemical.id), f0.lines.map((l) => l.chemical.id));
    return s;
  },
  '1366×768 at 100, 125 and 150 %: no sideways scrolling; the action, its checks and the next target are in view': async () => {
    let s;
    for (const [width, height] of [[1366, 768], [1093, 614], [911, 512]]) {
      s = await open(newer(weighed({ entries: [] })), recipePage, { width, height });
      const inView = async (l, what) => {
        const b = await l.boundingBox();
        assert.ok(b && b.y >= 0 && b.y + b.height <= height && b.x >= 0 && b.x + b.width <= width, `${what} is not in view at ${width}×${height}`);
      };
      const fits = async (what) => assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${what} scrolls sideways at ${width}×${height}`);
      await inView(s.page.getByRole('button', { name: 'Start weighing' }), 'Start weighing');
      await inView(s.page.locator('[data-input-checks] button'), 'the check before weighing');
      await fits('Recipe');
      await s.page.getByRole('button', { name: 'Compare with the library…' }).click();
      await inView(s.page.getByRole('button', { name: "Keep this recipe's values" }), 'keep values');
      await s.page.keyboard.press('Escape');
      await s.page.getByRole('button', { name: 'Start weighing' }).click();
      await inView(s.page.locator('tr[data-next] .weigh-actual-input'), 'the next reading');
      await inView(s.page.locator('tr[data-next] [data-actual-lot]'), 'the lot of the next material');
      await fits('Weigh');
    }
    return s;
  },
});

let failed = 0;
const only = process.env.E2E_ONLY;
const list = Object.entries(scenarios).filter(([n]) => !only || n.includes(only));
for (const [name, run] of list) {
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
console.log(`\nRecipe and weighing: ${list.length - failed} of ${list.length} scenarios passed.`);
process.exit(failed ? 1 : 0);
