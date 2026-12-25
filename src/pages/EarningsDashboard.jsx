import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Link, useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { 
  CreditCard, Gift, BarChart3,
  Users, Download, Settings, ArrowRight, DollarSign, SendHorizontal, AlertCircle, Lock
} from 'lucide-react';
import PayoutForecast from '@/components/earnings/PayoutForecast';
import WithdrawalHistorySection from '@/components/earnings/WithdrawalHistorySection';
import PayoutMethodsPreview from '@/components/earnings/PayoutMethodsPreview';
import { denariiToUsd, formatLocalCurrency, detectLocalCurrency } from '@/components/utils/currencyFormatter';
import HostDashboardState from '@/components/shared/HostDashboardState';

/**
 * Unified Earnings Dashboard Hub
 * Centralized menu for all creator earnings, payouts, and financial features
 */

export default function EarningsDashboard() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('overview');

  const { data: user, isPending: userPending, isError: userError, refetch: refetchUser } = useQuery({
    queryKey: ['current-user'],
    queryFn: () => base44.auth.me()
  });

  const { data: wallet, isLoading: walletLoading, isError: walletError, refetch: refetchWallet } = useQuery({
    queryKey: ['wallet', user?.email],
    queryFn: () => base44.entities.Wallet.filter({ user_email: user?.email }, null, 1),
    enabled: !!user?.email
  });

  const { data: creatorData, isLoading: creatorLoading, isError: creatorError, refetch: refetchCreator } = useQuery({
    queryKey: ['my-creator', user?.email],
    queryFn: async () => {
      const creators = await base44.entities.Creator.filter({ user_email: user.email }, null, 1);
      return creators[0] || null;
    },
    enabled: !!user?.email
  });

  // Check creator monetization subscription (not fan club)
  const { data: creatorSubs, isLoading: subscriptionLoading, isError: subscriptionError, refetch: refetchSubscription } = useQuery({
    queryKey: ['creator-subscription', user?.email],
    queryFn: async () => {
      const subs = await base44.entities.CreatorSubscription.filter(
        { user_email: user.email, status: 'active' }, '-created_date', 1
      );
      return subs[0] || null;
    },
    enabled: !!user?.email
  });

  const isAdmin = user?.role === 'admin';
  const hasMonetization = isAdmin || creatorSubs?.status === 'active';
  const localCurrency = detectLocalCurrency();

  const walletData = wallet?.[0];

  if (userPending || creatorLoading || (!isAdmin && subscriptionLoading)) return <HostDashboardState message="Loading Earnings Dashboard…" />;
  if (userError) return <HostDashboardState message="Could not load your account." onRetry={() => refetchUser()} />;
  if (creatorError) return <HostDashboardState message="Could not load your channel." onRetry={() => refetchCreator()} />;
  if (!user) return <div className="ll-panel mx-auto max-w-md p-6 text-center"><Button onClick={() => base44.auth.redirectToLogin()}>Sign in to view earnings</Button></div>;
  if (!creatorData) return <div className="ll-panel mx-auto max-w-md space-y-4 p-6 text-center"><p>Create a channel to access the Earnings Dashboard.</p><Button asChild><Link to={createPageUrl('CreatorOnboarding')}>Set up creator profile</Link></Button></div>;
  if (!isAdmin && subscriptionError) return <HostDashboardState message="Could not verify your monetization status." onRetry={() => refetchSubscription()} />;

  const menuItems = [
    {
      id: 'withdrawals',
      label: '💸 Withdrawals',
      icon: SendHorizontal,
      description: 'Request & track withdrawals',
      color: 'from-emerald-500/20 to-emerald-600/10',
      gated: true
    },
    {
      id: 'forecast',
      label: '🔮 30-Day Forecast',
      icon: BarChart3,
      description: 'AI-powered payout projections',
      color: 'from-green-500/20 to-green-600/10',
      gated: true
    },
    {
      id: 'earnings',
      label: '💰 Earnings History',
      icon: DollarSign,
      description: 'Past payouts & transactions',
      color: 'from-amber-500/20 to-amber-600/10',
      gated: true
    },
    {
      id: 'methods',
      label: '🏦 Payout Methods',
      icon: CreditCard,
      description: 'Manage connected payout methods',
      color: 'from-purple-500/20 to-purple-600/10',
      gated: true
    },
    {
      id: 'subscriptions',
      label: '📦 Subscription Tiers',
      icon: Gift,
      description: 'Creator monetization tiers',
      color: 'from-pink-500/20 to-pink-600/10',
      gated: false
    },
    {
      id: 'referrals',
      label: '👥 Referral Program',
      icon: Users,
      description: 'Earned via creator invites',
      color: 'from-cyan-500/20 to-cyan-600/10',
      gated: true
    },
    {
      id: 'analytics',
      label: 'Channel Analytics',
      icon: BarChart3,
      description: 'Stream and gift activity',
      color: 'from-indigo-500/20 to-indigo-600/10',
      gated: false
    }
  ];

  return (
    <div className="min-h-screen pb-24 px-4">
      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl md:text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-amber-400 to-orange-500 mb-2 flex items-center gap-3">
            <DollarSign className="w-8 h-8 text-amber-400" />
            Earnings Dashboard
          </h1>
          <p className="text-white/50">Manage payouts, track revenue, and plan your finances</p>
        </div>

        {/* Quick Stats */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
            <Card className="bg-gradient-to-br from-green-500/10 to-green-600/5 border-green-500/30 p-5">
              <p className="text-xs text-green-300/70 mb-1">Total Earned</p>
              <p className="text-2xl font-bold text-green-400">{formatLocalCurrency(denariiToUsd(creatorData?.total_earnings_denarii || 0), localCurrency)}</p>
            </Card>
            <Card className="bg-gradient-to-br from-blue-500/10 to-blue-600/5 border-blue-500/30 p-5">
              <p className="text-xs text-blue-300/70 mb-1">Available Balance</p>
              <p className="text-2xl font-bold text-amber-400">{walletLoading || walletError ? '—' : formatLocalCurrency(denariiToUsd(walletData?.denarii_balance || 0), localCurrency)}</p>
            </Card>
            <Card className="bg-gradient-to-br from-amber-500/10 to-amber-600/5 border-amber-500/30 p-5">
              <p className="text-xs text-amber-300/70 mb-1">VIP Points</p>
              <p className="text-2xl font-bold text-amber-400">{walletLoading || walletError ? '—' : (walletData?.vip_points || 0)}</p>
            </Card>
            <Card className="bg-gradient-to-br from-purple-500/10 to-purple-600/5 border-purple-500/30 p-5">
              <p className="text-xs text-purple-300/70 mb-1">Followers</p>
              <p className="text-2xl font-bold text-amber-400">{creatorData?.follower_count || 0}</p>
            </Card>
          </div>
        )}

        {activeTab === 'overview' && walletError && <HostDashboardState message="Could not load your balance and VIP points." onRetry={() => refetchWallet()} />}

        {/* Menu Grid */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            {menuItems.map((item) => {
              const isLocked = item.gated && !hasMonetization;
              return (
                <button type="button"
                  key={item.id}
                  className={`rounded-xl border border-white/10 bg-gradient-to-br ${item.color} p-4 text-left transition-all hover:border-white/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400 group`}
                  onClick={() => setActiveTab(item.id)}
                >
                  <div className="flex items-start justify-between mb-3">
                    <div className="relative">
                      <item.icon className="w-6 h-6 text-white/60 group-hover:text-white/80" />
                      {isLocked && <Lock aria-hidden="true" className="absolute -top-1 -right-1 size-3 text-amber-300" />}
                    </div>
                    {!isLocked && (
                      <ArrowRight className="w-4 h-4 text-white/40 group-hover:text-white/60 opacity-0 group-hover:opacity-100 transition-all" />
                    )}
                  </div>
                  <h3 className="font-semibold text-white mb-1">{item.label}</h3>
                  <p className="text-xs text-white/60">{item.description}</p>
                  {isLocked && (
                    <p className="text-xs text-amber-300 mt-2 font-semibold">Creator Monetization required</p>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Tab Content */}
        <div className="space-y-6">
          {/* Withdrawals Tab */}
          {activeTab === 'withdrawals' && (
            <Card className="border-white/10 bg-white/5 p-6">
              <Button 
                variant="outline" 
                className="mb-4"
                onClick={() => setActiveTab('overview')}
              >
                ← Back to Menu
              </Button>
              {!hasMonetization ? (
                <div className="text-center py-8">
                  <p className="text-2xl mb-2">🔒 Creator Monetization Required</p>
                  <p className="text-gray-300 mb-6">Request and manage your earnings withdrawals</p>
                  <Button className="gap-2" onClick={() => setActiveTab('subscriptions')}>
                    Unlock Creator Monetization →
                  </Button>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-6">
                    <div>
                      <h2 className="text-2xl font-bold text-white mb-1">Withdrawals</h2>
                      <p className="text-gray-400">Request and track your payout withdrawals</p>
                    </div>
                    <Button className="gap-2 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/50" onClick={() => navigate(createPageUrl('CreatorPayouts'))}>
                      <SendHorizontal className="w-4 h-4" />
                      Request Withdrawal
                    </Button>
                  </div>

                  {/* Withdrawal Info Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                    <Card className="bg-white/5 border-white/10 p-4">
                     <p className="text-xs text-white/50 mb-2">Available Balance</p>
                      <p className="text-2xl font-bold text-emerald-400">{walletLoading || walletError ? '—' : formatLocalCurrency(denariiToUsd(walletData?.denarii_balance || 0), localCurrency)}</p>
                     <p className="text-xs text-white/30 mt-2">Ready to withdraw</p>
                    </Card>
                    <Card className="bg-white/5 border-white/10 p-4">
                      <p className="text-xs text-white/50 mb-2">Minimum Withdrawal</p>
                      <p className="text-2xl font-bold text-amber-400">$20.00</p>
                      <p className="text-xs text-white/30 mt-2">Check your settings</p>
                    </Card>
                    <Card className="bg-white/5 border-white/10 p-4">
                      <p className="text-xs text-white/50 mb-2">Processing Fee</p>
                      <p className="text-2xl font-bold text-amber-400">1-2%</p>
                      <p className="text-xs text-white/30 mt-2">Varies by method</p>
                    </Card>
                  </div>

                  {/* Withdrawal Methods Setup */}
                  <PayoutMethodsPreview userEmail={user?.email} onManage={() => setActiveTab('methods')} />

                  {/* Real Withdrawal History */}
                  <WithdrawalHistorySection />

                  {/* Setup Help */}
                  <Card className="bg-blue-500/10 border-blue-500/30 p-4 mt-6">
                    <div className="flex gap-3">
                      <AlertCircle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-white mb-1">Withdrawals Guide</p>
                        <p className="text-sm text-white/70">
                          • Minimum withdrawal: $20 • Fees: 1-2% depending on method • Processing time: 3-5 business days • Set up at least one payment method in Payout Methods tab
                        </p>
                      </div>
                    </div>
                  </Card>
                </>
              )}
            </Card>
          )}

          {/* Forecast Tab */}
          {activeTab === 'forecast' && (
            <>
              <Button 
                variant="outline" 
                className="mb-4"
                onClick={() => setActiveTab('overview')}
              >
                ← Back to Menu
              </Button>
              {!hasMonetization ? (
                <Card className="border-amber-500/30 bg-amber-500/5 p-8 text-center">
                  <p className="text-2xl mb-2">🔒 Creator Monetization Required</p>
                  <p className="text-gray-300 mb-6">Access 30-day payout forecasts and financial planning tools</p>
                  <Button className="gap-2" onClick={() => setActiveTab('subscriptions')}>
                    Unlock Creator Monetization →
                  </Button>
                </Card>
              ) : (
                <PayoutForecast />
              )}
            </>
          )}

          {/* Earnings History Tab */}
          {activeTab === 'earnings' && (
            <Card className="border-white/10 bg-white/5 p-6">
              <Button 
                variant="outline" 
                className="mb-4"
                onClick={() => setActiveTab('overview')}
              >
                ← Back to Menu
              </Button>
              {!hasMonetization ? (
                <div className="text-center py-8">
                  <p className="text-2xl mb-2">🔒 Creator Monetization Required</p>
                  <p className="text-gray-300 mb-6">View full payout history and transaction details</p>
                  <Button className="gap-2" onClick={() => setActiveTab('subscriptions')}>
                    Unlock Creator Monetization →
                  </Button>
                </div>
              ) : (
                <>
                  <h2 className="text-2xl font-bold text-white mb-4">Earnings History</h2>
                  <p className="text-gray-400 mb-4">Track all your payouts and earnings transactions</p>
                  <Button 
                    className="gap-2 bg-amber-500/15 hover:bg-blue-500/30 text-amber-400 border border-blue-500/50"
                    onClick={() => navigate(createPageUrl('CreatorPayouts'))}
                  >
                    <Download className="w-4 h-4" />
                    View Full Payout History
                  </Button>
                </>
              )}
            </Card>
          )}

          {/* Payout Methods Tab */}
          {activeTab === 'methods' && (
            <Card className="border-white/10 bg-white/5 p-6">
              <Button 
                variant="outline" 
                className="mb-4"
                onClick={() => setActiveTab('overview')}
              >
                ← Back to Menu
              </Button>
              {!hasMonetization ? (
                <div className="text-center py-8">
                  <p className="text-2xl mb-2">🔒 Creator Monetization Required</p>
                  <p className="text-gray-300 mb-6">Set up bank transfers, PayPal, and crypto payouts</p>
                  <Button className="gap-2" onClick={() => setActiveTab('subscriptions')}>
                    Unlock Creator Monetization →
                  </Button>
                </div>
              ) : (
                <>
                  <h2 className="text-2xl font-bold text-white mb-4">Payout Methods</h2>
                  <p className="text-gray-400 mb-6">Configure how you receive your earnings</p>
              
                  <Button 
                    className="mt-6 gap-2"
                    onClick={() => navigate(createPageUrl('CreatorPayouts'))}
                  >
                    <Settings className="w-4 h-4" />
                    Manage All Methods
                  </Button>
                </>
              )}
            </Card>
          )}

          {/* Subscriptions Tab */}
          {activeTab === 'subscriptions' && (
            <Card className="border-white/10 bg-white/5 p-6">
              <Button 
                variant="outline" 
                className="mb-4"
                onClick={() => setActiveTab('overview')}
              >
                ← Back to Menu
              </Button>
              <h2 className="text-2xl font-bold text-white mb-4">Subscription Tiers</h2>
              <p className="text-gray-400 mb-6">Set up monetization tiers for your viewers</p>
              <Button 
                className="gap-2"
                onClick={() => navigate(createPageUrl('CreatorMonetization'))}
              >
                <Gift className="w-4 h-4" />
                {hasMonetization ? 'Configure Subscription Tiers' : 'View Creator Monetization Plans'}
              </Button>
            </Card>
          )}

          {/* Referrals Tab */}
          {activeTab === 'referrals' && (
            <Card className="border-white/10 bg-white/5 p-6">
              <Button 
                variant="outline" 
                className="mb-4"
                onClick={() => setActiveTab('overview')}
              >
                ← Back to Menu
              </Button>
              {!hasMonetization ? (
                <div className="text-center py-8">
                  <p className="text-2xl mb-2">🔒 Creator Monetization Required</p>
                  <p className="text-gray-300 mb-6">Earn referral bonuses and manage your referral code</p>
                  <Button className="gap-2" onClick={() => setActiveTab('subscriptions')}>
                    Unlock Creator Monetization →
                  </Button>
                </div>
              ) : (
                <>
                  <h2 className="text-2xl font-bold text-white mb-4">Referral Program</h2>
                  <p className="text-gray-400 mb-6">Find your referral link and track invites in the Referral Program section of Creator Monetization.</p>
                  <Button 
                    className="gap-2"
                    onClick={() => navigate(createPageUrl('CreatorMonetization'))}
                  >
                    <Users className="w-4 h-4" />
                    Open Creator Monetization
                  </Button>
                </>
              )}
            </Card>
          )}

          {/* Analytics Tab */}
          {activeTab === 'analytics' && (
            <Card className="border-white/10 bg-white/5 p-6">
              <Button 
                variant="outline" 
                className="mb-4"
                onClick={() => setActiveTab('overview')}
              >
                ← Back to Menu
              </Button>
              <h2 className="text-2xl font-bold text-white mb-4">Channel Analytics</h2>
              <p className="text-gray-400 mb-6">Review stream performance, gifts, and supporters.</p>
              <Button asChild className="gap-2">
                <Link to={createPageUrl('ChannelAnalytics')}>
                  <BarChart3 className="w-4 h-4" />
                  View Analytics Dashboard
                </Link>
              </Button>
            </Card>
          )}

        </div>

      </div>
    </div>
  );
}
