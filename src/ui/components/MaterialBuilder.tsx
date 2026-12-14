import { useMemo, useState } from 'react';
import { Plus, Search, FlaskConical, ChevronRight, Check, X } from 'lucide-react';
import type { Chemical, Formulation, FormulationLine, Role } from '../../engine/types';
import { defaultRoleFor, getReactionModel, groupRegistry, newLine, type CalculationResult } from '../../engine';
import { CATEGORIES, catLabel, groupSummary } from '../pages/Library';
import { useStore } from '../store';
import { Modal } from './ui';

type Bucket = 'A' | 'B' | 'both' | 'reactive' | 'catalyst' | 'initiator' | 'control_agent' | 'other';
type Pick = Bucket | 'all';
type Side = ReturnType<typeof getReactionModel>['sideA'];

function matches(c: Chemical, side: Side): boolean {
  return !!side && (side.sites.some(s => c.groups.some(g => g.group === s.group)) || (!!side.useAhew && c.ahew !== undefined && c.ahew > 0));
}

function bucket(c: Chemical, role: Role, a: Side, b: Side): Bucket {
  if (role === 'catalyst' || role === 'initiator' || role === 'control_agent') return role;
  if (role !== 'reactive') return 'other';
  const ma = matches(c, a), mb = matches(c, b);
  return ma && mb ? 'both' : ma ? 'A' : mb ? 'B' : 'reactive';
}

export function MaterialBuilder({ f, res, apply, onProperties, subsystem, onNotice }: {
  f: Formulation; res: CalculationResult; apply: (g: Formulation) => void;
  onProperties: (id: string) => void; subsystem?: string; onNotice: (s: string) => void;
}) {
  const { db } = useStore();
  const [pick, setPick] = useState<Pick | null>(null);
  const reaction = subsystem ? f.reactions.find(r => r.id === subsystem) : f.reactions.length === 1 ? f.reactions[0] : undefined;
  const model = reaction ? getReactionModel(reaction.config) : undefined;
  const a = model?.sideA, b = model?.sideB;
  const lines = f.lines.filter(l => !subsystem || !['reactive','control_agent'].includes(l.role) || (l.reactionIds ?? [f.reactions[0]?.id]).includes(subsystem));
  const classOf = (l: FormulationLine) => bucket(l.chemical, l.role, a, b);
  const groups: { id: Bucket; name: string; tone: string }[] = [
    ...(a ? [{ id: 'A' as const, name: 'Side A · ' + a.label, tone: 'a' }] : []),
    ...(b ? [{ id: 'B' as const, name: 'Side B · ' + b.label, tone: 'b' }] : []),
    ...(a && b && lines.some(l => classOf(l) === 'both') ? [{ id: 'both' as const, name: 'Both sides', tone: 'a' }] : []),
    { id: 'reactive', name: a || b ? 'Other reactants' : 'Reactants', tone: 'a' },
    { id: 'catalyst', name: 'Catalysts', tone: 'c' },
    { id: 'initiator', name: 'Initiators', tone: 'c' },
    { id: 'control_agent', name: 'Control agents', tone: 'c' },
    { id: 'other', name: 'Additives, polymers & solvents', tone: 'd' },
  ];
  const visible = groups.filter(g => ['A','B','catalyst','other'].includes(g.id) || (g.id === 'reactive' && !a && !b) || (g.id === 'initiator' && ['chain','living'].includes(model?.mechanism ?? '')) || (g.id === 'control_agent' && model?.mechanism === 'living') || lines.some(l => classOf(l) === g.id));
  const add = (chemicals: Chemical[]) => {
    if (!chemicals.length) return;
    const added = chemicals.map(c => {
      const l = newLine(c);
      if (subsystem && (l.role === 'reactive' || l.role === 'control_agent')) l.reactionIds = [subsystem];
      return l;
    });
    apply({ ...f, lines: [...f.lines, ...added] });
    const duplicates = chemicals.filter(c => f.lines.some(x => x.libraryId === c.id));
    if (duplicates.length) onNotice('Added separate lines for existing materials: ' + duplicates.map(c => c.abbreviation || c.name).join(', ') + '.');
    setPick(null);
  };
  return <section className="builder-materials" aria-label="Formulation builder">
    <div className="builder-section-heading">
      <div><h2>Build your formulation</h2><p>Select materials from your library. Quantities are edited in the bill of materials below.</p></div>
      <button className="btn-primary" onClick={() => setPick('all')}><Plus size={16}/> Browse chemicals</button>
    </div>
    {subsystem && <p className="mb-2 text-xs text-slate-600">Showing selected network reactants and batch-wide auxiliaries.</p>}
    <div className="builder-groups">
      {visible.map(g => {
        const members = lines.filter(l => classOf(l) === g.id);
        return <section key={g.id} className={'builder-group builder-group-' + g.tone} aria-label={g.name}>
          <div className="builder-group-title"><h3>{g.name}</h3><button className="builder-add" aria-label={'Browse ' + g.name} onClick={() => setPick(g.id)}><Plus size={17}/></button></div>
          {members.length ? members.map(l => {
            const i = f.lines.findIndex(x => x.id === l.id);
            const mass = res.solve.status === 'solved' ? res.solve.masses?.[i] : undefined;
            return <button className="builder-material-row" key={l.id} onClick={() => onProperties(l.id)} aria-label={'Edit properties of ' + l.chemical.name}>
              <span><strong>{l.chemical.abbreviation || l.chemical.name}</strong><small>{[l.chemical.abbreviation ? l.chemical.name : catLabel(l.chemical.category),l.chemical.supplier,l.chemical.lot ? 'Lot '+l.chemical.lot : '',l.chemical.purity!==undefined ? l.chemical.purity+'% purity' : ''].filter(Boolean).join(' · ')}</small></span>
              <span className="builder-material-quantity">{mass === undefined ? '—' : mass.toFixed(db.settings.massDecimals) + ' g'}<ChevronRight size={14}/></span>
            </button>;
          }) : <p className="builder-empty">No materials yet</p>}
        </section>;
      })}
    </div>
    {pick && <ChemicalBrowser initial={pick} a={a} b={b} onPick={add} onClose={() => setPick(null)}/>}
  </section>;
}

function ChemicalBrowser({ initial, a, b, onPick, onClose }: { initial: Pick; a: Side; b: Side; onPick: (c: Chemical[]) => void; onClose: () => void }) {
  const { db } = useStore();
  const [q,setQ] = useState('');
  const [cat,setCat] = useState('all');
  const [filter,setFilter] = useState<Pick>(initial);
  const [selected,setSelected] = useState<Chemical[]>([]);
  const toggle = (c: Chemical) => setSelected(old => old.some(x => x.id === c.id) ? old.filter(x => x.id !== c.id) : [...old,c]);
  const reg = useMemo(() => groupRegistry(db.customGroups), [db.customGroups]);
  const favorites = db.settings.favorites ?? [];
  const query = q.trim().toLowerCase();
  const eligible = db.library.filter(c => filter === 'all' || bucket(c, defaultRoleFor(c), a, b) === filter || ((filter === 'A' || filter === 'B') && bucket(c, defaultRoleFor(c), a, b) === 'both'));
  const categories = CATEGORIES.filter(x => eligible.some(c => c.category === x.id));
  const groupIds = [...new Set(eligible.flatMap(c => c.groups.map(g => g.group)))].sort((a,b) => (reg.get(a)?.name ?? a).localeCompare(reg.get(b)?.name ?? b));
  const list = eligible.filter(c => (cat === 'all' || (cat === 'favorites' ? favorites.includes(c.id) : cat.startsWith('group:') ? c.groups.some(g => g.group === cat.slice(6)) : c.category === cat)) && (!query || [c.name,c.abbreviation,c.cas,c.formula,catLabel(c.category),c.supplier,c.lot].some(v => v?.toLowerCase().includes(query)))).sort((x,y) => Number(favorites.includes(y.id))-Number(favorites.includes(x.id)) || (x.abbreviation || x.name).localeCompare(y.abbreviation || y.name));
  return <Modal title="Choose a chemical" onClose={onClose} wide footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!selected.length} onClick={() => onPick(selected)}>Add {selected.length || ''} {selected.length === 1 ? 'material' : 'materials'}</button></>}>
    <div className="builder-browser">
      <div className="builder-browser-top"><div className="relative"><Search className="absolute left-3 top-3 text-slate-500" size={17}/><input className="field pl-10" aria-label="Filter chemicals" placeholder="Search name, abbreviation or CAS (optional)" value={q} onChange={e => setQ(e.target.value)}/></div>
      {filter !== 'all' && <button className="btn" onClick={() => {setFilter('all');setCat('all')}}>Show all chemicals</button>}</div>
      <div className="builder-browser-body">
        <nav className="builder-categories" aria-label="Chemical categories">
          <button aria-pressed={cat === 'all'} onClick={() => setCat('all')}>All chemicals <span>{eligible.length}</span></button>
          {eligible.some(c => favorites.includes(c.id)) && <button aria-pressed={cat === 'favorites'} onClick={() => setCat('favorites')}>Favourites</button>}
          <span className="builder-category-label">Material type</span>
          {categories.map(c => <button key={c.id} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.label}<span>{eligible.filter(x => x.category === c.id).length}</span></button>)}
          {groupIds.length > 0 && <span className="builder-category-label">Functional groups</span>}
          {groupIds.map(id => <button key={id} aria-pressed={cat === 'group:'+id} onClick={() => setCat('group:'+id)}>{reg.get(id)?.name ?? id}</button>)}
        </nav>
        <div className="builder-browser-list" aria-label="Available chemicals">
          <p className="text-xs text-slate-600">{list.length} materials · select one or more</p>
          {list.map(c => <button key={c.id} className="builder-browser-item" onClick={() => toggle(c)} aria-pressed={selected.some(x => x.id === c.id)} aria-label={'Choose ' + c.name + (c.lot ? ' · Lot ' + c.lot : '')}>
            <FlaskConical size={18} className="shrink-0 text-teal-700"/><span className="min-w-0 flex-1"><strong>{c.abbreviation || c.name}{favorites.includes(c.id) ? ' ★' : ''}</strong><small>{[c.abbreviation ? c.name : '', catLabel(c.category), c.supplier, c.lot ? 'Lot '+c.lot : '', c.purity!==undefined ? c.purity+'% purity' : '', groupSummary(c,reg)].filter(Boolean).join(' · ')}</small></span>{selected.some(x => x.id === c.id) ? <Check size={17} className="shrink-0 text-teal-700"/> : <Plus size={17} className="shrink-0 text-teal-700"/>}
          </button>)}
          {!list.length && <p className="p-3 text-sm text-slate-600">No matching materials. Change the category or show all chemicals.</p>}
        </div>
      </div>
      <div className="builder-selected"><span className="text-sm font-medium">{selected.length} selected</span>{selected.map(c => <button key={c.id} onClick={() => toggle(c)} aria-label={'Remove selection ' + c.name}>{c.abbreviation || c.name}{c.lot ? ' · '+c.lot : ''}<X size={12}/></button>)}</div>
      <p className="mt-2 text-xs text-slate-600">Grouping uses library metadata and the selected reaction's declared groups. It is not a compatibility or safety assessment.</p>
    </div>
  </Modal>;
}
