'use client';
import { SUPPORTED_LOCALES, type Locale, type SessionUser } from '@dentclinic/shared';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@dentclinic/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Languages } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { api } from '@/lib/api';
import { useI18n, writeLocaleCookie } from '@/lib/i18n';
import { SESSION_QUERY_KEY } from '@/lib/session';

/** Switches language (and direction). Signed-in users also get the preference saved to their profile. */
export function LanguageSwitcher({ variant = 'ghost', className }: { variant?: 'ghost' | 'outline'; className?: string }) {
  const { locale, t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, startTransition] = useTransition();

  async function change(next: string) {
    const value = next as Locale;
    if (value === locale) return;
    writeLocaleCookie(value);
    const user = queryClient.getQueryData<SessionUser>(SESSION_QUERY_KEY);
    if (user) {
      try {
        const updated = await api<SessionUser>('/auth/profile', {
          method: 'PATCH',
          body: { firstName: user.firstName, lastName: user.lastName, locale: value },
        });
        queryClient.setQueryData(SESSION_QUERY_KEY, updated);
      } catch {
        // The cookie alone still switches the interface.
      }
    }
    startTransition(() => router.refresh());
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={variant} size="sm" className={className} loading={pending} aria-label={t('fields.language')}>
          {!pending && <Languages />}
          <span>{t(`languages.${locale}`)}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t('fields.language')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={locale} onValueChange={change}>
          {SUPPORTED_LOCALES.map((l) => (
            <DropdownMenuRadioItem key={l} value={l} lang={l}>
              {t(`languages.${l}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
