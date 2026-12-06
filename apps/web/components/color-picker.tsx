'use client';
import { CALENDAR_COLORS, type CalendarColor } from '@dentclinic/shared';
import { cn } from '@dentclinic/ui';
import { Check } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { CALENDAR_COLOR_CLASSES } from '@/lib/scheduling';

/** Calendar colour swatches as a radio group (keyboard accessible, named colours). */
export function ColorPicker({ value, onChange, label }: { value: CalendarColor; onChange: (c: CalendarColor) => void; label: string }) {
  const { t } = useI18n();
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {CALENDAR_COLORS.map((c) => (
        <label key={c} className="cursor-pointer" title={t(`colors.${c}`)}>
          <input type="radio" className="peer sr-only" name="calendar-color" value={c} checked={value === c} onChange={() => onChange(c)} />
          <span
            className={cn(
              'flex size-8 items-center justify-center rounded-full ring-offset-2 ring-offset-background peer-focus-visible:ring-2 peer-focus-visible:ring-ring',
              CALENDAR_COLOR_CLASSES[c].swatch,
              value === c && 'ring-2 ring-foreground',
            )}
          >
            {value === c && <Check className="size-4 text-white dark:text-black" aria-hidden />}
          </span>
          <span className="sr-only">{t(`colors.${c}`)}</span>
        </label>
      ))}
    </div>
  );
}
