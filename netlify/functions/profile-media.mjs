import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { getDatabase } from '@netlify/database';
import { getStore } from '@netlify/blobs';
import { COVER_STYLES, GALLERY_LIMIT, PHOTO_ALT_LIMIT, PHOTO_BYTES, PHOTO_EDGE, profileMediaUrl } from '../../src/components/profile/profileMedia.mjs';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (status, error) => json({ error }, status);

function identityClient() {
  return createClient(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
  );
}

function legacyPhotos(urls) {
  const safeUrls = new Set();
  for (const value of Array.isArray(urls) ? urls : []) {
    if (typeof value !== 'string') continue;
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && !url.username && !url.password) safeUrls.add(url.href);
    } catch {
      continue;
    }
    if (safeUrls.size === GALLERY_LIMIT) break;
  }
  return [...safeUrls].map((url, index) => ({ id: `legacy-${index}`, url, legacy: true }));
}

async function readBytes(request, limit) {
  if (!request.body || Number(request.headers.get('content-length')) > limit) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

function cleanJpeg(bytes) {
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8) return null;
  const segments = [bytes.subarray(0, 2)];
  let dimensions = false;
  for (let offset = 2; offset + 4 <= bytes.length;) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1];
    const size = bytes.readUInt16BE(offset + 2);
    const end = offset + 2 + size;
    if (size < 2 || end > bytes.length) return null;
    if (marker === 0xc0) {
      if (dimensions || size < 8 || bytes[offset + 4] !== 8) return null;
      const height = bytes.readUInt16BE(offset + 5);
      const width = bytes.readUInt16BE(offset + 7);
      if (!width || !height || Math.max(width, height) > PHOTO_EDGE) return null;
      dimensions = true;
    }
    if (marker === 0xda) {
      if (!dimensions) return null;
      for (let scan = end; scan < bytes.length - 1; scan += 1) {
        if (bytes[scan] !== 0xff) continue;
        const next = bytes[++scan];
        if (next === 0xd9 && scan === bytes.length - 1) {
          return Buffer.concat([...segments, bytes.subarray(offset)]);
        }
        if (next !== 0 && (next < 0xd0 || next > 0xd7)) return null;
      }
      return null;
    }
    if ([0xc0, 0xc4, 0xdb, 0xdd].includes(marker)) segments.push(bytes.subarray(offset, end));
    else if (marker !== 0xfe && (marker < 0xe0 || marker > 0xef)) return null;
    offset = end;
  }
  return null;
}

async function readSanitizedPhoto(request) {
  if (request.headers.get('content-type') !== 'image/jpeg') return fail(415, 'Upload a prepared JPEG photo.');
  const bytes = await readBytes(request, PHOTO_BYTES);
  if (!bytes) return fail(413, 'Prepared photos must be no larger than 2 MiB.');
  const image = cleanJpeg(bytes);
  return image ? new Blob([image], { type: 'image/jpeg' }) : fail(415, 'This photo is not a supported JPEG.');
}

function servePhoto(image) {
  return new Response(image, { headers: {
    'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'same-origin',
  } });
}

const coverKey = (creatorId, coverId) => `${creatorId}/cover/${coverId}`;
const coverMetadata = (creatorId, coverId) => coverId ? { id: coverId, url: profileMediaUrl(creatorId, null, coverId) } : null;

async function readCover(sql, creatorId) {
  const [cover] = await sql`select cover_id, blob_scope from creator_profile_covers where creator_id = ${creatorId}`;
  return cover;
}

async function deleteCoverBlob(getPhotos, creatorId, coverId) {
  try {
    await getPhotos().delete(coverKey(creatorId, coverId));
  } catch {
    console.warn('Profile cover cleanup failed.');
  }
}

async function handleCover({ request, creatorId, coverId, sql, getPhotos, scope }) {
  const changed = () => fail(409, 'The cover changed. Refresh the profile and try again.');
  if (request.method === 'GET') {
    const cover = await readCover(sql, creatorId);
    const image = cover?.cover_id === coverId && await getPhotos().get(coverKey(creatorId, coverId), { type: 'blob' });
    return image ? servePhoto(image) : fail(404, 'Cover not found.');
  }

  if (!scope) return fail(503, 'Profile cover changes are temporarily unavailable.');
  if (request.method === 'DELETE') {
    const [removed] = await sql`delete from creator_profile_covers
      where creator_id = ${creatorId} and cover_id = ${coverId} returning blob_scope`;
    if (!removed) return changed();
    if (removed.blob_scope === scope) await deleteCoverBlob(getPhotos, creatorId, coverId);
    return new Response(null, { status: 204 });
  }

  const previous = await readCover(sql, creatorId);
  if ((previous?.cover_id ?? 'new') !== coverId) return changed();
  const image = await readSanitizedPhoto(request);
  if (image instanceof Response) return image;

  const id = randomUUID();
  const store = getPhotos();
  try {
    await store.set(coverKey(creatorId, id), image);
  } catch (error) {
    await deleteCoverBlob(getPhotos, creatorId, id);
    throw error;
  }

  let saved;
  try {
    [saved] = previous
      ? await sql`update creator_profile_covers set cover_id = ${id}, blob_scope = ${scope}
          where creator_id = ${creatorId} and cover_id = ${coverId} returning cover_id`
      : await sql`insert into creator_profile_covers (creator_id, cover_id, blob_scope) values (${creatorId}, ${id}, ${scope})
          on conflict (creator_id) do nothing returning cover_id`;
  } catch (error) {
    let current;
    try {
      current = await readCover(sql, creatorId);
    } catch {
      console.warn('Profile cover cleanup skipped because the database write could not be verified.');
      throw error;
    }
    if (current?.cover_id !== id) {
      await deleteCoverBlob(getPhotos, creatorId, id);
      throw error;
    }
    saved = current;
  }

  if (!saved) {
    await deleteCoverBlob(getPhotos, creatorId, id);
    return changed();
  }
  if (previous?.blob_scope === scope) await deleteCoverBlob(getPhotos, creatorId, previous.cover_id);
  return json({ cover: coverMetadata(creatorId, id) }, previous ? 200 : 201);
}

export function createProfileMediaHandler({
  getIdentity = identityClient,
  getSql = () => getDatabase().sql,
  getPhotos = () => getStore({ name: 'creator-profile-photos', consistency: 'strong' }),
} = {}) {
  return async function profileMedia(request, context) {
    const { searchParams } = new URL(request.url);
    const creatorId = searchParams.get('creator')?.toLowerCase();
    const photoId = searchParams.get('photo')?.toLowerCase();
    const coverId = searchParams.get('cover')?.toLowerCase();
    const { method } = request;
    if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) return fail(405, 'Method not allowed.');
    if (!uuid.test(creatorId ?? '') || (photoId && !uuid.test(photoId)) ||
        (coverId !== undefined && (photoId || method === 'PATCH' || (!uuid.test(coverId) && !(method === 'POST' && coverId === 'new')))) ||
        (method === 'DELETE' && !photoId && !coverId) || (photoId && ['POST', 'PATCH'].includes(method))) {
      return fail(400, 'Invalid profile, photo, or cover.');
    }

    try {
      const identity = getIdentity();
      let email;
      if (method !== 'GET') {
        const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
        if (!token) return fail(401, 'Sign in to change your profile.');
        const { data, error } = await identity.auth.getUser(token);
        if (error || !data?.user?.email || !data.user.email_confirmed_at) return fail(401, 'Sign in with a verified email to change your profile.');
        email = data.user.email;
      }

      const fields = method === 'GET' ? 'id,gallery_urls' : 'id,gallery_urls,user_email';
      const { data: creator, error } = await identity.from('creators').select(fields).eq('id', creatorId).maybeSingle();
      if (error) throw error;
      if (!creator) return fail(404, 'Profile not found.');
      if (method !== 'GET' && email !== creator.user_email) return fail(403, 'Only the profile owner can make changes.');

      const sql = getSql();
      const key = (id) => `${creatorId}/${id}`;
      if (coverId) {
        const deploy = context?.deploy;
        const scope = deploy?.context === 'production' ? 'production' : deploy?.id ? `deploy:${deploy.id}` : null;
        return await handleCover({ request, creatorId, coverId, sql, getPhotos, scope });
      }
      if (method === 'GET' && photoId) {
        const [match] = await sql`select 1 from creator_profile_gallery
          where creator_id = ${creatorId} and photos @> ${JSON.stringify([{ id: photoId }])}::jsonb`;
        const image = match && await getPhotos().get(key(photoId), { type: 'blob' });
        if (!image) return fail(404, 'Photo not found.');
        return servePhoto(image);
      }

      const legacy = legacyPhotos(creator.gallery_urls);
      if (method === 'GET') {
        const [settings] = await sql`select gallery.photos, gallery.cover_style, cover.cover_id
          from (values (${creatorId}::uuid)) as profile(id)
          left join creator_profile_gallery as gallery on gallery.creator_id = profile.id
          left join creator_profile_covers as cover on cover.creator_id = profile.id`;
        const managed = (settings?.photos ?? []).map(photo => ({ ...photo, url: profileMediaUrl(creatorId, photo.id) }));
        return json({ photos: [...managed, ...legacy].slice(0, GALLERY_LIMIT), coverStyle: settings?.cover_style ?? 'original', cover: coverMetadata(creatorId, settings?.cover_id) });
      }

      if (method === 'PATCH') {
        const bytes = await readBytes(request, 256);
        const style = bytes?.toString();
        if (!Object.hasOwn(COVER_STYLES, style)) return fail(400, 'Choose a listed background.');
        await sql`insert into creator_profile_gallery (creator_id, cover_style) values (${creatorId}, ${style})
          on conflict (creator_id) do update set cover_style = excluded.cover_style`;
        return json({ coverStyle: style });
      }

      if (method === 'DELETE') {
        const match = JSON.stringify([{ id: photoId }]);
        const [removed] = await sql`update creator_profile_gallery
          set photos = coalesce((select jsonb_agg(item order by position)
            from jsonb_array_elements(photos) with ordinality as entry(item, position)
            where item->>'id' <> ${photoId}), '[]'::jsonb)
          where creator_id = ${creatorId} and photos @> ${match}::jsonb returning creator_id`;
        if (!removed) return fail(404, 'Photo not found.');
        await getPhotos().delete(key(photoId)).catch(() => console.warn('Profile photo cleanup failed.'));
        return new Response(null, { status: 204 });
      }

      const available = GALLERY_LIMIT - legacy.length;
      const full = () => fail(409, `Your gallery can hold up to ${GALLERY_LIMIT} photos, including existing photos.`);
      const [row] = await sql`select jsonb_array_length(photos) as count from creator_profile_gallery where creator_id = ${creatorId}`;
      if ((row?.count ?? 0) >= available) return full();
      let alt;
      try { alt = decodeURIComponent(request.headers.get('x-photo-alt') || '').trim(); }
      catch { return fail(400, 'Invalid photo description.'); }
      if (alt.length > PHOTO_ALT_LIMIT || /\p{Cc}/u.test(alt)) return fail(400, 'Use a short, single-line photo description.');
      const image = await readSanitizedPhoto(request);
      if (image instanceof Response) return image;

      const id = randomUUID();
      const store = getPhotos();
      await store.set(key(id), image);
      const [saved] = await sql`insert into creator_profile_gallery (creator_id, photos)
        values (${creatorId}, ${JSON.stringify([{ id, alt }])}::jsonb)
        on conflict (creator_id) do update set photos = creator_profile_gallery.photos || excluded.photos
        where jsonb_array_length(creator_profile_gallery.photos) < ${available} returning creator_id`;
      if (!saved) {
        await store.delete(key(id)).catch(() => console.warn('Profile photo cleanup failed.'));
        return full();
      }
      return json({ id, alt, url: profileMediaUrl(creatorId, id) }, 201);
    } catch {
      return fail(503, 'Profile media is temporarily unavailable. Please try again.');
    }
  };
}

export default createProfileMediaHandler();
