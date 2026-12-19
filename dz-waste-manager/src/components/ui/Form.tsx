import { useCallback, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

export function Field({ label, error, hint, required, children, className = '' }: { label: string; error?: string; hint?: string; required?: boolean; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">
        {label}
        {required && <span className="ms-0.5 text-red-500">*</span>}
      </span>
      {children}
      {error ? <span className="mt-1 block text-xs font-medium text-red-600">{error}</span> : hint ? <span className="mt-1 block text-xs text-slate-400">{hint}</span> : null}
    </label>
  );
}

export function Input({ invalid, className = '', ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input className={`input ${invalid ? 'input-error' : ''} ${className}`} {...rest} />;
}

export function Textarea({ invalid, className = '', ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return <textarea className={`input min-h-[84px] ${invalid ? 'input-error' : ''} ${className}`} {...rest} />;
}

export interface Option {
  value: string;
  label: string;
}

export function Select({ options, placeholder, invalid, className = '', ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { options: Option[]; placeholder?: string; invalid?: boolean }) {
  return (
    <select className={`input pe-8 ${invalid ? 'input-error' : ''} ${className}`} {...rest}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <div>
        <p className="text-sm font-medium text-slate-800">{label}</p>
        {description && <p className="text-xs text-slate-500">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${checked ? 'bg-forest-600' : 'bg-slate-300'}`}
      >
        <span className={`inline-block size-5 rounded-full bg-white shadow transition ${checked ? 'translate-x-5 rtl:-translate-x-5' : 'translate-x-0.5 rtl:-translate-x-0.5'}`} />
      </button>
    </div>
  );
}

export function CheckboxGroup({ options, value, onChange, columns = 2 }: { options: Option[]; value: string[]; onChange: (v: string[]) => void; columns?: number }) {
  return (
    <div className={`grid gap-1.5 ${columns === 3 ? 'sm:grid-cols-3' : columns === 1 ? '' : 'sm:grid-cols-2'}`}>
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <label key={o.value} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition ${on ? 'border-forest-400 bg-forest-50 text-forest-900' : 'border-slate-200 hover:bg-slate-50'}`}>
            <input type="checkbox" className="accent-forest-700" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])} />
            <span className="truncate">{o.label}</span>
          </label>
        );
      })}
      {options.length === 0 && <p className="text-xs text-slate-400">—</p>}
    </div>
  );
}

export function FormGrid({ children, cols = 2 }: { children: ReactNode; cols?: 1 | 2 | 3 }) {
  return <div className={`grid gap-4 ${cols === 3 ? 'sm:grid-cols-3' : cols === 2 ? 'sm:grid-cols-2' : ''}`}>{children}</div>;
}

export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mb-5 last:mb-0">
      <p className="mb-3 text-[11px] font-bold tracking-wider text-forest-700 uppercase">{title}</p>
      {children}
    </div>
  );
}

/** Minimal form state + validation hook */
export function useForm<T extends object>(initial: T, validate: (v: T) => Partial<Record<keyof T, string>>) {
  const [values, setValues] = useState<T>(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof T, string>>>({});
  const set = useCallback(<K extends keyof T>(key: K, v: T[K]) => {
    setValues((p) => ({ ...p, [key]: v }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }, []);
  const submit = (onValid: (v: T) => void) => {
    const e = validate(values);
    const clean = Object.fromEntries(Object.entries(e).filter(([, v]) => v)) as Partial<Record<keyof T, string>>;
    setErrors(clean);
    if (Object.keys(clean).length === 0) onValid(values);
    return Object.keys(clean).length === 0;
  };
  const reset = (v: T) => {
    setValues(v);
    setErrors({});
  };
  return { values, set, errors, submit, reset, setValues };
}
