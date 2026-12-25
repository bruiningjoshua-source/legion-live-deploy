import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { createPageUrl } from '@/utils';
import PayoutForecast from '@/components/earnings/PayoutForecast';

export default function CreatorPayoutForecast() {
  return <div className="mx-auto max-w-3xl space-y-6 px-4 pb-24">
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-amber-200">Creator Studio</p>
        <h1 className="mt-2 font-serif text-4xl font-semibold text-white">Gift activity</h1>
      </div>
      <Link to={createPageUrl('CreatorAnalytics')} className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-amber-200 underline">
        View analytics <ArrowUpRight className="size-4" aria-hidden="true" />
      </Link>
    </header>
    <PayoutForecast withExport />
  </div>;
}
