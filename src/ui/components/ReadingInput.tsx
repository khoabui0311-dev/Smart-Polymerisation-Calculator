import { forwardRef, useId, useImperativeHandle, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { parseReading, type Reading } from '../readings';

/**
 * One reading of a lab record. Leaving the field (or Enter) saves a valid reading. Anything else is not saved:
 * the text stays, marked, next to the reading that is still recorded, and `onUnsaved` tells the view about it.
 */
export const ReadingInput = forwardRef<HTMLInputElement, {
  /** Saved reading, in `unit`. */
  value: number | undefined;
  unit: string;
  /** Text that could not be saved, if any. */
  unsaved?: string;
  onUnsaved: (text: string | undefined) => void;
  onCommit: (v: number | undefined) => void;
  onNext?: () => void;
  /** The text while it is being typed; undefined once it was saved or taken back. */
  onText?: (text: string | undefined) => void;
  ariaLabel: string;
  className: string;
  readOnly?: boolean;
  placeholder?: string;
  /** Why a value that was read cannot be saved here (for example too large once converted to g). */
  problemWith?: (v: number | undefined) => string | undefined;
  /** Shown right after the field, before a message. */
  suffix?: ReactNode;
}>(function ReadingInput({ value, unit, unsaved, onUnsaved, onCommit, onNext, onText, ariaLabel, className, readOnly, placeholder, problemWith, suffix }, ref) {
  const el = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => el.current!);
  const errorId = useId();
  // Typed but not committed. The ref holds the current text for a commit in the same event as a key press.
  const [text, setText] = useState<string>();
  const typed = useRef<string>(undefined);
  const type = (t: string | undefined) => {
    typed.current = t;
    setText(t);
    onText?.(t);
  };
  const saved = value === undefined ? '' : String(+value.toPrecision(10));
  const read = (t: string): Reading => {
    const r = parseReading(t);
    const reason = r.ok ? problemWith?.(r.value) : undefined;
    return reason ? { ok: false, reason } : r;
  };
  const commit = (): boolean => {
    const t = typed.current;
    if (t === undefined) return unsaved === undefined; // untouched: a rounded display never overwrites the reading
    const r = read(t);
    type(undefined);
    if (!r.ok) {
      onUnsaved(t);
      return false;
    }
    if (unsaved !== undefined) onUnsaved(undefined);
    if (t.trim() !== saved && r.value !== value) onCommit(r.value);
    return true;
  };
  const restore = () => {
    type(undefined);
    onUnsaved(undefined);
    el.current?.focus();
  };
  const shown = text ?? unsaved;
  const problem = unsaved !== undefined && shown !== undefined ? read(shown) : undefined;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!commit()) el.current?.select();
      else if (onNext) onNext();
      else el.current?.blur();
    }
    if (e.key === 'Escape' && (text !== undefined || unsaved !== undefined)) {
      e.stopPropagation();
      restore();
    }
  };
  return (
    <>
      <input
        ref={el}
        className={`${className} ${unsaved !== undefined ? '!border-red-600 bg-red-50' : ''}`}
        inputMode="decimal"
        readOnly={readOnly}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-invalid={unsaved !== undefined || undefined}
        aria-describedby={unsaved !== undefined ? errorId : undefined}
        value={shown ?? saved}
        onChange={(e) => type(e.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
      {suffix}
      {unsaved !== undefined && (
        <div id={errorId} role="alert" className="ml-auto mt-1 max-w-[17rem] text-left text-xs text-red-800" data-unsaved-reading>
          {problem?.ok ? (
            'Press Enter to save this reading.'
          ) : (
            <>
              <b>Not saved:</b> {shown?.trim() ? `“${shown.slice(0, 24)}”` : 'the field'} {problem && !problem.ok ? problem.reason : ''}. Enter 0 or more, e.g. 1.25.
            </>
          )}{' '}
          <button type="button" className="font-medium underline" onClick={restore}>
            {saved ? `Keep saved ${saved} ${unit}` : 'Clear'}
          </button>
        </div>
      )}
    </>
  );
});
