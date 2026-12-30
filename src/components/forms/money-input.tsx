import { useState } from 'react';
import { Input } from '@/components/ui/inputs';
import { parseAmountInput, parseQuantityInput, fromMinor } from '@/lib/calculations/money';
import { currencySymbol } from '@/lib/formatters/currency';
import { cn } from '@/lib/utils';
import type { CurrencyCode } from '@/types';

/**
 * Money input for forms, operating in MAJOR units (৳) — the unit users type.
 * Contract: `value` is in major units; `onChange` emits major units (2-decimal).
 * Converting to integer minor units happens at repository boundaries via toMinor().
 */
export function MoneyInput({
  value,
  onChange,
  currency,
  placeholder = '0.00',
  ariaLabel,
  className,
  id,
  disabled,
}: {
  value: number | ''; // major units, or '' for empty
  onChange: (major: number | '') => void;
  currency: CurrencyCode;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  id?: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState<string>(() => (value === '' ? '' : String(round2(value))));
  const [lastPropValue, setLastPropValue] = useState<number | ''>(value);

  // Sync when the parent resets value (e.g. form reset / scenario load)
  if (value !== lastPropValue) {
    setLastPropValue(value);
    setText(value === '' ? '' : String(round2(value)));
  }

  return (
    <div className={cn('relative', className)}>
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-semibold text-ink-faint" aria-hidden>
        {currencySymbol(currency)}
      </span>
      <Input
        id={id}
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        disabled={disabled}
        className="pl-8 text-right"
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          const raw = e.target.value;
          // Digits/commas/periods may be typed freely; parseAmountInput decides
          // the meaning ("19,90" = decimal, "1,250" = thousands) and invalid
          // combinations simply commit no value.
          if (raw === '' || /^[0-9,.]+$/.test(raw)) {
            setText(raw);
            const minor = parseAmountInput(raw);
            onChange(minor === null ? '' : fromMinor(minor));
          }
        }}
        onBlur={() => {
          const minor = parseAmountInput(text);
          if (minor !== null) {
            const major = fromMinor(minor);
            setText(String(round2(major)));
            onChange(major);
          } else if (text.trim() === '') {
            onChange('');
          } else {
            // Invalid text (e.g. "1.2.3"): restore the display to the committed
            // value so the field never shows something the form will not save.
            setText(value === '' ? '' : String(round2(value)));
          }
        }}
      />
    </div>
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function QuantityInput({
  value,
  onChange,
  ariaLabel,
  className,
  disabled,
}: {
  value: number | '';
  onChange: (v: number | '') => void;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState<string>(() => (value === '' ? '' : String(value)));
  const [lastPropValue, setLastPropValue] = useState<number | ''>(value);

  if (value !== lastPropValue) {
    setLastPropValue(value);
    setText(value === '' ? '' : String(value));
  }

  return (
    <Input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      disabled={disabled}
      className={cn('text-right', className)}
      placeholder="0"
      value={text}
      onChange={(e) => {
        const raw = e.target.value;
        // Same rule as MoneyInput: free typing of digits/commas/periods, with
        // the committed value decided by parseQuantityInput ("2,5" = 2.5,
        // "1,250" = 1250) and invalid combinations committing nothing.
        if (raw === '' || /^[0-9,.]+$/.test(raw)) {
          setText(raw);
          const n = parseQuantityInput(raw);
          onChange(n === null ? '' : n);
        }
      }}
      onBlur={() => {
        const n = parseQuantityInput(text);
        if (n !== null) {
          setText(String(n));
          onChange(n);
        } else if (text.trim() === '') {
          onChange('');
        } else {
          setText(value === '' ? '' : String(value));
        }
      }}
    />
  );
}

