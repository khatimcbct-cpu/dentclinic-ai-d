import * as React from 'react';
import { Label } from './input';
import { cn } from './utils';

interface FormFieldProps {
  label: React.ReactNode;
  /** Error message (already translated). */
  error?: string;
  hint?: React.ReactNode;
  optionalLabel?: string;
  className?: string;
  children: React.ReactElement<{ id?: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }>;
}

/** Label + control + hint/error, wired with ids for screen readers. */
export function FormField({ label, error, hint, optionalLabel, className, children }: FormFieldProps) {
  const autoId = React.useId();
  const id = children.props.id ?? autoId;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className={cn('grid gap-1.5', className)}>
      <Label htmlFor={id}>
        {label}
        {optionalLabel && <span className="ms-1 text-xs font-normal text-muted-foreground">({optionalLabel})</span>}
      </Label>
      {React.cloneElement(children, {
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': [hintId, errorId].filter(Boolean).join(' ') || undefined,
      })}
      {hint && !error && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
