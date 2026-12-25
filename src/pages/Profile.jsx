import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { 
  Edit, 
  Camera, 
  Crown, 
  Link as LinkIcon,
  MapPin,
  Send,
  Trash2
} from 'lucide-react';
import { toast } from 'sonner';
import formatCount from '@/components/shared/FormatCount';
import { prepareProfilePhoto, ProfileCover, ProfileCoverPicker, ProfileGallery } from '@/components/profile/ProfileMedia';
import { useProfileMedia } from '@/components/profile/useProfileMedia';
import { useAuth } from '@/lib/supabase/SupabaseAuthContext';

const postAudiences = {
  public: { label: 'Public', description: 'Anyone who visits your creator profile.' },
  followers: { label: 'Followers', description: 'People who follow your creator profile.' },
  subscribers: { label: 'Subscribers', description: 'People with an active subscription.' },
};
const postLimit = 2000;

const categories = [
  { value: 'gaming', label: 'Gaming' },
  { value: 'music', label: 'Music' },
  { value: 'talk_show', label: 'Talk Show' },
  { value: 'dance', label: 'Dance' },
  { value: 'cooking', label: 'Cooking' },
  { value: 'fitness', label: 'Fitness' },
  { value: 'education', label: 'Education' },
  { value: 'art', label: 'Art' },
  { value: 'comedy', label: 'Comedy' },
  { value: 'other', label: 'Other' }
];

export default function Profile() {
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [editData, setEditData] = useState({});
  const [postBody, setPostBody] = useState('');
  const [postVisibility, setPostVisibility] = useState('public');

  const { user } = useAuth();

  const { data: creator, isLoading } = useQuery({
    queryKey: ['my-creator', user?.email],
    queryFn: async () => {
      if (!user?.email) return null;
      const creators = await base44.entities.Creator.filter({ user_email: user.email }, null, 1);
      return creators[0] || null;
    },
    enabled: !!user?.email,
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false
  });
  const media = useProfileMedia(creator?.id);

  const { data: pastStreams = [] } = useQuery({
    queryKey: ['my-past-streams', creator?.id],
    queryFn: () => base44.entities.Stream.filter({ creator_id: creator.id, status: 'ended' }, '-created_date', 20),
    enabled: !!creator?.id,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false
  });

  const { data: myVideos = [] } = useQuery({
    queryKey: ['my-videos', creator?.id],
    queryFn: () => base44.entities.VlogVideo.filter({ creator_id: creator.id }, '-created_date', 50),
    enabled: !!creator?.id,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false
  });

  const { data: profilePosts = [] } = useQuery({
    queryKey: ['profile-posts', creator?.id],
    queryFn: () => base44.entities.ProfilePost.filter({ creator_id: creator.id }, '-created_date', 50),
    enabled: !!creator?.id,
    staleTime: 60 * 1000,
  });

  const updateMutation = useMutation({
    mutationFn: async (data) => {
      if (creator) {
        return base44.entities.Creator.update(creator.id, data);
      } else {
        return base44.entities.Creator.create({
          user_email: user.email,
          ...data
        });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-creator'] });
      queryClient.invalidateQueries({ queryKey: ['creator', creator?.id] });
      setIsEditing(false);
      toast.success('Profile updated');
    },
    onError: () => toast.error('Could not save your profile. Please try again.'),
  });

  const handleEdit = () => {
    setEditData({
      display_name: creator?.display_name || user?.full_name || '',
      bio: creator?.bio || '',
      category: creator?.category || '',
      social_links: creator?.social_links || {},
      location_label: creator?.location_label || '',
      location_visible: creator?.location_visible || false
    });
    setIsEditing(true);
  };

  const handleSave = () => {
    updateMutation.mutate(editData);
  };

  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !creator || uploadingAvatar) return;
    setUploadingAvatar(true);
    try {
      const image = await prepareProfilePhoto(file);
      const result = await base44.integrations.Core.UploadFile({ file: new File([image], 'avatar.jpg', { type: image.type }) });
      if (!result?.file_url) throw new Error('Upload did not return an image.');
      await base44.entities.Creator.update(creator.id, { avatar_url: result.file_url });
      queryClient.invalidateQueries({ queryKey: ['my-creator'] });
      queryClient.invalidateQueries({ queryKey: ['creator', creator.id] });
      toast.success('Profile picture updated');
    } catch {
      toast.error('Could not update your profile picture. Try a JPEG, PNG, or WebP under 12 MiB.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const refreshPosts = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['profile-posts', creator?.id] }),
    queryClient.invalidateQueries({ queryKey: ['creator-profile-posts', creator?.id] }),
  ]);

  const createPostMutation = useMutation({
    mutationFn: (post) => base44.entities.ProfilePost.create(post),
    onSuccess: () => {
      setPostBody('');
      refreshPosts();
      toast.success('Post published');
    },
  });

  const deletePostMutation = useMutation({
    mutationFn: (id) => base44.entities.ProfilePost.delete(id),
    onSuccess: refreshPosts,
    onError: () => toast.error('Could not delete the post. Please try again.'),
  });

  return (
    <div className="ll-page-enter min-h-screen pb-24">
      <div className="max-w-4xl mx-auto px-3 sm:px-4">
        {/* ── Profile Header ── */}
        <div className="ll-card overflow-hidden mb-5">
          {/* Banner */}
          <div className="relative h-36 overflow-hidden bg-[#24211b] sm:h-48">
            <ProfileCover banner={creator?.banner_url} coverStyle={media.data?.coverStyle} customCover={media.data?.cover} />
            {/* Edit button */}
            <button onClick={handleEdit} disabled={!user || isLoading}
              className="absolute top-3 right-3 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold ll-interactive bg-[#171719] border border-white/[0.15] text-white hover:bg-[#222225]">
              <Edit className="w-3 h-3" /> Edit
            </button>
          </div>

          <div className="px-4 pb-5 -mt-10 relative">
            {/* Avatar */}
            <div className="flex items-end justify-between mb-3">
              <div className="relative">
                <div className="w-20 h-20 rounded-lg overflow-hidden border-4 border-[#171719] bg-[#323237]"
                  style={{ boxShadow:'0 0 0 1px rgba(255,255,255,0.15)' }}>
                  {creator?.avatar_url ? (
                    <img src={creator.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-2xl font-bold text-white">
                      {(creator?.display_name || user?.full_name || 'L').charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
                {creator && <label className="absolute -bottom-1 -right-1 flex size-8 cursor-pointer items-center justify-center rounded-lg bg-amber-400 focus-within:ring-2 focus-within:ring-white focus-within:ring-offset-2">
                  <Camera aria-hidden="true" className="w-3.5 h-3.5 text-black" />
                  <span className="sr-only">Change profile picture</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={handleAvatarUpload} disabled={uploadingAvatar} />
                </label>}
                <span role="status" className="sr-only">{uploadingAvatar ? 'Updating profile picture…' : ''}</span>
              </div>
              {creator?.is_verified && <span className="mb-1 text-xs font-semibold text-amber-300">Verified creator</span>}
            </div>

            {/* Name + info */}
            <div className="mb-4">
              <div className="flex items-center gap-2 mb-0.5">
                <h1 className="ll-heading text-xl text-white">{creator?.display_name || user?.full_name || 'Legionnaire'}</h1>
                {creator?.is_verified && <Crown className="w-4 h-4 text-amber-400" />}
              </div>
              <p className="text-white/40 text-xs capitalize mb-1.5">{creator?.category?.replace('_',' ') || 'Content Creator'}</p>
              {creator?.bio && <p className="text-white/60 text-sm leading-relaxed">{creator.bio}</p>}
              {creator?.location_visible && creator?.location_label && (
                <p className="mt-2 flex items-center gap-1.5 text-white/45 text-xs"><MapPin className="w-3.5 h-3.5" />{creator.location_label}</p>
              )}
              {creator?.social_links && Object.values(creator.social_links).some(Boolean) && (
                <div className="flex items-center gap-3 mt-2 flex-wrap">
                  {Object.entries(creator.social_links).filter(([,v]) => v).map(([platform, value]) => (
                    <a key={platform} href={value.startsWith('http') ? value : `https://${value}`}
                      target="_blank" rel="noopener noreferrer"
                      className="text-amber-400/60 hover:text-amber-400 text-xs flex items-center gap-1 transition-colors">
                      <LinkIcon className="w-3 h-3" /> {platform}
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Public profile summary */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { val: formatCount(creator?.follower_count), label:'Followers' },
                { val: myVideos.length,                      label:'Videos' },
                { val: pastStreams.length,                   label:'Streams' },
              ].map(stat => (
                <div key={stat.label} className="ll-card-inset text-center py-3 px-1">
                  <p className="ll-heading text-base text-white">{stat.val}</p>
                  <p className="text-white/30 text-[10px] mt-0.5">{stat.label}</p>
                </div>
              ))}
            </div>
            {media.data && creator && <ProfileCoverPicker key={creator.id} creatorId={creator.id} selected={media.data.coverStyle} cover={media.data.cover} />}
          </div>
        </div>

        <ProfileGallery key={creator?.id ?? 'new-creator'} creatorId={creator?.id} media={media} editable />

        <section className="ll-card mb-5 p-4">
          <h2 className="ll-section-title">Updates</h2>
          <form className="mt-3 rounded-lg border border-white/15 bg-[#101011] p-3" onSubmit={event => {
            event.preventDefault();
            if (!creator || !postBody.trim() || createPostMutation.isPending) return;
            createPostMutation.mutate({ creator_id: creator.id, body: postBody.trim(), visibility: postVisibility });
          }}>
            <fieldset disabled={!creator || createPostMutation.isPending} className="space-y-3">
              <div className="flex justify-between gap-2">
                <Label htmlFor="profile-post-body" className="text-white">Write an update</Label>
                <span id="profile-post-count" className="text-xs tabular-nums text-white/70">{postBody.length} / {postLimit}</span>
              </div>
              <Textarea id="profile-post-body" aria-describedby="profile-post-count" value={postBody} onChange={event => setPostBody(event.target.value)} maxLength={postLimit} rows={3} placeholder="Share a milestone, a schedule change, or what’s next" className="border-white/15 bg-white/5 text-white placeholder:text-white/50" />
              <div className="flex flex-wrap items-end justify-between gap-3 border-t border-white/10 pt-3">
                <div>
                  <Label htmlFor="profile-post-audience" className="mr-2 text-xs text-white/80">Audience</Label>
                  <select id="profile-post-audience" aria-describedby="profile-post-audience-hint" value={postVisibility} onChange={event => setPostVisibility(event.target.value)} className="rounded border border-white/20 bg-[#171719] px-2 py-1.5 text-xs text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300">
                    {Object.entries(postAudiences).map(([value, audience]) => <option key={value} value={value}>{audience.label}</option>)}
                  </select>
                  <p id="profile-post-audience-hint" className="mt-1 text-xs text-white/65">{postAudiences[postVisibility].description}</p>
                </div>
                <Button type="submit" disabled={!postBody.trim()} className="gap-2 bg-amber-300 font-bold text-black hover:bg-amber-200">
                  <Send aria-hidden="true" className="w-3.5 h-3.5" /> {createPostMutation.isPending ? 'Publishing…' : 'Publish update'}
                </Button>
              </div>
            </fieldset>
            {!creator && <p className="mt-2 text-sm text-white/70">Save your creator profile before publishing an update.</p>}
            {createPostMutation.isError && <p role="alert" className="mt-2 text-sm text-rose-300">Could not publish your update. Your draft is still here.</p>}
          </form>
          <div className="mt-4 space-y-2">
            {profilePosts.map(post => <article key={post.id} className="rounded-lg border border-white/[0.08] bg-[#101011] p-3">
              <div className="flex items-center justify-between gap-3"><p className="text-xs text-white/65">{new Date(post.created_date).toLocaleDateString()} · {postAudiences[post.visibility]?.label ?? 'Public'}</p><button disabled={deletePostMutation.isPending} onClick={() => deletePostMutation.mutate(post.id)} aria-label="Delete post" title="Delete post" className="text-white/60 hover:text-red-400 disabled:opacity-40"><Trash2 className="w-4 h-4" /></button></div>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-white/85">{post.body}</p>
            </article>)}
            {!profilePosts.length && <p className="py-4 text-sm text-white/35">Your updates will appear here.</p>}
          </div>
        </section>

        {/* Edit Dialog */}
        <Dialog open={isEditing} onOpenChange={setIsEditing}>
          <DialogContent className="bg-[#131316]/98 backdrop-blur-2xl border-white/[0.1] max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-white">Edit Profile</DialogTitle>
              <DialogDescription>Update the details shown on your creator profile.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
              <div>
                <Label className="text-white/70">Display Name</Label>
                <Input
                  value={editData.display_name || ''}
                  onChange={(e) => setEditData({ ...editData, display_name: e.target.value })}
                  className="bg-white/5 border-white/10 text-white"
                />
              </div>
              <div>
                <Label className="text-white/70">Category</Label>
                <Select value={editData.category} onValueChange={(v) => setEditData({ ...editData, category: v })}>
                  <SelectTrigger className="bg-white/5 border-white/10 text-white">
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent className="bg-[#131316]/98 backdrop-blur-2xl border-white/[0.1]">
                    {categories.map(cat => (
                      <SelectItem key={cat.value} value={cat.value} className="text-white">
                        {cat.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-white/70">Bio</Label>
                <Textarea
                  value={editData.bio || ''}
                  onChange={(e) => setEditData({ ...editData, bio: e.target.value })}
                  className="bg-white/5 border-white/10 text-white"
                  maxLength={200}
                />
              </div>
              <div>
                <Label className="text-white/70">Location</Label>
                <Input
                  value={editData.location_label || ''}
                  onChange={(e) => setEditData({ ...editData, location_label: e.target.value })}
                  placeholder="City, region, or country"
                  className="bg-white/5 border-white/10 text-white"
                />
                <label className="mt-2 flex items-center gap-2 text-xs text-white/55">
                  <input
                    type="checkbox"
                    checked={Boolean(editData.location_visible)}
                    onChange={(e) => setEditData({ ...editData, location_visible: e.target.checked })}
                    className="h-4 w-4 accent-amber-500"
                  />
                  Show this location publicly on my profile
                </label>
              </div>
              
              {/* Social Links */}
              <div className="space-y-3">
                <Label className="text-white/70">Social Links</Label>
                {[
                  { key: 'youtube', label: 'YouTube', placeholder: 'youtube.com/c/yourchannel' },
                  { key: 'tiktok', label: 'TikTok', placeholder: '@username' },
                  { key: 'instagram', label: 'Instagram', placeholder: '@username' },
                  { key: 'twitter', label: 'X / Twitter', placeholder: '@username' },
                ].map(link => (
                  <div key={link.key}>
                    <span className="text-white/40 text-xs">{link.label}</span>
                    <Input
                      value={editData.social_links?.[link.key] || ''}
                      onChange={(e) => setEditData({ 
                        ...editData, 
                        social_links: { ...editData.social_links, [link.key]: e.target.value } 
                      })}
                      placeholder={link.placeholder}
                      className="bg-white/5 border-white/10 text-white mt-1"
                    />
                  </div>
                ))}
              </div>
              
              <Button onClick={handleSave} disabled={updateMutation.isPending} className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white">
                {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
