import type { Chemical, ChemicalCategory, GroupEntry } from '../engine/types';
import { uid, nowIso } from '../engine';
import { z } from 'zod';
import { toXLSX } from './export';

/**
 * Columns of the chemical-library CSV (export and import). Groups: "id:count;id:count", with an
 * optional measured equivalent weight as "id:count@EW" (g/mol of group, e.g. "epoxide:2@187").
 */
export const CHEM_CSV_COLUMNS = ['name', 'abbreviation', 'cas', 'category', 'formula', 'mw', 'mn', 'density', 'purity', 'solidsContent', 'groups', 'supplier', 'lot', 'propertySource', 'ahew', 'polylabMaterialVersion', 'polylabMaterialJSON'] as const;

const CATS: ChemicalCategory[] = ['monomer', 'crosslinker', 'chain_extender', 'oligomer', 'polymer', 'catalyst', 'initiator', 'photoinitiator', 'raft_agent', 'atrp_initiator', 'ligand', 'solvent', 'filler', 'additive', 'other'];

// Versioned exports carry the entire record. The original columns are readable previews;
// never reconstruct a scientific record from lossy display columns when a payload is present.
const finite = z.number().finite();
const groupSchema = z.object({
  group:z.string().min(1), count:finite.optional(), ew:finite.optional(),
  countKind:z.enum(['nominal','measured']).optional(),
  ewBasis:z.enum(['active','as_supplied']).optional(), ewSource:z.string().optional(),
}).passthrough();
const materialSchema = z.object({
  id:z.string().min(1), name:z.string().min(1),
  kind:z.enum(['small_molecule','oligomer','polymer','mixture']),
  category:z.string().refine(c=>(CATS as string[]).includes(c)),
  groups:z.array(groupSchema), revision:finite, createdAt:z.string(), updatedAt:z.string(),
  abbreviation:z.string().optional(), cas:z.string().optional(), formula:z.string().optional(),
  mw:finite.optional(), mn:finite.optional(), mwWeightAvg:finite.optional(), repeatUnitM:finite.optional(),
  degreeOfFunctionalization:finite.optional(), solidsContent:finite.optional(), purity:finite.optional(),
  density:finite.optional(), ahew:finite.optional(), costPerKg:finite.optional(),
  carrierName:z.string().optional(), supplier:z.string().optional(), lot:z.string().optional(),
  gradeId:z.string().optional(), reference:z.string().optional(), propertySource:z.string().optional(),
  notes:z.string().optional(), volatile:z.boolean().optional(), vocExempt:z.boolean().optional(),
  builtin:z.boolean().optional(),
  latent:z.object({releasedSpecies:z.string(),perMolecule:finite,releasedM:finite.optional()}).passthrough().optional(),
  defaultStock:z.object({
    basis:z.enum(['wt_percent','g_per_L','mol_per_L']),value:finite,solutionDensity:finite.optional(),
    solventName:z.string().optional(),solventVolatile:z.boolean().optional(),
  }).passthrough().optional(),
}).passthrough();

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
      2,
      JSON.stringify(c),
    ]),
  ];
}

export interface ChemImport {
  chemicals: Chemical[];
  skipped: string[];
  legacy?: boolean;
}

/** Headings people use in their own lists, without the unit in brackets. */
const HEADINGS: Record<string, string> = {
  'material': 'name', 'chemical': 'name', 'abbr': 'abbreviation', 'short name': 'abbreviation',
  'cas number': 'cas', 'cas no': 'cas', 'cas no.': 'cas', 'cas-no': 'cas', 'cas-no.': 'cas', 'cas #': 'cas',
  'type': 'category', 'molar mass': 'mw', 'molecular weight': 'mw', 'm': 'mw', 'purity / assay': 'purity', 'assay': 'purity',
  'solids content': 'solidscontent', 'solids': 'solidscontent', 'functional groups': 'groups', 'groups per molecule': 'groups',
  'lot number': 'lot', 'batch': 'lot', 'batch number': 'lot', 'source': 'propertysource', 'source of values': 'propertysource',
};
const heading = (h: string) => {
  const t = h.trim().toLowerCase().replace(/\s*[([].*[)\]]\s*$/, '');
  return HEADINGS[t] ?? t;
};

/** An empty list with the headings that are read on import, and one sheet that explains them. */
export function materialTemplate(groupIds: string[]): Uint8Array {
  return toXLSX([
    { name: 'Materials', rows: [['Name', 'Abbreviation', 'CAS number', 'Type', 'Formula', 'Molar mass (g/mol)', 'Mn (g/mol)', 'Density (g/mL)', 'Purity (%)', 'Solids content (%)', 'Groups', 'AHEW (g/eq)', 'Supplier', 'Lot number', 'Source of values']] },
    {
      name: 'How to fill in',
      rows: [
        ['Column', 'What to enter'],
        ['Name', 'Needed. Every other cell can stay empty; it is then shown as unknown.'],
        ['Type', CATS.join(', ')],
        ['Groups', 'group:number per molecule, with a measured equivalent weight after @. Several groups are separated by ; Example: epoxide:2@172 ; hydroxyl:1'],
        ['', 'Names of groups: ' + groupIds.join(', ')],
        ['Molar mass or Mn', 'Molar mass for one defined molecule. Mn for an oligomer or polymer.'],
        ['AHEW', 'Amine hydrogen equivalent weight from the datasheet, not the amine value.'],
      ],
    },
  ]);
}

/**
 * Turn CSV rows into chemicals. Only values present in the file are set: empty cells stay
 * unknown (never defaulted). Unknown group ids or categories are reported, not guessed.
 */
export function chemicalsFromRows(rows: string[][], knownGroups: Set<string>): ChemImport {
  const out: ChemImport = { chemicals: [], skipped: [] };
  if (rows.length < 2) return out;
  const plain = rows[0].map((h) => h.trim().toLowerCase());
  const head = plain.includes('polylabmaterialversion') || plain.includes('polylabmaterialjson') ? plain : rows[0].map(heading);
  const col = (name: string) => head.indexOf(name.toLowerCase());
  if (col('name') < 0) {
    out.skipped.push('No "name" column found.');
    return out;
  }
  const versionCol = col('polylabMaterialVersion');
  const payloadCol = col('polylabMaterialJSON');
  if (versionCol >= 0 || payloadCol >= 0) {
    if (versionCol < 0 || payloadCol < 0) {
      out.skipped.push('Incomplete versioned material CSV: both metadata columns are required.');
      return out;
    }
    const ids = new Set<string>();
    for (const [k,r] of rows.slice(1).entries()) {
      try {
        if (r[versionCol] !== '2') throw Error('Unsupported or missing material format version.');
        const parsed = materialSchema.safeParse(JSON.parse(r[payloadCol] ?? ''));
        if (!parsed.success) throw Error('Invalid full material record: '+parsed.error.issues[0]?.message);
        const c = parsed.data as Chemical;
        if (c.groups.some(g=>!knownGroups.has(g.group))) throw Error('Unknown functional group; import its definition first.');
        if (ids.has(c.id)) throw Error('Duplicate material ID in CSV: '+c.id);
        // Reject edits to preview cells instead of ignoring them or changing record semantics.
        const canonical = chemicalsToRows([c])[1];
        for (const [i,h] of CHEM_CSV_COLUMNS.entries()) {
          if (h === 'polylabMaterialJSON' || h === 'polylabMaterialVersion') continue;
          const j=col(h);
          if (j>=0 && (r[j]??'')!==String(canonical[i])) throw Error('Preview column '+h+' differs from full record; edit the material in PolyLab.');
        }
        ids.add(c.id);
        out.chemicals.push(c);
      } catch(e) { out.skipped.push('Row '+(k+2)+': '+String(e)); }
    }
    return out;
  }
  out.legacy = true;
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
      propertySource: str(r, 'propertySource') ?? 'Imported from a list',
      createdAt: t,
      updatedAt: t,
      revision: 1,
    });
  });
  return out;
}
