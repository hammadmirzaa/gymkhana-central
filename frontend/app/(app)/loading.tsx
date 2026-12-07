import { Skeleton, TableSkeleton } from '@/components/ui';

export default function Loading() {
  return (
    <div className="space-y-6">
      <div className="space-y-2"><Skeleton className="h-7 w-56" /><Skeleton className="h-4 w-80" /></div>
      <TableSkeleton />
    </div>
  );
}
