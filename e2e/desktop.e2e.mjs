/**
 * Desktop (Electron) smoke test: launches the packaged app the way a user would and checks the
 * desktop-specific behaviour. The browser e2e (workflow.e2e.mjs) covers the interface itself.
 *
 * Usage: npm run desktop:dir && npm run e2e:desktop
 * (on Linux without a display: xvfb-run -a npm run e2e:desktop)
 * Optional: POLYLAB_APP=<path to executable> to test another package (e.g. the Windows .exe).
 */
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const { _electron: electron } = await import('playwright').catch(() => createRequire(import.meta.url)('playwright'));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const root = fileURLToPath(new URL('../', import.meta.url));
const candidates = [
  process.env.POLYLAB_APP,
  join(root, 'release/linux-unpacked/polylab-ai'),
  join(root, 'release/win-unpacked/KPA Formulation and Calculation.exe'),
  join(root, 'release/mac/KPA Formulation and Calculation.app/Contents/MacOS/KPA Formulation and Calculation'),
].filter(Boolean);
const exe = candidates.find((p) => existsSync(p));
assert.ok(exe, 'packaged app not found — run `npm run desktop:dir` first');

const userData = mkdtempSync(join(tmpdir(), 'polylab-desktop-'));
const saveDir = mkdtempSync(join(tmpdir(), 'polylab-save-'));
const env = { ...process.env, POLYLAB_TEST_USER_DATA: userData, POLYLAB_TEST_SAVE_DIR: saveDir };
// POLYLAB_SCALE=1.25 / 1.5 emulates Windows display scaling (125 % / 150 %).
const scale = process.env.POLYLAB_SCALE;
const args = [...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...(scale ? [`--force-device-scale-factor=${scale}`] : [])];
const steps = [];
const errors = [];
const step = async (name, fn) => {
  await fn();
  steps.push(name);
  console.log(`  ✓ ${name}`);
};

const launch = async () => {
  const app = await electron.launch({ executablePath: exe, args, env });
  const win = await app.firstWindow();
  win.setDefaultTimeout(10000);
  win.on('pageerror', (e) => errors.push(e.message));
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  win.on('dialog', (d) => d.accept());
  await win.getByRole('navigation', { name: 'Main' }).waitFor();
  return { app, win };
};

let app;
try {
  console.log(`Desktop e2e: ${exe}`);
  let win;
  ({ app, win } = await launch());

  await step('starts without a terminal or server, shows product name and version', async () => {
    const title = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle());
    assert.equal(title, `${pkg.productName} ${pkg.version}`);
    assert.equal(await app.evaluate(({ app }) => app.getVersion()), pkg.version);
    // The new brand must not rename the legacy application-data profile.
    assert.equal(await app.evaluate(({ app }) => app.getName()), pkg.productName);
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), userData);
    assert.equal(await app.evaluate(({ app }) => app.getPath('sessionData')), userData);
    await win.getByRole('button',{name:pkg.productName,exact:true}).waitFor();
    assert.ok(win.url().startsWith('app://polylab/'), win.url());
    // The header shows where data are saved.
    await win.getByTestId('save-state').getByText('Saved on this computer').waitFor({ state: 'attached' });
  });

  await step('page has no Node.js access (context isolation, sandbox)', async () => {
    assert.equal(await win.evaluate(() => typeof window.require + typeof window.process), 'undefinedundefined');
  });

  await step('desktop document enforces CSP and isolates blank print children', async () => {
    const policy=await win.evaluate(async()=> (await fetch('app://polylab/index.html')).headers.get('Content-Security-Policy'));
    assert.ok(policy?.includes("script-src 'self'")&&!policy.includes("'unsafe-eval'"));
    const [popup]=await Promise.all([win.waitForEvent('popup'),win.evaluate(()=>{window.open('','_blank');})]);
    try{assert.equal(await popup.evaluate(()=>typeof window.polylabFiles),'undefined');}
    finally{await popup.close();}
  });

  await step('offline: requests to the internet are refused', async () => {
    const r = await win.evaluate(() => fetch('https://example.com/').then(() => 'reached', () => 'blocked'));
    assert.equal(r, 'blocked');
    await win.waitForTimeout(200);
    // The refused request logs one expected console error; it is not an app error.
    for (let i = errors.length - 1; i >= 0; i--) if (/ERR_BLOCKED_BY_CLIENT|example\.com.*Content Security Policy|Content Security Policy.*example\.com|example\.com.*violates/i.test(errors[i])) errors.splice(i, 1);
  });

  await step('open an example and calculate', async () => {
    await win.getByRole('button', { name: /Vinylogous urethane vitrimer/ }).click();
    await win.getByText('Amounts calculated.').waitFor();
    await win.getByLabel('Formulation name').fill('Desktop persistence check');
    await win.getByLabel('Formulation name').press('Enter');
    await win.waitForTimeout(400);
  });

  await step('data persist after closing and reopening the app', async () => {
    await app.close();
    ({ app, win } = await launch());
    await win.getByText('Desktop persistence check').first().waitFor();
  });

  let backupFile;
  await step('backup: export writes a JSON file through the save mechanism', async () => {
    await win.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings' }).click();
    await win.getByText(/KPA Formulation and Calculation .* desktop app/).waitFor();
    await win.getByRole('button', { name: /Export full backup/ }).click();
    for (let i = 0; i < 50 && !readdirSync(saveDir).some((f) => f.endsWith('.json')); i++) await win.waitForTimeout(100);
    const name = readdirSync(saveDir).find((f) => f.startsWith('polylab-backup-') && f.endsWith('.json'));
    assert.ok(name, 'backup file not written');
    backupFile = join(saveDir, name);
    const data = JSON.parse(readFileSync(backupFile, 'utf8'));
    assert.equal(data.app, 'PolyLab AI');
    assert.ok(data.formulations.some((f) => f.name === 'Desktop persistence check'));
  });

  await step('restore: reset the database, then restore the backup file', async () => {
    await win.getByRole('button', { name: 'Reset local database' }).click();
    await win.getByText('Database reset.').waitFor();
    await win.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Workspace' }).click();
    assert.equal(await win.getByText('Desktop persistence check').count(), 0);
    await win.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings' }).click();
    await win.locator('input[type="file"][accept*="json"]').setInputFiles(backupFile);
    await win.getByText('Backup restored.').waitFor();
    await win.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Workspace' }).click();
    await win.getByText('Desktop persistence check').first().waitFor();
  });

  await step('native research-folder backup and restore preserve the database', async () => {
    await win.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings' }).click();
    const before = new Set(readdirSync(saveDir));
    // Stub only the native chooser on the test runner; the real IPC and filesystem operations execute.
    await app.evaluate(({dialog}, dir) => {
      dialog.__polylabOriginalOpen = dialog.showOpenDialog;
      dialog.showOpenDialog = async () => ({canceled:false,filePaths:[dir]});
    }, saveDir);
    try {
      await win.getByRole('button',{name:'Back up to folder…',exact:true}).click();
      await win.getByText(/^Backup saved:/).waitFor();
      const names = readdirSync(saveDir).filter(n=>!before.has(n)&&n.endsWith('.json'));
      assert.equal(names.length,1);
      const file = join(saveDir,names[0]);
      const data = JSON.parse(readFileSync(file,'utf8'));
      assert.ok(data.formulations.some(f=>f.name==='Desktop persistence check'));
      await win.getByRole('button',{name:'Reset local database'}).click();
      await win.getByText('Database reset.').waitFor();
      await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});},file);
      await win.getByRole('button',{name:'Open saved backup…',exact:true}).click();
      await win.getByText('Backup restored.').waitFor();
      await win.getByRole('navigation',{name:'Main'}).getByRole('button',{name:'Workspace'}).click();
      await win.getByText('Desktop persistence check').first().waitFor();
    } finally {
      await app.evaluate(({dialog})=>{dialog.showOpenDialog=dialog.__polylabOriginalOpen;delete dialog.__polylabOriginalOpen;});
    }
  });

  await step('undo restore/reset brings back the data from before the restore', async () => {
    await win.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Settings' }).click();
    await win.getByRole('button', { name: /Undo restore\/reset/ }).click();
    await win.getByText('Previous data put back.').waitFor();
  });

  await step(`window fits the screen and the workspace has no horizontal overflow${scale ? ` at ${scale}× scaling` : ''}`, async () => {
    const fit = await app.evaluate(({ BrowserWindow, screen }) => {
      const w = BrowserWindow.getAllWindows()[0];
      const b = w.getBounds();
      const a = screen.getDisplayMatching(b).workArea;
      return { b, a, scale: screen.getDisplayMatching(b).scaleFactor, max: w.isMaximized() };
    });
    console.log(`    window ${fit.b.width}×${fit.b.height} in work area ${fit.a.width}×${fit.a.height}, scale ${fit.scale}${fit.max ? ', maximised' : ''}`);
    assert.ok(fit.b.width <= fit.a.width + 16 && fit.b.height <= fit.a.height + 16, JSON.stringify(fit));
    await win.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Workspace' }).click();
    await win.getByRole('button', { name: 'New formulation', exact: true }).click();
    await win.getByRole('dialog', { name: 'New formulation' }).getByRole('menuitem', { name: /Epoxy–amine, off/ }).click();
    await win.getByText('Amounts calculated.').waitFor();
    // a three-material recipe: targets, rows, total and status in the first view of the window
    const fold = await win.evaluate(() =>
      ['[data-target-row]', '[data-cell="total:mass"]', '[data-testid="calc-status"]', 'tbody tr.group'].map((q) => {
        const r = [...document.querySelectorAll(q)].pop()?.getBoundingClientRect();
        return r ? r.bottom <= innerHeight : false;
      }),
    );
    console.log(`    initial view (targets, total, status, last row): ${fold.join(', ')}`);
    const overflow = await win.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 0, `horizontal overflow ${overflow}px`);
    // Dialogs open inside the window.
    await win.getByRole('button', { name: 'DGEBA', exact: true }).click();
    const box = await win.getByRole('dialog').boundingBox();
    const vp = await win.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    assert.ok(box && box.x >= 0 && box.x + box.width <= vp.w, `dialog outside the window: ${JSON.stringify(box)} in ${JSON.stringify(vp)}`);
    await win.keyboard.press('Escape');
  });

  await step('screenshot of the desktop window', async () => {
    await win.screenshot({ path: join(root, `e2e/screenshots/desktop-window${scale ? `-scale${scale}` : ''}.png`) });
  });

  await step('live file workspace: migrate without touching local data, autosave, reopen, switch and persistent undo',async()=>{
    const firstDir=join(saveDir,'live-a');mkdirSync(firstDir);
    const firstFile=join(firstDir,'polylab-workspace.json');
    await win.getByRole('navigation',{name:'Main'}).getByRole('button',{name:'Settings'}).click();
    const local=await win.evaluate(()=>JSON.parse(localStorage.getItem('polylab.db.v1')));
    await app.evaluate(({dialog},dir)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]})},firstDir);
    await win.getByRole('button',{name:'Create live workspace…',exact:true}).click();
    await win.getByText(/^Live workspace opened:/).waitFor();
    assert.ok(existsSync(firstFile));
    assert.deepEqual(JSON.parse(readFileSync(firstFile,'utf8')).formulations,local.formulations);
    await win.locator('#display-name').fill('File workspace A');
    await win.locator('#display-name').press('Enter');
    await win.waitForFunction(()=>document.querySelector('[data-testid="save-state"]')?.textContent.includes('Saved to workspace'));
    assert.equal(JSON.parse(readFileSync(firstFile,'utf8')).settings.displayName,'File workspace A');
    assert.equal(JSON.parse(await win.evaluate(()=>localStorage.getItem('polylab.db.v1'))).settings.displayName,local.settings.displayName);
    assert.ok(existsSync(firstFile+'.previous.json'));
    await app.close();({app,win}=await launch());
    await win.getByRole('navigation',{name:'Main'}).getByRole('button',{name:'Settings'}).click();
    assert.equal(await win.locator('#display-name').inputValue(),'File workspace A');
    assert.match(await win.locator('[data-workspace-location]').innerText(),/polylab-workspace\.json/);
    const secondFile=join(saveDir,'second-workspace.json');
    const second=JSON.parse(readFileSync(firstFile,'utf8'));second.settings.displayName='File workspace B';
    writeFileSync(secondFile,JSON.stringify(second));
    await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]})},secondFile);
    await win.getByRole('button',{name:'Open live workspace…',exact:true}).click();
    await win.getByText(/^Live workspace opened:.*second-workspace/).waitFor();
    assert.equal(await win.locator('#display-name').inputValue(),'File workspace B');
    assert.equal(JSON.parse(readFileSync(firstFile,'utf8')).settings.displayName,'File workspace A');
    await win.getByRole('button',{name:'Reset local database'}).click();
    await win.getByText('Database reset.').waitFor();
    assert.ok(existsSync(secondFile+'.before-restore.json'));
    await app.close();({app,win}=await launch());
    await win.getByRole('navigation',{name:'Main'}).getByRole('button',{name:'Settings'}).click();
    await win.getByRole('button',{name:/Undo restore\/reset/}).click();
    await win.getByText('Previous data put back.').waitFor();
    assert.equal(JSON.parse(readFileSync(secondFile,'utf8')).settings.displayName,'File workspace B');
    await app.close();
    renameSync(secondFile,secondFile+'.missing');
    app=await electron.launch({executablePath:exe,args,env});
    win=await app.firstWindow();win.setDefaultTimeout(10000);win.on('dialog',d=>d.accept());
    await win.getByRole('heading',{name:'Workspace could not be opened'}).waitFor();
    assert.equal(await win.getByRole('navigation',{name:'Main'}).count(),0);
    await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]})},firstFile);
    await win.getByRole('button',{name:'Open another valid workspace…',exact:true}).click();
    await win.getByRole('navigation',{name:'Main'}).waitFor();
    await win.getByRole('navigation',{name:'Main'}).getByRole('button',{name:'Settings'}).click();
    assert.equal(await win.locator('#display-name').inputValue(),'File workspace A');
    // A competing edit must never be silently overwritten; recover the in-memory edits elsewhere.
    const external=JSON.parse(readFileSync(firstFile,'utf8'));external.settings.displayName='External change';
    writeFileSync(firstFile,JSON.stringify(external));
    await win.locator('#display-name').fill('Unsaved research edits');
    await win.locator('#display-name').press('Enter');
    await win.getByRole('button',{name:'Save recovery copy…',exact:true}).waitFor();
    assert.equal(JSON.parse(readFileSync(firstFile,'utf8')).settings.displayName,'External change');
    const recoveryDir=join(saveDir,'recovered');mkdirSync(recoveryDir);
    await app.evaluate(({dialog},dir)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]})},recoveryDir);
    await win.getByRole('button',{name:'Save recovery copy…',exact:true}).click();
    await win.getByText(/^Live workspace opened:.*recovered/).waitFor();
    assert.equal(JSON.parse(readFileSync(join(recoveryDir,'polylab-workspace.json'),'utf8')).settings.displayName,'Unsaved research edits');
    await win.getByTestId('save-state').getByText('Saved to workspace').waitFor();
    await win.getByRole('button',{name:'Return to local storage',exact:true}).click();
    await win.getByText(/^Returned to local application storage/).waitFor();
    assert.equal(await win.locator('#display-name').inputValue(),local.settings.displayName??'');
    assert.equal(JSON.parse(readFileSync(firstFile,'utf8')).settings.displayName,'External change');
    await app.close();({app,win}=await launch());
    await win.getByRole('navigation',{name:'Main'}).getByRole('button',{name:'Settings'}).click();
    await win.getByText('Current database: local application storage',{exact:true}).waitFor();
  });

  await step('live file workspace with duplicate lab-record IDs: original file kept, repaired copy opened from another folder',async()=>{
    const badDir=join(saveDir,'ambiguous'),copyDir=join(saveDir,'repaired');mkdirSync(badDir);mkdirSync(copyDir);
    const badFile=join(badDir,'polylab-workspace.json');
    await app.evaluate(({dialog},dir)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]})},badDir);
    await win.getByRole('button',{name:'Create live workspace…',exact:true}).click();
    await win.getByText(/^Live workspace opened:.*ambiguous/).waitFor();
    await app.close();
    // Damage the synthetic file while the app is closed: a draft and a finalized record with one ID.
    const data=JSON.parse(readFileSync(badFile,'utf8'));
    const f=data.formulations[0];
    const rec=p=>({id:'same',date:'2026-01-01',createdAt:'2026-01-01',entries:[{lineId:f.lines[0].id,mass:9}],...p});
    f.actuals=[rec({sampleId:'Draft sample',status:'draft'}),rec({sampleId:'Final sample',status:'final',finalizedAt:'2026-01-02'})];
    const source=JSON.stringify(data,null,3)+'\n';
    writeFileSync(badFile,source);
    app=await electron.launch({executablePath:exe,args,env});
    win=await app.firstWindow();win.setDefaultTimeout(10000);win.on('pageerror',e=>errors.push(e.message));win.on('dialog',d=>d.accept());
    await win.getByRole('heading',{name:'Workspace could not be opened'}).waitFor();
    assert.match(await win.locator('[data-recovery-plan]').innerText(),/Final sample kept with a new ID/);
    await app.evaluate(({dialog},dir)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]})},copyDir);
    await win.getByRole('button',{name:'Open repaired copy…',exact:true}).click();
    await win.getByRole('navigation',{name:'Main'}).waitFor();
    const repaired=JSON.parse(readFileSync(join(copyDir,'polylab-workspace.json'),'utf8')).formulations.find(x=>x.id===f.id);
    assert.deepEqual(repaired.actuals.map(({id,...r})=>r),f.actuals.map(({id,...r})=>r));
    assert.equal(new Set(repaired.actuals.map(a=>a.id)).size,2);
    assert.equal(readFileSync(badFile,'utf8'),source);
  });

  await step('live file workspace with a weighed mass stored as null: original file kept, the copy has no mass there',async()=>{
    const copyDir=join(saveDir,'repaired-mass');mkdirSync(copyDir);
    const badFile=join(saveDir,'repaired','polylab-workspace.json');
    await app.close();
    const data=JSON.parse(readFileSync(badFile,'utf8'));
    const f=data.formulations.find(x=>x.actuals.length);
    f.actuals[0].entries[0].mass=null;
    const source=JSON.stringify(data);
    writeFileSync(badFile,source);
    app=await electron.launch({executablePath:exe,args,env});
    win=await app.firstWindow();win.setDefaultTimeout(10000);win.on('pageerror',e=>errors.push(e.message));win.on('dialog',d=>d.accept());
    await win.getByRole('heading',{name:'Workspace could not be opened'}).waitFor();
    assert.match(await win.locator('[data-recovery-plan]').innerText(),/lab record Draft sample.*the mass of/);
    await app.evaluate(({dialog},dir)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]})},copyDir);
    await win.getByRole('button',{name:'Open repaired copy…',exact:true}).click();
    await win.getByRole('navigation',{name:'Main'}).waitFor();
    const copy=JSON.parse(readFileSync(join(copyDir,'polylab-workspace.json'),'utf8')).formulations.find(x=>x.id===f.id);
    delete f.actuals[0].entries[0].mass;
    assert.deepEqual(copy.actuals,f.actuals);
    assert.equal(readFileSync(badFile,'utf8'),source);
  });

  assert.deepEqual(errors, [], 'renderer errors:\n' + errors.join('\n'));
  console.log(`\nDesktop e2e passed: ${steps.length} steps, 0 renderer errors.`);
} catch (e) {
  console.error('\nDesktop e2e FAILED after steps:', steps.join(' | '));
  console.error(e);
  if (errors.length) console.error('Renderer errors:\n' + errors.join('\n'));
  process.exitCode = 1;
} finally {
  await app?.close().catch(() => {});
  rmSync(userData, { recursive: true, force: true });
  rmSync(saveDir, { recursive: true, force: true });
}
