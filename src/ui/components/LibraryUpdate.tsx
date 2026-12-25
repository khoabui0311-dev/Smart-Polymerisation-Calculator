import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { Chemical, FormulationLine } from '../../engine/types';
import { groupRegistry } from '../../engine';
import { chemicalChanges } from '../chemicalDiff';
import { useStore } from '../store';
import { Modal } from './ui';

/**
 * Preview of newer library values, old → new, before anything changes. The recipe keeps its own (pinned) values
 * unless a material is chosen here; applying is one undo step of the caller.
 */
export function LibraryUpdate({ items, records, onApply, onClose }: { items: { line: FormulationLine; lib: Chemical }[]; records: number; onApply: (lineIds: string[]) => void; onClose: () => void }) {
  const { db } = useStore();
  const [chosen, setChosen] = useState<string[]>([]);
  const reg = groupRegistry(db.customGroups);
  return (
    <Modal
      title="Newer library values"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Keep this recipe's values
          </button>
          <button className="btn-primary" disabled={!chosen.length} onClick={() => onApply(chosen)}>
            {chosen.length ? `Apply to ${chosen.length} material${chosen.length > 1 ? 's' : ''}` : 'Apply'}
          </button>
        </>
      }
    >
      <div className="space-y-4 text-sm" data-library-update>
        <p className="text-slate-600">
          This recipe keeps the values it was made with. Choose a material only if its new values describe what you will weigh. Calculated amounts then change; Ctrl+Z undoes it.
          {records > 0 && ' Lab records keep the recipe stored with them.'}
        </p>
        {items.map(({ line, lib }) => {
          const name = line.chemical.abbreviation || line.chemical.name;
          const changes = chemicalChanges(line.chemical, lib, reg);
          return (
            <section key={line.id} aria-label={`Changes for ${name}`} className="border-t border-slate-200 pt-3">
              <label className="flex items-center gap-2 font-medium text-slate-900">
                <input type="checkbox" checked={chosen.includes(line.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, line.id] : chosen.filter((x) => x !== line.id))} />
                Use the library values for {name}
                <span className="text-xs font-normal text-slate-600">
                  revision {line.chemical.revision} → {lib.revision}
                </span>
              </label>
              {changes.length === 0 ? (
                <p className="mt-1 pl-6 text-slate-600">No property differs; only the revision number is newer.</p>
              ) : (
                <table className="mt-1 w-full text-left">
                  <thead className="text-xs text-slate-600">
                    <tr>
                      <th className="w-[30%] py-1 pl-6 font-medium">Property</th>
                      <th className="w-[30%] py-1 font-medium">This recipe</th>
                      <th className="py-1 font-medium">Library</th>
                    </tr>
                  </thead>
                  <tbody>
                    {changes.map((c) => (
                      <tr key={c.key} className="border-t border-slate-100 align-top" data-property={c.key}>
                        <td className="py-1 pl-6 pr-2">
                          {c.label}
                          {!c.calc && <span className="block text-xs text-slate-600">not used in calculations</span>}
                        </td>
                        <td className="break-words py-1 pr-2 text-slate-700">{c.before}</td>
                        <td className="break-words py-1 font-medium text-slate-900">
                          <ArrowRight size={13} className="mr-1 inline text-slate-500" aria-hidden />
                          {c.after}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          );
        })}
      </div>
    </Modal>
  );
}
