import { useMemo, useState } from 'react';
import { Plus, Pencil, Copy, Trash2, Search, Calculator } from 'lucide-react';
import { useStore } from '../store';
import type { Chemical, ChemicalCategory, ChemicalKind, GroupEntry } from '../../engine/types';
import { groupRegistry, industrial, REACTION_MODELS, uid, nowIso, formatSig } from '../../engine';
import { tryMolarMass } from '../../engine/formula';
import { Modal, NumberField, TextField, Hint, PageHeader, Empty } from '../components/ui';

export const CATEGORIES: { id: ChemicalCategory; label: string }[] = [
  { id: 'monomer', label: 'Monomer' },
  { id: 'crosslinker', label: 'Crosslinker' },
  { id: 'chain_extender', label: 'Chain extender' },
  { id: 'oligomer', label: 'Oligomer / prepolymer' },
  { id: 'polymer', label: 'Polymer' },
  { id: 'catalyst', label: 'Catalyst' },
  { id: 'initiator', label: 'Thermal initiator' },
  { id: 'photoinitiator', label: 'Photoinitiator' },
  { id: 'raft_agent', label: 'RAFT agent' },
  { id: 'atrp_initiator', label: 'ATRP initiator' },
  { id: 'ligand', label: 'Ligand' },
  { id: 'solvent', label: 'Solvent' },
  { id: 'filler', label: 'Filler / pigment' },
  { id: 'additive', label: 'Additive' },
  { id: 'other', label: 'Other' },
];
export const catLabel = (c: string) => CATEGORIES.find((x) => x.id === c)?.label ?? c;

export function blankChemical(): Chemical {
  const t = nowIso();
  return { id: uid('chem'), name: '', kind: 'small_molecule', category: 'monomer', groups: [], createdAt: t, updatedAt: t, revision: 1 };
}

export function groupSummary(c: Chemical, custom = groupRegistry()): string {
  return c.groups.map((g) => `${g.count ?? '?'}× ${custom.get(g.group)?.symbol ?? g.group}${g.ew ? ` (EW ${formatSig(g.ew, 4)})` : ''}`).join(', ') + (c.ahew ? `${c.groups.length ? ', ' : ''}AHEW ${c.ahew}` : '');
}

export function LibraryPage() {
  const { db, upsertChemical, deleteChemical } = useStore();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string>('all');
  const [editing, setEditing] = useState<Chemical | null>(null);
  const reg = useMemo(() => groupRegistry(db.customGroups), [db.customGroups]);
  const list = db.library.filter(
    (c) =>
      (cat === 'all' || c.category === cat) &&
      (!q || [c.name, c.abbreviation, c.cas, c.formula, c.supplier, c.lot].some((x) => x?.toLowerCase().includes(q.toLowerCase()))),
  );
  return (
    <div className="mx-auto max-w-7xl p-6">
      <PageHeader
        title="Chemical library"
        subtitle="Editable, persistent record of chemicals and commercial materials. Formulations keep their own snapshot, so editing here never changes saved formulations."
        actions={
          <button className="btn-primary" onClick={() => setEditing(blankChemical())}>
            <Plus size={16} /> New chemical
          </button>
        }
      />
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="relative">
          <Search size={15} className="absolute left-2 top-2 text-slate-400" />
          <input className="field w-64 pl-7" placeholder="Search name, CAS, formula, lot…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search library" />
        </div>
        <select className="field w-48" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category filter">
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      {list.length === 0 ? (
        <Empty>No chemicals match.</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <th className="th">Name</th>
                <th className="th">Category</th>
                <th className="th">Formula / CAS</th>
                <th className="th text-right">M (g/mol)</th>
                <th className="th text-right">ρ (g/mL)</th>
                <th className="th">Functional groups</th>
                <th className="th">Lot / supplier</th>
                <th className="th"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="td">
                    <div className="font-medium">{c.name}</div>
                    {c.abbreviation && <div className="text-xs text-slate-500">{c.abbreviation}</div>}
                  </td>
                  <td className="td text-xs">{catLabel(c.category)}</td>
                  <td className="td text-xs">
                    <div>{c.formula ?? '—'}</div>
                    <div className="text-slate-400">{c.cas}</div>
                  </td>
                  <td className="td num text-right">{c.mn ? `Mn ${formatSig(c.mn, 5)}` : c.mw ? formatSig(c.mw, 6) : <span className="text-slate-400">unknown</span>}</td>
                  <td className="td num text-right">{c.density ?? <span className="text-slate-400">—</span>}</td>
                  <td className="td text-xs">{groupSummary(c, reg) || <span className="text-slate-400">none</span>}</td>
                  <td className="td text-xs">
                    {c.lot && <div>Lot {c.lot}</div>}
                    <div className="text-slate-500">{c.supplier}</div>
                  </td>
                  <td className="td whitespace-nowrap text-right">
                    <button className="btn-ghost" title="Edit" onClick={() => setEditing(structuredClone(c))}>
                      <Pencil size={15} />
                    </button>
                    <button className="btn-ghost" title="Duplicate (e.g. new lot)" onClick={() => setEditing({ ...structuredClone(c), id: uid('chem'), name: `${c.name} (copy)`, builtin: false, revision: 1 })}>
                      <Copy size={15} />
                    </button>
                    <button className="btn-ghost text-red-600" title="Delete" onClick={() => confirm(`Delete "${c.name}" from the library? Formulations keep their own copy.`) && deleteChemical(c.id)}>
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <ChemicalEditor
          chemical={editing}
          onCancel={() => setEditing(null)}
          onSave={(c) => {
            upsertChemical(c);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

const KINDS: { id: ChemicalKind; label: string }[] = [
  { id: 'small_molecule', label: 'Defined small molecule' },
  { id: 'oligomer', label: 'Oligomer' },
  { id: 'polymer', label: 'Polymer' },
  { id: 'mixture', label: 'Commercial mixture / dispersion' },
];

export function ChemicalEditor({ chemical, onSave, onCancel, title }: { chemical: Chemical; onSave: (c: Chemical) => void; onCancel: () => void; title?: string }) {
  const { db } = useStore();
  const [c, setC] = useState<Chemical>(chemical);
  const reg = useMemo(() => groupRegistry(db.customGroups), [db.customGroups]);
  const set = (p: Partial<Chemical>) => setC((x) => ({ ...x, ...p }));
  const setGroup = (i: number, p: Partial<GroupEntry>) => set({ groups: c.groups.map((g, k) => (k === i ? { ...g, ...p } : g)) });
  const formulaM = tryMolarMass(c.formula);
  const M = c.mn ?? c.mw;
  const [conv, setConv] = useState<{ i: number; kind: string; value?: number } | null>(null);
  const valid = c.name.trim().length > 0;
  const stepModels = REACTION_MODELS.filter((m) => m.mechanism === 'step' && !m.custom);
  const funcPreview = stepModels
    .map((m) => {
      const parts: string[] = [];
      let fA = 0;
      let fB = 0;
      for (const [side, def] of [
        ['A', m.sideA],
        ['B', m.sideB],
      ] as const) {
        for (const s of def?.sites ?? []) {
          const g = c.groups.find((x) => x.group === s.group);
          if (g?.count) {
            if (side === 'A') fA += g.count * s.sites;
            else fB += g.count * s.sites;
          }
        }
      }
      if (fA) parts.push(`${fA} ${m.sideA!.label}`);
      if (fB) parts.push(`${fB} ${m.sideB!.label}`);
      return parts.length ? { model: m.name, text: parts.join(' + ') } : null;
    })
    .filter(Boolean) as { model: string; text: string }[];

  return (
    <Modal
      wide
      title={title ?? (chemical.name ? `Edit: ${chemical.name}` : 'New chemical')}
      onClose={onCancel}
      footer={
        <>
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn-primary" disabled={!valid} onClick={() => onSave({ ...c, name: c.name.trim(), updatedAt: nowIso() })}>
            Save
          </button>
        </>
      }
    >
      <div className="grid gap-3 md:grid-cols-4">
        <div className="md:col-span-2">
          <label className="label">Name *</label>
          <TextField value={c.name} onCommit={(v) => set({ name: v })} ariaLabel="Name" />
        </div>
        <div>
          <label className="label">Abbreviation</label>
          <TextField value={c.abbreviation} onCommit={(v) => set({ abbreviation: v || undefined })} />
        </div>
        <div>
          <label className="label">CAS number</label>
          <TextField value={c.cas} onCommit={(v) => set({ cas: v || undefined })} />
        </div>
        <div>
          <label className="label">Material type</label>
          <select className="field" value={c.kind} onChange={(e) => set({ kind: e.target.value as ChemicalKind })}>
            {KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Category</label>
          <select className="field" value={c.category} onChange={(e) => set({ category: e.target.value as ChemicalCategory })}>
            {CATEGORIES.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Molecular formula</label>
          <TextField value={c.formula} onCommit={(v) => set({ formula: v || undefined })} placeholder="e.g. C6H18N4" />
          {c.formula && (formulaM ? <span className="text-xs text-slate-500">→ {formulaM.toFixed(3)} g/mol</span> : <span className="text-xs text-red-600">Formula not recognised</span>)}
        </div>
        <div>
          <label className="label">Molecular weight M (g/mol)</label>
          <div className="flex gap-1">
            <NumberField value={c.mw} onCommit={(v) => set({ mw: v })} min={0} ariaLabel="Molecular weight" />
            {formulaM && (
              <button className="btn px-1.5" title="Use molar mass from formula" onClick={() => set({ mw: +formulaM.toFixed(3) })}>
                <Calculator size={14} />
              </button>
            )}
          </div>
        </div>
        {c.kind !== 'small_molecule' && (
          <>
            <div>
              <label className="label">Mn (g/mol)</label>
              <NumberField value={c.mn} onCommit={(v) => set({ mn: v })} min={0} />
              <Hint>Used instead of M for moles.</Hint>
            </div>
            <div>
              <label className="label">Mw (g/mol)</label>
              <NumberField value={c.mwWeightAvg} onCommit={(v) => set({ mwWeightAvg: v })} min={0} />
            </div>
            <div>
              <label className="label">Repeat-unit M (g/mol)</label>
              <NumberField value={c.repeatUnitM} onCommit={(v) => set({ repeatUnitM: v })} min={0} />
            </div>
            <div>
              <label className="label">Degree of functionalization (%)</label>
              <NumberField value={c.degreeOfFunctionalization} onCommit={(v) => set({ degreeOfFunctionalization: v })} min={0} />
              <Hint>Applied to nominal group counts.</Hint>
            </div>
          </>
        )}
        <div>
          <label className="label">Density (g/mL)</label>
          <NumberField value={c.density} onCommit={(v) => set({ density: v })} min={0} />
        </div>
        <div>
          <label className="label">Purity / active content (%)</label>
          <NumberField value={c.purity} onCommit={(v) => set({ purity: v })} min={0} />
          <Hint>Of the non-volatile part. Blank = unknown (100 % used, flagged).</Hint>
        </div>
        <div>
          <label className="label">Solids content as supplied (%)</label>
          <NumberField value={c.solidsContent} onCommit={(v) => set({ solidsContent: v })} min={0} />
          <Hint>For dispersions/solutions sold as such.</Hint>
        </div>
        {c.solidsContent !== undefined && c.solidsContent < 100 && (
          <div>
            <label className="label">Volatile carrier</label>
            <TextField value={c.carrierName} onCommit={(v) => set({ carrierName: v || undefined })} placeholder="e.g. water" />
          </div>
        )}
      </div>

      <h3 className="mb-1 mt-4 text-sm font-semibold text-slate-700">Functional groups (identity only — reactive sites are defined by each reaction)</h3>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-slate-500">
            <th className="text-left font-medium">Group</th>
            <th className="text-left font-medium">Groups / molecule</th>
            <th className="text-left font-medium">Count basis</th>
            <th className="text-left font-medium">Measured EW (g/eq of group)</th>
            <th className="text-left font-medium">EW basis</th>
            <th className="text-left font-medium">EW source</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {c.groups.map((g, i) => (
            <tr key={i}>
              <td className="py-0.5 pr-1">
                <select className="field-sm w-full" value={g.group} onChange={(e) => setGroup(i, { group: e.target.value })} aria-label="Group type">
                  {[...reg.values()]
                    .filter((x) => !x.product || x.id === g.group || x.dynamic)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                </select>
              </td>
              <td className="py-0.5 pr-1">
                <NumberField className="field-sm w-20" value={g.count} onCommit={(v) => setGroup(i, { count: v })} min={0} ariaLabel="Count" />
              </td>
              <td className="py-0.5 pr-1">
                <select className="field-sm" value={g.countKind ?? 'nominal'} onChange={(e) => setGroup(i, { countKind: e.target.value as 'nominal' | 'measured' })}>
                  <option value="nominal">nominal</option>
                  <option value="measured">measured avg.</option>
                </select>
              </td>
              <td className="py-0.5 pr-1">
                <div className="flex gap-1">
                  <NumberField className="field-sm w-24" value={g.ew} onCommit={(v) => setGroup(i, { ew: v })} min={0} ariaLabel="Equivalent weight" />
                  <button className="btn px-1 py-0 text-xs" onClick={() => setConv({ i, kind: reg.get(g.group)?.kohTitration ?? (g.group === 'isocyanate' ? '%NCO' : 'mmol/g') })}>
                    convert…
                  </button>
                </div>
              </td>
              <td className="py-0.5 pr-1">
                <select className="field-sm" value={g.ewBasis ?? 'as_supplied'} onChange={(e) => setGroup(i, { ewBasis: e.target.value as 'as_supplied' | 'active' })}>
                  <option value="as_supplied">as supplied</option>
                  <option value="active">active substance</option>
                </select>
              </td>
              <td className="py-0.5 pr-1">
                <TextField className="field-sm w-full" value={g.ewSource} onCommit={(v) => setGroup(i, { ewSource: v || undefined })} placeholder="CoA / titration…" />
              </td>
              <td>
                <button className="btn-ghost text-red-600" onClick={() => set({ groups: c.groups.filter((_, k) => k !== i) })} aria-label="Remove group">
                  <Trash2 size={14} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button className="btn mt-1" onClick={() => set({ groups: [...c.groups, { group: 'hydroxyl', count: undefined, countKind: 'nominal' }] })}>
        <Plus size={14} /> Add group
      </button>
      {conv && (
        <div className="mt-2 flex flex-wrap items-end gap-2 rounded-md bg-slate-50 p-2 text-sm">
          <div>
            <label className="label">Convert from</label>
            <select className="field-sm" value={conv.kind} onChange={(e) => setConv({ ...conv, kind: e.target.value })}>
              <option>OH value</option>
              <option>acid value</option>
              <option>amine value</option>
              <option>%NCO</option>
              <option>mmol/g</option>
            </select>
          </div>
          <div>
            <label className="label">{conv.kind === '%NCO' ? '% NCO (w/w)' : conv.kind === 'mmol/g' ? 'mmol/g' : 'mg KOH/g'}</label>
            <NumberField className="field-sm w-28" value={conv.value} onCommit={(v) => setConv({ ...conv, value: v })} autoFocus />
          </div>
          <button
            className="btn-primary"
            disabled={!conv.value}
            onClick={() => {
              const v = conv.value!;
              const ew = conv.kind === '%NCO' ? industrial.ewFromNcoPercent(v) : conv.kind === 'mmol/g' ? industrial.ewFromMmolPerGram(v) : industrial.ewFromKohValue(v);
              setGroup(conv.i, { ew: +ew.toFixed(3), ewBasis: 'as_supplied', ewSource: `${conv.kind} ${v}${conv.kind === '%NCO' ? ' %' : conv.kind === 'mmol/g' ? '' : ' mg KOH/g'}` });
              setConv(null);
            }}
          >
            Apply
          </button>
          <button className="btn" onClick={() => setConv(null)}>
            Cancel
          </button>
          <Hint>EW = 56100 / (mg KOH/g); EW = 4202 / %NCO; EW = 1000 / (mmol/g). Amine value gives EW per basic N (not AHEW).</Hint>
        </div>
      )}
      <div className="mt-3 grid gap-3 md:grid-cols-4">
        <div>
          <label className="label">AHEW (g/eq N–H, as supplied)</label>
          <NumberField value={c.ahew} onCommit={(v) => set({ ahew: v })} min={0} />
          <Hint>Used where amine N–H is the reacting site (epoxy–amine, aza-Michael).</Hint>
        </div>
        <div className="md:col-span-3">
          <label className="label">Reaction-specific functionality (sites per molecule, from nominal counts)</label>
          {funcPreview.length ? (
            <div className="flex flex-wrap gap-1 text-xs">
              {funcPreview.map((p) => (
                <span key={p.model} className="rounded bg-slate-100 px-1.5 py-0.5">
                  {p.model}: <b>{p.text}</b>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">No step-growth reaction uses these groups.</p>
          )}
          {M && c.groups.some((g) => g.ew && g.count) && (
            <p className="mt-1 text-xs text-slate-500">
              Consistency check: {c.groups
                .filter((g) => g.ew && g.count)
                .map((g) => `${reg.get(g.group)?.symbol}: f from EW = ${formatSig((M / g.ew!) * ((c.purity ?? 100) / 100) * ((c.solidsContent ?? 100) / 100), 4)} vs nominal ${g.count}`)
                .join('; ')}
            </p>
          )}
        </div>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold text-slate-700">More: latent catalyst, VOC, supplier, cost, sources</summary>
        <div className="mt-2 grid gap-3 md:grid-cols-4">
          <div>
            <label className="label">Latent catalyst releases</label>
            <TextField value={c.latent?.releasedSpecies} onCommit={(v) => set({ latent: v ? { releasedSpecies: v, perMolecule: c.latent?.perMolecule ?? 1 } : undefined })} placeholder="e.g. TBD (base)" />
          </div>
          <div>
            <label className="label">Released per molecule</label>
            <NumberField value={c.latent?.perMolecule} onCommit={(v) => c.latent && set({ latent: { ...c.latent, perMolecule: v ?? 1 } })} />
          </div>
          <div className="flex items-end gap-3 pb-1 text-sm">
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={c.volatile ?? c.category === 'solvent'} onChange={(e) => set({ volatile: e.target.checked })} /> Volatile
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={!!c.vocExempt} onChange={(e) => set({ vocExempt: e.target.checked })} /> VOC-exempt
            </label>
          </div>
          <div>
            <label className="label">Cost per kg</label>
            <NumberField value={c.costPerKg} onCommit={(v) => set({ costPerKg: v })} min={0} />
          </div>
          <div>
            <label className="label">Supplier</label>
            <TextField value={c.supplier} onCommit={(v) => set({ supplier: v || undefined })} />
          </div>
          <div>
            <label className="label">Lot / batch</label>
            <TextField value={c.lot} onCommit={(v) => set({ lot: v || undefined })} />
          </div>
          <div className="md:col-span-2">
            <label className="label">Reference (CoA, datasheet, paper)</label>
            <TextField value={c.reference} onCommit={(v) => set({ reference: v || undefined })} />
          </div>
          <div className="md:col-span-4">
            <label className="label">Source of property values</label>
            <TextField value={c.propertySource} onCommit={(v) => set({ propertySource: v || undefined })} />
          </div>
          <div className="md:col-span-4">
            <label className="label">Notes</label>
            <textarea className="field" rows={2} value={c.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} />
          </div>
        </div>
      </details>
    </Modal>
  );
}
