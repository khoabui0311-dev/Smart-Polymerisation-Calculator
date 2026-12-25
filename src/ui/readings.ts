/**
 * Readings typed at the bench. A reading that is not a mass of 0 or more is never saved and never replaced by a
 * guess: its text is kept beside the saved reading, marked as not saved, until it is corrected or discarded.
 * The kept text belongs to the browser session (it survives a reload or a change of tab), not to the database.
 */
import type { ActualLineEntry, FormulationLine } from '../engine/types';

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

/** Far above any batch (a million tonnes), and low enough that totals and deviations always stay numbers. */
export const MAX_GRAMS = 1e12;

/** Why a reading cannot be stored although it was read: `stored` is its value in the unit of the record (g). */
export const storable = (v: number | undefined, stored: (v: number) => number = (x) => x): string | undefined => (v === undefined || stored(v) <= MAX_GRAMS ? undefined : 'is too large');

/** A tolerance has no "not recorded": an empty field is not 0 %. */
export const toleranceProblem = (v: number | undefined): string | undefined => (v === undefined ? 'is empty' : undefined);

/** Unsaved texts by record, then by input ("table:<line>", "mass:<line>", "tolerance", …). */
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
 * The unsaved texts that have a field in the record: a material that was removed, or is no longer a stock solution, has
 * none. This is the only rule for "not saved": what is marked, what the message names and what stops finalizing.
 */
export function shownUnsaved(texts: Record<string, string> | undefined, lines: Pick<FormulationLine, 'id' | 'stock'>[]): Record<string, string> {
  const fields = new Set(['tolerance', ...lines.flatMap((l) => ['table', 'mass', 'volume', ...(l.stock ? ['stock'] : [])].map((kind) => `${kind}:${l.id}`))]);
  return Object.fromEntries(Object.entries(texts ?? {}).filter(([input]) => fields.has(input)));
}

/** What a record holds for materials that are no longer in its recipe (records from before recipe snapshots only). */
export const removedEntries = (entries: ActualLineEntry[], lines: { id: string }[]) => entries.filter((e) => !lines.some((l) => l.id === e.lineId));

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
    const problem = storable(r.value);
    if (problem) return { ok: false, reason: `Line ${i + 1} (${names[i]}): “${row.slice(0, 40)}” ${problem}.` };
    values.push(r.value);
  }
  return { ok: true, values };
}
