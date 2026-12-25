/** "Add a material": search the lab's materials with the ones that fit the reaction of this recipe first. */
import { useMemo, useState } from 'react';
import { Check, Plus, Search, X } from 'lucide-react';
import type { Chemical, Formulation, Role } from '../../engine/types';
import { defaultRoleFor, formatSig, getReactionModel, groupRegistry, newLine } from '../../engine';
import { dataState } from '../../engine/valueSources';
import { CATEGORIES, catLabel } from '../pages/Library';
import { labStock, reactingGroups } from '../materialView';
import { materialMatches } from '../materialSearch';
import { useStore } from '../store';
import { Modal } from './ui';

type Bucket = 'A' | 'B' | 'both' | 'reactive' | 'catalyst' | 'initiator' | 'control_agent' | 'other';
type Side = ReturnType<typeof getReactionModel>['sideA'];

const fits = (c: Chemical, side: Side) => !!side && (side.sites.some((s) => c.groups.some((g) => g.group === s.group)) || (!!side.useAhew && c.ahew !== undefined && c.ahew > 0));

function bucketOf(c: Chemical, role: Role, a: Side, b: Side): Bucket {
  if (role === 'catalyst' || role === 'initiator' || role === 'control_agent') return role;
  if (role !== 'reactive') return 'other';
  const onA = fits(c, a);
  const onB = fits(c, b);
  return onA && onB ? 'both' : onA ? 'A' : onB ? 'B' : 'reactive';
}

/** Put library materials into the recipe as one step; the message names those that were already in it. */
export function withMaterials(f: Formulation, chemicals: Chemical[], subsystem?: string): { f: Formulation; notice?: string } {
  const added = chemicals.map((c) => {
    const l = newLine(c);
    if (subsystem && (l.role === 'reactive' || l.role === 'control_agent')) l.reactionIds = [subsystem];
    return l;
  });
  const again = chemicals.filter((c) => f.lines.some((x) => x.libraryId === c.id));
  return {
    f: { ...f, lines: [...f.lines, ...added] },
    notice: again.length ? `Added separate lines for materials that were already in the recipe: ${again.map((c) => c.abbreviation || c.name).join(', ')}.` : undefined,
  };
}

export function AddMaterial({ f, subsystem, onAdd, onCreate, onClose }: { f: Formulation; subsystem?: string; onAdd: (c: Chemical[]) => void; onCreate: (name: string) => void; onClose: () => void }) {
  const { db } = useStore();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [selected, setSelected] = useState<Chemical[]>([]);
  const reg = useMemo(() => groupRegistry(db.customGroups), [db.customGroups]);
  const favorites = db.settings.favorites ?? [];
  const reaction = subsystem ? f.reactions.find((r) => r.id === subsystem) : f.reactions[0];
  const model = reaction ? getReactionModel(reaction.config) : undefined;
  const a = model?.sideA;
  const b = model?.sideB;
  const inRecipe = f.lines.filter((l) => !subsystem || (l.reactionIds ?? [f.reactions[0]?.id]).includes(subsystem)).map((l) => bucketOf(l.chemical, l.role, a, b));
  // The side that has nothing yet is what the recipe needs next.
  const firstB = inRecipe.includes('A') && !inRecipe.includes('B');
  const sides: { id: Bucket; name: string }[] = [
    ...(a ? [{ id: 'A' as const, name: `Fits side A of this reaction (${a.label})` }] : []),
    ...(b ? [{ id: 'B' as const, name: `Fits side B of this reaction (${b.label})` }] : []),
  ];
  const groups: { id: Bucket; name: string }[] = [
    ...(firstB ? [...sides].reverse() : sides),
    { id: 'both', name: 'Fits both sides of this reaction' },
    { id: 'reactive', name: a || b ? 'Other reactive materials' : 'Reactive materials' },
    { id: 'catalyst', name: 'Catalysts' },
    { id: 'initiator', name: 'Initiators' },
    { id: 'control_agent', name: 'Control agents' },
    { id: 'other', name: 'Solvents, polymers and additives' },
  ];
  const query = q.trim().toLowerCase();
  const wanted = (c: Chemical) =>
    cat === 'all' ||
    (cat === 'favorites' ? favorites.includes(c.id) : cat === 'lab' ? !!labStock([c]) : cat.startsWith('group:') ? c.groups.some((g) => g.group === cat.slice(6)) : cat.startsWith('part:') ? [cat.slice(5), 'both'].includes(bucketOf(c, defaultRoleFor(c), a, b)) : c.category === cat);
  const list = db.library
    .filter((c) => wanted(c) && materialMatches(c, query, reg, catLabel(c.category)))
    .sort((x, y) => Number(favorites.includes(y.id)) - Number(favorites.includes(x.id)) || Number(!!labStock([y])) - Number(!!labStock([x])) || (x.abbreviation || x.name).localeCompare(y.abbreviation || y.name));
  const shown = groups.map((g) => ({ ...g, items: list.filter((c) => bucketOf(c, defaultRoleFor(c), a, b) === g.id) })).filter((g) => g.items.length);
  const groupIds = [...new Set(db.library.flatMap((c) => c.groups.map((g) => g.group)))].sort((x, y) => (reg.get(x)?.name ?? x).localeCompare(reg.get(y)?.name ?? y));
  const isOn = (c: Chemical) => selected.some((x) => x.id === c.id);
  const toggle = (c: Chemical) => setSelected((old) => (old.some((x) => x.id === c.id) ? old.filter((x) => x.id !== c.id) : [...old, c]));

  return (
    <Modal
      title="Add a material"
      onClose={onClose}
      wide
      footer={
        <>
          <span className="mr-auto self-center text-sm text-slate-600">
            Not in the library?{' '}
            <button type="button" className="font-medium text-teal-800 underline" onClick={() => onCreate(q.trim())}>
              New material
            </button>
          </span>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!selected.length} onClick={() => onAdd(selected)}>
            Add {selected.length || ''} {selected.length === 1 ? 'material' : 'materials'}
          </button>
        </>
      }
    >
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-[1_1_16rem]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={17} />
          <input className="field pl-10" autoFocus aria-label="Filter materials" placeholder="Name, CAS, group, supplier or lot" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="field w-auto max-w-full" aria-label="Show materials" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="all">All materials</option>
          <option value="lab">In the lab (with a lot or bottle)</option>
          {favorites.length > 0 && <option value="favorites">Favourites</option>}
          {(a || b) && (
            <optgroup label="This reaction">
              {a && <option value="part:A">Side A: {a.label}</option>}
              {b && <option value="part:B">Side B: {b.label}</option>}
            </optgroup>
          )}
          <optgroup label="Type of material">
            {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </optgroup>
          <optgroup label="Functional group">
            {groupIds.map((id) => <option key={id} value={`group:${id}`}>{reg.get(id)?.name ?? id}</option>)}
          </optgroup>
        </select>
      </div>
      {selected.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="Selected materials">
          {selected.map((c) => (
            <button key={c.id} type="button" className="tag tag-ok inline-flex items-center gap-1" onClick={() => toggle(c)}><span className="sr-only">Remove from the selection: </span>
              {c.abbreviation || c.name}{c.lot ? `, lot ${c.lot}` : ''} <X size={12} />
            </button>
          ))}
        </div>
      )}
      <div className="pick-list" aria-label="Available materials" role="region" tabIndex={0}>
        {shown.map((g) => (
          <section key={g.id} aria-label={g.name} data-pick-group={g.id}>
            <h3>{g.name}</h3>
            {g.items.map((c) => {
              const groupsOf = reactingGroups(c, reg);
              const state = dataState(c);
              const stock = labStock([c]);
              return (
                <button key={c.id} type="button" className="pick-row" onClick={() => toggle(c)} aria-pressed={isOn(c)}>
                  <span className="pick-name">
                    <span className="sr-only">Choose </span>
                    <strong>{c.abbreviation || c.name}{favorites.includes(c.id) ? ' ★' : ''}</strong>
                    <small>{[c.abbreviation ? c.name : catLabel(c.category), c.supplier, c.lot ? `lot ${c.lot}` : ''].filter(Boolean).join(', ')}</small>
                  </span>
                  <span className="pick-group">
                    {groupsOf.slice(0, 2).map((x) => x.text).join(', ')}
                    {groupsOf[0]?.ew !== undefined && <small>{formatSig(groupsOf[0].ew, 4)} g/eq</small>}
                  </span>
                  <span className="pick-stock">{stock ?? ''}</span>
                  <span className={`tag tag-${state.tone}`}>{state.label}</span>
                  {isOn(c) ? <Check size={18} className="shrink-0 text-teal-700" /> : <Plus size={18} className="shrink-0 text-slate-500" />}
                </button>
              );
            })}
          </section>
        ))}
        {!shown.length && <p className="p-4 text-sm text-slate-600">No material matches. Try another name, or show all materials.</p>}
      </div>
      <p className="mt-2 text-xs text-slate-600">The groups follow from the functional groups stated for each material. This is not a check of compatibility or safety.</p>
    </Modal>
  );
}
