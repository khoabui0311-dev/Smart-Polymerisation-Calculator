import { useMemo, useRef, useState } from 'react';
import { Plus, Pencil, Copy, Trash2, Search, Calculator, Star, Upload, Download, ChevronRight } from 'lucide-react';
import { useStore, download } from '../store';
import { toCSV } from '../../io/export';
import { CHEM_CSV_COLUMNS, chemicalsFromRows, chemicalsToRows, parseCSV } from '../../io/chemicalsCsv';
import type { Chemical, ChemicalCategory, ChemicalKind, GroupEntry } from '../../engine/types';
import { groupRegistry, industrial, REACTION_MODELS, uid, nowIso, formatSig } from '../../engine';
import { tryMolarMass } from '../../engine/formula';
import { newMaterialLot, materialGradeId } from '../../engine/materialLots';
import { Modal, NumberField, TextField, Hint, PageHeader, Empty, Popover, MenuItem } from '../components/ui';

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
  const { db, upsertChemical, deleteChemical, setSettings } = useStore();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string>('all');
  const [view, setView] = useState<'all' | 'favorites' | 'recent'>('all');
  const [editing, setEditing] = useState<Chemical | null>(null);
  const [gradeFilter,setGradeFilter] = useState<string>();
  const [addingLot,setAddingLot] = useState(false);
  const [msg, setMsg] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);
  const reg = useMemo(() => groupRegistry(db.customGroups), [db.customGroups]);
  const favs = db.settings.favorites ?? [];
  const toggleFav = (id: string) => setSettings({ favorites: favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id] });
  const recent = useMemo(() => {
    const ids: string[] = [];
    for (const f of [...db.formulations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
      for (const l of f.lines) if (l.libraryId && !ids.includes(l.libraryId)) ids.push(l.libraryId);
    return ids;
  }, [db.formulations]);
  const s = q.trim().toLowerCase();
  let list = db.library.filter(
    (c) =>
      (!gradeFilter || materialGradeId(c) === gradeFilter) &&
      (cat === 'all' || c.category === cat) &&
      (view !== 'favorites' || favs.includes(c.id)) &&
      (view !== 'recent' || recent.includes(c.id)) &&
      (!s || [c.name, c.abbreviation, c.cas, c.formula, catLabel(c.category), c.supplier, c.lot].some((x) => x?.toLowerCase().includes(s))),
  );
  if (view === 'recent') list = [...list].sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id));

  const importCsv = async (file: File) => {
    const r = chemicalsFromRows(parseCSV(await file.text()), new Set(reg.keys()));
    r.chemicals.forEach(upsertChemical);
    setMsg(`Imported ${r.chemicals.length} material${r.chemicals.length === 1 ? '' : 's'}.${r.skipped.length ? ' Notes: ' + r.skipped.slice(0, 5).join(' ') + (r.skipped.length > 5 ? ` (+${r.skipped.length - 5} more)` : '') : ''}`);
  };

  return (
    <div className="mx-auto max-w-[1180px] px-4 pb-20 pt-8 sm:px-8">
      <PageHeader
        title="Materials"
        subtitle="Global library of materials and their properties. Each formulation keeps its own copy, so editing an entry here never changes a saved formulation."
        actions={
          <>
            <Popover button={<>Import / export</>} className="btn" align="right" panelClass="w-64">
              {(close) => (
                <>
                  <MenuItem onClick={() => (close(), fileRef.current?.click())}>
                    <Upload size={14} /> Import materials from CSV…
                  </MenuItem>
                  <MenuItem onClick={() => (close(), download('polylab-chemicals.csv', toCSV(chemicalsToRows(list)), 'text/csv;charset=utf-8'))}>
                    <Download size={14} /> Export {list.length === db.library.length ? 'all' : 'shown'} as CSV
                  </MenuItem>
                  <div className="px-3 pb-1.5 pt-1 text-xs text-slate-500">Columns: {CHEM_CSV_COLUMNS.join(', ')}. Groups as “amine_primary:2;hydroxyl:1”.</div>
                </>
              )}
            </Popover>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,.txt,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) importCsv(f);
                e.target.value = '';
              }}
            />
            <button className="btn-primary" onClick={() => setEditing(blankChemical())}>
              <Plus size={16} /> New material
            </button>
          </>
        }
      />
      {msg && <div className="mb-3 rounded-md bg-slate-50 px-3 py-2 text-sm">{msg}</div>}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={15} className="absolute left-2.5 top-2.5 text-slate-500" />
          <input className="field w-72 pl-8" placeholder="Search name, abbreviation, CAS, type…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search library" autoFocus />
        </div>
        <div className="flex rounded-md bg-slate-100 p-0.5 text-sm" role="tablist">
          {(
            [
              ['all', `All (${db.library.length})`],
              ['favorites', `Favourites (${favs.filter((id) => db.library.some((c) => c.id === id)).length})`],
              ['recent', 'Recently used'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={view === id} className={`rounded px-2.5 py-1 ${view === id ? 'bg-white font-medium shadow-sm' : 'text-slate-600'}`} onClick={() => setView(id)}>
              {label}
            </button>
          ))}
        </div>
        <select className="field w-44" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Type filter">
          <option value="all">All types</option>
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      {gradeFilter && <div className="mb-3 flex items-center gap-2 text-sm"><span>Showing records of one commercial grade</span><button className="btn" onClick={()=>setGradeFilter(undefined)}>Show all materials</button></div>}
      {list.length === 0 ? (
        <Empty>{view === 'favorites' ? 'No favourites yet — click the star next to a material.' : view === 'recent' ? 'Materials used in your formulations appear here.' : 'No materials match.'}</Empty>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200">
              <tr>
                <th className="th w-8"><span className="sr-only">Favourite</span></th>
                <th className="th">Name</th>
                <th className="th">Type</th>
                <th className="th text-right">M (g/mol)</th>
                <th className="th text-right">ρ (g/mL)</th>
                <th className="th">Functional groups</th>
                <th className="th"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((c) => (
                <tr key={c.id} className="group hover:bg-slate-50">
                  <td className="td">
                    <button className={favs.includes(c.id) ? 'text-amber-500' : 'text-slate-300 hover:text-slate-500'} onClick={() => toggleFav(c.id)} aria-label={favs.includes(c.id) ? `Remove ${c.name} from favourites` : `Add ${c.name} to favourites`} aria-pressed={favs.includes(c.id)}>
                      <Star size={15} fill={favs.includes(c.id) ? 'currentColor' : 'none'} />
                    </button>
                  </td>
                  <td className="td">
                    <button className="text-left" onClick={() => setEditing(structuredClone(c))}>
                      <span className="font-medium text-slate-900">{c.abbreviation || c.name}</span>
                      {c.abbreviation && <span className="ml-2 text-slate-500">{c.name}</span>}
                      {c.cas && <span className="ml-2 text-xs text-slate-500">{c.cas}</span>}
                      {(c.supplier || c.lot) && <span className="block text-xs text-slate-600">{[c.supplier,c.lot ? `Lot ${c.lot}` : "Lot not specified"].filter(Boolean).join(" · ")} · Purity {c.purity === undefined ? "unknown" : c.purity+"%"}</span>}
                    </button>
                  </td>
                  <td className="td text-slate-600">{catLabel(c.category)}{db.library.filter(x=>materialGradeId(x)===materialGradeId(c)).length>1 && <button className="block text-xs text-teal-800 hover:underline" onClick={()=>{setGradeFilter(materialGradeId(c));setQ("");setCat("all");setView("all")}}>View {db.library.filter(x=>materialGradeId(x)===materialGradeId(c)).length} grade records</button>}</td>
                  <td className="td num text-right">{c.mn ? `Mn ${formatSig(c.mn, 5)}` : c.mw ? formatSig(c.mw, 6) : <span className="text-amber-700">unknown</span>}</td>
                  <td className="td num text-right">{c.density ?? <span className="text-slate-500">—</span>}</td>
                  <td className="td text-slate-600">{groupSummary(c, reg) || <span className="text-slate-500">—</span>}</td>
                  <td className="td whitespace-nowrap text-right opacity-60 group-hover:opacity-100">
                    <button className="btn-ghost" title="Edit" aria-label={`Edit ${c.name}`} onClick={() => setEditing(structuredClone(c))}>
                      <Pencil size={15} />
                    </button>
                    <button className="btn-ghost" title="Duplicate material" aria-label={`Duplicate ${c.name}`} onClick={() => setEditing({ ...structuredClone(c), id: uid('chem'), name: `${c.name} (copy)`, gradeId: undefined, lot: undefined, builtin: false, revision: 1 })}>
                      <Copy size={15} />
                    </button>
                    <button className="btn-ghost text-teal-800" title="Add a new lot" aria-label={`Add new lot of ${c.name}`} onClick={()=>{setAddingLot(true);setEditing(newMaterialLot(c,uid("chem"),nowIso()))}}>+ Lot</button>
                    <button className="btn-ghost text-red-600" title="Delete" aria-label={`Delete ${c.name}`} onClick={() => confirm(`Delete "${c.name}" from the library? Formulations keep their own copy.`) && deleteChemical(c.id)}>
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
          title={addingLot ? "Add new lot" : undefined}
          requireLot={addingLot}
          onCancel={() => {setEditing(null);setAddingLot(false)}}
          onSave={(c) => {
            upsertChemical(c);
            setEditing(null);setAddingLot(false);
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

export function ChemicalEditor({ chemical, onSave, onCancel, title, requireLot = false }: { chemical: Chemical; onSave: (c: Chemical) => void; onCancel: () => void; title?: string; requireLot?: boolean }) {
  const { db } = useStore();
  const [c, setC] = useState<Chemical>(chemical);
  const reg = useMemo(() => groupRegistry(db.customGroups), [db.customGroups]);
  const set = (p: Partial<Chemical>) => setC((x) => ({ ...x, ...p }));
  const setGroup = (i: number, p: Partial<GroupEntry>) => set({ groups: c.groups.map((g, k) => (k === i ? { ...g, ...p } : g)) });
  const formulaM = tryMolarMass(c.formula);
  const M = c.mn ?? c.mw;
  const [conv, setConv] = useState<{ i: number; kind: string; value?: number } | null>(null);
  const [industrialKind, setIndustrialKind] = useState('EEW');
  const [industrialValue, setIndustrialValue] = useState('');
  const [industrialBasis, setIndustrialBasis] = useState<'as_supplied' | 'active'>('as_supplied');
  const [industrialSource, setIndustrialSource] = useState('');
  const industrialN = Number(industrialValue.trim().replace(',', '.'));
  const industrialOK = industrialValue.trim() !== '' && Number.isFinite(industrialN) && industrialN > 0 && (industrialKind !== 'NCO' || industrialN <= 100);
  const industrialEW = !industrialOK ? undefined : industrialKind === 'OH' || industrialKind === 'acid' ? industrial.ewFromKohValue(industrialN) : industrialKind === 'NCO' ? industrial.ewFromNcoPercent(industrialN) : industrialN;
  const industrialGroup = industrialKind === 'EEW' ? 'epoxide' : industrialKind === 'OH' ? 'hydroxyl' : industrialKind === 'acid' ? 'carboxylic_acid' : 'isocyanate';
  const industrialExisting = industrialKind === 'AHEW' ? c.ahew !== undefined : c.groups.some(g => g.group === industrialGroup && g.ew !== undefined);
  const applyIndustrial = () => {
    if (industrialEW === undefined) return;
    if (industrialExisting && !confirm('Replace the existing equivalent weight for this property?')) return;
    const source = [industrialKind + ' ' + industrialValue + (industrialKind === 'OH' || industrialKind === 'acid' ? ' mg KOH/g' : industrialKind === 'NCO' ? ' % w/w' : ' g/eq'), industrialSource.trim()].filter(Boolean).join(' · ');
    if (industrialKind === 'AHEW') {
      setC(old => ({ ...old, ahew: industrialEW, propertySource: [old.propertySource, source + ' (as supplied)'].filter(Boolean).join('; ') }));
    } else {
      setC(old => {
        const previous = old.groups.find(g => g.group === industrialGroup);
        const entry: GroupEntry = { ...previous, group: industrialGroup, ew: industrialEW, ewBasis: industrialBasis, ewSource: source };
        return { ...old, groups: previous ? old.groups.map(g => g.group === industrialGroup ? entry : g) : [...old.groups, entry] };
      });
      setShowGroups(true); setGroupDetail(true);
    }
    setIndustrialValue('');
  };

  const duplicateLot = !!c.lot?.trim() && db.library.some(x => x.id !== c.id && materialGradeId(x) === materialGradeId(c) && x.lot?.trim().toLowerCase() === c.lot?.trim().toLowerCase());
  const valid = !duplicateLot && c.name.trim().length > 0 && (!requireLot || !!c.lot?.trim()) && (c.purity === undefined || (c.purity > 0 && c.purity <= 100)) && (c.solidsContent === undefined || (c.solidsContent > 0 && c.solidsContent <= 100));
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

  const [more, setMore] = useState(false);
  const [groupDetail, setGroupDetail] = useState(c.groups.some((g) => g.ewSource || g.countKind === 'measured' || g.ewBasis === 'active'));
  const noGroupsExpected = ['solvent', 'filler'].includes(c.category);
  const [showGroups, setShowGroups] = useState(!noGroupsExpected || c.groups.length > 0);
  const moreSet = [c.kind !== 'small_molecule' && c.mw, c.mwWeightAvg, c.repeatUnitM, c.degreeOfFunctionalization, c.solidsContent, c.ahew, c.latent, c.costPerKg, c.supplier, c.lot, c.reference, c.propertySource, c.notes].filter(
    (x) => x !== undefined && x !== false && x !== '',
  ).length;
  const polymeric = c.kind !== 'small_molecule';

  return (
    <Modal
      wide
      title={title ?? (chemical.name ? `Edit: ${chemical.name}` : 'New material')}
      onClose={onCancel}
      footer={
        <>
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn-primary" disabled={!valid} onClick={() => onSave({ ...c, name: c.name.trim(), lot: c.lot?.trim() || undefined, updatedAt: nowIso() })}>
            Save material
          </button>
        </>
      }
    >
      <p className="mb-4 text-sm text-slate-500">Only the name is required. Molar mass is needed for moles; functional groups for reaction ratios. Leave unknown values empty — they are flagged, never guessed.</p>
      {duplicateLot && <p className="mb-2 text-sm text-red-700">This commercial grade already has a record for this lot number. Edit the existing lot instead.</p>}
      {requireLot && <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50 p-3"><p className="mb-2 text-sm text-slate-700">New independent lot. Previous batch measurements have not been copied. Enter the new CoA values; existing formulations are unchanged.</p><label className="label" htmlFor="new-lot-number">Lot / batch number *</label><input id="new-lot-number" className="field" value={c.lot ?? ""} onChange={e=>set({lot:e.target.value})}/></div>}
      <div className="grid gap-x-4 gap-y-3 md:grid-cols-4">
        <div className="md:col-span-2">
          <label className="label">Name *</label>
          <input className="field" value={c.name} onChange={(e) => set({ name: e.target.value })} aria-label="Name" autoFocus={!c.name} />
        </div>
        <div>
          <label className="label">Abbreviation</label>
          <TextField value={c.abbreviation} onCommit={(v) => set({ abbreviation: v || undefined })} ariaLabel="Abbreviation" />
        </div>
        <div>
          <label className="label">CAS number</label>
          <TextField value={c.cas} onCommit={(v) => set({ cas: v || undefined })} ariaLabel="CAS number" />
        </div>
        <div>
          <label className="label">Type</label>
          <select
            className="field"
            aria-label="Type"
            value={c.category}
            onChange={(e) => {
              const category = e.target.value as ChemicalCategory;
              const kind = c.kind === 'small_molecule' && (category === 'polymer' || category === 'oligomer') ? category : c.kind;
              set({ category, kind });
              if (!['solvent', 'filler'].includes(category)) setShowGroups(true);
            }}
          >
            {CATEGORIES.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
        {polymeric ? (
          <div>
            <label className="label">Mn (g/mol)</label>
            <NumberField value={c.mn} onCommit={(v) => set({ mn: v })} min={0} ariaLabel="Mn" />
          </div>
        ) : (
          <div>
            <label className="label">Molar mass (g/mol)</label>
            <div className="flex gap-1">
              <NumberField value={c.mw} onCommit={(v) => set({ mw: v })} min={0} ariaLabel="Molecular weight" />
              {formulaM && c.mw === undefined && (
                <button className="btn px-1.5" title={`Use ${formulaM.toFixed(3)} g/mol from the formula`} onClick={() => set({ mw: +formulaM.toFixed(3) })}>
                  <Calculator size={14} />
                </button>
              )}
            </div>
          </div>
        )}
        <div>
          <label className="label">Formula</label>
          <TextField value={c.formula} onCommit={(v) => set({ formula: v || undefined })} placeholder="e.g. C6H18N4" ariaLabel="Formula" />
          {c.formula && (formulaM ? <span className="text-xs text-slate-500">→ {formulaM.toFixed(3)} g/mol</span> : <span className="text-xs text-red-600">Formula not recognised</span>)}
        </div>
        <div>
          <label className="label">Density (g/mL)</label>
          <NumberField value={c.density} onCommit={(v) => set({ density: v })} min={0} ariaLabel="Density" />
        </div>
        <div>
          <label className="label">Purity (%)</label>
          <NumberField value={c.purity} onCommit={(v) => set({ purity: v })} min={0} ariaLabel="Purity" placeholder="unknown" />
          <Hint>{c.purity === undefined ? "Unknown: calculations using molecular data assume 100% and flag this." : "Purity of non-volatile material. Measured as-supplied EW is not corrected again."}</Hint>
          {c.purity !== undefined && !(c.purity>0 && c.purity<=100) && <p className="text-xs text-red-700">Enter a value greater than 0 and at most 100%.</p>}
        </div>
      </div>

      <details className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3" open={!chemical.name && chemical.kind === 'mixture' ? true : undefined}>
        <summary className="cursor-pointer font-semibold text-slate-900">Industrial / supplier data — no molecular weight required</summary>
        <p className="my-2 text-sm text-slate-600">Enter the measured value from a technical datasheet or certificate of analysis. Leave molecular weight and functionality blank if unknown.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="industrial-property">Measured property</label><select id="industrial-property" className="field" value={industrialKind} onChange={e => {setIndustrialKind(e.target.value); setIndustrialValue('');}}>
            <option value="EEW">Epoxy equivalent weight (EEW)</option><option value="AHEW">Amine hydrogen equivalent weight (AHEW)</option><option value="OH">Hydroxyl number (OH value)</option><option value="acid">Acid number</option><option value="NCO">Isocyanate content (% NCO)</option>
          </select></div>
          <div><label className="label" htmlFor="industrial-value">Value ({industrialKind === 'OH' || industrialKind === 'acid' ? 'mg KOH/g' : industrialKind === 'NCO' ? '% w/w' : 'g/eq'})</label><input id="industrial-value" className="field num" inputMode="decimal" value={industrialValue} onChange={e=>setIndustrialValue(e.target.value)} placeholder="From supplier"/></div>
          <div><label className="label" htmlFor="industrial-basis">Measurement basis</label><select id="industrial-basis" className="field" value={industrialKind === 'AHEW' ? 'as_supplied' : industrialBasis} disabled={industrialKind === 'AHEW'} onChange={e=>setIndustrialBasis(e.target.value as 'as_supplied' | 'active')}><option value="as_supplied">As supplied (includes carrier / impurities)</option><option value="active">Per g active substance</option></select></div>
          <div><label className="label" htmlFor="industrial-source">Source / lot (optional)</label><input id="industrial-source" className="field" value={industrialSource} onChange={e=>setIndustrialSource(e.target.value)} placeholder="CoA, TDS, titration…"/></div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><span className="text-sm text-slate-700">{industrialEW !== undefined ? 'Equivalent weight: ' + formatSig(industrialEW,5) + ' g/eq' : 'Enter a positive measured value.'}</span><button className="btn-primary" disabled={!industrialOK} onClick={applyIndustrial}>{industrialExisting ? 'Replace property' : 'Add property'}</button></div>
        <p className="mt-2 text-xs text-slate-600">Total amine value measures basic nitrogen, not reactive N–H. Do not enter it as AHEW. Primary/secondary amine contents must be known separately for group-specific reactions. Gelation predictions require additional molecular/functionality information.</p>
      </details>

      {showGroups ? (
        <div className="mt-5">
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-800">Functional groups</h3>
            <label className="flex items-center gap-1.5 text-xs text-slate-500">
              <input type="checkbox" checked={groupDetail} onChange={(e) => setGroupDetail(e.target.checked)} /> measurement details
            </label>
          </div>
          <p className="mb-2 text-xs text-slate-500">Which groups the molecule carries. How many react depends on the reaction you choose (e.g. a primary amine has 2 N–H for epoxides, 1 NH₂ for acetoacetates).</p>
          {c.groups.length > 0 && (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-slate-500">
                  <th className="pb-1 text-left font-medium">Group</th>
                  <th className="pb-1 text-left font-medium">Per molecule</th>
                  <th className="pb-1 text-left font-medium">Equivalent weight (g/eq), if measured</th>
                  {groupDetail && (
                    <>
                      <th className="pb-1 text-left font-medium">Count basis</th>
                      <th className="pb-1 text-left font-medium">EW basis</th>
                      <th className="pb-1 text-left font-medium">EW source</th>
                    </>
                  )}
                  <th />
                </tr>
              </thead>
              <tbody>
                {c.groups.map((g, i) => (
                  <tr key={i}>
                    <td className="py-0.5 pr-2">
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
                    <td className="py-0.5 pr-2">
                      <NumberField className="field-sm w-20" value={g.count} onCommit={(v) => setGroup(i, { count: v })} min={0} ariaLabel="Count" />
                    </td>
                    <td className="py-0.5 pr-2">
                      <div className="flex gap-1">
                        <NumberField className="field-sm w-24" value={g.ew} onCommit={(v) => setGroup(i, { ew: v })} min={0} ariaLabel="Equivalent weight" placeholder="—" />
                        <button className="btn-ghost px-1 py-0 text-xs" onClick={() => setConv({ i, kind: reg.get(g.group)?.kohTitration ?? (g.group === 'isocyanate' ? '%NCO' : 'mmol/g') })}>
                          from OH/acid value, %NCO…
                        </button>
                      </div>
                    </td>
                    {groupDetail && (
                      <>
                        <td className="py-0.5 pr-2">
                          <select className="field-sm" value={g.countKind ?? 'nominal'} onChange={(e) => setGroup(i, { countKind: e.target.value as 'nominal' | 'measured' })} aria-label="Count basis">
                            <option value="nominal">nominal</option>
                            <option value="measured">measured avg.</option>
                          </select>
                        </td>
                        <td className="py-0.5 pr-2">
                          <select className="field-sm" value={g.ewBasis ?? 'as_supplied'} onChange={(e) => setGroup(i, { ewBasis: e.target.value as 'as_supplied' | 'active' })} aria-label="EW basis">
                            <option value="as_supplied">as supplied</option>
                            <option value="active">active substance</option>
                          </select>
                        </td>
                        <td className="py-0.5 pr-2">
                          <TextField className="field-sm w-full" value={g.ewSource} onCommit={(v) => setGroup(i, { ewSource: v || undefined })} placeholder="CoA / titration…" ariaLabel="EW source" />
                        </td>
                      </>
                    )}
                    <td>
                      <button className="btn-ghost text-slate-500 hover:text-red-600" onClick={() => set({ groups: c.groups.filter((_, k) => k !== i) })} aria-label="Remove group">
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <button className="btn-ghost mt-1 text-sm text-teal-800" onClick={() => set({ groups: [...c.groups, { group: 'hydroxyl', count: undefined, countKind: 'nominal' }] })}>
            <Plus size={14} /> Add group
          </button>
          {conv && (
            <div className="mt-2 flex flex-wrap items-end gap-2 rounded-md bg-slate-50 p-2 text-sm">
              <div>
                <label className="label">Convert from</label>
                <select className="field-sm" value={conv.kind} onChange={(e) => setConv({ ...conv, kind: e.target.value })}>
                  {c.groups[conv.i]?.group === 'hydroxyl' && <option>OH value</option>}
                  {c.groups[conv.i]?.group === 'carboxylic_acid' && <option>acid value</option>}
                  {['amine_primary','amine_secondary'].includes(c.groups[conv.i]?.group) && <option>amine value</option>}
                  {c.groups[conv.i]?.group === 'isocyanate' && <option>%NCO</option>}
                  <option>mmol/g</option>
                </select>
              </div>
              <div>
                <label className="label">{conv.kind === '%NCO' ? '% NCO (w/w)' : conv.kind === 'mmol/g' ? 'mmol/g' : 'mg KOH/g'}</label>
                <NumberField className="field-sm w-28" value={conv.value} onCommit={(v) => setConv({ ...conv, value: v })} autoFocus />
              </div>
              <button
                className="btn-primary"
                disabled={!(conv.value && Number.isFinite(conv.value) && conv.value > 0 && (conv.kind !== '%NCO' || conv.value <= 100))}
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
              <Hint>EW = 56100 / (mg KOH/g); EW = 4202 / %NCO; EW = 1000 / (mmol/g). Amine value gives EW per basic N (not AHEW). For a primary/secondary group, enter only a titration value specific to that group, never total amine value.</Hint>
            </div>
          )}
          {funcPreview.length > 0 && (
            <p className="mt-2 text-xs text-slate-500">
              Reacting sites per molecule: {funcPreview.map((p) => `${p.model}: ${p.text}`).join(' · ')}
            </p>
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
      ) : (
        <button className="btn-ghost mt-4 text-sm text-teal-800" onClick={() => setShowGroups(true)}>
          <Plus size={14} /> Add functional groups
        </button>
      )}

      <div className="mt-5 border-t border-slate-100 pt-3">
        <button className="flex items-center gap-1.5 text-sm font-semibold text-slate-700" onClick={() => setMore(!more)} aria-expanded={more}>
          <ChevronRight size={15} className={`transition-transform ${more ? 'rotate-90' : ''}`} /> More properties
          <span className="font-normal text-slate-500">— structure, Mw, solids content, AHEW, latent catalyst, supplier, sources{moreSet ? ` (${moreSet} set)` : ''}</span>
        </button>
        {more && (
          <div className="mt-3 grid gap-x-4 gap-y-3 md:grid-cols-4">
            <div>
              <label className="label">Structure</label>
              <select className="field" value={c.kind} onChange={(e) => set({ kind: e.target.value as ChemicalKind })} aria-label="Structure">
                {KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </div>
            {polymeric && (
              <>
                <div>
                  <label className="label">M (g/mol), if defined</label>
                  <NumberField value={c.mw} onCommit={(v) => set({ mw: v })} min={0} />
                  <Hint>Mn is used for moles when given.</Hint>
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
              <label className="label">Solids content as supplied (%)</label>
              <NumberField value={c.solidsContent} onCommit={(v) => set({ solidsContent: v })} min={0} />
              <Hint>For dispersions/solutions sold as such. Purity refers to the non-volatile part.</Hint>
            </div>
            {c.solidsContent !== undefined && c.solidsContent < 100 && (
              <div>
                <label className="label">Volatile carrier</label>
                <TextField value={c.carrierName} onCommit={(v) => set({ carrierName: v || undefined })} placeholder="e.g. water" />
              </div>
            )}
            <div>
              <label className="label">AHEW (g/eq N–H, as supplied)</label>
              <NumberField value={c.ahew} onCommit={(v) => set({ ahew: v })} min={0} />
              <Hint>Used where amine N–H reacts (epoxy–amine, aza-Michael).</Hint>
            </div>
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
        )}
      </div>
    </Modal>
  );
}
