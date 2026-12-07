// Day 5 (part A): payments, partial payments, credit notes, invoices and bills, bill-process steps, payment slips.
// Reads are compared with the OLD API on the same data. Writes go through the NEW API (then read back through the OLD one), on a throw-away member, and are removed again.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, canon, closeDb, loginToken, makeUser, oldApi, sql } from './helpers.js';

let superT: string, staffT: string;
const users: number[] = [];
const MID = '99-D5001-00';

async function clean() {
  await sql(`DELETE FROM payment_detail WHERE payment_id IN (SELECT id FROM payments WHERE memberId LIKE '99-D5%');
             DELETE FROM payments WHERE memberId LIKE '99-D5%';
             DELETE FROM tblBillingDetails WHERE billingId IN (SELECT id FROM tblBillingMains WHERE memberId LIKE '99-D5%');
             DELETE FROM tblBillingMains WHERE memberId LIKE '99-D5%';
             DELETE FROM tblInvoiceDetails WHERE invoiceId IN (SELECT id FROM tblInvoiceMasters WHERE memberId LIKE '99-D5%');
             DELETE FROM tblInvoiceMasters WHERE memberId LIKE '99-D5%';
             DELETE FROM tblCreditNoteDetails WHERE invoiceId IN (SELECT id FROM tblCreditNoteMasters WHERE memberId LIKE '99-D5%');
             DELETE FROM tblCreditNoteMasters WHERE memberId LIKE '99-D5%';
             DELETE FROM PaymentSlipSubmissions WHERE MemberId LIKE '99-D5%';
             DELETE FROM BillProcessMonthlyStatus WHERE BillingYear = 1999; DELETE FROM BillProcessSettings WHERE StepName LIKE 'E2E%';
             DELETE FROM tblMembers WHERE memberId LIKE '99-D5%';
             DELETE FROM TblLogs WHERE LogDescription LIKE '%99-D5%' OR LogDescription LIKE '%"InvoiceId":9999%'`);
}
beforeAll(async () => {
  const s = await makeUser('d5super', 1), t = await makeUser('d5staff', 1004);
  users.push(s.id, t.id);
  superT = await loginToken(s.email); staffT = await loginToken(t.email);
  await clean();
});
afterAll(async () => { await clean(); for (const id of users) await sql('DELETE FROM UserRoleRights WHERE UserId=@i; DELETE FROM users WHERE id=@i', { i: id }); await closeDb(); });

const get = (p: string) => api(p, { token: superT });
const post = (p: string, body: unknown, token = superT) => api(p, { token, method: 'POST', body });
const del = (p: string, token = superT) => api(p, { token, method: 'DELETE' });
const same = async (path: string, opts: { method?: string; body?: unknown } = {}) => {
  const [n, o] = [await api(path, { token: superT, method: opts.method, body: opts.body }), await oldApi(path, { method: opts.method, body: opts.body })];
  expect(n.status, path).toBe(o.status);
  expect(canon(n.json), path).toEqual(canon(o.json));
};

describe('Read parity with the old API', () => {
  let member = '', billId = 0, payId = 0, invId = 0;
  beforeAll(async () => {
    const r = (await sql(`SELECT TOP 1 p.id, p.memberId m, p.billId b FROM payments p JOIN tblMembers m ON m.memberId = p.memberId ORDER BY p.id DESC`))[0];
    member = r.m; billId = r.b; payId = r.id;
    invId = (await sql('SELECT TOP 1 id FROM tblInvoiceMasters WHERE isDelete = 0 ORDER BY id DESC'))[0].id;
  });
  it('received payments: pages, one payment, member info', async () => {
    for (const p of ['page=1&pageSize=5', 'page=2&pageSize=7', 'page=1&pageSize=30', 'page=9999&pageSize=30']) await same(`/api/BillReceived/bill-received-payments?${p}`);
    for (const id of [1, payId, 999999]) await same(`/api/BillReceived/payment/${id}`);
    await same(`/api/BillReceived/show-member-info?memberId=${encodeURIComponent(member)}`);
    await same(`/api/BillReceived/show-member-info?billId=${billId}`);
    await same('/api/BillReceived/show-member-info?memberId=NO-SUCH');
    await same('/api/BillReceived/show-member-info');
  });
  it('partial payments: pages and bill details', async () => {
    for (const p of ['page=1&pageSize=5', 'page=3&pageSize=9', 'page=9999&pageSize=30']) await same(`/api/PartialBillReceived/all-partial-payments?${p}`);
    await same(`/api/PartialBillReceived/partial-payment/bill-details?memberId=${encodeURIComponent(member)}`);
    await same('/api/PartialBillReceived/partial-payment/bill-details?memberId=NO-SUCH');
  });
  it('credit notes: search, lists, by id and member, logs', async () => {
    for (const p of ['/api/CreditNote/search-member?searchTerm=ali', '/api/CreditNote/search-member?searchTerm=', '/api/CreditNote/get-all-credits', '/api/CreditNote/get-credit-by-id?id=1', '/api/CreditNote/get-credit-by-id?id=0',
      `/api/CreditNote/get-credit-by-member?memberId=${encodeURIComponent(member)}`, '/api/CreditNote/get-credit-by-member?memberId=', '/api/CreditNote/get-credit-logs', `/api/CreditNote/get-credit-logs-by-member?memberId=${encodeURIComponent(member)}`]) await same(p);
  });
  it('invoices: search, facilities, lists, by id, bill records, logs', async () => {
    for (const p of ['/api/Invoice/search-member?searchTerm=ali', '/api/Invoice/search-member?searchTerm=01-0000', '/api/Invoice/search-member?searchTerm=', `/api/Invoice/search-member-facilities?query=a&memberId=${encodeURIComponent(member)}`, '/api/Invoice/search-member-facilities?query=&memberId=x',
      '/api/Invoice/get-all-invoices?page=1&pageSize=5', '/api/Invoice/get-all-invoices?page=2&pageSize=5', '/api/Invoice/get-all-invoices?page=99999&pageSize=30', `/api/Invoice/get-invoice-by-id?id=${invId}`, '/api/Invoice/get-invoice-by-id?id=0', '/api/Invoice/get-invoice-by-id?id=999999',
      '/api/Invoice/get-invoice-logs', `/api/Invoice/get-invoice-log-by-id?memberId=${encodeURIComponent(member)}`, '/api/Invoice/get-billing-logs', `/api/Invoice/get-billing-log-by-id?memberId=${encodeURIComponent(member)}`, '/api/Invoice/get-invoice-log-by-id?memberId=']) await same(p);
    const b = (await sql('SELECT TOP 1 memberId m, billingMonth mo, billingYear y FROM tblBillingMains WHERE memberId = @m ORDER BY id DESC', { m: member }))[0];
    await same(`/api/Invoice/search-member-bill-record?memberId=${encodeURIComponent(b.m)}&month=${b.mo}&year=${b.y}`);
    await same(`/api/Invoice/search-member-bill-record?memberId=${encodeURIComponent(b.m)}&month=13&year=2026`);
    await same(`/api/Invoice/search-member-bill-record?memberId=${encodeURIComponent(b.m)}&month=1&year=1999`);
  });
  it('bill-process steps and payment slips', async () => {
    for (const p of ['/api/BillProcess/settings', '/api/BillProcess/monthly-status?month=11&year=2026', '/api/BillProcess/monthly-status?month=13&year=2026', '/api/BillProcess/yearly-overview?year=2026', '/api/BillProcess/yearly-overview?year=0',
      '/api/PaymentSlips/admin/list', '/api/PaymentSlips/admin/summary', '/api/PaymentSlips/admin/1', `/api/PaymentSlips/my-slips?memberId=${encodeURIComponent(member)}`, '/api/PaymentSlips/my-slips?memberId=']) await same(p);
  });
});

describe('Who may do what', () => {
  it('needs a login; a user without rights is refused; the member app routes are open', async () => {
    for (const p of ['/api/BillReceived/payment/1', '/api/CreditNote/get-all-credits', '/api/Invoice/get-all-invoices', '/api/BillProcess/settings', '/api/PaymentSlips/admin/list']) { expect((await api(p)).status, p).toBe(401); expect((await api(p, { token: staffT })).status, p).toBe(403); }
    expect((await api('/api/PaymentSlips/my-slips?memberId=x')).status).toBe(200);
    expect((await api('/api/PaymentSlips/submit', { method: 'POST', body: {} })).status).toBe(200);
  });
});

describe('Bills, payments and partial payments', () => {
  const bill = (extra: object = {}) => ({ billingMain: { memberId: MID, billingMonth: 12, billingYear: 2026, billingDate: '2026-12-01T00:00:00', totalBill: 5000, createdBy: 1, ...extra }, billingDetails: [{ facilityId: '02001', facilityRate: 3000, quantity: 1, amount: 3000 }, { facilityId: '21001', facilityRate: 2000, quantity: 1, amount: 2000 }] });
  let billId = 0, payId = 0;
  it('a bill is added with defaults, and the old API sees it', async () => {
    await sql(`INSERT INTO tblMembers (memberId, memberType, fullName, memberShipStatus, familyPackage) VALUES (@m, '01', 'E2E Payer', 5, 0)`, { m: MID });
    const r = await post('/api/Invoice/add-bill', bill());
    expect(r.json).toMatchObject({ responseCode: 200, data: 'Bill added successfully.' });
    const b = (await sql('SELECT id, openingBalance, paid, balance, created_at createdAt FROM tblBillingMains WHERE memberId=@m', { m: MID }))[0];
    billId = b.id;
    expect(Number(b.openingBalance)).toBe(0); expect(Number(b.paid)).toBe(0); expect(Number(b.balance)).toBe(0); expect(b.createdAt).toBeTruthy();
    expect((await sql('SELECT COUNT(*) n FROM tblBillingDetails WHERE billingId=@b', { b: billId }))[0].n).toBe(2);
    const [n, o] = [await get(`/api/Invoice/search-member-bill-record?memberId=${MID}&month=12&year=2026`), await oldApi(`/api/Invoice/search-member-bill-record?memberId=${MID}&month=12&year=2026`)];
    expect(canon(n.json)).toEqual(canon(o.json));
    expect((await post('/api/Invoice/add-bill', { billingMain: { memberId: MID } })).json).toMatchObject({ responseCode: 400, responseMessage: 'Invalid bill data supplied.' });
  });
  it('payment: only for the member\'s last bill; it marks the bill paid and the details paid', async () => {
    expect((await post('/api/BillReceived/add-payment', { memberId: MID, billId: 1, paymentAmount: 5000, glCode: '1' })).json).toMatchObject({ responseCode: 500, responseMessage: 'You can only update the payment for the last bill.' });
    const r = await post('/api/BillReceived/add-payment', { memberId: MID, billId, paymentDate: '2026-12-03T00:00:00', paymentAmount: 5000, glCode: '1', slipNo: 'E2E1', createdBy: 1, createdAt: '2026-12-03T10:00:00', isPost: false });
    expect(r.json).toMatchObject({ responseCode: 200, responseMessage: 'Payment added successfully.', data: { payment: { memberId: MID, billId, paymentAmount: 5000, bill: null } } });
    payId = r.json.data.payment.id;
    expect(r.json.data.billDetails.map((d: any) => d.paidAmount)).toEqual([3000, 2000]);
    const b = (await sql('SELECT payment, balance, isPaid FROM tblBillingMains WHERE id=@i', { i: billId }))[0];
    expect([Number(b.payment), Number(b.balance), b.isPaid]).toEqual([5000, 0, 1]);
    expect((await sql('SELECT COUNT(*) n FROM payment_detail WHERE payment_id=@p', { p: payId }))[0].n).toBe(2);
    const [n, o] = [await get(`/api/BillReceived/payment/${payId}`), await oldApi(`/api/BillReceived/payment/${payId}`)];
    expect(canon(n.json)).toEqual(canon(o.json));
    expect(canon((await get(`/api/BillReceived/show-member-info?memberId=${MID}`)).json)).toEqual(canon((await oldApi(`/api/BillReceived/show-member-info?memberId=${MID}`)).json));
  });
  it('the paid bill cannot be deleted; the log has the payment', async () => {
    expect((await del(`/api/Invoice/delete-bill/${billId}`)).json).toMatchObject({ responseCode: 409, responseMessage: 'Cannot delete: Bill is already paid.' });
    const logs = await get(`/api/Invoice/get-billing-logs`);
    expect(logs.json.responseCode).toBe(200);
    expect((await sql(`SELECT COUNT(*) n FROM TblLogs WHERE TableId = 14 AND LogDescription LIKE '%${MID}%'`))[0].n).toBe(1);
  });
  it('the payment can be corrected (update) and then deleted: the bill returns to unpaid', async () => {
    const u = await post('/api/BillReceived/add-payment', { id: payId, memberId: MID, billId, paymentDate: '2026-12-03T00:00:00', paymentAmount: 5000, glCode: '1', slipNo: 'E2E1-fix', createdAt: '2026-12-03T10:00:00', isPost: false });
    expect(u.json).toMatchObject({ responseCode: 200, responseMessage: 'Payment updated successfully.', data: { payment: { id: payId, slipNo: 'E2E1-fix' } } });
    expect((await sql('SELECT COUNT(*) n FROM payment_detail WHERE payment_id=@p', { p: payId }))[0].n).toBe(2);
    expect((await post('/api/BillReceived/add-payment', { id: 999999, memberId: MID, billId })).json).toMatchObject({ responseCode: 400, responseMessage: 'Payment not found for update.' });
    expect((await del(`/api/BillReceived/payment/delete/${payId}`)).json).toMatchObject({ responseCode: 200, data: 'Payment deleted successfully.' });
    const b = (await sql('SELECT payment, balance FROM tblBillingMains WHERE id=@i', { i: billId }))[0];
    expect([Number(b.payment), Number(b.balance)]).toEqual([0, 5000]);
    expect((await sql('SELECT SUM(paid_amount) s FROM tblBillingDetails WHERE billingId=@b', { b: billId }))[0].s).toBe(0);
    expect((await del('/api/BillReceived/payment/delete/999999')).json).toMatchObject({ responseCode: 204, responseMessage: 'Payment not found.' });
  });
  it('partial payments add up; paying everything of a suspended member re-activates the account', async () => {
    const dets = await sql('SELECT id, facilityId FROM tblBillingDetails WHERE billingId=@b ORDER BY id', { b: billId });
    const pay = (amount: number, d: [number, number][]) => ({ payment: { memberId: MID, billId, paymentDate: '2026-12-03T00:00:00', paymentAmount: amount, glCode: '1', slipNo: 'E2E-P', createdBy: 1, createdAt: '2026-12-03T11:00:00', updatedAt: '2026-12-03T11:00:00' },
      details: d.map(([paid, total], i) => ({ billingDetailId: dets[i].id, facilityId: dets[i].facilityId, paidAmount: paid, totalPaidDetail: total })) });
    const first = await post('/api/PartialBillReceived/add-partial-payment', pay(2000, [[2000, 2000]]));
    expect(first.json).toMatchObject({ responseCode: 200, responseMessage: 'Partial payment added successfully.', data: { isUpdate: false, memberActivated: false } });
    let b = (await sql('SELECT payment, balance, isPaid FROM tblBillingMains WHERE id=@i', { i: billId }))[0];
    expect([Number(b.payment), Number(b.balance), b.isPaid]).toEqual([2000, 3000, 0]);
    expect((await sql('SELECT memberShipStatus s FROM tblMembers WHERE memberId=@m', { m: MID }))[0].s).toBe(5);
    const second = await post('/api/PartialBillReceived/add-partial-payment', pay(3000, [[1000, 3000], [2000, 2000]]));
    expect(second.json).toMatchObject({ responseCode: 200, responseMessage: 'Payment added successfully. Account has been activated.', data: { memberActivated: true } });
    b = (await sql('SELECT payment, balance, isPaid FROM tblBillingMains WHERE id=@i', { i: billId }))[0];
    expect([Number(b.payment), Number(b.balance), b.isPaid]).toEqual([5000, 0, 1]);
    expect((await sql('SELECT memberShipStatus s FROM tblMembers WHERE memberId=@m', { m: MID }))[0].s).toBe(1);
    const list = await get('/api/PartialBillReceived/all-partial-payments?page=1&pageSize=5');
    expect(list.json.data.partialPayments.some((x: any) => x.memberId === MID)).toBe(true);
    // the old API shows the same figures
    const [n, o] = [await get(`/api/PartialBillReceived/partial-payment/bill-details?memberId=${MID}`), await oldApi(`/api/PartialBillReceived/partial-payment/bill-details?memberId=${MID}`)];
    expect(canon(n.json)).toEqual(canon(o.json));
    expect((await post('/api/PartialBillReceived/add-partial-payment', { payment: { memberId: 'NO-SUCH' } })).json).toMatchObject({ responseCode: 400, responseMessage: 'Member not found.' });
    expect((await post('/api/PartialBillReceived/add-partial-payment', {})).json).toMatchObject({ responseCode: 400, responseMessage: 'Invalid payment request.' });
    // delete both: the bill is unpaid again, each detail back to 0
    for (const p of await sql('SELECT id FROM payments WHERE memberId=@m ORDER BY id DESC', { m: MID })) expect((await del(`/api/PartialBillReceived/partial-payment/delete/${p.id}`)).json).toMatchObject({ responseCode: 200, data: 'Partial payment deleted successfully.' });
    b = (await sql('SELECT payment, balance, isPaid FROM tblBillingMains WHERE id=@i', { i: billId }))[0];
    expect([Number(b.payment), Number(b.balance), b.isPaid]).toEqual([0, 5000, 0]);
    expect((await del('/api/PartialBillReceived/partial-payment/delete/999999')).json).toMatchObject({ responseCode: 400, responseMessage: 'Partial payment not found.' });
  });
  it('an unpaid bill can be deleted with its details', async () => {
    expect((await del('/api/Invoice/delete-bill/999999')).json).toMatchObject({ responseCode: 204, responseMessage: 'Bill not found.' });
    expect((await del(`/api/Invoice/delete-bill/${billId}`)).json).toMatchObject({ responseCode: 200, data: 'Bill deleted successfully.' });
    expect((await sql('SELECT COUNT(*) n FROM tblBillingDetails WHERE billingId=@b', { b: billId }))[0].n).toBe(0);
    expect((await sql('SELECT COUNT(*) n FROM tblBillingMains WHERE memberId=@m', { m: MID }))[0].n).toBe(0);
  });
});

describe('Invoices and credit notes', () => {
  const master = { memberId: MID, subTotalAmount: 5000, invoiceAmount: 5000, paymentMode: 'Credit', rowAddUser: '1', createdAt: '2026-12-03T09:00:00', updatedAt: '2026-12-03T09:00:00' };
  for (const kind of ['invoice', 'credit'] as const) {
    const base = kind === 'invoice' ? '/api/Invoice' : '/api/CreditNote';
    const body = (items: object[], m: object = master) => (kind === 'invoice' ? { invoiceMaster: m, tblInvoiceDetail: items } : { creditNoteMaster: m, creditNoteDetails: items });
    const key = kind === 'invoice' ? ['invoiceMaster', 'tblInvoiceDetail'] : ['creditNoteMaster', 'creditNoteDetails'];
    const save = kind === 'invoice' ? '/create-invoice' : '/create-credit';
    let id = 0;
    it(`${kind}: created with its lines; defaults applied; the old API reads it`, async () => {
      expect((await post(base + save, { ...body([]) })).json).toMatchObject({ responseCode: 400 });
      const r = await post(base + save, body([{ facilityCode: '21001', qty: 1, rate: 5000, amount: 5000 }, { facilityCode: '02001', qty: 2, rate: 100, amount: 200 }]));
      expect(r.json).toMatchObject({ responseCode: 200, responseMessage: kind === 'invoice' ? 'Invoice saved successfully.' : 'Credit note saved successfully.' });
      id = r.json.data[key[0]].id;
      expect(r.json.data[key[0]]).toMatchObject({ memberId: MID, isDelete: 0, invoiceAmount: 5000 });
      expect(r.json.data[key[1]]).toHaveLength(2);
      if (kind === 'invoice') expect(r.json.data[key[1]].map((d: any) => [d.taxamount, d.discount])).toEqual([[0, '0'], [0, '0']]);
      const q = kind === 'invoice' ? `/get-invoice-by-id?id=${id}` : `/get-credit-by-id?id=${id}`;
      const [n, o] = [await get(base + q), await oldApi(base + q)];
      expect(canon(n.json)).toEqual(canon(o.json));
    });
    it(`${kind}: updating keeps, changes and removes lines`, async () => {
      const cur = (await get(base + (kind === 'invoice' ? `/get-invoice-by-id?id=${id}` : `/get-credit-by-id?id=${id}`))).json.data;
      const lines = cur[key[1]];
      const r = await post(base + save, body([{ ...lines[0], rate: 4000, amount: 4000 }, { facilityCode: '09999', qty: 1, rate: 1, amount: 1 }], { ...cur[key[0]], invoiceAmount: 4001 }));
      expect(r.json.responseCode).toBe(200);
      expect(r.json.data[key[0]].invoiceAmount).toBe(4001);
      expect(r.json.data[key[1]].map((d: any) => d.rate).sort()).toEqual([1, 4000]);
      expect((await post(base + save, body([{ qty: 1 }], { id: 999999, memberId: MID }))).json).toMatchObject({ responseCode: kind === 'invoice' ? 204 : 400 });
    });
    it(`${kind}: found by member, logged, deleted`, async () => {
      const bm = kind === 'invoice' ? null : (await get(`${base}/get-credit-by-member?memberId=${MID}`)).json;
      if (bm) expect(bm.data).toHaveLength(1);
      expect((await sql(`SELECT COUNT(*) n FROM TblLogs WHERE TableId = ${kind === 'invoice' ? 7 : 13} AND LogDescription LIKE '%${MID}%'`))[0].n).toBe(2);
      if (kind === 'invoice') {
        const l = await get(`${base}/get-invoice-log-by-id?memberId=${MID}`);
        expect(l.json.data[0]).toMatchObject({ action: 'Update', data: { invoiceMaster: { memberId: MID } } });
        expect(canon((await oldApi(`${base}/get-invoice-log-by-id?memberId=${MID}`)).json)).toEqual(canon(l.json));
      }
      const r = await del(kind === 'invoice' ? `${base}/delete-invoice/${id}` : `${base}/delete-credit?id=${id}`);
      expect(r.json).toMatchObject(kind === 'invoice' ? { responseCode: 200, data: 'Invoice deleted successfully.' } : { responseCode: 200, responseMessage: 'Credit note deleted successfully.' });
      expect((await sql(`SELECT isDelete d FROM ${kind === 'invoice' ? 'tblInvoiceMasters' : 'tblCreditNoteMasters'} WHERE id=@i`, { i: id }))[0].d).toBe(1);
      expect((await sql(`SELECT COUNT(*) n FROM ${kind === 'invoice' ? 'tblInvoiceDetails' : 'tblCreditNoteDetails'} WHERE invoiceId=@i`, { i: id }))[0].n).toBe(kind === 'invoice' ? 0 : 2);
      expect((await get(base + (kind === 'invoice' ? `/get-invoice-by-id?id=${id}` : `/get-credit-by-id?id=${id}`))).json.responseCode).toBe(204);
    });
  }
});

describe('Bill-process steps and payment slips', () => {
  it('settings: create (name required, no duplicates), switch off, delete', async () => {
    expect((await post('/api/BillProcess/settings', { stepName: '  ' })).json).toMatchObject({ responseCode: 400, responseMessage: 'StepName is required.' });
    const c = await post('/api/BillProcess/settings', { stepName: ' E2E step ', stepOrder: 99 });
    expect(c.json).toMatchObject({ responseCode: 200, responseMessage: 'Setting created.', data: { stepName: 'E2E step', stepOrder: 99, isActive: true } });
    expect((await post('/api/BillProcess/settings', { stepName: 'E2E step' })).json.responseMessage).toBe('A setting with this name already exists.');
    const id = c.json.data.id;
    expect(canon((await get('/api/BillProcess/settings')).json)).toEqual(canon((await oldApi('/api/BillProcess/settings')).json));
    expect((await api(`/api/BillProcess/settings/${id}`, { token: superT, method: 'PUT', body: { isActive: false } })).json).toMatchObject({ responseCode: 200, data: { isActive: false } });
    expect((await post('/api/BillProcess/mark-step', { settingId: id, billingMonth: 1, billingYear: 1999, isDone: true })).json).toMatchObject({ responseCode: 400, responseMessage: 'Setting not found or inactive.' });
    expect((await del(`/api/BillProcess/settings/${id}`)).json).toMatchObject({ responseCode: 200, data: 'OK' });
    expect((await del(`/api/BillProcess/settings/${id}`)).json.responseMessage).toBe('Setting not found.');
  });
  it('marking a step done and pending is the same in both APIs', async () => {
    const sid = (await sql('SELECT TOP 1 id FROM BillProcessSettings WHERE isActive = 1 ORDER BY stepOrder'))[0].id;
    for (const bad of [{ settingId: 0, billingMonth: 1, billingYear: 1999 }, { settingId: sid, billingMonth: 13, billingYear: 1999 }]) expect((await post('/api/BillProcess/mark-step', bad)).json.responseCode).toBe(400);
    const d = await post('/api/BillProcess/mark-step', { settingId: sid, billingMonth: 1, billingYear: 1999, isDone: true, doneBy: 1 });
    expect(d.json).toMatchObject({ responseCode: 200, responseMessage: 'Step marked as done.', data: { isDone: true, doneBy: 1 } });
    expect(d.json.data.doneAt).toBeTruthy();
    expect(canon((await get('/api/BillProcess/monthly-status?month=1&year=1999')).json)).toEqual(canon((await oldApi('/api/BillProcess/monthly-status?month=1&year=1999')).json));
    const p = await post('/api/BillProcess/mark-step', { settingId: sid, billingMonth: 1, billingYear: 1999, isDone: false });
    expect(p.json).toMatchObject({ responseMessage: 'Step marked as pending.', data: { isDone: false, doneAt: null } });
    expect((await sql('SELECT COUNT(*) n FROM BillProcessMonthlyStatus WHERE BillingYear = 1999'))[0].n).toBe(1);
  });
  it('slips: the member app sends one, staff review it once', async () => {
    await sql(`IF NOT EXISTS (SELECT 1 FROM tblMembers WHERE memberId=@m) INSERT INTO tblMembers (memberId, memberType, fullName, familyPackage) VALUES (@m, '01', 'E2E Payer', 0)`, { m: MID });
    const send = (b: object) => api('/api/PaymentSlips/submit', { method: 'POST', body: b });
    expect((await send({ slipPhoto: 'x.jpg' })).json.responseMessage).toBe('MemberId is required.');
    expect((await send({ memberId: MID })).json.responseMessage).toBe('SlipPhoto is required.');
    expect((await send({ memberId: 'NO-SUCH', slipPhoto: 'x.jpg' })).json.responseMessage).toBe('Member not found.');
    const r = await send({ memberId: MID, slipPhoto: ' slip.jpg ', amount: 1500, depositDate: '2026-12-02T00:00:00', remarks: ' hello ' });
    expect(r.json).toMatchObject({ responseCode: 200, responseMessage: 'Slip submitted successfully.', data: { memberId: MID, slipPhoto: 'slip.jpg', amount: 1500, remarks: 'hello', status: 0 } });
    const id = r.json.data.id;
    const [n, o] = [await api(`/api/PaymentSlips/my-slips?memberId=${MID}`), await oldApi(`/api/PaymentSlips/my-slips?memberId=${MID}`)];
    expect(canon(n.json)).toEqual(canon(o.json));
    expect(canon((await get(`/api/PaymentSlips/admin/${id}`)).json)).toEqual(canon((await oldApi(`/api/PaymentSlips/admin/${id}`)).json));
    expect(canon((await get('/api/PaymentSlips/admin/list?status=0')).json)).toEqual(canon((await oldApi('/api/PaymentSlips/admin/list?status=0')).json));
    expect((await post('/api/PaymentSlips/admin-review', { id, status: 2 })).json.responseMessage).toBe('Remarks required when rejecting.');
    expect((await post('/api/PaymentSlips/admin-review', { id, status: 1, reviewedBy: 1 })).json).toMatchObject({ responseCode: 200, responseMessage: 'Slip posted.', data: { status: 1, reviewedBy: 1 } });
    expect((await post('/api/PaymentSlips/admin-review', { id, status: 1 })).json.responseMessage).toBe('Slip already Posted.');
    expect((await post('/api/PaymentSlips/admin-review', { id: 999999, status: 1 })).json.responseMessage).toBe('Slip not found.');
    expect(canon((await get('/api/PaymentSlips/admin/summary')).json)).toEqual(canon((await oldApi('/api/PaymentSlips/admin/summary')).json));
  });
});
