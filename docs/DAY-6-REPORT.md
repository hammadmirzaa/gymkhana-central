# Day 6 report - restaurant, kitchen, reservations and the apps

Rule followed (owner, 4 Dec): the new server answers exactly like the old one; only real errors are fixed; nothing is added. Every call was compared with the old server (:5153) on the same data; calls that write were done once through each server on twin test records and the rows left behind were compared.

## What was built
**84 more old server calls** (344 of 459 now answer on the new server; counted by calling every old address). They live in `backend/src/tablet/`:

| File | Old controllers | Calls |
|---|---|---|
| tablet.controller.ts | TabAccount (6), TabMemberShipType (2), TabFoodOrdering (5), TabCancelOrder (4) | 17 |
| tab-billing.controller.ts | TabBilling (12) | 12 |
| (final-bill-extras) | FinalBill/DeleteBill | 1 |
| mobile-food.controller.ts | FoodOrdering (8), kitchen (4), Cart (5), FoodBills (1) | 18 |
| reservations.controller.ts | Reservations (room, table, help desk, manual attendance) | 13 |
| facility-app.controller.ts | FacilityAttendance (5), FacilityBooking (1) | 6 |
| member-app.controller.ts | Account (8), Notification (4), MemberLedger (1), Epool (2) | 15 |
| dashboards.controller.ts | GameDashboard (1), RoomsDashboard (1) | 2 |

Four new screens (rights UPDATE_BILL, REOPEN_BILL, DELETE_BILL, DELETE_REGISTRATION_FEE): Restaurant > Update a bill, Reopen a bill, Delete a bill; Billing > Delete registration fee bills.

## Who may call what
- The tablet and member-app calls have **no login**, exactly like the old server (the apps do not send a token yet). This includes calls that change or delete restaurant bills (UpdateBill, ReopenBill, delete-unfinalized-bill). Decision needed later: update the apps to sign in, then lock these.
- DeleteBill (web) needs DELETE_BILL; the games and rooms dashboards need GAMES / ROOM (the old ones checked nothing).

## Old problems found
1. **Room reservation update** (`UpdateRoomReservation`) always failed in the old server (wrong number type in the lookup). Works now.
2. **Bulk delete of unfinalised bills** fails in the old server on this local SQL Server 2014 copy (a syntax error whenever it has ids); the new one works (the club server may be newer).
Copied on purpose: device calls (UpdateDevice / ClearDevice / logOut) answer "false" although they worked; the tablet bill and order calls save first and fail afterwards when the member is missing; "Distinct" in the member table list never removed duplicates; GetVerficationCode returns the member's PIN.

## Tests
- Server: 260 pass (45 new: day6a-day6g, about 130 side-by-side comparisons plus twin-record write checks). Browser (Edge): 69 pass (5 new in `restaurant.spec.ts`; the bill-search download test was extended).
- All test records removed afterwards (Hotel and gymkhana checked: zeros; closing date unchanged).

## Not done (kept in the list, nothing dropped)
- Food dashboard (11 calls), store dashboard (3): they are reports; moved to Day 7 with the 21 reports.
- Not sent: WhatsApp, app push, SMS and e-mail the old code sent after orders, reservations, attendance and the PIN e-mail; test calls `Account/send`, `Reservations/whatsapp/test`, `whatsapp-meta/test`, the three TabWhatsAppMessages calls.
- Payment gateway (5) and MCB card payment (1); PRA tax call (switched off in the old settings); bill PDFs for WhatsApp (generate-single-pdf, generate-all-pdfs, download-bill, send-bill-whatsapp x3).
- Rooms dashboard: logic ported and compared, but the club has no room data, so only zero figures were compared.
- The member app's in-app notification rows are normally saved after a successful push; with no push sent no row is written.
- GetPremonitions reads Upload/Permotions (an empty folder was created beside the new server).
