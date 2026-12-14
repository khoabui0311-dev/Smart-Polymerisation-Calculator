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

export interface BlockEntry {
  /** Row offset from the cell the block was pasted into. */
  row: number;
  col: string;
  /** undefined = empty cell (clears that column's entry). */
  value: number | undefined;
}

/**
 * Plan the paste of a rectangular block of cells (rows × tab-separated columns) into the
 * materials table, starting at column `startCol` of `editCols` (the visible editable columns,
 * left to right). Each material has exactly one entered amount: mass, wt %, mmol and volume of
 * one material are mathematically dependent, so when a row carries numbers in several columns
 * only one is used — the `prefer` column if that row has a value there, otherwise the first —
 * and the row is reported in `dependentRows` so the caller can ask the user. A block whose first
 * column is text (material names) is reported as `materialRows` so the caller can add materials.
 */
export function planBlockPaste(
  text: string,
  startCol: string,
  editCols: string[],
  prefer?: string,
): { entries: BlockEntry[]; ignored: number; invalid: number; materialRows: boolean; dependentRows: number; columns: string[]; rows: number; header: boolean } {
  const rows = text.replace(/\r/g, '').replace(/\n+$/, '').split('\n').map((r) => r.split('\t'));
  // A header row (only text, followed by rows with numbers) is not data: drop it so that values land on the
  // rows they were pasted next to, and use its column names when every one of them is recognised.
  let headerCols: (string | undefined)[] | undefined;
  const isText = (c: string) => c.trim() !== '' && Number.isNaN(num(c.trim()));
  if (rows.length > 1 && rows[0].some((c) => c.trim()) && rows[0].every((c) => !c.trim() || isText(c)) && rows.slice(1).some((r) => r.some((c) => c.trim() && !isText(c)))) {
    const head = rows.shift()!;
    const mapped = head.map((h) => headerColumn(h));
    if (mapped.every((m, j) => (m ? editCols.includes(m) : !head[j].trim()))) headerCols = mapped;
  }
  const out = { entries: [] as BlockEntry[], ignored: 0, invalid: 0, materialRows: false, dependentRows: 0, columns: [] as string[], rows: rows.length, header: rows.length < text.replace(/\n+$/, '').split('\n').length };
  const firstCells = rows.map((r) => r[0]?.trim() ?? '').filter(Boolean);
  if (firstCells.length && firstCells.filter((c) => Number.isNaN(num(c))).length > firstCells.length / 2) {
    out.materialRows = true;
    return out;
  }
  const c0 = Math.max(0, editCols.indexOf(startCol));
  const cols = new Set<string>();
  rows.forEach((cells, k) => {
    const found: { col: string; v: number }[] = [];
    cells.forEach((raw, j) => {
      const col = headerCols ? headerCols[j] : editCols[c0 + j];
      const t = raw.trim();
      if (!col) {
        if (t) out.ignored++;
        return;
      }
      if (t === '') {
        if (cells.length === 1) out.entries.push({ row: k, col, value: undefined });
        return;
      }
      const v = num(t);
      if (!Number.isFinite(v) || v < 0) {
        out.invalid++;
        return;
      }
      found.push({ col, v });
      cols.add(col);
    });
    if (!found.length) return;
    if (found.length > 1) out.dependentRows++;
    const use = found.find((x) => x.col === prefer) ?? found[0];
    out.ignored += found.length - 1;
    out.entries.push({ row: k, col: use.col, value: use.v });
  });
  out.columns = editCols.filter((c) => cols.has(c));
  return out;
}

/** Column named by a pasted header cell ("Mass (g)", "wt%", "mmol", "Volume / mL"), if recognised. */
export function headerColumn(h: string): string | undefined {
  const t = h.trim().toLowerCase();
  if (!t) return undefined;
  if (/wt|%|percent|fraction/.test(t)) return 'wt';
  if (/mmol|\bmol\b|moles?/.test(t)) return 'mmol';
  if (/vol|\bml\b|\bl\b|µl|ul/.test(t)) return 'volume';
  if (/mass|weight|amount|\bg\b|\bmg\b|\bkg\b|grams?/.test(t)) return 'mass';
  return undefined;
}
