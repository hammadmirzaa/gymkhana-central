import { z } from 'zod';
import { call, api } from './api';
import type { MasterConfig } from '@/components/MasterCrud';

const text = (label: string, max = 100) => z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long (most ${max} characters)`);
const optText = (max = 100) => z.string().trim().max(max, `Too long (most ${max} characters)`).optional().or(z.literal(''));
const num = (label: string, min = 0) => z.coerce.number({ error: `${label} must be a number` }).min(min, `${label} cannot be below ${min}`);
const optNum = (label: string) => z.preprocess((v) => (v === '' || v === null || v === undefined ? undefined : v), z.coerce.number({ error: `${label} must be a number` }).optional());
const yes = (v: any) => (v ? <span className="font-medium text-ok">Yes</span> : <span className="text-muted">No</span>);
const list = (j: any): any[] => (Array.isArray(j?.data) ? j.data : []);
const optsFrom = async (path: string, value: (r: any) => string | number, label: (r: any) => string) =>
  list(await call(path)).map((r) => ({ value: value(r), label: label(r) }));

export const FACILITY_CATEGORIES = [{ value: 1, label: 'Games' }, { value: 2, label: 'Festivals' }, { value: 3, label: 'Charges' }, { value: 4, label: 'Gym' }, { value: 5, label: 'Others' }];

export const SETUP: Record<string, MasterConfig> = {
  banks: {
    title: 'Banks', singular: 'Bank', right: 'BANK', sub: 'Bank and cash accounts that payments can be received into.',
    rowKey: (r) => r.id, search: (r) => `${r.bankName} ${r.glCode} ${r.accountNo ?? ''}`,
    columns: [{ label: 'Bank', render: (r) => <b>{r.bankName}</b> }, { label: 'GL code', render: (r) => <span className="font-mono text-xs">{r.glCode}</span> }, { label: 'Account no.', render: (r) => r.accountNo || '-' }, { label: 'Address', render: (r) => r.bankAddress || '-' }],
    fields: [{ name: 'bankName', label: 'Bank name' }, { name: 'glCode', label: 'GL code', hint: 'The account code from the chart of accounts, for example 05-01-0011' }, { name: 'accountNo', label: 'Account number' }, { name: 'bankAddress', label: 'Address' }],
    schema: z.object({ bankName: text('Bank name'), glCode: text('GL code', 30), accountNo: optText(40), bankAddress: optText(200) }),
    defaults: { bankName: '', glCode: '', accountNo: '', bankAddress: '' },
    load: async () => list(await call('/api/ManageBanks/get-all-banks')),
    save: async (v, e) => { await call('/api/ManageBanks/create-bank', { method: 'POST', body: { ...(e ?? {}), ...v, id: e?.id ?? 0 } }); },
    remove: async (r) => { await call(`/api/ManageBanks/delete-bank/${r.id}`, { method: 'DELETE' }); },
    deleteWarning: (r) => <>Delete <b>{r.bankName}</b>? A bank that already has payments cannot be deleted.</>,
  },
  'member-types': {
    title: 'Member types', singular: 'Member type', right: 'MEMBERTYPE', sub: 'The membership categories used for registration and billing.',
    rowKey: (r) => r.id, search: (r) => `${r.memberDescription} ${r.shortName ?? ''} ${r.memberId}`,
    columns: [{ label: 'Code', render: (r) => <span className="font-mono text-xs">{r.memberId}</span> }, { label: 'Description', render: (r) => <b>{r.memberDescription}</b> }, { label: 'Short name', render: (r) => r.shortName || '-' }, { label: 'Active', render: (r) => yes(r.isActive) }],
    fields: [{ name: 'memberDescription', label: 'Description' }, { name: 'shortName', label: 'Short name' }, { name: 'isActive', label: 'Active', type: 'checkbox' }],
    schema: z.object({ memberDescription: text('Description'), shortName: optText(20), isActive: z.boolean() }),
    defaults: { memberDescription: '', shortName: '', isActive: true },
    toForm: (r) => ({ memberDescription: r.memberDescription, shortName: r.shortName ?? '', isActive: !!r.isActive }),
    load: async () => list(await call('/api/MemberTypes/get-all-member-types')),
    save: async (v, e) => { await call('/api/MemberTypes/create-member-type', { method: 'POST', body: { ...(e ?? {}), ...v, isActive: v.isActive ? 1 : 0 } }); },
    remove: async (r) => { await call(`/api/MemberTypes/delete-member-type/${r.id}`, { method: 'DELETE' }); },
    deleteWarning: (r) => <>Delete the member type <b>{r.memberDescription}</b>? Members already registered under it may stop showing correctly - turn it off instead if you only want to stop using it.</>,
  },
  professions: {
    title: 'Professions', singular: 'Profession', right: 'PROFESSION', sub: 'Professions offered on the member registration form.',
    rowKey: (r) => r.id, search: (r) => r.name,
    columns: [{ label: 'Profession', render: (r) => <b>{r.name}</b> }, { label: 'Active', render: (r) => yes(r.isActive) }],
    fields: [{ name: 'name', label: 'Profession' }, { name: 'isActive', label: 'Active', type: 'checkbox' }],
    schema: z.object({ name: text('Profession', 80), isActive: z.boolean() }),
    defaults: { name: '', isActive: true },
    load: async () => ((await api<any>('/api/Professions')).data ?? []),
    save: async (v, e) => { await api(e ? `/api/Professions/${e.id}` : '/api/Professions', { method: e ? 'PUT' : 'POST', body: v }); },
    remove: async (r) => { await api(`/api/Professions/${r.id}`, { method: 'DELETE' }); },
    deleteWarning: (r) => <>Remove <b>{r.name}</b> from the list? Existing members keep their profession; it just stops being offered.</>,
  },
  'cancel-reasons': {
    title: 'Cancel reasons', singular: 'Cancel reason', right: 'CANCEL_REASON', sub: 'Reasons the restaurant and kitchen can pick when an order is cancelled.',
    rowKey: (r) => r.id, search: (r) => r.reasonDescription,
    columns: [{ label: 'Reason', render: (r) => <b>{r.reasonDescription}</b> }, { label: 'Active', render: (r) => yes(r.isActive) }],
    fields: [{ name: 'reasonDescription', label: 'Reason' }, { name: 'isActive', label: 'Active', type: 'checkbox' }],
    schema: z.object({ reasonDescription: text('Reason', 100), isActive: z.boolean() }),
    defaults: { reasonDescription: '', isActive: true },
    load: async () => ((await call<any>('/api/CancelReasons/All-List')).result ?? []),
    save: async (v, e) => { await call(e ? `/api/CancelReasons/update/${e.id}` : '/api/CancelReasons/create', { method: e ? 'PUT' : 'POST', body: v }); },
    remove: async (r) => { await call(`/api/CancelReasons/delete/${r.id}`, { method: 'DELETE' }); },
    toggle: { label: (r) => (r.isActive ? 'Turn off' : 'Turn on'), run: async (r) => { await call(`/api/CancelReasons/toggle-status/${r.id}`, { method: 'PUT' }); } },
  },
  'affiliated-clubs': {
    title: 'Affiliated clubs', singular: 'Club', right: 'AFFILIATED_CLUBS', sub: 'Clubs whose members are welcome here. Shown in the members\' mobile app.',
    rowKey: (r) => r.id, search: (r) => `${r.name} ${r.city ?? ''} ${r.country ?? ''}`,
    columns: [{ label: 'Club', render: (r) => <b>{r.name}</b> }, { label: 'City', render: (r) => r.city || '-' }, { label: 'Country', render: (r) => r.country || '-' }, { label: 'Phone', render: (r) => r.phone || '-' }],
    fields: [{ name: 'name', label: 'Club name' }, { name: 'city', label: 'City' }, { name: 'country', label: 'Country' }, { name: 'address', label: 'Address' }, { name: 'phone', label: 'Phone' }, { name: 'email', label: 'Email' }],
    schema: z.object({
      name: text('Club name', 120), city: optText(60), country: optText(60), address: optText(200), phone: optText(30),
      email: z.string().trim().max(120).email('Enter a valid email address').optional().or(z.literal('')),
    }),
    defaults: { name: '', city: '', country: '', address: '', phone: '', email: '' },
    toForm: (r) => ({ name: r.name ?? '', city: r.city ?? '', country: r.country ?? '', address: r.address ?? '', phone: r.phone ?? '', email: r.email ?? '' }),
    load: async () => list(await call('/api/AffiliatedClubs/Get-All')),
    save: async (v, e) => { await call(e ? `/api/AffiliatedClubs/${e.id}` : '/api/AffiliatedClubs', { method: e ? 'PUT' : 'POST', body: v }); },
    remove: async (r) => { await call(`/api/AffiliatedClubs/${r.id}`, { method: 'DELETE' }); },
  },
  halls: {
    title: 'Halls', singular: 'Hall', right: 'HALL', sub: 'The dining areas of the restaurant (for example Lawn, Gazebo, Rooms).',
    rowKey: (r) => r.id, search: (r) => r.hall1,
    columns: [{ label: 'Order', render: (r) => r.sno }, { label: 'Hall', render: (r) => <b>{r.hall1}</b> }],
    fields: [{ name: 'hall1', label: 'Hall name' }, { name: 'sno', label: 'Display order', type: 'number' }],
    schema: z.object({ hall1: text('Hall name', 50), sno: num('Display order', 1) }),
    defaults: { hall1: '', sno: '' },
    load: async () => list(await call('/api/Halls')),
    save: async (v, e) => { await call(e ? `/api/Halls/${e.id}` : '/api/Halls', { method: e ? 'PUT' : 'POST', body: { resId: 1, ...(e ?? {}), ...v } }); },
    remove: async (r) => { await call(`/api/Halls/${r.id}`, { method: 'DELETE' }); },
  },
  tables: {
    title: 'Tables', singular: 'Table', right: 'TABLE', sub: 'Tables in each hall, with the number of seats.',
    rowKey: (r) => r.id, search: (r) => `${r.tableNo1} ${r.hall ?? ''}`,
    columns: [{ label: 'Table', render: (r) => <b>{r.tableNo1}</b> }, { label: 'Hall', render: (r) => r.hall || '-' }, { label: 'Seats', render: (r) => r.seats }],
    fields: [{ name: 'tableNo1', label: 'Table name' }, { name: 'hall', label: 'Hall', type: 'select', optionsFrom: 'halls' }, { name: 'seats', label: 'Seats', type: 'number' }, { name: 'orderBy', label: 'Display order', type: 'number' }],
    schema: z.object({ tableNo1: text('Table name', 50), hall: text('Hall'), seats: num('Seats', 1), orderBy: optNum('Display order') }),
    defaults: { tableNo1: '', hall: '', seats: '', orderBy: '' },
    options: { halls: () => optsFrom('/api/Halls', (r) => r.hall1, (r) => r.hall1) },
    load: async () => list(await call('/api/TableNos')),
    save: async (v, e) => { await call(e ? `/api/TableNos/${e.id}` : '/api/TableNos', { method: e ? 'PUT' : 'POST', body: { resId: 1, typeId: 1, status: false, ...(e ?? {}), ...v } }); },
    remove: async (r) => { await call(`/api/TableNos/${r.id}`, { method: 'DELETE' }); },
  },
  departments: {
    title: 'Departments', singular: 'Department', right: 'DEPARTMENT', sub: 'Store and kitchen departments (for example Bar, Kitchen, Office).',
    rowKey: (r) => r.id, search: (r) => r.dname,
    columns: [{ label: 'Department', render: (r) => <b>{r.dname}</b> }],
    fields: [{ name: 'dname', label: 'Department name' }],
    schema: z.object({ dname: text('Department name', 50) }),
    defaults: { dname: '' },
    load: async () => list(await call('/api/Departments')),
    save: async (v, e) => { await call(e ? `/api/Departments/${e.id}` : '/api/Departments', { method: e ? 'PUT' : 'POST', body: { ...(e ?? {}), ...v } }); },
    remove: async (r) => { await call(`/api/Departments/${r.id}`, { method: 'DELETE' }); },
  },
  facilities: {
    title: 'Facilities', singular: 'Facility', right: 'FACILITY', sub: 'The main facility groups (for example Games, Gym, Charges). Rates are set under Facility rates.',
    rowKey: (r) => r.id, search: (r) => `${r.facilityDescription} ${r.facilityCode}`,
    columns: [{ label: 'Code', render: (r) => <span className="font-mono text-xs">{r.facilityCode}</span> }, { label: 'Facility', render: (r) => <b>{r.facilityDescription}</b> }, { label: 'Category', render: (r) => FACILITY_CATEGORIES.find((c) => c.value === r.category)?.label ?? '-' }, { label: 'Active', render: (r) => yes(r.isActive) }],
    fields: [{ name: 'facilityDescription', label: 'Facility name' }, { name: 'category', label: 'Category', type: 'select', options: FACILITY_CATEGORIES }, { name: 'incomeGlHead', label: 'Income GL code', hint: 'Optional' }, { name: 'receivableGlHead', label: 'Receivable GL code', hint: 'Optional' }, { name: 'isActive', label: 'Active', type: 'checkbox' }, { name: 'isPaid', label: 'Paid facility', type: 'checkbox' }, { name: 'isGuestAllowed', label: 'Guests allowed', type: 'checkbox' }, { name: 'isCreditToMember', label: 'Can be charged to the member account', type: 'checkbox' }],
    schema: z.object({ facilityDescription: text('Facility name', 100), category: z.coerce.number({ error: 'Choose a category' }).int().min(1, 'Choose a category').max(5, 'Choose a category'), incomeGlHead: optText(30), receivableGlHead: optText(30), isActive: z.boolean(), isPaid: z.boolean(), isGuestAllowed: z.boolean(), isCreditToMember: z.boolean() }),
    defaults: { facilityDescription: '', category: '', incomeGlHead: '', receivableGlHead: '', isActive: true, isPaid: true, isGuestAllowed: false, isCreditToMember: true },
    toForm: (r) => ({ facilityDescription: r.facilityDescription ?? '', category: r.category, incomeGlHead: r.incomeGlHead ?? '', receivableGlHead: r.receivableGlHead ?? '', isActive: !!r.isActive, isPaid: !!r.isPaid, isGuestAllowed: !!r.isGuestAllowed, isCreditToMember: !!r.isCreditToMember }),
    load: async () => list(await call('/api/Facilities/get-all-facilities')),
    save: async (v, e) => { const b = (x: boolean) => (x ? 1 : 0); await call('/api/Facilities/create-facility', { method: 'POST', body: { ...(e ?? {}), ...v, isActive: b(v.isActive), isPaid: b(v.isPaid), isGuestAllowed: b(v.isGuestAllowed), isCreditToMember: b(v.isCreditToMember), id: e?.id ?? 0 } }); },
    remove: async (r) => { await call(`/api/Facilities/delete-facility/${r.id}`, { method: 'DELETE' }); },
    deleteWarning: (r) => <>Delete <b>{r.facilityDescription}</b>? Rates and bills that use it may stop showing correctly. Turn it off instead if you only want to stop using it.</>,
  },
  'menu-categories': {
    title: 'Menu categories', singular: 'Category', right: 'MENU_CATEGORY', sub: 'The groups on the restaurant menu (for example Beverages, Chinese, Desserts).',
    rowKey: (r) => r.name, search: (r) => r.name,
    columns: [{ label: 'Category', render: (r) => <b>{r.name}</b> }, { label: 'Picture', render: (r) => r.imageUrl || '-' }],
    fields: [{ name: 'name', label: 'Category name' }, { name: 'imageUrl', label: 'Picture file', hint: 'Optional' }],
    schema: z.object({ name: text('Category name', 60), imageUrl: optText(200) }),
    defaults: { name: '', imageUrl: '' },
    toForm: (r) => ({ name: r.name, imageUrl: r.imageUrl ?? '' }),
    load: async () => ((await call<any>('/api/Mcates/list')).data?.data ?? []),
    save: async (v, e) => {
      if (!e) { await call('/api/Mcates/create', { method: 'POST', body: v }); return; }
      let name = e.name;
      if (v.name.trim() !== e.name) { await call(`/api/Mcates/rename?name=${encodeURIComponent(e.name)}`, { method: 'PUT', body: { newName: v.name } }); name = v.name.trim(); }
      await call(`/api/Mcates/update?name=${encodeURIComponent(name)}`, { method: 'PUT', body: { imageUrl: v.imageUrl } });
    },
    remove: async (r) => { await call(`/api/Mcates/delete?name=${encodeURIComponent(r.name)}`, { method: 'DELETE' }); },
  },
  'application-types': {
    title: 'Application types', singular: 'Application type', right: 'SETTINGS', sub: 'Which app a user or role belongs to (dashboard, restaurant, games...).',
    rowKey: (r) => r.id, search: (r) => r.applicationName,
    columns: [{ label: 'Name', render: (r) => <b>{r.applicationName}</b> }, { label: 'Active', render: (r) => yes(r.isActive) }],
    fields: [{ name: 'applicationName', label: 'Name' }, { name: 'isActive', label: 'Active', type: 'checkbox' }],
    schema: z.object({ applicationName: text('Name', 60), isActive: z.boolean() }),
    defaults: { applicationName: '', isActive: true },
    load: async () => ((await call<any>('/api/ApplicationTypes/All-List')).result ?? []),
    save: async (v, e) => { await call(e ? `/api/ApplicationTypes/update/${e.id}` : '/api/ApplicationTypes/create', { method: e ? 'PUT' : 'POST', body: v }); },
    remove: async (r) => { await call(`/api/ApplicationTypes/delete/${r.id}`, { method: 'DELETE' }); },
    toggle: { label: (r) => (r.isActive ? 'Turn off' : 'Turn on'), run: async (r) => { await call(`/api/ApplicationTypes/toggle-status/${r.id}`, { method: 'PUT' }); } },
    deleteWarning: (r) => <>Delete <b>{r.applicationName}</b>? One that is used by users or roles cannot be deleted.</>,
  },
  'discount-banks': {
    title: 'Discount banks', singular: 'Bank', right: 'DISCOUNT_CARDS', sub: 'Banks whose card holders get a discount in the restaurant.',
    rowKey: (r) => r.id, search: (r) => r.bankName,
    columns: [{ label: 'Bank', render: (r) => <b>{r.bankName}</b> }, { label: 'Active', render: (r) => yes(r.isActive) }],
    fields: [{ name: 'bankName', label: 'Bank name' }, { name: 'isActive', label: 'Active', type: 'checkbox' }],
    schema: z.object({ bankName: text('Bank name', 80), isActive: z.boolean() }),
    defaults: { bankName: '', isActive: true },
    toForm: (r) => ({ bankName: r.bankName, isActive: !!r.isActive }),
    load: async () => list(await call('/api/DiscountCards/discount-banks-list')),
    save: async (v, e) => {
      if (!e) { await call('/api/DiscountCards/create-discount-banks', { method: 'POST', body: { bankName: v.bankName } }); return; }
      await call(`/api/DiscountCards/discount-banks/${e.id}`, { method: 'PUT', body: { bankName: v.bankName, isActive: v.isActive } });
    },
    remove: async (r) => { await call(`/api/DiscountCards/discount-banks/${r.id}`, { method: 'DELETE' }); },
    toggle: { label: (r) => (r.isActive ? 'Turn off' : 'Turn on'), run: async (r) => { await call(`/api/DiscountCards/discount-banks/${r.id}`, { method: 'PUT', body: { isActive: !r.isActive } }); } },
    deleteWarning: (r) => <>Delete <b>{r.bankName}</b>? A bank that still has cards cannot be deleted - remove its cards first, or turn it off.</>,
  },
  'discount-cards': {
    title: 'Discount cards', singular: 'Card', right: 'DISCOUNT_CARDS', sub: 'The percentage each bank card takes off a restaurant bill, with an optional maximum.',
    rowKey: (r) => r.id, search: (r) => `${r.bankName} ${r.cardType} ${r.cardNetwork ?? ''}`,
    columns: [{ label: 'Bank', render: (r) => <b>{r.bankName}</b> }, { label: 'Card', render: (r) => `${r.cardType}${r.cardNetwork ? ' ' + r.cardNetwork : ''}` }, { label: 'Discount', render: (r) => `${r.discountPercent}%` }, { label: 'Most off one bill', render: (r) => (r.maxDiscountCap ? `Rs ${Number(r.maxDiscountCap).toLocaleString('en-PK')}` : 'No limit') }, { label: 'Active', render: (r) => yes(r.isActive) }],
    fields: [
      { name: 'bankId', label: 'Bank', type: 'select', optionsFrom: 'banks' },
      { name: 'cardType', label: 'Card type', type: 'select', options: [{ value: 'Credit', label: 'Credit' }, { value: 'Debit', label: 'Debit' }] },
      { name: 'cardNetwork', label: 'Network', hint: 'For example Visa or MasterCard. Optional.' },
      { name: 'discountPercent', label: 'Discount %', type: 'number', hint: 'Between 0.01 and 100' },
      { name: 'maxDiscountCap', label: 'Most off one bill (Rs)', type: 'number', hint: 'Leave empty for no limit' },
      { name: 'isActive', label: 'Active', type: 'checkbox' },
    ],
    schema: z.object({ bankId: z.coerce.number({ error: 'Choose a bank' }).int().min(1, 'Choose a bank'), cardType: z.string().min(1, 'Choose the card type'), cardNetwork: optText(40), discountPercent: z.coerce.number({ error: 'Enter the discount percent' }).gt(0, 'Must be more than 0').max(100, 'Cannot be more than 100'), maxDiscountCap: optNum('Limit'), isActive: z.boolean() }),
    defaults: { bankId: '', cardType: '', cardNetwork: '', discountPercent: '', maxDiscountCap: '', isActive: true },
    toForm: (r) => ({ bankId: r.bankId, cardType: r.cardType, cardNetwork: r.cardNetwork ?? '', discountPercent: r.discountPercent, maxDiscountCap: r.maxDiscountCap ?? '', isActive: !!r.isActive }),
    options: { banks: () => optsFrom('/api/DiscountCards/discount-banks-list', (r) => r.id, (r) => r.bankName) },
    load: async () => list(await call('/api/DiscountCards/discount-cards')),
    save: async (v, e) => {
      const body = { bankId: v.bankId, cardType: v.cardType, cardNetwork: v.cardNetwork ?? '', discountPercent: v.discountPercent, maxDiscountCap: v.maxDiscountCap ?? 0 };
      if (!e) { await call('/api/DiscountCards/discount-cards', { method: 'POST', body }); return; }
      await call(`/api/DiscountCards/discount-cards/${e.id}`, { method: 'PUT', body: { ...body, isActive: v.isActive } });
    },
    remove: async (r) => { await call(`/api/DiscountCards/discount-cards/${r.id}`, { method: 'DELETE' }); },
    toggle: { label: (r) => (r.isActive ? 'Turn off' : 'Turn on'), run: async (r) => { await call(`/api/DiscountCards/discount-cards/${r.id}`, { method: 'PUT', body: { isActive: !r.isActive } }); } },
    deleteWarning: (r) => <>Delete the <b>{r.bankName} {r.cardType}</b> card? Bills already paid with it are not changed.</>,
  },
};
