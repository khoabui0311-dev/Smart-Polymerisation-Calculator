/** REQUALIFICATION — D-2: duplicate material / formulation ids on load, save and import. */
import { it } from 'vitest';
import { emptyDatabase, loadDatabase, saveDatabase, validateDatabase } from '../src/storage/db';
import * as dbm from '../src/storage/db';
const log = (...a: unknown[]) => console.log('[RQ-D2]', ...a);
const kv = (init: Record<string, string> = {}) => { const m = new Map(Object.entries(init)); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
const t = (f: () => unknown) => { try { return 'OK ' + JSON.stringify(f()).slice(0, 120); } catch (e: any) { return 'ERR ' + (e.name || '') + ': ' + String(e.message).slice(0, 200); } };
it('D-2', () => {
  const d = emptyDatabase(); const dup = { ...d, library: [d.library[0], { ...d.library[1], id: d.library[0].id }, ...d.library.slice(2)] };
  log('validateDatabase dup library:', JSON.stringify(validateDatabase(JSON.parse(JSON.stringify(dup)))).slice(0, 200));
  const k1 = kv(); log('saveDatabase dup:', JSON.stringify(saveDatabase(k1 as any, dup as any)), '| stored:', k1.m.has('polylab.db.v1'));
  const raw = JSON.stringify(dup); const k2 = kv({ 'polylab.db.v1': raw }); log('loadDatabase dup:', t(() => loadDatabase(k2 as any).db.library.length), '| key kept:', k2.m.get('polylab.db.v1') === raw);
  const imp = (dbm as any).importMaterialsTransaction; if (imp) log('import colliding id:', t(() => imp(d, [{ ...d.library[3] }], () => ({ ok: true })).library.length));
});
