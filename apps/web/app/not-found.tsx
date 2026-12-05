import Link from 'next/link';
import { getMessages, translate } from '@dentclinic/translations';
import { getRequestLocale } from '@/lib/locale-server';

export default async function NotFound() {
  const m = getMessages(await getRequestLocale());
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-5xl font-semibold text-primary">404</p>
      <p className="text-muted-foreground">{translate(m, 'errors.notFound')}</p>
      <Link href="/dashboard" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
        {translate(m, 'nav.dashboard')}
      </Link>
    </main>
  );
}
