# Day 1 and Day 2 report

## Day 1 - foundation and billing carry-forward
**Root cause (confirmed on the data):** 48 new-member registration bills (Rs 3,000 each, October) were saved with
`isbill = 0`. All four `sp_FinalBill*` procedures carried balances forward only from `isbill = 1`, so those 48
members got Opening Balance 0 in November. The member ledger counts every bill, so the two disagreed.

**Fix (migration `001`):** the carry-forward now also takes an `isbill = 0` bill when the member has no
`isbill = 1` bill for that same month (never counted twice). Tested by regenerating one affected member inside a
rolled-back transaction: opening 0 -> 3,000, total 3,000 -> 6,000. Originals are saved for rollback.
Because the procedures live in the database, the OLD software benefits from the fix too.

**New for accounts staff:** "Check opening balances" lists every bill whose opening differs from last month's
closing and corrects the selected ones in one click (audit-logged) - no more typing figures row by row,
and no engineer needed (permission `FINAL_BILL` edit).

**Already-generated November bills are NOT changed automatically.** Open Monthly bills -> November 2026 ->
step 2 to correct the 48 when the GM agrees.

## Day 2 - login, security, permissions
- Login with the same passwords (bcrypt `$2y$`/`$2b$`); users created in either system can sign in to the other.
- **The old API had no authentication at all** (no `[Authorize]` anywhere; anyone who could reach the server
  could read or change data). Every call now needs a signed token, rights are checked on the server, Super Admin is never locked out.
- Sign-in lock after 5 wrong passwords (15 min). Security headers via helmet.
- 36 endpoints rebuilt (Auth 10, Roles 7, Rights 6, UserRoleRights 13) - same URLs and JSON, checked against the old API.
- Screens: sign-in, Users, Roles, Access rights (roles AND individual people), Rights list, My password.

### Intentional differences from the old system (all hardening)
1. Assigning rights to a role no longer deletes individual users' personal exceptions (the old code did).
2. You can change only your own password via change-password (old API allowed anyone's with the old password).
3. A user cannot delete their own account; new users need a password of 6+ characters.
4. `resturantId` is kept (null) in the login result for compatibility. Login result now also contains `token`.
5. New endpoints: `GET /api/UserRoleRights/user/{id}/matrix`, `GET /api/FinalBill/member-types`, `POST /api/FinalBill/opening-balance-check`.

## Needs a decision from the GM / you
1. **Roles with no rights:** only Super Admin (73) and Management (26) have rights. Manager, Admin, FOC, Staff, Rooms, reception, games have none - they see nothing in the dashboard (same as the old dashboard, now enforced by the server). Which screens should each get? Use Access rights, or tell me the list.
2. **Mobile / tablet / WhatsApp-member endpoints** (about 60 under MobileAPIs/TabAPIs) must stay open to the apps until those apps are updated - they are ported on Day 6 onward with their own rules.
3. **Login photo:** I could not find the club's official website. Set `NEXT_PUBLIC_LOGIN_IMAGE_URL` to a photo URL; a branded panel shows until then.
4. **System name:** "Gymkhana Central" (alternatives: "Crown Desk", "Gymkhana One").
5. `appsettings.json` contains live payment/WhatsApp keys. They were not copied into the new project; they will be moved to environment settings when those features are ported.

## Test results
- API: 52 tests - parity with the old API on 22 read endpoints, all CRUD cycles, authentication, authorization,
  billing fix, every-member-type December preview identical to the old API.
- Browser (Edge): 19 tests - sign-in validation, 404, skeletons, empty states, expired session, role-to-menu flow, user/role/right management, password change, billing screen.
- All test data is removed afterwards; the corrected November bill is restored exactly.
- Real bugs the tests caught and that were fixed: 5-hour date shift, one-day-early bill dates, missing `resturantId`,
  stale month label on the billing screen, individual-rights screen unable to grant a first right.

## Progress against the 459 endpoints
Ported and tested: 42 (36 identity + 6 of 21 FinalBill) plus 3 new. Remaining: 417 across Days 3-12.

## Decisions confirmed by the owner (2 Dec 2026)
- Roles: keep exactly as they are (only Super Admin and Management have rights). No role or right was changed.
- System name: **Gymkhana Central** (confirmed).
- Login photo: club building photo from gujranwalagymkhana.com.pk is now the sign-in page image (`frontend/public/login/hero.jpg`).
- **November 2026 correction applied on the LOCAL copy**: the 48 new-member bills now have Opening Balance 3,000 and
  Total 6,000 each (144,000 / 288,000 in total); their ledger difference is 0; recorded in the audit log (TblLogs, table 8).
- **5 other members are still flagged for November** (opening 0, but last month's closing was not 0): 01-000362-00 (-42,000),
  01-000880-00 (-6,000), 01-000909-00 (-3,000), 01-001059-00 (-6,000), 01-001122-00 (+3,000). A different cause from the 48;
  not touched - for the GM to review (may be deliberate resets).
- **Server work happens at the end of the project**: one backup, then run the migrations, then repeat the November correction
  (Monthly bills -> step 2) on the server data.
