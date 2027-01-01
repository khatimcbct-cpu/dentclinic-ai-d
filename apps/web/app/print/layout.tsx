import type { Metadata } from 'next';
import { SessionGate } from './session-gate';

export const metadata: Metadata = { title: 'Impression' };

/** Bare layout for printable documents (invoices, reports): no navigation, white page. */
export default function PrintLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="print-root min-h-dvh bg-white text-neutral-900">
      <SessionGate>{children}</SessionGate>
    </div>
  );
}
