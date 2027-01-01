'use client';
import { Input } from '@dentclinic/ui';
import { forwardRef } from 'react';

/** Amount in dinars. Accepts "1500", "1 500,50" or "1500.50"; parsed with parseAmount on submit. */
export const AmountInput = forwardRef<HTMLInputElement, React.ComponentProps<typeof Input>>(function AmountInput(props, ref) {
  return (
    <div className="relative">
      <Input ref={ref} inputMode="decimal" dir="ltr" autoComplete="off" className="pe-10 text-end tabular" {...props} />
      <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground" aria-hidden>
        DA
      </span>
    </div>
  );
});
