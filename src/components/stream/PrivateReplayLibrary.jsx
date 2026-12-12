import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { replayAction } from './usePrivateReplay';

const button = 'rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/10 disabled:opacity-50';

export default function PrivateReplayLibrary({ accountKey }) {
  const queryClient = useQueryClient();
  const queryKey = ['private-live-replays', accountKey];
  const { data, isPending, error } = useQuery({ queryKey, queryFn: () => replayAction('list'), staleTime: 0, gcTime: 0 });
  const [selected, setSelected] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [message, setMessage] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const requestRef = useRef(0);
  useEffect(() => () => { requestRef.current++; }, []);
  useEffect(() => () => { if (selected?.url) URL.revokeObjectURL(selected.url); }, [selected]);

  const deletion = useMutation({
    mutationFn: id => replayAction('delete', { id }),
    onSuccess: (_response, id) => {
      setConfirmDelete(null);
      setSelected(current => current?.id === id ? null : current);
      queryClient.invalidateQueries({ queryKey });
    },
    onError: issue => setMessage(issue.message),
  });

  const openReplay = async (replay) => {
    const request = ++requestRef.current;
    setBusyId(replay.id);
    setMessage('Loading private replay…');
    try {
      const segments = [];
      for (let index = 0; index < replay.parts; index += 5) {
        const parts = await Promise.all(Array.from({ length: Math.min(5, replay.parts - index) }, (_, offset) =>
          replayAction('read', { id: replay.id, part: index + offset })));
        if (request !== requestRef.current) return;
        segments.push(...parts.map(({ payload }) => Uint8Array.from(atob(payload), character => character.charCodeAt(0))));
      }
      const url = URL.createObjectURL(new Blob(segments, { type: replay.mime_type }));
      setSelected({ ...replay, url });
      setMessage('');
    } catch (issue) {
      if (request === requestRef.current) setMessage(issue.message || 'Could not load the recording.');
    } finally {
      if (request === requestRef.current) setBusyId(null);
    }
  };

  return <section className="space-y-3 text-white">
    {isPending && <p role="status">Loading private replays…</p>}
    {error && <p role="alert">{error.message}</p>}
    {data?.replays.length === 0 && <p className="text-sm text-white/65">No private replays yet. Start a recording in your live room to save one here.</p>}
    {selected && <>
      {selected.mime_type.startsWith('audio') ? <audio controls src={selected.url} className="w-full" /> : <video controls playsInline src={selected.url} className="max-h-72 w-full bg-black" />}
      <a className={button} href={selected.url} download={`legion-replay.${selected.mime_type.includes('mp4') ? 'mp4' : 'webm'}`}>Download replay</a>
    </>}
    {data?.replays.map(replay => <article key={replay.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-white/5 p-3">
      <div className="min-w-32 flex-1"><h4 className="break-words text-sm font-medium">{replay.title}</h4><p className="text-xs text-white/55">{new Date(replay.created_at).toLocaleString()}</p></div>
      <button type="button" className={button} disabled={!!busyId || deletion.isPending} onClick={() => openReplay(replay)}>{busyId === replay.id ? 'Loading…' : 'Open replay'}</button>
      {confirmDelete === replay.id ? <>
        <button type="button" className={`${button} text-red-300`} disabled={deletion.isPending} onClick={() => deletion.mutate(replay.id)}>Delete permanently</button>
        <button type="button" className={button} onClick={() => setConfirmDelete(null)}>Cancel</button>
      </> : <button type="button" className={button} disabled={!!busyId || deletion.isPending} onClick={() => setConfirmDelete(replay.id)}>Delete</button>}
    </article>)}
    {message && <p role="status" className="text-sm text-amber-200">{message}</p>}
  </section>;
}
