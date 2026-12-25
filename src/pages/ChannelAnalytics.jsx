import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { motion } from 'framer-motion';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { ArrowLeft, TrendingUp, Users, Eye, DollarSign, Zap, Crown } from 'lucide-react';
import HostDashboardState from '@/components/shared/HostDashboardState';

function StatCard({ icon: Icon, label, value, sub, color = "#f5a623" }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-2xl p-4"
      style={{ background: "rgba(17,17,28,0.8)", border: "1px solid rgba(255,255,255,0.06)" }}
    >
      <div className="flex items-center gap-2 mb-2">
        <div className="w-7 h-7 rounded-xl flex items-center justify-center" style={{ backgroundColor: color + "20" }}>
          <Icon className="w-3.5 h-3.5" style={{ color }} />
        </div>
        <span className="text-xs font-semibold" style={{ color: "rgba(255,255,255,0.50)", fontFamily: "DM Sans, sans-serif" }}>{label}</span>
      </div>
      <p className="text-white font-black text-xl leading-none" style={{ fontFamily: "Syne, sans-serif" }}>{value}</p>
      {sub && <p className="text-[11px] mt-1" style={{ color: "rgba(255,255,255,0.35)" }}>{sub}</p>}
    </motion.div>
  );
}

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl px-3 py-2" style={{ background: "rgba(13,13,20,0.95)", border: "1px solid rgba(245,166,35,0.25)" }}>
      <p className="text-amber-400 text-xs font-bold mb-1">{label}</p>
      {payload.map((p, i) => (
        <p key={i} className="text-white text-xs">{p.name}: <span style={{ color: p.color }}>{p.value?.toLocaleString()}</span></p>
      ))}
    </div>
  );
};

export default function ChannelAnalytics() {
  const [period, setPeriod] = useState(7);
  const { data: user, isPending: userPending, isError: userError, refetch: refetchUser } = useQuery({
    queryKey: ['current-user'],
    queryFn: () => base44.auth.me(),
  });

  const { data: creator, isLoading: creatorLoading, isError: creatorError, refetch: refetchCreator } = useQuery({
    queryKey: ['my-creator', user?.email],
    queryFn: async () => {
      const creators = await base44.entities.Creator.filter({ user_email: user.email }, null, 1);
      return creators[0] || null;
    },
    enabled: !!user?.email,
  });

  const { data: recentStreams = [], isLoading: streamsLoading, isError: streamsError, refetch: refetchStreams } = useQuery({
    queryKey: ['channel-analytics-streams', creator?.id],
    queryFn: () => base44.entities.Stream.filter(
      { creator_id: creator?.id, platform_type: "legion_live" },
      '-created_date',
      90
    ),
    enabled: !!creator?.id,
  });

  const { data: recentGifts = [], isLoading: giftsLoading, isError: giftsError, refetch: refetchGifts } = useQuery({
    queryKey: ['channel-analytics-gifts', creator?.id],
    queryFn: () => base44.entities.GiftTransaction.filter(
      { receiver_creator_id: creator.id },
      '-created_date',
      200
    ),
    enabled: !!creator?.id,
  });

  // ── Derived metrics ──────────────────────────────────────────────────
  const cutoff = Date.now() - period * 86400000;
  const streams = recentStreams.filter(stream => Date.parse(stream.created_date) >= cutoff);
  const giftTxns = recentGifts.filter(gift => Date.parse(gift.created_date) >= cutoff);
  const totalGiftValue = giftTxns.reduce((sum, gift) => sum + Number(gift.amount_denarii || 0), 0);
  const peakViewers = Math.max(...streams.map(stream => stream.peak_viewers || stream.viewer_count || 0), 0);

  // Earnings per stream chart data
  const earningsData = streams.slice(0, 14).reverse().map((s, i) => ({
    name:     `S${i + 1}`,
    earnings: giftTxns
      .filter(t => t.stream_id === s.id)
      .reduce((sum, gift) => sum + Number(gift.amount_denarii || 0), 0),
  }));

  // Gift by hour of day (24-hour heatmap)
  const hourData = Array.from({ length: 24 }, (_, h) => ({
    hour:  `${h}:00`,
    gifts: giftTxns.filter(t => new Date(t.created_date).getHours() === h).length,
  }));

  // Top gifters
  const gifterMap = {};
  giftTxns.forEach(t => {
    if (!t.sender_email) return;
    gifterMap[t.sender_email] = (gifterMap[t.sender_email] || { name: t.sender_name || t.sender_email, total: 0 });
    gifterMap[t.sender_email].total += Number(t.amount_denarii || 0);
  });
  const topGifters = Object.values(gifterMap).sort((a, b) => b.total - a.total).slice(0, 5);

  // Peak hour insight
  const peakHour = hourData.reduce((best, h) => h.gifts > best.gifts ? h : best, hourData[0] || { hour: "N/A", gifts: 0 });

  return (
    <div className="min-h-screen pb-28" style={{ background: "var(--ll-void, #050508)" }}>

      {/* Header */}
      <div className="sticky top-0 z-30 px-4 py-3" style={{ background: "rgba(5,5,8,0.92)", backdropFilter: "blur(20px)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="flex items-center gap-3">
          <Link to={createPageUrl('CreatorAnalytics')} aria-label="Creator Analytics" className="w-9 h-9 rounded-xl bg-white/[0.06] flex items-center justify-center">
            <ArrowLeft className="w-4 h-4 text-white/70" />
          </Link>
          <div>
            <h1 className="text-white font-black text-lg leading-none" style={{ fontFamily: "Syne, sans-serif" }}>Channel Analytics</h1>
            <p className="text-[11px] mt-0.5" style={{ color: "rgba(255,255,255,0.40)" }}>{creator?.display_name || "Your channel"}</p>
          </div>
        </div>
      </div>

      <div className="px-4 pt-5 space-y-6">
        {userPending || creatorLoading || streamsLoading || giftsLoading ? <HostDashboardState message="Loading Channel Analytics…" /> : userError ? (
          <HostDashboardState message="Could not load your account." onRetry={() => refetchUser()} />
        ) : !user ? (
          <button className="ll-btn ll-btn-primary" onClick={() => base44.auth.redirectToLogin()}>Sign in to view Channel Analytics</button>
        ) : creatorError ? (
          <HostDashboardState message="Could not load your channel." onRetry={() => refetchCreator()} />
        ) : !creator ? (
          <Link className="ll-btn ll-btn-primary" to={createPageUrl('CreatorOnboarding')}>Set up a channel to view analytics</Link>
        ) : <>
        {/* Period selector */}
        <div className="flex gap-2">
          {[7, 30, 90].map(days => (
            <button key={days} onClick={() => setPeriod(days)} aria-pressed={period === days}
              className="px-4 py-2 rounded-full text-xs font-semibold transition-all"
              style={{
                background:   period === days ? "#f5a623" : "rgba(255,255,255,0.06)",
                color:        period === days ? "#000" : "rgba(255,255,255,0.55)",
                boxShadow:    period === days ? "0 0 12px rgba(245,166,35,0.30)" : "none",
              }}
            >
              {days} days
            </button>
          ))}
        </div>
        {streamsError || giftsError ? (
          <HostDashboardState message="Could not load channel activity." onRetry={() => {
            if (streamsError) refetchStreams();
            if (giftsError) refetchGifts();
          }} />
        ) : !streams.length && !giftTxns.length ? (
          <p className="ll-panel p-6 text-center text-white/70">No streams or gifts recorded in the last {period} days.</p>
        ) : <>
        <p className="text-xs text-white/60">Based on your latest 90 streams and 200 gifts. Gift values show Denarii sent, not payouts.</p>

        {/* Stat cards */}
        <div className="grid grid-cols-2 gap-3">
          <StatCard icon={DollarSign} label="Gift Value" value={totalGiftValue.toLocaleString()} sub="Denarii sent" color="#f5a623" />
          <StatCard icon={Users} label="Gifts Received" value={giftTxns.length.toLocaleString()} color="#3b82f6" />
          <StatCard icon={Eye} label="Peak Viewers" value={streams.length ? peakViewers.toLocaleString() : '—'} sub="Single stream" color="#10b981" />
          <StatCard icon={TrendingUp} label="Streams" value={streams.length.toLocaleString()} sub={`Last ${period} days`} color="#ec4899" />
        </div>

        {/* Earnings per stream chart */}
        {earningsData.some(stream => stream.earnings > 0) && (
          <div className="rounded-2xl p-4" style={{ background: "rgba(17,17,28,0.8)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <h2 className="text-white font-bold text-sm mb-4" style={{ fontFamily: "Syne, sans-serif" }}>Gifts Per Stream</h2>
            <ResponsiveContainer width="100%" height={160}>
              <BarChart data={earningsData} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                <XAxis dataKey="name" tick={{ fill: "rgba(255,255,255,0.35)", fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "rgba(255,255,255,0.35)", fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="earnings" name="Denarii" fill="#f5a623" radius={[4,4,0,0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Gift activity by hour */}
        {!giftTxns.length ? <p className="ll-panel p-4 text-sm text-white/60">No gifts recorded in the last {period} days.</p> : <div className="rounded-2xl p-4" style={{ background: "rgba(17,17,28,0.8)", border: "1px solid rgba(255,255,255,0.06)" }}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-white font-bold text-sm" style={{ fontFamily: "Syne, sans-serif" }}>Gift Activity by Hour</h2>
            <div className="flex items-center gap-1.5 text-[10px]" style={{ color: "#10b981" }}>
              <Zap className="w-3 h-3" />
              Peak: {peakHour.hour} (local time)
            </div>
          </div>
          <ResponsiveContainer width="100%" height={120}>
            <LineChart data={hourData} margin={{ top: 4, right: 4, bottom: 0, left: -28 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
              <XAxis dataKey="hour" tick={{ fill: "rgba(255,255,255,0.25)", fontSize: 8 }} interval={3} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "rgba(255,255,255,0.25)", fontSize: 9 }} axisLine={false} tickLine={false} />
              <Tooltip content={<CustomTooltip />} />
              <Line type="monotone" dataKey="gifts" name="Gifts" stroke="#e63946" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>}

        {/* Top gifters */}
        {topGifters.length > 0 && (
          <div className="rounded-2xl p-4" style={{ background: "rgba(17,17,28,0.8)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <h2 className="text-white font-bold text-sm mb-3 flex items-center gap-2" style={{ fontFamily: "Syne, sans-serif" }}>
              <Crown className="w-4 h-4 text-amber-400" />
              Top Supporters
            </h2>
            {topGifters.map((g, i) => (
              <div key={g.name} className="flex items-center gap-3 mb-2.5">
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-black text-black shrink-0"
                  style={{ backgroundColor: i === 0 ? "#f5a623" : i === 1 ? "#C0C0C0" : i === 2 ? "#CD7F32" : "rgba(255,255,255,0.10)", color: i < 3 ? "#000" : "rgba(255,255,255,0.6)" }}
                >
                  {i + 1}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-white text-xs font-semibold truncate">{g.name}</p>
                  <div className="h-1 rounded-full mt-1 overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.round((g.total / (topGifters[0]?.total || 1)) * 100)}%`, background: "linear-gradient(90deg,#f5a623,#e07b0e)" }}
                    />
                  </div>
                </div>
                <span className="text-amber-400 text-xs font-bold shrink-0 ll-mono">{g.total.toLocaleString()} ◆</span>
              </div>
            ))}
          </div>
        )}

        </>}
        </>}
      </div>
    </div>
  );
}
