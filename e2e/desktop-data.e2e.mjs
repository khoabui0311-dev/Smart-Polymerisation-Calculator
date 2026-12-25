/**
 * Data preservation across install / upgrade / uninstall of the desktop app.
 * Uses the app's REAL data folder (%APPDATA%\PolyLab AI on Windows) — run it on a CI runner or a test
 * machine, not on a computer with data you care about.
 *
 *   POLYLAB_APP=<exe> node e2e/desktop-data.e2e.mjs seed      → creates a formulation named MARKER, weighs and finalizes it
 *   POLYLAB_APP=<exe> node e2e/desktop-data.e2e.mjs check     → this version: the same recipe and lab record are there, and it calculates
 *   POLYLAB_APP=<exe> node e2e/desktop-data.e2e.mjs rollback  → the same, with an older version installed again
 *
 * What was seeded is kept in POLYLAB_SEED (default: a file in the temporary folder) for the comparison.
 *
 * The seed step runs in an OLDER version (an upgrade test): use only controls and wording that version has. Solved recipes say
 * "Ready to weigh." up to 2.2.0-rc.2 and "Amounts calculated." since.
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';

const { _electron: electron } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const mode = process.argv[2];
const exe = process.env.POLYLAB_APP;
assert.ok(exe, 'set POLYLAB_APP to the installed executable');
assert.ok(['seed', 'check', 'rollback'].includes(mode), 'usage: desktop-data.e2e.mjs seed|check|rollback');
const MARKER = 'Upgrade persistence marker';
const SOLVED = /^(Ready to weigh|Amounts calculated)\.$/;
const seedFile = process.env.POLYLAB_SEED ?? join(tmpdir(), 'polylab-upgrade-seed.json');

const app = await electron.launch({ executablePath: exe, args: process.platform === 'linux' ? ['--no-sandbox'] : [] });
try {
  const win = await app.firstWindow();
  win.setDefaultTimeout(15000);
  win.on('dialog', (d) => d.accept());
  await win.getByRole('navigation', { name: 'Main' }).waitFor();
  const version = await app.evaluate(({ app }) => app.getVersion());
  const userData = await app.evaluate(({ app }) => app.getPath('userData'));
  const appName = await app.evaluate(({app})=>app.getName());
  const legacyProfile=await app.evaluate(({app})=>app.getPath('appData'));
  assert.equal(userData,join(legacyProfile,'PolyLab AI'),'legacy userData path must be preserved');
  if(mode==='check'){
    const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
    assert.equal(appName,pkg.productName);
    assert.equal(version,pkg.version);
    assert.equal(await app.evaluate(({app})=>app.getPath('sessionData')),userData);
  }
  /** The recipe, its lab records and saved versions as stored. */
  const stored = () => win.evaluate((name) => {
    const f = JSON.parse(localStorage.getItem('polylab.db.v1')).formulations.filter((x) => x.name === name);
    return f.map(({ id, lines, constraints, reactions, actuals, history }) => ({ id, lines, constraints, reactions, actuals, history }));
  }, MARKER);
  console.log(`${mode}: ${appName} ${version}, data folder ${userData}`);
  if (mode === 'seed') {
    await win.getByRole('button', { name: /Vinylogous urethane vitrimer/ }).click();
    await win.getByText(SOLVED).waitFor();
    await win.getByLabel('Formulation name').fill(MARKER);
    await win.getByLabel('Formulation name').press('Enter');
    await win.getByRole('tab', { name: /^Weigh/ }).click();
    const targets = await win.locator('.weigh-cell-target').allInnerTexts();
    for (const [i, t] of targets.entries()) {
      await win.locator('.weigh-actual-input').nth(i).fill(t);
      await win.locator('.weigh-actual-input').nth(i).press('Enter');
    }
    await win.getByRole('button', { name: 'Finalize record' }).click();
    await win.getByText(/Finalized \d/).waitFor();
    await win.waitForTimeout(800);
    const seed = await stored();
    assert.equal(seed.length, 1);
    assert.equal(seed[0].actuals[0].status, 'final');
    assert.deepEqual(seed[0].actuals[0].entries.map((e) => e.mass), targets.map(Number));
    writeFileSync(seedFile, JSON.stringify(seed));
    console.log(`seeded “${MARKER}” with a finalized record: ${targets.join(', ')} g`);
  } else {
    // 'Saved Projects' up to 1.2, 'Workspace' from 1.3, 'Recipes' from 2.3
    await win.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: /^(Saved Projects|Workspace|Recipes)$/ }).click();
    await win.getByText(MARKER).first().waitFor();
    // the list, not the "Continue" card, whose name is plain text since 2.3
    await win.locator('table').getByRole('button', { name: MARKER }).first().click();
    await win.getByText(SOLVED).waitFor();
    const seed = JSON.parse(readFileSync(seedFile, 'utf8'));
    assert.deepEqual(await stored(), seed, 'the recipe or its lab record changed');
    await win.getByRole('tab', { name: /^Weigh/ }).click();
    await win.getByText(/Finalized \d/).waitFor();
    const table = win.getByRole('button', { name: 'Whole table' }); // since 2.3 one material is shown first
    if (await table.count()) await table.click();
    const shown = await win.locator('.weigh-actual-input').evaluateAll((e) => e.map((x) => Number(x.value)));
    assert.deepEqual(shown, seed[0].actuals[0].entries.map((e) => e.mass));
    console.log(`found “${MARKER}”: it still calculates, and the recipe and the finalized record (${shown.join(', ')} g) are identical`);
  }
} finally {
  await app.close().catch(() => {});
}
