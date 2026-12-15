// REQUALIFICATION — desktop: "Return to local storage" while the previous local DB is unreadable (corrupt / future schema).
// Usage (worktree root, after electron-builder --dir): xvfb-run -a node audit0/rq-desktop-return-local.mjs
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { _electron: electron } = createRequire(import.meta.url)('playwright');
const exe = join(process.cwd(), 'release/linux-unpacked/polylab-ai');
for (const kind of ['corrupt', 'future-schema']) {
  const userData = mkdtempSync(join(tmpdir(), 'polylab-rq-ud-')); const saveDir = mkdtempSync(join(tmpdir(), 'polylab-rq-save-'));
  const env = { ...process.env, POLYLAB_TEST_USER_DATA: userData, POLYLAB_TEST_SAVE_DIR: saveDir };
  const errors = [];
  const launch = async () => { const app = await electron.launch({ executablePath: exe, args: ['--no-sandbox'], env }); const win = await app.firstWindow(); win.setDefaultTimeout(10000); win.on('pageerror', (e) => errors.push(e.message)); win.on('dialog', (d) => d.accept()); return { app, win }; };
  let { app, win } = await launch();
  await win.getByRole('navigation', { name: 'Main' }).waitFor();
  await win.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings' }).click();
  const dir = join(saveDir, 'live'); mkdirSync(dir); const file = join(dir, 'polylab-workspace.json');
  await app.evaluate(({ dialog }, d) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [d] }); }, dir);
  await win.getByRole('button', { name: 'Create live workspace…', exact: true }).click();
  await win.getByText(/^Live workspace opened:/).waitFor();
  await win.locator('#display-name').fill('Live edits'); await win.locator('#display-name').press('Enter');
  await win.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.textContent.includes('Saved to workspace'));
  const bad = await win.evaluate((k) => { const cur = JSON.parse(localStorage.getItem('polylab.db.v1')); const v = k === 'corrupt' ? '{broken-local' : JSON.stringify({ ...cur, schemaVersion: 99 }); localStorage.setItem('polylab.db.v1', v); return v; }, kind);
  await win.getByRole('button', { name: 'Return to local storage', exact: true }).click();
  await win.waitForTimeout(1200);
  const msg = (await win.locator('main').innerText()).split('\n').find((l) => /Could not switch|Returned to local/.test(l)) || '(no message)';
  const stillFile = await win.locator('[data-workspace-location]').count();
  const keyAfter = await win.evaluate(() => localStorage.getItem('polylab.db.v1'));
  const fileName = JSON.parse(readFileSync(file, 'utf8')).settings.displayName;
  const cfg = existsSync(join(userData, 'polylab-workspace-location.json'));
  await app.close();
  ({ app, win } = await launch());
  await win.waitForTimeout(2500);
  const afterRestart = (await win.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 160);
  const keyRestart = await win.evaluate(() => localStorage.getItem('polylab.db.v1'));
  await app.close();
  console.log(`RQ-RETURN-LOCAL|${kind}|msg=${JSON.stringify(msg.slice(0, 260))}|stillFileMode=${stillFile > 0}|localKeyByteIdentical=${keyAfter === bad}|workspaceFile=${fileName}|locationConfigKept=${cfg}|afterRestart=${JSON.stringify(afterRestart)}|localKeyAfterRestartIdentical=${keyRestart === bad}|errors=${JSON.stringify(errors)}`);
}
