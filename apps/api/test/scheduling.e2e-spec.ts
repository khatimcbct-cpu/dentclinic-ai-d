import type { INestApplication } from '@nestjs/common';
import { addDaysIso, localIsoDate } from '@dentclinic/shared';
import { Client, createTestApp, resetDatabase, setupPayload } from './helpers.js';

const today = localIsoDate(new Date(), 'Africa/Algiers');
const tomorrow = addDaysIso(today, 1);
const yesterday = addDaysIso(today, -1);

describe('Patients, practitioners, rooms and appointments (e2e)', () => {
  let app: INestApplication;
  let admin: Client;
  let mainBranch: string;
  let otherBranch: string;
  let drA: string;
  let drB: string;
  let room1: string;
  let otherRoom: string;
  let typeId: string;
  let p1: string;
  let p2: string;
  let roles: { id: string; key: string | null }[];

  const appt = (o: Record<string, unknown> = {}) => ({
    branchId: mainBranch, patientId: p1, practitionerId: drA, date: tomorrow, startTime: '10:00', durationMinutes: 30, ...o,
  });

  async function staff(email: string, roleKey: string, extra: Record<string, unknown>): Promise<Client> {
    const res = await admin.post('/users', {
      firstName: 'Test', lastName: roleKey, email, password: 'StaffPass2026', mustChangePassword: false,
      roleIds: [roles.find((r) => r.key === roleKey)!.id], ...extra,
    });
    expect(res.status).toBe(201);
    const c = new Client(app);
    expect((await c.post('/auth/login', { email, password: 'StaffPass2026' })).status).toBe(200);
    return c;
  }

  beforeAll(async () => {
    await resetDatabase();
    app = await createTestApp();
    admin = new Client(app);
    await admin.post('/setup', setupPayload());
    roles = (await admin.get('/roles')).body;
    mainBranch = (await admin.get('/branches')).body[0].id;
    otherBranch = (await admin.post('/branches', { name: 'Cabinet Oran', code: 'ORAN' })).body.id;
  });
  afterAll(async () => {
    await app.close();
  });

  it('grants the new permissions to system roles by default', async () => {
    const receptionist = roles.find((r) => r.key === 'RECEPTIONIST') as unknown as { permissions: string[] };
    expect(receptionist.permissions).toEqual(expect.arrayContaining(['patients.view', 'patients.create', 'appointments.create', 'appointments.cancel']));
    expect(receptionist.permissions).not.toContain('patients.archive');
  });

  describe('practitioners, rooms and types', () => {
    it('creates practitioners and refuses to link one account twice', async () => {
      const me = (await admin.get('/auth/me')).body;
      const a = await admin.post('/practitioners', { firstName: 'Samir', lastName: 'Meziane', branchIds: [mainBranch], color: 'teal', userId: me.id, phone: '0661 11 22 33' });
      expect(a.status).toBe(201);
      expect(a.body).toMatchObject({ color: 'teal', specialty: 'GENERAL', phone: '+213661112233', userName: 'Karim Haddad' });
      drA = a.body.id;
      const dup = await admin.post('/practitioners', { firstName: 'X', lastName: 'Y', branchIds: [mainBranch], userId: me.id });
      expect(dup.status).toBe(409);
      expect(dup.body.code).toBe('errors.practitionerUserTaken');
      const b = await admin.post('/practitioners', { firstName: 'Lina', lastName: 'Cherif', specialty: 'ORTHODONTICS', branchIds: [mainBranch, otherBranch] });
      drB = b.body.id;
      expect((await admin.get(`/practitioners?branchId=${otherBranch}`)).body.map((p: { id: string }) => p.id)).toEqual([drB]);
    });

    it('manages rooms per branch with unique names', async () => {
      const r = await admin.post('/rooms', { branchId: mainBranch, name: 'Fauteuil 1' });
      expect(r.status).toBe(201);
      room1 = r.body.id;
      const dup = await admin.post('/rooms', { branchId: mainBranch, name: 'Fauteuil 1' });
      expect(dup.status).toBe(409);
      expect(dup.body.code).toBe('errors.roomNameTaken');
      otherRoom = (await admin.post('/rooms', { branchId: otherBranch, name: 'Fauteuil 1' })).body.id;
      expect(otherRoom).toBeTruthy();
    });

    it('manages appointment types', async () => {
      const t = await admin.post('/appointment-types', { name: 'Détartrage', durationMinutes: 45, color: 'green' });
      expect(t.status).toBe(201);
      typeId = t.body.id;
      expect((await admin.post('/appointment-types', { name: 'Détartrage', durationMinutes: 30 })).body.code).toBe('errors.typeNameTaken');
      expect((await admin.post('/appointment-types', { name: 'Autre', durationMinutes: 33 })).status).toBe(400);
    });
  });

  describe('patients', () => {
    it('creates patients with sequential file numbers and validates input', async () => {
      const a = await admin.post('/patients', {
        firstName: 'Yacine', lastName: 'Bouzid', sex: 'MALE', dateOfBirth: '1990-05-17', phone: '0550 11 22 33',
        wilayaCode: '16', smsConsent: true, privacyNoticeAcknowledged: true, insuranceType: 'CNAS', insuranceNumber: '1234567890',
      });
      expect(a.status).toBe(201);
      expect(a.body).toMatchObject({ fileNumber: 'P-000001', phone: '+213550112233', dateOfBirth: '1990-05-17', insuranceType: 'CNAS' });
      expect(a.body.smsConsentAt).toBeTruthy();
      expect(a.body.whatsappConsentAt).toBeNull();
      p1 = a.body.id;

      const b = await admin.post('/patients', { firstName: 'Meriem', lastName: 'Saadi', sex: 'FEMALE', guardianName: 'Nadia Saadi', guardianPhone: '0770 98 76 54' });
      expect(b.body.fileNumber).toBe('P-000002');
      expect(b.body.phone).toBeNull();
      p2 = b.body.id;

      const bad = await admin.post('/patients', { firstName: 'No', lastName: 'Phone', sex: 'MALE' });
      expect(bad.status).toBe(400);
      expect(bad.body.issues).toEqual([{ path: 'phone', message: 'errors.patientPhoneRequired' }]);
    });

    it('allocates unique file numbers under concurrency', async () => {
      const results = await Promise.all(
        Array.from({ length: 6 }, (_, i) =>
          admin.post('/patients', { firstName: `Concurrent${i}`, lastName: 'Test', sex: 'MALE', phone: `0551 00 00 0${i}` }),
        ),
      );
      const numbers = results.map((r) => r.body.fileNumber).sort();
      expect(new Set(numbers).size).toBe(6);
      expect(numbers).toEqual(['P-000003', 'P-000004', 'P-000005', 'P-000006', 'P-000007', 'P-000008']);
    });

    it('finds duplicates and searches by name, phone and file number', async () => {
      const dups = await admin.get('/patients/duplicates?phone=%2B213550112233');
      expect(dups.body.map((d: { id: string }) => d.id)).toEqual([p1]);
      const byName = await admin.get('/patients/duplicates?firstName=Yacine&lastName=Bouzid');
      expect(byName.body).toHaveLength(1);

      expect((await admin.get('/patients?search=0550%2011')).body.items.map((p: { id: string }) => p.id)).toEqual([p1]);
      expect((await admin.get('/patients?search=bouzid%20yac')).body.total).toBe(1);
      expect((await admin.get('/patients?search=P-000002')).body.items[0].id).toBe(p2);
      expect((await admin.get('/patients?search=0770')).body.items[0].id).toBe(p2);
    });

    it('keeps consent dates on update and logs reads of the file', async () => {
      const before = (await admin.get(`/patients/${p1}`)).body;
      const res = await admin.put(`/patients/${p1}`, {
        firstName: 'Yacine', lastName: 'Bouzid', sex: 'MALE', dateOfBirth: '1990-05-17', phone: '0550112233',
        smsConsent: true, whatsappConsent: true, privacyNoticeAcknowledged: true, notes: 'Préfère les rendez-vous le matin',
      });
      expect(res.status).toBe(200);
      expect(res.body.smsConsentAt).toBe(before.smsConsentAt);
      expect(res.body.whatsappConsentAt).toBeTruthy();
      const audit = (await admin.get('/audit-logs?action=patients.')).body.items.map((i: { action: string }) => i.action);
      expect(audit).toEqual(expect.arrayContaining(['patients.created', 'patients.viewed', 'patients.updated']));
    });
  });

  describe('appointments', () => {
    let first: string;

    it('books an appointment and stores UTC with local display fields', async () => {
      const res = await admin.post('/appointments', appt({ roomId: room1, typeId, reason: 'Douleur' }));
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ date: tomorrow, startTime: '10:00', endTime: '10:30', durationMinutes: 30, status: 'SCHEDULED', source: 'FRONT_DESK' });
      expect(res.body.startAt).toBe(`${tomorrow}T09:00:00.000Z`);
      expect(res.body.patient.fileNumber).toBe('P-000001');
      first = res.body.id;
    });

    it('rejects overlaps for the practitioner, the room and the patient', async () => {
      const sameDoc = await admin.post('/appointments', appt({ patientId: p2, startTime: '10:15' }));
      expect(sameDoc.status).toBe(409);
      expect(sameDoc.body.code).toBe('errors.appointmentConflict');
      expect(sameDoc.body.issues).toEqual([{ path: 'practitionerId', message: 'errors.appointmentConflictPractitioner' }]);

      const sameRoom = await admin.post('/appointments', appt({ patientId: p2, practitionerId: drB, roomId: room1, startTime: '10:20' }));
      expect(sameRoom.body.issues).toEqual([{ path: 'roomId', message: 'errors.appointmentConflictRoom' }]);

      const samePatient = await admin.post('/appointments', appt({ practitionerId: drB, startTime: '09:45' }));
      expect(samePatient.body.issues).toEqual([{ path: 'patientId', message: 'errors.appointmentConflictPatient' }]);

      // The end is exclusive: back-to-back appointments are fine.
      expect((await admin.post('/appointments', appt({ patientId: p2, startTime: '10:30' }))).status).toBe(201);
    });

    it('lets only one of two simultaneous bookings for the same slot succeed', async () => {
      const [a, b] = await Promise.all([
        admin.post('/appointments', appt({ startTime: '14:00' })),
        admin.post('/appointments', appt({ patientId: p2, startTime: '14:00' })),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
    });

    it('refuses rooms from another branch and practitioners not working there', async () => {
      const room = await admin.post('/appointments', appt({ startTime: '16:00', roomId: otherRoom }));
      expect(room.status).toBe(400);
      expect(room.body.issues[0]).toEqual({ path: 'roomId', message: 'errors.roomBranchMismatch' });
      const doc = await admin.post('/appointments', appt({ branchId: otherBranch, startTime: '16:00' }));
      expect(doc.body.issues[0]).toEqual({ path: 'practitionerId', message: 'errors.practitionerUnavailable' });
    });

    it('follows the status lifecycle with separate cancel permission', async () => {
      expect((await admin.post(`/appointments/${first}/status`, { status: 'CONFIRMED' })).body.status).toBe('CONFIRMED');
      const skip = await admin.post(`/appointments/${first}/status`, { status: 'COMPLETED' });
      expect(skip.status).toBe(409);
      expect(skip.body.code).toBe('errors.invalidStatusTransition');
      expect((await admin.post(`/appointments/${first}/status`, { status: 'CANCELLED' })).status).toBe(400);
      const noShow = await admin.post(`/appointments/${first}/cancel`, { status: 'NO_SHOW' });
      expect(noShow.status).toBe(409);

      const cancelled = await admin.post(`/appointments/${first}/cancel`, { status: 'CANCELLED', cancelReason: 'Empêchement' });
      expect(cancelled.body).toMatchObject({ status: 'CANCELLED', cancelReason: 'Empêchement' });
      // The slot is free again.
      expect((await admin.post('/appointments', appt({ patientId: p2, practitionerId: drA, startTime: '10:00' }))).status).toBe(201);
    });

    it('marks past appointments as no-show and locks finished ones', async () => {
      const past = await admin.post('/appointments', appt({ date: yesterday, startTime: '09:00' }));
      expect(past.status).toBe(201);
      expect((await admin.post(`/appointments/${past.body.id}/cancel`, { status: 'NO_SHOW' })).body.status).toBe('NO_SHOW');

      const done = await admin.post('/appointments', appt({ date: yesterday, startTime: '11:00' }));
      for (const status of ['ARRIVED', 'IN_PROGRESS', 'COMPLETED']) {
        expect((await admin.post(`/appointments/${done.body.id}/status`, { status })).body.status).toBe(status);
      }
      const move = await admin.put(`/appointments/${done.body.id}`, appt({ date: yesterday, startTime: '12:00' }));
      expect(move.status).toBe(409);
      expect(move.body.code).toBe('errors.appointmentLocked');
      // Notes can still be completed.
      expect((await admin.put(`/appointments/${done.body.id}`, appt({ date: yesterday, startTime: '11:00', notes: 'RAS' }))).body.notes).toBe('RAS');

      const p = (await admin.get(`/patients/${p1}`)).body;
      expect(p.stats).toMatchObject({ completedAppointments: 1, noShows: 1 });
    });

    it('reschedules with conflict checks', async () => {
      const a = await admin.post('/appointments', appt({ startTime: '15:00' }));
      const moved = await admin.put(`/appointments/${a.body.id}`, appt({ startTime: '15:30', durationMinutes: 45 }));
      expect(moved.body).toMatchObject({ startTime: '15:30', endTime: '16:15' });
      const clash = await admin.put(`/appointments/${a.body.id}`, appt({ startTime: '13:45', durationMinutes: 30 }));
      expect(clash.status).toBe(409);
    });

    it('lists by range and by patient', async () => {
      const day = (await admin.get(`/appointments?from=${tomorrow}&to=${tomorrow}`)).body;
      expect(day.every((a: { date: string }) => a.date === tomorrow)).toBe(true);
      expect(day.map((a: { startTime: string }) => a.startTime)).toEqual([...day.map((a: { startTime: string }) => a.startTime)].sort());
      expect(day.some((a: { status: string }) => a.status === 'CANCELLED')).toBe(false);
      const withCancelled = (await admin.get(`/appointments?from=${tomorrow}&to=${tomorrow}&includeCancelled=true`)).body;
      expect(withCancelled.length).toBe(day.length + 1);
      const history = (await admin.get(`/appointments?patientId=${p1}`)).body;
      expect(history.every((a: { patient: { id: string } }) => a.patient.id === p1)).toBe(true);
      expect((await admin.get(`/appointments?from=${today}&to=${addDaysIso(today, 90)}`)).status).toBe(400);
    });

    it('archiving a patient cancels future appointments and blocks new bookings', async () => {
      const res = await admin.post(`/patients/${p2}/archive`);
      expect(res.body.isArchived).toBe(true);
      expect(res.body.stats.upcomingAppointments).toBe(0);
      const book = await admin.post('/appointments', appt({ patientId: p2, startTime: '17:00' }));
      expect(book.body.issues[0]).toEqual({ path: 'patientId', message: 'errors.patientArchived' });
      expect((await admin.get('/patients?status=archived')).body.items.map((p: { id: string }) => p.id)).toEqual([p2]);
      expect((await admin.put(`/patients/${p2}`, { firstName: 'M', lastName: 'S', sex: 'FEMALE', phone: '0550000000' })).body.code).toBe('errors.patientArchived');
      await admin.post(`/patients/${p2}/restore`);
    });

    it('refuses to delete a practitioner with upcoming appointments', async () => {
      const res = await admin.delete(`/practitioners/${drA}`);
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('errors.practitionerHasAppointments');
    });
  });

  describe('access control', () => {
    it('scopes appointments to the user branches', async () => {
      const r = await staff('reception.oran@example.dz', 'RECEPTIONIST', { allBranches: false, branchIds: [otherBranch] });
      const list = await r.get(`/appointments?from=${tomorrow}&to=${tomorrow}`);
      expect(list.status).toBe(200);
      expect(list.body).toEqual([]);
      const main = (await admin.get(`/appointments?from=${tomorrow}&to=${tomorrow}`)).body[0];
      expect((await r.get(`/appointments/${main.id}`)).status).toBe(404);
      expect((await r.post('/appointments', appt({ startTime: '18:00' }))).status).toBe(403);
      // Patients are shared by the whole clinic.
      expect((await r.get('/patients')).body.total).toBeGreaterThan(0);
      expect((await r.post(`/patients/${p1}/archive`)).status).toBe(403);
    });

    it('exposes opening hours to calendar users without full settings access', async () => {
      const r = await staff('reception2@example.dz', 'RECEPTIONIST', { allBranches: true });
      expect((await r.get('/settings')).status).toBe(403);
      const res = await r.get('/settings/schedule');
      expect(res.status).toBe(200);
      expect(res.body.workingHours.fri.open).toBe(false);
      expect(res.body.defaultAppointmentMinutes).toBe(30);
    });

    it('lets the accountant see patients but not the agenda', async () => {
      const acc = await staff('compta@example.dz', 'ACCOUNTANT', { allBranches: true });
      expect((await acc.get('/patients')).status).toBe(200);
      expect((await acc.get(`/appointments?from=${today}&to=${today}`)).status).toBe(403);
      const dash = (await acc.get(`/dashboard/summary?from=${today}&to=${today}`)).body;
      expect(dash.appointments).toBeNull();
      expect(dash.patients.active).toBeGreaterThan(0);
    });

    it('reports real scheduling figures on the dashboard', async () => {
      const dash = (await admin.get(`/dashboard/summary?from=${yesterday}&to=${tomorrow}`)).body;
      expect(dash.patients).toEqual({ active: 8, newInRange: 8 });
      expect(dash.appointments.completed).toBe(1);
      expect(dash.appointments.noShows).toBe(1);
      expect(dash.appointments.cancelled).toBeGreaterThanOrEqual(2);
      expect(dash.appointments.perDay).toHaveLength(3);
      expect(dash.modules.find((m: { module: string }) => m.module === 'appointments').available).toBe(true);
    });
  });
});
