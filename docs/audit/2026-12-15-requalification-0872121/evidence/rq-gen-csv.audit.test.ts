/** REQUALIFICATION helper — writes full-fidelity v2 material CSVs (N synthetic grades) with the app's own exporter. */
import { it } from 'vitest';
import fs from 'node:fs';
import { emptyDatabase } from '../src/storage/db';
import { chemicalsToRows } from '../src/io/chemicalsCsv';
import { toCSV } from '../src/io/export';
it('gen', () => {
  const tmpl = emptyDatabase().library.find((c) => c.id === 'builtin_dgeba')!;
  for (const N of (process.env.NS||'2000,10000').split(',').map(Number)) {
    const list = Array.from({ length: N }, (_, i) => ({ ...structuredClone(tmpl), id: 'rq_' + i, name: 'RQ epoxy ' + i, abbreviation: 'RQX-' + i, cas: undefined, notes: 'synthetic requalification record ' + i + (process.env.PAD ? ' ' + 'p'.repeat(Number(process.env.PAD)) : '') }));
    fs.writeFileSync(process.env.OUTDIR + '/rq-lib-' + N + (process.env.PAD ? 'big' : '') + '.csv', toCSV(chemicalsToRows(list as any)));
  }
});
