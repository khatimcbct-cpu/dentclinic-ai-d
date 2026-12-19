/**
 * Business workflows shared between pages. Each one updates several
 * collections atomically so that every module stays consistent.
 */
import { useCallback } from 'react';
import { newId, useData } from '../store/DataStore';
import type { Complaint, ComplaintStatus, DemoState, Operation, OperationStatus, WasteCategory, WasteRecord } from '../types';
import { OPERATION_STATUS, COMPLAINT_STATUS } from '../data/constants';

const now = () => new Date().toISOString();
const ACTOR = 'Admin Démo';

function teamPeople(s: DemoState, teamId?: string) {
  const t = s.teams.find((x) => x.id === teamId);
  return t ? [t.supervisorId, ...t.memberIds].filter(Boolean) as string[] : [];
}

export function nextReference(prefix: string, existing: string[]) {
  const matches = existing.filter((r) => r.startsWith(prefix)).map((r) => r.slice(prefix.length).match(/^(\d+)$/)?.[1]).filter(Boolean) as string[];
  const width = Math.max(4, ...matches.map((m) => m.length));
  const n = (matches.length ? Math.max(...matches.map(Number)) : 0) + 1;
  return `${prefix}${String(n).padStart(width, '0')}`;
}

export function useWorkflows() {
  const { mutate } = useData();

  const opAssign = useCallback(
    (opId: string, a: { teamId: string; vehicleId?: string; driverId?: string }) =>
      mutate((s) => {
        const team = s.teams.find((t) => t.id === a.teamId);
        const op = s.operations.find((o) => o.id === opId)!;
        const status: OperationStatus = op.status === 'pending' ? 'assigned' : op.status;
        const entry = { date: now(), label: `Assignée à ${team?.name ?? ''}`, by: ACTOR, note: [a.vehicleId && `Véhicule ${s.vehicles.find((v) => v.id === a.vehicleId)?.code}`, a.driverId && `Chauffeur ${s.employees.find((e) => e.id === a.driverId)?.lastName}`].filter(Boolean).join(' · ') || undefined };
        return {
          ...s,
          operations: s.operations.map((o) => (o.id === opId ? { ...o, ...a, status, history: [...o.history, entry] } : o)),
          activities: [{ id: newId('act'), date: now(), module: 'operations', action: 'assign', label: `${op.reference} — ${entry.label}`, entityId: opId, employeeIds: teamPeople(s, a.teamId) }, ...s.activities],
        };
      }),
    [mutate],
  );

  const opSetStatus = useCallback(
    (opId: string, status: OperationStatus, note?: string) =>
      mutate((s) => {
        const op = s.operations.find((o) => o.id === opId)!;
        const label = { pending: 'Remise en attente', assigned: 'Assignée', in_progress: 'Démarrage de la tournée', completed: 'Opération terminée', failed: 'Opération échouée', cancelled: 'Opération annulée' }[status];
        const vehicles = s.vehicles.map((v) => {
          if (v.id !== op.vehicleId) return v;
          if (status === 'in_progress' && v.status === 'available') return { ...v, status: 'in_operation' as const };
          if (['completed', 'failed', 'cancelled'].includes(status) && v.status === 'in_operation') {
            const busy = s.operations.some((o) => o.id !== opId && o.vehicleId === v.id && o.status === 'in_progress');
            return busy ? v : { ...v, status: 'available' as const };
          }
          return v;
        });
        return {
          ...s,
          vehicles,
          operations: s.operations.map((o) => (o.id === opId ? { ...o, status, history: [...o.history, { date: now(), label, note, by: ACTOR }] } : o)),
          activities: [{ id: newId('act'), date: now(), module: 'operations', action: status, label: `${op.reference} — ${OPERATION_STATUS[status].fr}`, entityId: opId, employeeIds: teamPeople(s, op.teamId) }, ...s.activities],
        };
      }),
    [mutate],
  );

  /** Completion: closes the operation, records collected waste, empties containers */
  const opComplete = useCallback(
    (opId: string, collectedKg: number, category: WasteCategory, destination: WasteRecord['destination'], facilityId?: string, note?: string) =>
      mutate((s) => {
        const op = s.operations.find((o) => o.id === opId)!;
        const date = now();
        const record: WasteRecord = {
          id: newId('wst'),
          reference: nextReference('PES-', s.wasteRecords.map((w) => w.reference)),
          date,
          category,
          weightKg: collectedKg,
          zoneId: op.zoneId,
          operationId: op.id,
          containerId: op.containerIds[0],
          vehicleId: op.vehicleId,
          teamId: op.teamId,
          destination,
          facilityId,
          notes: note,
        };
        const vehicles = s.vehicles.map((v) => (v.id === op.vehicleId && v.status === 'in_operation' ? { ...v, status: 'available' as const, mileage: v.mileage + Math.round(20 + Math.random() * 40), fuelLevel: Math.max(5, v.fuelLevel - 12) } : v));
        return {
          ...s,
          vehicles,
          containers: s.containers.map((c) => (op.containerIds.includes(c.id) ? { ...c, fillLevel: 0, lastCollection: date } : c)),
          wasteRecords: [record, ...s.wasteRecords],
          operations: s.operations.map((o) =>
            o.id === opId ? { ...o, status: 'completed', collectedKg, completedAt: date, history: [...o.history, { date, label: 'Opération terminée', note: `${collectedKg.toLocaleString('fr-FR')} kg collectés — pesée ${record.reference}${note ? ' · ' + note : ''}`, by: ACTOR }] } : o,
          ),
          activities: [{ id: newId('act'), date, module: 'operations', action: 'completed', label: `${op.reference} — Terminée (${collectedKg.toLocaleString('fr-FR')} kg)`, entityId: opId, employeeIds: teamPeople(s, op.teamId) }, ...s.activities],
        };
      }),
    [mutate],
  );

  const complaintUpdate = useCallback(
    (id: string, patch: Partial<Complaint>, label: string, note?: string) =>
      mutate((s) => {
        const c = s.complaints.find((x) => x.id === id)!;
        const date = now();
        const resolvedAt = patch.status === 'resolved' ? date : patch.status ? undefined : c.resolvedAt;
        return {
          ...s,
          complaints: s.complaints.map((x) => (x.id === id ? { ...x, ...patch, resolvedAt, history: [...x.history, { date, label, note, by: ACTOR }] } : x)),
          activities: [{ id: newId('act'), date, module: 'complaints', action: label, label: `${c.reference} — ${label}`, entityId: id, employeeIds: teamPeople(s, patch.teamId ?? c.teamId) }, ...s.activities],
        };
      }),
    [mutate],
  );

  const complaintStatus = useCallback(
    (id: string, status: ComplaintStatus, note?: string) => complaintUpdate(id, { status }, status === 'resolved' ? 'Réclamation résolue' : `Statut : ${COMPLAINT_STATUS[status].fr}`, note),
    [complaintUpdate],
  );

  /** Workflow E: send a waste record to a recycling facility (creates an in-transit reception) */
  const sendToFacility = useCallback(
    (wasteId: string, facilityId: string) =>
      mutate((s) => {
        const w = s.wasteRecords.find((x) => x.id === wasteId)!;
        const fac = s.facilities.find((f) => f.id === facilityId)!;
        const recId = newId('rec');
        const destination: WasteRecord['destination'] = fac.type === 'composting' ? 'composting' : fac.type === 'cet' ? 'landfill' : 'recycling';
        return {
          ...s,
          wasteRecords: s.wasteRecords.map((x) => (x.id === wasteId ? { ...x, facilityId, destination, receptionId: fac.type === 'cet' ? undefined : recId } : x)),
          receptions:
            fac.type === 'cet'
              ? s.receptions
              : [{ id: recId, reference: nextReference('REC-', s.receptions.map((r) => r.reference)), facilityId, date: now(), category: w.category, declaredKg: w.weightKg, vehicleId: w.vehicleId, wasteRecordId: w.id, status: 'in_transit' }, ...s.receptions],
          activities: [{ id: newId('act'), date: now(), module: 'waste', action: 'send', label: `${w.reference} — envoyé vers ${fac.name}`, entityId: wasteId }, ...s.activities],
        };
      }),
    [mutate],
  );

  return { opAssign, opSetStatus, opComplete, complaintUpdate, complaintStatus, sendToFacility };
}

export type { Operation };
