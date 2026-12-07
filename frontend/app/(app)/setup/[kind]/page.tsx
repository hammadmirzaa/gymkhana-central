'use client';
import { use } from 'react';
import { notFound } from 'next/navigation';
import { MasterCrud } from '@/components/MasterCrud';
import { SETUP } from '@/lib/setup-configs';

export default function SetupPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = use(params);
  const cfg = SETUP[kind];
  if (!cfg) notFound();
  return <MasterCrud key={kind} cfg={cfg} />;
}
