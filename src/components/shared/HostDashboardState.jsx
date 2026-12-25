import { AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export default function HostDashboardState({ message, onRetry }) {
  if (!onRetry) {
    return (
      <div role="status" className="mx-auto max-w-2xl space-y-3 px-4 py-8">
        <p className="text-sm text-amber-100/70">{message}</p>
        <Skeleton className="h-16 rounded-xl bg-white/5" />
        <Skeleton className="h-16 rounded-xl bg-white/5" />
      </div>
    );
  }

  return (
    <div className="ll-panel mx-auto max-w-2xl p-6 text-center">
      <p role="alert" className="flex items-center justify-center gap-2 text-sm text-amber-100">
        <AlertCircle aria-hidden="true" className="size-4 shrink-0 text-amber-400" />
        {message}
      </p>
      <Button type="button" variant="outline" className="mt-4" onClick={onRetry}>Try again</Button>
    </div>
  );
}
