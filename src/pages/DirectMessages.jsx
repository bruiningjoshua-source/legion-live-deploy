/**
 * DirectMessages — Private creator DM system with channel-filtered inbox.
 * Channels: general, games, marketplace, brand partnerships, podcasts, music, senate.
 * Real-time via Supabase Realtime. Notifications fire for new messages.
 */
import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase/supabaseCore';
import { useAuth } from '@/lib/supabase/SupabaseAuthContext';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, Search, ChevronLeft, SquarePen, Mail } from 'lucide-react';
import { toast } from 'sonner';

const CHANNELS = [
  { id:'general',            label:'General',           emoji:'💬', color:'#94a3b8' },
  { id:'games',              label:'Gaming',             emoji:'🎮', color:'#3b82f6' },
  { id:'marketplace',        label:'Marketplace',        emoji:'🛍️', color:'#10b981' },
  { id:'brand_partnerships', label:'Brand Partnerships', emoji:'💼', color:'#f5a623' },
  { id:'pods',               label:'Podcasts',           emoji:'🎙️', color:'#ec4899' },
  { id:'music',              label:'Music',              emoji:'🎵', color:'#8b5cf6' },
  { id:'senate',             label:'Senate',             emoji:'⚔️', color:'#f59e0b' },
];

export default function DirectMessages() {
  const [activeChannel, setActiveChannel] = useState('general');
  const [selectedConvo, setSelectedConvo] = useState(null);
  const [searchOpen, setSearchOpen]       = useState(false);
  const [drafts, setDrafts]               = useState({});
  const [pending, setPending]             = useState(null);
  const [sendFailure, setSendFailure]     = useState(null);
  const [composing, setComposing]         = useState(false);
  const [recipient, setRecipient]         = useState('');
  const [recipientError, setRecipientError] = useState('');
  const [search, setSearch]               = useState('');
  const bottomRef  = useRef(null);
  const inputRef   = useRef(null);
  const recipientRef = useRef(null);

  const { user } = useAuth();
  const queryClient = useQueryClient();
  const email = user?.email;
  const otherEmail = selectedConvo?.email;
  const inboxKey = ['dm-inbox', email, activeChannel];
  const threadKey = ['dm-thread', email, activeChannel, otherEmail];
  const threadId = JSON.stringify(threadKey);
  const draft = drafts[threadId] ?? '';
  const saving = pending?.threadId === threadId;
  const setDraft = value => setDrafts(current => ({ ...current, [threadId]: value }));

  const inbox = useQuery({
    queryKey: inboxKey,
    enabled: !!email,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('direct_messages')
        .select('sender_email, receiver_email, content, created_at, read')
        .or(`sender_email.eq.${JSON.stringify(email)},receiver_email.eq.${JSON.stringify(email)}`)
        .eq('channel', activeChannel)
        .order('created_at', { ascending: false });
      if (error) throw error;
      const map = new Map();
      data.forEach(msg => {
        const other = msg.sender_email === email ? msg.receiver_email : msg.sender_email;
        if (!map.has(other)) {
          map.set(other, { email: other, name: other.split('@')[0], lastMessage: msg.content, unread: 0 });
        }
        if (msg.receiver_email === email && !msg.read) map.get(other).unread++;
      });
      return [...map.values()];
    },
  });

  const thread = useQuery({
    queryKey: threadKey,
    enabled: !!email && !!otherEmail,
    queryFn: async () => {
      const sender = JSON.stringify(email);
      const receiver = JSON.stringify(otherEmail);
      const { data, error } = await supabase
        .from('direct_messages').select('*').eq('channel', activeChannel)
        .or(`and(sender_email.eq.${sender},receiver_email.eq.${receiver}),and(sender_email.eq.${receiver},receiver_email.eq.${sender})`)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (!thread.data?.some(msg => msg.receiver_email === email && !msg.read)) return;
    const markRead = async () => {
      const { error } = await supabase.from('direct_messages').update({ read: true })
        .eq('receiver_email', email).eq('sender_email', otherEmail)
        .eq('channel', activeChannel).eq('read', false);
      if (!error) queryClient.invalidateQueries({ queryKey: ['dm-inbox', email, activeChannel] });
    };
    markRead();
  }, [thread.data, email, otherEmail, activeChannel, queryClient]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [thread.data, saving]);

  // ── Realtime subscription ──────────────────────────────────────────────────
  useEffect(() => {
    if (!email) return;
    const channel = supabase
      .channel(`dm_${email}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'direct_messages',
        filter: `receiver_email=eq.${email}`,
      }, payload => {
        const msg = payload.new;
        queryClient.invalidateQueries({ queryKey: ['dm-thread', email, msg.channel, msg.sender_email] });
        queryClient.invalidateQueries({ queryKey: ['dm-inbox', email, msg.channel] });
        if (msg.channel !== activeChannel || otherEmail !== msg.sender_email) {
          toast(`💬 New message in ${CHANNELS.find(c=>c.id===msg.channel)?.label || msg.channel}`, { duration: 3000 });
        }
      })
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [email, activeChannel, otherEmail, queryClient]);

  const sendMessage = async (event) => {
    event.preventDefault();
    if (!draft.trim() || !otherEmail || !email || pending) return;
    const msg = { sender_email: email, receiver_email: otherEmail, content: draft.trim(), channel: activeChannel };
    setSendFailure(null);
    setDraft('');
    setPending({ threadId, message: { ...msg, id: 'pending', created_at: new Date().toISOString() } });
    try {
      const { data, error } = await supabase.from('direct_messages').insert(msg).select().single();
      if (error) throw error;
      await queryClient.cancelQueries({ queryKey: threadKey });
      queryClient.setQueryData(threadKey, current => [...(current ?? []).filter(item => item.id !== data.id), data]);
      queryClient.invalidateQueries({ queryKey: threadKey });
      queryClient.invalidateQueries({ queryKey: inboxKey });
    } catch {
      setDraft(draft);
      setSendFailure(threadId);
    } finally {
      setPending(null);
    }
  };

  const openComposer = () => {
    setComposing(true);
    setRecipientError('');
    requestAnimationFrame(() => recipientRef.current?.focus());
  };

  const startConversation = (event) => {
    event.preventDefault();
    const address = recipient.trim();
    if (!email || !address || email.toLowerCase() === address.toLowerCase()) {
      setRecipientError(!email ? 'Sign in to send messages.' : 'Enter another person’s email address.');
      return;
    }
    const existing = inbox.data?.find(convo => convo.email.toLowerCase() === address.toLowerCase());
    setSelectedConvo(existing ?? { email: address.toLowerCase(), name: address });
    setComposing(false);
    setRecipient('');
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const messages = saving ? [...(thread.data ?? []), pending.message] : thread.data ?? [];
  const ch = CHANNELS.find(c => c.id === activeChannel);
  const filtered = (inbox.data ?? []).filter(c =>
    !search || c.name?.toLowerCase().includes(search.toLowerCase()) || c.email?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="ll-page-enter min-h-screen bg-[#050508] flex pb-16">

      {/* ── Sidebar / Inbox list (mobile-first, clean layout) ── */}
      <div className={`${selectedConvo ? 'hidden md:flex' : 'flex'} flex-col w-full md:w-80 md:border-r border-white/8 bg-[#050508]`}>

        {/* Channel shortcuts */}
        <div className="px-4 pt-4 pb-3">
          <div className="flex items-center gap-4 overflow-x-auto no-scrollbar">
            {CHANNELS.slice(0, 6).map(c => (
              <button key={c.id} onClick={() => { setActiveChannel(c.id); setSelectedConvo(null); }}
                className="flex flex-col items-center gap-1.5 shrink-0">
                <div className="w-16 h-16 rounded-full flex items-center justify-center text-2xl"
                  style={{
                    background: `${c.color}18`,
                    border: `2px solid ${activeChannel === c.id ? c.color : c.color + '40'}`,
                  }}>
                  {c.emoji}
                </div>
                <span className="text-[11px] max-w-[64px] truncate"
                  style={{ color: activeChannel === c.id ? '#fff' : 'rgba(255,255,255,0.5)' }}>{c.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Activity card */}
        <div className="px-4 pb-3">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-white/90 font-bold text-sm tracking-wide">Activity</h2>
          </div>
          <div className="rounded-2xl p-3.5 flex items-center gap-3"
            style={{ background: 'linear-gradient(135deg, rgba(200,135,26,0.12), rgba(138,90,14,0.06))', border: '1px solid rgba(200,135,26,0.2)' }}>
            <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
              style={{ background: 'linear-gradient(135deg,#c8871a,#8a5a0e)' }}>
              <span className="text-lg">⚔️</span>
            </div>
            <div className="min-w-0">
              <p className="text-white font-semibold text-sm">Welcome to Legion Live</p>
              <p className="text-white/50 text-xs truncate">Message creators, join the ranks 👋</p>
            </div>
          </div>
        </div>

        {/* Messages header: search + compose */}
        <div className="px-4 pb-2 flex items-center justify-between">
          <h2 className="text-white font-bold text-lg">Messages</h2>
          <div className="flex items-center gap-1">
            <button aria-label="Search messages" onClick={() => setSearchOpen(s => !s)} className="w-9 h-9 rounded-full flex items-center justify-center ll-interactive">
              <Search className="w-4 h-4 text-white/60" />
            </button>
            <button aria-label="Compose" aria-expanded={composing} onClick={openComposer} className="w-9 h-9 rounded-full flex items-center justify-center ll-interactive">
              <SquarePen className="w-4 h-4 text-white/60" />
            </button>
          </div>
        </div>

        {composing && (
          <form onSubmit={startConversation} className="px-4 py-2 space-y-2">
            <label htmlFor="dm-recipient" className="text-white/90 text-sm font-semibold">Recipient email</label>
            <input ref={recipientRef} id="dm-recipient" type="email" required value={recipient} onChange={event => {
              setRecipient(event.target.value);
              setRecipientError('');
            }} className="ll-input w-full py-2 text-sm" />
            {recipientError && <p role="alert" className="text-red-400 text-sm">{recipientError}</p>}
            <div className="flex gap-3 text-sm">
              <button type="submit" className="text-amber-400 font-medium">Start conversation</button>
              <button type="button" onClick={() => setComposing(false)} className="text-white/60">Cancel</button>
            </div>
          </form>
        )}

        {/* Search (collapsible) */}
        {searchOpen && (
          <div className="px-4 pb-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30" />
              <input value={search} onChange={e=>setSearch(e.target.value)} autoFocus
                placeholder="Search messages…" className="ll-input py-2.5 pl-9 text-sm w-full rounded-xl" />
            </div>
          </div>
        )}

        {/* Conversation list / empty state */}
        <div className="flex-1 overflow-y-auto px-4 pt-1">
          {inbox.isError ? (
            <p role="alert" className="px-3 py-4 text-red-400 text-sm">Could not load conversations.</p>
          ) : inbox.isLoading ? (
            <p role="status" className="px-3 py-4 text-white/50 text-sm">Loading conversations…</p>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-16">
              <div className="w-20 h-20 rounded-full flex items-center justify-center mb-4"
                style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                <Mail className="w-9 h-9 text-white/25" />
              </div>
              <p className="text-white font-semibold text-lg">Your inbox is quiet</p>
              <p className="text-white/40 text-sm mt-1">Go start a new conversation.</p>
              <button onClick={openComposer} className="mt-5 flex items-center gap-2 px-5 py-2.5 rounded-full font-medium text-sm ll-interactive"
                style={{ border: '1px solid rgba(200,135,26,0.35)', color: '#e8dcc8' }}>
                <SquarePen className="w-4 h-4" /> New message
              </button>
            </div>
          ) : (
            <div className="space-y-1">
              {filtered.map(convo => (
                <button key={convo.email} onClick={() => setSelectedConvo(convo)}
                  className="w-full flex items-center gap-3 px-3 py-3 rounded-2xl ll-interactive text-left transition-all"
                  style={{
                    background: selectedConvo?.email === convo.email ? 'rgba(255,255,255,0.06)' : 'transparent',
                  }}>
                  <div className="w-12 h-12 rounded-full flex items-center justify-center shrink-0 font-bold"
                    style={{ background:`${ch?.color}22`, color: ch?.color }}>
                    {convo.name?.[0]?.toUpperCase() || '?'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white/90 text-sm font-semibold truncate">{convo.name}</p>
                    <p className="text-white/40 text-xs truncate">{convo.lastMessage}</p>
                  </div>
                  {convo.unread > 0 && (
                    <span className="w-5 h-5 rounded-full text-[9px] font-bold flex items-center justify-center shrink-0"
                      style={{ background: ch?.color, color:'#000' }}>{convo.unread}</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Main: Conversation ── */}
      <div className={`${!selectedConvo ? 'hidden md:flex' : 'flex'} flex-1 flex-col`}>
        {!selectedConvo ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
            <p className="text-6xl mb-4">{ch?.emoji}</p>
            <p className="ll-heading text-white text-xl">{ch?.label}</p>
            <p className="text-white/35 text-sm mt-2">Select a conversation to start messaging</p>
          </div>
        ) : (
          <>
            {/* Convo header */}
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/8 bg-[#070710] sticky top-0 z-10">
              <button aria-label="Back to conversations" onClick={() => setSelectedConvo(null)} className="md:hidden ll-interactive mr-1">
                <ChevronLeft className="w-5 h-5 text-white/50" />
              </button>
              <div className="w-9 h-9 rounded-full flex items-center justify-center font-bold"
                style={{ background:`${ch?.color}22`, color: ch?.color }}>
                {selectedConvo.name?.[0]?.toUpperCase()}
              </div>
              <div>
                <p className="text-white font-bold text-sm">{selectedConvo.name}</p>
                <p className="text-white/30 text-xs flex items-center gap-1">
                  <span>{ch?.emoji}</span> {ch?.label}
                </p>
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {thread.isError && <p role="alert" className="text-red-400 text-sm">Could not load messages.</p>}
              {messages.map((msg, i) => {
                const isMe = msg.sender_email === user?.email;
                return (
                  <div key={msg.id || i} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[75%] px-3.5 py-2.5 rounded-2xl text-sm`}
                      style={{
                        background: isMe ? `${ch?.color}25` : 'rgba(255,255,255,0.07)',
                        border: isMe ? `1px solid ${ch?.color}40` : '1px solid rgba(255,255,255,0.08)',
                        borderBottomRightRadius: isMe ? 4 : undefined,
                        borderBottomLeftRadius: !isMe ? 4 : undefined,
                        color: 'rgba(255,255,255,0.9)',
                      }}>
                      {msg.content}
                      <p className="text-[10px] mt-1 opacity-40">
                        {msg.id === 'pending' ? 'Sending…' : new Date(msg.created_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}
                      </p>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {/* Input */}
            <form onSubmit={sendMessage} className="p-3 border-t border-white/8 bg-[#070710]">
              {sendFailure === threadId && <p role="alert" className="mb-2 text-red-400 text-sm">Message not sent. Your draft is ready to retry.</p>}
              <div className="flex items-center gap-2">
                <input ref={inputRef} value={draft}
                  onChange={e => setDraft(e.target.value)}
                  aria-label="Message" readOnly={saving} maxLength={2000}
                  placeholder={`Message in ${ch?.label}…`}
                  className="ll-input py-2.5 text-sm flex-1" />
                <button type="submit" aria-label="Send message" disabled={!draft.trim() || !!pending}
                  className="w-10 h-10 rounded-xl flex items-center justify-center ll-interactive disabled:opacity-30 transition-all"
                  style={{ background:`${ch?.color}22`, border:`1px solid ${ch?.color}40` }}>
                  <Send className="w-4 h-4" style={{ color: ch?.color }} />
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
