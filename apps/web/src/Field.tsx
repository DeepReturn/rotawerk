import { toDay } from 'rotawerk';
import { useEffect, useState, type InputHTMLAttributes } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string | number; onValue: (value: string) => void };

/**
 * An input that may be empty or half typed without touching the roster. Only valid values are handed
 * on, and leaving the field shows the stored value again.
 */
export function Field({ value, onValue, ...props }: Props) {
  const [draft, setDraft] = useState<string>();
  const isDate = props.type === 'date';
  // An undo changes the value from outside.
  useEffect(() => setDraft((d) => (d !== undefined && d !== '' && (props.type === 'number' ? +d !== +value : d.trim() !== String(value).trim()) ? undefined : d)), [value]);
  return (
    <input
      {...(isDate && { min: '1900-01-01', max: '2200-12-31' })} {...props} value={draft ?? value}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        const ok = next.trim() && e.target.validity.valid && (!isDate || !Number.isNaN(toDay(next)));
        if (ok) onValue(next);
        // Clearing an optional field is a change too, but a half typed date also reads as empty.
        else if (!next && !props.required && isDate && !e.target.validity.badInput) onValue('');
      }}
      onBlur={() => setDraft(undefined)}
    />
  );
}
