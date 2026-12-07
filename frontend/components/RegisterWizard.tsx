'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useFieldArray, useForm, type UseFormReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Plus, Trash2, Upload } from 'lucide-react';
import { api, call } from '@/lib/api';
import { STATUS_CHOICES, TITLES, dayOf, fileUrl, step1Schema, step2Schema, step3Schema, step4Schema, step5Schema, step6Schema, today, uploadMemberFile, type UploadKind } from '@/lib/members';
import { ErrorState, Field, PageHeader, Skeleton, useAsync, useToast } from './ui';

const STEPS = ['Basic information', 'Membership status', 'Personal and contact', 'Family members', 'Documents', 'Facilities'];
const num = (v: unknown) => (v === '' || v == null ? undefined : Number(v));
const errBox = (m: string) => <p role="alert" className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark">{m}</p>;

/** One labelled input wired to react-hook-form. */
function Inp({ f, name, label, type = 'text', hint, list, disabled, className = '' }: { f: UseFormReturn<any>; name: string; label: string; type?: string; hint?: string; list?: string; disabled?: boolean; className?: string }) {
  const e = name.split('.').reduce((o: any, k) => o?.[k], f.formState.errors)?.message as string | undefined;
  const id = `w-${name.replace(/\./g, '-')}`;
  return (
    <div className={className}>
      <Field label={label} htmlFor={id} error={e} hint={hint}>
        <input id={id} type={type} step={type === 'number' ? 'any' : undefined} list={list} disabled={disabled} className={`input ${e ? 'input-error' : ''}`} aria-invalid={!!e} {...f.register(name)} />
      </Field>
    </div>
  );
}
function Sel({ f, name, label, options, hint, disabled, className = '' }: { f: UseFormReturn<any>; name: string; label: string; options: { value: string | number; label: string }[]; hint?: string; disabled?: boolean; className?: string }) {
  const e = name.split('.').reduce((o: any, k) => o?.[k], f.formState.errors)?.message as string | undefined;
  const id = `w-${name.replace(/\./g, '-')}`;
  return (
    <div className={className}>
      <Field label={label} htmlFor={id} error={e} hint={hint}>
        <select id={id} disabled={disabled} className={`input ${e ? 'input-error' : ''}`} aria-invalid={!!e} {...f.register(name)}>
          <option value="">Choose...</option>
          {options.map((o) => <option key={String(o.value)} value={o.value}>{o.label}</option>)}
        </select>
      </Field>
    </div>
  );
}

/** A file picker that uploads straight away and remembers the stored file name. */
function FilePick({ memberId, kind, label, value, onChange, accept = 'image/*,.pdf', error }: { memberId: string; kind: UploadKind; label: string; value?: string; onChange: (name: string) => void; accept?: string; error?: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const url = fileUrl(kind, memberId, value);
  return (
    <div>
      <p className="mb-1 text-sm font-medium">{label}</p>
      <label className={`btn btn-secondary cursor-pointer ${busy ? 'opacity-60' : ''}`}>
        <Upload className="h-4 w-4" /> {busy ? 'Uploading...' : value ? 'Replace file' : 'Choose file'}
        <input type="file" accept={accept} className="sr-only" aria-label={label} disabled={busy} onChange={async (e) => {
          const file = e.target.files?.[0]; if (!file) return;
          setBusy(true); setErr('');
          try { onChange(await uploadMemberFile(memberId, kind, file)); } catch (x: any) { setErr(x.message); } finally { setBusy(false); e.target.value = ''; }
        }} />
      </label>
      {value && <a href={url} target="_blank" rel="noreferrer" className="ml-3 text-sm text-crimson hover:underline">View uploaded file</a>}
      {(err || error) && <p role="alert" className="mt-1 text-xs font-medium text-crimson">{err || error}</p>}
    </div>
  );
}

interface Ctx { memberId: string; member: any; associates: any[]; documents: any[]; bankDetails: any[]; facilities: any[]; done: (n: number) => void; go: (n: number) => void; setMemberId: (id: string) => void }

// ------------------------------------------------------------------ step 1
function Step1({ c }: { c: Ctx }) {
  const m = c.member;
  const toast = useToast();
  const [err, setErr] = useState('');
  const types = useAsync(async () => ((await api<any>('/api/RegisterMembers/get-member-type')).data ?? []) as any[], []);
  const f = useForm<any>({
    resolver: zodResolver(step1Schema as any), mode: 'onTouched',
    defaultValues: m ? {
      memberId: m.memberId, memberType: m.memberType ?? '', title: m.title ?? '', fullName: m.fullName ?? '', dateOfBirth: dayOf(m.dateOfBirth), joiningDate: dayOf(m.joiningDate),
      memberShipAmount: m.memberShipAmount ?? 0, openingBalance: m.openingBalance ?? 0, effectiveDate: dayOf(m.effectiveDate), expirationDate: dayOf(m.expirationDate), stopBillGeneration: !!m.stopBillGeneration,
      bankDetails: c.bankDetails.map((b) => ({ bankName: b.bankName ?? '', chequeDate: dayOf(b.chequeDate), chequeNo: b.chequeNo ?? '', amount: b.amount ?? '', filePath: b.imageName ?? '' })),
    } : { memberId: '', memberType: '', title: '', fullName: '', dateOfBirth: '', joiningDate: today(), memberShipAmount: 0, openingBalance: 0, effectiveDate: today(), expirationDate: '', stopBillGeneration: false, bankDetails: [] },
  });
  const banks = useFieldArray({ control: f.control, name: 'bankDetails' });
  const id = f.watch('memberId');
  // the member-type list must be there before the select is drawn, or a saved type cannot be shown
  const waiting = types.loading;
  const submit = f.handleSubmit(async (v) => {
    setErr('');
    try {
      await call('/api/MemberRegistration/step1', { method: 'POST', body: { ...v, memberId: v.memberId.trim(), stopBillGeneration: v.stopBillGeneration ? 1 : 0, bankDetails: v.bankDetails.map((b: any) => ({ ...b, amount: num(b.amount) })) } });
      toast('ok', 'Basic information saved.');
      c.setMemberId(v.memberId.trim()); c.done(1); c.go(2);
    } catch (e: any) { setErr(e.message); }
  });
  if (waiting) return <Skeleton className="h-64 w-full" />;
  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      {err && errBox(err)}
      <div className="grid gap-4 sm:grid-cols-2">
        <Inp f={f} name="memberId" label="Member ID" hint="Format 01-000123-00" disabled={!!m} />
        <Sel f={f} name="memberType" label="Member type" options={(types.data ?? []).filter((t) => t.isActive || t.memberId === m?.memberType).map((t) => ({ value: t.memberId, label: t.memberDescription }))} />
        <Sel f={f} name="title" label="Title" options={TITLES.map((t) => ({ value: t, label: t }))} />
        <Inp f={f} name="fullName" label="Full name" />
        <Inp f={f} name="dateOfBirth" label="Date of birth" type="date" />
        <Inp f={f} name="joiningDate" label="Joining date" type="date" />
        <Inp f={f} name="memberShipAmount" label="Membership fee (Rs)" type="number" />
        <Inp f={f} name="openingBalance" label="Opening balance (Rs)" type="number" hint="What the member already owes when joining" />
        <Inp f={f} name="effectiveDate" label="Effective from" type="date" />
        <Inp f={f} name="expirationDate" label="Membership expires" type="date" hint="Optional" />
      </div>
      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-4 w-4 accent-[#A80000]" {...f.register('stopBillGeneration')} /> Do not generate monthly bills for this member</label>
      <fieldset className="space-y-3">
        <legend className="font-display text-lg font-semibold">Cheques and bank details</legend>
        {banks.fields.length === 0 && <p className="text-sm text-muted">None added. Add a row for each cheque received with the application.</p>}
        {banks.fields.map((b, i) => (
          <div key={b.id} className="card grid gap-3 p-4 sm:grid-cols-6">
            <Inp f={f} name={`bankDetails.${i}.bankName`} label="Bank" className="sm:col-span-2" />
            <Inp f={f} name={`bankDetails.${i}.chequeNo`} label="Cheque no." />
            <Inp f={f} name={`bankDetails.${i}.chequeDate`} label="Cheque date" type="date" />
            <Inp f={f} name={`bankDetails.${i}.amount`} label="Amount (Rs)" type="number" />
            <div className="flex items-end justify-between gap-2 sm:col-span-6">
              <FilePick memberId={id || 'new'} kind="bankcheque" label="Scan of the cheque" value={f.watch(`bankDetails.${i}.filePath`)} onChange={(n) => f.setValue(`bankDetails.${i}.filePath`, n, { shouldDirty: true })} />
              <button type="button" className="btn btn-secondary" onClick={() => banks.remove(i)} aria-label={`Remove cheque ${i + 1}`}><Trash2 className="h-4 w-4" /> Remove</button>
            </div>
          </div>
        ))}
        <button type="button" className="btn btn-secondary" onClick={() => banks.append({ bankName: '', chequeDate: '', chequeNo: '', amount: '', filePath: '' })}><Plus className="h-4 w-4" /> Add a cheque</button>
      </fieldset>
      <Actions busy={f.formState.isSubmitting} label="Save and continue" />
    </form>
  );
}

// ------------------------------------------------------------------ step 2
function Step2({ c }: { c: Ctx }) {
  const toast = useToast();
  const [err, setErr] = useState('');
  const f = useForm<any>({ resolver: zodResolver(step2Schema as any), defaultValues: { memberShipStatus: c.member?.memberShipStatus || '' } });
  const submit = f.handleSubmit(async (v) => {
    setErr('');
    try { await call('/api/MemberRegistration/step2', { method: 'POST', body: { memberId: c.memberId, memberShipStatus: v.memberShipStatus } }); toast('ok', 'Membership status saved.'); c.done(2); c.go(3); } catch (e: any) { setErr(e.message); }
  });
  return (
    <form onSubmit={submit} noValidate className="max-w-md space-y-6">
      {err && errBox(err)}
      <Sel f={f} name="memberShipStatus" label="Membership status" options={STATUS_CHOICES} hint="A new member is normally Active, or Waiting interview until the committee decides." />
      <Actions busy={f.formState.isSubmitting} label="Save and continue" back={() => c.go(1)} />
    </form>
  );
}

// ------------------------------------------------------------------ step 3
function Step3({ c }: { c: Ctx }) {
  const m = c.member ?? {};
  const toast = useToast();
  const [err, setErr] = useState('');
  const [photo, setPhoto] = useState<string>(m.imagePath && m.imagePath !== '-' ? m.imagePath : '');
  const cities = useAsync(async () => ((await api<any>('/api/RegisterMembers/get-cities')).data ?? []) as any[], []);
  const jobs = useAsync(async () => { try { return ((await api<any>('/api/Professions')).data ?? []) as any[]; } catch { return []; } }, []);
  const s = (v: unknown) => (v == null || v === '-' ? '' : String(v));
  const f = useForm<any>({
    resolver: zodResolver(step3Schema as any), mode: 'onTouched',
    defaultValues: {
      fatherName: s(m.lastName), gender: s(m.pGender), marriedStatus: s(m.marriedStatus), marriageAnniversary: dayOf(m.marriageAnniversary), nIC: s(m.nic), phone: s(m.phone), fax: s(m.fax), email: s(m.email), city: s(m.city), country: s(m.country) || 'Pakistan', pin: s(m.pin),
      bOccupation: s(m.bOccupation), bCompanyName: s(m.bCompanyName), bJobTitle: s(m.bJobTitle), memberShipCardNo: s(m.memberShipCardNo), cardExpiryDate: dayOf(m.cardExpiryDate), deviceId: s(m.deviceid), referenceMemberId: s(m.referenceMemberId), mdMemberShipManager: s(m.mdMemberShipManager), limit: m.limit ?? '',
      mName: s(m.mName), mPhone: s(m.mPhone), mEmail: s(m.mEmail), mCity: s(m.mCity), mFax: s(m.mFax), mAccountNo: s(m.mAccountNo), mContactInfo: s(m.mContactInfo), mBillingAddress: s(m.mBillingAddress),
    },
  });
  const submit = f.handleSubmit(async (v) => {
    setErr('');
    try { await call('/api/MemberRegistration/step3', { method: 'POST', body: { ...v, memberId: c.memberId, memberPhotoPath: photo, limit: num(v.limit) } }); toast('ok', 'Personal details saved.'); c.done(3); c.go(4); } catch (e: any) { setErr(e.message); }
  });
  return (
    <form onSubmit={submit} noValidate className="space-y-8">
      {err && errBox(err)}
      <datalist id="cities">{(cities.data ?? []).map((x) => <option key={x.id} value={x.cityName} />)}</datalist>
      <datalist id="jobs">{(jobs.data ?? []).map((x) => <option key={x.id} value={x.name} />)}</datalist>
      <section className="space-y-4"><h2 className="font-display text-lg font-semibold">Photo</h2>
        <div className="flex items-center gap-5">
          {photo ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={fileUrl('memberpic', c.memberId, photo)} alt="Member" className="h-24 w-24 rounded-full border border-line object-cover" /> : <div className="flex h-24 w-24 items-center justify-center rounded-full bg-paper text-xs text-muted">No photo</div>}
          <FilePick memberId={c.memberId} kind="memberpic" label="Member photo" accept="image/*" value={photo} onChange={setPhoto} />
        </div>
      </section>
      <section className="space-y-4"><h2 className="font-display text-lg font-semibold">Personal</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Inp f={f} name="fatherName" label="Father or husband name" />
          <Sel f={f} name="gender" label="Gender" options={[{ value: 'Male', label: 'Male' }, { value: 'Female', label: 'Female' }]} />
          <Inp f={f} name="nIC" label="CNIC" hint="Format 12345-1234567-1" />
          <Sel f={f} name="marriedStatus" label="Marital status" options={['Single', 'Married', 'Divorced', 'Widowed'].map((x) => ({ value: x, label: x }))} />
          <Inp f={f} name="marriageAnniversary" label="Marriage anniversary" type="date" />
          <Inp f={f} name="pin" label="App PIN" hint="4 to 10 digits; the member signs in to the club app with it" />
        </div>
      </section>
      <section className="space-y-4"><h2 className="font-display text-lg font-semibold">Contact</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Inp f={f} name="phone" label="Mobile" hint="03001234567" /><Inp f={f} name="email" label="E-mail" type="email" /><Inp f={f} name="fax" label="Fax" />
          <Inp f={f} name="city" label="City" list="cities" /><Inp f={f} name="country" label="Country" />
        </div>
      </section>
      <section className="space-y-4"><h2 className="font-display text-lg font-semibold">Work and club</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Inp f={f} name="bOccupation" label="Occupation" list="jobs" /><Inp f={f} name="bCompanyName" label="Company" /><Inp f={f} name="bJobTitle" label="Job title" />
          <Inp f={f} name="memberShipCardNo" label="Membership card number (RF)" /><Inp f={f} name="cardExpiryDate" label="Card expires" type="date" /><Inp f={f} name="limit" label="Credit limit (Rs)" type="number" hint="Most the member may owe on the restaurant account" />
          <Inp f={f} name="referenceMemberId" label="Introduced by (member ID)" /><Inp f={f} name="mdMemberShipManager" label="Membership manager" /><Inp f={f} name="deviceId" label="Phone device ID" hint="Set by the club app; normally leave as is" />
        </div>
      </section>
      <section className="space-y-4"><h2 className="font-display text-lg font-semibold">Billing contact</h2>
        <p className="text-sm text-muted">Where bills are sent, if different from the member.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Inp f={f} name="mName" label="Name" /><Inp f={f} name="mPhone" label="Mobile" /><Inp f={f} name="mEmail" label="E-mail" type="email" /><Inp f={f} name="mCity" label="City" list="cities" /><Inp f={f} name="mFax" label="Fax" /><Inp f={f} name="mAccountNo" label="Account number" />
          <Inp f={f} name="mBillingAddress" label="Billing address" className="sm:col-span-2" /><Inp f={f} name="mContactInfo" label="Other contact information" className="sm:col-span-2" />
        </div>
      </section>
      <Actions busy={f.formState.isSubmitting} label="Save and continue" back={() => c.go(2)} />
    </form>
  );
}

// ------------------------------------------------------------------ step 4
function Step4({ c }: { c: Ctx }) {
  const toast = useToast();
  const [err, setErr] = useState('');
  const rel = useAsync(async () => ((await api<any>('/api/RegisterMembers/get-member-relationships')).data ?? []) as any[], []);
  const f = useForm<any>({
    resolver: zodResolver(step4Schema as any), mode: 'onTouched',
    defaultValues: { associates: c.associates.map((a) => ({ memberName: a.memberName ?? '', relationToMainAccount: a.relationToMainAccount ?? '', memberRelationId: a.memberRelationId ?? '', memberGender: a.memberGender ?? '', memberDob: dayOf(a.memberDob), memberJoiningDate: dayOf(a.memberJoiningDate), cnic: a.cnic ?? '', rfcode: a.rfcode ?? '', associatePhotoPath: a.memberPic ?? '', ageLimit: a.ageLimit ?? '', memberAge: a.memberAge ?? '' })) },
  });
  const rows = useFieldArray({ control: f.control, name: 'associates' });
  const ageOf = (dob: string) => { if (!dob) return ''; const d = new Date(dob), n = new Date(); let a = n.getFullYear() - d.getFullYear(); if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--; return a >= 0 ? a : ''; };
  const submit = f.handleSubmit(async (v) => {
    setErr('');
    try { await call('/api/MemberRegistration/step4', { method: 'POST', body: { memberId: c.memberId, associates: v.associates.map((a: any) => ({ ...a, ageLimit: num(a.ageLimit), memberAge: num(a.memberAge) ?? num(ageOf(a.memberDob)) })) } }); toast('ok', 'Family members saved.'); c.done(4); c.go(5); } catch (e: any) { setErr(e.message); }
  });
  const relations = rel.data ?? [];
  if (rel.loading) return <Skeleton className="h-40 w-full" />;
  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {err && errBox(err)}
      <p className="text-sm text-muted">Spouse, children and other family members who may use the club with this membership. Saving replaces the list shown here.</p>
      {rows.fields.length === 0 && <p className="rounded-md border border-dashed border-line p-4 text-sm text-muted">No family members. Add one below, or continue without.</p>}
      {rows.fields.map((a, i) => (
        <div key={a.id} className="card grid gap-3 p-4 sm:grid-cols-6">
          <Inp f={f} name={`associates.${i}.memberName`} label="Name" className="sm:col-span-3" />
          <div className="sm:col-span-3">
            <Field label="Relation" htmlFor={`w-associates-${i}-relationToMainAccount`} error={(f.formState.errors as any).associates?.[i]?.relationToMainAccount?.message}>
              <select id={`w-associates-${i}-relationToMainAccount`} className="input" {...f.register(`associates.${i}.relationToMainAccount`, { onChange: (e) => f.setValue(`associates.${i}.memberRelationId`, relations.find((r) => r.relationShipName === e.target.value)?.relationShipId ?? '') })}>
                <option value="">Choose...</option>{relations.map((r) => <option key={r.id} value={r.relationShipName}>{r.relationShipName}</option>)}
              </select>
            </Field>
          </div>
          <Sel f={f} name={`associates.${i}.memberGender`} label="Gender" options={[{ value: 'Male', label: 'Male' }, { value: 'Female', label: 'Female' }]} className="sm:col-span-2" />
          <Inp f={f} name={`associates.${i}.memberDob`} label="Date of birth" type="date" className="sm:col-span-2" />
          <Inp f={f} name={`associates.${i}.memberJoiningDate`} label="Joined" type="date" className="sm:col-span-2" />
          <Inp f={f} name={`associates.${i}.cnic`} label="CNIC / B-form" className="sm:col-span-3" />
          <Inp f={f} name={`associates.${i}.rfcode`} label="Card number (RF)" className="sm:col-span-3" />
          <div className="flex items-end justify-between gap-2 sm:col-span-6">
            <FilePick memberId={c.memberId} kind="associatepic" label="Photo" accept="image/*" value={f.watch(`associates.${i}.associatePhotoPath`)} onChange={(n) => f.setValue(`associates.${i}.associatePhotoPath`, n, { shouldDirty: true })} />
            <button type="button" className="btn btn-secondary" onClick={() => rows.remove(i)} aria-label={`Remove family member ${i + 1}`}><Trash2 className="h-4 w-4" /> Remove</button>
          </div>
        </div>
      ))}
      <button type="button" className="btn btn-secondary" onClick={() => rows.append({ memberName: '', relationToMainAccount: '', memberRelationId: '', memberGender: '', memberDob: '', memberJoiningDate: today(), cnic: '', rfcode: '', associatePhotoPath: '', ageLimit: '', memberAge: '' })}><Plus className="h-4 w-4" /> Add a family member</button>
      <Actions busy={f.formState.isSubmitting} label="Save and continue" back={() => c.go(3)} />
    </form>
  );
}

// ------------------------------------------------------------------ step 5
function Step5({ c }: { c: Ctx }) {
  const toast = useToast();
  const [err, setErr] = useState('');
  const f = useForm<any>({ resolver: zodResolver(step5Schema as any), mode: 'onTouched', defaultValues: { documents: c.documents.map((d) => ({ documentName: d.documentName ?? '', documentPath: d.documentPath ?? '' })) } });
  const rows = useFieldArray({ control: f.control, name: 'documents' });
  const submit = f.handleSubmit(async (v) => {
    setErr('');
    try { await call('/api/MemberRegistration/step5', { method: 'POST', body: { memberId: c.memberId, documents: v.documents } }); toast('ok', 'Documents saved.'); c.done(5); c.go(6); } catch (e: any) { setErr(e.message); }
  });
  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {err && errBox(err)}
      <p className="text-sm text-muted">Scans or photos of the application form, CNIC, and other papers (images or PDF, up to 10 MB each). Saving replaces the list shown here.</p>
      {rows.fields.length === 0 && <p className="rounded-md border border-dashed border-line p-4 text-sm text-muted">No documents added.</p>}
      {rows.fields.map((d, i) => (
        <div key={d.id} className="card grid items-start gap-3 p-4 sm:grid-cols-6">
          <Inp f={f} name={`documents.${i}.documentName`} label="Document" className="sm:col-span-2" hint="For example CNIC copy" />
          <div className="sm:col-span-3"><FilePick memberId={c.memberId} kind="document" label="File" value={f.watch(`documents.${i}.documentPath`)} error={(f.formState.errors as any).documents?.[i]?.documentPath?.message} onChange={(n) => f.setValue(`documents.${i}.documentPath`, n, { shouldDirty: true, shouldValidate: true })} /></div>
          <div className="flex sm:justify-end sm:pt-6"><button type="button" className="btn btn-secondary" onClick={() => rows.remove(i)} aria-label={`Remove document ${i + 1}`}><Trash2 className="h-4 w-4" /></button></div>
        </div>
      ))}
      <button type="button" className="btn btn-secondary" onClick={() => rows.append({ documentName: '', documentPath: '' })}><Plus className="h-4 w-4" /> Add a document</button>
      <Actions busy={f.formState.isSubmitting} label="Save and continue" back={() => c.go(4)} />
    </form>
  );
}

// ------------------------------------------------------------------ step 6
function Step6({ c }: { c: Ctx }) {
  const toast = useToast();
  const router = useRouter();
  const [err, setErr] = useState('');
  const avail = useAsync(async () => { const j = await api<any>(`/api/RegisterMembers/facilities/member-type/${encodeURIComponent(c.member?.memberType ?? '')}`); return (j.responseCode === 204 ? [] : j.data ?? []) as any[]; }, [c.member?.memberType]);
  const f = useForm<any>({ resolver: zodResolver(step6Schema as any), defaultValues: { facilities: [], familyPackage: !!c.member?.familyPackage } });
  const rows = useFieldArray({ control: f.control, name: 'facilities' });
  useEffect(() => {
    if (!avail.data) return;
    const mine = new Map(c.facilities.map((x) => [x.facilityCode, x]));
    f.reset({ familyPackage: !!c.member?.familyPackage, facilities: avail.data.map((a) => { const x = mine.get(a.facilityCode); return { facilityCode: a.facilityCode, facilityDescription: a.facilityDescription, categoryName: a.categoryName && a.categoryName !== 'Unknown' ? a.categoryName : 'Other facilities', facilityRate: a.defaultRate, customizeRate: x ? x.customizeRate : a.defaultRate, activeDocDate: today(), deActiveDocDate: '', isActive: !!x, isAssociateMembers: false }; }) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avail.data]);
  const submit = f.handleSubmit(async (v) => {
    setErr('');
    try {
      const chosen = v.facilities.filter((x: any) => x.isActive).map((x: any) => ({ facilityCode: x.facilityCode, facilityRate: num(x.facilityRate), customizeRate: num(x.customizeRate) ?? 0, activeDocDate: x.activeDocDate, deActiveDocDate: x.deActiveDocDate, isActive: 1, isAssociateMembers: x.isAssociateMembers ? 1 : 0 }));
      await call('/api/MemberRegistration/step6', { method: 'POST', body: { memberId: c.memberId, facilities: chosen } });
      if (!!c.member?.familyPackage !== v.familyPackage) await call('/api/MemberRegistration/update-family-package', { method: 'POST', body: { memberId: c.memberId, familyPackage: v.familyPackage } });
      toast('ok', 'Registration finished.'); c.done(6);
      const id = (await api<any>(`/api/RegisterMembers/get-all-members?search=${encodeURIComponent(c.memberId)}`)).data?.find((x: any) => x.memberId === c.memberId)?.id;
      router.replace(id ? `/members/${id}` : '/members');
    } catch (e: any) { setErr(e.message); }
  });
  const groups = useMemo(() => [...new Set(rows.fields.map((r: any) => r.categoryName ?? 'Other'))], [rows.fields]);
  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      {err && errBox(err)}
      {!c.member?.memberType ? errBox('Complete step 1 first: the facilities offered depend on the member type.') : avail.loading ? <Skeleton className="h-40 w-full" /> : avail.error ? <ErrorState message={avail.error} onRetry={avail.reload} /> : rows.fields.length === 0 ? <p className="rounded-md border border-dashed border-line p-4 text-sm text-muted">No facilities are set up for this member type yet. Add rates under Setup, Facility rates.</p> : (
        groups.map((g) => (
          <section key={g as string} className="card overflow-x-auto"><h2 className="border-b border-line px-4 py-3 font-display text-lg font-semibold">{g as string}</h2>
            <table className="w-full min-w-[640px]"><thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-4 py-2">Charge</th><th className="px-4 py-2">Facility</th><th className="px-4 py-2 text-right">Standard rate</th><th className="px-4 py-2">This member's rate</th><th className="px-4 py-2">From</th></tr></thead>
              <tbody>{rows.fields.map((r: any, i) => (r.categoryName ?? 'Other') !== g ? null : (
                <tr key={r.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-2"><input type="checkbox" className="h-4 w-4 accent-[#A80000]" aria-label={`Charge ${r.facilityDescription}`} {...f.register(`facilities.${i}.isActive`)} /></td>
                  <td className="px-4 py-2 text-sm font-semibold">{r.facilityDescription}</td>
                  <td className="px-4 py-2 text-right text-sm tabular-nums">{Number(r.facilityRate ?? 0).toLocaleString('en-PK')}</td>
                  <td className="px-4 py-2"><input type="number" step="any" min="0" className="input h-9 w-32" aria-label={`Rate for ${r.facilityDescription}`} {...f.register(`facilities.${i}.customizeRate`)} /></td>
                  <td className="px-4 py-2"><input type="date" className="input h-9 w-40" aria-label={`Start date for ${r.facilityDescription}`} {...f.register(`facilities.${i}.activeDocDate`)} /></td>
                </tr>))}</tbody></table>
          </section>))
      )}
      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-4 w-4 accent-[#A80000]" {...f.register('familyPackage')} /> Family package (the whole family is covered by one membership)</label>
      <Actions busy={f.formState.isSubmitting} label="Finish registration" back={() => c.go(5)} />
    </form>
  );
}

function Actions({ busy, label, back }: { busy: boolean; label: string; back?: () => void }) {
  return (
    <div className="flex justify-between gap-2 border-t border-line pt-4">
      {back ? <button type="button" className="btn btn-secondary" onClick={back}>Back</button> : <span />}
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : label}</button>
    </div>
  );
}

// ------------------------------------------------------------------ the wizard
export function RegisterWizard() {
  const sp = useSearchParams();
  const router = useRouter();
  const [memberId, setMemberIdState] = useState(sp.get('m') ?? '');
  const [step, setStep] = useState(Number(sp.get('step')) || 1);
  const [doneSet, setDone] = useState<Set<number>>(new Set());
  const [rev, setRev] = useState(0);

  // everything already saved for this member (empty for a brand-new one)
  const load = useAsync(async () => {
    if (!memberId) return null;
    const list = await api<any>(`/api/RegisterMembers/get-all-members?search=${encodeURIComponent(memberId)}`);
    const id = (list.data ?? []).find((x: any) => x.memberId === memberId)?.id;
    if (!id) return null;
    const j = await api<any>(`/api/RegisterMembers/get-member/${id}`);
    const prog = await api<any>(`/api/MemberRegistration/progress/${encodeURIComponent(memberId)}`);
    return { ...j.data, steps: prog.data?.steps ?? [] };
  }, [memberId, rev]);

  useEffect(() => { if (load.data?.steps) setDone(new Set<number>(load.data.steps.filter((s: any) => s.isCompleted).map((s: any) => s.stepNumber))); }, [load.data]);

  const c: Ctx = {
    memberId, member: load.data?.member ?? null, associates: load.data?.associates ?? [], documents: load.data?.documents ?? [], bankDetails: load.data?.bankDetails ?? [], facilities: load.data?.facilities ?? [],
    done: (n) => { setDone((s) => new Set(s).add(n)); setRev((x) => x + 1); },
    go: (n) => { setStep(n); window.scrollTo({ top: 0 }); },
    setMemberId: (id) => { setMemberIdState(id); setRev((x) => x + 1); router.replace(`/members/register?m=${encodeURIComponent(id)}`); },
  };
  const exists = !!load.data?.member;
  const editing = !!sp.get('m');

  return (
    <>
      <PageHeader title={editing ? 'Edit member registration' : 'Register a member'} sub={memberId ? `Member ${memberId}. Each step is saved on its own, so you can leave and come back.` : 'Six short steps. Each one is saved as you go.'}
        action={exists && <Link href={`/members/${load.data.member.id}`} className="btn btn-secondary">View profile</Link>} />
      <ol aria-label="Registration steps" className="mb-6 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {STEPS.map((name, i) => {
          const n = i + 1, active = step === n, ok = doneSet.has(n), can = n === 1 || exists;
          return (
            <li key={n}>
              <button type="button" disabled={!can} aria-current={active ? 'step' : undefined} onClick={() => setStep(n)}
                className={`flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-sm ${active ? 'border-crimson bg-crimson-soft font-semibold text-crimson-dark' : 'border-line bg-white'} ${can ? 'hover:bg-paper' : 'opacity-50'}`}>
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${ok ? 'bg-ok text-white' : active ? 'bg-crimson text-white' : 'bg-paper text-muted'}`}>{ok ? <Check className="h-3.5 w-3.5" aria-label="done" /> : n}</span>
                <span>{name}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="card p-6">
        <h2 className="mb-5 font-display text-xl font-semibold">Step {step}: {STEPS[step - 1]}</h2>
        {load.loading && memberId ? <div className="space-y-3" role="status" aria-label="Loading"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-2/3" /></div> : load.error ? <ErrorState message={load.error} onRetry={load.reload} /> : memberId && !exists ? <p className="rounded-md border border-crimson/50 bg-crimson-soft px-3 py-2 text-sm text-crimson-dark" role="alert">Member {memberId} was not found. <Link href="/members/register" className="font-semibold underline">Start a new registration</Link>.</p> : (
          <div key={`${step}-${memberId}-${rev}`}>
            {step === 1 && <Step1 c={c} />}{step === 2 && <Step2 c={c} />}{step === 3 && <Step3 c={c} />}{step === 4 && <Step4 c={c} />}{step === 5 && <Step5 c={c} />}{step === 6 && <Step6 c={c} />}
          </div>
        )}
      </div>
    </>
  );
}
