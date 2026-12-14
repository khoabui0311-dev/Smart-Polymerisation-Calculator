import { useState } from 'react';
import type { Formulation, Constraint } from '../../engine/types';
import { describeConstraint, groupSymbol } from '../../engine';
import { buildCompositionRatio, readCompositionRatio, type CompositionRatio, type RatioBasis } from '../compositionRatio';
import { Modal } from './ui';

export function CompositionRatioEditor({ f, initial, onApply, onClose }: {f: Formulation; initial?: Constraint; onApply: (c: Constraint) => void; onClose: () => void}) {
  const [p, setP] = useState<CompositionRatio>(() => (initial && readCompositionRatio(initial)) || {
    basis: 'molecular', left: [], right: [], leftGroup: '', rightGroup: '', a: 1, b: 1
  });
  const [multi, setMulti] = useState(p.left.length > 1 || p.right.length > 1);
  const [a, setA] = useState(String(p.a));
  const [b, setB] = useState(String(p.b));
  const update = (patch: Partial<CompositionRatio>) => setP(old => ({...old,...patch}));
  const result = buildCompositionRatio(f, {...p,a: a.trim() ? Number(a.replace(',','.')) : NaN,b: b.trim() ? Number(b.replace(',','.')) : NaN}, initial);
  const name = (l: Formulation['lines'][number]) => [l.chemical.abbreviation || l.chemical.name,l.chemical.supplier,l.chemical.lot ? 'Lot '+l.chemical.lot : ''].filter(Boolean).join(' · ');
  const groups = (ids: string[]) => ids.length ? (f.lines.find(l=>l.id===ids[0])?.chemical.groups ?? []).map(g=>g.group).filter(g=>ids.every(id=>f.lines.find(l=>l.id===id)?.chemical.groups.some(x=>x.group===g))) : [];
  return <Modal title={initial ? 'Edit composition ratio' : 'Add composition ratio'} onClose={onClose} footer={<>
    <button className="btn" onClick={onClose}>Cancel</button>
    <button className="btn-primary" disabled={!result.constraint} onClick={()=>result.constraint && onApply(result.constraint)}>Apply</button>
  </>}>
    <div className="space-y-3">
      <label className="block text-sm font-medium">Ratio basis
        <select className="field mt-1 w-full" value={p.basis} onChange={e=>update({basis:e.target.value as RatioBasis})}>
          <option value="molecular">Molecular molar ratio (mol of materials)</option>
          <option value="group">Functional-group molar ratio (mol of selected groups)</option>
          <option value="mass">Mass ratio (as weighed)</option>
        </select>
      </label>
      <p className="text-xs text-slate-600">{p.basis==='molecular' ? 'Counts active molecules using molar mass. For polymers, Mn gives a nominal chain-mole ratio.' : p.basis==='group' ? 'Counts one mole per selected chemical group, independently of reactive sites in a reaction (NH₂ is not two N–H sites).' : 'Counts dispensed mass, including stock solution and impurities.'}</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={multi} onChange={e=>{setMulti(e.target.checked);if(!e.target.checked)update({left:p.left.slice(0,1),right:p.right.slice(0,1)})}}/> Ratio between groups of materials</label>
      <div className="grid gap-3 sm:grid-cols-2">
        {(['left','right'] as const).map((side,i)=>{
          const gkey = side==='left' ? 'leftGroup' : 'rightGroup';
          const title = i===0 ? 'Numerator' : 'Denominator';
          return <div key={side} className="rounded border border-slate-200 p-2 space-y-2">
            <label className="block text-sm font-medium" htmlFor={'ratio-'+side}>{title}</label>
            {multi ? <div id={'ratio-'+side} role="group" aria-label={title} className="max-h-40 overflow-auto space-y-1">
              {f.lines.map(l=><label key={l.id} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={p[side].includes(l.id)} onChange={e=>update({[side]:e.target.checked?[...p[side],l.id]:p[side].filter(id=>id!==l.id),[gkey]:''})}/>{name(l)}</label>)}
            </div> : <select id={'ratio-'+side} className="field w-full" value={p[side][0]??''} onChange={e=>update({[side]:e.target.value?[e.target.value]:[],[gkey]:''})}>
              <option value="">Select material</option>{f.lines.map(l=><option key={l.id} value={l.id}>{name(l)}</option>)}
            </select>}
            {p.basis==='group' && <label className="block text-xs font-medium">{title} functional group
              <select className="field mt-1 w-full" value={p[gkey]} onChange={e=>update({[gkey]:e.target.value})}><option value="">Select group</option>{groups(p[side]).map(g=><option key={g} value={g}>{groupSymbol(g)}</option>)}</select>
            </label>}
          </div>;
        })}
      </div>
      <div className="flex items-center gap-2">
        <label className="text-sm font-medium">Ratio</label>
        <input aria-label="Composition ratio numerator" className="field w-24" inputMode="decimal" value={a} onChange={e=>setA(e.target.value)}/>
        <span>:</span>
        <input aria-label="Composition ratio denominator" className="field w-24" inputMode="decimal" value={b} onChange={e=>setB(e.target.value)}/>
      </div>
      {result.constraint ? <p className="rounded bg-slate-100 p-2 text-sm">{describeConstraint(result.constraint,f)}</p> : <p className="text-sm text-slate-700" role="status">{result.error}</p>}
      <p className="text-xs text-slate-600">Changing the basis defines a new target, not a conversion of the existing ratio. Review the preview before applying.</p>
    </div>
  </Modal>;
}
