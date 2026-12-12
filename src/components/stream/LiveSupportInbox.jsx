import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

const inbox = (action, id) => base44.functions.invoke('liveSupportInbox', { action, id }).then(result => result.data);

export default function LiveSupportInbox() {
  const queryClient = useQueryClient();
  const { data, isPending, error } = useQuery({ queryKey: ['live-support-inbox'], queryFn: () => inbox('list'), gcTime: 0, refetchInterval: 30_000 });
  const resolve = useMutation({ mutationFn: id => inbox('resolve', id), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['live-support-inbox'] }) });
  return <section className="space-y-3 text-white">
    <h2 className="text-lg font-semibold">Live assistance requests</h2>
    {isPending && <p>Loading open requests…</p>}
    {(error || resolve.error) && <p role="alert" className="text-red-300">{(error || resolve.error).message}</p>}
    {data?.tickets.length === 0 && <p className="text-white/65">No open requests.</p>}
    {data?.tickets.map(ticket => <article key={ticket.id} className="space-y-3 rounded-lg border border-white/10 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{ticket.requester_email}</span><time dateTime={ticket.created_at}>{new Date(ticket.created_at).toLocaleString()}</time></div>
      <p className="whitespace-pre-wrap break-words text-sm text-white/85">{ticket.message}</p>
      <div className="flex flex-wrap gap-3 text-sm">
        <a className="text-amber-200 underline" href={`/WatchStream?id=${ticket.stream_id}`}>Open stream</a>
        <a className="text-amber-200 underline" href={`mailto:${encodeURIComponent(ticket.requester_email)}`}>Reply by email</a>
        <button type="button" className="text-emerald-200 underline" disabled={resolve.isPending} onClick={() => resolve.mutate(ticket.id)}>Mark resolved</button>
      </div>
    </article>)}
  </section>;
}
