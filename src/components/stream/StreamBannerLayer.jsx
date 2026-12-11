import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { PanelsTopLeft, Plus } from 'lucide-react';
import { supabase } from '@/lib/supabase/supabaseCore';
import DraggableBanner from './DraggableBanner';
import BannerEditModal from './BannerEditModal';
import { toast } from 'sonner';
import { StreamToolButton } from './StreamToolsRail';

/**
 * StreamBannerLayer — renders all custom banners for a stream. The host can
 * toggle edit mode to drag/resize/add/edit banners; changes persist to
 * stream_banners and broadcast to viewers via realtime.
 */
export default function StreamBannerLayer({ streamId, creatorEmail, isHost, containerRef, toolTarget }) {
  const [banners, setBanners] = useState([]);
  const [editMode, setEditMode] = useState(false);
  const [editing, setEditing] = useState(null);
  const pendingSave = useRef({});

  // Load + realtime subscribe
  useEffect(() => {
    if (!streamId) return;
    let active = true;
    const load = async () => {
      const { data } = await supabase.from('stream_banners').select('*').eq('stream_id', streamId).order('z_index');
      if (active && data) setBanners(data);
    };
    load();
    const chan = supabase
      .channel(`banners_${streamId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stream_banners', filter: `stream_id=eq.${streamId}` }, load)
      .subscribe();
    return () => { active = false; supabase.removeChannel(chan); };
  }, [streamId]);

  // Local optimistic change; commit persists to DB
  const handleChange = useCallback((banner, patch, commit) => {
    setBanners(prev => prev.map(b => b.id === banner.id ? { ...b, ...patch } : b));
    pendingSave.current[banner.id] = { ...pendingSave.current[banner.id], ...patch };
    if (commit) {
      const updates = pendingSave.current[banner.id];
      pendingSave.current[banner.id] = null;
      if (updates && Object.keys(updates).length) {
        supabase.from('stream_banners').update({ ...updates, updated_at: new Date().toISOString() }).eq('id', banner.id)
          .then(({ error }) => { if (error) toast.error('Save failed'); });
      }
    }
  }, []);

  const addBanner = async (data) => {
    const { error } = await supabase.from('stream_banners').insert({
      stream_id: streamId, creator_email: creatorEmail, x: 55, y: 15, width: 38, height: 12, ...data,
    });
    if (error) toast.error('Could not add banner'); else toast.success('Banner added');
    setEditing(null);
  };

  const saveEdit = async (id, data) => {
    const { error } = await supabase.from('stream_banners').update({ ...data, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) toast.error('Save failed'); else toast.success('Banner updated');
    setEditing(null);
  };

  const deleteBanner = async (id) => {
    await supabase.from('stream_banners').delete().eq('id', id);
    setEditing(null);
    toast.success('Banner removed');
  };

  return (
    <>
      {banners.map(b => (
        <DraggableBanner
          key={b.id}
          banner={b}
          editable={isHost && editMode}
          containerRef={containerRef}
          onChange={(patch, commit) => handleChange(b, patch, commit)}
          onEdit={(banner) => setEditing(banner)}
        />
      ))}

      {isHost && toolTarget && createPortal(
        <div role="group" aria-label="Banner tools" className="grid gap-0.5 border-t border-white/10 pt-1">
          <StreamToolButton icon={PanelsTopLeft} aria-pressed={editMode} onClick={() => setEditMode(v => !v)}>
            Edit banners
          </StreamToolButton>
          {editMode && (
            <StreamToolButton icon={Plus} onClick={() => setEditing({ _new: true, kind: 'text', title: '', content: '' })}>
              Add banner
            </StreamToolButton>
          )}
        </div>, toolTarget
      )}

      {editing && (
        <BannerEditModal
          banner={editing}
          onClose={() => setEditing(null)}
          onSave={(data) => editing._new ? addBanner(data) : saveEdit(editing.id, data)}
          onDelete={editing._new ? null : () => deleteBanner(editing.id)}
        />
      )}
    </>
  );
}
