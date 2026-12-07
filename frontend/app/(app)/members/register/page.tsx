'use client';
import { Suspense } from 'react';
import { RegisterWizard } from '@/components/RegisterWizard';
import { Skeleton } from '@/components/ui';

export default function RegisterPage() {
  return <Suspense fallback={<Skeleton className="h-64 w-full" />}><RegisterWizard /></Suspense>;
}
