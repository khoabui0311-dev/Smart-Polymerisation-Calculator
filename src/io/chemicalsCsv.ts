import type { Chemical, ChemicalCategory, GroupEntry } from '../engine/types';
import { uid, nowIso } from '../engine';

/**
 * Columns of the chemical-library CSV (export and import). Groups: "id:count;id:count", with an
 * optional measured equivalent weight as "id:count@EW" (g/mol of group, e.g. "epoxide:2@187").
 */
export const CHEM_CSV_COLUMNS = ['name', 'abbreviation', 'cas', 'category', 'formula', 'mw', 'mn', 'density', 'purity', 'solidsContent', 'groups', 'supplier', 'lot', 'propertySource', 'ahew'] as const;

const CATS: ChemicalCategory[] = ['monomer', 'crosslinker', 'chain_extender', 'oligomer', 'polymer', 'catalyst', 'initiator', 'photoinitiator', 'raft_agent', 'atrp_initiator', 'ligand', 'solvent', 'filler', 'additive', 'other'];

/** RFC 4180-style CSV parser (quoted fields, doubled quotes, CRLF); also accepts ';' or tab delimiters. */
export function parseCSV(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delim = firstLine.includes('\t') ? '\t' : (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export function chemicalsToRows(list: Chemical[]): (string | number)[][] {
  return [
    [...CHEM_CSV_COLUMNS],
    ...list.map((c) => [
      c.name,
      c.abbreviation ?? '',
      c.cas ?? '',
      c.category,
      c.formula ?? '',
      c.mw ?? '',
      c.mn ?? '',
      c.density ?? '',
      c.purity ?? '',
      c.solidsContent ?? '',
      c.groups.map((g) => `${g.group}:${g.count ?? ''}${g.ew !== undefined ? `@${g.ew}` : ''}`).join(';'),
      c.supplier ?? '',
      c.lot ?? '',
      c.propertySource ?? '',
      c.ahew ?? '',
    ]),
  ];
}

export interface ChemImport {
  chemicals: Chemical[];
  skipped: string[];
}

/**
 * Turn CSV rows into chemicals. Only values present in the file are set: empty cells stay
 * unknown (never defaulted). Unknown group ids or categories are reported, not guessed.
 */
export function chemicalsFromRows(rows: string[][], knownGroups: Set<string>): ChemImport {
  const out: ChemImport = { chemicals: [], skipped: [] };
  if (rows.length < 2) return out;
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name: string) => head.indexOf(name.toLowerCase());
  if (col('name') < 0) {
    out.skipped.push('No "name" column found.');
    return out;
  }
  const num = (r: string[], name: string): number | undefined => {
    const i = col(name);
    if (i < 0) return undefined;
    const t = (r[i] ?? '').trim().replace(',', '.');
    if (!t) return undefined;
    const v = Number(t);
    return Number.isFinite(v) && v >= 0 ? v : undefined;
  };
  const str = (r: string[], name: string) => {
    const i = col(name);
    const t = i < 0 ? '' : (r[i] ?? '').trim();
    return t || undefined;
  };
  rows.slice(1).forEach((r, k) => {
    const name = str(r, 'name');
    if (!name) {
      out.skipped.push(`Row ${k + 2}: no name.`);
      return;
    }
    const groups: GroupEntry[] = [];
    for (const part of (str(r, 'groups') ?? '').split(/[;|]/)) {
      const [id, rest = ''] = part.split(':').map((x) => x.trim());
      const [cnt, ewRaw] = rest.split('@').map((x) => x.trim());
      if (!id) continue;
      if (!knownGroups.has(id)) {
        out.skipped.push(`${name}: unknown functional group “${id}” ignored.`);
        continue;
      }
      const v = cnt ? Number(cnt) : undefined;
      const count = v !== undefined && Number.isFinite(v) && v > 0 ? v : undefined;
      const ew = ewRaw ? Number(ewRaw.replace(',', '.')) : undefined;
      groups.push({
        group: id,
        count,
        // A non-integer count can only be a measured average.
        countKind: count !== undefined && !Number.isInteger(count) ? 'measured' : 'nominal',
        ...(ew !== undefined && Number.isFinite(ew) && ew > 0 ? { ew } : {}),
      });
    }
    const catRaw = (str(r, 'category') ?? 'other').toLowerCase().replace(/[\s/-]+/g, '_');
    const category = (CATS as string[]).includes(catRaw) ? (catRaw as ChemicalCategory) : 'other';
    if (catRaw !== category) out.skipped.push(`${name}: category “${str(r, 'category')}” not recognised, set to Other.`);
    const mn = num(r, 'mn');
    const t = nowIso();
    out.chemicals.push({
      id: uid('chem'),
      name,
      abbreviation: str(r, 'abbreviation'),
      cas: str(r, 'cas'),
      category,
      kind: mn !== undefined ? (category === 'polymer' ? 'polymer' : 'oligomer') : 'small_molecule',
      formula: str(r, 'formula'),
      mw: num(r, 'mw'),
      mn,
      density: num(r, 'density'),
      purity: num(r, 'purity'),
      solidsContent: num(r, 'solidsContent'),
      groups,
      supplier: str(r, 'supplier'),
      lot: str(r, 'lot'),
      ahew: num(r, 'ahew'),
      propertySource: str(r, 'propertySource') ?? 'Imported from CSV',
      createdAt: t,
      updatedAt: t,
      revision: 1,
    });
  });
  return out;
}
