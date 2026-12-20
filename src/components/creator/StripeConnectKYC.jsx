import React from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ArrowRight, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { fetchStripeConnectStatus, fetchStripeOnboardingUrl } from './stripe-connect-status.mjs';

const STATUS = {
  loading: { label: 'Checking status', color: 'bg-stone-600/20 text-stone-300 border-stone-500/30' },
  paused: { label: 'Paused for launch verification', color: 'bg-amber-600/20 text-amber-300 border-amber-500/30' },
  unavailable: { label: 'Status unavailable', color: 'bg-red-600/20 text-red-300 border-red-500/30' },
  not_started: { label: 'Not started', color: 'bg-stone-600/20 text-stone-300 border-stone-500/30', action: 'Begin Stripe setup' },
  action_required: { label: 'Action required', color: 'bg-amber-600/20 text-amber-300 border-amber-500/30', action: 'Review requirements in Stripe' },
  not_enabled: { label: 'Not enabled in Stripe', color: 'bg-amber-600/20 text-amber-300 border-amber-500/30', action: 'Review Stripe setup' },
  stripe_enabled: { label: 'Enabled in Stripe', color: 'bg-green-600/20 text-green-300 border-green-500/30' },
};

export default function StripeConnectKYC({ creator }) {
  const statusQuery = useQuery({
    queryKey: ['stripe-connect-status', creator?.id],
    queryFn: () => fetchStripeConnectStatus(base44.functions.invoke),
    enabled: !!creator?.id,
    retry: false,
  });
  const onboarding = useMutation({
    mutationFn: () => fetchStripeOnboardingUrl(base44.functions.invoke),
    onSuccess: (url) => window.location.assign(url),
    retry: false,
  });

  const state = statusQuery.isFetching || statusQuery.isPending
    ? 'loading'
    : statusQuery.error?.code === 'PAID_LAUNCH_PAUSED' ? 'paused'
      : statusQuery.isError ? 'unavailable' : statusQuery.data.state;
  const status = STATUS[state];
  const requirements = state === 'action_required' ? statusQuery.data.requirements : [];

  return (
    <Card className="border-indigo-600/40 bg-indigo-900/10">
      <CardContent className="space-y-4 p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-3">
              <ShieldCheck className="h-6 w-6 text-indigo-400" />
              <h3 className="text-lg font-bold text-white">Stripe identity and bank setup</h3>
              <Badge className={status.color} aria-live="polite">{status.label}</Badge>
            </div>
            <p className="text-sm text-white/60">
              Set up your Stripe account and check its verification status. Stripe status alone does not confirm that Legion can send a payout or estimate when money arrives.
            </p>
          </div>
          <Button variant="ghost" size="sm" aria-label="Refresh Stripe status" onClick={() => statusQuery.refetch()}
            disabled={!creator?.id || state === 'paused' || statusQuery.isFetching || onboarding.isPending}>
            <RefreshCw className={`h-4 w-4 ${statusQuery.isFetching ? 'animate-spin' : ''}`} />
          </Button>
        </div>

        {state === 'unavailable' && (
          <p role="alert" className="text-sm text-red-300">Could not check your Stripe status. Refresh to try again.</p>
        )}
        {state === 'paused' && (
          <p className="text-sm text-amber-300">Stripe setup and payouts are unavailable in this release candidate.</p>
        )}
        {requirements.length > 0 && (
          <div className="rounded-xl border border-amber-600/30 bg-amber-900/10 p-4">
            <p className="text-sm font-medium text-amber-300">Stripe requires more information</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-amber-300/80">
              {requirements.map((requirement) => (
                <li key={requirement}>{requirement.replace(/_/g, ' ').replace(/\./g, ' → ')}</li>
              ))}
            </ul>
          </div>
        )}
        {status.action && (
          <Button className="w-full bg-indigo-600 font-bold text-white hover:bg-indigo-700"
            onClick={() => onboarding.mutate()} disabled={onboarding.isPending || onboarding.isSuccess}>
            {onboarding.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}
            {status.action}
          </Button>
        )}
        {onboarding.isError && (
          <p role="alert" className="text-sm text-red-300">Could not open Stripe setup. Try again.</p>
        )}
      </CardContent>
    </Card>
  );
}
