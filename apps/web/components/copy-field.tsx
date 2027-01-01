'use client';
import { Button, Input, Label } from '@dentclinic/ui';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { useI18n } from '@/lib/i18n';

/** Read-only value with a copy button (webhook URLs, tokens shown to administrators). */
export function CopyField({ label, value }: { label: string; value: string }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input readOnly value={value} dir="ltr" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t('whatsapp.copy')}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              toast.success(t('whatsapp.copied'));
            } catch {
              toast.error(t('whatsapp.copyFailed'));
            }
          }}
        >
          <Copy />
        </Button>
      </div>
    </div>
  );
}
