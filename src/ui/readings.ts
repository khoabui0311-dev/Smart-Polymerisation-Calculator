/**
 * Readings typed at the bench. A reading that is not a mass of 0 or more is never saved and never replaced by a
 * guess: its text is kept beside the saved reading, marked as not saved, until it is corrected or discarded.
 * The kept text belongs to the browser session (it survives a reload or a change of tab), not to the database.
 */
const KEY = 'polylab.weigh.unsaved';
const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

export type Reading = { ok: true; value: number | undefined } | { ok: false; reason: string };

/** Read what was typed (decimal point or comma). Empty text means "no reading". */
export function parseReading(text: string): Reading {
  const t = text.trim().replace(',', '.');
  if (t === '') return { ok: true, value: undefined };
  if (!NUMBER.test(t)) return { ok: false, reason: 'is not a number' };
  const v = Number(t);
  if (!Number.isFinite(v)) return { ok: false, reason: 'is too large' };
  if (v < 0) return { ok: false, reason: 'is below zero' };
  return { ok: true, value: v === 0 ? 0 : v };
}

/** Unsaved texts by record, then by input ("table:<line>", "mass:<line>", …). */
export type Unsaved = Record<string, Record<string, string>>;

export function loadUnsaved(): Unsaved {
  try {
    const x = JSON.parse(sessionStorage.getItem(KEY) ?? '{}');
    return x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  } catch {
    return {};
  }
}

export function storeUnsaved(u: Unsaved) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(u));
  } catch {
    /* the text is still held by the open view */
  }
}

/** Set (or, with undefined, discard) the unsaved text of one input. */
export function withUnsaved(u: Unsaved, record: string, input: string, text: string | undefined): Unsaved {
  const { [input]: _, ...rest } = u[record] ?? {};
  const next = text === undefined ? rest : { ...rest, [input]: text };
  const { [record]: __, ...others } = u;
  return Object.keys(next).length ? { ...others, [record]: next } : others;
}

/**
 * A pasted column of masses (g), one line per material. A blank line leaves its material unchanged.
 * If any line cannot be read, nothing is taken over: a partly applied column would be easy to miss.
 */
export function parseMassColumn(text: string, names: string[]): { ok: true; values: (number | undefined)[] } | { ok: false; reason: string } {
  const rows = text.replace(/\s+$/, '').split(/\r?\n/).map((s) => s.split('\t')[0].trim());
  if (rows.length === 1 && rows[0] === '') return { ok: false, reason: 'There is no mass in the clipboard.' };
  if (rows.length > names.length) return { ok: false, reason: `${rows.length} lines were pasted for ${names.length} materials.` };
  const values: (number | undefined)[] = [];
  for (const [i, row] of rows.entries()) {
    const r = parseReading(row);
    if (!r.ok) return { ok: false, reason: `Line ${i + 1} (${names[i]}): “${row.slice(0, 40)}” ${r.reason}.` };
    values.push(r.value);
  }
  return { ok: true, values };
}
