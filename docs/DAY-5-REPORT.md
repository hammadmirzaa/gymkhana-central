# Day 5 report - billing, payments and ledgers

Rule followed (set by the owner on 4 Dec 2026): the new server is an exact copy of the old one, no endpoints of my own, only real errors fixed,
and every piece is tested old-versus-new on the same data before moving on.

## What was rebuilt (same addresses and JSON as the old server)
| Old controller | Routes | Notes |
|---|---|---|
| BillReceived | 5 | payments list / one / member info / add (or correct) / delete |
| PartialBillReceived | 4 | part payments line by line, activates a suspended member when fully paid |
| CreditNote | 8 | search, lists, by id / member, logs, create-or-update, delete |
| Invoice | 13 | search, facilities, lists, logs, create invoice, add bill, delete invoice, delete bill, bill records |
| FacilityCharge | 10 | bulk charges, edit, delete, logs, Excel preview and import (.xlsx and .xls) |
| BillProcess | 7 | month-end step checklist |
| PaymentSlips | 6 | member-app slips and staff review |
| FinalBill (rest of the steps) | 8 | payment differences (check + correct), restaurant credit bills (list + save), fines (preview + apply), alternate preview, current-month bill |
| Reception | 10 | member standing, latest bill, ledger, all ledgers, restaurant bills, opening balance adjustment, clear device |

71 routes, so about **252 of the 459** old calls are now rebuilt.

## Not done yet (listed, not forgotten)
- Bill PDFs and downloads: `generate-single-pdf`, `generate-all-pdfs`, `download-bill`, Reception `member-bill-pdf`.
- WhatsApp: `send-bill-whatsapp`, `send-all-bills-whatsapp`, `test-bill-whatsapp` (messaging is outside the work for now).
- Restaurant bill delete (`FinalBill/DeleteBill`) and the tablet billing calls (`TabBilling`: get-bill-main, UpdateBill, ReopenBill, delete-unfinalized-bill, bulk delete): Day 6 with the restaurant and tablet work. The old screens that use them (Update bill, Reopen bill, Delete bill, Delete registration fee) come with them.
- `MemberLedger/GetMemberLedger` (member app) and the billing figures of `MemberDashboard`.

## Screens (sidebar group "Billing")
Month-end steps (progress, payment differences, restaurant credit bills, fines) - Payments to post - Part payments - Payment slips - Invoices - Facility charges (by member type, or from Excel) - Credit notes - Member bill and ledger - Search a bill (with delete) - Opening balances.

## Old problems found and fixed
1. **The Opening Balance Adjustment screen never worked.** It reads a database view `vwBillOpeningMismatch` that does not exist (only a hard-coded April-2026 `vwopeningdiff` does). **Migration 003** creates the view for every month.
2. Credit notes and invoices were paged before deleted rows were removed, so a page could come back short. Now deleted rows are removed first.
3. The alternate bill preview and the current-month bill showed a grand total of 0 for every member with no food amount (the code added a missing number). Now the missing amount counts as 0.
4. Editing a facility charge re-added the old lines with their old numbers, which the database layer refused. The lines are now replaced cleanly.
5. Day 3 correction repeated here for new code: new records get the server's local time.

## Kept exactly as the old server did it (even where odd)
- A payment is recorded for the member's latest bill only, and pays it in full; the payment screen marks it posted, so the "Payments to post" list only shows payments that are not posted.
- Reception "food" part of the member standing was always 0 in the old code (it compared a number with the word "Credit"); kept.
- Invoice dates use the UTC clock where the old code did.
- Credit-note logs by member search for the key "Id" (not the member id), so they rarely match; kept.

## Needs a decision
1. ~~Bill PDFs~~ Decided: keep the old layout. Done after Day 5 (see below).
2. Which roles take payments, make invoices and credit notes, delete bills? (Only Super Admin and Management hold rights today.)

## Tests
- Server: 215 tests pass (44 new for Day 5): ~120 comparisons with the old server on the same data, then every write step on a made-up member (payments, part payments, invoices, credit notes, charges, Excel, fines, differences, slips, steps, opening balances, rights).
- Browser (Edge): 63 tests pass (13 new): menu by rights, receive / delete a payment, part payment line by line, invoice and credit note with totals, facility charges by type and from Excel, member bill and ledger, bill search and delete, slips post / reject, opening balance adjustment, month-end steps.
- All test data is removed afterwards.

## Added after Day 5: bill PDF, print and download
- Server: `GET /api/Reception/member-bill-pdf` (old call, same answers): three copies (Office, Member, Bank) on one A4 page, same sizes, colours and wording as the old PDF; same file name header, same 400/404/500 answers. Compared with the old server side by side (pictures matched) and by test (status, type, file name, errors).
- Screen: Billing > Member bill and ledger has **Print bill** and **Download PDF**. The downloaded file is named after the member and month, e.g. "Ramiz Bashir - November 2026 Bill.pdf".
- The club logo is read from Upload/Logo (copied into the new server's Upload folder).
- Tests: server 218 (3 new), browser 64 (1 new).
- Still not done: generate-single-pdf, generate-all-pdfs, download-bill (WhatsApp / bulk), they use this same PDF.
