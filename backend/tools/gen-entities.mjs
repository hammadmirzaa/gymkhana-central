// Reads the decompiled EF Core model classes + context mappings of the OLD API and writes
// src/entities/descriptors.generated.ts, so the new API can return the same JSON property names
// (e.g. property "Hall1" <-> column "Hall") without hand-copying 20 table definitions.
//   node tools/gen-entities.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ref = path.resolve(here, '../../docs/reference/decompiled-old-api');

const SOURCES = {
  gymkhana: { ns: 'GymKhana.GymKhanaModels', ctx: 'GymkhanaContext.cs',
    entities: ['Bank', 'MemberType', 'Facility', 'TblFacilitySegmentMaster', 'TblFacilitySegmentDetail', 'Profession', 'AffiliatedClub', 'ApplicationType',
      // Day 4: members and registration
      'TblMember', 'TblBankDetail', 'TblMembersAssociate', 'MemberDocument', 'TblMembersFacility', 'MembershipLog', 'MemberRegistrationProgress', 'IntorductoryLetter', 'City', 'TblMembersRelationShipe', 'SmsNumber',
      // Day 5: billing, payments, ledgers
      'Payment', 'PaymentDetail', 'TblBillingMain', 'TblBillingDetail', 'TblCreditNoteMaster', 'TblCreditNoteDetail', 'TblInvoiceMaster', 'TblInvoiceDetail', 'BillProcessSetting', 'BillProcessMonthlyStatus', 'PaymentSlipSubmission', 'TblFood', 'VwPaid',
      // Day 6: app calls
      'TblManualAttendance', 'Notification'] },
  hotel: { ns: 'GymKhana.HotelModels', ctx: 'HotelContext.cs',
    entities: ['CancelReason', 'Hall', 'TableNo', 'Dclossing', 'Mcate', 'Item', 'ItemDetail1', 'DiscountBank', 'DiscountCard', 'BillMain', 'BillDetail', 'Restaurant',
      // Day 6: restaurant, kitchen, tablet
      'Member', 'Staff', 'Setup', 'User', 'AspNetRole', 'KotMain', 'KotDetail', 'UseTable', 'TableType', 'Cart', 'TableReservation', 'RoomReservation', 'ReopenBillMain', 'ReopenBillDetail', 'DeletedBillMain', 'DeletedBillDetail', 'Cancel', 'TabelTransfer', 'GymPool', 'Show', 'Room', 'RoomCat', 'RoomOrder', 'RoomOrdersDetail'] },
  store: { ns: 'GymKhana.GeneralStoreModels', ctx: 'GeneralStoreContext.cs', entities: ['Department', 'Item'] },
};
const PRIM = { int: 'int', long: 'int', short: 'int', byte: 'int', decimal: 'num', double: 'num', float: 'num', bool: 'bool', string: 'str', DateTime: 'date', 'byte[]': 'bin', TimeSpan: 'str', Guid: 'str', DateOnly: 'dateonly', IntroLetterStatus: 'int', SlipSubmissionStatus: 'int' };

// .NET camelCase (Newtonsoft): lowercase the leading run of capitals, keeping the last one if a lowercase follows.
function camel(s) {
  if (!s || !/[A-Z]/.test(s[0])) return s;
  const chars = s.split('');
  for (let i = 0; i < chars.length; i++) {
    const hasNext = i + 1 < chars.length;
    if (i > 0 && hasNext && !/[A-Z]/.test(chars[i + 1])) break;
    chars[i] = chars[i].toLowerCase();
  }
  return chars.join('');
}

const out = {};
for (const [db, src] of Object.entries(SOURCES)) {
  const ctx = fs.readFileSync(path.join(ref, src.ns, src.ctx), 'utf8');
  for (const name of src.entities) {
    const model = fs.readFileSync(path.join(ref, src.ns, name + '.cs'), 'utf8');
    const props = [];
    for (const m of model.matchAll(/public\s+([\w<>?\[\]]+)\s+(\w+)\s*\{\s*get;\s*set;\s*\}/g)) {
      const [, t, pn] = m;
      const nullable = t.endsWith('?') || t === 'string' || t === 'byte[]';
      const base = t.replace('?', '');
      if (!(base in PRIM)) continue; // navigation property
      props.push({ pascal: pn, json: camel(pn), kind: PRIM[base], nullable, column: pn });
    }
    // find this entity's configuration block in the context
    const startRe = new RegExp(`EntityTypeBuilder<${name}> entity\\)`);
    const si = ctx.search(startRe);
    let table = null, key = null;
    if (si >= 0) {
      const next = ctx.indexOf('modelBuilder.Entity(', si + 10);
      const block = ctx.slice(si, next < 0 ? undefined : next);
      table = /entity\.To(?:Table|View)\("([^"]+)"/.exec(block)?.[1] ?? null;
      const hk = /entity\.HasKey\(\(\w+ \w+\) => (?:new \{([^}]+)\}|\w+\.(\w+))\)/.exec(block);
      if (hk) key = hk[1] ? [...hk[1].matchAll(/\w+\.(\w+)/g)].map((x) => x[1]) : [hk[2]];
      if (/entity\.HasNoKey\(\)/.test(block)) key = [];
      for (const pr of props) {
        const re = new RegExp(`entity\\.Property\\(\\(${name} e\\) => e\\.${pr.pascal}\\)([\\s\\S]*?);`);
        const pm = re.exec(block);
        const cn = pm && /\.HasColumnName\("([^"]+)"\)/.exec(pm[1]);
        if (cn) pr.column = cn[1];
      }
    }
    if (!table) { // default: DbSet name = table name; find the DbSet property for this entity
      const ds = new RegExp(`DbSet<${name}>\\s+(\\w+)`).exec(ctx);
      table = ds ? ds[1] : name;
    }
    if (!key) key = props.some((p) => p.pascal === 'Id') ? ['Id'] : [];
    out[`${db}.${name}`] = { db, entity: name, table, key, props };
  }
}

const dest = path.resolve(here, '../src/entities/descriptors.generated.ts');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest,
  `// GENERATED by tools/gen-entities.mjs from the decompiled old API. Do not edit by hand.\n` +
  `export interface Prop { pascal: string; json: string; kind: 'int' | 'num' | 'str' | 'bool' | 'date' | 'dateonly' | 'bin'; nullable: boolean; column: string }\n` +
  `export interface EntityDesc { db: 'gymkhana' | 'hotel' | 'store'; entity: string; table: string; key: string[]; props: Prop[] }\n` +
  `export const ENTITIES: Record<string, EntityDesc> = ${JSON.stringify(out, null, 1)};\n`);
for (const [k, v] of Object.entries(out)) console.log(k.padEnd(36), v.table.padEnd(28), 'key=' + JSON.stringify(v.key), v.props.length + ' props');
