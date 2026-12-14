import { useMemo, useState } from 'react';
import { Plus, Search, FlaskConical, ChevronRight } from 'lucide-react';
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
  const add = (c: Chemical) => {
    const l = newLine(c);
    if (subsystem && (l.role === 'reactive' || l.role === 'control_agent')) l.reactionIds = [subsystem];
    apply({ ...f, lines: [...f.lines, l] });
    if (f.lines.some(x => x.libraryId === c.id)) onNotice(c.name + ' is already in this formulation. A second addition was made.');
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
              <span><strong>{l.chemical.abbreviation || l.chemical.name}</strong><small>{l.chemical.abbreviation ? l.chemical.name : catLabel(l.chemical.category)}</small></span>
              <span className="builder-material-quantity">{mass === undefined ? '—' : mass.toFixed(db.settings.massDecimals) + ' g'}<ChevronRight size={14}/></span>
            </button>;
          }) : <p className="builder-empty">No materials yet</p>}
        </section>;
      })}
    </div>
    {pick && <ChemicalBrowser initial={pick} a={a} b={b} onPick={add} onClose={() => setPick(null)}/>}
  </section>;
}

function ChemicalBrowser({ initial, a, b, onPick, onClose }: { initial: Pick; a: Side; b: Side; onPick: (c: Chemical) => void; onClose: () => void }) {
  const { db } = useStore();
  const [q,setQ] = useState('');
  const [cat,setCat] = useState('all');
  const [filter,setFilter] = useState<Pick>(initial);
  const reg = useMemo(() => groupRegistry(db.customGroups), [db.customGroups]);
  const favorites = db.settings.favorites ?? [];
  const query = q.trim().toLowerCase();
  const eligible = db.library.filter(c => filter === 'all' || bucket(c, defaultRoleFor(c), a, b) === filter || ((filter === 'A' || filter === 'B') && bucket(c, defaultRoleFor(c), a, b) === 'both'));
  const categories = CATEGORIES.filter(x => eligible.some(c => c.category === x.id));
  const list = eligible.filter(c => (cat === 'all' || c.category === cat) && (!query || [c.name,c.abbreviation,c.cas,c.formula,catLabel(c.category)].some(v => v?.toLowerCase().includes(query)))).sort((x,y) => Number(favorites.includes(y.id))-Number(favorites.includes(x.id)) || (x.abbreviation || x.name).localeCompare(y.abbreviation || y.name));
  return <Modal title="Choose a chemical" onClose={onClose} wide>
    <div className="builder-browser">
      <div className="builder-browser-top"><div className="relative"><Search className="absolute left-3 top-3 text-slate-500" size={17}/><input className="field pl-10" aria-label="Filter chemicals" placeholder="Search name, abbreviation or CAS (optional)" value={q} onChange={e => setQ(e.target.value)}/></div>
      {filter !== 'all' && <button className="btn" onClick={() => {setFilter('all');setCat('all')}}>Show all chemicals</button>}</div>
      <div className="builder-browser-body">
        <nav className="builder-categories" aria-label="Chemical categories">
          <button aria-pressed={cat === 'all'} onClick={() => setCat('all')}>All chemicals <span>{eligible.length}</span></button>
          {categories.map(c => <button key={c.id} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.label}<span>{eligible.filter(x => x.category === c.id).length}</span></button>)}
        </nav>
        <div className="builder-browser-list" aria-label="Available chemicals">
          <p className="text-xs text-slate-600">{list.length} materials · select to add</p>
          {list.map(c => <button key={c.id} className="builder-browser-item" onClick={() => onPick(c)} aria-label={'Choose ' + c.name}>
            <FlaskConical size={18} className="shrink-0 text-teal-700"/><span className="min-w-0 flex-1"><strong>{c.abbreviation || c.name}{favorites.includes(c.id) ? ' ★' : ''}</strong><small>{[c.abbreviation ? c.name : '', catLabel(c.category), groupSummary(c,reg)].filter(Boolean).join(' · ')}</small></span><Plus size={17} className="shrink-0 text-teal-700"/>
          </button>)}
          {!list.length && <p className="p-3 text-sm text-slate-600">No matching materials. Change the category or show all chemicals.</p>}
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-600">Grouping uses library metadata and the selected reaction's declared groups. It is not a compatibility or safety assessment.</p>
    </div>
  </Modal>;
}
