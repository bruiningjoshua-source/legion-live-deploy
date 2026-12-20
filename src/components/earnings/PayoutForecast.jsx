import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

function downloadActivity({ period_days, gift_count, total_denarii_30d }) {
  const contents = [
    'period_days,gift_receipts,gross_gift_denarii',
    [period_days, gift_count ?? '', total_denarii_30d ?? ''].join(','),
  ].join('\n');
  const href = URL.createObjectURL(new Blob([contents], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = 'legion-gift-activity.csv';
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export default function PayoutForecast({ withExport = false }) {
  const { data: user } = useQuery({ queryKey: ['current-user'], queryFn: () => base44.auth.me() });
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['gift-activity', user?.id],
    queryFn: async () => (await base44.functions.invoke('forecastCreatorPayouts', {})).data,
    enabled: Boolean(user?.id),
  });

  if (isPending) return <Skeleton className="h-32 rounded-lg" />;
  if (isError || !data) return <Card className="p-5">
    <p role="alert" className="text-sm text-red-300">Gift activity is temporarily unavailable.</p>
    <button type="button" onClick={() => refetch()} className="mt-3 text-sm font-semibold text-amber-200 underline">Try again</button>
  </Card>;

  return <Card className="space-y-4 border-white/15 bg-white/5 p-5 text-white sm:p-7">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Gift activity · Last {data.period_days} days</h2>
      {withExport && <button type="button" onClick={() => downloadActivity(data)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/20 px-3 text-sm font-semibold hover:bg-white/10">
        <Download className="size-4" aria-hidden="true" /> Download CSV
      </button>}
    </div>
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div><dt className="text-sm text-stone-300">Receipts</dt><dd className="mt-1 font-serif text-2xl tabular-nums">{data.gift_count?.toLocaleString() ?? 'Unavailable'}</dd></div>
      <div><dt className="text-sm text-stone-300">Gross gift Denarii</dt><dd className="mt-1 font-serif text-2xl tabular-nums">{data.total_denarii_30d?.toLocaleString() ?? 'Unavailable'}</dd></div>
    </dl>
    <p className="text-sm text-stone-300">Gift receipts show audience activity, not settled earnings or an amount available to withdraw.</p>
  </Card>;
}
