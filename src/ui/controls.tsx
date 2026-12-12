/** Small, reusable form controls for the bottom control bar. */
import { useEffect, useState, type ReactNode } from 'react';
import { HtmlRich } from '../render/RichText';
import { roundTo } from '../model/math';

export function Group({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <fieldset className={`group${wide ? ' wide' : ''}`}>
      <legend>{title}</legend>
      {children}
    </fieldset>
  );
}

/** Number input that tolerates intermediate text ("-", "1.") and commits valid numbers. */
export function NumberInput({
  value,
  onChange,
  step = 1,
  min,
  max,
  width = 72,
  ariaLabel,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  width?: number;
  ariaLabel?: string;
}) {
  const display = Number.isFinite(value) ? String(roundTo(value, 0.0001)) : '';
  const [text, setText] = useState(display);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(display);
  }, [display, focused]);
  return (
    <input
      type="number"
      className="num"
      style={{ width }}
      value={focused ? text : display}
      step={step}
      min={min}
      max={max}
      aria-label={ariaLabel}
      onFocus={() => {
        setFocused(true);
        setText(display);
      }}
      onBlur={() => setFocused(false)}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseFloat(e.target.value);
        if (Number.isFinite(v)) {
          let c = v;
          if (min !== undefined) c = Math.max(min, c);
          if (max !== undefined) c = Math.min(max, c);
          onChange(c);
        }
      }}
    />
  );
}

/** Label + range slider + number input. */
export function Param({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  hint,
  inputMin,
  inputMax,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  hint?: string;
  /** Typed values may go beyond the slider range (defaults to min/max). */
  inputMin?: number;
  inputMax?: number;
}) {
  return (
    <label className="param" title={hint}>
      <span className="param-label">
        <HtmlRich text={label} />
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value))}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        aria-label={label}
      />
      <NumberInput value={value} onChange={onChange} step={step} min={inputMin ?? min} max={inputMax} ariaLabel={label} />
    </label>
  );
}

export function Toggle({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`toggle${disabled ? ' disabled' : ''}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <HtmlRich text={label} />
      </span>
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  small,
}: {
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (v: T) => void;
  small?: boolean;
}) {
  return (
    <div className={`segmented${small ? ' small' : ''}`} role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'on' : ''}
          title={o.title}
          onClick={() => onChange(o.value)}
        >
          <HtmlRich text={o.label} />
        </button>
      ))}
    </div>
  );
}

export function Readout({ label, value }: { label: string; value: string }) {
  return (
    <div className="readout">
      <span>
        <HtmlRich text={label} />
      </span>
      <strong>{value}</strong>
    </div>
  );
}

export function AxesControls({
  xMax,
  yMax,
  onChange,
  onAuto,
  xLabel = 'Q max',
  yLabel = 'P max',
}: {
  xMax: number;
  yMax: number;
  onChange: (xMax: number, yMax: number) => void;
  onAuto?: () => void;
  xLabel?: string;
  yLabel?: string;
}) {
  return (
    <Group title="Axes">
      <label className="param compact">
        <span className="param-label">{xLabel}</span>
        <NumberInput value={xMax} min={1} onChange={(v) => onChange(v, yMax)} />
      </label>
      <label className="param compact">
        <span className="param-label">{yLabel}</span>
        <NumberInput value={yMax} min={1} onChange={(v) => onChange(xMax, v)} />
      </label>
      {onAuto && (
        <button className="btn small" onClick={onAuto}>
          Auto-fit
        </button>
      )}
    </Group>
  );
}

/**
 * Text field for a curve formula. Shows `value` (the current equation) when idle; the typed text is
 * committed on Enter or blur. `onCommit` returns an error message, or null when the formula was applied.
 */
export function FormulaInput({
  value,
  onCommit,
  placeholder = 'e.g. P = 100 − 2Q',
  ariaLabel,
  width = 190,
}: {
  value: string;
  onCommit: (text: string) => string | null;
  placeholder?: string;
  ariaLabel?: string;
  width?: number;
}) {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!focused) {
      setText(value);
      setError(null);
    }
  }, [value]);
  const commit = () => {
    if (text.trim() === value.trim()) {
      setError(null);
      return;
    }
    setError(onCommit(text));
  };
  return (
    <div className="formula">
      <input
        className={`text formula-input${error ? ' invalid' : ''}`}
        style={{ width }}
        value={focused || error ? text : value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        spellCheck={false}
        onFocus={() => {
          setFocused(true);
          if (!error) setText(value);
        }}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setText(value);
            setError(null);
          }
        }}
        onChange={(e) => setText(e.target.value)}
      />
      {error && <span className="warn">{error}</span>}
    </div>
  );
}
