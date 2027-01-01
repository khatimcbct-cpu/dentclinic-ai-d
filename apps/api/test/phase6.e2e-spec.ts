import type { INestApplication } from '@nestjs/common';
import { createPrismaClient } from '@dentclinic/database';
import { addDaysIso, localIsoDate } from '@dentclinic/shared';
import { Client, createTestApp, resetDatabase, setupPayload, testDatabaseUrl } from './helpers.js';

const tz = 'Africa/Algiers';
const today = () => localIsoDate(new Date(), tz);
const year = () => today().slice(0, 4);

describe('Phase 6: finance, analytics and reports (e2e)', () => {
  const prisma = createPrismaClient({ url: testDatabaseUrl(), poolSize: 2 });
  let app: INestApplication;
  let admin: Client;
  let reception: Client;
  let accountant: Client;
  let roles: { id: string; key: string | null }[];
  let branchId: string;
  let drId: string;
  let patientA: string;
  let patientB: string;
  let scaling: string;
  let crown: string;

  async function staff(email: string, roleKey: string, extra: object = { allBranches: true }): Promise<Client> {
    const res = await admin.post('/users', {
      firstName: 'Test', lastName: roleKey, email, password: 'StaffPass2026', mustChangePassword: false, branchIds: [],
      roleIds: [roles.find((r) => r.key === roleKey)!.id], ...extra,
    });
    expect(res.status).toBe(201);
    const c = new Client(app);
    expect((await c.post('/auth/login', { email, password: 'StaffPass2026' })).status).toBe(200);
    return c;
  }

  const invoiceBody = (over: object = {}) => ({
    patientId: patientA,
    branchId,
    practitionerId: drId,
    lines: [
      { treatmentId: scaling, description: 'Détartrage', quantity: 3, unitPrice: 333_33, discount: 99 },
      { treatmentId: crown, description: 'Couronne céramique', quantity: 1, unitPrice: 25_000_00 },
    ],
    discount: 1_000_00,
    ...over,
  });

  beforeAll(async () => {
    await resetDatabase();
    app = await createTestApp();
    admin = new Client(app);
    await admin.post('/setup', setupPayload());
    roles = (await admin.get('/roles')).body;
    branchId = (await admin.get('/branches')).body[0].id;
    drId = (await admin.post('/practitioners', { firstName: 'Samir', lastName: 'Meziane', branchIds: [branchId] })).body.id;
    patientA = (await admin.post('/patients', { sex: 'MALE', firstName: 'Ali', lastName: 'Bensalem', phone: '0550123456' })).body.id;
    patientB = (await admin.post('/patients', { sex: 'FEMALE', firstName: 'Lina', lastName: 'Haddad', phone: '0661223344' })).body.id;
    expect(patientB).toBeTruthy();
    reception = await staff('reception@cabinet.dz', 'RECEPTIONIST');
    accountant = await staff('compta@cabinet.dz', 'ACCOUNTANT');
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('applies the default finance permissions per role', async () => {
    expect((await reception.get('/invoices')).status).toBe(200);
    expect((await reception.get('/expenses')).status).toBe(403);
    expect((await reception.get(`/reports?from=${today()}&to=${today()}`)).status).toBe(403);
    expect((await reception.post('/treatments', { name: 'X', price: 100 })).status).toBe(403);
    expect((await accountant.get('/expenses')).status).toBe(200);
    expect((await accountant.get(`/reports?from=${today()}&to=${today()}`)).status).toBe(200);
  });

  it('manages the price list', async () => {
    const a = await accountant.post('/treatments', { code: 'det', name: 'Détartrage', category: 'Soins', price: 3_000_00 });
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ code: 'DET', price: 3_000_00 });
    scaling = a.body.id;
    expect((await accountant.post('/treatments', { code: 'DET', name: 'Autre', price: 1 })).body.code).toBe('errors.treatmentCodeTaken');
    crown = (await accountant.post('/treatments', { code: 'CC', name: 'Couronne', price: 24_000_00 })).body.id;
    const upd = await accountant.put(`/treatments/${crown}`, { code: 'CC', name: 'Couronne céramique', price: 25_000_00 });
    expect(upd.body.price).toBe(25_000_00);
    const tmp = (await accountant.post('/treatments', { code: 'TMP', name: 'Temporaire', price: 0 })).body.id;
    expect((await accountant.delete(`/treatments/${tmp}`)).status).toBe(204);
    const list = (await reception.get('/treatments')).body as { id: string }[];
    expect(list.map((t) => t.id).sort()).toEqual([scaling, crown].sort());
  });

  it('creates, edits and issues invoices with exact totals and gap-free numbers', async () => {
    const draft = await reception.post('/invoices', invoiceBody());
    expect(draft.status).toBe(201);
    // 3 × 333.33 − 0.99 = 999.00; + 25 000.00 = 25 999.00; − 1 000.00 = 24 999.00
    expect(draft.body).toMatchObject({ status: 'DRAFT', number: null, subtotal: 25_999_00, discount: 1_000_00, total: 24_999_00, paid: 0, balance: 0 });
    expect(draft.body.lines.map((l: { total: number }) => l.total)).toEqual([999_00, 25_000_00]);

    const edited = await reception.put(`/invoices/${draft.body.id}`, invoiceBody({ discount: 0, notes: 'Plan de traitement en 2 séances' }));
    expect(edited.body.total).toBe(25_999_00);

    const issued = await reception.post(`/invoices/${draft.body.id}/issue`);
    expect(issued.status).toBe(200);
    expect(issued.body).toMatchObject({ status: 'ISSUED', number: `F${year()}-00001`, issueDate: today(), paymentState: 'UNPAID', balance: 25_999_00 });
    expect((await reception.put(`/invoices/${draft.body.id}`, invoiceBody())).body.code).toBe('errors.invoiceNotEditable');
    expect((await reception.delete(`/invoices/${draft.body.id}`)).status).toBe(409);

    const direct = await reception.post('/invoices', invoiceBody({ patientId: patientB, practitionerId: null, discount: 0, issue: true, lines: [{ description: 'Consultation', quantity: 1, unitPrice: 2_000_00 }] }));
    expect(direct.body.number).toBe(`F${year()}-00002`);

    const throwaway = await reception.post('/invoices', invoiceBody());
    expect((await reception.delete(`/invoices/${throwaway.body.id}`)).status).toBe(204);
    expect(await prisma.invoiceLine.count({ where: { invoiceId: throwaway.body.id } })).toBe(0);
  });

  it('returns the printable document with the issuer identity to finance.view holders', async () => {
    const list = await reception.get('/invoices?status=ISSUED');
    const id = list.body.items[0].id;
    const doc = await reception.get(`/invoices/${id}/document`);
    expect(doc.status).toBe(200);
    expect(doc.body.invoice.id).toBe(id);
    expect(doc.body.issuer.name).toBeTruthy();
    expect(doc.body.issuer.branch.name).toBeTruthy();
    const dentist = await staff('dr.document@cabinet.dz', 'DENTIST');
    expect((await dentist.get(`/invoices/${id}/document`)).status).toBe(403);
  });

  it('validates invoice input on the server', async () => {
    expect((await reception.post('/invoices', invoiceBody({ lines: [] }))).status).toBe(400);
    expect((await reception.post('/invoices', invoiceBody({ discount: 99_999_99 }))).body.issues[0].message).toBe('errors.discountTooHigh');
    expect((await reception.post('/invoices', invoiceBody({ lines: [{ description: 'x', quantity: 1, unitPrice: 10.5 }] }))).status).toBe(400);
    const appt = await admin.post('/appointments', { branchId, patientId: patientB, practitionerId: drId, date: addDaysIso(today(), 10), startTime: '10:00', durationMinutes: 30 });
    const mismatch = await reception.post('/invoices', invoiceBody({ appointmentId: appt.body.id }));
    expect(appt.status).toBe(201);
    expect(mismatch.body.code).toBe('errors.invoicePatientMismatch');
    expect((await reception.post('/invoices', invoiceBody({ appointmentId: appt.body.id, patientId: patientB }))).status).toBe(201);
  });

  it('records partial payments and never lets them exceed the balance', async () => {
    const inv = (await reception.get(`/invoices?search=F${year()}-00001`)).body.items[0];
    const p1 = await reception.post('/payments', { invoiceId: inv.id, amount: 10_000_00, method: 'CASH' });
    expect(p1.status).toBe(201);
    expect(p1.body).toMatchObject({ number: `R${year()}-00001`, amount: 10_000_00, method: 'CASH', receivedByName: 'Test RECEPTIONIST' });
    let detail = (await reception.get(`/invoices/${inv.id}`)).body;
    expect(detail).toMatchObject({ paid: 10_000_00, balance: 15_999_00, paymentState: 'PARTIAL' });

    const over = await reception.post('/payments', { invoiceId: inv.id, amount: 15_999_01, method: 'CIB' });
    expect(over.status).toBe(409);
    expect(over.body.code).toBe('errors.paymentExceedsBalance');

    // Two concurrent payments of the full balance: the row lock lets only one through.
    const results = await Promise.all([
      reception.post('/payments', { invoiceId: inv.id, amount: 15_999_00, method: 'EDAHABIA', reference: 'TX-1' }),
      reception.post('/payments', { invoiceId: inv.id, amount: 15_999_00, method: 'CCP', reference: 'TX-2' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    detail = (await reception.get(`/invoices/${inv.id}`)).body;
    expect(detail).toMatchObject({ paid: 25_999_00, balance: 0, paymentState: 'PAID' });
    expect(detail.payments).toHaveLength(2);

    const future = await reception.post('/payments', { invoiceId: inv.id, amount: 1, method: 'CASH', paidAt: new Date(Date.now() + 3_600_000).toISOString() });
    expect(future.body.code).toBe('errors.paymentInFuture');
    const draft = await reception.post('/invoices', invoiceBody());
    expect((await reception.post('/payments', { invoiceId: draft.body.id, amount: 100, method: 'CASH' })).body.code).toBe('errors.invoiceNotIssued');
  });

  it('cancels an invoice only after its payments are voided', async () => {
    const inv = (await reception.get(`/invoices?search=F${year()}-00002`)).body.items[0];
    const pay = await reception.post('/payments', { invoiceId: inv.id, amount: 500_00, method: 'CHEQUE', reference: 'CHQ 0042' });
    expect((await reception.post(`/invoices/${inv.id}/cancel`, { reason: 'Erreur de patient' })).status).toBe(403);
    expect((await accountant.post(`/invoices/${inv.id}/cancel`, { reason: 'Erreur de patient' })).body.code).toBe('errors.invoiceHasPayments');
    expect((await reception.post(`/payments/${pay.body.id}/void`, { reason: 'Saisie en double' })).status).toBe(403);
    const voided = await accountant.post(`/payments/${pay.body.id}/void`, { reason: 'Saisie en double' });
    expect(voided.body.voidedAt).toBeTruthy();
    expect((await accountant.post(`/payments/${pay.body.id}/void`, { reason: 'encore' })).body.code).toBe('errors.paymentVoided');
    const cancelled = await accountant.post(`/invoices/${inv.id}/cancel`, { reason: 'Erreur de patient' });
    expect(cancelled.body).toMatchObject({ status: 'CANCELLED', number: `F${year()}-00002`, paid: 0, balance: 0, cancelReason: 'Erreur de patient' });
    expect((await reception.post('/payments', { invoiceId: inv.id, amount: 100, method: 'CASH' })).body.code).toBe('errors.invoiceNotIssued');
    const actions = (await prisma.auditLog.findMany({ where: { entityId: { in: [inv.id, pay.body.id] } }, select: { action: true } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['invoices.issued', 'payments.recorded', 'payments.voided', 'invoices.cancelled']));
  });

  it('records and soft-deletes expenses', async () => {
    const e = await accountant.post('/expenses', { branchId, category: 'SUPPLIES', description: 'Gants nitrile', supplier: 'Dentex', amount: 4_500_00, method: 'CASH', expenseDate: today() });
    expect(e.status).toBe(201);
    await accountant.post('/expenses', { branchId, category: 'LABORATORY', description: 'Prothèse', amount: 12_000_00, method: 'BANK_TRANSFER', expenseDate: addDaysIso(today(), -3) });
    expect((await accountant.post('/expenses', { branchId, category: 'OTHER', description: 'Futur', amount: 1, method: 'CASH', expenseDate: addDaysIso(today(), 2) })).body.code).toBe('errors.expenseInFuture');
    const tmp = await accountant.post('/expenses', { branchId, category: 'OTHER', description: 'Erreur', amount: 100_00, method: 'CCP', expenseDate: today() });
    expect((await accountant.post(`/expenses/${tmp.body.id}/delete`, { reason: 'Doublon' })).status).toBe(204);
    const list = (await accountant.get(`/expenses?from=${addDaysIso(today(), -7)}&to=${today()}`)).body;
    expect(list.total).toBe(2);
    expect(list.sum).toBe(16_500_00);
    expect((await prisma.expense.findUnique({ where: { id: tmp.body.id } }))?.deleteReason).toBe('Doublon');
  });

  it('closes the cash register and locks the day', async () => {
    const day = await reception.get(`/cash/day?branchId=${branchId}&date=${today()}`);
    expect(day.status).toBe(200);
    expect(day.body).toMatchObject({ cashIn: 10_000_00, cashOut: 4_500_00, closing: null, suggestedOpening: 0 });
    // Whichever of the two concurrent payments went through (EDAHABIA or CCP).
    const electronic = day.body.byMethod.filter((m: { method: string }) => m.method === 'EDAHABIA' || m.method === 'CCP');
    expect(electronic.reduce((s: number, m: { received: number }) => s + m.received, 0)).toBe(15_999_00);

    const close = await reception.post('/cash/close', { branchId, date: today(), openingCash: 2_000_00, counted: 7_400_00, note: 'Écart à vérifier' });
    expect(close.status).toBe(201);
    // expected = 2 000 + 10 000 − 4 500 = 7 500; counted 7 400 → −100
    expect(close.body).toMatchObject({ expected: 7_500_00, counted: 7_400_00, difference: -100_00 });
    expect((await reception.post('/cash/close', { branchId, date: today(), openingCash: 0, counted: 0 })).body.code).toBe('errors.cashAlreadyClosed');
    expect((await reception.post('/cash/close', { branchId, date: addDaysIso(today(), 1), openingCash: 0, counted: 0 })).body.code).toBe('errors.cashDayFuture');

    const open = (await reception.post('/invoices', invoiceBody({ issue: true }))).body;
    expect((await reception.post('/payments', { invoiceId: open.id, amount: 100_00, method: 'CASH' })).body.code).toBe('errors.cashDayClosed');
    expect((await reception.post('/payments', { invoiceId: open.id, amount: 100_00, method: 'CIB' })).status).toBe(201);
    expect((await accountant.post('/expenses', { branchId, category: 'OTHER', description: 'Café', amount: 1_00, method: 'CASH', expenseDate: today() })).body.code).toBe('errors.cashDayClosed');

    expect((await reception.post(`/cash/closings/${close.body.id}/reopen`, { reason: 'Correction' })).status).toBe(403);
    expect((await accountant.post(`/cash/closings/${close.body.id}/reopen`, { reason: 'Correction' })).status).toBe(204);
    expect((await reception.post('/payments', { invoiceId: open.id, amount: 100_00, method: 'CASH' })).status).toBe(201);
    const reopened = await prisma.auditLog.findFirst({ where: { action: 'cash.reopened' } });
    expect(reopened?.metadata).toMatchObject({ difference: -100_00, reason: 'Correction' });
  });

  it('filters invoices by payment state and returns totals', async () => {
    const outstanding = (await reception.get('/invoices?payment=OUTSTANDING')).body;
    expect(outstanding.items.every((i: { balance: number; status: string }) => i.status === 'ISSUED' && i.balance > 0)).toBe(true);
    const paid = (await reception.get('/invoices?payment=PAID')).body;
    expect(paid.items.map((i: { number: string }) => i.number)).toEqual([`F${year()}-00001`]);
    const drafts = (await reception.get('/invoices?status=DRAFT')).body;
    expect(drafts.items.every((i: { number: string | null }) => i.number === null)).toBe(true);
    const totals = (await reception.get('/invoices/totals')).body;
    // F…00001 (25 999.00, paid) + F…00003 (24 999.00 with the 1 000.00 discount); the cancelled one is excluded.
    expect(totals).toMatchObject({ count: 2, invoiced: 25_999_00 + 24_999_00, paid: 25_999_00 + 200_00, balance: 24_999_00 - 200_00 });
  });

  it('keeps users to their branches', async () => {
    const other = await admin.post('/branches', { code: 'ORAN', name: 'Cabinet Oran', isActive: true });
    expect(other.status).toBe(201);
    const oranAccountant = await staff('oran@cabinet.dz', 'ACCOUNTANT', { allBranches: false, branchIds: [other.body.id] });
    expect((await oranAccountant.get('/invoices')).body.total).toBe(0);
    const inv = (await reception.get(`/invoices?search=F${year()}-00001`)).body.items[0];
    expect((await oranAccountant.get(`/invoices/${inv.id}`)).status).toBe(404);
    expect((await oranAccountant.post('/invoices', invoiceBody())).status).toBe(403);
    expect((await oranAccountant.get(`/cash/day?branchId=${branchId}&date=${today()}`)).status).toBe(403);
    expect((await oranAccountant.get(`/reports?from=${today()}&to=${today()}&branchId=${branchId}`)).status).toBe(403);
  });

  it('computes reports from the recorded data', async () => {
    const past = new Date(Date.now() - 2 * 86_400_000);
    const visits = [['COMPLETED', '08:00'], ['COMPLETED', '09:00'], ['NO_SHOW', '11:00']] as const;
    for (const [status, startTime] of visits) {
      const a = await admin.post('/appointments', { branchId, patientId: patientA, practitionerId: drId, date: addDaysIso(today(), 15), startTime, durationMinutes: 30 });
      expect(a.status).toBe(201);
      await prisma.appointment.update({ where: { id: a.body.id }, data: { status, startAt: past, endAt: new Date(past.getTime() + 1_800_000) } });
    }
    const from = addDaysIso(today(), -7);
    const res = await accountant.get(`/reports?from=${from}&to=${today()}`);
    expect(res.status).toBe(200);
    const { finance, activity, doctors } = res.body;
    expect(activity).toBeNull(); // accountants have reports.finance only
    expect(doctors).toBeNull();
    expect(finance.collected).toBe(10_000_00 + 15_999_00 + 100_00 + 100_00);
    expect(finance.invoiced).toBe(25_999_00 + 24_999_00);
    expect(finance.expenses).toBe(16_500_00);
    expect(finance.net).toBe(finance.collected - finance.expenses);
    expect(finance.outstanding).toMatchObject({ total: 24_999_00 - 200_00, invoices: 1 });
    expect(finance.outstanding.aging.d0_30).toBe(24_999_00 - 200_00);
    expect(finance.series).toHaveLength(8);
    expect(finance.byMethod.find((m: { method: string }) => m.method === 'CASH')).toMatchObject({ amount: 10_100_00, count: 2 });

    const full = (await admin.get(`/reports?from=${from}&to=${today()}&granularity=month`)).body;
    expect(full.activity.appointments).toMatchObject({ completed: 2, noShow: 1 });
    expect(full.activity.appointments.noShowRate).toBeCloseTo(1 / 3);
    expect(full.activity.patients).toMatchObject({ seen: 1, firstVisits: 1, returning: 0, newPatients: 2 });
    expect(full.doctors[0]).toMatchObject({ practitionerId: drId, completed: 2, noShows: 1, invoiced: 25_999_00 + 24_999_00, collected: finance.collected });
    expect(full.finance.series.length).toBeLessThanOrEqual(2);
    expect(full.telephony).toMatchObject({ inbound: 0, missedRate: null });
    expect(full.ai).toMatchObject({ conversations: 0, handoffRate: null });
  });

  it('exports CSV files for spreadsheets and logs the export', async () => {
    const from = addDaysIso(today(), -7);
    const res = await accountant.get(`/reports/export?dataset=payments&from=${from}&to=${today()}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain(`dentclinic-payments-${from}_${today()}.csv`);
    const text = res.text;
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.slice(1).trim().split('\r\n');
    expect(lines[0]).toBe('Numéro;Date du paiement;Facture;N° dossier;Patient;Mode de paiement;Référence;Montant;Reçu par;Annulé');
    expect(lines).toHaveLength(1 + 5); // header + 5 payments (one voided)
    expect(text).toContain('10000,00');
    expect(text).toContain('Saisie en double');

    const en = await accountant.get(`/reports/export?dataset=revenue&from=${from}&to=${today()}&locale=en`);
    expect(en.text.split('\r\n')[0]).toBe('\uFEFFPeriod,Invoiced,Collected,Expenses,Net');
    expect(en.text).toContain('50998.00'); // both invoices were issued today

    expect((await accountant.get(`/reports/export?dataset=appointments&from=${from}&to=${today()}`)).status).toBe(403);
    expect((await reception.get(`/reports/export?dataset=payments&from=${from}&to=${today()}`)).status).toBe(403);
    expect((await admin.get(`/reports/export?dataset=outstanding&from=${from}&to=${today()}`)).text).toContain('Bensalem Ali');
    expect(await prisma.auditLog.count({ where: { action: 'reports.exported' } })).toBe(3);
  });

  it('adds finance figures to the dashboard for allowed users only', async () => {
    const q = `/dashboard/summary?from=${addDaysIso(today(), -7)}&to=${today()}`;
    const adm = (await admin.get(q)).body;
    expect(adm.finance).toMatchObject({ collectedToday: 10_000_00 + 15_999_00 + 200_00, outstanding: 24_999_00 - 200_00, outstandingInvoices: 1, expenses: 16_500_00 });
    expect(adm.doctors[0]).toMatchObject({ name: 'Samir Meziane', completed: 2 });
    expect(adm.modules.find((m: { module: string }) => m.module === 'finance').available).toBe(true);
    const rec = (await reception.get(q)).body;
    expect(rec.finance).toBeNull();
    expect(rec.doctors).toBeNull();
  });
});
