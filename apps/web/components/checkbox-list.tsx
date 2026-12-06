'use client';
import { Checkbox } from '@dentclinic/ui';

export function CheckboxList({ items, value, onChange, disabledIds = [] }: { items: { id: string; label: string }[]; value: string[]; onChange: (v: string[]) => void; disabledIds?: string[] }) {
  return (
    <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
      {items.map((item) => (
        <label key={item.id} className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox
            checked={value.includes(item.id)}
            disabled={disabledIds.includes(item.id)}
            onChange={(e) => onChange(e.target.checked ? [...value, item.id] : value.filter((v) => v !== item.id))}
          />
          {item.label}
        </label>
      ))}
    </div>
  );
}
