import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/supabaseCore';
import { profileMediaUrl } from './profileMedia.mjs';

async function requestMedia(creatorId, { method = 'GET', photoId, coverId, body, headers, signal } = {}) {
  const requestHeaders = new Headers(headers);
  if (method !== 'GET') {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('Sign in to change your profile.');
    requestHeaders.set('Authorization', `Bearer ${session.access_token}`);
  }
  let response;
  try {
    response = await fetch(profileMediaUrl(creatorId, photoId, coverId), { method, headers: requestHeaders, body, signal, redirect: 'error' });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Could not reach profile media. Please try again.');
  }
  if (response.status === 204) return null;
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || 'Profile media is temporarily unavailable.');
  return result;
}

export function useProfileMedia(creatorId) {
  return useQuery({
    queryKey: ['creator-profile-media', creatorId],
    queryFn: ({ signal }) => requestMedia(creatorId, { signal }),
    enabled: Boolean(creatorId),
    staleTime: 30_000,
    retry: false,
  });
}

export function useChangeProfileMedia(creatorId) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (options) => requestMedia(creatorId, options),
    onSettled: () => client.invalidateQueries({ queryKey: ['creator-profile-media', creatorId] }),
  });
}
