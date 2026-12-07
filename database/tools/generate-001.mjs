// Generates migrations/001_fix_finalbill_carry_forward.sql from the ORIGINAL stored procedure
// definitions (docs/reference/sql/gymkhana). Re-run safe: it only writes the migration file.
//
// Root cause being fixed: the four sp_FinalBill* procedures carry the previous month's balance
// forward only from bills with isbill = 1. New-member registration bills were saved with
// isbill = 0, so those members got Opening Balance 0 on the next bill run.
// The member ledger (sp_LedgerDifferenceReport) counts ALL bills, so the fix makes the carry-forward
// agree with the ledger: a bill with isbill = 0 is carried forward when the member has no
// isbill = 1 bill for that same month (so nothing is ever counted twice).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const refDir = path.resolve(here, '../../docs/reference/sql/gymkhana');
const procs = [
  'sp_FinalBill',
  'sp_FinalBill_SingleMember',
  'sp_FinalBill_GenerateAndSave',
  'sp_FinalBill_GenerateAndSave_SingleMember',
];

const PREDICATE = `(
                  b.isbill = 1
                  OR ( b.isbill = 0
                       AND NOT EXISTS ( SELECT 1 FROM dbo.tblBillingMains fx
                                        WHERE fx.memberId = b.memberId
                                          AND fx.billingMonth = b.billingMonth
                                          AND fx.billingYear  = b.billingYear
                                          AND fx.isbill = 1 ) )
                )`;

let out = `-- 001_fix_finalbill_carry_forward.sql
-- Fixes the November "Opening Balance = 0" problem for members whose previous-month bill
-- was saved with isbill = 0 (e.g. new-member registration bills).
-- ADDITIVE / SAFE: only ALTERs 4 stored procedures. No table or data is touched.
-- The original definitions are saved automatically into dbo.schema_migration_backups
-- by the runner (see -- @backup lines), so this can be reverted with 001_revert.
`;
for (const p of procs) {
  const file = fs.readdirSync(refDir).find((f) => f.startsWith(p + '.P'));
  let def = fs.readFileSync(path.join(refDir, file), 'utf8').replace(/^﻿/, '');
  let hits = 0;
  def = def.replace(/(AND\s+)b\.isbill\s*=\s*1/gi, (_m, and) => { hits++; return and + PREDICATE; });
  if (!hits) throw new Error('no isbill predicate found in ' + p);
  def = def.replace(/^\s*CREATE\s+PROCEDURE/i, 'ALTER PROCEDURE');
  out += `\n-- @backup dbo.${p}\nGO\n${def.trim()}\nGO\n`;
  console.log(p, 'predicates replaced:', hits);
}
fs.writeFileSync(path.resolve(here, '../migrations/001_fix_finalbill_carry_forward.sql'), out);

// Revert script: re-creates the originals from the reference copies.
let rev = `-- 001_revert_finalbill_carry_forward.sql  (manual rollback; not auto-applied)\n`;
for (const p of procs) {
  const file = fs.readdirSync(refDir).find((f) => f.startsWith(p + '.P'));
  let def = fs.readFileSync(path.join(refDir, file), 'utf8').replace(/^﻿/, '').replace(/^\s*CREATE\s+PROCEDURE/i, 'ALTER PROCEDURE');
  rev += `\nGO\n${def.trim()}\nGO\n`;
}
fs.mkdirSync(path.resolve(here, '../rollback'), { recursive: true });
fs.writeFileSync(path.resolve(here, '../rollback/001_revert_finalbill_carry_forward.sql'), rev);
