import React, { useState, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Upload, Loader2, FileAudio, Image, X } from 'lucide-react';
import { toast } from 'sonner';
import { readAudioDuration, uploadPodcastFile } from './podcastUploads';

export default function EpisodeUploadDialog({ onOpenChange, editEpisode }) {
  const queryClient = useQueryClient();
  const audioInputRef = useRef(null);
  const coverInputRef = useRef(null);
  const [uploading, setUploading] = useState(null);
  const [uploadError, setUploadError] = useState('');

  const [form, setForm] = useState({
    title: editEpisode?.title || '',
    description: editEpisode?.description || '',
    show_notes: editEpisode?.show_notes || '',
    audio_url: editEpisode?.audio_url || '',
    cover_art_url: editEpisode?.cover_art_url || '',
    season_number: editEpisode?.season_number || 1,
    episode_number: editEpisode?.episode_number || 1,
    is_explicit: editEpisode?.is_explicit || false,
    is_published: editEpisode?.is_published || false,
    guests: editEpisode?.guests?.join(', ') || '',
    tags: editEpisode?.tags?.join(', ') || '',
    duration_seconds: editEpisode?.duration_seconds || 0,
  });

  const update = (key, value) => setForm(prev => ({ ...prev, [key]: value }));

  const handleUpload = async (event, kind) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || uploading || saveMutation.isPending) return;
    setUploading(kind);
    setUploadError('');
    try {
      const url = await uploadPodcastFile(file, kind);
      if (kind === 'audio') {
        const duration = await readAudioDuration(file);
        setForm(current => ({ ...current, audio_url: url, duration_seconds: duration }));
      } else update('cover_art_url', url);
    } catch (error) {
      setUploadError(error.message);
    } finally {
      setUploading(null);
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const data = {
        title: form.title.trim(),
        description: form.description.trim(),
        show_notes: form.show_notes.trim(),
        audio_url: form.audio_url,
        cover_art_url: form.cover_art_url,
        season_number: Number(form.season_number) || 1,
        episode_number: Number(form.episode_number) || 1,
        is_explicit: form.is_explicit,
        is_published: form.is_published,
        duration_seconds: form.duration_seconds,
        guests: form.guests ? form.guests.split(',').map(g => g.trim()).filter(Boolean) : [],
        tags: form.tags ? form.tags.split(',').map(t => t.trim()).filter(Boolean) : [],
      };

      await base44.entities.PodcastEpisode.update(editEpisode.id, data);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['podcast-episodes', editEpisode.podcast_id] }),
        queryClient.invalidateQueries({ queryKey: ['all-episodes'] }),
      ]);
      onOpenChange(false);
      toast.success('Episode updated!');
    }
  });
  const busy = !!uploading || saveMutation.isPending;

  return (
    <Dialog open onOpenChange={open => { if (!busy) onOpenChange(open); }}>
      <DialogContent className="bg-stone-900 border-amber-600/30 max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-amber-100">Edit Episode</DialogTitle>
          <DialogDescription>Update episode details, audio, cover art, or visibility.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Audio Upload */}
          <div>
            <Label className="text-amber-200 mb-2 block">Audio File *</Label>
            {form.audio_url ? (
              <div className="flex items-center gap-2 p-3 bg-stone-800 rounded-lg border border-green-500/30">
                <FileAudio className="w-5 h-5 text-green-400" />
                <span className="text-green-300 text-sm flex-1 truncate">{form.audio_url.split('/').pop()}</span>
                <Button variant="ghost" disabled={busy} onClick={() => audioInputRef.current?.click()} className="text-amber-200">Replace audio</Button>
              </div>
            ) : (
              <button
                onClick={() => audioInputRef.current?.click()}
                disabled={busy}
                className="w-full p-6 border-2 border-dashed border-amber-600/30 rounded-lg text-center hover:border-amber-500/50 transition-colors"
              >
                {uploading === 'audio' ? (
                  <Loader2 className="w-8 h-8 text-amber-400 mx-auto animate-spin" />
                ) : (
                  <>
                    <Upload className="w-8 h-8 text-amber-400/50 mx-auto mb-2" />
                    <p className="text-amber-400/70 text-sm">Click to upload MP3, WAV, M4A, etc.</p>
                  </>
                )}
              </button>
            )}
            <input ref={audioInputRef} aria-label="Episode audio file" type="file" accept="audio/*,.m4a,.webm,.mp4" className="hidden" onChange={event => handleUpload(event, 'audio')} />
          </div>

          {/* Title */}
          <div>
            <Label htmlFor="podcast-episode-title" className="text-amber-200">Episode Title *</Label>
            <Input id="podcast-episode-title" value={form.title} onChange={e => update('title', e.target.value)} placeholder="Episode title..." className="bg-stone-800 border-amber-600/20 text-amber-100 mt-1" />
          </div>

          {/* Description */}
          <div>
            <Label className="text-amber-200">Description</Label>
            <Textarea value={form.description} onChange={e => update('description', e.target.value)} placeholder="What's this episode about?" className="bg-stone-800 border-amber-600/20 text-amber-100 mt-1" rows={3} />
          </div>

          {/* Show Notes */}
          <div>
            <Label className="text-amber-200">Show Notes / Timestamps</Label>
            <Textarea value={form.show_notes} onChange={e => update('show_notes', e.target.value)} placeholder="00:00 - Introduction&#10;05:30 - Main Topic..." className="bg-stone-800 border-amber-600/20 text-amber-100 mt-1 font-mono text-xs" rows={4} />
          </div>

          {/* Season / Episode Numbers */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label className="text-amber-200">Season #</Label>
              <Input type="number" min={1} value={form.season_number} onChange={e => update('season_number', e.target.value)} className="bg-stone-800 border-amber-600/20 text-amber-100 mt-1" />
            </div>
            <div>
              <Label className="text-amber-200">Episode #</Label>
              <Input type="number" min={1} value={form.episode_number} onChange={e => update('episode_number', e.target.value)} className="bg-stone-800 border-amber-600/20 text-amber-100 mt-1" />
            </div>
          </div>

          {/* Cover Art */}
          <div>
            <Label className="text-amber-200">Episode Cover Art</Label>
            <div className="flex items-center gap-3 mt-1">
              {form.cover_art_url ? (
                <div className="relative w-20 h-20 rounded-lg overflow-hidden">
                  <img src={form.cover_art_url} className="w-full h-full object-cover" alt="" />
                  <button aria-label="Remove episode cover" disabled={busy} onClick={() => update('cover_art_url', '')} className="absolute top-0 right-0 bg-black/60 rounded-bl-lg p-1 text-white"><X className="w-3 h-3" /></button>
                </div>
              ) : (
                <button aria-label="Upload episode cover" disabled={busy} onClick={() => coverInputRef.current?.click()} className="w-20 h-20 border-2 border-dashed border-amber-600/30 rounded-lg flex items-center justify-center hover:border-amber-500/50">
                  <Image className="w-5 h-5 text-amber-400/50" />
                </button>
              )}
              <p className="text-amber-400/50 text-xs">Falls back to podcast cover if empty</p>
            </div>
            <input ref={coverInputRef} aria-label="Episode cover file" type="file" accept="image/*" className="hidden" onChange={event => handleUpload(event, 'image')} />
          </div>

          {/* Guests */}
          <div>
            <Label className="text-amber-200">Guests (comma-separated)</Label>
            <Input value={form.guests} onChange={e => update('guests', e.target.value)} placeholder="John Doe, Jane Smith" className="bg-stone-800 border-amber-600/20 text-amber-100 mt-1" />
          </div>

          {/* Tags */}
          <div>
            <Label className="text-amber-200">Tags (comma-separated)</Label>
            <Input value={form.tags} onChange={e => update('tags', e.target.value)} placeholder="tech, interview, deep-dive" className="bg-stone-800 border-amber-600/20 text-amber-100 mt-1" />
          </div>

          {/* Toggles */}
          <div className="flex items-center justify-between">
            <Label htmlFor="episode-explicit" className="text-amber-200">Explicit Content</Label>
            <Switch id="episode-explicit" checked={form.is_explicit} onCheckedChange={v => update('is_explicit', v)} />
          </div>
          <div className="flex items-center justify-between">
            <Label htmlFor="episode-published" className="text-amber-200">Publish Immediately</Label>
            <Switch id="episode-published" checked={form.is_published} onCheckedChange={v => update('is_published', v)} />
          </div>

          {/* Submit */}
          {uploading && <p role="status" className="text-sm text-amber-300">Uploading {uploading === 'image' ? 'cover' : 'audio'}…</p>}
          {uploadError && <p role="alert" className="text-sm text-red-300">{uploadError}</p>}
          {saveMutation.isError && <p role="alert" className="text-sm text-red-300">Could not save the episode. Try again.</p>}
          <Button
            onClick={() => saveMutation.mutate()}
            disabled={!form.title.trim() || !form.audio_url || busy}
            className="w-full bg-amber-600 hover:bg-amber-700"
          >
            {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
            Save Changes
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
