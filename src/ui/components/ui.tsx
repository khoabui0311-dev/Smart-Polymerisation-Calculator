import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X, ChevronDown, ChevronRight, Info } from 'lucide-react';
import type { ResultKind } from '../../engine';

/**
 * Numeric input that keeps the raw text while typing and commits a parsed number on blur/Enter.
 * Empty input commits `undefined` (unknown) — never 0.
 */
export function NumberField({
  value,
  onCommit,
  placeholder,
  className = 'field',
  min,
  ariaLabel,
  autoFocus,
  step,
}: {
  value: number | undefined;
  onCommit: (v: number | undefined) => void;
  placeholder?: string;
  className?: string;
  min?: number;
  ariaLabel?: string;
  autoFocus?: boolean;
  step?: string;
}) {
  const [text, setText] = useState(value === undefined || Number.isNaN(value) ? '' : String(value));
  const [invalid, setInvalid] = useState(false);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value === undefined || Number.isNaN(value) ? '' : String(value));
  }, [value]);
  const commit = () => {
    const t = text.trim().replace(',', '.');
    if (t === '') {
      setInvalid(false);
      if (value !== undefined) onCommit(undefined);
      return;
    }
    const v = Number(t);
    if (!Number.isFinite(v) || (min !== undefined && v < min)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (v !== value) onCommit(v);
  };
  return (
    <input
      inputMode="decimal"
      aria-label={ariaLabel}
      aria-invalid={invalid}
      autoFocus={autoFocus}
      step={step}
      className={`${className} num ${invalid ? 'border-red-500 bg-red-50' : ''}`}
      value={text}
      placeholder={placeholder ?? 'unknown'}
      onFocus={(e) => {
        focused.current = true;
        e.target.select();
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        focused.current = false;
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit();
          (e.target as HTMLInputElement).blur();
        }
        if (e.key === 'Escape') {
          setText(value === undefined ? '' : String(value));
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

export function TextField({ value, onCommit, placeholder, className = 'field', ariaLabel, autoFocus }: { value: string | undefined; onCommit: (v: string) => void; placeholder?: string; className?: string; ariaLabel?: string; autoFocus?: boolean }) {
  const [text, setText] = useState(value ?? '');
  useEffect(() => setText(value ?? ''), [value]);
  return (
    <input
      aria-label={ariaLabel}
      autoFocus={autoFocus}
      className={className}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== (value ?? '') && onCommit(text)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

export function Modal({ title, onClose, children, wide, footer }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 pt-[6vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`card w-full ${wide ? 'max-w-4xl' : 'max-w-xl'} flex max-h-[88vh] flex-col`}>
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
          <h2 className="text-base font-semibold text-slate-800">{title}</h2>
          <button className="btn-ghost" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto px-4 py-3">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-2.5">{footer}</div>}
      </div>
    </div>
  );
}

const KIND_STYLE: Record<ResultKind, string> = {
  exact: 'bg-slate-100 text-slate-700 ring-slate-300',
  theoretical: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  empirical: 'bg-amber-50 text-amber-800 ring-amber-200',
  unknown: 'bg-rose-50 text-rose-700 ring-rose-200',
};
const KIND_LABEL: Record<ResultKind, string> = { exact: 'Exact', theoretical: 'Theory', empirical: 'Empirical', unknown: 'Needs experiment' };
export const KIND_HELP: Record<ResultKind, string> = {
  exact: 'Exact: arithmetic on the entered quantities and properties — no model.',
  theoretical: 'Theoretical: prediction of an idealized model under its stated assumptions; not a measured property.',
  empirical: 'Empirical: depends on user-supplied empirical parameters (e.g. reactivity ratios).',
  unknown: 'Cannot be predicted from the formulation; requires experimental investigation.',
};

export function KindBadge({ kind }: { kind: ResultKind }) {
  return (
    <span title={KIND_HELP[kind]} className={`inline-flex shrink-0 items-center rounded px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${KIND_STYLE[kind]}`}>
      {KIND_LABEL[kind]}
    </span>
  );
}

export function Collapsible({ title, children, defaultOpen = true, right }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean; right?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-slate-200 last:border-b-0">
      <div className="flex items-center justify-between">
        <button className="flex flex-1 items-center gap-1 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600 hover:text-slate-900" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          {title}
        </button>
        {right && <div className="pr-2">{right}</div>}
      </div>
      {open && <div className="px-3 pb-3">{children}</div>}
    </div>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return (
    <p className="mt-1 flex gap-1 text-xs text-slate-500">
      <Info size={13} className="mt-px shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{children}</div>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Button that toggles a small floating panel; closes on outside click or Escape. */
export function Popover({
  button,
  children,
  align = 'left',
  className = 'btn-ghost',
  label,
  panelClass = 'w-64',
}: {
  button: ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: 'left' | 'right';
  className?: string;
  label?: string;
  panelClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  const close = () => setOpen(false);
  return (
    <div className="relative inline-block" ref={ref}>
      <button type="button" className={className} onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label}>
        {button}
      </button>
      {open && (
        <div role="menu" className={`absolute z-40 mt-1 rounded-lg border border-slate-200 bg-white p-1 shadow-lg ${align === 'right' ? 'right-0' : 'left-0'} ${panelClass}`}>
          {typeof children === 'function' ? children(close) : children}
        </div>
      )}
    </div>
  );
}

export function MenuItem({ children, onClick, danger, disabled }: { children: ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm disabled:opacity-40 ${danger ? 'text-red-700 hover:bg-red-50' : 'text-slate-700 hover:bg-slate-100'}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
