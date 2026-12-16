// R1 — actual Linux upgrade: 0872121 build seeds the DEFAULT profile (no test override), 518a263 build reopens it.
// Usage: xvfb-run -a node r1-upgrade-linux.mjs <oldExe> <newExe> <home>
import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, existsSync, readdirSync } from 'node:fs'; import { join } from 'node:path'; import { createHash } from 'node:crypto';
const { _electron: electron } = createRequire(import.meta.url)('/opt/node-tools/node_modules/playwright');
const [oldExe, newExe, home] = process.argv.slice(2);
mkdirSync(join(home, '.config'), { recursive: true });
const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config') }; delete env.POLYLAB_TEST_USER_DATA; delete env.POLYLAB_TEST_SAVE_DIR;
const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const launch = async (exe) => { const app = await electron.launch({ executablePath: exe, args: ['--no-sandbox'], env }); const win = await app.firstWindow(); win.setDefaultTimeout(15000); const errs = []; win.on('pageerror', (e) => errs.push(e.message)); win.on('dialog', (d) => d.accept()); await win.getByRole('navigation', { name: 'Main' }).waitFor(); return { app, win, errs }; };
const out = {};
// 1. old version: seed local DB, then create a live workspace in a folder inside HOME
let { app, win, errs } = await launch(oldExe);
out.old = { name: await app.evaluate(({ app }) => app.getName()), version: await app.evaluate(({ app }) => app.getVersion()), userData: await app.evaluate(({ app }) => app.getPath('userData')) };
await win.getByRole('button', { name: /Vinylogous urethane vitrimer/ }).click(); await win.getByText('Ready to weigh.').waitFor();
await win.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings' }).click();
await win.locator('#display-name').fill('Upgrade marker R1'); await win.locator('#display-name').press('Enter'); await win.waitForTimeout(800);
const localBefore = await win.evaluate(() => localStorage.getItem('polylab.db.v1'));
const wsDir = join(home, 'live'); mkdirSync(wsDir);
await app.evaluate(({ dialog }, d) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [d] }); }, wsDir);
await win.getByRole('button', { name: 'Create live workspace…', exact: true }).click(); await win.getByText(/^Live workspace opened:/).waitFor();
await win.locator('#display-name').fill('Upgrade marker R1 file'); await win.locator('#display-name').press('Enter');
await win.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.textContent.includes('Saved to workspace'));
const wsFile = join(wsDir, 'polylab-workspace.json');
await win.waitForTimeout(1500); const localAtClose = await win.evaluate(() => localStorage.getItem('polylab.db.v1'));
out.old.errors = errs; await app.close(); const wsBefore = readFileSync(wsFile, 'utf8');
out.old.localChangedDuringOldSession = localAtClose !== localBefore;
out.profileDirs = readdirSync(join(home, '.config'));
// 2. new version on the same default profile
({ app, win, errs } = await launch(newExe));
out.new = { name: await app.evaluate(({ app }) => app.getName()), version: await app.evaluate(({ app }) => app.getVersion()), userData: await app.evaluate(({ app }) => app.getPath('userData')), sessionData: await app.evaluate(({ app }) => app.getPath('sessionData')), title: await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()) };
await win.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings' }).click();
out.new.fileModeRestored = (await win.locator('[data-workspace-location]').count()) > 0;
out.new.displayName = await win.locator('#display-name').inputValue();
const wsAfterOpen = readFileSync(wsFile, 'utf8'); (await import('node:fs')).writeFileSync(join(home, 'ws-before.json'), wsBefore); (await import('node:fs')).writeFileSync(join(home, 'ws-after-open.json'), wsAfterOpen); out.new.wsByteIdenticalOnOpen = wsAfterOpen === wsBefore;
{ const a = JSON.parse(wsBefore), b = JSON.parse(wsAfterOpen); out.new.wsChangedTopKeys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  const canon = (v) => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v; out.new.wsSemanticallyEqual = JSON.stringify(canon(a)) === JSON.stringify(canon(b)); }
const localAfter = await win.evaluate(() => localStorage.getItem('polylab.db.v1'));
out.new.localKeyByteIdentical = localAfter === localAtClose;
out.hashes = { localBefore: sha(localBefore), localAtClose: sha(localAtClose), localAfter: sha(localAfter ?? ''), wsBefore: sha(wsBefore) };
// return to local storage → the pre-upgrade local DB with the seeded formulation must come back
await win.getByRole('button', { name: 'Return to local storage', exact: true }).click(); await win.getByText(/^Returned to local application storage/).waitFor();
out.new.localDisplayName = await win.locator('#display-name').inputValue();
await win.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Workspace' }).click(); await win.waitForTimeout(800);
out.new.markerFormulationVisible = (await win.getByText(/Vinylogous urethane/).count()) > 0;
out.new.errors = errs; out.profileDirsAfter = readdirSync(join(home, '.config'));
await app.close();
console.log('R1-UPGRADE ' + JSON.stringify(out));
assert.equal(out.new.userData, out.old.userData); assert.ok(out.new.fileModeRestored); assert.equal(out.new.displayName, 'Upgrade marker R1 file');
assert.ok(out.new.localKeyByteIdentical); assert.ok(out.new.wsSemanticallyEqual); assert.ok(out.new.markerFormulationVisible); assert.equal(out.new.localDisplayName, 'Upgrade marker R1');
assert.deepEqual(out.profileDirsAfter, out.profileDirs); assert.deepEqual(out.new.errors, []);
console.log('R1-UPGRADE PASS');
