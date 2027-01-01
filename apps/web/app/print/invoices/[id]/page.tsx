'use client';
import type { InvoiceDocumentDto } from '@dentclinic/shared';
import { Alert, Skeleton } from '@dentclinic/ui';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useEffect } from 'react';
import { useWilayaName } from '@/components/wilaya-select';
import { api } from '@/lib/api';
import { formatDateTime, formatIsoDay, formatPhone } from '@/lib/format';
import { errorMessage } from '@/lib/forms';
import { useI18n } from '@/lib/i18n';
import { formatCents } from '@/lib/money';
import { PrintToolbar } from '../../print-toolbar';

/** Printable invoice (A4). Rendered by the browser, so Arabic text is shaped correctly in the PDF. */
export default function InvoicePrintPage() {
  const i18n = useI18n();
  const { t, locale } = i18n;
  const wilayaName = useWilayaName();
  const { id } = useParams<{ id: string }>();
  const doc = useQuery({ queryKey: ['invoices', 'document', id], queryFn: () => api<InvoiceDocumentDto>(`/invoices/${id}/document`) });

  useEffect(() => {
    if (doc.data?.invoice.number) document.title = `${t('print.invoice')} ${doc.data.invoice.number}`;
  }, [doc.data, t]);

  if (doc.error) return <div className="p-6"><Alert variant="error">{errorMessage(i18n, doc.error)}</Alert></div>;
  if (!doc.data) return <div className="p-6"><Skeleton className="h-[80vh]" /></div>;
  const { invoice: inv, issuer } = doc.data;
  const money = (c: number) => formatCents(c, locale);
  const place = (address: string | null, commune: string | null, wilaya: number | null) =>
    [address, commune, wilaya ? wilayaName(wilaya) : null].filter(Boolean).join(', ');
  const activePayments = inv.payments.filter((p) => !p.voidedAt);

  return (
    <>
      <PrintToolbar ready />
      <article className="print-page mx-auto my-6 max-w-[210mm] bg-white p-10 text-[13px] leading-relaxed shadow-sm print:my-0 print:p-0 print:shadow-none">
        <header className="flex justify-between gap-8 border-b border-neutral-300 pb-5">
          <div>
            <h1 className="text-xl font-semibold">{issuer.name}</h1>
            {issuer.legalName && <p>{issuer.legalName}</p>}
            <p>{place(issuer.address, issuer.commune, issuer.wilayaCode)}</p>
            {(issuer.phone || issuer.email) && (
              <p dir="ltr" className="rtl:text-end">{[issuer.phone && formatPhone(issuer.phone), issuer.email].filter(Boolean).join(' · ')}</p>
            )}
            <p className="mt-1 text-xs text-neutral-600">
              {[
                issuer.nif && `${t('print.nif')} ${issuer.nif}`,
                issuer.nis && `${t('print.nis')} ${issuer.nis}`,
                issuer.rc && `${t('print.rc')} ${issuer.rc}`,
                issuer.articleImposition && `${t('print.ai')} ${issuer.articleImposition}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <div className="text-end">
            <p className="text-2xl font-semibold uppercase tracking-wide">{t('print.invoice')}</p>
            <p dir="ltr" className="text-lg font-medium rtl:text-start">{inv.number ?? '—'}</p>
            {inv.issueDate && <p>{t('print.date')} : <span className="tabular">{formatIsoDay(inv.issueDate, true)}</span></p>}
            {inv.dueDate && <p>{t('finance.dueDate')} : <span className="tabular">{formatIsoDay(inv.dueDate, true)}</span></p>}
            {inv.status === 'CANCELLED' && <p className="mt-2 rounded border border-red-700 px-2 py-0.5 font-semibold uppercase text-red-700">{t('invoiceStatuses.CANCELLED')}</p>}
          </div>
        </header>

        <section className="mt-5 grid grid-cols-2 gap-8">
          <div>
            <p className="text-xs uppercase text-neutral-500">{t('print.billedTo')}</p>
            <p className="font-medium">{inv.patient.name}</p>
            <p>{t('print.fileNumber')} <span dir="ltr">{inv.patient.fileNumber}</span></p>
            {inv.patient.phone && <p dir="ltr" className="rtl:text-end">{formatPhone(inv.patient.phone)}</p>}
          </div>
          <div>
            <p className="text-xs uppercase text-neutral-500">{t('print.issuedBy')}</p>
            <p className="font-medium">{issuer.branch.name}</p>
            <p>{place(issuer.branch.address, issuer.branch.commune, issuer.branch.wilayaCode)}</p>
            {inv.practitioner && <p>{t('finance.practitioner')} : {inv.practitioner.name}</p>}
          </div>
        </section>

        <table className="mt-6 w-full border-collapse">
          <thead>
            <tr className="border-b-2 border-neutral-800 text-start text-xs uppercase">
              <th className="py-2 text-start">{t('finance.description')}</th>
              <th className="py-2 text-end">{t('finance.quantity')}</th>
              <th className="py-2 text-end">{t('finance.unitPrice')}</th>
              <th className="py-2 text-end">{t('finance.lineDiscount')}</th>
              <th className="py-2 text-end">{t('finance.lineTotal')}</th>
            </tr>
          </thead>
          <tbody>
            {inv.lines.map((l) => (
              <tr key={l.id} className="border-b border-neutral-200 align-top">
                <td className="py-2 pe-4">{l.description}</td>
                <td className="py-2 text-end tabular">{l.quantity}</td>
                <td className="py-2 text-end tabular whitespace-nowrap">{money(l.unitPrice)}</td>
                <td className="py-2 text-end tabular whitespace-nowrap">{l.discount ? money(l.discount) : '—'}</td>
                <td className="py-2 text-end tabular whitespace-nowrap">{money(l.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <section className="ms-auto mt-4 grid w-72 gap-1">
          <div className="flex justify-between"><span>{t('finance.subtotal')}</span><span className="tabular">{money(inv.subtotal)}</span></div>
          {inv.discount > 0 && <div className="flex justify-between"><span>{t('finance.invoiceDiscount')}</span><span className="tabular">− {money(inv.discount)}</span></div>}
          <div className="flex justify-between border-t-2 border-neutral-800 pt-1 text-base font-semibold"><span>{t('print.totalDue')}</span><span className="tabular">{money(inv.total)}</span></div>
          {inv.status === 'ISSUED' && (
            <>
              <div className="flex justify-between"><span>{t('finance.paid')}</span><span className="tabular">{money(inv.paid)}</span></div>
              <div className="flex justify-between font-medium"><span>{t('finance.balance')}</span><span className="tabular">{money(inv.balance)}</span></div>
            </>
          )}
        </section>

        {activePayments.length > 0 && (
          <section className="mt-6">
            <p className="text-xs uppercase text-neutral-500">{t('invoices.payments')}</p>
            <ul className="mt-1 grid gap-0.5">
              {activePayments.map((p) => (
                <li key={p.id} className="flex justify-between gap-4">
                  <span><span dir="ltr">{p.number}</span> · <span className="tabular">{formatDateTime(p.paidAt)}</span> · {t(`paymentMethods.${p.method}`)}</span>
                  <span className="tabular">{money(p.amount)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {inv.notes && <p className="mt-6 whitespace-pre-line border-t border-neutral-200 pt-3">{inv.notes}</p>}
        <footer className="mt-10 text-center text-xs text-neutral-500">{t('print.footer', { currency: 'DZD' })}</footer>
      </article>
    </>
  );
}
