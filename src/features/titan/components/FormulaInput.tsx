import { useLayoutEffect, useRef } from 'react';
import {
  formatFormulaInput,
  formatPlainNumberInput,
  hasFormulaSyntax,
} from '../utils/priceFormula';

interface FormulaInputProps {
  value: string;
  placeholder?: string;
  className?: string;
  allowFormula?: boolean;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  onChangeValue: (nextValue: string, isFormula: boolean) => void;
  onClear?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
}

function countSignificantChars(text: string): number {
  return (text.match(/[\d,]/g) || []).length;
}

function findCaretAfterSignificantCount(formatted: string, targetCount: number): number {
  if (targetCount <= 0) return 0;
  let count = 0;
  for (let i = 0; i < formatted.length; i++) {
    const ch = formatted[i] ?? '';
    if (/[\d,]/.test(ch)) {
      count += 1;
      if (count >= targetCount) return i + 1;
    }
  }
  return formatted.length;
}

/**
 * Controlled input for numeric & formula fields (e.g. `=75.000*3.5`).
 * - While editing a formula expression, keeps the user's exact text without
 *   reformatting tokens mid-keystroke, preventing cursor jumps and unexpected
 *   `.` -> `,` rewrites; formats cleanly once on blur.
 * - For plain numbers, formats Vietnamese thousands separators while restoring
 *   the caret to the exact logical digit position.
 */
export function FormulaInput({
  value,
  placeholder,
  className,
  allowFormula = true,
  inputMode,
  onChangeValue,
  onClear,
  onFocus,
  onBlur,
}: FormulaInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingCaretRef = useRef<{ start: number; end: number } | null>(null);

  useLayoutEffect(() => {
    const pending = pendingCaretRef.current;
    const el = inputRef.current;
    if (!pending || !el || document.activeElement !== el) {
      pendingCaretRef.current = null;
      return;
    }
    try {
      el.setSelectionRange(pending.start, pending.end);
    } catch {
      // Ignore selection errors on unsupported input states
    }
    pendingCaretRef.current = null;
  }, [value]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value;
    const selStart = e.target.selectionStart ?? raw.length;
    const selEnd = e.target.selectionEnd ?? selStart;

    if (!raw.trim()) {
      pendingCaretRef.current = null;
      if (onClear) {
        onClear();
      } else {
        onChangeValue('', false);
      }
      return;
    }

    if (allowFormula && hasFormulaSyntax(raw)) {
      // Preserve exact formula text while typing/deleting so caret & tokens never jump
      pendingCaretRef.current = { start: selStart, end: selEnd };
      onChangeValue(raw, true);
      return;
    }

    if (hasFormulaSyntax(raw)) {
      pendingCaretRef.current = { start: selStart, end: selEnd };
      onChangeValue(raw, false);
      return;
    }

    const formatted = formatPlainNumberInput(raw, value);
    const dotBecomesDecimal = !raw.includes(',') && formatted.includes(',');
    const lastDotIndex = dotBecomesDecimal ? raw.lastIndexOf('.') : -1;
    const countBefore = (pos: number) =>
      countSignificantChars(raw.slice(0, pos)) +
      (lastDotIndex >= 0 && lastDotIndex < pos ? 1 : 0);
    pendingCaretRef.current = {
      start: findCaretAfterSignificantCount(formatted, countBefore(selStart)),
      end: findCaretAfterSignificantCount(formatted, countBefore(selEnd)),
    };
    onChangeValue(formatted, false);
  }

  function handleBlur() {
    pendingCaretRef.current = null;
    const trimmed = value.trim();
    if (trimmed) {
      if (allowFormula && hasFormulaSyntax(trimmed)) {
        const formatted = formatFormulaInput(trimmed);
        if (formatted !== value) {
          onChangeValue(formatted, true);
        }
      } else {
        const formatted = formatPlainNumberInput(trimmed);
        if (formatted !== value) {
          onChangeValue(formatted, false);
        }
      }
    }
    onBlur?.();
  }

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode={inputMode}
      placeholder={placeholder}
      value={value}
      onChange={handleChange}
      onFocus={onFocus}
      onBlur={handleBlur}
      className={className}
    />
  );
}
