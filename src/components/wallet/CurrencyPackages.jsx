import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CircleCheck, Loader2, ShieldCheck } from 'lucide-react';
import { DENARII_PACKS } from '@/lib/denarii-catalog.mjs';
import { createPageUrl } from '@/utils';

export const VIP_TIERS = [
  { level: 0,  name: 'Bronze',    minPoints: 0,      icon: '🪙', color: 'text-stone-400',  bgColor: 'bg-stone-500/20',  perks: ['Basic chat'] },
  { level: 1,  name: 'VIP 1',    minPoints: 500,    icon: '⭐', color: 'text-blue-400',   bgColor: 'bg-blue-500/20',   perks: ['Blue VIP badge', 'Chat highlight'] },
  { level: 2,  name: 'VIP 2',    minPoints: 1500,   icon: '🌟', color: 'text-blue-300',   bgColor: 'bg-blue-400/20',   perks: ['Priority chat', 'Exclusive emotes'] },
  { level: 3,  name: 'VIP 3',    minPoints: 4000,   icon: '💎', color: 'text-purple-400', bgColor: 'bg-purple-500/20', perks: ['Purple VIP badge', 'Skip queue', '2x lotto entries'] },
  { level: 4,  name: 'SVIP 1',   minPoints: 10000,  icon: '👑', color: 'text-amber-400',  bgColor: 'bg-amber-500/20',  perks: ['Gold SVIP crown', 'Creator DM access', '3x lotto'] },
  { level: 5,  name: 'SVIP 2',   minPoints: 25000,  icon: '🔱', color: 'text-amber-300',  bgColor: 'bg-amber-400/25',  perks: ['Animated entry banner', '5x lotto', 'Custom badge'] },
  { level: 6,  name: 'SVIP 3',   minPoints: 60000,  icon: '🏅', color: 'text-orange-400', bgColor: 'bg-orange-500/20', perks: ['Nameplate effects', '10x lotto', 'Monthly bonus coins'] },
  { level: 7,  name: 'SVIP 4',   minPoints: 150000, icon: '🌠', color: 'text-rose-400',   bgColor: 'bg-rose-500/20',   perks: ['Rose diamond badge', '20x lotto', 'Private creator events'] },
  { level: 8,  name: 'DIVINE',   minPoints: 500000, icon: '⚡', color: 'text-yellow-300', bgColor: 'bg-yellow-400/20', perks: ['Divine aura', 'Unlimited lotto', 'Platform co-host status'] },
];

export function getVipTier(points) {
  let tier = VIP_TIERS[0];
  for (const t of VIP_TIERS) {
    if (points >= t.minPoints) tier = t;
  }
  return tier;
}

export function getNextVipTier(points) {
  for (const t of VIP_TIERS) {
    if (points < t.minPoints) return t;
  }
  return null;
}

const price = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const units = new Intl.NumberFormat('en-US');

export default function CurrencyPackages({ onPurchase, isProcessing, checkoutLabel, checkoutDisabled }) {
  const [selectedId, setSelectedId] = useState(DENARII_PACKS[0].id);
  const selected = DENARII_PACKS.find(pack => pack.id === selectedId);

  return (
    <section className="mx-auto max-w-3xl overflow-hidden rounded-3xl border border-amber-100/15 bg-[#171410] shadow-xl" aria-labelledby="denarii-shop-title">
      <header className="border-b border-white/10 bg-gradient-to-br from-amber-950/60 to-transparent px-5 py-6 sm:px-8">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[.22em] text-amber-300">Legion Treasury</p>
        <h2 id="denarii-shop-title" className="font-serif text-3xl font-semibold text-amber-50 sm:text-4xl">Choose a Denarii pack</h2>
        <p className="mt-2 text-sm text-stone-300">One-time purchases for gifts and eligible in-app content.</p>
      </header>
      <div className="space-y-5 p-5 sm:p-8">
        <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2" disabled={isProcessing}>
          <legend className="sr-only">Available packs</legend>
          {DENARII_PACKS.map(pack => (
            <label key={pack.id} className="relative cursor-pointer rounded-xl border border-white/15 p-4 transition-colors hover:border-amber-200/50 has-[:checked]:border-amber-300 has-[:checked]:bg-amber-300/10 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-amber-300">
              <input type="radio" name="denarii-pack" className="sr-only" value={pack.id} checked={selectedId === pack.id} onChange={() => setSelectedId(pack.id)} />
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold uppercase tracking-widest text-stone-300">{pack.name}</span>
                {selectedId === pack.id && <CircleCheck className="size-4 shrink-0 text-amber-300" aria-hidden="true" />}
              </div>
              <span className="mt-3 flex flex-wrap items-baseline justify-between gap-x-2 text-amber-50">
                <span className="font-serif text-xl font-semibold">{units.format(pack.denarii)} <span className="font-sans text-xs text-stone-300">Denarii</span></span>
                <span className="text-sm font-bold tabular-nums">{price.format(pack.cents / 100)}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <button type="button" disabled={isProcessing || checkoutDisabled} onClick={() => onPurchase(selected)} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-300 px-4 py-3 text-center text-sm font-bold text-stone-950 hover:bg-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300 disabled:opacity-60">
          {isProcessing ? <><Loader2 className="size-4 animate-spin" aria-hidden="true" /> Opening checkout…</> : <>{checkoutLabel || `Continue with ${units.format(selected.denarii)} Denarii · ${price.format(selected.cents / 100)}`} <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" /></>}
        </button>
        <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-center text-xs text-stone-300">
          <ShieldCheck className="size-4 text-amber-300" aria-hidden="true" /> Stripe checkout. For ages 18+. <Link to={createPageUrl('TermsOfService')} className="underline">Terms</Link> · <Link to={createPageUrl('PrivacyPolicy')} className="underline">Privacy</Link>
        </p>
      </div>
    </section>
  );
}
