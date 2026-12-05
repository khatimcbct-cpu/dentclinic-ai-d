'use client';
import type { Locale } from '@dentclinic/shared';
import { localeDirection } from '@dentclinic/shared';
import type { Messages } from '@dentclinic/translations';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'next-themes';
import { Direction } from 'radix-ui';
import { useState } from 'react';
import { Toaster } from 'sonner';
import { ApiError } from '@/lib/api';
import '@/lib/forms';
import { I18nProvider } from '@/lib/i18n';

const PUBLIC_PATHS = ['/login', '/setup'];

/** Session expiry and forced password change are handled globally for every request. */
function handleAuthErrors(error: unknown) {
  if (!(error instanceof ApiError) || typeof window === 'undefined') return;
  const path = window.location.pathname;
  if (error.status === 401 && !PUBLIC_PATHS.includes(path)) {
    window.location.assign(`/login?next=${encodeURIComponent(path + window.location.search)}`);
  } else if (error.code === 'errors.passwordChangeRequired' && path !== '/change-password') {
    window.location.assign('/change-password');
  }
}

export function Providers({ locale, messages, children }: { locale: Locale; messages: Messages; children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({ onError: handleAuthErrors }),
        mutationCache: new MutationCache({ onError: handleAuthErrors }),
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: (count, error) => !(error instanceof ApiError && error.status > 0 && error.status < 500) && count < 2,
          },
        },
      }),
  );
  const dir = localeDirection(locale);
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      <Direction.Provider dir={dir}>
        <I18nProvider locale={locale} messages={messages}>
          <QueryClientProvider client={queryClient}>
            {children}
            <Toaster richColors closeButton position={dir === 'rtl' ? 'top-left' : 'top-right'} dir={dir} />
          </QueryClientProvider>
        </I18nProvider>
      </Direction.Provider>
    </ThemeProvider>
  );
}
