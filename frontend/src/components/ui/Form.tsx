import { Check } from 'lucide-react';
import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  cloneElement,
} from 'react';
import { cx } from '@/lib/format';

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  className?: string;
  /** Un único control (Input, Select, Textarea). Recibe id y aria-* automáticamente. */
  children: ReactElement;
}

export function Field({ label, hint, error, required, className, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const control = cloneElement(children, {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error || hint ? hintId : undefined,
    required,
  });
  return (
    <div className={cx('field', className)}>
      <label className="field-label" htmlFor={id}>
        {label}
        {required && <span className="req" aria-hidden>*</span>}
      </label>
      {control}
      {error ? (
        <span className="field-error" id={hintId} role="alert">
          {error}
        </span>
      ) : (
        hint && (
          <span className="field-hint" id={hintId}>
            {hint}
          </span>
        )
      )}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { suffix?: string }>(
  function Input({ className, suffix, ...rest }, ref) {
    const input = <input ref={ref} className={cx('input', className)} {...rest} />;
    if (!suffix) return input;
    return (
      <div className="input-affix">
        {input}
        <span className="affix">{suffix}</span>
      </div>
    );
  },
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref,
) {
  return (
    <select ref={ref} className={cx('select', className)} {...rest}>
      {children}
    </select>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...rest }, ref) {
    return <textarea ref={ref} className={cx('textarea', className)} {...rest} />;
  },
);

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode;
  description?: ReactNode;
}

export function Checkbox({ label, description, className, ...rest }: CheckboxProps) {
  return (
    <label className={cx('checkbox', className)}>
      <input type="checkbox" {...rest} />
      <span className="checkbox-box" aria-hidden>
        <Check />
      </span>
      <span>
        <span className="checkbox-label">{label}</span>
        {description && <span className="checkbox-desc" style={{ display: 'block' }}>{description}</span>}
      </span>
    </label>
  );
}

export interface ChoiceOption<T extends string> {
  value: T;
  title: string;
  description?: string;
  icon?: ReactNode;
}

export function ChoiceGroup<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: ChoiceOption<T>[];
  value: T | undefined;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="choice-grid" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className="choice"
          onClick={() => onChange(o.value)}
        >
          {o.icon && <span className="choice-icon">{o.icon}</span>}
          <span>
            <span className="choice-title">{o.title}</span>
            {o.description && <span className="choice-desc" style={{ display: 'block' }}>{o.description}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}
