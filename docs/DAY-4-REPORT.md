# Day 4 report - membership and registration

## What was rebuilt (same addresses and JSON as the old server)
| Old controller | Routes | Notes |
|---|---|---|
| RegisterMembers | 17 | member list / search / profile, lookups, facilities, history, whole-member save, status update, deletes |
| MemberRegistration | 8 | the six registration steps, progress, family package |
| DiscountCards | 12 | banks, cards, active lists, discount calculation |
| IntroductoryLetter | 7 | member-app requests, staff list, approve / reject, PDF letter |
| MemberDashboard | 2 | occupation list and member counters (billing figures arrive with payments on Day 5) |
| FileUpload | 5 | photos, cheque scans, documents (needed by registration) |

51 routes, so about **181 of the 459** old server calls are now rebuilt.
Left for the mobile / tablet day (they belong to the apps): `MemberLedger/GetMemberLedger`, `TabMemberShipType` (2).

## Screens (sidebar group "Members")
All members (search, type filter, paging) - member profile (6 tabs: profile, bank details, family, documents, facilities, history; change status, edit, delete) - **Register a member** (6 steps, saved one by one, edit later) - Update status - Introductory letters (Pending / Approved / Rejected, approve, reject with reason, PDF) - Discount banks - Discount cards.

## Old behaviour that was BROKEN and now works
1. **The registration wizard never remembered a completed step.** It saves progress into a table that has no `Remarks` column; every save failed silently. Fixed by **migration 002** (one nullable column). Old software benefits too once the script is run.
2. The member "all logs" call returned an empty member for the main record and raw text for the rest. Each entry now carries its own data, action and time.
3. A whole-member save wiped the member's bank details, family, documents and facilities whenever they were not mentioned in the request. Now a list is replaced only when it is sent.
4. Deleting an uploaded file accepted paths like `..\..\` (could remove any file on the server). Now confined to the upload folder.
5. The introductory letter PDF was one file per member (a new request overwrote the old one) and a pending letter could be printed. Now one file per letter, approved letters only.
6. Introductory-letter requests: the status of a new request is stored as Pending (0).

## Safety improvements
- The old server gave member data (CNIC, phone, cheque scans, family) to anyone who could reach it. Every member route now needs a login and the right `REGISTERATION` (view / create / edit / delete / approve), `UPDATE_STATUS` or `DISCOUNT_CARDS`. Shared lookups (member search, member types, cities, relationships, facilities per type) need only a login.
- Kept open on purpose (the apps have no staff login): member-app letter requests and letter list, discount lists / calculation for the restaurant and tablet apps.
- Uploads accept only photos, scans and PDF up to 10 MB; member ids and file names cannot point outside the folder.
- Deleting a member removes files only after the database delete succeeded; a member with bills still cannot be deleted.
- Status must be 0-9. The introductory-letter mail-settings check now needs the Settings right.

## Not sent in this version (messaging is out of scope for now)
The old server also sent: a WhatsApp welcome at registration step 6; WhatsApp to administrators when a letter is requested; e-mail, app notification and WhatsApp to the member and club when a letter is approved or rejected. The new server completes the same changes but sends none of these. They return with the messaging work.

## Fix to Day 3 found on the way
Records created by the Day 3 setup screens carried a time 5 hours behind the clock (the server stored UTC). All new timestamps now use the server's local time like the old software.

## Needs a decision
1. Letters and welcome messages: send by WhatsApp / e-mail again when messaging is built, or only by the app?
2. Rights: only Super Admin and Management have rights today (unchanged). Which roles should register members, change status, or approve letters?
3. Uploaded files are public by address, as before (names contain a long number). Signed, short-lived links can be added later if the GM wants.

## Test results
- API: 171 tests (44 new): about 80 side-by-side comparisons with the old server on the same data, then registration step by step, status history, whole-member save, delete rules, discount banks and cards, letters, uploads, rights.
- Browser (Edge): 50 tests (14 new): menu by rights, list / search / paging / skeleton / error, profile tabs, the complete six-step registration with photo, cheque, family, documents and facilities, edit, status change with confirmation, letters approve / reject / PDF, discount banks and cards, delete.
- All test data is removed afterwards.
