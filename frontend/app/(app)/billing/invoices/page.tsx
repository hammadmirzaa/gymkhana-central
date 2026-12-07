'use client';
import { DocumentScreen } from '@/components/DocumentScreen';
export default function InvoicesPage() {
  return <DocumentScreen cfg={{ title: 'Invoices', sub: 'Charges added to a member\'s account (they appear on the next monthly bill).', singular: 'Invoice', right: 'INVOICE', base: '/api/Invoice', list: '/get-all-invoices', listKey: 'invoices', listTotal: 'totalCount', masterKey: 'invoiceMaster', detailKey: 'tblInvoiceDetail', saveUrl: '/api/Invoice/create-invoice', deleteUrl: (id) => `/api/Invoice/delete-invoice/${id}` }} />;
}
