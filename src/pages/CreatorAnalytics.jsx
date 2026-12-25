import React from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TrendingUp, Users, Eye, Heart } from 'lucide-react';
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import HostDashboardState from '@/components/shared/HostDashboardState';

export default function CreatorAnalytics() {
  const { data: user, isPending: userPending, isError: userError, refetch: refetchUser } = useQuery({
    queryKey: ['current-user'],
    queryFn: () => base44.auth.me(),
    staleTime: 5 * 60 * 1000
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

  const { data: streams = [], isLoading: streamsLoading, isError: streamsError, refetch: refetchStreams } = useQuery({
    queryKey: ['analytics-streams', creator?.id],
    queryFn: () => base44.entities.Stream.filter({ creator_id: creator.id }, '-created_date', 50),
    enabled: !!creator?.id,
    staleTime: 5 * 60 * 1000
  });

  const { data: videos = [], isLoading: videosLoading, isError: videosError, refetch: refetchVideos } = useQuery({
    queryKey: ['analytics-videos', creator?.id],
    queryFn: () => base44.entities.VlogVideo.filter({ creator_id: creator.id }, '-created_date', 50),
    enabled: !!creator?.id,
    staleTime: 5 * 60 * 1000
  });

  if (userPending || creatorLoading) return <HostDashboardState message="Loading Creator Analytics…" />;
  if (userError) return <HostDashboardState message="Could not load your account." onRetry={() => refetchUser()} />;
  if (creatorError) return <HostDashboardState message="Could not load your channel." onRetry={() => refetchCreator()} />;

  if (!user) {
    return (
      <div className="min-h-screen bg-[#050508] pb-12 flex items-center justify-center px-4">
        <div className="ll-panel max-w-sm p-8 text-center">
          <Eye className="w-10 h-10 text-amber-400 mx-auto mb-4" />
          <h1 className="text-xl font-bold text-white mb-2">Sign in to view analytics</h1>
          <p className="text-sm text-white/50 mb-5">Analytics are available to the creator who owns this channel.</p>
          <button onClick={() => base44.auth.redirectToLogin()} className="ll-btn ll-btn-primary w-full">Sign in</button>
        </div>
      </div>
    );
  }

  if (!creator) {
    return (
      <div className="min-h-screen bg-[#050508] pb-12 flex items-center justify-center px-4">
        <div className="ll-panel max-w-sm p-8 text-center">
          <TrendingUp className="w-10 h-10 text-amber-400 mx-auto mb-4" />
          <h1 className="text-xl font-bold text-white mb-2">Create your channel first</h1>
          <p className="text-sm text-white/50 mb-5">Set up a public creator profile to start tracking performance.</p>
          <Link to={createPageUrl('CreatorOnboarding')} className="ll-btn ll-btn-primary w-full">Set up creator profile</Link>
        </div>
      </div>
    );
  }

  const totalViews = videos.reduce((sum, v) => sum + (v.view_count || 0), 0);
  const totalLikes = videos.reduce((sum, v) => sum + (v.like_count || 0), 0);
  const timedStreams = streams.filter(stream => stream.duration_minutes > 0);
  const avgStreamDuration = timedStreams.length > 0
    ? `${(timedStreams.reduce((sum, stream) => sum + Number(stream.duration_minutes), 0) / timedStreams.length).toFixed(1)}m`
    : '—';

  const viewsData = videos.slice(0, 10).map((v, i) => ({
    name: v.title || `Video ${i + 1}`,
    views: v.view_count || 0,
    likes: v.like_count || 0
  }));

  const streamData = streams.slice(0, 7).map((s, i) => ({
    name: `Stream ${i + 1}`,
    viewers: s.peak_viewers || 0,
    duration: s.duration_minutes || 0
  }));

  return (
    <div className="min-h-screen bg-[#050508] pb-12">
      <div className="max-w-2xl mx-auto px-4">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-amber-100 mb-2">Creator Analytics</h1>
          <p className="text-amber-400/70">Performance across your latest 50 videos and 50 streams.</p>
        </div>

        {/* Overview Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <Card className="bg-stone-800/30 border-amber-600/20">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-amber-400/70 text-sm">Video Views</p>
                  <p className="text-3xl font-bold text-amber-100">{videosLoading || videosError ? '—' : totalViews.toLocaleString()}</p>
                </div>
                <Eye className="w-12 h-12 text-blue-500" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-stone-800/30 border-amber-600/20">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-amber-400/70 text-sm">Total Likes</p>
                  <p className="text-3xl font-bold text-amber-100">{videosLoading || videosError ? '—' : totalLikes.toLocaleString()}</p>
                </div>
                <Heart className="w-12 h-12 text-red-500" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-stone-800/30 border-amber-600/20">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-amber-400/70 text-sm">Followers</p>
                  <p className="text-3xl font-bold text-amber-100">{(creator?.follower_count || 0).toLocaleString()}</p>
                </div>
                <Users className="w-12 h-12 text-green-500" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-stone-800/30 border-amber-600/20">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-amber-400/70 text-sm">Avg Stream Time</p>
                  <p className="text-3xl font-bold text-amber-100">{streamsLoading || streamsError ? '—' : avgStreamDuration}</p>
                </div>
                <TrendingUp className="w-12 h-12 text-purple-500" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Charts */}
        <Tabs defaultValue="videos" className="space-y-6">
          <TabsList className="bg-stone-800/50 border border-amber-600/20">
            <TabsTrigger value="videos">Video Performance</TabsTrigger>
            <TabsTrigger value="streams">Stream Analytics</TabsTrigger>
          </TabsList>

          <TabsContent value="videos">
            <Card className="bg-stone-800/30 border-amber-600/20">
              <CardHeader>
                <CardTitle className="text-amber-100">Video Views & Engagement</CardTitle>
              </CardHeader>
              <CardContent>
                {videosLoading ? <HostDashboardState message="Loading video analytics…" /> : videosError ? (
                  <HostDashboardState message="Could not load video analytics." onRetry={() => refetchVideos()} />
                ) : viewsData.length > 0 ? (
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={viewsData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
                      <XAxis dataKey="name" stroke="rgba(255,255,255,0.5)" />
                      <YAxis stroke="rgba(255,255,255,0.5)" />
                      <Tooltip contentStyle={{ backgroundColor: '#1c1917', border: '1px solid rgba(217,119,6,0.3)' }} />
                      <Legend />
                      <Bar dataKey="views" fill="#f59e0b" />
                      <Bar dataKey="likes" fill="#ef4444" />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="text-amber-400/70 text-center py-8">Upload a video in <Link className="underline" to={createPageUrl('CreatorStudio')}>Creator Studio</Link> to start tracking views and likes.</p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="streams">
            <Card className="bg-stone-800/30 border-amber-600/20">
              <CardHeader>
                <CardTitle className="text-amber-100">Stream Performance</CardTitle>
              </CardHeader>
              <CardContent>
                {streamsLoading ? <HostDashboardState message="Loading stream analytics…" /> : streamsError ? (
                  <HostDashboardState message="Could not load stream analytics." onRetry={() => refetchStreams()} />
                ) : streamData.length > 0 ? (
                  <ResponsiveContainer width="100%" height={300}>
                    <LineChart data={streamData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
                      <XAxis dataKey="name" stroke="rgba(255,255,255,0.5)" />
                      <YAxis stroke="rgba(255,255,255,0.5)" />
                      <Tooltip contentStyle={{ backgroundColor: '#1c1917', border: '1px solid rgba(217,119,6,0.3)' }} />
                      <Legend />
                      <Line type="monotone" dataKey="viewers" stroke="#3b82f6" />
                      <Line type="monotone" dataKey="duration" stroke="#10b981" />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="text-amber-400/70 text-center py-8">No streams recorded for this channel yet.</p>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
