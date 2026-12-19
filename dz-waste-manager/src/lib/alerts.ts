import { useMemo } from 'react';
import { useData } from '../store/DataStore';
import { useI18n } from '../i18n/I18nContext';
import { daysUntil, fmtDZD } from './format';

export interface AppAlert {
  id: string;
  level: 'critical' | 'warning' | 'info';
  module: 'fleet' | 'containers' | 'complaints' | 'finance' | 'operations';
  title: string;
  text: string;
  to: string;
}

/** Alerts derived live from the demo data */
export function useAlerts(): AppAlert[] {
  const { state } = useData();
  const { L } = useI18n();
  return useMemo(() => {
    const s = state.settings;
    const out: AppAlert[] = [];
    state.vehicles.forEach((v) => {
      if (v.status === 'out_of_service') return;
      const d = daysUntil(v.nextMaintenance);
      if (d <= s.maintenanceAlertDays)
        out.push({
          id: `mnt-${v.id}`,
          level: d < 0 ? 'critical' : 'warning',
          module: 'fleet',
          title: d < 0 ? L('Maintenance en retard', 'صيانة متأخرة') : L('Maintenance à prévoir', 'صيانة قادمة'),
          text: `${v.code} · ${v.registration} — ${d < 0 ? L(`${-d} j de retard`, `تأخر ${-d} يوم`) : L(`dans ${d} j`, `خلال ${d} يوم`)}`,
          to: `/fleet/${v.id}`,
        });
      if (v.fuelLevel < 20)
        out.push({ id: `fuel-${v.id}`, level: 'warning', module: 'fleet', title: L('Niveau carburant bas', 'مستوى وقود منخفض'), text: `${v.code} · ${v.fuelLevel}%`, to: `/fleet/${v.id}` });
    });
    state.containers
      .filter((c) => c.status === 'active' && c.fillLevel >= s.fillAlertThreshold)
      .forEach((c) =>
        out.push({ id: `fill-${c.id}`, level: c.fillLevel >= 95 ? 'critical' : 'warning', module: 'containers', title: L('Conteneur presque plein', 'حاوية شبه ممتلئة'), text: `${c.code} · ${c.fillLevel}% — ${c.address}`, to: `/containers/${c.id}` }),
      );
    state.complaints
      .filter((c) => c.status === 'new')
      .forEach((c) => out.push({ id: `cpl-${c.id}`, level: c.priority === 'urgent' ? 'critical' : 'info', module: 'complaints', title: L('Nouvelle réclamation', 'شكوى جديدة'), text: `${c.reference} — ${c.address}`, to: `/complaints/${c.id}` }));
    state.invoices
      .filter((i) => i.status === 'overdue')
      .forEach((i) => out.push({ id: `inv-${i.id}`, level: 'warning', module: 'finance', title: L('Facture en retard de paiement', 'فاتورة متأخرة الدفع'), text: `${i.number} · ${i.client} — ${fmtDZD(i.amountHT * (1 + i.tvaRate) - i.paidAmount)}`, to: '/finance?tab=invoices' }));
    state.operations
      .filter((o) => o.status === 'failed' && daysUntil(o.scheduledDate) >= -7)
      .forEach((o) => out.push({ id: `op-${o.id}`, level: 'critical', module: 'operations', title: L('Opération échouée', 'عملية فاشلة'), text: `${o.reference} — ${o.title}`, to: `/operations/${o.id}` }));
    // Respect notification preferences from Settings > Notifications
    const n = s.notifications;
    const enabled: Record<string, boolean> = { fleet: n.maintenance, containers: n.containers, complaints: n.complaints, finance: n.invoices, operations: true };
    const rank = { critical: 0, warning: 1, info: 2 };
    return out.filter((a) => enabled[a.module] !== false).sort((a, b) => rank[a.level] - rank[b.level]);
  }, [state, L]);
}
