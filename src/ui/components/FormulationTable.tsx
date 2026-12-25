import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject, useSyncExternalStore } from 'react';
import { Lock, LockOpen, MoreHorizontal, Columns3, ClipboardCopy, Plus, ArrowUp, ArrowDown, Trash2, Settings2, Target, Check, Star, Replace } from 'lucide-react';
import type { Chemical, Constraint, Formulation, Role } from '../../engine/types';
import { C, calculate, describeConstraint, formatSig, fromBase, groupRegistry, newLine, toBase, type CalculationResult } from '../../engine';
import { roleLabel } from '../../io/export';
import { useStore } from '../store';
import { detectSpec } from '../specs';
import { friendlyStatus, lineTargetText, type FriendlyStatus } from '../friendly';
import { linesFromRows, parsePastedRows, planBlockPaste } from '../paste';
import { catLabel, groupSummary } from '../pages/Library';
import { MenuItem, Modal, Popover } from './ui';
import { rescaleNotice, rescaleToTotal } from '../rescale';
import { calculatedFrom, materialPart } from '../materialTags';

export const ROLES: Role[] = ['reactive', 'control_agent', 'catalyst', 'initiator', 'polymer', 'filler', 'additive', 'solvent'];

type ColId = 'role' | 'M' | 'ew' | 'f' | 'wt' | 'mmol' | 'meq' | 'volume' | 'wtSolids' | 'molpct';
export const OPTIONAL_COLUMNS: { id: ColId; label: string; def: boolean }[] = [
  { id: 'M', label: 'Molar mass', def: true },
  { id: 'ew', label: 'Equivalent weight in this reaction', def: true },
  { id: 'f', label: 'Functionality in the reaction', def: true },
  { id: 'volume', label: 'Volume', def: true },
  { id: 'wt', label: 'wt% of total', def: true },
  { id: 'mmol', label: 'Amount of substance (mmol)', def: true },
  { id: 'meq', label: 'Reactive equivalents (meq)', def: true },
  { id: 'role', label: 'Role', def: false },
  { id: 'wtSolids', label: 'wt% of dry solids', def: false },
  { id: 'molpct', label: 'mol% of reactive components', def: false },
];

type EditCol = 'mass' | 'wt' | 'mmol' | 'volume';
type CellState = 'entered' | 'fixed' | 'calc' | 'missing' | 'conflict' | 'disabled';

/** Which editable column holds the user's own entry for a line, if any. */
function enteredColumn(f: Formulation, lineId: string): EditCol | undefined {
  const { kind, c, params } = detectSpec(f, lineId);
  if (!c) return undefined;
  if (kind === 'amount' && c.type === 'value') return c.quantity === 'mass' ? 'mass' : c.quantity === 'moles' ? 'mmol' : c.quantity === 'volume' ? 'volume' : undefined;
  if (kind === 'wt' && params.basis === 'total') return 'wt';
  return undefined;
}

function constraintFor(col: EditCol, lineId: string, v: number, massUnit: string): Constraint {
  switch (col) {
    case 'mass':
      return C.fixedMass(lineId, toBase(v, massUnit), massUnit);
    case 'wt':
      return C.wtPercent(lineId, 'total', v);
    case 'mmol':
      return C.value(C.line(lineId), 'moles', v / 1000, { ownerLineId: lineId, displayUnit: 'mmol' });
    case 'volume':
      return C.value(C.line(lineId), 'volume', v, { ownerLineId: lineId, displayUnit: 'mL' });
  }
}

const STATE_CLASS: Record<CellState, string> = {
  // entered by you: a white input with a forest-teal rule — "this is yours"
  entered: 'bg-white !border-slate-300 text-slate-900 font-semibold shadow-[inset_3px_0_0_var(--color-primary)]',
  // fixed: kept exactly when the batch changes — warm accent rule and tint
  fixed: 'bg-[var(--color-warm-soft)] !border-[var(--color-warm)] text-slate-900 font-semibold shadow-[inset_3px_0_0_var(--color-warm)]',
  // calculated: plain figures; the dotted line says that a value can be typed here
  calc: 'text-slate-700 !border-b-slate-300 [border-bottom-style:dotted] !rounded-b-none',
  // needs a value: dashed amber outline with a prompt
  missing: 'bg-amber-50/60 !border-dashed !border-amber-500 text-amber-900',
  // conflicting: red outline and text
  conflict: 'bg-red-50 !border-red-400 text-red-700 font-semibold',
  disabled: 'text-slate-500',
};

function GridCell({
  id,
  display,
  raw,
  state,
  label,
  title,
  onCommit,
  onNav,
  onPasteColumn,
  onMoveRow,
  onExtend,
  onFocusCell,
  onCopyRange,
  onShiftClick,
  selected,
  readOnly,
  placeholder,
}: {
  id: string;
  display: string;
  raw?: number;
  state: CellState;
  label: string;
  title?: string;
  onCommit: (v: number | undefined) => void;
  onNav: (dir: 'up' | 'down') => void;
  onPasteColumn?: (text: string) => void;
  onMoveRow?: (dir: -1 | 1) => void;
  onExtend?: (dir: -1 | 1) => void;
  onFocusCell?: () => void;
  onCopyRange?: () => string | undefined;
  onShiftClick?: () => void;
  selected?: boolean;
  readOnly?: boolean;
  placeholder?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const skip = useRef(false);
  const inputEl = useRef<HTMLInputElement>(null);
  const justFocused = useRef(false);
  const startText = useRef('');
  // Select the whole value as soon as the edit text is in place, so typing replaces it.
  useLayoutEffect(() => {
    if (editing && inputEl.current && document.activeElement === inputEl.current) inputEl.current.select();
  }, [editing]);
  const rawText = raw === undefined || !Number.isFinite(raw) ? '' : String(+raw.toPrecision(10));
  // A calculated value that changes because of another entry flashes briefly (state change feedback).
  const prevDisplay = useRef(display);
  useEffect(() => {
    const el = inputEl.current;
    if (el && prevDisplay.current !== display && state === 'calc' && !editing && prevDisplay.current !== '—' && display !== '—' && prevDisplay.current !== '') {
      el.dataset.flash = '1';
      if (typeof el.animate === 'function' && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
        el.animate([{ backgroundColor: 'var(--color-sage-soft)' }, { backgroundColor: 'transparent' }], { duration: 900, easing: 'ease-out' });
    }
    prevDisplay.current = display;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [display]);
  // The value under the cursor must never be stale: if the calculation changes (or becomes
  // invalid) while the cell is focused and nothing has been typed, show the new value.
  useEffect(() => {
    if (editing && text === startText.current && rawText !== startText.current) {
      startText.current = rawText;
      setText(rawText);
      requestAnimationFrame(() => document.activeElement === inputEl.current && inputEl.current?.select());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawText]);
  const commit = () => {
    setEditing(false);
    if (skip.current) {
      skip.current = false;
      return;
    }
    const t = text.trim().replace(',', '.');
    // Only typing creates an entry: a cell that was merely visited is left alone.
    if (t === startText.current || t === rawText) return;
    if (t === '') return onCommit(undefined);
    const v = Number(t);
    if (!Number.isFinite(v) || v < 0) {
      setBad(true);
      setTimeout(() => setBad(false), 1500);
      return;
    }
    onCommit(v);
  };
  return (
    <input
      ref={inputEl}
      data-cell={id}
      data-dirty={editing && text.trim().replace(',', '.') !== startText.current ? '1' : undefined}
      aria-label={label}
      title={bad ? 'Enter a non-negative number' : title}
      inputMode="decimal"
      readOnly={readOnly}
      placeholder={placeholder}
      className={`num h-[var(--cell-h)] w-full min-w-[5.5rem] rounded-md border border-transparent bg-transparent px-2 text-right text-[13.5px] outline-none placeholder:text-amber-800 hover:border-slate-300 focus:border-teal-600 focus:bg-white focus:ring-2 focus:ring-teal-600/20 ${STATE_CLASS[state]} ${readOnly ? 'cursor-default hover:border-transparent' : ''} ${selected ? '!bg-teal-100/70' : ''} ${bad ? '!border-red-500 !bg-red-50' : ''}`}
      aria-selected={selected || undefined}
      onMouseDown={(e) => {
        if (e.shiftKey && onShiftClick) {
          e.preventDefault();
          onShiftClick();
        }
      }}
      value={editing ? text : display}
      onFocus={(e) => {
        if (readOnly) return;
        justFocused.current = true;
        onFocusCell?.();
        startText.current = rawText;
        setText(rawText);
        setEditing(true);
        e.target.select();
      }}
      onMouseUp={(e) => {
        // the mouse-up that follows a focusing click would otherwise clear the selection
        if (justFocused.current) e.preventDefault();
        justFocused.current = false;
      }}
      onChange={(e) => {
        if (!editing) setEditing(true);
        setText(e.target.value);
      }}
      onBlur={() => !readOnly && commit()}
      onPaste={(e) => {
        const t = e.clipboardData.getData('text');
        if (onPasteColumn && /\n|\t/.test(t.replace(/\s+$/, ''))) {
          e.preventDefault();
          skip.current = true;
          (e.target as HTMLInputElement).blur();
          onPasteColumn(t);
        }
      }}
      onCopy={(e) => {
        const tsv = onCopyRange?.();
        if (tsv !== undefined) {
          e.preventDefault();
          e.clipboardData.setData('text/plain', tsv);
        }
      }}
      onKeyDown={(e) => {
        const el = e.target as HTMLInputElement;
        if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && onMoveRow) {
          e.preventDefault();
          el.blur();
          onMoveRow(e.key === 'ArrowUp' ? -1 : 1);
          return;
        }
        if (e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && onExtend) {
          e.preventDefault();
          onExtend(e.key === 'ArrowUp' ? -1 : 1);
          return;
        }
        if (e.key === 'Enter' || e.key === 'ArrowDown') {
          e.preventDefault();
          onNav('down');
          // nowhere to move (e.g. the total row): Enter still confirms the value
          if (document.activeElement === el) el.blur();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          onNav('up');
          if (document.activeElement === el) el.blur();
        } else if (e.key === 'Escape') {
          skip.current = true;
          setText(rawText);
          el.blur();
        }
      }}
    />
  );
}

/** Values of the material rather than of the recipe: left out by default where the table would be cut off. */
const REFERENCE_COLUMNS: ColId[] = ['M', 'ew', 'f'];
const NARROW = '(max-width: 999px)';
const useNarrowWindow = () =>
  useSyncExternalStore(
    (changed) => {
      const m = window.matchMedia(NARROW);
      m.addEventListener('change', changed);
      return () => m.removeEventListener('change', changed);
    },
    () => window.matchMedia(NARROW).matches,
  );

export function FormulationTable({
  f,
  res,
  apply,
  status,
  onTarget,
  onProperties,
  onCreateMaterial,
  onNotice,
  addRef,
  subsystem,
  onConfirmReplace,
  onBrowse,
}: {
  f: Formulation;
  res: CalculationResult;
  apply: (f: Formulation) => void;
  status: FriendlyStatus;
  onTarget: (lineId: string) => void;
  onProperties: (lineId: string) => void;
  onCreateMaterial: (name: string) => void;
  onNotice: (text: string) => void;
  addRef: RefObject<HTMLInputElement | null>;
  /** Selected reaction subsystem: rows of other subsystems are dimmed (still editable). */
  subsystem?: string;
  /** Asked before an entry replaces a material's target; the change is applied only if confirmed. */
  onConfirmReplace?: (message: string, confirm: () => void) => void;
  /** Beside the row that adds a material. */
  onBrowse?: () => void;
}) {
  const { db, setSettings, upsertChemical } = useStore();
  const tableRef = useRef<HTMLTableElement>(null);
  const massUnit = db.settings.massUnit === 'auto' ? 'g' : db.settings.massUnit;
  const dec = db.settings.massDecimals;
  const sig = db.settings.sigFigs;
  const ev = res.evaluation;
  const masses = res.solve.masses;
  const narrow = useNarrowWindow();
  const shown = (id: ColId) => db.settings.columns?.[id] ?? (OPTIONAL_COLUMNS.find((c) => c.id === id)!.def && !(narrow && REFERENCE_COLUMNS.includes(id)));
  const targets = useMemo(() => f.lines.map((l) => lineTargetText(f, l.id)), [f]);
  const entered = useMemo(() => f.lines.map((l) => enteredColumn(f, l.id)), [f]);
  const reg = useMemo(() => groupRegistry(db.customGroups), [db.customGroups]);
  const anyEq = ev ? ev.lines.some((a) => Object.values(a.eq).some((e) => (e.A ?? 0) + (e.B ?? 0) + (e.poly ?? 0) + (e.cta ?? 0) > 0)) : f.reactions.some((r) => r.config.modelId !== 'none');
  const cols = {
    role: shown('role'),
    M: shown('M'),
    ew: shown('ew') && anyEq,
    f: shown('f') && anyEq,
    wt: shown('wt'),
    mmol: shown('mmol'),
    meq: shown('meq') && anyEq,
    volume: shown('volume'),
    wtSolids: shown('wtSolids'),
    molpct: shown('molpct'),
  };

  const massDec = massUnit === 'mg' ? Math.max(dec - 3, 1) : massUnit === 'kg' ? dec + 3 : dec;

  const setOwn = (lineId: string, col: EditCol, v: number | undefined, base: Formulation = f): Formulation => {
    const own = base.constraints.find((c) => c.ownerLineId === lineId);
    const rest = base.constraints.filter((c) => c.ownerLineId !== lineId);
    if (v === undefined) {
      // clearing a cell removes the entry only if it is the entry of that column
      return enteredColumn(base, lineId) === col ? { ...base, constraints: rest } : base;
    }
    const next = constraintFor(col, lineId, v, massUnit);
    // an amount typed over the same kind of entry keeps its "fixed" state
    if (own?.type === 'value' && own.fixed && next.type === 'value' && enteredColumn(base, lineId) === col) next.fixed = true;
    return { ...base, constraints: [...rest, next] };
  };

  const focusCell = (r: number, col: string) => {
    if (r >= f.lines.length) return addRef.current?.focus();
    if (r < 0) return;
    const el = tableRef.current?.querySelector<HTMLInputElement>(`[data-cell="${r}:${col}"]`);
    el?.focus();
  };
  const moveRow = (i: number, d: -1 | 1, col?: string) => {
    const j = i + d;
    if (j < 0 || j >= f.lines.length) return;
    const lines = [...f.lines];
    [lines[i], lines[j]] = [lines[j], lines[i]];
    apply({ ...f, lines });
    if (col) setTimeout(() => focusCell(j, col), 30);
  };
  const removeLine = (lineId: string) => {
    const refs = f.constraints.filter((c) => c.ownerLineId !== lineId && JSON.stringify(c).includes(lineId));
    if (refs.length && !confirm(`${refs.length} target(s) refer to this material and will be removed too. Continue?`)) return;
    apply({
      ...f,
      lines: f.lines.filter((l) => l.id !== lineId),
      constraints: f.constraints.filter((c) => !JSON.stringify(c).includes(lineId)),
      resinLineIds: f.resinLineIds?.filter((x) => x !== lineId),
    });
  };
  const editCols: EditCol[] = ['mass', ...(cols.wt ? (['wt'] as const) : []), ...(cols.mmol ? (['mmol'] as const) : []), ...(cols.volume ? (['volume'] as const) : [])];
  const addRows = (text: string) => {
    const rows = parsePastedRows(text);
    if (!rows.length) return;
    const r = linesFromRows(db.library, rows);
    r.created.forEach(upsertChemical);
    apply({ ...f, lines: [...f.lines, ...r.lines], constraints: [...f.constraints, ...r.constraints] });
    onNotice(
      `Added ${r.lines.length} material${r.lines.length === 1 ? '' : 's'}${r.constraints.length ? ` with ${r.constraints.length} amount${r.constraints.length === 1 ? '' : 's'}` : ''}.` +
        (r.created.length ? ` Not found in the library, created with unknown properties: ${r.created.map((c) => c.name).join(', ')}.` : ''),
    );
  };
  const COL_UNIT: Record<EditCol, string> = { mass: massUnit, wt: 'wt%', mmol: 'mmol', volume: 'mL' };
  const COL_NAME: Record<EditCol, string> = { mass: 'Mass', wt: 'wt%', mmol: 'mmol', volume: 'Volume' };
  /** Build the formulation a block paste would produce, and describe what it changes. */
  const buildPaste = (r0: number, col: EditCol, text: string, prefer?: EditCol) => {
    const plan = planBlockPaste(text, col, editCols, prefer);
    let g = f;
    let n = 0;
    let beyond = 0;
    const changes: { name: string; before: string; after: string; risky: boolean }[] = [];
    for (const e of plan.entries) {
      const l = f.lines[r0 + e.row];
      if (!l) {
        beyond++;
        continue;
      }
      const i = r0 + e.row;
      const ent = entered[i];
      const tgt = targets[i];
      const before = ent ? `entered ${COL_NAME[ent]}` : tgt ? `target: ${tgt.text}` : 'calculated';
      const after = e.value === undefined ? 'calculated (cleared)' : `${String(e.value)} ${COL_UNIT[e.col as EditCol]}`;
      changes.push({ name: l.chemical.abbreviation || l.chemical.name, before, after, risky: !!(tgt && !ent) || (!!ent && ent !== e.col) });
      g = setOwn(l.id, e.col as EditCol, e.value, g);
      n++;
    }
    return { g, plan, n, beyond, changes };
  };
  const [pastePreview, setPastePreview] = useState<{ r0: number; col: EditCol; text: string; prefer?: EditCol } | null>(null);
  const applyPaste = (r0: number, col: EditCol, text: string, prefer?: EditCol) => {
    const { g, plan, n, beyond } = buildPaste(r0, col, text, prefer);
    apply(g); // one step: a single Ctrl+Z undoes the whole paste
    const notes = [
      plan.ignored ? `${plan.ignored} dependent value${plan.ignored === 1 ? '' : 's'} not used (one amount per material)` : '',
      plan.invalid ? `${plan.invalid} non-numeric or negative cell${plan.invalid === 1 ? '' : 's'} skipped` : '',
      beyond ? `${beyond} row${beyond === 1 ? '' : 's'} below the last material skipped` : '',
    ].filter(Boolean);
    onNotice(`Pasted ${n} value${n === 1 ? '' : 's'}${notes.length ? ' — ' + notes.join('; ') : ''}. Ctrl+Z undoes the whole paste.`);
  };
  const pasteBlock = (r0: number, col: EditCol, text: string) => {
    const plan = planBlockPaste(text, col, editCols);
    if (plan.materialRows) return addRows(text);
    const { g, changes } = buildPaste(r0, col, text);
    const wasSolved = res.solve.status === 'solved';
    const willSolve = calculate(g).solve.status === 'solved';
    // Ask first when values depend on each other, when targets would be replaced, or when the
    // paste would turn a ready formulation into one that cannot be calculated.
    if (plan.dependentRows || changes.some((c) => c.risky) || (wasSolved && !willSolve)) return setPastePreview({ r0, col, text });
    applyPaste(r0, col, text);
  };

  const [replacing, setReplacing] = useState<string | null>(null);
  const replaceLine = (lineId: string, chem: Chemical) => {
    const old = f.lines.find((x) => x.id === lineId)!;
    const fresh = newLine(chem, old.role);
    apply({ ...f, lines: f.lines.map((x) => (x.id === lineId ? { ...x, chemical: fresh.chemical, libraryId: fresh.libraryId, stock: fresh.stock ?? x.stock } : x)) });
    const twice = f.lines.some((x) => x.id !== lineId && x.libraryId && x.libraryId === chem.id);
    onNotice(
      `${old.chemical.abbreviation || old.chemical.name} replaced by ${chem.abbreviation || chem.name}. Its amount or target was kept.` +
        (twice ? ` ${chem.abbreviation || chem.name} is now listed twice — check that this is intended.` : ''),
    );
    setReplacing(null);
  };

  // Selection for copying: whole rows (Shift+click on the row number) or a rectangle of cells
  // (Shift+click on a cell, or Shift+↑/↓ from the focused cell).
  const [sel, setSel] = useState<{ a: number; b: number; ca?: EditCol; cb?: EditCol } | null>(null);
  const anchor = useRef<{ row: number; col: EditCol } | null>(null);
  const extending = useRef(false);
  const rowLo = sel ? Math.min(sel.a, sel.b) : -1;
  const rowHi = sel ? Math.max(sel.a, sel.b) : -1;
  const selCols = (): EditCol[] => {
    if (!sel?.ca || !sel.cb) return [];
    const i0 = editCols.indexOf(sel.ca);
    const i1 = editCols.indexOf(sel.cb);
    return editCols.slice(Math.min(i0, i1), Math.max(i0, i1) + 1);
  };
  const inSel = (i: number) => !!sel && !sel.ca && i >= rowLo && i <= rowHi;
  const inSelCell = (i: number, col: EditCol) => !!sel?.ca && i >= rowLo && i <= rowHi && selCols().includes(col) && (sel.a !== sel.b || sel.ca !== sel.cb);
  const extend = (i: number, d: -1 | 1, col: EditCol) => {
    const j = Math.min(Math.max(i + d, 0), f.lines.length - 1);
    const an = anchor.current ?? { row: i, col };
    setSel({ a: an.row, b: j, ca: an.col, cb: col });
    extending.current = true;
    focusCell(j, col);
  };
  const shiftClick = (i: number, col: EditCol) => {
    const an = anchor.current ?? { row: i, col };
    setSel({ a: an.row, b: i, ca: an.col, cb: col });
    extending.current = true;
    focusCell(i, col);
  };
  const rowValues = (i: number) => {
    const a = ev?.lines[i];
    const l = f.lines[i];
    const meq = a ? Object.values(a.eq).reduce((s2, e) => s2 + (e.A ?? 0) + (e.B ?? 0) + (e.poly ?? 0) + (e.cta ?? 0), 0) * 1000 : undefined;
    return [(l.chemical.abbreviation || l.chemical.name) + (l.chemical.lot ? ' · Lot '+l.chemical.lot : ''), masses ? fromBase(masses[i], massUnit).toFixed(massDec) : '', a ? a.wtPercentTotal.toFixed(3) : '', a?.moles !== undefined ? formatSig(a.moles * 1000, 6) : '', meq ? formatSig(meq, 6) : ''];
  };
  const cellText = (i: number, col: EditCol): string => {
    const a = ev?.lines[i];
    if (col === 'mass') return masses ? fromBase(masses[i], massUnit).toFixed(massDec) : '';
    if (col === 'wt') return a ? a.wtPercentTotal.toFixed(3) : '';
    if (col === 'mmol') return a?.moles !== undefined ? formatSig(a.moles * 1000, 6) : '';
    return a?.volume !== undefined ? formatSig(a.volume, 6) : '';
  };
  const copyRange = (): string | undefined => {
    if (!sel) return undefined;
    if (sel.ca) {
      const cols = selCols();
      if (sel.a === sel.b && cols.length < 2) return undefined;
      const rows = [];
      for (let i = rowLo; i <= rowHi; i++) rows.push(cols.map((c) => cellText(i, c)).join('\t'));
      onNotice(`Copied ${rowHi - rowLo + 1} × ${cols.length} cells (${cols.map((c) => COL_NAME[c]).join(', ')}).`);
      return rows.join('\n');
    }
    if (sel.a === sel.b) return undefined;
    const rows = [];
    for (let i = rowLo; i <= rowHi; i++) rows.push(rowValues(i).join('\t'));
    onNotice(`Copied ${rowHi - rowLo + 1} rows (material, mass ${massUnit}, wt%, mmol, meq).`);
    return rows.join('\n');
  };

  const editTotal = (v: number | undefined) => {
    if (v === undefined) return;
    const grams = toBase(v, massUnit);
    const r = rescaleToTotal(f, grams, massUnit);
    if (!r.ok) return onNotice(r.reason);
    apply(r.f);
    onNotice(rescaleNotice(r, `${v} ${massUnit}`));
  };

  const copyTable = async () => {
    const head = ['Material', `Mass (${massUnit})`, 'wt%', 'mmol', 'meq'];
    const rows = f.lines.map((_, i) => rowValues(i));
    if (ev) rows.push(['Total', fromBase(ev.totals.total, massUnit).toFixed(massDec), '100.000', '', '']);
    try {
      await navigator.clipboard.writeText([head, ...rows].map((r) => r.join('\t')).join('\n'));
      onNotice('Table copied — paste it into Excel or your lab notebook.');
    } catch {
      onNotice('The browser did not allow clipboard access.');
    }
  };

  const volText = (mL: number) => (mL >= 0.01 || mL === 0 ? mL.toFixed(3) : formatSig(mL, 3));
  const totalMeq = ev ? ev.lines.reduce((s, a) => s + Object.values(a.eq).reduce((x, e) => x + (e.A ?? 0) + (e.B ?? 0) + (e.poly ?? 0) + (e.cta ?? 0), 0), 0) * 1000 : 0;
  const conflictLines = new Set(status.conflictLineIds);
  const missingLines = new Set(status.missingLineIds);

  return (
    <div>
      <div className="recipe-grid-wrap relative overflow-x-auto">
        <table ref={tableRef} className="recipe-grid w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="recipe-grid-heading text-left text-xs font-medium text-slate-500">
              <th className="w-8 border-b border-slate-200 py-2 pl-2 font-medium">#</th>
              <th className="recipe-head-name border-b border-slate-200 px-2 py-2 font-medium">Material</th>
              {cols.role && <th className="border-b border-slate-200 px-2 py-2 font-medium">Role</th>}
              <th className="border-b border-slate-200 px-2 py-2 font-medium" title="Side of the reaction, or the role in the recipe">Part</th>
              {cols.M && <th className="border-b border-slate-200 px-2 py-2 text-right font-medium" title="Molar mass in g/mol">M</th>}
              {cols.ew && <th className="border-b border-slate-200 px-2 py-2 text-right font-medium" title="Equivalent weight in g/eq: grams of the material as supplied per mole of groups that react here. Purity, solids content and a stock solution are included.">EW</th>}
              {cols.f && <th className="border-b border-slate-200 px-2 py-2 text-right font-medium" title="Groups per molecule that react here">f</th>}
              <th className="recipe-head-mass whitespace-nowrap border-b border-slate-200 px-2 py-2 text-right font-medium">
                Mass{' '}
                <select
                  className="ml-0.5 rounded border-0 bg-transparent py-0 pr-5 pl-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                  value={massUnit}
                  onChange={(e) => setSettings({ massUnit: e.target.value as 'g' })}
                  aria-label="Mass unit"
                >
                  <option>mg</option>
                  <option>g</option>
                  <option>kg</option>
                </select>
              </th>
              {cols.volume && <th className="border-b border-slate-200 px-2 py-2 text-right font-medium">Vol. (mL)</th>}
              {cols.wt && <th className="border-b border-slate-200 px-2 py-2 text-right font-medium">wt%</th>}
              {cols.mmol && <th className="border-b border-slate-200 px-2 py-2 text-right font-medium">mmol</th>}
              {cols.meq && <th className="border-b border-slate-200 px-2 py-2 text-right font-medium" title="Reactive-site equivalents (mmol of reactive sites) in the selected reaction. Always calculated.">meq</th>}
              {cols.wtSolids && <th className="border-b border-slate-200 px-2 py-2 text-right font-medium">wt% solids</th>}
              {cols.molpct && <th className="border-b border-slate-200 px-2 py-2 text-right font-medium">mol% reactive</th>}
              <th className="recipe-head-actions w-16 whitespace-nowrap border-b border-slate-200 text-right font-normal">
                <span className="sr-only">Actions</span>
                <Popover button={<Columns3 size={15} />} className="icon-btn" align="right" panelClass="w-72" panelRole="dialog" label="Show columns">
                  <div className="px-2 py-1 text-xs font-semibold text-slate-500">Show columns</div>
                  {OPTIONAL_COLUMNS.map((c) => (
                    <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm font-normal normal-case text-slate-700 hover:bg-slate-50">
                      <input type="checkbox" checked={shown(c.id)} onChange={(e) => setSettings({ columns: { ...db.settings.columns, [c.id]: e.target.checked } })} />
                      {c.label}
                    </label>
                  ))}
                </Popover>
                <button className="icon-btn" onClick={copyTable} title="Copy table (tab-separated, for Excel or a notebook)" aria-label="Copy table">
                  <ClipboardCopy size={15} />
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {f.lines.map((l, i) => {
              const a = ev?.lines[i];
              const lc = res.solve.coefficients[i];
              const ent = entered[i];
              const tgt = targets[i];
              const conflict = conflictLines.has(l.id) || (res.solve.status === 'impossible' && (masses?.[i] ?? 0) < 0);
              const missing = missingLines.has(l.id);
              const own = f.constraints.find((c) => c.ownerLineId === l.id);
              const ownVal = (col: EditCol): number | undefined => {
                if (ent !== col || !own) return undefined;
                if (col === 'mass' && own.type === 'value') return fromBase(own.value, massUnit);
                if (col === 'mmol' && own.type === 'value') return own.value * 1000;
                if (col === 'volume' && own.type === 'value') return own.value;
                if (col === 'wt') return own.value;
                return undefined;
              };
              const stateFor = (col: EditCol): CellState => (conflict && ent === col ? 'conflict' : ent === col ? (own?.type === 'value' && own.fixed ? 'fixed' : 'entered') : conflict && col === 'mass' ? 'conflict' : missing && col === 'mass' ? 'missing' : 'calc');
              const massVal = masses ? fromBase(masses[i], massUnit) : ownVal('mass');
              const meq = a ? Object.values(a.eq).reduce((s, e) => s + (e.A ?? 0) + (e.B ?? 0) + (e.poly ?? 0) + (e.cta ?? 0), 0) * 1000 : undefined;
              const fs = lc
                ? Object.values(lc.rx)
                    .flatMap((rc) => [rc.fA, rc.fB, rc.fPoly, rc.fCta])
                    .filter((x): x is number => x !== undefined && x > 0)
                : [];
              const ews = lc
                ? Object.values(lc.rx)
                    .flatMap((rc) => [rc.eqA, rc.eqB, rc.eqPoly, rc.eqCta])
                    .filter((x): x is number => x !== undefined && x > 0)
                    .map((x) => 1 / x)
                : [];
              const part = materialPart(f, l, lc, reg);
              const setBy = ent ? (own?.type === 'value' && own.fixed ? 'fixed by you' : 'you entered') : tgt ? tgt.text : missing ? 'needs a value' : calculatedFrom(f, lc);
              const sub = [l.processingFate==='retained_liquid'?'retained liquid':l.processingFate==='removed'?'removed after processing':'', l.stock ? `stock ${l.stock.value} ${l.stock.basis === 'wt_percent' ? 'wt%' : l.stock.basis === 'g_per_L' ? 'g/L' : 'mol/L'}` : '', l.chemical.solidsContent !== undefined && l.chemical.solidsContent < 100 ? `${l.chemical.solidsContent} % solids` : '']
                .filter(Boolean)
                .join(' · ');
              const cell = (col: EditCol, display: string, raw: number | undefined, extra: { readOnly?: boolean; title?: string } = {}) => (
                <GridCell
                  id={`${i}:${col}`}
                  label={`${col} of ${l.chemical.name}`}
                  display={display}
                  raw={raw}
                  state={extra.readOnly ? 'disabled' : stateFor(col)}
                  readOnly={extra.readOnly}
                  title={extra.title ?? (ent === col ? 'Entered by you — clear the cell to let it be calculated' : tgt && !ent ? `Set by target: ${tgt.text}` : 'Calculated — type a value to enter it instead')}
                  placeholder={col === 'mass' && missing ? 'needs a value' : undefined}
                  onCommit={(v) => {
                    const replaced = v !== undefined && tgt && !ent ? tgt.text : undefined;
                    if (replaced && onConfirmReplace) {
                      const name = l.chemical.abbreviation || l.chemical.name;
                      onConfirmReplace(`${name}: entering ${v} (${COL_NAME[col]}) replaces the target “${replaced}”. The amount would then be fixed instead of calculated.`, () => apply(setOwn(l.id, col, v)));
                      return;
                    }
                    apply(setOwn(l.id, col, v));
                    if (replaced) onNotice(`${l.chemical.abbreviation || l.chemical.name}: the target “${replaced}” was replaced by the amount you typed. Ctrl+Z restores the target.`);
                  }}
                  onNav={(d) => focusCell(d === 'down' ? i + 1 : i - 1, col)}
                  onPasteColumn={(text) => (inSelCell(i, col) ? pasteBlock(rowLo, selCols()[0], text) : pasteBlock(i, col, text))}
                  onMoveRow={(d) => moveRow(i, d, col)}
                  onExtend={(d) => extend(i, d, col)}
                  onFocusCell={() => {
                    if (!extending.current) {
                      setSel(null);
                      anchor.current = { row: i, col };
                    }
                    extending.current = false;
                  }}
                  onCopyRange={copyRange}
                  onShiftClick={() => shiftClick(i, col)}
                  selected={inSelCell(i, col)}
                />
              );
              const volumeCell = (
                    <td data-mobile-label="Volume (mL)" className="border-b border-slate-100 px-1 py-0.5">
                      {lc?.mLPerGram === undefined
                        ? cell('volume', '—', undefined, { readOnly: true, title: 'Density unknown — add it in the material properties to use volumes' })
                        : cell('volume', a?.volume !== undefined ? volText(a.volume) : '—', a?.volume ?? ownVal('volume'))}
                    </td>
                                );
              return (
                <tr
                  key={l.id}
                  className={`group ${inSel(i) ? 'recipe-row-selected' : ''} ${subsystem && !(l.reactionIds ?? [f.reactions[0]?.id]).includes(subsystem) ? 'opacity-45' : ''}`}
                  aria-selected={inSel(i) || undefined}
                  data-subsystem-member={subsystem ? (l.reactionIds ?? [f.reactions[0]?.id]).includes(subsystem) || undefined : undefined}
                >
                  <td
                    className="recipe-cell-index cursor-default select-none border-b border-slate-100 py-1 pl-2 text-xs text-slate-500"
                    title="Shift+click to select rows for copying (Ctrl+C)"
                    onMouseDown={(e) => {
                      if (!e.shiftKey) return setSel({ a: i, b: i });
                      e.preventDefault();
                      setSel((s2) => ({ a: s2 ? s2.a : i, b: i }));
                      extending.current = true;
                      focusCell(i, 'mass');
                    }}
                  >
                    {i + 1}
                  </td>
                  <td className="recipe-cell-name border-b border-slate-100 px-2 py-1">
                    <div className="recipe-material-name min-w-0">
                      <button className="block max-w-full text-left font-semibold text-slate-900 hover:text-teal-700" onClick={() => onProperties(l.id)} title={`${l.chemical.name}: properties, stock solution and role`}>
                        {l.chemical.abbreviation || l.chemical.name}
                      </button>
                      <span className="recipe-material-full block text-[13px] leading-snug text-slate-600" title={l.chemical.name}>
                        {[l.chemical.abbreviation ? l.chemical.name : '', l.chemical.lot ? `Lot ${l.chemical.lot}` : '', sub].filter(Boolean).join(', ')}
                      </span>
                    </div>
                  </td>
                  {cols.role && (
                    <td data-mobile-label="Role" className="border-b border-slate-100 px-2 py-1">
                      <select className="rounded-md border-0 bg-transparent py-0.5 text-sm hover:bg-slate-100" value={l.role} onChange={(e) => apply({ ...f, lines: f.lines.map((x) => (x.id === l.id ? { ...x, role: e.target.value as Role, processingFate: ['solvent','additive'].includes(e.target.value) ? x.processingFate : undefined } : x)) })} aria-label="Role">
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {roleLabel(r)}
                          </option>
                        ))}
                      </select>
                    </td>
                  )}
                  <td data-mobile-label="Part" className="recipe-cell-part border-b border-slate-100 px-2 py-1">
                    <span className={`tag tag-${part.tone}`} title={part.title} data-material-part>{part.text}</span>
                  </td>
                  {cols.M && (
                    <td data-mobile-label="M (g/mol)" className="recipe-readonly num border-b border-slate-100 px-2 py-1 text-right text-slate-600">
                      {lc?.molarMass !== undefined ? formatSig(lc.molarMass, 5) : <span className="text-slate-500" title="Molar mass not entered">—</span>}
                    </td>
                  )}
                  {cols.ew && <td data-mobile-label="EW (g/eq)" className="recipe-readonly num border-b border-slate-100 px-2 py-1 text-right text-slate-600">{ews.length ? ews.map((x) => formatSig(x, 4)).join(' / ') : '—'}</td>}
                  {cols.f && <td data-mobile-label="Functionality" className="recipe-readonly num border-b border-slate-100 px-2 py-1 text-right text-slate-600">{fs.length ? fs.map((x) => formatSig(x, 3)).join(' + ') : '—'}</td>}
                  <td data-mobile-label={`Mass (${massUnit})`} className="recipe-cell-mass border-b border-slate-100 px-1 py-0.5">
                    <div className="flex items-center">
                      {cell('mass', massVal !== undefined ? massVal.toFixed(massDec) : missing ? '' : '—', massVal)}
                      {own?.type === 'value' && ent ? (
                        <button
                          className={`ml-0.5 ${own.fixed ? 'text-[var(--color-warm-ink)] hover:text-slate-900' : 'text-slate-500 opacity-0 hover:text-teal-700 focus:opacity-100 group-hover:opacity-100'}`}
                          title={own.fixed ? 'Fixed: kept exactly when the batch size changes. Click to let it scale with the batch.' : 'Entered amount: scales with the batch size. Click to keep it fixed.'}
                          aria-label={`${own.fixed ? 'Unfix' : 'Fix'} ${l.chemical.name}`}
                          aria-pressed={!!own.fixed}
                          onClick={() => apply({ ...f, constraints: f.constraints.map((c) => (c.id === own.id ? { ...c, fixed: !own.fixed || undefined } : c)) })}
                        >
                          {own.fixed ? <Lock size={13} /> : <LockOpen size={13} />}
                        </button>
                      ) : (
                        <button
                          className="ml-0.5 text-slate-500 opacity-0 hover:text-teal-700 focus:opacity-100 group-hover:opacity-100 disabled:!opacity-0"
                          title="Fix this amount at its current value (kept when the batch size changes)"
                          aria-label={`Fix ${l.chemical.name}`}
                          disabled={!masses || res.solve.status !== 'solved'}
                          onClick={() => {
                            if (!masses) return;
                            apply({ ...f, constraints: [...f.constraints.filter((c) => c.ownerLineId !== l.id), { ...C.fixedMass(l.id, masses[i], massUnit), fixed: true }] });
                            if (tgt) onNotice(`${l.chemical.abbreviation || l.chemical.name} fixed at ${fromBase(masses[i], massUnit).toFixed(massDec)} ${massUnit}; it replaces the target “${tgt.text}”. Ctrl+Z restores the target.`);
                          }}
                        >
                          <LockOpen size={13} />
                        </button>
                      )}
                    </div>
                    <button className={`recipe-set-by ${conflict ? 'text-red-700' : missing ? 'text-amber-800' : 'text-slate-600'}`} onClick={() => onTarget(l.id)} title={`${own && !ent ? describeConstraint(own, f) : 'How this amount is set'}. Click to change it.`} aria-label={`How the amount of ${l.chemical.name} is set: ${setBy}`} data-row-state>
                      {setBy}
                    </button>
                  </td>
                  {cols.volume && volumeCell}
                  {cols.wt && <td data-mobile-label="wt% of total" className="border-b border-slate-100 px-1 py-0.5">{cell('wt', a ? a.wtPercentTotal.toFixed(2) : ownVal('wt') !== undefined ? ownVal('wt')!.toFixed(2) : '—', a ? a.wtPercentTotal : ownVal('wt'))}</td>}
                  {cols.mmol && (
                    <td data-mobile-label="Amount (mmol)" className="border-b border-slate-100 px-1 py-0.5">
                      {lc?.molPerGram === undefined
                        ? cell('mmol', '—', undefined, { readOnly: true, title: 'Molar mass unknown — add it in the material properties to use moles' })
                        : cell('mmol', a?.moles !== undefined ? formatSig(a.moles * 1000, sig) : ownVal('mmol') !== undefined ? formatSig(ownVal('mmol')!, sig) : '—', a?.moles !== undefined ? a.moles * 1000 : ownVal('mmol'))}
                    </td>
                  )}
                  {cols.meq && <td data-mobile-label="Reactive meq" className="recipe-readonly num border-b border-slate-100 px-2 py-1 text-right text-slate-600">{meq ? formatSig(meq, sig) : '—'}</td>}
                  {cols.wtSolids && <td data-mobile-label="wt% solids" className="recipe-readonly num border-b border-slate-100 px-2 py-1 text-right text-slate-600">{a?.wtPercentSolids !== undefined ? a.wtPercentSolids.toFixed(2) : '—'}</td>}
                  {cols.molpct && <td data-mobile-label="mol% reactive" className="recipe-readonly num border-b border-slate-100 px-2 py-1 text-right text-slate-600">{a?.molPercentReactive !== undefined ? a.molPercentReactive.toFixed(2) : '—'}</td>}
                  <td className="recipe-cell-actions border-b border-slate-100 py-1 pr-1 text-right">
                    <Popover button={<MoreHorizontal size={16} />} label={`Actions for ${l.chemical.name}`} align="right" className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700" panelClass="w-60">
                      {(close) => (
                        <>
                          <MenuItem onClick={() => (close(), onTarget(l.id))}>
                            <Target size={14} /> Set target…
                          </MenuItem>
                          <MenuItem onClick={() => (close(), onProperties(l.id))}>
                            <Settings2 size={14} /> Properties, stock solution…
                          </MenuItem>
                          <MenuItem onClick={() => (close(), setReplacing(l.id))}>
                            <Replace size={14} /> Replace with another material…
                          </MenuItem>
                          <div className="my-1 border-t border-slate-100" />
                          <div className="px-2.5 pt-1 text-xs text-slate-500">Role</div>
                          {ROLES.map((r) => (
                            <MenuItem key={r} onClick={() => (close(), apply({ ...f, lines: f.lines.map((x) => (x.id === l.id ? { ...x, role: r, processingFate: ['solvent','additive'].includes(r) ? x.processingFate : undefined } : x)) }))}>
                              <span className="w-3.5">{l.role === r && <Check size={14} />}</span>
                              {roleLabel(r)}
                            </MenuItem>
                          ))}
                          <div className="my-1 border-t border-slate-100" />
                          <MenuItem disabled={i === 0} onClick={() => (close(), moveRow(i, -1))}>
                            <ArrowUp size={14} /> Move up <span className="ml-auto text-xs text-slate-500">Alt+↑</span>
                          </MenuItem>
                          <MenuItem disabled={i === f.lines.length - 1} onClick={() => (close(), moveRow(i, 1))}>
                            <ArrowDown size={14} /> Move down <span className="ml-auto text-xs text-slate-500">Alt+↓</span>
                          </MenuItem>
                          <MenuItem danger onClick={() => (close(), removeLine(l.id))}>
                            <Trash2 size={14} /> Remove
                          </MenuItem>
                        </>
                      )}
                    </Popover>
                  </td>
                </tr>
              );
            })}
            <tr className="recipe-add-row">
              <td className="recipe-cell-index py-1.5 pl-2 text-slate-300">
                <Plus size={14} />
              </td>
              <td className="py-2 px-1" colSpan={20}>
                <div className="flex max-w-2xl items-center gap-2"><div className="min-w-0 flex-1"><AddMaterial
                  inputRef={addRef}
                  exclude={f.lines.map((l) => l.libraryId).filter(Boolean) as string[]}
                  onPick={(chem) => {
                    apply({ ...f, lines: [...f.lines, newLine(chem)] });
                    if (f.lines.some((x) => x.libraryId && x.libraryId === chem.id)) onNotice(`${chem.abbreviation || chem.name} is now listed twice. That is allowed (e.g. two additions), but check it is intended.`);
                  }}
                  onCreate={onCreateMaterial}
                  onPasteRows={addRows}
                /></div>
                {onBrowse && <button className="btn" onClick={onBrowse}><Plus size={15} /> Add a material</button>}</div>
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr className="recipe-grid-total text-sm">
              <td className="border-t border-slate-300 py-2" />
              <td className="recipe-total-label border-t border-slate-300 px-2 py-2 font-semibold text-slate-900">Total</td>
              {cols.role && <td className="border-t border-slate-300" />}
              <td className="border-t border-slate-300" />
              {cols.M && <td className="border-t border-slate-300" />}
              {cols.ew && <td className="border-t border-slate-300" />}
              {cols.f && <td className="border-t border-slate-300" />}
              <td data-mobile-label={`Mass (${massUnit})`} className="recipe-total-mass border-t border-slate-300 px-1 py-1">
                <div className="flex items-center">
                  <GridCell
                    id="total:mass"
                    label="Total mass"
                    display={ev ? fromBase(ev.totals.total, massUnit).toFixed(massDec) : ''}
                    raw={ev ? fromBase(ev.totals.total, massUnit) : undefined}
                    state={f.constraints.some((c) => !c.ownerLineId && c.type === 'value' && c.target.type === 'basis' && c.target.basis === 'total') ? 'entered' : 'calc'}
                    placeholder="batch"
                    title="Type a total to set or change the batch size"
                    onCommit={editTotal}
                    onNav={() => undefined}
                  />
                  <span className="w-[17px]" />
                </div>
              </td>
              {cols.volume && <td data-mobile-label="Volume" className="recipe-total-extra num border-t border-slate-300 px-2 py-2 text-right">{ev?.totals.volume !== undefined ? volText(ev.totals.volume) : ''}</td>}
              {cols.wt && <td data-mobile-label="wt% of total" className="recipe-total-extra num border-t border-slate-300 px-2 py-2 text-right font-semibold">{ev ? '100.00' : ''}</td>}
              {cols.mmol && <td className="border-t border-slate-300" />}
              {cols.meq && <td data-mobile-label="Reactive meq" className="recipe-total-extra num border-t border-slate-300 px-2 py-2 text-right font-semibold">{ev && totalMeq > 0 ? formatSig(totalMeq, sig) : ''}</td>}
              {cols.wtSolids && <td className="border-t border-slate-300" />}
              {cols.molpct && <td className="border-t border-slate-300" />}
              <td className="border-t border-slate-300" />
            </tr>
          </tfoot>
        </table>
      </div>
      {pastePreview && (
        <PastePreview
          info={buildPaste(pastePreview.r0, pastePreview.col, pastePreview.text, pastePreview.prefer)}
          current={res.solve.status === 'solved'}
          prefer={pastePreview.prefer}
          colName={COL_NAME}
          onPrefer={(c) => setPastePreview({ ...pastePreview, prefer: c })}
          onCancel={() => setPastePreview(null)}
          onApply={() => {
            applyPaste(pastePreview.r0, pastePreview.col, pastePreview.text, pastePreview.prefer);
            setPastePreview(null);
          }}
        />
      )}
      {replacing && (
        <Modal title={`Replace ${f.lines.find((x) => x.id === replacing)?.chemical.name ?? ''}`} onClose={() => setReplacing(null)}>
          <p className="mb-3 text-sm text-slate-600">The row keeps its position, role and amount or target; only the material changes. Useful for substitutions (e.g. one diamine for another).</p>
          <AddMaterial inputRef={{ current: null }} exclude={[]} onPick={(c) => replaceLine(replacing, c)} placeholder="Search the library…" label="Replacement material" autoFocus />
        </Modal>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500" data-cell-legend>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-5 rounded-sm border border-slate-300 bg-white shadow-[inset_3px_0_0_var(--color-primary)]" /> you entered
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-5 rounded-sm border border-[var(--color-warm)] bg-[var(--color-warm-soft)] shadow-[inset_3px_0_0_var(--color-warm)]" />
          <Lock size={11} className="text-[var(--color-warm-ink)]" /> fixed (kept when the batch changes)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-5 border-b border-dotted border-slate-500" /> calculated, you can type a value instead
        </span>
        <span className="flex items-center gap-1.5">
          <span className="recipe-readonly inline-block h-3.5 w-5 rounded-sm border border-slate-200" /> always calculated
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-5 rounded-sm border border-dashed border-amber-500 bg-amber-50" /> needs a value
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-5 rounded-sm border border-red-400 bg-red-50" /> conflict
        </span>
        <details className="ml-auto"><summary className="cursor-pointer font-medium text-teal-800">Keyboard &amp; Excel shortcuts</summary><p className="mt-1 max-w-md leading-relaxed">Enter/↑↓ move · Shift+click or Shift+↑↓ select · Ctrl+C copy · paste from Excel · Alt+↑↓ reorder · Ctrl+Z undo</p></details>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------

function AddMaterial({
  inputRef,
  exclude,
  onPick,
  onCreate,
  onPasteRows,
  placeholder,
  autoFocus,
  label = 'Add material',
}: {
  label?: string;
  inputRef: RefObject<HTMLInputElement | null>;
  exclude: string[];
  onPick: (c: Chemical) => void;
  onCreate?: (name: string) => void;
  onPasteRows?: (text: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const { db } = useStore();
  const reg = useMemo(() => groupRegistry(db.customGroups), [db.customGroups]);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const closing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const listId = useId();
  const favs = db.settings.favorites ?? [];
  const recent = useMemo(() => {
    const ids: string[] = [];
    for (const f of [...db.formulations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
      for (const l of f.lines) if (l.libraryId && !ids.includes(l.libraryId)) ids.push(l.libraryId);
    return ids;
  }, [db.formulations]);
  const byId = (id: string) => db.library.find((c) => c.id === id);
  type Item = { chem?: Chemical; create?: string; section?: string };
  const items: Item[] = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) {
      const fav = favs.map(byId).filter((c): c is Chemical => !!c);
      const rec = recent
        .filter((id) => !favs.includes(id) && !exclude.includes(id))
        .map(byId)
        .filter((c): c is Chemical => !!c)
        .slice(0, 6);
      return [...fav.map((chem, k) => ({ chem, section: k === 0 ? 'Favourites' : undefined })), ...rec.map((chem, k) => ({ chem, section: k === 0 ? 'Recently used' : undefined }))];
    }
    const score = (c: Chemical) => {
      const fields = [c.abbreviation, c.name, c.cas, c.formula, catLabel(c.category),c.supplier,c.lot].map((x) => x?.toLowerCase() ?? '');
      if (fields.slice(0, 3).some((x) => x === s)) return 0;
      if (fields.slice(0, 2).some((x) => x.startsWith(s))) return 1;
      if (fields.some((x) => x.includes(s))) return 2;
      return 9;
    };
    const hits = db.library
      .map((c) => [c, score(c)] as const)
      .filter(([, k]) => k < 9)
      .sort((a, b) => a[1] - b[1] || a[0].name.localeCompare(b[0].name))
      .slice(0, 10)
      .map(([chem]) => ({ chem }));
    return onCreate ? [...hits, { create: q.trim() }] : hits;
  }, [q, db.library, favs, recent, exclude]);

  const pick = (it: Item) => {
    if (it.chem) onPick(it.chem);
    else if (it.create !== undefined) onCreate?.(it.create);
    setQ('');
    setActive(0);
  };

  return (
    <div className="relative max-w-xl">
      <input
        ref={inputRef}
        className="h-8 w-full rounded-md border border-dashed border-teal-300 bg-teal-50/50 px-2.5 text-sm placeholder:text-teal-800 hover:border-slate-400 focus:border-solid focus:border-teal-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20"
        placeholder={placeholder ?? 'Type a name, or paste rows from Excel'}
        autoFocus={autoFocus}
        aria-label={label}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open && items.length > 0}
        aria-controls={open && items.length > 0 ? listId : undefined}
        aria-activedescendant={open && items[active] ? `${listId}-${active}` : undefined}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => {
          clearTimeout(closing.current); // back in the field: the list belongs to it again
          setOpen(true);
        }}
        onBlur={() => {
          clearTimeout(closing.current);
          closing.current = setTimeout(() => setOpen(false), 150);
        }}
        onPaste={(e) => {
          const t = e.clipboardData.getData('text');
          if (onPasteRows && /\n|\t/.test(t.trim())) {
            e.preventDefault();
            onPasteRows?.(t);
            setOpen(false);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(a + 1, items.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter' && items[active] && (q.trim() || items[active].chem)) {
            e.preventDefault();
            pick(items[active]);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      {open && items.length > 0 && (
        <div role="listbox" id={listId} aria-label={label} className="absolute z-40 mt-1 max-h-80 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
          {items.map((it, k) => (
            <div key={it.chem?.id ?? 'create'}>
              {it.section && <div className="px-2.5 pb-0.5 pt-1.5 text-xs font-medium text-slate-500">{it.section}</div>}
              <button
                type="button"
                id={`${listId}-${k}`}
                tabIndex={-1}
                role="option"
                aria-selected={k === active}
                className={`flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-sm ${k === active ? 'bg-teal-50' : 'hover:bg-slate-50'}`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(k)}
                onClick={() => pick(it)}
              >
                {it.chem ? (
                  <>
                    <span className="min-w-0 truncate">
                      {favs.includes(it.chem.id) && <Star size={12} className="mr-1 inline fill-amber-400 text-amber-400" />}
                      <span className="font-medium">{it.chem.abbreviation ?? it.chem.name}</span>
                      {it.chem.abbreviation && <span className="text-slate-500"> — {it.chem.name}</span>}
                    </span>
                    <span className="shrink-0 text-right text-xs text-slate-500">
                      {[it.chem.mn ? `Mn ${formatSig(it.chem.mn, 4)}` : it.chem.mw ? `M ${formatSig(it.chem.mw, 5)}` : 'M unknown', groupSummary(it.chem, reg) || catLabel(it.chem.category)].join(' · ')}
                    </span>
                  </>
                ) : (
                  <span className="text-teal-800">
                    <Plus size={13} className="mr-1 inline" />
                    Create new material “{it.create}”…
                  </span>
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PastePreview({
  info,
  prefer,
  colName,
  onPrefer,
  onCancel,
  onApply,
}: {
  info: { g: Formulation; plan: ReturnType<typeof planBlockPaste>; n: number; beyond: number; changes: { name: string; before: string; after: string; risky: boolean }[] };
  current: boolean;
  prefer?: EditCol;
  colName: Record<EditCol, string>;
  onPrefer: (c: EditCol) => void;
  onCancel: () => void;
  onApply: () => void;
}) {
  const after = useMemo(() => {
    const r = calculate(info.g);
    return friendlyStatus(info.g, r);
  }, [info.g]);
  const dep = info.plan.dependentRows > 0 && info.plan.columns.length > 1;
  const chosen = (prefer ?? info.plan.columns[0]) as EditCol;
  return (
    <Modal title="Check the paste before applying it" onClose={onCancel} wide>
      <div className="space-y-4 text-sm">
        <p className="text-slate-600">
          {info.plan.rows} row{info.plan.rows === 1 ? '' : 's'} × {Math.max(1, info.plan.columns.length)} column{info.plan.columns.length === 1 ? '' : 's'} ({info.plan.columns.map((c) => colName[c as EditCol]).join(', ')}). Nothing has been changed yet.
        </p>
        {dep && (
          <fieldset className="rounded-md bg-amber-50 p-3 text-amber-900">
            <legend className="sr-only">Column to use</legend>
            <p className="mb-2">
              {info.plan.columns.map((c) => colName[c as EditCol]).join(' and ')} describe the same amount of a material, so only one can be entered per material — the others follow from it. Use:
            </p>
            <div className="flex flex-wrap gap-4">
              {info.plan.columns.map((c) => (
                <label key={c} className="flex items-center gap-1.5">
                  <input type="radio" name="paste-col" checked={chosen === c} onChange={() => onPrefer(c as EditCol)} /> {colName[c as EditCol]}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <table className="w-full text-left">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className="py-1 font-medium">Material</th>
              <th className="py-1 font-medium">Now</th>
              <th className="py-1 font-medium">After paste</th>
            </tr>
          </thead>
          <tbody>
            {info.changes.map((c, k) => (
              <tr key={k} className="border-t border-slate-100">
                <td className="py-1 font-medium">{c.name}</td>
                <td className={`py-1 ${c.risky ? 'text-amber-800' : 'text-slate-600'}`}>{c.before}</td>
                <td className="num py-1">{c.after}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {info.changes.some((c) => c.risky) && <p className="text-amber-800">Highlighted rows lose their current target or entry.</p>}
        {(info.beyond > 0 || info.plan.invalid > 0) && (
          <p className="text-slate-600">
            {info.beyond > 0 && `${info.beyond} row${info.beyond === 1 ? '' : 's'} below the last material will be skipped. `}
            {info.plan.invalid > 0 && `${info.plan.invalid} non-numeric or negative cell${info.plan.invalid === 1 ? '' : 's'} will be skipped.`}
          </p>
        )}
        <div className={`rounded-md p-3 ${after.tone === 'ok' ? 'bg-emerald-50 text-emerald-900' : after.tone === 'error' ? 'bg-red-50 text-red-900' : 'bg-amber-50 text-amber-900'}`}>
          <span className="font-medium">Result after the paste: </span>
          {after.title}
          {after.tone === 'error' && ' You can still apply it and then remove a target, or cancel.'}
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn-primary" onClick={onApply}>
            Apply paste
          </button>
        </div>
      </div>
    </Modal>
  );
}
