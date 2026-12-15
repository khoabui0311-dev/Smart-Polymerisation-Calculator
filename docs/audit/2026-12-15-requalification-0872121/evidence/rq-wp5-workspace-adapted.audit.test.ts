/** REQUALIFICATION — WP5 workspace probes re-run with a harness that restores fs mocks in `finally`
 *  and treats a thrown LocalDatabaseRecoveryError as an outcome (contract changed in D-4/D-5/D-6/D-7). */
import { it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { emptyDatabase, loadDatabase, validateDatabase } from '../src/storage/db';
const require = createRequire(import.meta.url);
const { createWorkspaceManager } = require('../electron/workspace.cjs');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'polylab-rq-'));
const db = (name: string) => JSON.stringify({ ...emptyDatabase(), library: [], settings: { displayName: name } });
const log = (...a: unknown[]) => console.log('[RQ-WP5]', ...a);
const tryIt = (f: () => unknown) => { try { return 'OK ' + JSON.stringify(f())?.slice(0, 80); } catch (e: any) { return 'ERR ' + (e.name && e.name !== 'Error' ? e.name + ': ' : '') + e.message; } };
const noLinks = <T>(f: () => T): T => { const o = fs.linkSync; (fs as any).linkSync = () => { throw Object.assign(new Error('EPERM: operation not permitted, link'), { code: 'EPERM' }); }; try { return f(); } finally { (fs as any).linkSync = o; } };
function setup(day = '2026-12-14T10:00:00Z') {
  const dir = tmp(); const ud = path.join(dir, 'userData'); fs.mkdirSync(ud);
  let now = new Date(day);
  const m = createWorkspaceManager(ud, () => now);
  const file = path.join(dir, 'ws', 'polylab-workspace.json'); fs.mkdirSync(path.dirname(file));
  const p = m.prepare(file, 'create'); m.activate(p.token, db('v0'));
  return { dir, ud, m, file, setNow: (d: string) => (now = new Date(d)) };
}
it('failed writes / no hard links at selection time', () => {
  const s = setup();
  const orig = fs.renameSync;
  (fs as any).renameSync = () => { throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); };
  let r; try { r = tryIt(() => s.m.save(db('lost'))); } finally { (fs as any).renameSync = orig; }
  log('save with failing rename:', r, '| file:', JSON.parse(fs.readFileSync(s.file, 'utf8')).settings.displayName, '| leftovers:', fs.readdirSync(path.dirname(s.file)).filter((f) => /tmp|lock|probe/.test(f)));
  log('next save after recovery:', tryIt(() => s.m.save(db('retry'))), JSON.parse(fs.readFileSync(s.file, 'utf8')).settings.displayName);
  const d = tmp(); const m3 = createWorkspaceManager(d);
  log('prepare(create) on filesystem without hard links:', noLinks(() => tryIt(() => m3.prepare(path.join(d, 'polylab-workspace.json'), 'create'))), '| files left:', fs.readdirSync(d));
  const ow = path.join(d, 'existing.json'); fs.writeFileSync(ow, db('existing'));
  log('prepare(open) on filesystem without hard links:', noLinks(() => tryIt(() => m3.prepare(ow, 'open'))));
  const p = m3.prepare(path.join(d, 'late.json'), 'create');
  log('activate after media lost hard links between prepare and activate:', noLinks(() => tryIt(() => m3.activate(p.token, db('x')))), '| late.json exists:', fs.existsSync(path.join(d, 'late.json')), '| config written:', fs.existsSync(path.join(d, 'polylab-workspace-location.json')));
});
it('validation: schema, migration, symlink, corrupt config', () => {
  const s = setup();
  log('save invalid JSON:', tryIt(() => s.m.save('{')), '| wrong app:', tryIt(() => s.m.save(JSON.stringify({ app: 'X' }))));
  log('save future schema 2:', tryIt(() => s.m.save(JSON.stringify({ ...JSON.parse(db('x')), schemaVersion: 2 }))));
  const junk = JSON.stringify({ ...JSON.parse(db('x')), library: [{ junk: true }], formulations: [42] });
  log('main-process structurally invalid content:', tryIt(() => s.m.save(junk)), '| renderer validateDatabase ok:', validateDatabase(JSON.parse(junk)).ok);
  const link = path.join(s.dir, 'link.json'); fs.symlinkSync(s.file, link);
  fs.mkdirSync(path.join(s.dir, 'ud2')); const m2 = createWorkspaceManager(path.join(s.dir, 'ud2'));
  log('open symlinked workspace:', tryIt(() => m2.prepare(link, 'open')));
  fs.writeFileSync(path.join(s.ud, 'polylab-workspace-location.json'), '{bad');
  log('bootstrap corrupt location config:', tryIt(() => createWorkspaceManager(s.ud).bootstrap()));
  log('prepare create in folder with existing workspace:', tryIt(() => s.m.prepare(s.file, 'create')));
  log('prepare invalid mode:', tryIt(() => s.m.prepare(s.file, 'delete')));
});
it('switching workspaces and undo', () => {
  const s = setup();
  const other = path.join(s.dir, 'other.json'); fs.writeFileSync(other, db('other'));
  const p = s.m.prepare(other, 'open');
  fs.writeFileSync(other, db('other-changed-during-open'));
  log('open target changed during open:', tryIt(() => s.m.activate(p.token, db('other'))), '| active:', s.m.currentFile() === s.file ? 'unchanged' : s.m.currentFile());
  log('reuse token:', tryIt(() => s.m.activate(p.token, db('other'))));
  log('keepUndo/readUndo:', tryIt(() => s.m.keepUndo(db('before'))), JSON.parse(s.m.readUndo()).settings.displayName);
  log('detach (return to local mode):', tryIt(() => s.m.detach()), '| config exists:', fs.existsSync(path.join(s.ud, 'polylab-workspace-location.json')), '| workspace file kept:', fs.existsSync(s.file));
});
it('crash leftover lock: guidance text', () => {
  const s = setup(); fs.writeFileSync(s.file + '.write-lock', '');
  log('save with stale lock:', tryIt(() => s.m.save(db('x'))));
});
it('local storage path: corrupt, future-version and quota during recovery', () => {
  const mk = (init: Record<string, string>, quota = Infinity) => { const m = new Map(Object.entries(init)); return { m, kv: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { const size = [...m.entries()].reduce((a, [kk, vv]) => a + (kk === k ? 0 : vv.length), 0) + v.length; if (size > quota) throw new Error('QuotaExceededError'); m.set(k, v); }, removeItem: (k: string) => m.delete(k), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } } as any }; };
  const future = JSON.stringify({ ...JSON.parse(db('future')), schemaVersion: 2 });
  const a = mk({ 'polylab.db.v1': future });
  log('future schema:', tryIt(() => loadDatabase(a.kv)), '| main key byte-identical:', a.m.get('polylab.db.v1') === future, '| keys:', [...a.m.keys()]);
  const b = mk({ 'polylab.db.v1': '{broken', 'polylab.db.v1.corrupt': 'EARLIER CORRUPT COPY' });
  log('corrupt + earlier .corrupt:', tryIt(() => loadDatabase(b.kv)), '| earlier copy preserved:', b.m.get('polylab.db.v1.corrupt') === 'EARLIER CORRUPT COPY', '| main kept:', b.m.get('polylab.db.v1') === '{broken');
  const big = '{broken' + 'x'.repeat(3_000_000);
  const c = mk({ 'polylab.db.v1': big }, 5_000_000);
  log('corrupt 3 MB store with 5 MB quota:', tryIt(() => loadDatabase(c.kv)), '| main kept:', c.m.get('polylab.db.v1') === big, '| keys:', [...c.m.keys()]);
});
it('first save of a new day on a filesystem without hard links', () => {
  const s = setup();
  s.m.save(db('day1'));
  s.setNow('2026-12-15T08:00:00Z');
  log('day-2 save without hard links:', noLinks(() => tryIt(() => s.m.save(db('day2')))), '| file:', JSON.parse(fs.readFileSync(s.file, 'utf8')).settings.displayName);
  log('retry same day (links restored):', tryIt(() => s.m.save(db('day2b'))), '| file:', JSON.parse(fs.readFileSync(s.file, 'utf8')).settings.displayName, '| backups:', fs.readdirSync(s.file + '.backups'));
});
