import type { Chemical, Constraint, FormulationLine } from '../engine/types';
import { C, dimensionOf, newLine, nowIso, toBase, uid } from '../engine';

export interface PastedRow {
  name: string;
  amount?: number;
  unit?: string;
}

const num = (s: string | undefined) => {
  if (s === undefined) return NaN;
  const t = s.trim().replace(/\s/g, '').replace(',', '.');
  return t === '' ? NaN : Number(t);
};

/**
 * Parse rows copied from a spreadsheet: "name [tab] amount [tab] unit". Also accepts
 * "name; amount" and "name amount unit" (amount must then be the last number). A header row
 * without a number is skipped.
 */
export function parsePastedRows(text: string): PastedRow[] {
  const rows: PastedRow[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let cells = line.includes('\t') ? line.split('\t') : line.includes(';') ? line.split(';') : [];
    if (!cells.length) {
      const m = /^(.*?)[\s]+([-+]?\d+(?:[.,]\d+)?)\s*([a-zA-Zµ]+)?$/.exec(line);
      cells = m ? [m[1], m[2], m[3] ?? ''] : [line];
    }
    cells = cells.map((c) => c.trim());
    const name = cells[0];
    if (!name) continue;
    // find the first numeric cell after the name
    let amount: number | undefined;
    let unit: string | undefined;
    for (let i = 1; i < cells.length; i++) {
      const v = num(cells[i]);
      if (Number.isFinite(v)) {
        amount = v;
        const u = cells[i + 1]?.trim();
        if (u && dimensionOf(u)) unit = u;
        break;
      }
    }
    if (amount === undefined && rows.length === 0 && cells.length > 1 && /mass|amount|name|material|component/i.test(line)) continue; // header
    rows.push({ name, amount, unit });
  }
  return rows;
}

const norm = (s?: string) => (s ?? '').toLowerCase().replace(/[\s\-–_,()]/g, '');

/** Find a library chemical by abbreviation, name or CAS (exact first, then unique partial match). */
export function matchChemical(lib: Chemical[], name: string): Chemical | undefined {
  const n = norm(name);
  if (!n) return undefined;
  const exact = lib.find((c) => norm(c.abbreviation) === n || norm(c.name) === n || norm(c.cas) === n);
  if (exact) return exact;
  const partial = lib.filter((c) => norm(c.name).includes(n) || (c.abbreviation && norm(c.abbreviation).includes(n)));
  return partial.length === 1 ? partial[0] : undefined;
}

/** Build formulation lines (and fixed amounts) from pasted rows. Unknown names become new materials with unknown properties. */
export function linesFromRows(lib: Chemical[], rows: PastedRow[]): { lines: FormulationLine[]; constraints: Constraint[]; created: Chemical[] } {
  const lines: FormulationLine[] = [];
  const constraints: Constraint[] = [];
  const created: Chemical[] = [];
  for (const r of rows) {
    let chem = matchChemical([...lib, ...created], r.name);
    if (!chem) {
      const t = nowIso();
      chem = {
        id: uid('chem'),
        name: r.name,
        kind: 'small_molecule',
        category: 'other',
        groups: [],
        createdAt: t,
        updatedAt: t,
        revision: 1,
        propertySource: 'Created from a pasted table — properties not yet entered.',
      };
      created.push(chem);
    }
    const l = newLine(chem);
    lines.push(l);
    if (r.amount !== undefined && r.amount >= 0) {
      const unit = r.unit ?? 'g';
      const dim = dimensionOf(unit);
      if (dim === 'mass') constraints.push(C.fixedMass(l.id, toBase(r.amount, unit), unit));
      else if (dim === 'volume') constraints.push(C.value(C.line(l.id), 'volume', toBase(r.amount, unit), { ownerLineId: l.id, displayUnit: unit }));
      else if (dim === 'amount') constraints.push(C.value(C.line(l.id), 'moles', toBase(r.amount, unit), { ownerLineId: l.id, displayUnit: unit }));
      else constraints.push(C.fixedMass(l.id, r.amount, 'g'));
    }
  }
  return { lines, constraints, created };
}
