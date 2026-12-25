import { supabase } from './supabaseCore';
import { isPaidOperation } from '../paid-operations.mjs';

// ---------------------------------------------------------------------------
// Entity proxy – maps base44 entity SDK calls to Supabase table operations
// ---------------------------------------------------------------------------
// Explicit overrides for entity→table mappings where auto-pluralization fails
const TABLE_OVERRIDES = {
  'game_library': 'game_library',
  'music': 'music',
  'legion_companion_memory': 'legion_companion_memory',
  'viewing_history': 'viewing_history',
  'watch_history': 'watch_history',
  'watch_later': 'watch_later',
  'activity_feed': 'activity_feed',
  'channel_points': 'channel_points',
  'hype': 'hype',
};

function toSnakeCase(name) {
  // Handle consecutive capitals (e.g. PKBattle → pk_battle, PPVEvent → ppv_event, AIVideoGift → ai_video_gift)
  return name
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')  // ABCDef → ABC_Def
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')      // abcDef → abc_Def
    .toLowerCase();
}

function pluralize(snake) {
  // Check explicit overrides first
  if (TABLE_OVERRIDES[snake]) return TABLE_OVERRIDES[snake];
  // Standard English pluralization rules
  if (snake.endsWith('s') || snake.endsWith('x') || snake.endsWith('sh') || snake.endsWith('ch')) return snake + 'es';
  if (snake.endsWith('y') && !/[aeiou]y$/.test(snake)) return snake.slice(0, -1) + 'ies';
  return snake + 's';
}

function createEntityProxy(entityName) {
  // Convert PascalCase entity names to pluralized snake_case Supabase table names
  const snakeName = toSnakeCase(entityName);
  const tableName = pluralize(snakeName);

  return {
    async list(sort, limit) {
      let query = supabase.from(tableName).select('*');
      if (sort) {
        const desc = sort.startsWith('-');
        const col = desc ? sort.slice(1) : sort;
        query = query.order(col, { ascending: !desc });
      }
      if (limit) query = query.limit(limit);
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    },

    async filter(filters, sort, limit) {
      let query = supabase.from(tableName).select('*');
      if (filters) {
        Object.entries(filters).forEach(([key, value]) => {
          if (value !== undefined && value !== null) {
            query = query.eq(key, value);
          }
        });
      }
      if (sort) {
        const desc = sort.startsWith('-');
        const col = desc ? sort.slice(1) : sort;
        query = query.order(col, { ascending: !desc });
      }
      if (limit) query = query.limit(limit);
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    },

    async create(record) {
      const { data, error } = await supabase
        .from(tableName)
        .insert(record)
        .select()
        .single();
      if (error) throw error;
      return data;
    },

    async bulkCreate(records) {
      const { data, error } = await supabase
        .from(tableName)
        .insert(records)
        .select();
      if (error) throw error;
      return data || [];
    },

    async update(id, updates) {
      const { data, error } = await supabase
        .from(tableName)
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },

    async delete(id) {
      const { error } = await supabase
        .from(tableName)
        .delete()
        .eq('id', id);
      if (error) throw error;
    },

    /**
     * Subscribe to realtime changes.
     * @param {function} callback
     * @param {object} [opts] - { filter: 'stream_id=eq.<id>', channel: 'unique-name' }
     *   Passing a filter makes Supabase filter SERVER-SIDE so this client only
     *   receives relevant rows (critical at scale — without it every client
     *   receives every row for the table and discards most of it).
     */
    subscribe(callback, opts = {}) {
      const { filter, channel: channelName } = opts;
      const cfg = { event: '*', schema: 'public', table: tableName };
      if (filter) cfg.filter = filter;
      // Unique channel name per filter so subscriptions don't collide/share.
      const name = channelName || `${tableName}-changes${filter ? `-${filter}` : ''}`;
      const channel = supabase
        .channel(name)
        .on('postgres_changes', cfg, (payload) => {
          const typeMap = { INSERT: 'create', UPDATE: 'update', DELETE: 'delete' };
          callback({
            type: typeMap[payload.eventType] || payload.eventType,
            id: payload.new?.id || payload.old?.id,
            data: payload.new || payload.old,
          });
        })
        .subscribe();

      return () => supabase.removeChannel(channel);
    },

    async schema() {
      // Return empty schema – pages that need it will gracefully degrade
      return { type: 'object', properties: {} };
    },
  };
}

const entitiesHandler = {
  get(_target, entityName) {
    return createEntityProxy(entityName);
  },
};

const entities = new Proxy({}, entitiesHandler);

// ---------------------------------------------------------------------------
// Auth shim – wraps Supabase auth to match base44 SDK interface
// ---------------------------------------------------------------------------
const auth = {
  async me() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    // Try to load extended profile from a profiles table
    let profile = {};
    try {
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();
      if (data) profile = data;
    } catch (_) { /* profiles table may not exist yet */ }

    // Durable admin allowlist — these accounts always resolve as admin even if
    // the profile.role column somehow drifts. Keeps admin access self-healing.
    const ADMIN_EMAILS = ['bruiningjoshua@gmail.com', 'inthestixproductions@gmail.com'];
    const isAllowlistedAdmin = ADMIN_EMAILS.includes((user.email || '').toLowerCase().trim());
    const resolvedRole = isAllowlistedAdmin ? 'admin' : (profile.role || 'user');

    return {
      id: user.id,
      email: user.email,
      full_name: profile.full_name || user.user_metadata?.full_name || '',
      ...profile,
      role: resolvedRole,
      // Ensure core fields aren't overridden by profile
      email: user.email,
      id: user.id,
    };
  },

  async isAuthenticated() {
    const { data: { session } } = await supabase.auth.getSession();
    return !!session;
  },

  async updateMe(data) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    // profiles.email is NOT NULL, so always supply it on upsert — otherwise the
    // very first profile write for a user violates the constraint.
    const { error } = await supabase
      .from('profiles')
      .upsert({ id: user.id, email: user.email, ...data }, { onConflict: 'id' });
    if (error) throw error;
  },

  logout(redirectUrl) {
    supabase.auth.signOut().then(() => {
      if (redirectUrl) {
        window.location.href = redirectUrl;
      } else {
        window.location.reload();
      }
    });
  },

  redirectToLogin(nextUrl) {
    const loginPath = nextUrl ? `/login?next=${encodeURIComponent(nextUrl)}` : '/login';
    window.location.href = loginPath;
  },
};

// ---------------------------------------------------------------------------
// Functions shim – calls backend functions via Supabase Edge Functions
// ---------------------------------------------------------------------------
const functions = {
  async invoke(functionName, params) {
    // Forward the user's access token so authenticated Netlify handlers
    // (go-live token, gifts, withdrawals, daily reward, …) can identify them.
    const { data: { session } } = await supabase.auth.getSession();
    const headers = { 'Content-Type': 'application/json' };
    if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;

    const netlifyResponse = await fetch(`/.netlify/functions/legion-api`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ functionName, params }),
    }).catch(() => null);

    if (netlifyResponse) {
      const payload = await netlifyResponse.json().catch(() => ({}));
      if (netlifyResponse.ok) {
        return { data: payload, status: netlifyResponse.status };
      }
      // Surface the real error from Netlify instead of silently falling back
      // to a Supabase edge function that doesn't exist (which 404s and hides
      // the actual cause).
      const msg = payload?.detail ? `${payload.error}: ${payload.detail}` : (payload?.error || `Request failed (${netlifyResponse.status})`);
      if (payload?.code === 'PAID_LAUNCH_PAUSED') throw Object.assign(new Error(msg), { code: payload.code });
      throw new Error(msg);
    }

    if (isPaidOperation(functionName)) throw new Error('The payment service is unavailable. Try again later.');

    // Only reach Supabase edge functions if Netlify was completely unreachable
    const { data, error } = await supabase.functions.invoke(functionName, {
      body: params,
    });
    if (error) throw error;
    // Mimic axios-like response shape that the app expects
    return { data, status: 200 };
  },
};

// ---------------------------------------------------------------------------
// Integrations stub
// ---------------------------------------------------------------------------
const integrations = new Proxy({}, {
  get(_target, packageName) {
    return new Proxy({}, {
      get(_t, methodName) {
        // Real file upload → Supabase storage (was a no-op stub, which is why
        // avatar/banner/background uploads silently failed).
        if (packageName === 'Core' && methodName === 'UploadFile') {
          return async ({ file }) => {
            if (!file) throw new Error('No file provided');
            const { data: { user } } = await supabase.auth.getUser();
            const safeName = (file.name || 'upload').replace(/[^a-zA-Z0-9._-]/g, '_');
            const path = `${user?.id || 'anon'}/${Date.now()}-${safeName}`;
            const { error } = await supabase.storage.from('uploads').upload(path, file, {
              cacheControl: '3600', upsert: false, contentType: file.type || undefined,
            });
            if (error) throw new Error(`Upload failed: ${error.message}`);
            const { data: pub } = supabase.storage.from('uploads').getPublicUrl(path);
            return { file_url: pub.publicUrl, url: pub.publicUrl };
          };
        }
        return async (params) => {
          console.warn(`[base44 shim] integrations.${packageName}.${methodName} called – not yet wired to Supabase`);
          return {};
        };
      },
    });
  },
});

// ---------------------------------------------------------------------------
// Analytics stub
// ---------------------------------------------------------------------------
const analytics = {
  track({ eventName, properties }) {
    console.log(`[analytics] ${eventName}`, properties);
  },
};

// ---------------------------------------------------------------------------
// Users stub
// ---------------------------------------------------------------------------
const users = {
  async inviteUser(email, role) {
    console.warn(`[base44 shim] users.inviteUser(${email}, ${role}) – not yet wired to Supabase`);
  },
};

// ---------------------------------------------------------------------------
// Connectors stub
// ---------------------------------------------------------------------------
const connectors = {
  async connectAppUser(connectorId) {
    console.warn(`[base44 shim] connectors.connectAppUser – not yet wired`);
    return '';
  },
  async disconnectAppUser(connectorId) {
    console.warn(`[base44 shim] connectors.disconnectAppUser – not yet wired`);
  },
};

// ---------------------------------------------------------------------------
// Export the unified base44 object
// ---------------------------------------------------------------------------
export const base44 = {
  entities,
  auth,
  functions,
  integrations,
  analytics,
  users,
  connectors,
  // Direct Supabase RPC passthrough for server-authoritative operations
  // (wallet ledger, quest claims, PPV purchases). Returns { data, error }.
  rpc: (fn, args) => supabase.rpc(fn, args),
  supabase,
};
