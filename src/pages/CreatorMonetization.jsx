import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { 
  Crown,
  DollarSign,
  Users,
  TrendingUp,
  Lock,
  Unlock,
  Check,
  Sparkles,
  Heart,
  Trophy,
  Zap
} from 'lucide-react';
import { toast } from 'sonner';
import formatCount from '@/components/shared/FormatCount';
import MonetizationShowcase from '@/components/monetization/MonetizationShowcase';
import ReferralDashboard from '@/components/monetization/ReferralDashboard';
import CreatorPayoutOptimizer from '@/components/monetization/CreatorPayoutOptimizer';
import CustomTierEditor from '@/components/monetization/CustomTierEditor';
import LimitedTimeOfferManager from '@/components/monetization/LimitedTimeOfferManager';
import TipRewardManager from '@/components/monetization/TipRewardManager';
import MilestoneAlertManager from '@/components/monetization/MilestoneAlertManager';
import CreatorEarningsProjection from '@/components/monetization/CreatorEarningsProjection';
import HostDashboardState from '@/components/shared/HostDashboardState';

export default function CreatorMonetization() {
  const queryClient = useQueryClient();
  const { data: user, isPending: userPending, isError: userError, refetch: refetchUser } = useQuery({
    queryKey: ['current-user'],
    queryFn: () => base44.auth.me()
  });

  const { data: creator, isLoading: creatorLoading, isError: creatorError, refetch: refetchCreator } = useQuery({
    queryKey: ['my-creator', user?.email],
    queryFn: async () => {
      if (!user?.email) return null;
      const creators = await base44.entities.Creator.filter({ user_email: user.email }, null, 1);
      return creators[0] || null;
    },
    enabled: !!user?.email
  });

  const { data: subscription, isLoading: subscriptionLoading, isError: subscriptionError, refetch: refetchSubscription } = useQuery({
    queryKey: ['creator-subscription', user?.email],
    queryFn: async () => {
      if (!user?.email) return null;
      const subs = await base44.entities.CreatorSubscription.filter(
        { user_email: user.email, status: 'active' },
        '-created_date',
        1
      );
      return subs[0] || null;
    },
    enabled: !!user?.email
  });

  const isAdmin = user?.role === 'admin';
  const isMonetizationActive = isAdmin || subscription?.status === 'active';
  const { data: subscribers = [], isLoading: subscribersLoading, isError: subscribersError, refetch: refetchSubscribers } = useQuery({
    queryKey: ['my-subscribers', creator?.id],
    queryFn: () => base44.entities.ViewerSubscription.filter({ creator_id: creator.id }),
    enabled: !!creator?.id && isMonetizationActive
  });

  const { data: tips = [], isLoading: tipsLoading, isError: tipsError, refetch: refetchTips } = useQuery({
    queryKey: ['my-tips', creator?.id],
    queryFn: () => base44.entities.Tip.filter({ receiver_creator_id: creator.id }, '-created_date', 50),
    enabled: !!creator?.id && isMonetizationActive
  });

  const { data: customTiers = [], isLoading: tiersLoading, isError: tiersError, refetch: refetchTiers } = useQuery({
    queryKey: ['custom-tiers', user?.email],
    queryFn: () => base44.entities.CustomSubscriptionTier.filter({ creator_id: user.email }, 'tier_level'),
    enabled: !!user?.email && !!creator?.id && isMonetizationActive
  });

  const subscribeMutation = useMutation({
    mutationFn: async (planType) => {
      // Admins get instant lifetime access
      if (user?.role === 'admin') {
        const expiryDate = new Date(2099, 12, 31); // Lifetime for admins

        await base44.entities.CreatorSubscription.create({
          creator_id: creator.id,
          plan_type: 'admin_lifetime',
          status: 'active',
          start_date: new Date().toISOString(),
          expiry_date: expiryDate.toISOString(),
          auto_renew: false,
          admin_activated: true
        });

        queryClient.invalidateQueries({ queryKey: ['creator-subscription'] });
        return;
      }

      if (window.self !== window.top) {
        throw new Error('IFRAME_BLOCKED');
      }

      const response = await base44.functions.invoke('createCreatorMonetizationCheckout', {
        plan: planType,
        creatorId: creator.id
      });

      if (response.data?.url) {
        window.location.href = response.data.url;
      } else {
        throw new Error('Failed to create checkout');
      }
    },
    onSuccess: () => {
      toast.success('Redirecting to checkout...');
    },
    onError: (error) => {
      if (error.message === 'IFRAME_BLOCKED') {
        toast.error('Checkout is only available in the published app. Please open the app directly.');
      } else {
        toast.error('Failed to start checkout. Please try again.');
      }
    }
  });

  if (userPending || creatorLoading) return <HostDashboardState message="Loading Creator Monetization…" />;
  if (userError) return <HostDashboardState message="Could not load your account." onRetry={() => refetchUser()} />;
  if (creatorError) return <HostDashboardState message="Could not load your channel." onRetry={() => refetchCreator()} />;

  if (!user) {
    return (
      <div className="min-h-screen bg-[#050508] px-4 flex items-center justify-center">
        <div className="ll-panel max-w-sm p-8 text-center">
          <Lock className="w-10 h-10 text-amber-400 mx-auto mb-4" />
          <h1 className="text-xl font-bold text-white mb-2">Sign in to manage monetization</h1>
          <p className="text-sm text-white/50 mb-5">Monetization controls are available to creators.</p>
          <button onClick={() => base44.auth.redirectToLogin()} className="ll-btn ll-btn-primary w-full">Sign in</button>
        </div>
      </div>
    );
  }

  if (!creator) {
    return (
      <div className="min-h-screen bg-[#050508] px-4 flex items-center justify-center">
        <div className="ll-panel max-w-sm p-8 text-center">
          <Crown className="w-10 h-10 text-amber-400 mx-auto mb-4" />
          <h1 className="text-xl font-bold text-white mb-2">Create your channel first</h1>
          <p className="text-sm text-white/50 mb-5">Set up a public creator profile before configuring monetization.</p>
          <Link to={createPageUrl('CreatorOnboarding')} className="ll-btn ll-btn-primary w-full">Set up creator profile</Link>
        </div>
      </div>
    );
  }

  if (!isAdmin && subscriptionLoading) return <HostDashboardState message="Checking your monetization status…" />;
  if (!isAdmin && subscriptionError) return <HostDashboardState message="Could not verify your monetization status." onRetry={() => refetchSubscription()} />;

  const totalTipRevenue = tips.reduce((sum, tip) => sum + Number(tip.amount_usd || 0), 0);
  const expiryDate = subscription?.expires_at || subscription?.expiry_date;
  const planLabel = { monthly: 'Monthly Plan', yearly: 'Yearly Plan' }[subscription?.plan_type] || 'Creator plan';

  return (
    <div className="min-h-screen pb-24">
      <div className="max-w-2xl mx-auto px-4">
        <div className="mb-8">
          <h1 className="text-3xl md:text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-amber-400 to-orange-500 mb-2 flex items-center gap-2">
            <Crown className="w-8 h-8 text-amber-400" />
            Creator Monetization
          </h1>
          <p className="text-white/50">Unlock revenue streams and grow your empire</p>
        </div>

        {/* Subscription Status */}
        {!isMonetizationActive ? (
          <>
            {/* Earnings Projection — visible to all, no gate */}
            <div className="mb-10">
              <CreatorEarningsProjection />
            </div>

            {/* Monetization Showcase */}
            <div className="mb-12">
              <MonetizationShowcase />
            </div>

            <Card className="bg-gradient-to-br from-amber-900/30 to-stone-900 border-amber-600/30 mb-8">
            <CardContent className="p-8">
              <div className="flex items-start gap-4">
                <Lock className="w-12 h-12 text-amber-400 flex-shrink-0" />
                <div className="flex-1">
                  <h2 className="text-2xl font-bold text-white mb-2">Unlock Your Earning Potential</h2>
                  <p className="text-white/50 mb-6">
                    Choose a creator plan to unlock subscriber management and monetization tools.
                  </p>

                  <div className="grid md:grid-cols-2 gap-4">
                    {/* Monthly Plan */}
                    <div className="bg-stone-800/50 rounded-xl p-6 border border-amber-600/20">
                      <div className="flex items-center justify-between mb-4">
                        <div>
                          <h3 className="text-white font-bold text-xl">Monthly</h3>
                          <p className="text-white/40 text-sm">Billed monthly</p>
                        </div>
                        <div className="text-right">
                          <p className="text-3xl font-bold text-white">$5</p>
                          <p className="text-white/40 text-xs">per month</p>
                        </div>
                      </div>
                      <Button 
                        onClick={() => subscribeMutation.mutate('monthly')}
                        disabled={subscribeMutation.isPending}
                        className="w-full bg-amber-600 hover:bg-amber-700"
                      >
                        {subscribeMutation.isPending && subscribeMutation.variables === 'monthly' ? 'Opening checkout…' : 'Subscribe Monthly'}
                      </Button>
                    </div>

                    {/* Yearly Plan */}
                    <div className="bg-gradient-to-br from-amber-800/30 to-stone-800/50 rounded-xl p-6 border-2 border-amber-500/50 relative">
                      <Badge className="absolute top-3 right-3 bg-green-600 text-white">
                        Save 80%
                      </Badge>
                      <div className="flex items-center justify-between mb-4">
                        <div>
                          <h3 className="text-white font-bold text-xl">Yearly</h3>
                          <p className="text-white/40 text-sm">Billed yearly</p>
                        </div>
                        <div className="text-right">
                          <p className="text-3xl font-bold text-white">$12</p>
                          <p className="text-white/40 text-xs">per year</p>
                        </div>
                      </div>
                      <Button
                        disabled
                        aria-describedby="yearly-checkout-status"
                        className="w-full bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-700 hover:to-amber-600"
                      >
                        <Sparkles className="w-4 h-4 mr-2" />
                        Yearly Checkout Unavailable
                      </Button>
                      <p id="yearly-checkout-status" className="mt-2 text-sm text-white/60">Only monthly checkout is offered here for now.</p>
                    </div>
                  </div>

                  {/* Features */}
                  <div className="mt-6 grid md:grid-cols-3 gap-3">
                    {['Accept viewer subscriptions', 'Receive tips & donations', 'Brand partnerships', 'Advanced analytics', 'Custom tier pricing', 'Priority support'].map((feature, i) => (
                      <div key={i} className="flex items-center gap-2 text-sm text-amber-200/80">
                        <Check className="w-4 h-4 text-green-400" />
                        {feature}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
          </>
        ) : (
          <>
            {/* Active Subscription Banner */}
            <Card className="bg-white/[0.03] backdrop-blur-xl border-green-500/30 mb-8">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Unlock className="w-8 h-8 text-green-400" />
                    <div>
                      <h3 className="text-white font-bold text-lg">Monetization Active</h3>
                      <p className="text-white/50 text-sm">
                        {isAdmin && !subscription ? 'Admin access' :
                         subscription?.admin_activated ? `Granted by admin${subscription?.granted_by ? ` (${subscription.granted_by})` : ''}` :
                         `${planLabel}${expiryDate ? ` • Current period ends ${new Date(expiryDate).toLocaleDateString()}` : ''}`}
                      </p>
                    </div>
                  </div>
                  <Badge className="bg-green-600 text-white">Active</Badge>
                </div>
              </CardContent>
            </Card>

            {/* Stats */}
            <div className="grid md:grid-cols-4 gap-6 mb-8">
              <Card className="bg-white/[0.03] backdrop-blur-xl border-white/[0.08]">
                <CardContent className="pt-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-white/50 text-sm">Subscribers</p>
                      <p className="text-3xl font-bold text-white">{subscribersLoading || subscribersError ? '—' : formatCount(subscribers.length)}</p>
                    </div>
                    <Users className="w-12 h-12 text-blue-500" />
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-white/[0.03] backdrop-blur-xl border-white/[0.08]">
                <CardContent className="pt-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-white/50 text-sm">Recent Tips</p>
                      <p className="text-3xl font-bold text-white">{tipsLoading || tipsError ? '—' : formatCount(tips.length)}</p>
                    </div>
                    <DollarSign className="w-12 h-12 text-green-500" />
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-white/[0.03] backdrop-blur-xl border-white/[0.08]">
                <CardContent className="pt-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-white/50 text-sm">Recent Tip Total</p>
                      <p className="text-3xl font-bold text-green-400">{tipsLoading || tipsError ? '—' : `$${totalTipRevenue.toFixed(2)}`}</p>
                    </div>
                    <TrendingUp className="w-12 h-12 text-green-500" />
                  </div>
                </CardContent>
              </Card>

              <Card className="bg-white/[0.03] backdrop-blur-xl border-white/[0.08]">
                <CardContent className="pt-6">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-white/50 text-sm">Total Earnings</p>
                      <p className="text-3xl font-bold text-white">
                        {((creator?.total_earnings_denarii || 0) / 100).toFixed(0)} 🪙
                      </p>
                    </div>
                    <Crown className="w-12 h-12 text-amber-500" />
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Earnings Projection Chart */}
            <div className="mb-8">
              <CreatorEarningsProjection />
            </div>

            {/* Creator Payout Optimizer */}
            <Card className="bg-white/[0.03] backdrop-blur-xl border-white/[0.08] mb-8">
              <CardHeader>
                <CardTitle className="text-white flex items-center gap-2">
                  <TrendingUp className="w-5 h-5 text-amber-400" />
                  Your Payout Tier
                </CardTitle>
              </CardHeader>
              <CardContent>
                <CreatorPayoutOptimizer creatorEarningsUsd={creator?.total_earnings_denarii || 0} />
              </CardContent>
            </Card>

            {/* Referral Section */}
            <Card className="bg-white/[0.03] backdrop-blur-xl border-white/[0.08] mb-8">
              <CardHeader>
                <CardTitle className="text-white">Referral Program</CardTitle>
              </CardHeader>
              <CardContent>
                <ReferralDashboard creatorId={creator?.id} />
              </CardContent>
            </Card>

            {/* Tabs */}
            <Tabs defaultValue="tiers" className="space-y-6">
              <TabsList className="bg-white/5 backdrop-blur-xl border border-white/10 flex-wrap h-auto p-1">
                <TabsTrigger value="tiers" className="gap-1">
                  <Crown className="w-4 h-4" /> Tiers
                </TabsTrigger>
                <TabsTrigger value="offers" className="gap-1">
                  <Zap className="w-4 h-4" /> Offers
                </TabsTrigger>
                <TabsTrigger value="tips" className="gap-1">
                  <Heart className="w-4 h-4" /> Tips
                </TabsTrigger>
                <TabsTrigger value="milestones" className="gap-1">
                  <Trophy className="w-4 h-4" /> Milestones
                </TabsTrigger>
                <TabsTrigger value="subscribers" className="gap-1">
                  <Users className="w-4 h-4" /> Subscribers
                </TabsTrigger>
                <TabsTrigger value="recent-tips" className="gap-1">
                  <DollarSign className="w-4 h-4" /> Recent tips
                </TabsTrigger>
              </TabsList>

              <TabsContent value="tiers">
                <Card className="bg-white/[0.03] backdrop-blur-xl border-white/[0.08]">
                  <CardHeader>
                    <CardTitle className="text-white flex items-center gap-2">
                      <Crown className="w-5 h-5 text-amber-400" />
                      Custom Subscription Tiers
                    </CardTitle>
                    <p className="text-white/50 text-sm mt-2">
                      Create unique tiers with custom names, pricing, and perks
                    </p>
                  </CardHeader>
                  <CardContent>
                    {tiersLoading ? <HostDashboardState message="Loading subscription tiers…" /> : tiersError ? (
                      <HostDashboardState message="Could not load subscription tiers." onRetry={() => refetchTiers()} />
                    ) : <CustomTierEditor
                      creatorId={user?.email} 
                      existingTiers={customTiers}
                      onSave={() => queryClient.invalidateQueries({ queryKey: ['custom-tiers'] })}
                    />}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="offers">
                <Card className="bg-white/[0.03] backdrop-blur-xl border-white/[0.08]">
                  <CardHeader>
                    <CardTitle className="text-white flex items-center gap-2">
                      <Zap className="w-5 h-5 text-yellow-400" />
                      Limited Time Offers
                    </CardTitle>
                    <p className="text-white/50 text-sm mt-2">
                      Create flash sales, discounts, and special promotions
                    </p>
                  </CardHeader>
                  <CardContent>
                    <LimitedTimeOfferManager creatorId={user?.email} />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="tips">
                <Card className="bg-white/[0.03] backdrop-blur-xl border-white/[0.08]">
                  <CardHeader>
                    <CardTitle className="text-white flex items-center gap-2">
                      <Heart className="w-5 h-5 text-pink-400" />
                      Tip Reward Messages
                    </CardTitle>
                    <p className="text-white/50 text-sm mt-2">
                      Set up custom thank-you messages and rewards for different tip amounts
                    </p>
                  </CardHeader>
                  <CardContent>
                    <TipRewardManager creatorId={user?.email} />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="milestones">
                <Card className="bg-white/[0.03] backdrop-blur-xl border-white/[0.08]">
                  <CardHeader>
                    <CardTitle className="text-white flex items-center gap-2">
                      <Trophy className="w-5 h-5 text-yellow-400" />
                      Milestone Alerts
                    </CardTitle>
                    <p className="text-white/50 text-sm mt-2">
                      Automated celebrations when you hit follower, subscriber, or earning goals
                    </p>
                  </CardHeader>
                  <CardContent>
                    <MilestoneAlertManager creatorId={user?.email} />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="subscribers">
                <Card className="bg-white/[0.03] backdrop-blur-xl border-white/[0.08]">
                  <CardHeader>
                    <CardTitle className="text-white">Your Subscribers</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {subscribersLoading ? <HostDashboardState message="Loading subscribers…" /> : subscribersError ? (
                      <HostDashboardState message="Could not load subscribers." onRetry={() => refetchSubscribers()} />
                    ) : subscribers.length > 0 ? (
                      <div className="space-y-3">
                        {subscribers.map(sub => (
                          <div key={sub.id} className="flex items-center justify-between p-4 bg-white/[0.04] border border-white/[0.06] rounded-xl">
                            <div>
                              <p className="text-white font-medium">{sub.viewer_email}</p>
                              <p className="text-white/40 text-sm capitalize">{sub.tier} Tier</p>
                            </div>
                            <Badge className="bg-green-600/20 text-green-300">${sub.monthly_price}/mo</Badge>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-center text-white/40 py-12">No subscribers yet</p>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="recent-tips">
                <Card className="bg-white/[0.03] backdrop-blur-xl border-white/[0.08]">
                  <CardHeader>
                    <CardTitle className="text-white">Recent Tips</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {tipsLoading ? <HostDashboardState message="Loading recent tips…" /> : tipsError ? (
                      <HostDashboardState message="Could not load recent tips." onRetry={() => refetchTips()} />
                    ) : tips.length > 0 ? (
                      <div className="space-y-3">
                        {tips.map(tip => (
                          <div key={tip.id} className="flex items-center justify-between p-4 bg-white/[0.04] border border-white/[0.06] rounded-xl">
                            <div>
                              <p className="text-white font-medium">
                                {tip.is_anonymous ? '🕶️ Anonymous' : tip.sender_email}
                              </p>
                              {tip.message && <p className="text-white/50 text-sm">"{tip.message}"</p>}
                            </div>
                            <div className="text-right">
                              <p className="text-green-400 font-bold text-lg">${Number(tip.amount_usd || 0).toFixed(2)}</p>
                              <p className="text-white/40 text-xs">
                                {new Date(tip.created_date).toLocaleDateString()}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-center text-white/40 py-12">No tips received yet</p>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </>
        )}
      </div>
    </div>
  );
}
