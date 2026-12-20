import { randomUUID } from 'node:crypto';
import { getDatabase } from '@netlify/database';
import { getStore } from '@netlify/blobs';
import { openDestination, relayRequest, sealDestination } from './youtube-relay.mjs';
import { isMultiPanelStream, isPanelSeatCount } from '../../src/lib/panel-seats.mjs';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const youtubeId = /^[\w-]{11}$/;
const replayType = /^(?:audio|video)\/(?:webm|mp4)(?:;codecs=[\w.,-]+)?$/i;
const chatModes = ['all', 'slow', 'followers', 'subscribers', 'locked'];
const respond = (status, error) => Response.json({ error }, { status });
const isOwner = (email, ownerEmail) => !!email && !!ownerEmail && email.toLowerCase() === ownerEmail.toLowerCase();
const partKey = (id, part) => `${id}/part-${part}`;

export async function getRoom(admin, id, marketplace = false) {
  if (!uuid.test(id || '')) return null;
  if (marketplace) {
    const { data: room, error } = await admin.from('affiliate_live_streams').select('id, title, status, partner_id').eq('id', id).maybeSingle();
    if (error) throw new Error('Could not verify the live room.');
    if (!room) return null;
    const { data: partner, error: ownerError } = await admin.from('affiliate_partners').select('user_email').eq('id', room.partner_id).maybeSingle();
    if (ownerError) throw new Error('Could not verify the marketplace host.');
    return { ...room, creator_email: partner?.user_email };
  }
  const { data, error } = await admin.from('streams')
    .select('id, title, creator_id, creator_email, status, stream_type, creators(user_email)').eq('id', id).maybeSingle();
  if (error) throw new Error('Could not verify the live room.');
  return data;
}

async function isModerator(admin, streamId, email) {
  const { data, error } = await admin.from('stream_moderators').select('id').eq('stream_id', streamId)
    .eq('moderator_email', email).eq('is_active', true).limit(1);
  return !error && !!data?.length;
}

export async function liveChatRestriction({ admin, user, streamId }) {
  if (!uuid.test(streamId || '')) return null;
  const { sql } = getDatabase();
  const [settings] = await sql`SELECT chat_mode FROM live_room_programs WHERE stream_id = ${streamId}`;
  if (!settings || settings.chat_mode === 'all') return null;
  const room = await getRoom(admin, streamId);
  if (!room) return 'The live room is unavailable.';
  const creatorEmail = room.creator_email || room.creators?.user_email;
  if (isOwner(user.email, creatorEmail) || await isModerator(admin, streamId, user.email)) return null;
  switch (settings.chat_mode) {
    case 'locked': return 'Chat is paused by the host or a moderator.';
    case 'followers': {
      const { data } = await admin.from('follows').select('id').eq('following_creator_id', room.creator_id).eq('follower_email', user.email).limit(1);
      return data?.length ? null : 'Follow the host to chat in this room.';
    }
    case 'subscribers': {
      const { data } = await admin.from('fan_club_memberships').select('id').eq('creator_email', creatorEmail).eq('user_email', user.email).eq('status', 'active').limit(1);
      return data?.length ? null : 'Join the host’s fan club to chat in this room.';
    }
    case 'slow': {
      const [slot] = await sql`INSERT INTO live_room_slow_chat (stream_id, user_id) VALUES (${streamId}, ${user.id}) ON CONFLICT (stream_id, user_id) DO UPDATE SET last_sent_at = now() WHERE live_room_slow_chat.last_sent_at <= now() - interval '30 seconds' RETURNING user_id`;
      return slot ? null : 'Slow mode is on. Wait 30 seconds between messages.';
    }
    default: return null;
  }
}

export async function liveRoomTools({ admin, supabase, user, params = {} }) {
  const { action, streamId } = params;
  if (!uuid.test(streamId || '')) return respond(400, 'A valid stream is required.');
  const room = await getRoom(admin, streamId);
  const settingPanelSize = action === 'panel_seat_count';
  if (room?.status !== 'live' && !(settingPanelSize && room?.status === 'scheduled')) return respond(404, 'This room is not live.');
  const host = isOwner(user?.email, room.creator_email || room.creators?.user_email);
  if (settingPanelSize) {
    if (!user?.id || !user.email) return respond(401, 'Sign in to change the panel size.');
    if (!host) return respond(403, 'Only the host can change the panel size.');
    if (!isMultiPanelStream(room.stream_type) || !isPanelSeatCount(params.value)) {
      return respond(400, 'Choose 4, 6, 9, or 12 seats for a multi-panel stream.');
    }
    if (room.status === 'live') {
      const { data: occupied, error } = await admin.from('stream_panel_seats').select('seat_index')
        .eq('stream_id', streamId).gte('seat_index', params.value).not('occupant_email', 'is', null).limit(1);
      if (error) throw new Error('Could not check occupied seats.');
      if (occupied?.length) return respond(409, 'Move or remove guests in the higher seats before reducing the panel size.');
    }
    const { sql } = getDatabase();
    const [settings] = await sql`INSERT INTO live_room_programs (stream_id, panel_seat_count) VALUES (${streamId}, ${params.value}) ON CONFLICT (stream_id) DO UPDATE SET panel_seat_count = EXCLUDED.panel_seat_count RETURNING *`;
    return { settings };
  }
  const { sql } = getDatabase();
  if (!host && (action === 'get' || action === 'support')) {
    const { data, error } = await supabase.rpc('has_ppv_access', { p_stream_id: streamId, p_email: user?.email || '' });
    if (error || data !== true) return respond(403, 'Room access is required.');
  }
  if (action === 'get') {
    const [settings] = await sql`SELECT topic, program, youtube_id, youtube_started_at, welcome, chat_mode, pinned_message, panel_seat_count FROM live_room_programs WHERE stream_id = ${streamId}`;
    const [relay] = host ? await sql`SELECT active FROM live_room_youtube_relays WHERE stream_id = ${streamId}` : [];
    return { settings: settings || {}, relayActive: !!relay?.active };
  }

  if (!user?.id || !user.email) return respond(401, 'Sign in to use this tool.');
  if (action === 'support') {
    const message = typeof params.message === 'string' ? params.message.trim() : '';
    if (!message || message.length > 1500) return respond(400, 'Enter a message of up to 1,500 characters.');
    const [recent] = await sql`SELECT id FROM live_room_support WHERE requester_email = ${user.email} AND created_at > now() - interval '1 minute' LIMIT 1`;
    if (recent) return respond(429, 'A request was already sent. Try again in a minute.');
    const id = randomUUID();
    await sql`INSERT INTO live_room_support (id, stream_id, requester_email, message) VALUES (${id}, ${streamId}, ${user.email}, ${message})`;
    return { id };
  }

  const modChatLock = !host && action === 'chat_lock' && typeof params.value === 'boolean' && await isModerator(admin, streamId, user.email);
  if (!host && !modChatLock) return respond(403, 'Only the host can change room settings.');
  let settings;
  if (action === 'topic' || action === 'program') {
    const limit = action === 'topic' ? 100 : 1200;
    if (typeof params.value !== 'string' || params.value.length > limit) return respond(400, `Enter up to ${limit} characters.`);
    if (action === 'topic') {
      [settings] = await sql`INSERT INTO live_room_programs (stream_id, topic) VALUES (${streamId}, ${params.value.trim()}) ON CONFLICT (stream_id) DO UPDATE SET topic = EXCLUDED.topic RETURNING *`;
    } else {
      [settings] = await sql`INSERT INTO live_room_programs (stream_id, program) VALUES (${streamId}, ${params.value.trim()}) ON CONFLICT (stream_id) DO UPDATE SET program = EXCLUDED.program RETURNING *`;
    }
  } else if (action === 'pin') {
    if (typeof params.value !== 'string' || params.value.length > 200) return respond(400, 'Enter a pinned message of up to 200 characters.');
    [settings] = await sql`INSERT INTO live_room_programs (stream_id, pinned_message) VALUES (${streamId}, ${params.value.trim()}) ON CONFLICT (stream_id) DO UPDATE SET pinned_message = EXCLUDED.pinned_message RETURNING *`;
  } else if (action === 'chat_mode' || action === 'chat_lock') {
    const mode = action === 'chat_lock' && typeof params.value === 'boolean' ? params.value ? 'locked' : 'all' : params.value;
    if (!chatModes.includes(mode) || (!host && !['all', 'locked'].includes(mode))) return respond(400, 'Invalid chat mode.');
    [settings] = await sql`INSERT INTO live_room_programs (stream_id, chat_mode) VALUES (${streamId}, ${mode}) ON CONFLICT (stream_id) DO UPDATE SET chat_mode = EXCLUDED.chat_mode RETURNING *`;
  } else if (action === 'youtube') {
    if (typeof params.value !== 'string' || (params.value && !youtubeId.test(params.value))) return respond(400, 'Select a valid YouTube video.');
    const start = params.value ? new Date().toISOString() : null;
    [settings] = await sql`INSERT INTO live_room_programs (stream_id, youtube_id, youtube_started_at) VALUES (${streamId}, ${params.value}, ${start}) ON CONFLICT (stream_id) DO UPDATE SET youtube_id = EXCLUDED.youtube_id, youtube_started_at = EXCLUDED.youtube_started_at RETURNING *`;
  } else if (action === 'welcome' && typeof params.value === 'boolean') {
    [settings] = await sql`INSERT INTO live_room_programs (stream_id, welcome) VALUES (${streamId}, ${params.value}) ON CONFLICT (stream_id) DO UPDATE SET welcome = EXCLUDED.welcome RETURNING *`;
  } else {
    return respond(400, 'Unknown live room action.');
  }
  return { settings };
}

export async function liveYoutubeRelay({ admin, user, params = {} }) {
  if (!user?.id) return respond(401, 'Sign in to manage YouTube relay.');
  const { streamId, action } = params;
  if (!uuid.test(streamId || '') || !['start', 'stop'].includes(action)) return respond(400, 'Invalid relay operation.');
  const room = await getRoom(admin, streamId);
  if (!room || !isOwner(user.email, room.creator_email || room.creators?.user_email)) return respond(403, 'Only the host can manage this relay.');
  const { sql } = getDatabase();
  const appId = process.env.ZEGOCLOUD_APP_ID;
  const secret = process.env.ZEGOCLOUD_SERVER_SECRET;
  if (!appId || !secret) return respond(503, 'YouTube relay is not available on this site.');
  if (action === 'stop') {
    const [relay] = await sql`SELECT destination, active FROM live_room_youtube_relays WHERE stream_id = ${streamId}`;
    if (!relay) return { relayActive: false };
    if (!relay.active) return respond(409, 'YouTube relay is still starting. Try again shortly.');
    const destination = openDestination(relay.destination, secret);
    await relayRequest({ action, streamId, destination, appId, secret });
    await sql`DELETE FROM live_room_youtube_relays WHERE stream_id = ${streamId}`;
    return { relayActive: false };
  }
  if (room.status !== 'live') return respond(409, 'Start your Legion broadcast before connecting YouTube.');
  if (typeof params.key !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(params.key)) return respond(400, 'Enter a YouTube Live stream key.');
  const destination = `rtmps://a.rtmps.youtube.com:443/live2/${params.key}`;
  const sealed = sealDestination(destination, secret);
  const [claimed] = await sql`INSERT INTO live_room_youtube_relays (stream_id, destination) VALUES (${streamId}, ${sealed}) ON CONFLICT (stream_id) DO NOTHING RETURNING stream_id`;
  if (!claimed) return respond(409, 'There is already a YouTube relay for this stream.');
  try {
    await relayRequest({ action, streamId, destination, appId, secret });
    await sql`UPDATE live_room_youtube_relays SET active = true WHERE stream_id = ${streamId}`;
  } catch (error) {
    await relayRequest({ action: 'stop', streamId, destination, appId, secret }).catch(() => {});
    await sql`DELETE FROM live_room_youtube_relays WHERE stream_id = ${streamId}`;
    throw error;
  }
  return { relayActive: true };
}

export async function privateReplay({ admin, user, params = {} }) {
  if (!user?.id) return respond(401, 'Sign in to manage private replays.');
  const { action, id } = params;
  const { sql } = getDatabase();
  if (action === 'list') {
    const replays = await sql`SELECT id, title, mime_type, created_at, parts, size_bytes FROM live_room_replays WHERE owner_id = ${user.id} AND finished_at IS NOT NULL ORDER BY created_at DESC LIMIT 30`;
    return { replays };
  }
  if (action === 'start') {
    if (!uuid.test(params.streamId || '') || !replayType.test(params.mimeType || '')) return respond(400, 'Unsupported replay format or stream.');
    const room = await getRoom(admin, params.streamId);
    if (room?.status !== 'live' || !isOwner(user.email, room.creator_email || room.creators?.user_email)) return respond(403, 'Only the live host can record this stream.');
    const [quota] = await sql`SELECT count(*)::int AS total FROM live_room_replays WHERE owner_id = ${user.id} AND (finished_at IS NOT NULL OR created_at > now() - interval '1 hour')`;
    if (quota.total >= 20) return respond(409, 'Replay library is full. Delete an older replay before recording.');
    const replayId = randomUUID();
    await sql`INSERT INTO live_room_replays (id, owner_id, stream_id, title, mime_type) VALUES (${replayId}, ${user.id}, ${room.id}, ${room.title || 'Live stream'}, ${params.mimeType})`;
    return { id: replayId };
  }
  if (!uuid.test(id || '')) return respond(400, 'Invalid replay.');
  const [replay] = await sql`SELECT * FROM live_room_replays WHERE id = ${id} AND owner_id = ${user.id}`;
  if (!replay) return respond(404, 'Replay not found.');
  const store = getStore({ name: 'private-live-replays', consistency: 'strong' });
  const part = params.part;
  if (action === 'append') {
    if (replay.finished_at) return respond(409, 'Replay is already closed.');
    if (Number.isInteger(part) && part >= 0 && part < replay.parts) return { ok: true };
    if (part !== replay.parts || part >= 480 || typeof params.payload !== 'string' || params.payload.length > 2_800_000) return respond(400, 'Invalid replay segment.');
    const bytes = Buffer.from(params.payload, 'base64');
    if (!bytes.length || replay.size_bytes + bytes.length > 150 * 1024 * 1024) return respond(413, 'Replay storage limit reached.');
    if (Date.now() - new Date(replay.created_at).getTime() > 3600_000) return respond(409, 'Recording session expired.');
    await store.set(partKey(id, part), new Blob([bytes]));
    await sql`UPDATE live_room_replays SET parts = parts + 1, size_bytes = size_bytes + ${bytes.length} WHERE id = ${id} AND parts = ${part} AND finished_at IS NULL`;
    return { ok: true };
  }
  if (action === 'finish') {
    if (!replay.parts || replay.parts !== part) return respond(409, 'Recording has missing segments.');
    await sql`UPDATE live_room_replays SET finished_at = coalesce(finished_at, now()) WHERE id = ${id}`;
    return { ok: true };
  }
  if (action === 'read') {
    if (!replay.finished_at || !Number.isInteger(part) || part < 0 || part >= replay.parts) return respond(404, 'Recording segment not found.');
    const bytes = await store.get(partKey(id, part), { type: 'arrayBuffer' });
    if (!bytes) return respond(404, 'Recording segment not found.');
    return Response.json({ payload: Buffer.from(bytes).toString('base64') }, { headers: { 'Cache-Control': 'private, no-store' } });
  }
  if (action === 'delete') {
    await removeReplay(sql, store, replay);
    return { ok: true };
  }
  return respond(400, 'Unknown replay action.');
}

async function removeReplay(sql, store, replay) {
  for (let index = 0; index < replay.parts; index += 12) {
    await Promise.all(Array.from({ length: Math.min(12, replay.parts - index) }, (_, offset) => store.delete(partKey(replay.id, index + offset))));
  }
  await sql`DELETE FROM live_room_replays WHERE id = ${replay.id}`;
}

export async function pruneAbandonedReplays() {
  const { sql } = getDatabase();
  const store = getStore({ name: 'private-live-replays', consistency: 'strong' });
  await sql`DELETE FROM live_room_slow_chat WHERE last_sent_at < now() - interval '1 day'`;
  const abandoned = await sql`SELECT id, parts FROM live_room_replays WHERE finished_at IS NULL AND created_at < now() - interval '1 day' ORDER BY created_at LIMIT 3`;
  for (const replay of abandoned) await removeReplay(sql, store, replay);
}

export async function pruneEndedYoutubeRelays(admin) {
  const appId = process.env.ZEGOCLOUD_APP_ID;
  const secret = process.env.ZEGOCLOUD_SERVER_SECRET;
  if (!appId || !secret || !admin) return;
  const { sql } = getDatabase();
  const relays = await sql`SELECT stream_id, destination FROM live_room_youtube_relays WHERE created_at < now() - interval '1 hour' ORDER BY created_at LIMIT 15`;
  await Promise.allSettled(relays.map(async relay => {
    const room = await getRoom(admin, relay.stream_id);
    if (room?.status === 'live') return;
    await relayRequest({ action: 'stop', streamId: relay.stream_id, destination: openDestination(relay.destination, secret), appId, secret });
    await sql`DELETE FROM live_room_youtube_relays WHERE stream_id = ${relay.stream_id}`;
  }));
}

export async function liveSupportInbox({ params = {} }) {
  const { sql } = getDatabase();
  if (params.action === 'resolve' && uuid.test(params.id || '')) {
    await sql`UPDATE live_room_support SET resolved_at = now() WHERE id = ${params.id}`;
  } else if (params.action !== 'list') {
    return respond(400, 'Unknown support action.');
  }
  const tickets = await sql`SELECT * FROM live_room_support WHERE resolved_at IS NULL ORDER BY created_at LIMIT 100`;
  return { tickets };
}
