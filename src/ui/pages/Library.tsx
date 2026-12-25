import { useMemo, useRef, useState } from 'react';
import { Plus, Pencil, Copy, Trash2, Search, Calculator, Star, Upload, Download, ChevronRight, MoreHorizontal } from 'lucide-react';
import { useStore, download } from '../store';
import { toCSV } from '../../io/export';
import { chemicalsFromRows, chemicalsToRows, materialTemplate, parseCSV, type ChemImport } from '../../io/chemicalsCsv';
import { readFirstSheet } from '../../io/xlsxRead';
import type { Bottle, Chemical, ChemicalCategory, ChemicalKind, GroupEntry, SourcedValue, ValueSource } from '../../engine/types';
import { dataState, groupRegistry, industrial, localDate, pastUseBy, reconcileSources, REACTION_MODELS, SOURCE_LABEL, uid, nowIso, formatSig, valueSource, withoutInventory } from '../../engine';
import { gradeState, labStock, reactingGroups } from '../materialView';
import { tryMolarMass } from '../../engine/formula';
import { materialPropertyErrors } from '../../engine/coefficients';
import { newMaterialLot, materialGradeId } from '../../engine/materialLots';
import { materialMatches, groupMaterialGrades } from '../materialSearch';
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

const SHOW = [
  ['all', 'All materials'],
  ['lab', 'In our lab'],
  ['favorites', 'Favourites'],
  ['recent', 'Recently used'],
] as const;

export function LibraryPage() {
  const { db, upsertChemical, importMaterials, deleteChemical, setBottles, setSettings } = useStore();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string>('all');
  const [group, setGroup] = useState('all');
  const [data, setData] = useState<'all' | 'missing' | 'measured'>('all');
  const [show, setShow] = useState<(typeof SHOW)[number][0]>('all');
  const [editing, setEditing] = useState<Chemical | null>(null);
  const [selectedId, setSelectedId] = useState<string>();
  const [addingLot, setAddingLot] = useState(false);
  const [bottleOf, setBottleOf] = useState<{ record: Chemical; bottle?: Bottle }>();
  const [incoming, setIncoming] = useState<ChemImport & { file: string }>();
  const [msg, setMsg] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const reg = useMemo(() => groupRegistry(db.customGroups), [db.customGroups]);
  const favs = db.settings.favorites ?? [];
  const toggleFav = (id: string) => setSettings({ favorites: favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id] });
  const recent = useMemo(() => {
    const ids: string[] = [];
    for (const f of [...db.formulations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
      for (const l of f.lines) if (l.libraryId && !ids.includes(l.libraryId)) ids.push(l.libraryId);
    return ids;
  }, [db.formulations]);
  const allGrades = useMemo(() => new Map(groupMaterialGrades(db.library).map((g) => [g.id, g.records])), [db.library]);
  const recordsOf = (c: Chemical) => allGrades.get(materialGradeId(c)) ?? [c];
  const s = q.trim().toLowerCase();
  let list = db.library.filter(
    (c) =>
      (cat === 'all' || c.category === cat) &&
      (show !== 'favorites' || favs.includes(c.id)) &&
      (show !== 'recent' || recent.includes(c.id)) &&
      (show !== 'lab' || !!labStock([c])) &&
      (data === 'all' || (data === 'missing' ? dataState(c).tone === 'warn' : dataState(c).label === 'Lot measured')) &&
      materialMatches(c, s, reg, catLabel(c.category), group === 'all' ? [] : [group]),
  );
  if (show === 'recent') list = [...list].sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id));
  else list = [...list].sort((a, b) => (a.abbreviation || a.name).localeCompare(b.abbreviation || b.name));
  const grades = groupMaterialGrades(list);
  const selected = list.find((c) => c.id === selectedId) ?? list[0];
  const selectedGrade = selected && materialGradeId(selected);
  const records = selected ? recordsOf(selected) : [];
  const presentGroups = useMemo(() => [...new Set(db.library.flatMap((c) => c.groups.map((g) => g.group)))].sort((a, b) => (reg.get(a)?.name ?? a).localeCompare(reg.get(b)?.name ?? b)), [db.library, reg]);
  const filtered = !!q || cat !== 'all' || group !== 'all' || data !== 'all' || show !== 'all';
  const resetFilters = () => { setQ(''); setCat('all'); setGroup('all'); setData('all'); setShow('all'); };
  const select = (id: string) => {
    setSelectedId(id);
    // Stacked layout: the details are above the list, so bring them back into view.
    if (window.matchMedia('(max-width: 1023px)').matches) requestAnimationFrame(() => detailRef.current?.scrollIntoView({ block: 'start' }));
  };

  const readFile = async (file: File) => {
    setMsg(undefined);
    try {
      const rows = /\.xls[xm]$/i.test(file.name) ? readFirstSheet(new Uint8Array(await file.arrayBuffer())) : parseCSV(await file.text());
      const r = chemicalsFromRows(rows, new Set(reg.keys()));
      const existing = new Set(db.library.map((c) => c.id));
      r.chemicals = r.chemicals.filter((c) => {
        if (existing.has(c.id)) { r.skipped.push(c.name + ': this record is already here and stays unchanged.'); return false; }
        existing.add(c.id);
        return true;
      });
      setIncoming({ ...r, file: file.name });
    } catch (e) {
      setMsg('Nothing was imported. ' + (e instanceof Error ? e.message : String(e)));
    }
  };
  const doImport = () => {
    if (!incoming) return;
    const n = incoming.chemicals.length;
    try {
      importMaterials(incoming.chemicals);
      setMsg(`${n} material${n === 1 ? ' was' : 's were'} added from ${incoming.file}.`);
      setShow('all');
    } catch (e) {
      setMsg('Nothing was imported. ' + String(e) + ' Use a smaller import or a desktop file workspace if local storage is full.');
    }
    setIncoming(undefined);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-20 pt-6 sm:px-7">
      <PageHeader
        title="Materials"
        actions={
          <>
            <Popover button={<>Import and export</>} className="btn" align="right" panelClass="w-72">
              {(close) => (
                <>
                  <MenuItem onClick={() => (close(), fileRef.current?.click())}>
                    <Upload size={14} /> Import from Excel or CSV…
                  </MenuItem>
                  <MenuItem onClick={() => (close(), download('material-list-template.xlsx', materialTemplate(presentGroups), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))}>
                    <Download size={14} /> Get an empty Excel list to fill in
                  </MenuItem>
                  <MenuItem onClick={() => (close(), download('polylab-chemicals.csv', toCSV(chemicalsToRows(list)), 'text/csv;charset=utf-8'))}>
                    <Download size={14} /> Export {list.length === db.library.length ? 'all' : 'shown'} as CSV
                  </MenuItem>
                  <p className="px-3 pb-1.5 pt-1 text-xs text-slate-600">An exported CSV keeps every property, lot and bottle, and can be imported on another computer. Edit materials here, not in that file.</p>
                </>
              )}
            </Popover>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xlsm,.csv,.tsv,.txt,text/csv"
              aria-label="Material list file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void readFile(f);
                e.target.value = '';
              }}
            />
            <button className="btn-primary" onClick={() => setEditing(blankChemical())}>
              <Plus size={16} /> New material
            </button>
          </>
        }
      />
      {msg && <div role="status" className="mb-3 rounded-md bg-teal-50 px-3 py-2 text-sm">{msg}</div>}
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-0 flex-[1_1_300px]">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input className="field pl-9" placeholder="Name, CAS number, group, supplier or lot" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search library" autoFocus />
        </div>
        <select className="field w-auto" aria-label="Type of material" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="all">All types</option>
          {CATEGORIES.filter((c) => db.library.some((x) => x.category === c.id)).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <select className="field w-auto max-w-[220px]" aria-label="Functional group" value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="all">All groups</option>
          {presentGroups.map((id) => <option key={id} value={id}>{reg.get(id)?.name ?? id}</option>)}
        </select>
        <select className="field w-auto" aria-label="Data" value={data} onChange={(e) => setData(e.target.value as typeof data)}>
          <option value="all">Any data</option>
          <option value="missing">Something missing</option>
          <option value="measured">Lot measured</option>
        </select>
        <select className="field w-auto" aria-label="Show" value={show} onChange={(e) => setShow(e.target.value as typeof show)}>
          {SHOW.map(([id, label]) => <option key={id} value={id}>{label}{id === 'favorites' ? ` (${favs.filter((x) => db.library.some((c) => c.id === x)).length})` : ''}</option>)}
        </select>
        {filtered && <button className="btn" onClick={resetFilters}>Clear filters</button>}
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(340px,1fr)]">
        <section className="surface order-2 min-w-0 overflow-hidden lg:order-1" aria-label="Material list">
          {!grades.length ? <div className="p-4"><Empty>No material matches. Change or clear the filters, or add it with New material.</Empty></div> : <div className="max-h-[calc(100vh-230px)] min-h-[320px] overflow-auto">
            <table className="list-table w-full min-w-[620px]">
              <thead><tr><th scope="col">Material</th><th scope="col">Reacts as</th><th scope="col" className="text-right">Equiv. weight</th><th scope="col">Data</th><th scope="col">In our lab</th></tr></thead>
              <tbody>
                {grades.map((g) => {
                  const c = g.records.find((x) => x.id === selected?.id) ?? g.records[0];
                  const all = recordsOf(c);
                  const r = reactingGroups(c, reg);
                  const st = gradeState(all);
                  const on = selectedGrade === g.id;
                  return <tr key={g.id} data-material-grade={g.id} data-on={on || undefined} onClick={() => select(c.id)}>
                    <th scope="row">
                      <button className="block w-full text-left" aria-pressed={on} onClick={(e) => (e.stopPropagation(), select(c.id))}>
                        <span className="block font-semibold text-slate-900">{c.abbreviation || c.name}</span>
                        <span className="block text-[13px] text-slate-600">{c.abbreviation ? c.name : catLabel(c.category)}</span>
                      </button>
                    </th>
                    <td>{r.length ? r.map((x) => x.text).join(', ') : <span className="text-slate-600">{catLabel(c.category)}</span>}</td>
                    <td className="num whitespace-nowrap text-right">{r[0]?.ew !== undefined ? formatSig(r[0].ew, 4) : '—'}</td>
                    <td><span className={'tag tag-' + st.tone}>{st.label}</span></td>
                    <td className="whitespace-nowrap">{labStock(all) ?? <span className="text-slate-600">Not in lab</span>}</td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>}
          <p className="border-t border-slate-200 px-4 py-2 text-[13px] text-slate-600">{grades.length} of {allGrades.size} materials</p>
        </section>
        {selected && <section ref={detailRef} className="surface order-1 min-w-0 scroll-mt-16 p-5 lg:order-2" aria-label="Material details">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="break-words text-xl font-semibold text-slate-900">{selected.abbreviation || selected.name}</h2>
              <p className="break-words text-sm text-slate-600">{[selected.abbreviation ? selected.name : catLabel(selected.category), selected.cas ? 'CAS ' + selected.cas : undefined, selected.supplier].filter(Boolean).join(', ')}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button className={'icon-btn ' + (favs.includes(selected.id) ? '!text-amber-700' : '')} onClick={() => toggleFav(selected.id)} aria-label={favs.includes(selected.id) ? `Remove ${selected.name} from favourites` : `Add ${selected.name} to favourites`} aria-pressed={favs.includes(selected.id)}><Star size={17} fill={favs.includes(selected.id) ? 'currentColor' : 'none'} /></button>
              <button className="btn" aria-label={'Edit material ' + selected.name} onClick={() => setEditing(structuredClone(selected))}><Pencil size={14} /> Edit</button>
              <Popover button={<MoreHorizontal size={17} />} label="More actions for this material" className="icon-btn" align="right" panelClass="w-52">
                {(close) => <>
                  <MenuItem onClick={() => { close(); setEditing({ ...structuredClone(withoutInventory(selected)), id: uid('chem'), name: selected.name + ' (copy)', gradeId: undefined, lot: undefined, madeOn: undefined, builtin: false, revision: 1 }); }}><Copy size={14} /> Duplicate</MenuItem>
                  <MenuItem danger onClick={() => { close(); if (confirm(`Delete "${selected.name}"${selected.lot ? ', lot ' + selected.lot : ''} from the library? Recipes keep their own copy.`)) deleteChemical(selected.id); }}><Trash2 size={14} /> Delete this record</MenuItem>
                </>}
              </Popover>
            </div>
          </div>
          <ValueTable c={selected} reg={reg} />
          {selected.notes && <p className="mt-3 text-[13px] text-slate-600">{selected.notes}</p>}
          <h3 className="mb-2 mt-5 text-[15px] font-semibold text-slate-900">Lots and bottles</h3>
          <div className="space-y-2.5">
            {records.map((c) => {
              const measured = reactingGroups(c, reg).filter((r) => r.given);
              const on = c.id === selected.id;
              return <div key={c.id} data-lot-record={c.id} className={'rounded-[10px] border p-3 ' + (on && records.length > 1 ? 'border-teal-700 bg-teal-50' : 'border-slate-200')}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {records.length > 1 ? <button className="text-left font-semibold text-slate-900 underline-offset-2 hover:underline" aria-pressed={on} onClick={() => setSelectedId(c.id)}>{c.lot ? 'Lot ' + c.lot : 'General values, no lot'}</button> : <b className="text-slate-900">{c.lot ? 'Lot ' + c.lot : 'No lot recorded'}</b>}
                  {c.lot && (measured.length ? <span className="tag tag-ok">Equiv. weight {formatSig(measured[0].ew!, 4)}</span> : c.purity !== undefined ? <span className="tag tag-ok">Purity {c.purity} %</span> : c.density === undefined && <span className="tag tag-warn">No certificate values</span>)}
                </div>
                {!!c.bottles?.length && <ul className="mt-1.5 text-sm">
                  {c.bottles.map((b) => <li key={b.id}><button className="w-full rounded px-1 py-1 text-left text-slate-600 hover:bg-white hover:text-slate-900" aria-label={`Edit ${b.label}`} onClick={() => setBottleOf({ record: c, bottle: b })}><b className="font-medium text-slate-800">{b.label}:</b> {bottleText(b)}{!b.emptiedOn && pastUseBy(b, localDate()) && <span className="tag tag-warn ml-2">Past its use-by date</span>}</button></li>)}
                </ul>}
              </div>;
            })}
          </div>
          <Popover button={<><Plus size={15} /> Add a lot or bottle</>} className="btn mt-3" panelClass="w-64">
            {(close) => <>
              <MenuItem onClick={() => { close(); setAddingLot(true); setEditing(newMaterialLot(selected, uid('chem'), nowIso())); }}>A new lot, with its certificate</MenuItem>
              {records.map((c) => <MenuItem key={c.id} onClick={() => { close(); setBottleOf({ record: c }); }}>A bottle {c.lot ? 'of lot ' + c.lot : 'without a lot number'}</MenuItem>)}
            </>}
          </Popover>
        </section>}
      </div>
      {editing && (
        <ChemicalEditor
          chemical={editing}
          title={addingLot ? 'Add a new lot' : undefined}
          requireLot={addingLot}
          onCancel={() => { setEditing(null); setAddingLot(false); }}
          onSave={(c) => {
            upsertChemical(c);
            // A saved material must be on screen, also when the filters would hide it.
            if (!list.some((x) => x.id === c.id)) resetFilters();
            setSelectedId(c.id);
            setEditing(null);
            setAddingLot(false);
          }}
        />
      )}
      {bottleOf && <BottleDialog {...bottleOf} onClose={() => setBottleOf(undefined)} onSave={(bottles) => { setBottles(bottleOf.record.id, bottles); setSelectedId(bottleOf.record.id); setBottleOf(undefined); }} />}
      {incoming && <Modal title="Add materials from a file" wide onClose={() => setIncoming(undefined)} footer={<><button className="btn" onClick={() => setIncoming(undefined)}>Cancel</button><button className="btn-primary" disabled={!incoming.chemicals.length} onClick={doImport}>Add {incoming.chemicals.length} material{incoming.chemicals.length === 1 ? '' : 's'}</button></>}>
        <p className="text-sm">{incoming.chemicals.length ? `${incoming.chemicals.length} material${incoming.chemicals.length === 1 ? '' : 's'} can be added from ${incoming.file}. Empty cells stay unknown.` : `No material could be read from ${incoming.file}.`}</p>
        {incoming.legacy && incoming.chemicals.length > 0 && <p className="tag-warn mt-2 rounded-md px-3 py-2 text-sm">Check these values against your certificates before you calculate: an equivalent weight is read as "as supplied", and a group count that is not a whole number as a measured average.</p>}
        {incoming.chemicals.length > 0 && <div className="mt-3 max-h-[44vh] overflow-auto rounded-md border border-slate-200"><table className="list-table w-full"><thead><tr><th scope="col">Material</th><th scope="col">Reacts as</th><th scope="col" className="text-right">Equiv. weight</th><th scope="col" className="text-right">Density</th><th scope="col">Lot</th></tr></thead><tbody>
          {incoming.chemicals.map((c) => { const r = reactingGroups(c, reg); return <tr key={c.id}><th scope="row">{c.abbreviation || c.name}</th><td>{r.map((x) => x.text).join(', ') || '—'}</td><td className="num text-right">{r[0]?.ew !== undefined ? formatSig(r[0].ew, 4) : '—'}</td><td className="num text-right">{c.density ?? '—'}</td><td>{c.lot ?? '—'}</td></tr>; })}
        </tbody></table></div>}
        {incoming.skipped.length > 0 && <div className="mt-3 text-sm"><b>Not read or changed</b><ul className="mt-1 max-h-32 list-disc overflow-auto pl-5">{incoming.skipped.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      </Modal>}
    </div>
  );
}

const dayText = (d?: string) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : undefined);
export function bottleText(b: Bottle): string {
  if (b.emptiedOn) return `finished ${dayText(b.emptiedOn)}`;
  const parts = [b.openedOn ? `opened ${dayText(b.openedOn)}` : b.receivedOn ? `received ${dayText(b.receivedOn)}, not opened` : 'opening date unknown', b.useBy ? `use by ${dayText(b.useBy)}` : undefined, b.place];
  return parts.filter(Boolean).join(', ');
}

/** Property, value and where the value is from. */
function ValueTable({ c, reg }: { c: Chemical; reg: ReturnType<typeof groupRegistry> }) {
  const src = (v: SourcedValue) => valueSource(c, v);
  const tone = (k: ReturnType<typeof valueSource>['kind']) => (k === 'missing' || k === 'unstated' ? 'warn' : k === 'published' || k === 'measured' ? 'ok' : 'info');
  const rows: { name: string; value: string; source: ReturnType<typeof valueSource>; }[] = [
    { name: c.mn !== undefined ? 'Molar mass, Mn' : 'Molar mass', value: c.mn !== undefined ? `${formatSig(c.mn, 5)} g/mol` : c.mw !== undefined ? `${formatSig(c.mw, 6)} g/mol` : 'Unknown', source: src('molarMass') },
    ...reactingGroups(c, reg).map((r) => {
      const g = c.groups.find((x) => x.ew !== undefined && (reg.get(x.group)?.name ?? x.group).startsWith(r.label));
      return {
        name: `${r.label} equiv. weight`,
        value: r.ew === undefined ? 'Unknown' : `${formatSig(r.ew, 4)} g/eq`,
        source: r.ew === undefined ? { kind: 'missing' as const } : r.label === 'N–H' && c.ahew !== undefined ? src('ahew') : r.given ? { kind: 'measured' as const, ref: g?.ewSource } : { kind: 'calculated' as const, ref: 'Molar mass divided by the number of groups' },
      };
    }),
    { name: 'Density', value: c.density === undefined ? 'Unknown' : `${c.density} g/mL`, source: src('density') },
    { name: 'Purity', value: c.purity === undefined ? 'Unknown' : `${c.purity} %`, source: src('purity') },
    ...(c.solidsContent !== undefined || (c.kind === 'mixture' && c.category === 'polymer') ? [{ name: 'Solids content', value: c.solidsContent === undefined ? 'Unknown' : `${c.solidsContent} %`, source: src('solidsContent') }] : []),
  ];
  return (
    <table className="value-table mt-4 w-full">
      <thead><tr><th scope="col">Property</th><th scope="col">Value</th><th scope="col">Where it is from</th></tr></thead>
      <tbody>
        {rows.map((r) => {
          const s = r.source as ValueSource;
          return <tr key={r.name}>
            <th scope="row">{r.name}</th>
            <td className="num whitespace-nowrap font-semibold text-slate-900">{r.value}</td>
            <td><span className={'tag tag-' + tone(r.source.kind)}>{SOURCE_LABEL[r.source.kind]}</span>{s.ref && <span className="mt-1 block text-xs leading-snug text-slate-600">{s.url ? <a className="underline" href={s.url} target="_blank" rel="noreferrer">{s.ref}</a> : s.ref}</span>}</td>
          </tr>;
        })}
      </tbody>
    </table>
  );
}

function BottleDialog({ record, bottle, onSave, onClose }: { record: Chemical; bottle?: Bottle; onSave: (b: Bottle[]) => void; onClose: () => void }) {
  const all = record.bottles ?? [];
  const [b, setB] = useState<Bottle>(bottle ?? { id: uid('bottle'), label: `Bottle ${all.length + 1}` });
  const set = (p: Partial<Bottle>) => setB((x) => ({ ...x, ...p }));
  const taken = all.some((x) => x.id !== b.id && x.label.trim().toLowerCase() === b.label.trim().toLowerCase());
  const day = (key: 'receivedOn' | 'openedOn' | 'useBy' | 'emptiedOn', label: string) => (
    <label className="block"><span className="label">{label}</span><input type="date" className="field" value={b[key] ?? ''} onChange={(e) => set({ [key]: e.target.value || undefined })} /></label>
  );
  const save = () => {
    const next = { ...b, label: b.label.trim() };
    onSave(bottle ? all.map((x) => (x.id === b.id ? next : x)) : [...all, next]);
  };
  return (
    <Modal
      title={`${bottle ? bottle.label : 'New bottle'}, ${record.abbreviation || record.name}${record.lot ? ', lot ' + record.lot : ''}`}
      onClose={onClose}
      footer={<>
        {bottle && <button className="btn mr-auto text-red-700" onClick={() => confirm(`Remove ${bottle.label}? Lab records that name it stay as they are. To keep it on record, enter the date it was finished instead.`) && onSave(all.filter((x) => x.id !== bottle.id))}>Remove</button>}
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={!b.label.trim() || taken} onClick={save}>Save bottle</button>
      </>}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="label">Name on the bottle</span><input className="field" value={b.label} onChange={(e) => set({ label: e.target.value })} /></label>
        <label className="block"><span className="label">Place</span><input className="field" value={b.place ?? ''} placeholder="e.g. fridge 2" onChange={(e) => set({ place: e.target.value || undefined })} /></label>
        {day('receivedOn', 'Received')}
        {day('openedOn', 'Opened')}
        {day('useBy', 'Use by, or retest date')}
        {day('emptiedOn', 'Finished or discarded')}
      </div>
      {taken && <p role="alert" className="mt-2 text-sm text-red-700">This lot already has a bottle with that name.</p>}
      <p className="mt-3 text-[13px] text-slate-600">Only the name is needed. A finished bottle stays on record but is no longer offered when you weigh.</p>
    </Modal>
  );
}

const SOURCE_KINDS: ValueSource['kind'][] = ['entered', 'measured', 'datasheet', 'published', 'typical', 'calculated'];
/** One line per value that is set: what kind of source it has and, if known, which one. */
function SourceFields({ c, onChange }: { c: Chemical; onChange: (s: Chemical['sources']) => void }) {
  const rows = ([['molarMass', 'Molar mass'], ['density', 'Density'], ['purity', 'Purity'], ['ahew', 'AHEW'], ['solidsContent', 'Solids content']] as [SourcedValue, string][]).filter(([v]) => valueSource(c, v).kind !== 'missing');
  if (!rows.length) return null;
  return (
    <fieldset className="mt-5">
      <legend className="mb-1.5 text-sm font-semibold text-slate-900">Where the values are from</legend>
      <div className="space-y-1.5">
        {rows.map(([v, label]) => {
          const s = valueSource(c, v);
          const kind = s.kind === 'unstated' || s.kind === 'missing' ? '' : s.kind;
          return <div key={v} className="grid items-center gap-x-3 gap-y-1 sm:grid-cols-[110px_170px_1fr]">
            <span className="text-sm text-slate-700">{label}</span>
            <select className="field" aria-label={`Source of ${label.toLowerCase()}`} value={kind} onChange={(e) => onChange({ ...c.sources, [v]: { kind: e.target.value as ValueSource['kind'] } })}>
              {!kind && <option value="">Not stated</option>}
              {SOURCE_KINDS.filter((k) => k !== 'calculated' || kind === k).map((k) => <option key={k} value={k}>{SOURCE_LABEL[k]}</option>)}
            </select>
            {kind && <TextField value={'ref' in s ? s.ref : undefined} onCommit={(ref) => onChange({ ...c.sources, [v]: { kind, ref: ref || undefined } })} placeholder="Certificate, product number, handbook…" ariaLabel={`Reference for ${label.toLowerCase()}`} />}
          </div>;
        })}
      </div>
    </fieldset>
  );
}

const KINDS: { id: ChemicalKind; label: string }[] = [
  { id: 'small_molecule', label: 'Defined small molecule' },
  { id: 'oligomer', label: 'Oligomer' },
  { id: 'polymer', label: 'Polymer' },
  { id: 'mixture', label: 'Commercial mixture / dispersion' },
];

export function ChemicalEditor({ chemical, onSave, onCancel, title, requireLot = false, focusPurity = false }: { chemical: Chemical; onSave: (c: Chemical) => void; onCancel: () => void; title?: string; requireLot?: boolean; focusPurity?: boolean }) {
  const { db } = useStore();
  const [c, setC] = useState<Chemical>(chemical);
  const reg = useMemo(() => groupRegistry(db.customGroups), [db.customGroups]);
  const [unread, setUnread] = useState(false);
  const set = (p: Partial<Chemical>) => (setUnread(false), setC((x) => ({ ...x, ...p })));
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
  const physicalErrors=materialPropertyErrors(c);
  // Text in the purity field that is not a purity. It is never replaced by the last value or by "unknown" on saving.
  const [badPurity, setBadPurity] = useState<string>();
  // A number typed here is "entered by you" at once, instead of keeping the citation of the old one.
  const withSources = reconcileSources(chemical, c);
  const save = () => {
    const bad = document.querySelector<HTMLInputElement>('[role="dialog"] input[aria-invalid="true"]');
    if (bad) {
      setUnread(true);
      bad.focus();
      return;
    }
    onSave({ ...withSources, name: c.name.trim(), lot: c.lot?.trim() || undefined, updatedAt: nowIso() });
  };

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
          <button className="btn-primary" disabled={!valid || physicalErrors.length>0 || badPurity !== undefined} onClick={save}>
            Save material
          </button>
        </>
      }
    >
      <p className="mb-4 text-sm text-slate-500">Only the name is required. Molar mass is needed for moles; functional groups for reaction ratios. Leave unknown values empty — they are flagged, never guessed.</p>
      {physicalErrors.length>0 && <div role="alert" className="mb-2 text-sm text-red-700">{physicalErrors.map((message,i)=><p key={i}>{message}</p>)}</div>}
      {unread && <p role="alert" className="mb-2 text-sm text-red-700">Not saved: the marked value is not a number that can be used. Correct it, or clear it if it is unknown.</p>}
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
          <NumberField value={c.purity} onDraft={(v, text) => { setUnread(false); setBadPurity(v === undefined && text.trim() ? text.trim() : undefined); if (v !== undefined || !text.trim()) set({ purity: v }); }} onCommit={(v) => set({ purity: v })} min={0} ariaLabel="Purity" placeholder="unknown" autoFocus={focusPurity} />
          <Hint>{c.purity === undefined ? "Unknown: calculations using molecular data assume 100% and flag this." : "Purity of non-volatile material. Measured as-supplied EW is not corrected again."}</Hint>
          {c.purity !== undefined && !(c.purity>0 && c.purity<=100) && <p className="text-xs text-red-700">Enter a value greater than 0 and at most 100%.</p>}
          {badPurity !== undefined && <p role="alert" className="text-xs text-red-700" data-bad-purity>“{badPurity.slice(0, 20)}” is not a purity and is not saved. Enter a value greater than 0 and at most 100 %, or clear the field if it is unknown.</p>}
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

      <SourceFields c={withSources} onChange={(sources) => set({ sources })} />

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
            <div>
              <label className="label">Made on</label>
              <input type="date" className="field" aria-label="Date of manufacture" value={c.madeOn ?? ''} onChange={(e) => set({ madeOn: e.target.value || undefined })} />
            </div>
            <div className="md:col-span-1">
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
