'use client';
import { DocumentScreen } from '@/components/DocumentScreen';
export default function CreditNotesPage() {
  return <DocumentScreen cfg={{ title: 'Credit notes', sub: 'Amounts taken off a member\'s account.', singular: 'Credit note', right: 'CREDIT_NOTE', base: '/api/CreditNote', list: '/get-all-credits', listKey: 'creditNotes', listTotal: 'totalCount', masterKey: 'creditNoteMaster', detailKey: 'creditNoteDetails', saveUrl: '/api/CreditNote/create-credit', deleteUrl: (id) => `/api/CreditNote/delete-credit?id=${id}` }} />;
}
