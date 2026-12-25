import { useState } from 'react';
import { Pencil, RefreshCw } from 'lucide-react';
import { useStore } from '../store';
import type { Formulation, FormulationLine } from '../../engine/types';
import { getReactionModel, withoutInventory } from '../../engine';
import { Hint, Modal, NumberField, TextField } from './ui';
import { ChemicalEditor } from '../pages/Library';
import { LibraryUpdate } from './LibraryUpdate';

export function FormulationSettings({ f, set }: { f: Formulation; set: (p: Partial<Formulation>) => void }) {
  const a = f.analysis;
  const setA = (p: Partial<Formulation['analysis']>) => set({ analysis: { ...a, ...p } });
  const resin = f.resinLineIds ?? f.lines.filter((l) => l.role === 'reactive' || l.role === 'polymer').map((l) => l.id);
  const chainRx = f.reactions.some((r) => getReactionModel(r.config).mechanism === 'chain');
  const raft = f.reactions.some((r) => r.config.modelId === 'raft');
  return (
    <details className="card p-3">
      <summary className="cursor-pointer text-sm font-semibold">Advanced settings</summary>
      <div className="mt-2 space-y-3 text-sm">
        <div>
          <label className="label">phr / resin basis components</label>
          <p className="mb-1 text-xs text-slate-600">{f.resinLineIds === undefined && f.lines.some(l=>l.role==='reactive') ? 'Unconfirmed: select the base resin(s), excluding hardener and additives, then confirm. Reactive phr is blocked until confirmed.' : 'The selected components define the 100-part mass reference. The material specified in phr must be outside this reference.'}</p>
          <div className="flex flex-wrap gap-1">
            {f.lines.map((l) => (
              <label key={l.id} className="flex items-center gap-1 rounded border border-slate-200 px-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={resin.includes(l.id)}
                  onChange={(e) => set({ resinLineIds: e.target.checked ? [...resin, l.id] : resin.filter((x) => x !== l.id) })}
                />
                {l.chemical.abbreviation || l.chemical.name}
              </label>
            ))}
          </div>
          {f.resinLineIds === undefined && <button className="btn text-xs mt-1" onClick={()=>set({resinLineIds:[...resin]})}>Confirm selected resin basis</button>}
          {f.resinLineIds && (
            <button className="btn-ghost text-xs" onClick={() => set({ resinLineIds: undefined })}>
              Clear explicit resin selection
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label">Network density (g/mL)</label>
            <NumberField value={a.networkDensity} onCommit={(v) => setA({ networkDensity: v })} placeholder="optional" />
          </div>
          <div>
            <label className="label">Temperature (K)</label>
            <NumberField value={a.temperatureK} onCommit={(v) => setA({ temperatureK: v })} placeholder="optional" />
          </div>
          <p className="col-span-2 text-[11px] text-slate-500">Both are needed for the optional ideal rubber-elasticity estimate (unfilled, isotropic, rubbery networks only).</p>
          <div>
            <label className="label">Wet film thickness (µm)</label>
            <NumberField value={a.wetFilmThickness} onCommit={(v) => setA({ wetFilmThickness: v })} placeholder="coatings" />
          </div>
        </div>
        {chainRx && (
          <div>
            <label className="label">Copolymerization (Mayo–Lewis, user reactivity ratios)</label>
            <div className="grid grid-cols-2 gap-1">
              {(['line1', 'line2'] as const).map((k, i) => (
                <select key={k} className="field-sm" value={a.copolymer?.[k] ?? ''} onChange={(e) => setA({ copolymer: { line1: '', line2: '', r1: 1, r2: 1, ...a.copolymer, [k]: e.target.value } })}>
                  <option value="">monomer {i + 1}</option>
                  {f.lines.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.chemical.abbreviation || l.chemical.name}
                    </option>
                  ))}
                </select>
              ))}
              <label className="text-xs">
                r₁ <NumberField className="field-sm w-16" value={a.copolymer?.r1} onCommit={(v) => a.copolymer && setA({ copolymer: { ...a.copolymer, r1: v ?? 1 } })} />
              </label>
              <label className="text-xs">
                r₂ <NumberField className="field-sm w-16" value={a.copolymer?.r2} onCommit={(v) => a.copolymer && setA({ copolymer: { ...a.copolymer, r2: v ?? 1 } })} />
              </label>
            </div>
            {a.copolymer && (
              <button className="btn-ghost text-xs" onClick={() => setA({ copolymer: undefined })}>
                remove
              </button>
            )}
          </div>
        )}
        {raft && (
          <div>
            <label className="label">RAFT initiator-derived chains (optional kinetics)</label>
            <div className="grid grid-cols-3 gap-1 text-xs">
              <label>
                f <NumberField className="field-sm w-full" value={a.initiatorEfficiency} onCommit={(v) => setA({ initiatorEfficiency: v })} />
              </label>
              <label>
                k_d (1/s) <NumberField className="field-sm w-full" value={a.kd} onCommit={(v) => setA({ kd: v })} />
              </label>
              <label>
                t (s) <NumberField className="field-sm w-full" value={a.time} onCommit={(v) => setA({ time: v })} />
              </label>
            </div>
          </div>
        )}
        <div>
          <label className="label">Description / preparation notes</label>
          <textarea className="field" rows={3} value={f.description ?? ''} onChange={(e) => set({ description: e.target.value || undefined })} />
        </div>
      </div>
    </details>
  );
}

/** `purity`: opened to state the purity, so it goes straight to that field and closes when done. */
export function LineEditor({ f, lineId, setLine, onClose, purity = false }: { f: Formulation; lineId: string; setLine: (id: string, p: Partial<FormulationLine>) => void; onClose: () => void; purity?: boolean }) {
  const { db } = useStore();
  const l = f.lines.find((x) => x.id === lineId);
  const [editChem, setEditChem] = useState(purity);
  const [updating, setUpdating] = useState(false);
  if (!l) return null;
  const lib = db.library.find((c) => c.id === l.libraryId);
  const st = l.stock;
  const setStock = (p: Partial<NonNullable<FormulationLine['stock']>> | null) => setLine(l.id, { stock: p === null ? undefined : { basis: 'wt_percent', value: 10, ...st, ...p } });
  if (editChem)
    return (
      <ChemicalEditor
        chemical={l.chemical}
        title={`Properties used in this formulation: ${l.chemical.name}`}
        focusPurity={purity}
        onCancel={() => (purity ? onClose() : setEditChem(false))}
        onSave={(c) => {
          setLine(l.id, { chemical: { ...c, revision: l.chemical.revision } });
          if (purity) onClose();
          else setEditChem(false);
        }}
      />
    );
  if (updating && lib)
    return (
      <LibraryUpdate
        items={[{ line: l, lib }]}
        records={f.actuals.filter((a) => a.recipe).length}
        onClose={() => setUpdating(false)}
        onApply={() => {
          setLine(l.id, { chemical: structuredClone(withoutInventory(lib)) });
          setUpdating(false);
        }}
      />
    );
  const reactionIds = l.reactionIds ?? (f.reactions[0] ? [f.reactions[0].id] : []);
  return (
    <Modal title={l.chemical.name} onClose={onClose} footer={<button className="btn-primary" onClick={onClose}>Done</button>}>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={() => setEditChem(true)}>
            <Pencil size={14} /> Edit properties (this formulation only)
          </button>
          {lib && (
            <button className="btn" onClick={() => setUpdating(true)} disabled={lib.revision === l.chemical.revision}>
              <RefreshCw size={14} /> Update from library {lib.revision === l.chemical.revision ? '(up to date)' : `(rev. ${lib.revision})…`}
            </button>
          )}
        </div>
        <p className="text-xs text-slate-500" data-snapshot-note>
          This formulation keeps its own copy of the material's properties. Editing it here changes only this formulation; editing the global entry in Materials never changes saved formulations
          {lib ? ` (library entry: revision ${lib.revision ?? 1}${lib.revision === l.chemical.revision ? ', same values' : ', differs from this copy'})` : ' (no library entry)'}.
        </p>
        {f.reactions.length > 1 && (l.role === 'reactive' || l.role === 'control_agent') && (
          <div>
            <label className="label">Takes part in reaction subsystem(s)</label>
            {f.reactions.map((r) => (
              <label key={r.id} className="mr-3 inline-flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={reactionIds.includes(r.id)}
                  onChange={(e) => setLine(l.id, { reactionIds: e.target.checked ? [...reactionIds, r.id] : reactionIds.filter((x) => x !== r.id) })}
                />
                {r.name}
              </label>
            ))}
            <Hint>Selecting several subsystems models dual cure (the ledger consumes groups stage by stage).</Hint>
          </div>
        )}
        {['solvent','additive'].includes(l.role) && <div>
          <label className="block font-medium">Material fate after processing
            <select className="field mt-1 w-full" value={l.processingFate??'default'} onChange={e=>setLine(l.id,{processingFate:e.target.value==='default'?undefined:e.target.value as 'removed'|'retained_liquid'})}>
              <option value="default">Use material default</option>
              <option value="removed">Material — removed during processing</option>
              <option value="retained_liquid">Gel medium / liquid — retained</option>
            </select>
          </label>
          {l.chemical.volatile===false && !l.processingFate && <p className="text-xs text-amber-800">This material is nonvolatile. Explicitly classify a retained liquid or a removed material; the solvent role alone does not imply evaporation.</p>}
          <Hint>Applies to the material itself in this recipe only. Removal does not imply volatility; set the material's Volatile property explicitly. A supplied dispersion carrier is assumed removed; stock solvent follows its own removal setting. Retention is an assumed mass balance, not a swelling or evaporation prediction.</Hint>
        </div>}
        <div>
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" checked={!!st} onChange={(e) => setStock(e.target.checked ? {} : null)} /> Dispensed as a stock solution
          </label>
          {st && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div>
                <label className="label">Concentration</label>
                <div className="flex gap-1">
                  <NumberField value={st.value} onCommit={(v) => setStock({ value: v ?? 0 })} min={0} ariaLabel="Stock concentration" />
                  <select className="field w-24" value={st.basis} onChange={(e) => setStock({ basis: e.target.value as 'wt_percent' })}>
                    <option value="wt_percent">wt%</option>
                    <option value="g_per_L">g/L</option>
                    <option value="mol_per_L">mol/L</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Solution density (g/mL)</label>
                <NumberField value={st.solutionDensity} onCommit={(v) => setStock({ solutionDensity: v })} placeholder={st.basis === 'wt_percent' ? 'optional' : 'required'} />
              </div>
              <div>
                <label className="label">Solvent</label>
                <TextField value={st.solventName} onCommit={(v) => setStock({ solventName: v || undefined })} />
              </div>
              <label className="flex items-end gap-1 pb-1">
                <input type="checkbox" checked={st.solventVolatile ?? true} onChange={(e) => setStock({ solventVolatile: e.target.checked })} /> remove stock solvent after processing
              </label>
              <p className="col-span-2 text-xs text-slate-500">The dispensed amount is the mass/volume of solution. For dilute solutions you may enter the solvent density as an approximation — record that assumption in the notes.</p>
            </div>
          )}
        </div>
        <div>
          <label className="label">Line notes</label>
          <textarea className="field" rows={2} value={l.notes ?? ''} onChange={(e) => setLine(l.id, { notes: e.target.value || undefined })} />
        </div>
        <div className="rounded bg-slate-50 p-2 text-xs text-slate-600">
          <div>
            <b>Snapshot:</b> M = {l.chemical.mn ? `Mn ${l.chemical.mn}` : l.chemical.mw ?? 'unknown'} g/mol · ρ = {l.chemical.density ?? 'unknown'} g/mL · purity = {l.chemical.purity ?? 'not specified'} %
          </div>
          <div>{l.chemical.propertySource}</div>
        </div>
      </div>
    </Modal>
  );
}

