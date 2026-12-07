// One place for the product identity, so it can be changed without hunting through screens.
export const BRAND = {
  systemName: 'Gymkhana Central',
  tagline: 'One place to run the club',
  club: 'Gujranwala Gymkhana',
  address: 'Sialkot Road, near Jinnah Stadium, Gujranwala',
  // Photo of the club building shown on the sign-in page (from gujranwalagymkhana.com.pk). Override with NEXT_PUBLIC_LOGIN_IMAGE_URL.
  loginImageUrl: process.env.NEXT_PUBLIC_LOGIN_IMAGE_URL ?? '/login/hero.jpg',
};

export interface NavItem { label: string; href: string; right: string; group: string }

/** Sidebar. An item shows only when the signed-in user holds its right (same rights the server enforces). */
export const NAV: NavItem[] = [
  { group: 'Overview', label: 'Overview', href: '/', right: '' },
  { group: 'Members', label: 'All members', href: '/members', right: 'REGISTERATION' },
  { group: 'Members', label: 'Register a member', href: '/members/register', right: 'REGISTERATION' },
  { group: 'Members', label: 'Update status', href: '/members/status', right: 'UPDATE_STATUS' },
  { group: 'Members', label: 'Introductory letters', href: '/members/letters', right: 'REGISTERATION' },
  { group: 'Members', label: 'Discount banks', href: '/setup/discount-banks', right: 'DISCOUNT_CARDS' },
  { group: 'Members', label: 'Discount cards', href: '/setup/discount-cards', right: 'DISCOUNT_CARDS' },
  { group: 'Billing', label: 'Monthly bills', href: '/billing', right: 'FINAL_BILL' },
  { group: 'Billing', label: 'Month-end steps', href: '/billing/steps', right: 'FINAL_BILL' },
  { group: 'Billing', label: 'Payments', href: '/billing/payments', right: 'PAYMENT' },
  { group: 'Billing', label: 'Part payments', href: '/billing/partial-payments', right: 'PARTIAL_PAYMENT' },
  { group: 'Billing', label: 'Payment slips', href: '/billing/slips', right: 'UNPOSTED_SLIPS' },
  { group: 'Billing', label: 'Invoices', href: '/billing/invoices', right: 'INVOICE' },
  { group: 'Billing', label: 'Facility charges', href: '/billing/charges', right: 'FACILITY_CHARGE' },
  { group: 'Billing', label: 'Credit notes', href: '/billing/credit-notes', right: 'CREDIT_NOTE' },
  { group: 'Billing', label: 'Member bill and ledger', href: '/billing/member-bill', right: 'RECEPTION' },
  { group: 'Billing', label: 'Search a bill', href: '/billing/bill-search', right: 'SEARCH_MEMBER_BILL' },
  { group: 'Billing', label: 'Opening balances', href: '/billing/opening', right: 'OPENING_BALANCE_ADJUSTMENT' },
  { group: 'Billing', label: 'Delete registration fee bills', href: '/billing/delete-registration-fee', right: 'DELETE_REGISTRATION_FEE' },
  { group: 'Restaurant', label: 'Update a bill', href: '/restaurant/update-bill', right: 'UPDATE_BILL' },
  { group: 'Restaurant', label: 'Reopen a bill', href: '/restaurant/reopen-bill', right: 'REOPEN_BILL' },
  { group: 'Restaurant', label: 'Delete a bill', href: '/restaurant/delete-bill', right: 'DELETE_BILL' },
  // Setup: the lists everything else is built from
  { group: 'Setup', label: 'Member types', href: '/setup/member-types', right: 'MEMBERTYPE' },
  { group: 'Setup', label: 'Professions', href: '/setup/professions', right: 'PROFESSION' },
  { group: 'Setup', label: 'Banks', href: '/setup/banks', right: 'BANK' },
  { group: 'Setup', label: 'Facilities', href: '/setup/facilities', right: 'FACILITY' },
  { group: 'Setup', label: 'Facility rates', href: '/setup/facility-rates', right: 'FACILITY_DETAILS' },
  { group: 'Setup', label: 'Affiliated clubs', href: '/setup/affiliated-clubs', right: 'AFFILIATED_CLUBS' },
  { group: 'Restaurant setup', label: 'Menu categories', href: '/setup/menu-categories', right: 'MENU_CATEGORY' },
  { group: 'Restaurant setup', label: 'Menu items', href: '/setup/menu-items', right: 'MENU_ITEM' },
  { group: 'Restaurant setup', label: 'Halls', href: '/setup/halls', right: 'HALL' },
  { group: 'Restaurant setup', label: 'Tables', href: '/setup/tables', right: 'TABLE' },
  { group: 'Restaurant setup', label: 'Departments', href: '/setup/departments', right: 'DEPARTMENT' },
  { group: 'Restaurant setup', label: 'Cancel reasons', href: '/setup/cancel-reasons', right: 'CANCEL_REASON' },
  { group: 'Settings', label: 'Application types', href: '/setup/application-types', right: 'SETTINGS' },
  { group: 'Settings', label: 'Users', href: '/settings/users', right: 'USER' },
  { group: 'Settings', label: 'Roles', href: '/settings/roles', right: 'ROLES' },
  { group: 'Settings', label: 'Access rights', href: '/settings/access', right: 'ROLES' },
  { group: 'Settings', label: 'Rights list', href: '/settings/rights', right: 'RIGHTS' },
  { group: 'Settings', label: 'My password', href: '/settings/password', right: '' },
];


