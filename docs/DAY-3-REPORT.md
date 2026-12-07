# Day 3 report - master setup and directories

## What was rebuilt (15 old controllers, ~85 routes, same URLs and JSON)
Banks, Member types, Professions, Application types, Cancel reasons, Affiliated clubs, Facilities (+ GL accounts list),
Facility details (rates per member type), Menu categories, Menu items (+ recipes), General store items (read),
Halls, Tables, Departments, Day closings (the four on the old generic CRUD base).

Every answer was compared with the OLD API on the same data (79 parity checks), and every create/update/delete was
exercised through the new API and read back through the old one. All test data is removed afterwards.

## Screens (sidebar groups "Setup", "Restaurant setup", "Settings")
One consistent list screen for 11 masters (search, add, edit, delete with confirmation, validation, skeletons,
empty and error states), plus two custom screens: **Facility rates** (master + rate per member type) and
**Menu items** (with a recipe editor that takes ingredients from the general store).

## Old behaviour that was BROKEN and now works
1. Departments and day-closings "get by id" always answered with an internal error (wrong key type) - now works.
2. Application types "with stats" crashed (database-context concurrency bug) - now works.
3. Menu item **recipe lookup crashed for every item that has ingredients** (text vs number) - now works.

## Safety improvements
- An update that does not mention the soft-delete flag can no longer silently reset it (in the old code an
  incomplete update could hide a facility segment).
- Every setup screen needs its own right (BANK, MEMBERTYPE, PROFESSION, FACILITY, FACILITY_DETAILS,
  AFFILIATED_CLUBS, MENU_CATEGORY, MENU_ITEM, HALL, TABLE, DEPARTMENT, CANCEL_REASON, SETTINGS).
- Kept open on purpose (the apps have no staff login): the members' mobile-app club list and document lists.
  Lists other screens depend on (application types, active cancel reasons) are readable by any signed-in user.

## Known limits (honest list)
- **GL accounts list** reads a separate accounts database (`CompAccounts`) that is NOT in the local copy, so it
  could only be checked for "same outcome as the old API"; it will work on the server (setting DB_COMPACCOUNTS / GL_YEAR;
  the old code hard-coded the year 2026-2027).
- Uploaded-file lists (contact / affiliation / SOP PDFs) read the folder set in UPLOAD_DIR.
- The tablet/mobile apps use other endpoints (Day 6+); nothing they use was changed.

## Test totals
API: 127 tests (Days 1-3). Browser (Edge): 36 tests (19 Days 1-2, 17 Day 3).
