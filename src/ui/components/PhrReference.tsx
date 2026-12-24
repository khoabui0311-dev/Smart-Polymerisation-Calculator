/**
 * The reference of a phr target, asked for where phr is set. The rules are those of the calculation engine:
 *  - with reactive materials nothing is assumed: the base resin has to be chosen (a hardener is not one by default);
 *  - in a recipe without reactive materials the polymers are the reference unless other materials were chosen;
 *  - the material dosed in phr is never part of its own reference.
 * The reference (`resinLineIds`) belongs to the recipe, so every phr target and "of resin" percentage shares it.
 */
import { useMemo } from 'react';
import type { Constraint, Formulation } from '../../engine/types';
import { C, calculate, formatSig, type CalculationResult } from '../../engine';
import { roleLabel } from '../../io/export';
import { constraintName, friendlyStatus, lineName } from '../friendly';

/** Reference in force now; undefined = not known yet, it has to be chosen. */
export function phrReference(f: Formulation): string[] | undefined {
  if (f.resinLineIds) return f.resinLineIds;
  if (f.lines.some((l) => l.role === 'reactive')) return undefined;
  const polymers = f.lines.filter((l) => l.role === 'polymer').map((l) => l.id);
  return polymers.length ? polymers : undefined;
}

const same = (a: string[] | undefined, b: string[] | undefined) => !!a && !!b && a.length === b.length && a.every((x) => b.includes(x));

/** What *Apply* stores: the reference only if it was chosen or changed here, so an unchanged recipe stays as it was. */
export function phrChange(f: Formulation, lineId: string, ref: string[]): { error?: string; resinLineIds?: string[] } {
  if (!ref.length) return { error: 'Choose the material or materials that make up the 100 parts.' };
  if (ref.includes(lineId)) return { error: `${lineName(f, lineId)} cannot be part of its own reference. Untick it, or use weight % instead.` };
  return same(ref, phrReference(f)) ? {} : { resinLineIds: ref };
}

/** Materials counted "of resin" now. Without a chosen reference the engine counts reactive materials and polymers. */
const resinNow = (f: Formulation) => f.resinLineIds ?? f.lines.filter((l) => l.role === 'reactive' || l.role === 'polymer').map((l) => l.id);

export interface PhrAffected {
  id: string;
  name: string;
  from: string;
  to: string;
}
/** The other targets and entries that count "of resin" and would count something else with this reference. */
export function phrAffected(f: Formulation, lineId: string, ref: string[]): PhrAffected[] {
  const names = (ids: string[]) => f.lines.filter((l) => ids.includes(l.id)).map((l) => lineName(f, l.id)).join(' + ') || 'nothing';
  const known = phrReference(f);
  return f.constraints.flatMap((c: Constraint) => {
    if (c.ownerLineId === lineId || !JSON.stringify(c).includes('"basis":"resin"')) return [];
    const open = c.type === 'ratio' && c.scale === 'phr' && !known; // blocked until a reference is chosen
    if (!open && same(resinNow(f), ref)) return [];
    return [{ id: c.id, name: constraintName(f, c.id), from: open ? 'not chosen' : names(resinNow(f)), to: names(ref) }];
  });
}

export function PhrReference({ f, lineId, value, selected, onChange }: { f: Formulation; lineId: string; value?: number; selected: string[]; onChange: (ids: string[]) => void }) {
  const now = phrReference(f);
  const name = lineName(f, lineId);
  const changed = !!now && !same(now, selected);
  const affected = phrAffected(f, lineId, selected);
  const preview = useMemo(() => {
    const p = phrChange(f, lineId, selected);
    if (value === undefined || p.error) return undefined;
    const g: Formulation = { ...f, ...(p.resinLineIds ? { resinLineIds: p.resinLineIds } : {}), constraints: [...f.constraints.filter((c) => c.ownerLineId !== lineId), C.phr(lineId, value)] };
    return { g, r: calculate(g), before: calculate(f) };
  }, [f, lineId, value, selected]);
  const refNames = f.lines.filter((l) => selected.includes(l.id)).map((l) => lineName(f, l.id)).join(' + ');
  // The dosed material is listed only if it is in the reference now, so that it can be taken out.
  const rows = f.lines.filter((l) => l.id !== lineId || selected.includes(l.id) || now?.includes(l.id));
  return (
    <div className="space-y-2" data-phr-reference>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-slate-800">100 parts of which material(s)?</legend>
        <div className="flex flex-wrap gap-1">
          {rows.map((l) => (
            <label key={l.id} className={`flex cursor-pointer items-center gap-1.5 rounded border bg-white px-2 py-1 text-sm ${selected.includes(l.id) ? 'border-teal-600 bg-teal-50' : 'border-slate-300'}`}>
              <input type="checkbox" checked={selected.includes(l.id)} onChange={(e) => onChange(f.lines.map((x) => x.id).filter((id) => (id === l.id ? e.target.checked : selected.includes(id))))} />
              {lineName(f, l.id)} <span className="text-xs text-slate-500">{roleLabel(l.role)}</span>
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-600">
          {!now && !selected.length
            ? 'Not chosen yet. Choose the base resin or rubber; a hardener counts only if you include it. This is saved with the recipe and used for all its phr values.'
            : now && !f.resinLineIds && !changed
              ? 'The polymers of this recipe, as no other reference was chosen.'
              : 'Saved with the recipe and used for all its phr values.'}
        </p>
      </fieldset>
      {affected.length > 0 && (
        <p className="msg msg-warn" role="note" data-phr-affected>
          {selected.length
            ? `This reference also changes: ${affected.map((a) => `${a.name} (counted on ${a.from} → ${a.to})`).join('; ')}.`
            : `The reference is shared. It also applies to: ${affected.map((a) => `${a.name} (now counted on ${a.from})`).join('; ')}.`}
        </p>
      )}
      <div className="min-h-16 rounded border border-slate-200 bg-white p-2 text-sm" aria-live="polite" data-phr-preview>
        <div className="font-medium text-slate-900">
          {value === undefined ? '?' : String(+value.toPrecision(6))} g {name} per 100 g {refNames || '?'}
        </div>
        {preview ? <Outcome f={f} lineId={lineId} {...preview} /> : <div className="text-xs text-slate-600">{value === undefined ? 'Enter the phr value to see the mass.' : phrChange(f, lineId, selected).error}</div>}
      </div>
    </div>
  );
}

function Outcome({ f, lineId, g, r, before }: { f: Formulation; lineId: string; g: Formulation; r: CalculationResult; before: CalculationResult }) {
  const m = r.solve.status === 'solved' ? r.solve.masses : undefined;
  if (!m) return <div className="text-xs text-amber-900">With this target: {friendlyStatus(g, r).title}</div>;
  const was = before.solve.status === 'solved' ? before.solve.masses : undefined;
  const mass = (x: number) => `${formatSig(x, 5)} g`;
  const moved = was ? f.lines.flatMap((l, i) => (l.id !== lineId && Math.abs(m[i] - was[i]) > 1e-9 * Math.max(1e-9, Math.abs(was[i])) ? [`${lineName(f, l.id)} ${mass(was[i])} → ${mass(m[i])}`] : [])) : [];
  const total = [before, r].map((x) => x.evaluation?.totals.total);
  return (
    <div className="text-xs text-slate-700">
      Reference {mass(r.evaluation!.totals.resin)} (without stock solvent or carrier) → {lineName(f, lineId)} {mass(m[f.lines.findIndex((l) => l.id === lineId)])} to weigh.
      {was && <> {moved.length ? `Recalculated: ${moved.join(', ')}.` : 'All other amounts stay the same.'}</>}
      {was && total[0] !== undefined && total[1] !== undefined && Math.abs(total[1] - total[0]) > 1e-9 * total[0] && ` Total to weigh ${mass(total[0])} → ${mass(total[1])}.`}
    </div>
  );
}
