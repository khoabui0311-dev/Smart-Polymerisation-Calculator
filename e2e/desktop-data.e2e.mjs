/**
 * Data preservation across install / upgrade / uninstall of the desktop app.
 * Uses the app's REAL data folder (%APPDATA%\PolyLab AI on Windows) — run it on a CI runner or a test
 * machine, not on a computer with data you care about.
 *
 *   POLYLAB_APP=<exe> node e2e/desktop-data.e2e.mjs seed    → creates a formulation named MARKER
 *   POLYLAB_APP=<exe> node e2e/desktop-data.e2e.mjs check   → asserts that MARKER is still there
 *
 * The seed step only uses controls that exist since 1.2.0-rc.1 (the example buttons of an empty start page), so it can seed with an older version
 * and check with the new one (an upgrade test).
 */
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';

const { _electron: electron } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const mode = process.argv[2];
const exe = process.env.POLYLAB_APP;
assert.ok(exe, 'set POLYLAB_APP to the installed executable');
assert.ok(mode === 'seed' || mode === 'check', 'usage: desktop-data.e2e.mjs seed|check');
const MARKER = 'Upgrade persistence marker';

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
  console.log(`${mode}: ${appName} ${version}, data folder ${userData}`);
  if (mode === 'seed') {
    await win.getByRole('button', { name: /Vinylogous urethane vitrimer/ }).click();
    await win.getByText('Amounts calculated.').waitFor();
    await win.getByLabel('Formulation name').fill(MARKER);
    await win.getByLabel('Formulation name').press('Enter');
    await win.waitForTimeout(800);
    console.log(`seeded “${MARKER}”`);
  } else {
    // 'Saved Projects' up to 1.2, 'Workspace' from 1.3
    await win.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: /^(Saved Projects|Workspace)$/ }).click();
    await win.getByText(MARKER).first().waitFor();
    await win.getByText(MARKER).first().click();
    await win.getByText('Amounts calculated.').waitFor();
    console.log(`found “${MARKER}” and it still calculates`);
  }
} finally {
  await app.close().catch(() => {});
}
