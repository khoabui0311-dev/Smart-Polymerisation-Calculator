import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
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
  displayDecimals,
  onDraft,
}: {
  value: number | undefined;
  onCommit: (v: number | undefined) => void;
  placeholder?: string;
  className?: string;
  min?: number;
  ariaLabel?: string;
  autoFocus?: boolean;
  step?: string;
  /** Format calculated values without changing their underlying precision. */
  displayDecimals?: number;
  /**
   * Called while typing with the number so far (undefined if empty or not valid) and the text. For fields whose effect is
   * shown next to a button: nothing is left to change, and so nothing moves, when a click on that button leaves the field.
   */
  onDraft?: (v: number | undefined, text: string) => void;
}) {
  const display = value === undefined || Number.isNaN(value) ? '' : displayDecimals === undefined || !Number.isFinite(value) ? String(value) : value !== 0 && Math.abs(value) < 0.5 * 10**(-displayDecimals) ? value.toExponential(displayDecimals) : value.toFixed(displayDecimals);
  const [text, setText] = useState(display);
  const [invalid, setInvalid] = useState(false);
  const focused = useRef(false);
  const before = useRef<number | undefined>(undefined);
  const discard = useRef(false);
  const drafted = (t0: string) => {
    if (!onDraft) return;
    const t = t0.trim().replace(',', '.');
    const v = t === '' ? undefined : Number(t);
    onDraft(v === undefined || !Number.isFinite(v) || (min !== undefined && v < min) ? undefined : v, t0);
  };
  useEffect(() => {
    if (!focused.current) setText(display);
  }, [display]);
  const commit = () => {
    const t = text.trim().replace(',', '.');
    if (t === display) { setInvalid(false); return; } // untouched rounded display must not rescale the recipe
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
    if (v === value) return;
    onCommit(v);
    setText(display); // a refused value does not stay in the field; an accepted one arrives as the new `value`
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
        before.current = value;
        e.target.select();
      }}
      onChange={(e) => {
        setText(e.target.value);
        drafted(e.target.value);
      }}
      onBlur={() => {
        focused.current = false;
        if (discard.current) discard.current = false;
        else commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); // leaving the field commits, once
        if (e.key === 'Escape') {
          const back = onDraft ? (before.current === undefined ? '' : String(before.current)) : display;
          setText(back);
          setInvalid(false);
          drafted(back);
          discard.current = true; // what was typed is dropped, not stored on leaving
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

export function TextField({ value, onCommit, placeholder, className = 'field', ariaLabel, autoFocus, id }: { value: string | undefined; onCommit: (v: string) => void; placeholder?: string; className?: string; ariaLabel?: string; autoFocus?: boolean; id?: string }) {
  const [text, setText] = useState(value ?? '');
  useEffect(() => setText(value ?? ''), [value]);
  return (
    <input
      id={id}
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

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({ title, onClose, children, wide, footer }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Taken on the first render: a field with autoFocus has the focus before effects run.
  const opener = useRef(document.activeElement as HTMLElement | null);
  useEffect(() => {
    const before = opener.current;
    // Move focus into the dialog unless a field inside already took it (autoFocus).
    if (box.current && !box.current.contains(document.activeElement)) {
      const first = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].find((el) => el.getAttribute('aria-label') !== 'Close');
      (first ?? box.current).focus();
    }
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // a menu or listbox inside the dialog closes first
        if (box.current?.querySelector('[role="menu"], [role="listbox"]')) return;
        closeRef.current();
      }
      if (e.key === 'Tab' && box.current) {
        // keep keyboard focus inside the dialog
        const els = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
        if (!els.length) return;
        const first = els[0];
        const last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', k);
    return () => {
      window.removeEventListener('keydown', k);
      if (before && document.contains(before)) before.focus();
    };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 pt-[6vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`card w-full ${wide ? 'max-w-4xl' : 'max-w-xl'} flex max-h-[88vh] flex-col outline-none`}>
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
const KIND_LABEL: Record<ResultKind, string> = { exact: 'Exact', theoretical: 'Ideal theory', empirical: 'Empirical', unknown: 'Needs experiment' };
export const KIND_HELP: Record<ResultKind, string> = {
  exact: 'Exact: arithmetic on the entered quantities and properties — no model.',
  theoretical: 'Ideal theory: prediction of an idealised model under its stated assumptions; not a measured property. Real systems can deviate in either direction.',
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
  panelRole = 'menu',
}: {
  button: ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: 'left' | 'right';
  className?: string;
  label?: string;
  panelClass?: string;
  /** "menu" for lists of actions (arrow-key navigation), "dialog" for small forms such as checkboxes. */
  panelRole?: 'menu' | 'dialog';
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const items = () => [...(panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled]), [role="menu"] input, [role="dialog"] input') ?? [])];
    const frame = requestAnimationFrame(() => (items()[0] ?? panel.current?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true }));
    const down = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!ref.current?.contains(target) && !panel.current?.contains(target)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        btn.current?.focus();
      }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && panel.current?.contains(document.activeElement)) {
        const list = items();
        const k = list.indexOf(document.activeElement as HTMLElement);
        if (k < 0 || (document.activeElement as HTMLElement).tagName === 'INPUT' && (document.activeElement as HTMLInputElement).type !== 'checkbox') return;
        e.preventDefault();
        list[(k + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
      }
    };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);
  const close = () => setOpen(false);
  // Portal to the document body: overflow containers and sticky headers cannot clip menus.
  // Reposition on outer scrolling instead of closing during keyboard or pointer navigation.
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number } | null>(null);
  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    const position = () => {
      if (!btn.current || !panel.current) return;
      const r = btn.current.getBoundingClientRect();
      const margin = 8;
      const bottom = window.innerHeight - (window.matchMedia('(max-width: 639px)').matches ? 70 : margin);
      const width = Math.min(panel.current.offsetWidth, window.innerWidth - 2 * margin);
      const height = panel.current.scrollHeight + 2;
      const below = bottom - r.bottom - 4;
      const above = r.top - margin - 4;
      const up = height > below && above > below;
      const maxHeight = Math.max(40, up ? above : below);
      const top = up ? Math.max(margin, r.top - 4 - Math.min(height, maxHeight)) : Math.max(margin, Math.min(r.bottom + 4, bottom - Math.min(height, maxHeight)));
      const left = Math.max(margin, Math.min(align === 'right' ? r.right - width : r.left, window.innerWidth - width - margin));
      setPos(old => old && old.top === top && old.left === left && old.maxHeight === maxHeight ? old : { top, left, maxHeight });
    };
    position();
    const onScroll = (e: Event) => {
      if (panel.current && e.target instanceof Node && panel.current.contains(e.target)) return;
      position();
    };
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', position);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', position);
    };
  }, [open, align]);
  return (
    <div className="relative inline-block" ref={ref}>
      <button ref={btn} type="button" className={className} onClick={() => setOpen(!open)} aria-haspopup={panelRole} aria-expanded={open} aria-label={label} title={label}>
        {button}
      </button>
      {open && createPortal(
        <div
          ref={panel}
          role={panelRole}
          aria-label={label}
          style={pos ? { position: 'fixed', top: pos.top, left: pos.left, maxHeight: pos.maxHeight } : { position: 'fixed', visibility: 'hidden', top: 0, left: 0 }}
          className={`z-[70] max-h-[80vh] max-w-[calc(100vw-16px)] overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg ${panelClass}`}
        >
          {typeof children === 'function' ? children(close) : children}
        </div>, document.body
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
